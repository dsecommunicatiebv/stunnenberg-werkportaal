import {catalogueItems,printProfiles,printProductMatches,publicPrintProduct} from './print-products.mjs';
import {quickSupplier} from './quick-suppliers.mjs';
import {printcomRoute} from './printcom.mjs';
const quickRound=v=>Math.round((v+Number.EPSILON)*100)/100;
export function customerSale(net,customerNumber,values={},prepressRate=95){
 if(!Number.isFinite(net)||net<=0)throw Error('Geen volledige prijs ontvangen.');
 const enabled=values.printDiscountEnabled??(customerNumber===3932),limits=[values.printLimit1??500,values.printLimit2??1000,values.printLimit3??2500].map(Number),discounts=[values.printDiscount1??10,values.printDiscount2??12,values.printDiscount3??14,values.printDiscount4??15].map(Number);
 const markup=enabled?Number(values.printFixedMarkup??45):[[250,50],[500,45],[1000,40],[2500,35],[5000,30],[10000,25]].find(([limit])=>net<=limit)?.[1];
 if(typeof enabled!=='boolean'||!Number.isFinite(markup)||markup<0||markup>100||limits.some(x=>!Number.isFinite(x)||x<=0)||limits[0]>=limits[1]||limits[1]>=limits[2]||discounts.some(x=>!Number.isFinite(x)||x<0||x>100)||!Number.isFinite(prepressRate)||prepressRate<=0)throw Error('Deze prijs moet door Stunnenberg worden berekend.');
 const grossProduction=quickRound(net*(1+markup/100)),index=limits.findIndex(x=>quickRound(grossProduction+quickRound(.25*prepressRate))<=x),discountPercent=enabled?discounts[index<0?3:index]:0,prepressAmount=quickRound(.25*prepressRate),grossSale=quickRound(grossProduction+prepressAmount),discountAmount=quickRound(grossSale*discountPercent/100),total=quickRound(grossSale-discountAmount);
 return {total,grossSale,discountScope:'total',grossProduction,discountPercent,discountAmount,prepressAmount,prepressHours:.25,vatIncluded:false,designIncluded:false};
}
export function customerBrochureSpec(input){
 if(!input||input.route!=='Drukwerk'||input.type!=='brochures')throw Error('Controleer je artikelkeuze.');
 if(input.services?.includes('design')&&input.designInput!=='check')throw Error('Opmaak vraagt om een beoordeling.');
 if(input.brochureCleanCut===false||input.brochureDrill&&input.brochureDrill!=='none'||input.brochureBundle&&input.brochureBundle!=='none'||input.brochureSeal&&input.brochureSeal!=='none')throw Error('Extra afwerking moet worden beoordeeld en meegerekend.');
 if(input.coverType==='self'&&input.brochureCoverFinish&&input.brochureCoverFinish!=='none')throw Error('Veredeling op selfcover moet apart worden beoordeeld.');
 if(input.description?.trim()||input.finish?.trim()||input.files?.length)throw Error('Aanvullende wensen of bestanden vragen om een beoordeling.');
 if(!['hechten','verlijmen'].includes(input.brochureBinding)||!['auto','Digitaal','HP Indigo','Inkjet','offset'].includes(input.brochureTechnique||'auto'))throw Error('Kies een uitvoering of laat ons adviseren.');
 const total=Object.hasOwn(input,'brochurePages')?Number(input.brochurePages):null;if(total!==null&&(!Number.isSafeInteger(total)||total<8||total%4))throw Error('Controleer het totale aantal pagina’s.');const innerPages=total===null?Number(input.innerPages):input.coverType==='self'?total:total-4,coverPages=input.coverType==='separate'?(total===null?Number(input.coverPages):4):0;
 const formats={'A4 liggend':'A4 landscape','A5 liggend':'A5 landscape','Carré M':'carre_m','Carré L':'carre_l','Carré XL':'carre_xl','Scriptie':'scriptie','Scriptie liggend':'thesis_landscape'};if(typeof input.format!=='string'||input.format.length>150)throw Error('Controleer het paginaformaat.');const format=Object.hasOwn(formats,input.format)?formats[input.format]:input.format;
 return {supplier:'print.com',qty:Number(input.qty),format,innerPaper:input.innerPaper,innerPages,innerPrinting:input.innerPrinting==='fc'?'fc/fc':input.innerPrinting,coverType:input.coverType,coverPages,coverFormat:format,coverPaper:input.coverPaper,coverPrinting:input.coverPrinting==='fc'?'fc/fc':input.coverPrinting,innerFinish:[],coverFinish:input.brochureCoverFinish&&input.brochureCoverFinish!=='none'?[input.brochureCoverFinish]:[],looseInsert:false,binding:input.brochureBinding,technique:input.brochureTechnique||'auto'};
}
export function customerPrintSpec(productId,input){
 if(!Object.hasOwn(printProfiles,productId)||!input||input.route!=='Drukwerk'||input.printApi?.productId!==productId||input.quickProductId!==productId)throw Error('Controleer het artikel.');
 if(productId==='kaarten'&&Number(input.cardVariants||1)>1)throw Error('Meerdere namen moeten per soort worden beoordeeld.');
 if(input.services?.includes('design')&&!['check','check-file'].includes(input.designInput)||input.description?.trim()||input.files?.length)throw Error('Opmaak of aanvullende wensen vragen om beoordeling.');
 const {sku,options}=input.printApi;if(options?.size==='custom')throw Error('Een eigen formaat vraagt om een beoordeling.');if(typeof sku!=='string'||!/^[a-z0-9][a-z0-9_-]{0,100}$/.test(sku)||!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).length>100)throw Error('Controleer de productopties.');
 return {supplier:'print.com',productKind:productId,sku,catalogOptions:options,technique:'auto'};
}
export function createCustomerQuickRoute({directory={customers:[]},fetcher=fetch,now=Date.now}={}){
 const limits=new Map(),catalogCache=new Map(),out=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}}),fallback=reason=>out({available:false,reason,canRequest:true});
 async function agreement(env,siteUser,customerNumber){
  if(!env.WORKSPACE_FUNCTION_URL||!env.PERSONNEL_GATEWAY_KEY)throw Error('Centrale prijsafspraken ontbreken.');
  for(let offset=0;offset<1000;offset+=50){const r=await fetcher(env.WORKSPACE_FUNCTION_URL,{method:'POST',headers:{'Content-Type':'application/json','x-personnel-gateway':env.PERSONNEL_GATEWAY_KEY,apikey:env.PERSONNEL_PUBLISHABLE_KEY||''},body:JSON.stringify({action:'read',siteUser,payload:{kind:'customerRecords',offset,actorEmail:'arnoud@stunnenberg.nl'}}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Prijsafspraken zijn niet bereikbaar.');const result=await r.json();if(!Array.isArray(result.records)||typeof result.more!=='boolean')throw Error('Ongeldige prijsafspraken.');const row=result.records.find(x=>x.id===customerNumber+':company:default');if(row)return row.deleted?{}:row.data?.values||{};if(!result.more)return {};}
  throw Error('Prijsafspraken kunnen niet volledig worden gecontroleerd.');
 }
 return async(request,env)=>{
  const user=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email')?.toLowerCase(),url=new URL(request.url);
  // The current deployment is an owner-only preview. Do not broaden this into public customer access.
  if(!user||email!=='arnoud@stunnenberg.nl')return out({error:'Deze prijspreview is alleen beschikbaar in de interne demonstratie.'},403);
  if(url.pathname==='/api/customer-quick/catalog'){
   if(request.method!=='GET')return out({error:'Alleen GET.'},405);if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return out({error:'Niet toegestaan.'},403);
   const kind=url.searchParams.get('productId')||'',sku=url.searchParams.get('sku')||'';if(!Object.hasOwn(printProfiles,kind))return out({error:'Onbekend artikel.'},400);
   try{const key=env.PRINTCOM_FUNCTION_URL||'';let catalog=catalogCache.get(key);if(!catalog||catalog.expires<now()){const r=await printcomRoute(new Request(url.origin+'/api/printcom/catalog',{headers:request.headers}),env,fetcher);if(!r.ok)throw Error();catalog={products:catalogueItems((await r.json()).result),expires:now()+15*60000};catalogCache.set(key,catalog);}
    const products=catalog.products.filter(p=>p.active!==false&&printProductMatches(kind,p)).map(p=>({sku:p.sku,name:p.name||p.title||p.sku}));
    if(!products.length)return out({available:false,products:[],reason:'Dit artikel is nog niet eenduidig in de actuele catalogus gevonden.'});
    if(!sku)return out({available:true,products});if(!products.some(p=>p.sku===sku))return out({error:'Dit product past niet bij het artikel.'},400);
    const r=await printcomRoute(new Request(url.origin+'/api/printcom/product?sku='+encodeURIComponent(sku),{headers:request.headers}),env,fetcher);if(!r.ok)throw Error();return out({available:true,product:publicPrintProduct(kind,(await r.json()).result)});
   }catch{return out({available:false,products:[],reason:'De productopties zijn nu niet beschikbaar. Je kunt je wensen als prijsaanvraag doorgeven.'});}
  }
  if(request.method!=='POST')return out({error:'Alleen POST.'},405);
  if(request.headers.get('origin')!==url.origin)return out({error:'Niet toegestaan.'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return out({error:'Ongeldige invoer.'},415);
  let input;try{const length=Number(request.headers.get('content-length')||0);if(length>32000)throw Error();const reader=request.body.getReader();let bytes=0,chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>32000){await reader.cancel();throw Error();}chunks.push(value);}const body=new Uint8Array(bytes);let offset=0;for(const c of chunks){body.set(c,offset);offset+=c.length;}input=JSON.parse(new TextDecoder().decode(body));}catch{return out({error:'De invoer is ongeldig of te groot.'},400);}
  const product=quickSupplier(input.productId),customerNumber=Number(input.customerNumber);
  if(!product)return out({error:'Onbekend artikel.'},400);
  if(!Number.isSafeInteger(customerNumber)||!directory.customers.some(c=>Number(c.number)===customerNumber&&!c.blocked))return out({error:'Klantkoppeling ontbreekt.'},403);
  if(!product.priceEnabled)return fallback('Voor dit artikel werken wij je prijsaanvraag persoonlijk uit. Je ingevulde wensen blijven behouden.');
  const count=limits.get(user)||{start:now(),count:0};if(now()-count.start>60000){count.start=now();count.count=0;}if(count.count>=5)return fallback('Er zijn kort na elkaar meerdere prijzen opgevraagd. Probeer straks opnieuw of stuur je aanvraag door.');count.count++;limits.set(user,count);
  let spec;try{spec=input.productId==='brochures'?customerBrochureSpec(input.input):customerPrintSpec(input.productId,input.input);}catch{return fallback('Deze uitvoering vraagt om een beoordeling door Stunnenberg. Je kunt dezelfde invoer als prijsaanvraag versturen.');}
  try{
   const values=await agreement(env,user,customerNumber);
   // Auto means compare only verified catalogue methods; no guessed supplier option is sent.
   const methods=spec.technique==='auto'?['Digitaal','Inkjet','offset']:[spec.technique];
   const results=await Promise.allSettled(methods.map(async technique=>{const response=await printcomRoute(new Request(url.origin+'/api/printcom/quote',{method:'POST',headers:{'Content-Type':'application/json',Origin:url.origin,'oai-authenticated-user-id':user,'oai-authenticated-user-email':email},body:JSON.stringify({spec:{...spec,technique}})}),env,fetcher);const q=await response.json();if(!response.ok){if(typeof q.error==='string'&&/^Print\.com heeft keuzes gewijzigd \([a-z0-9_, .-]+\)/i.test(q.error))return {validation:q.error.match(/\(([^)]+)\)/)[1]};if(typeof q.error==='string'&&/^Vul de vereiste keuzes in: [a-z0-9_, .-]+$/i.test(q.error))return {validation:q.error.slice(25)};return null;}return q.currency==='EUR'&&Number.isFinite(q.product)&&q.product>0&&Array.isArray(q.deliveries)&&q.deliveries.length?q:null;}));
   const quotes=results.filter(r=>r.status==='fulfilled'&&r.value&&!r.value.validation).map(r=>r.value);
   if(!quotes.length){const reason=results.find(r=>r.status==='fulfilled'&&r.value?.validation)?.value.validation;if(reason)return fallback('De prijscontrole vraagt om controle van deze productinstellingen: '+reason+'. Je invoer blijft behouden.');return fallback('Voor deze combinatie is geen passende directe prijs beschikbaar. Laat Stunnenberg je aanvraag uitwerken.');}
   let bestStandard=null,lowestPurchase=Infinity;
   for(const q of quotes)for(const d of q.deliveries){if(!Number.isFinite(d.cost)||d.cost<0||!/^20\d\d-\d\d-\d\d$/.test(d.date)||!/^20\d\d-\d\d-\d\d$/.test(d.latest))continue;let sale;try{sale=customerSale(quickRound(q.product+d.cost),customerNumber,values,Number(env.CUSTOMER_PREPRESS_RATE||95));}catch{continue;}const offer={date:d.date,latest:d.latest,...sale};const net=quickRound(q.product+d.cost);if(net<lowestPurchase||net===lowestPurchase&&d.date.localeCompare(bestStandard.date)<0){lowestPurchase=net;bestStandard=offer;}}
   const offers=bestStandard?[bestStandard]:[];if(!offers.length)throw Error();
   const quote={productId:input.productId,customerNumber,createdAt:new Date(now()).toISOString(),expiresAt:new Date(now()+15*60000).toISOString(),offers,delivery:'Op te halen bij Stunnenberg in Elst',conditions:['Inclusief verzending naar Stunnenberg.','Prijzen exclusief btw en exclusief opmaakkosten.','Productie start na akkoord op de proef. De leverdatum wordt bij opdracht bevestigd.']};
   return out({available:true,quote});
  }catch{return fallback('De prijs kan nu niet betrouwbaar worden opgehaald. Je invoer blijft behouden; laat Stunnenberg de aanvraag uitwerken.');}
 };
}
