const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
const str=value=>String(value??'').trim();
const stop=(message,status=422)=>{throw Object.assign(Error(message),{status});};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validId=/^[1-9][0-9]{0,15}$/;
const validNumber=/^(?:WP-20[0-9]{2}-[0-9]{6}|[BDC]fac-[0-9]{2}-[0-9]{4})$/;
const rates={O0:{id:1,rate:0,label:'0 NL'},O9:{id:2,rate:9,label:'laag NL'},O21:{id:6,rate:21,label:'hoog NL'}};
const issuer={name:'DSE Communicatie bv',brand:'Stunnenberg',street:'Einsteinweg 8',postalCode:'6662 PW',
 city:'Elst',country:'Nederland',email:'administratie@stunnenberg.nl',vatNumber:'NL8516.35.283.B01',
 chamberNumber:'55275990',iban:'NL62ABNA0565321846',bic:'ABNANL2A'};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const validDate=value=>/^20\d\d-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&
 new Date(value).toISOString().slice(0,10)===value;
const mail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hasPO=value=>!!str(value)&&!['0','-','—'].includes(str(value));

function billingFor(customer,source){
 const options=(customer.billing||[]).filter(address=>!address.blocked);
 const defaults=options.filter(address=>address.default);
 const address=source.invoiceId?options.find(option=>str(option.id)===source.invoiceId):
  defaults.length===1?defaults[0]:options.length===1?options[0]:
  !options.length&&!customer.customer.invoiceAddress?.blocked?customer.customer.invoiceAddress:null;
 if(!address||!['name','street','postalCode','city','country'].every(field=>str(address[field]))||
    !mail.test(str(address.invoiceEmail||address.mailAddress))){
  stop('Vul vóór definitief maken het volledige factuuradres en factuurmailadres in.');
 }
 return address;
}

function taxFor(address,source){
 if(address.vatPolicyDefault==='nl-debtor'&&(str(source.vatCode)||str(source.vatPercentage)!==''&&Number(source.vatPercentage)!==21)){
  const rule=rates[source.vatCode];
  if(!rule||str(source.vatPercentage)!==''&&Number(source.vatPercentage)!==rule.rate)
   stop('Controleer de btw-regeling die op de order is vastgelegd.');
  return {rate:rule.rate,code:source.vatCode,label:rule.label};
 }
 const configuredId=address.vatId??address.btwId??address.BTWDefaultID_C;
 const configuredCode=str(address.vatCode??address.btwCode).toUpperCase();
 const configuredRate=address.vatPercentage??address.vatRate;
 const hasConfigured=!!configuredCode||str(configuredId)!==''||str(configuredRate)!=='';
 const code=hasConfigured?(configuredCode||Object.keys(rates).find(key=>String(rates[key].id)===str(configuredId))):source.vatCode;
 const rule=rates[code],rate=hasConfigured?configuredRate:source.vatPercentage;
 if(!rule||(str(rate)!==''&&Number(rate)!==rule.rate)){
  stop('Controleer de btw-regeling. Automatisch definitief maken ondersteunt de Nederlandse btw-regelingen.');
 }
 return {rate:rule.rate,code,label:rule.label};
}

function invoiceLine(candidate,source,input,vat){
 const draft=candidate.data.accessInvoiceDraft;
 const calculated=!draft&&source.billingUnit==='DTP-opdracht'&&source.calculatedLayoutHours>0&&source.hourlyRateCents>0;
 const hourly=calculated||draft?.pricingMode==='hourly';
 const quantity=hourly?(draft?.hours??source.calculatedLayoutHours):draft?.quantity??source.quantity;
 const cents=hourly?(draft?.hourlyRateCents??source.hourlyRateCents):null;
 const amount=hourly?Math.round(Math.round(quantity*100)*cents/100):
  draft?.amountCents??(Number.isFinite(source.price)?Math.round(source.price*100):null);
 const subject=str(draft?.subject||source.subject);
 if(!Number.isFinite(quantity)||quantity<=0||!Number.isSafeInteger(amount)||amount<=0||!subject){
  stop('Vul eerst de omschrijving, hoeveelheid en verkoopprijs in.');
 }
 if(input.amount!==amount||input.vatRate!==vat.rate||input.quantity!==quantity||
    str(input.subject)!==subject||str(input.po)!==str(source.po)||
    str(input.customerReference)!==str(source.customerReference)){
  stop('De orderregel, PO, klantreferentie of het bedrag is gewijzigd. Open een nieuw factuurconcept.',409);
 }
 return {subject,quantity,volume:hourly?source.quantity:quantity,unit:hourly?'uur':source.billingUnit==='DTP-opdracht'?'opdracht':'',
  unitPriceCents:hourly?cents:Math.round(amount/quantity),amount,vat,
  order:source.orderNumber,sourceLine:source.sourceLineId,title:source.title,po:source.po,
  customerReference:source.customerReference,orderContact:source.orderContact,deliveryDate:input.deliveryDate};
}

export function createWorkInvoiceApi(config,{lookup,orderEdits,loadCustomer},fetcher=fetch){
 async function rpc(name,token,args){
  const response=await fetcher(new URL('/rest/v1/rpc/'+name,config.supabase),{
   method:'POST',headers:{'Content-Type':'application/json',apikey:config.publicKey,Authorization:'Bearer '+token},
   body:JSON.stringify(args),signal:AbortSignal.timeout(15000)
  });
  const result=await response.json();
  if(response.ok)return result;
  if(['40001','23505'].includes(result.code))stop(result.message,409);
  if(result.code==='22023')stop(result.message);
  if(response.status===401||response.status===403)stop('Geen toegang tot Werkportaalfacturen.',403);
  stop('Centrale factuuropslag is tijdelijk niet bereikbaar.',503);
 }
 return async function handle(request,session){
  if(session.user?.email?.toLowerCase()!=='arnoud@stunnenberg.nl'||!session.accessToken){
   return json({error:'Geen toegang tot Werkportaalfacturen.'},403);
  }
  const url=new URL(request.url),token=session.accessToken;
  if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return json({error:'Niet toegestaan.'},403);
  try{
   if(request.method==='GET'){
    if(url.searchParams.get('preview-number')==='1'){
     const routes=url.searchParams.getAll('route');
     if(!routes.length||routes.length>2||routes.some(route=>!['Belettering','Drukwerk'].includes(route))){
      stop('Controleer de werksoort van de factuur.',400);
     }
     return json(await rpc('portal_preview_work_invoice_number',token,{p_routes:routes}));
    }
    const number=url.searchParams.get('number');
    if(!number&&url.searchParams.get('list')==='1'){
     const year=url.searchParams.get('year'),route=url.searchParams.get('route'),offset=url.searchParams.get('offset');
     if(year&&!/^20[0-9]{2}$/.test(year)||offset&&!/^\d{1,6}$/.test(offset))stop('Ongeldig factuurfilter.',400);
     return json(await rpc('portal_list_work_invoice_documents',token,{
      p_year:year?Number(year):null,p_route:route||null,p_offset:offset?Number(offset):0
     }));
    }
    if(number&&!validNumber.test(number))stop('Ongeldig factuurnummer.',400);
    const result=await rpc('portal_read_issued_work_invoice',token,number?{p_number:number}:{});
    return result===null?json({error:'Factuur niet gevonden.'},404):json(result);
   }
   if(request.method!=='POST')return json({error:'Verkeerde methode.'},405);
   if(!request.headers.get('content-type')?.startsWith('application/json'))stop('Ongeldige invoer.',400);
   let payload;
   try{payload=await request.json();}catch{stop('Ongeldige invoer.',400);}
   if(!uuid.test(payload?.requestId||''))stop('Ongeldig factuurverzoek.',400);
   const existing=await rpc('portal_read_issued_work_invoice',token,{p_request:payload.requestId});
   if(existing)return json(existing);
   const inputs=payload.items;
   if(!Array.isArray(inputs)||inputs.length<1||inputs.length>50||
      inputs.some(input=>!input||typeof input.id!=='string'||!validId.test(input.id)||
       !validDate(input.deliveryDate)||input.deliveryDate>today())||
      new Set(inputs.map(input=>input.id)).size!==inputs.length){
    stop('Bevestig per orderregel een geldige leverdatum die niet in de toekomst ligt.');
   }
   const candidates=await rpc('portal_access_invoice_candidates',token,{p_ids:inputs.map(input=>input.id)});
   const byId=new Map(candidates.map(candidate=>[candidate.id,candidate]));
   if(candidates.length!==inputs.length)stop('Een geselecteerde orderregel ontbreekt.',409);
   const customerNumber=Number(candidates[0].data.customerNumber);
   if(!Number.isSafeInteger(customerNumber)||customerNumber<=0||
      candidates.some(candidate=>candidate.data.customerNumber!==customerNumber)){
    stop('Selecteer orderregels van één klant.');
   }
   if(candidates.some(candidate=>candidate.invoiceNumber||candidate.data.done!==true))stop('Een orderregel is al gefactureerd of staat niet gereed.',409);
   const customer=await loadCustomer(customerNumber,session);
   if(!customer?.customer)stop('Factuurgegevens van de klant konden niet worden opgehaald.');

   const items=[],lines=[],vatGroups=new Map();
   let recipient;
   for(const input of inputs){
    const candidate=byId.get(input.id),result=await lookup(candidate.data,token);
    if(result.state!=='linked'||!result.source)stop('Controleer of de orderregel beschikbaar en factureerbaar is.',409);
    const source=result.source,edit=await orderEdits.find(source.archiveKey,token);
    if(edit)Object.assign(source,{po:edit.po,title:edit.description,customerReference:edit.customerReference});
    if((source.poRequired||customer.customer.poRequired)&&!hasPO(source.po))stop('Vul eerst het verplichte PO-nummer in.');
    const address=billingFor(customer,source);
    if(recipient&&str(recipient.id)!==str(address.id))stop('Maak per factuuradres een aparte factuur.');
    recipient=address;
    const vat=taxFor(address,source),line=invoiceLine(candidate,source,input,vat);
    const bucket=vatGroups.get(vat.code)||{...vat,subtotal:0};
    bucket.subtotal+=line.amount;
    vatGroups.set(vat.code,bucket);
    items.push({id:candidate.id,revision:candidate.revision,sourceKey:candidate.sourceKey,editRevision:edit?.revision||0});
    lines.push(line);
   }
   const subtotal=lines.reduce((sum,line)=>sum+line.amount,0);
   const vat=[...vatGroups.values()].map(bucket=>({...bucket,value:Math.round(bucket.subtotal*bucket.rate/100)}));
   const total=subtotal+vat.reduce((sum,bucket)=>sum+bucket.value,0);
   if(payload.total!==total)stop('Het factuurtotaal is gewijzigd. Open een nieuw factuurconcept.',409);
   const address=Object.fromEntries(['name','contact','street','postalCode','city','country','paymentDays','vatNumber']
    .map(field=>[field,str(recipient[field])]));
   address.invoiceEmail=str(recipient.invoiceEmail||recipient.mailAddress);
   if(Object.keys(address).some(field=>str(payload.address?.[field])!==address[field])){
    stop('De factuurgegevens zijn gewijzigd. Open een nieuw factuurconcept.',409);
   }
   return json(await rpc('portal_issue_access_invoice',token,{
    p_request:payload.requestId,p_customer:customerNumber,p_items:items,p_document:{issuer,address,lines,subtotal,vat,total}
   }));
  }catch(error){
   if(!error.status)console.warn('Werkportaalfactuur niet beschikbaar',error.name);
   return json({error:error.status?error.message:'Factuur opslaan of ophalen mislukt.'},error.status||503);
  }
 };
}
