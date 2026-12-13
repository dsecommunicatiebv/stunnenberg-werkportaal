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
    const billing=new Map((data.billing||[]).map(record=>[String(record.id),record]));
    for(const override of overrides){
      const id=String(override.id??'');
      if(!id&&!billing.size&&!override.deleted){
        data.customer.invoiceAddress={...data.customer.invoiceAddress,...override.values};
      }else if(override.deleted){
        billing.delete(id);
        if(!id)delete data.customer.invoiceAddress;
      }else if(billing.has(id)||override.created){
        billing.set(id,{...billing.get(id),...override.values,id,customerNumber:number});
      }
    }
    data.billing=[...billing.values()];
    return Response.json(data);
  }catch(error){
    console.warn('Centrale factuurgegevens niet beschikbaar',error.status||error.name);
    return response;
  }
}
