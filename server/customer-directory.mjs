import {gunzipSync} from 'node:zlib';

const related = ['contacts', 'addresses', 'colors', 'billing'];

export async function publishedCustomerDirectory(config, fetcher = fetch) {
  const key = process.env.ACCESS_DIRECTORY_GATEWAY_KEY;
  if (!key) throw Error('Directory gateway is unset.');
  const endpoint = new URL('/functions/v1/access-customer-directory', config.supabase);
  const response = await fetcher(endpoint, {
    headers: {
      apikey: config.publicKey,
      'x-personnel-gateway': key
    },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw Object.assign(Error('Published customer directory unavailable.'), {status: response.status});

  const payload = await response.text();
  if (payload.length > 4 * 1024 * 1024) throw Error('Published customer directory too large.');
  const directory = JSON.parse(gunzipSync(Buffer.from(payload, 'base64'), {maxOutputLength: 16 * 1024 * 1024}));
  if (!['customers', ...related].every(key => Array.isArray(directory[key])))
    throw Error('Invalid published customer directory.');
  return directory;
}

export function mergeCustomerDirectories(existing, published) {
  const publishedNumbers = new Set(published.customers.map(row => row.number));
  const result = {
    ...existing,
    ...published,
    customers: [...published.customers, ...existing.customers.filter(row => !publishedNumbers.has(row.number))]
  };
  for (const key of related) {
    result[key] = [...published[key], ...(existing[key] || []).filter(row => !publishedNumbers.has(row.customerNumber))];
  }
  return result;
}

const dutchCountry=value=>/^(nl|nld|nederland|netherlands)$/i.test(String(value??'').trim());
const setValue=value=>String(value??'').trim()!=='';
const validDebtor=value=>/^[0-9]+$/.test(String(value??'').trim())&&/[1-9]/.test(String(value));
const vatIdentifiers=['vatId','btwId','BTWDefaultID_C','vatCode','btwCode'];
const explicitVat=record=>vatIdentifiers.some(key=>{
 const value=String(record?.[key]??'').trim();
 return value!==''&&!/^(?:0+|-|—)$/.test(value);
})||setValue(record?.vatPercentage)||setValue(record?.vatRate);

function applyBillingVatDefaults(data,overrides){
 const company=overrides.find(record=>record.kind==='company')?.values||{};
 const relationshipCountry=company.country??data.customer.country;
 const billing=new Map((data.billing||[]).map(record=>[String(record.id),record]));
 const tax=new Map(overrides.filter(record=>record.kind==='vat').map(record=>[String(record.id??''),record.values]));
 for(const override of overrides){
  if(override.kind&&override.kind!=='billing')continue;
  const id=String(override.id??'');
  if(override.deleted){
   billing.delete(id);
   if(!id)delete data.customer.invoiceAddress;
  }else if(!id){
   data.customer.invoiceAddress={...data.customer.invoiceAddress,...override.values};
  }else if(billing.has(id)||override.created){
   billing.set(id,{...billing.get(id),...override.values,id,customerNumber:data.customer.number});
  }
 }
 const debtor=Number(data.customer.number)!==3059&&Number(data.customer.number)!==6859&&
  (company.relationDebtorEnabled??(validDebtor(company.relationDebtorNumber??data.roles?.debtorNumbers?.[0])||
   [...billing.values()].some(record=>!record.blocked&&validDebtor(record.debtorNumber))));
 const withVat=(address,id)=>{
  const override=tax.get(id);
  if(override)return {...address,vatId:override.vatId,vatCode:override.vatCode,vatPercentage:override.rate};
  const billingCountry=address?.country;
  const domestic=(setValue(relationshipCountry)?dutchCountry(relationshipCountry):dutchCountry(billingCountry))&&
   (!setValue(billingCountry)||dutchCountry(billingCountry));
  if(debtor&&domestic&&!address?.blocked&&!explicitVat(address)){
   return {...address,vatId:6,vatCode:'O21',vatPercentage:21,vatPolicyDefault:'nl-debtor'};
  }
  return address;
 };
 data.billing=[...billing].map(([id,address])=>withVat(address,id));
 if(!data.billing.length){
  const address=withVat(data.customer.invoiceAddress,'');
  if(address)data.customer.invoiceAddress=address;
 }
 return data;
}

export async function withCentralInvoiceBilling(config,response,accessToken,fetcher=fetch){
  if(!response.ok||!accessToken)return response;
  try{
    const data=await response.clone().json(),number=Number(data.customer?.number);
    if(!Number.isSafeInteger(number)||number<=0)return response;
    const remote=await fetcher(new URL('/rest/v1/rpc/portal_read_customer_billing_for_invoice',config.supabase),{
      method:'POST',headers:{'Content-Type':'application/json',apikey:config.publicKey,Authorization:'Bearer '+accessToken},
      body:JSON.stringify({p_customer_number:number}),signal:AbortSignal.timeout(10000)
    });
    if(!remote.ok)throw Object.assign(Error('Centrale factuurgegevens ophalen mislukt.'),{status:remote.status});
    const overrides=await remote.json();
    if(!Array.isArray(overrides))throw Error('Ongeldige factuurgegevens.');
    return Response.json(applyBillingVatDefaults(data,overrides));
  }catch(error){
    console.warn('Centrale factuurgegevens niet beschikbaar',error.status||error.name);
    return response;
  }
}
