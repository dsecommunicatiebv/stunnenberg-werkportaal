import {changedPrintChoices,mapPrintProduct} from './print-products.mjs';
import {deliveryChoices} from '../supabase/functions/printcom/brochure.ts';

export async function printcomRoute(request,env,fetcher=fetch){
 const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}),u=new URL(request.url);
 const siteUser=request.headers.get('oai-authenticated-user-id'),actorEmail=request.headers.get('oai-authenticated-user-email')?.toLowerCase();
 if(!siteUser||actorEmail!=='arnoud@stunnenberg.nl')return out({error:'Alleen de interne beheerder kan leveranciersprijzen opvragen.'},403);
 const read=u.pathname==='/api/printcom/catalog'||u.pathname==='/api/printcom/product';if(!read&&u.pathname!=='/api/printcom/quote')return out({error:'Niet gevonden.'},404);if(read){if(request.method!=='GET')return out({error:'Alleen GET.'},405);if(request.headers.get('origin')&&request.headers.get('origin')!==u.origin)return out({error:'Niet toegestaan.'},403);if(!env.PRINTCOM_FUNCTION_URL||!env.PRINTCOM_GATEWAY_KEY)return out({error:'De leverancierskoppeling ontbreekt.'},503);const sku=u.searchParams.get('sku')||'';if(u.pathname.endsWith('/product')&&!/^[a-z0-9][a-z0-9_-]{0,100}$/.test(sku))return out({error:'Ongeldig product.'},400);try{const r=await fetcher(env.PRINTCOM_FUNCTION_URL,{method:'POST',headers:{'Content-Type':'application/json','x-supplier-gateway':env.PRINTCOM_GATEWAY_KEY},body:JSON.stringify({action:u.pathname.endsWith('/catalog')?'catalog':'product',siteUser,actorEmail,payload:sku?{sku}:{}}),signal:AbortSignal.timeout(20000)});return out(await r.json(),r.status);}catch{return out({error:'Productcatalogus tijdelijk niet bereikbaar.'},503);}}
 if(request.method!=='POST')return out({error:'Alleen POST.'},405);
 if(request.headers.get('origin')!==u.origin)return out({error:'Niet toegestaan.'},403);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return out({error:'Ongeldige invoer.'},415);
 if(!env.PRINTCOM_FUNCTION_URL||!env.PRINTCOM_GATEWAY_KEY)return out({error:'De leverancierskoppeling is nog niet aangesloten.'},503);
 let body;try{const raw=await request.text();if(raw.length>32000)throw Error();body=JSON.parse(raw);}catch{return out({error:'Ongeldige invoer.'},400);}
 const source=body?.spec;if(!source||typeof source!=='object'||Array.isArray(source))return out({error:'Brochurespecificaties ontbreken.'},400);
 const fields=['supplier','qty','format','innerPaper','coverPaper','coverType','coverPages','coverFormat','innerPages','innerPrinting','coverPrinting','innerFinish','coverFinish','looseInsert','binding','technique','productKind','sku','catalogOptions'];
 const spec=Object.fromEntries(fields.filter(k=>Object.hasOwn(source,k)).map(k=>[k,source[k]]));
 if(spec.productKind==='doeken-banners'){
  if(!/^[a-z0-9][a-z0-9-]{0,100}$/.test(spec.sku||''))return out({error:'Kies een Print.com-product.'},400);
  const call=async(action,payload)=>{
   const response=await fetcher(env.PRINTCOM_FUNCTION_URL,{method:'POST',
    headers:{'Content-Type':'application/json','x-supplier-gateway':env.PRINTCOM_GATEWAY_KEY},
    body:JSON.stringify({action,siteUser,actorEmail,payload}),signal:AbortSignal.timeout(15000)});
   const data=await response.json();
   if(!response.ok||!data.result)throw Error(data.error||'Print.com kon deze gegevens niet ophalen.');
   return data.result;
  };
  try{
   const product=await call('product',{sku:spec.sku});
   const mapped=mapPrintProduct(spec,product);
   const request={sku:mapped.sku,options:mapped.options};
   const price=await call('price',request);
   if(changedPrintChoices(mapped.options,price.options||{}).length)
    throw Error('Print.com heeft de gekozen uitvoering gewijzigd. Controleer de opties.');
   const amount=price.prices?.salesPrice;
   if(price.prices?.currency!=='EUR'||!Number.isFinite(amount)||amount<=0)
    throw Error('Print.com leverde geen geldige inkoopprijs in euro’s.');
   const deliveries=deliveryChoices(await call('shipping',request));
   if(!deliveries.length)throw Error('Geen standaardlevering naar Stunnenberg beschikbaar.');
   return out({supplier:'print.com',sku:mapped.sku,checkedAt:new Date().toISOString(),product:amount,currency:'EUR',
    vatIncluded:false,rows:mapped.rows,options:price.options,deliveries,destination:'Stunnenberg · Einsteinweg 8 · 6662 PW Elst',notes:[]});
  }catch(error){return out({error:String(error?.message||'De prijsopvraag is niet gelukt.').slice(0,2000)},422);}
 }
 try{const r=await fetcher(env.PRINTCOM_FUNCTION_URL,{method:'POST',headers:{'Content-Type':'application/json','x-supplier-gateway':env.PRINTCOM_GATEWAY_KEY},body:JSON.stringify({action:'quote',siteUser,actorEmail,payload:{spec}}),signal:AbortSignal.timeout(55000)});return out(await r.json(),r.status);}catch{return out({error:'De prijsopvraag is niet gelukt. De bestaande inkoopprijs blijft behouden.'},503);}
}
