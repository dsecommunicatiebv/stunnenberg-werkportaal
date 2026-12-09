import {brochureSku,mapBrochure,changedChoices,deliveryChoices} from './brochure.ts';
// Internal supplier lookup. No order, cart or payment endpoint is exposed.
const gatewayHash='fc0d39fc3920a3645f9fc3ac7ef17a5703d2540b56930441856addcb8dcf1b66';
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
export function createPrintcomHandler({env,fetcher=fetch,expectedHash=gatewayHash}){
 const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 return async request=>{
  if(request.method!=='POST')return out({error:'Alleen POST.'},405);
  if(await digest(request.headers.get('x-supplier-gateway')||'')!==expectedHash)return out({error:'Geen toegang.'},403);
  let body;try{if(Number(request.headers.get('content-length')||0)>32000)throw Error();const raw=await request.text();if(raw.length>32000)throw Error();body=JSON.parse(raw);}catch{return out({error:'Ongeldige invoer.'},400);}
  if(!body.siteUser||body.actorEmail!=='arnoud@stunnenberg.nl')return out({error:'Alleen intern beheer.'},403);
  const {action,payload={}}=body,key=String(env('PRINTCOM_API_KEY')||'').trim().replace(/^PrintApiKey\s+/i,'');
  if(!key)return out({error:'De Print.com-sleutel is nog niet ingesteld in Supabase.'},503);
  if(action==='quote'){
   const call=async(part,method='GET',data)=>{const r=await fetcher('https://api.print.com'+part,{method,headers:{authorization:'PrintApiKey '+key,accept:'application/json','Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000),...(data?{body:JSON.stringify(data)}:{})});if(!r.ok)throw Error(r.status===401||r.status===403?'Print.com weigert de API-sleutel.':r.status===400||r.status===422?'Print.com kan deze combinatie niet berekenen. Controleer de productkeuzes.':'Print.com kon geen prijs leveren. Probeer later opnieuw.');return r.json();};
   try{const spec=payload.spec;if(!spec||JSON.stringify(spec).length>24000)throw Error('Controleer de brochurespecificaties.');
    const sku=brochureSku(spec),product=await call('/products/'+sku+'?view=reseller');if(!product.active)throw Error('Dit Print.com-product is niet beschikbaar.');const mapped=mapBrochure(spec,product);
    const item={sku,deliveryPromise:0,options:mapped.options},price=await call('/products/'+sku+'/price','POST',item);
    const changed=changedChoices(mapped.options,price.options||{});if(changed.length)throw Error('Print.com heeft keuzes gewijzigd ('+changed.join(', ')+'). De prijs wordt niet overgenomen.');
    if(price.prices?.currency!=='EUR'||!Number.isFinite(price.prices?.salesPrice)||price.prices.salesPrice<=0)throw Error('Print.com leverde geen geldige prijs in euro’s.');
    const shipping=await call('/shipping/shipping-possibilities','POST',{item,address:{companyName:'Stunnenberg Grafische Professionals',fullstreet:'Einsteinweg 8',postcode:'6662PW',city:'Elst',country:'NL'},numberOfDays:7,respectUrgency:true,respectDeliveryPromise:true}),deliveries=deliveryChoices(shipping);
    if(!deliveries.length)throw Error('Geen standaard DHL-zending naar Stunnenberg gevonden. De bestaande inkoopprijs blijft behouden.');
    return out({supplier:'print.com',sku,checkedAt:new Date().toISOString(),product:price.prices.salesPrice,normalPrice:price.prices.normalPrice,currency:'EUR',vatIncluded:false,rows:mapped.rows,options:price.options,deliveries,destination:'Stunnenberg · Einsteinweg 8 · 6662 PW Elst',notes:price.includes?.standard_bundle==='yes'?['Standaard gebundeld volgens Print.com.']:[]});
   }catch(e){return out({error:e.name==='TimeoutError'||e.name==='AbortError'?'Print.com reageert niet op tijd. De bestaande prijs blijft behouden.':String(e.message||'Prijsopvraag mislukt.').slice(0,2000)},422);}
  }
  let path,method='GET',data;
  if(action==='catalog')path='/products';
  else if(action==='product'&&/^[a-z0-9][a-z0-9-]{0,100}$/.test(payload.sku||''))path='/products/'+payload.sku+'?view=reseller';
  else if(['price','shipping'].includes(action)&&/^[a-z0-9][a-z0-9-]{0,100}$/.test(payload.sku||'')){
   if(!payload.options||typeof payload.options!=='object'||Array.isArray(payload.options)||Object.keys(payload.options).length>100||Object.entries(payload.options).some(([k,v])=>!/^\w{1,80}$/.test(k)||!['string','number','boolean'].includes(typeof v)||String(v).length>200))return out({error:'Controleer de productkeuzes.'},400);
   path='/products/'+payload.sku+'/price';method='POST';data={sku:payload.sku,deliveryPromise:0,options:payload.options};
   if(action==='shipping'){path='/shipping/shipping-possibilities';data={item:data,address:{companyName:'Stunnenberg Grafische Professionals',fullstreet:'Einsteinweg 8',postcode:'6662PW',city:'Elst',country:'NL'},numberOfDays:7,respectUrgency:true,respectDeliveryPromise:true};}
  }
  else return out({error:'Onbekende prijsbewerking.'},400);
  try{const r=await fetcher('https://api.print.com'+path,{method,headers:{authorization:'PrintApiKey '+key,accept:'application/json','Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000),...(data?{body:JSON.stringify(data)}:{})});
   if(!r.ok)return out({error:r.status===401||r.status===403?'Print.com weigert de API-sleutel. Controleer de sleutel en de API-rechten.':r.status===429?'Print.com ontvangt te veel aanvragen. Probeer het later opnieuw.':'Print.com kon de productgegevens niet leveren.',supplierStatus:r.status},502);
   return out({supplier:'print.com',checkedAt:new Date().toISOString(),result:await r.json()});
  }catch{return out({error:'Print.com is niet bereikbaar. De bestaande inkoopprijs blijft behouden.'},503);}
 };
}
if(typeof Deno!=='undefined')Deno.serve(createPrintcomHandler({env:name=>Deno.env.get(name)||''}));
