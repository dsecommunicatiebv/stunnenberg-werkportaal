import {cloudRoute} from './cloud.mjs';
import {printcomRoute} from './printcom.mjs';
import {personnelCall,personnelRoute} from './personnel.mjs';
import {capacityRange} from './capacity.mjs';
const GOOGLE_ROUTES='https://routes.googleapis.com/directions/v2:computeRoutes';
const OWNER_EMAIL='arnoud@stunnenberg.nl';
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
// Return only known diagnostics; never forward provider messages, project IDs or keys.
async function routeFailure(response){
 let detail;try{detail=await response.json();}catch{}
 const reasons=(detail?.error?.details||[]).map(d=>d?.reason).filter(r=>typeof r==='string'),message=String(detail?.error?.message||'');
 const messages={
 SERVICE_DISABLED:'Routes API is niet ingeschakeld in het Google Cloud-project van deze sleutel. Schakel Routes API in.',
 BILLING_DISABLED:'Facturering is niet actief voor het Google Cloud-project van deze sleutel. Controleer de gekoppelde factureringsaccount.',
 BILLING_NOT_ACTIVE:'De Google-factureringsaccount is niet actief. Controleer de facturering in Google Cloud.',
 API_KEY_HTTP_REFERRER_BLOCKED:'De API-key heeft een websitebeperking. Deze routeberekening draait op de server en vereist een daarvoor geschikte sleutel.',
 API_KEY_IP_ADDRESS_BLOCKED:'Google blokkeert het IP-adres van de appserver. Controleer de IP-beperking van deze API-key.',
 API_KEY_SERVICE_BLOCKED:'De API-key geeft geen toegang tot Routes API. Controleer de toegestane APIs bij de sleutel.',
 API_KEY_INVALID:'Google herkent deze API-key niet. Controleer of de ingestelde sleutel nog geldig is.',
 API_KEY_EXPIRED:'De API-key is verlopen. Laat de beheerder de serversleutel bijwerken.',
 API_KEY_NOT_FOUND:'Google kan deze API-key niet vinden. Controleer of de sleutel nog bestaat.',
 CONSUMER_INVALID:'Google herkent het gekoppelde Cloud-project niet. Controleer het project van deze sleutel.',
 RATE_LIMIT_EXCEEDED:'De Google-routelimiet is bereikt. Controleer het gebruik en de ingestelde quota.'
 };
 let code=reasons.find(r=>Object.hasOwn(messages,r));
 if(!code){if(/billing.*(disabled|not enabled|not active)|enable billing/i.test(message))code='BILLING_DISABLED';else if(/referer|referrer/i.test(message))code='API_KEY_HTTP_REFERRER_BLOCKED';else if(/API.*(not been used|disabled)|service.*disabled/i.test(message))code='SERVICE_DISABLED';else if(/API key not valid|invalid API key/i.test(message))code='API_KEY_INVALID';}
 if(!code)code=response.status===429?'RATE_LIMIT_EXCEEDED':response.status===401||response.status===403?'GOOGLE_PERMISSION_DENIED':'GOOGLE_ROUTE_ERROR';
 console.error('Google Routes request failed',JSON.stringify({code,upstreamStatus:response.status}));
 return json({code,upstreamStatus:response.status,error:messages[code]||'Google heeft de routeaanvraag geweigerd (HTTP '+response.status+'). De sleutel is geregistreerd; de precieze oorzaak kon niet worden vastgesteld.'},502);
}
function authorised(request,env){const user=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email')?.toLowerCase();const allowed=String(env.MAPS_ALLOWED_EMAILS||OWNER_EMAIL).split(',').map(x=>x.trim().toLowerCase());return !!user&&!!email&&allowed.includes(email);}
function address(value){if(typeof value!=='string')return null;const v=value.trim();return v.length>=3&&v.length<=300&&!/[\x00-\x1f]/.test(v)?v:null;}
async function smallJson(request){const reader=request.body?.getReader();if(!reader)throw Error('body');let length=0,parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>4096){await reader.cancel();throw Error('size');}parts.push(value);}}finally{reader.releaseLock();}const bytes=new Uint8Array(length);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.byteLength;}return JSON.parse(new TextDecoder().decode(bytes));}
export function createWorker(assets={},options={}){
 const directory=options.directory||{customers:[],contacts:[],addresses:[],colors:[]};
 function directoryRoute(request){const u=new URL(request.url);if(!request.headers.get('oai-authenticated-user-id')||request.headers.get('oai-authenticated-user-email')?.toLowerCase()!==OWNER_EMAIL)return json({error:'Alleen de interne beheerder kan klantgegevens opvragen.'},403);if(request.method!=='GET')return json({error:'Alleen lezen is toegestaan.'},405);if(request.headers.get('origin')&&request.headers.get('origin')!==u.origin)return json({error:'Niet toegestaan.'},403);if(u.pathname==='/api/directory/search'){const q=(u.searchParams.get('q')||'').trim().toLowerCase();if(q.length<2||q.length>100)return json({customers:[]});return json({customers:directory.customers.filter(c=>!c.blocked&&(`${c.number} ${c.name} ${c.searchName}`.toLowerCase().includes(q))).slice(0,30).map(c=>({number:c.number,name:c.name,city:c.city}))});}if(u.pathname==='/api/directory/customer'){const n=Number(u.searchParams.get('number'));if(!Number.isSafeInteger(n)||n<=0)return json({error:'Ongeldig klantnummer.'},400);const customer=directory.customers.find(c=>c.number===n);if(!customer)return json({error:'Klant niet gevonden.'},404);return json({customer,contacts:directory.contacts.filter(c=>c.customerNumber===n),addresses:directory.addresses.filter(c=>c.customerNumber===n),colors:directory.colors.filter(c=>c.customerNumber===n),billing:(directory.billing||[]).filter(c=>c.customerNumber===n)});}return json({error:'Niet gevonden.'},404);}
 async function yearCardsRoute(request,env){const u=new URL(request.url);if(!request.headers.get('oai-authenticated-user-id')||request.headers.get('oai-authenticated-user-email')?.toLowerCase()!==OWNER_EMAIL)return json({error:'Jaaroverzichten zijn alleen beschikbaar voor de interne beheerder.'},403);if(request.method!=='GET')return json({error:'Alleen lezen is toegestaan.'},405);if(request.headers.get('origin')&&request.headers.get('origin')!==u.origin)return json({error:'Niet toegestaan.'},403);let activeCapacity;try{activeCapacity=await currentCapacity(request,env);}catch{return json({error:'Actuele personeelsgegevens kunnen niet worden opgehaald.'},503);}const archive=options.yearCards;if(!archive)return json({error:'Jaarkaarten ontbreken.'},503);const id=u.searchParams.get('personId'),year=u.searchParams.get('year');if(!id&&!year)return json({importDate:archive.importDate,people:archive.people.map(p=>({id:p.id,name:p.name,start:activeCapacity?.people.find(x=>x.id===p.id)?.start||'',years:p.cards.map(c=>c.year)})).concat((activeCapacity?.people||[]).filter(p=>!archive.people.some(a=>a.id===p.id)).map(p=>({id:p.id,name:p.name,start:p.start||'',years:[]})))});if(!id||!/^20\d\d$/.test(year||''))return json({error:'Kies een geldige medewerker en jaar.'},400);const people=id==='all'?archive.people:archive.people.filter(p=>p.id===id),cards=people.flatMap(p=>p.cards.filter(c=>c.year===Number(year)).map(c=>({...c,personId:p.id,name:p.name,file:p.file,start:activeCapacity?.people.find(x=>x.id===p.id)?.start||''})));if(!cards.length)return json({error:'Geen aangeleverde jaarkaart voor deze selectie.'},404);return json({source:archive.source,importDate:archive.importDate,cards});}
 async function currentCapacity(request,env){if(!env.PERSONNEL_GATEWAY_KEY)return options.capacity;const response=await personnelCall(env,'rosters',request.headers.get('oai-authenticated-user-id'));if(response.status!==200||!Array.isArray(response.data.people))throw Error('Actuele personeelsroosters kunnen niet worden opgehaald.');return {...options.capacity,people:response.data.people};}
 async function capacityRoute(request,env){const u=new URL(request.url);if(!request.headers.get('oai-authenticated-user-id')||request.headers.get('oai-authenticated-user-email')?.toLowerCase()!==OWNER_EMAIL)return json({error:'Capaciteit is alleen beschikbaar voor de interne beheerder.'},403);if(request.method!=='GET')return json({error:'Alleen lezen is toegestaan.'},405);if(request.headers.get('origin')&&request.headers.get('origin')!==u.origin)return json({error:'Niet toegestaan.'},403);if(!options.capacity)return json({error:'Roostergegevens ontbreken.'},503);try{const capacity=await currentCapacity(request,env);return json(capacityRange(capacity,u.searchParams.get('start'),u.searchParams.get('end')));}catch(e){return json({error:e.message},e.message.includes('Actuele personeels')?503:400);}}

 function ordersRoute(request){const u=new URL(request.url);if(!request.headers.get('oai-authenticated-user-id')||request.headers.get('oai-authenticated-user-email')?.toLowerCase()!==OWNER_EMAIL)return json({error:'Orderhistorie is alleen beschikbaar voor de interne beheerder.'},403);if(request.method!=='GET')return json({error:'Alleen lezen is toegestaan.'},405);if(request.headers.get('origin')&&request.headers.get('origin')!==u.origin)return json({error:'Niet toegestaan.'},403);if(!options.orderArchive)return json({error:'Orderexport ontbreekt.'},503);return json(options.orderArchive);}
 function montageRoute(request){
 const u=new URL(request.url);if(!request.headers.get('oai-authenticated-user-id')||request.headers.get('oai-authenticated-user-email')?.toLowerCase()!==OWNER_EMAIL)return json({error:'De monteurslogin is nog niet aangesloten. Deze demonstratie is alleen voor de beheerder.'},403);
 if(request.method!=='GET')return json({error:'Alleen lezen is toegestaan.'},405);if(request.headers.get('origin')&&request.headers.get('origin')!==u.origin)return json({error:'Niet toegestaan.'},403);
 const pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o?.[k]??'']));
 if(u.pathname==='/api/montage/customers'){const q=(u.searchParams.get('q')||'').trim().toLowerCase();return json({customers:q.length>=2&&q.length<=100?directory.customers.filter(c=>!c.blocked&&String(c.name).toLowerCase().includes(q)).slice(0,30).map(c=>pick(c,['number','name','city'])):[]});}
 if(u.pathname==='/api/montage/customer'){const n=Number(u.searchParams.get('number')),c=directory.customers.find(c=>c.number===n&&!c.blocked);if(!c)return json({error:'Klant niet gevonden.'},404);return json({customer:pick(c,['number','name','street','postalCode','city','country','phone','mobile','email']),contacts:directory.contacts.filter(x=>x.customerNumber===n).map(x=>pick(x,['id','name','role','phone','mobile','email','default'])),addresses:directory.addresses.filter(x=>x.customerNumber===n).map(x=>pick(x,['id','name','street','postalCode','city','country','contact','phone','mobile','email','default']))});}
 if(u.pathname==='/api/montage/order'){const n=u.searchParams.get('number')||'';if(!/^[1-9][0-9]{0,9}$/.test(n))return json({error:'Vul een geldig ordernummer in.'},400);const groups=(options.orderArchive?.groups||[]).filter(g=>String(g.number)===n).map(g=>({key:g.key,number:g.number,route:g.route,client:g.client,customerNumber:g.customerNumber,description:g.description,partial:!!g.partial,lines:(g.lines||[]).map(l=>pick(l.order||l,['id','subject','qty','format','material','kenteken'])),references:(g.sources||[]).filter(x=>x.sourceTable==='t_belettering_orders').map(x=>pick(x,['po','reference','orderDate','status']))}));return json({groups,snapshotDate:options.orderArchive?.snapshotDate||'',partial:true});}
 return json({error:'Niet gevonden.'},404);
 }
 const upstream=options.fetch||globalThis.fetch;const limits=new Map();
 async function route(request,env){
  if(!authorised(request,env))return json({error:'Alleen de aangemelde beheerder kan routegegevens ophalen.'},403);
  const url=new URL(request.url);
  if(url.pathname==='/api/maps/status'&&request.method==='GET')return json({configured:!!String(env.GOOGLE_MAPS_API_KEY||'').trim(),provider:'Google Routes API'});
  if(request.method!=='POST')return json({error:'Gebruik een POST-aanvraag.'},405);
  const origin=request.headers.get('origin');if(origin&&origin!==url.origin)return json({error:'Deze aanvraag is niet toegestaan.'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Ongeldig aanvraagformaat.'},415);
  let input;try{input=await smallJson(request);}catch{return json({error:'De adresaanvraag is ongeldig of te groot.'},400);}
  const from=address(input?.from),to=address(input?.to);if(!from||!to)return json({error:'Vul een volledig vertrek- en bestemmingsadres in.'},400);
  const key=String(env.GOOGLE_MAPS_API_KEY||'').trim();if(!key)return json({error:'Google Maps is nog niet ingesteld. De serverbeheerder moet GOOGLE_MAPS_API_KEY als geheim configureren.',code:'MAPS_NOT_CONFIGURED'},503);
  const user=request.headers.get('oai-authenticated-user-id'),now=Date.now();let counter=limits.get(user);if(!counter||now-counter.start>=60000){counter={start:now,count:0};limits.set(user,counter);}if(counter.count>=15)return json({error:'Even wachten: maximaal 15 routeberekeningen per minuut.'},429);counter.count++;
  if(limits.size>1000)for(const [id,c] of limits)if(now-c.start>60000)limits.delete(id);
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const response=await upstream(GOOGLE_ROUTES,{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':key,'X-Goog-FieldMask':'routes.distanceMeters,routes.duration'},body:JSON.stringify({origin:{address:from},destination:{address:to},travelMode:'DRIVE',routingPreference:'TRAFFIC_UNAWARE',languageCode:'nl-NL',units:'METRIC'}),signal:controller.signal});
   if(!response.ok)return await routeFailure(response);
   const data=await response.json(),r=data.routes?.[0],duration=typeof r?.duration==='string'?r.duration.match(/^(\d+(?:\.\d+)?)s$/):null;
   if(!r||!Number.isFinite(r.distanceMeters)||r.distanceMeters<0||!duration)return json({error:'Google Maps heeft geen bruikbare autoroute gevonden.'},422);
   const seconds=Number(duration[1]);if(!Number.isFinite(seconds))return json({error:'De ontvangen reistijd is ongeldig.'},502);
   return json({from,to,distanceMeters:r.distanceMeters,durationSeconds:seconds,distanceKm:Math.round(r.distanceMeters/1000),hours:Math.round(seconds/36)/100,provider:'Google Maps',traffic:'zonder actuele verkeersdruk',calculatedAt:new Date().toISOString()});
  }catch{return json({error:controller.signal.aborted?'Google Maps reageert niet op tijd. Probeer opnieuw.':'Google Maps is tijdelijk niet bereikbaar.'},502);}finally{clearTimeout(timeout);}
 }
 function accessPreviewRoute(request,url){
  if(!request.headers.get('oai-authenticated-user-id')||request.headers.get('oai-authenticated-user-email')?.toLowerCase()!==OWNER_EMAIL)return json({error:'Alleen de interne beheerder kan de Access-proef bekijken.'},403);
  if(request.method!=='GET')return json({error:'Alleen lezen is toegestaan.'},405);
  const preview=options.accessPreview;
  if(!preview)return json({error:'De proefgegevens zijn nog niet beschikbaar.'},404);
  const {customers,contacts,addresses,suppliers}=preview;
  if(url.pathname==='/api/access-preview/customer'){
   const number=Number(url.searchParams.get('number'));
   if(!Number.isSafeInteger(number)||number<=0)return json({error:'Ongeldig klantnummer.'},400);
   const customer=customers.find(row=>row.number===number);
   if(!customer)return json({error:'Klant niet gevonden in de proef.'},404);
   return json({customer,contacts:contacts.filter(row=>row.customerNumber===number),addresses:addresses.filter(row=>row.customerNumber===number)});
  }
  if(url.pathname!=='/api/access-preview')return json({error:'Niet gevonden.'},404);
  const query=(url.searchParams.get('q')||'').trim().toLowerCase();
  if(query.length>100)return json({error:'Gebruik maximaal 100 tekens.'},400);
  const matching=query.length<2?[]:customers.filter(row=>[row.number,row.name,row.searchName,row.city].join(' ').toLowerCase().includes(query));
  return json({counts:{customers:customers.length,contacts:contacts.length,addresses:addresses.length},suppliers,total:matching.length,customers:matching.slice(0,30).map(({number,name,city})=>({number,name,city}))});
 }
 return {async fetch(request,env={}){const u=new URL(request.url);if(u.pathname==='/api/access-preview'||u.pathname.startsWith('/api/access-preview/'))return accessPreviewRoute(request,u);if(u.pathname.startsWith('/api/printcom/'))return printcomRoute(request,env);if(u.pathname.startsWith('/api/cloud/'))return cloudRoute(request,env);if(u.pathname.startsWith('/api/personnel/'))return personnelRoute(request,env,undefined,options.yearCards);if(u.pathname.startsWith('/api/montage/'))return montageRoute(request);if(u.pathname==='/api/orders/archive')return ordersRoute(request);if(u.pathname==='/api/planning/year-cards')return yearCardsRoute(request,env);if(u.pathname==='/api/planning/capacity')return capacityRoute(request,env);if(u.pathname.startsWith('/api/directory/'))return directoryRoute(request);if(['/api/maps/route','/api/maps/status'].includes(u.pathname))return route(request,env);if(u.pathname.startsWith('/api/'))return json({error:'Niet gevonden.'},404);if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});let path;try{path=decodeURIComponent(u.pathname);}catch{return new Response('Invalid path',{status:400});}if(path==='/')path='/index.html';const asset=assets[path];if(!asset)return new Response('Niet gevonden',{status:404});const headers={'Content-Type':asset.type,'X-Content-Type-Options':'nosniff','Cache-Control':/\.(woff2|png|jpg|svg|ico)$/.test(path)?'private, max-age=86400':'no-cache'};const body=request.method==='HEAD'?null:Uint8Array.from(atob(asset.data),c=>c.charCodeAt(0));return new Response(body,{headers});}};
}
