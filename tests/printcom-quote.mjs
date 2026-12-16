import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
import {printcomRoute} from '../worker/printcom.mjs';
globalThis.crypto??=webcrypto;
const modelURL='data:text/javascript;base64,'+Buffer.from(await readFile('supabase/functions/printcom/brochure.ts','utf8')).toString('base64');
const {mapBrochure,changedChoices}=await import(modelURL);
const source=(await readFile('supabase/functions/printcom/index.ts','utf8')).replace("'./brochure.ts'",JSON.stringify(modelURL));
const {createPrintcomHandler}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const catalog=JSON.parse(await readFile('tests/fixtures/printcom-brochure.json','utf8'));
const spec={supplier:'print.com',qty:50,format:'A4',innerPaper:'MC 130 silk',innerPages:48,coverType:'self',coverPages:0,coverFormat:'A4',innerPrinting:'fc/fc',coverPrinting:'fc/fc',innerFinish:[],coverFinish:[],looseInsert:false,binding:'hechten',technique:'HP Indigo'};
const mapped=mapBrochure(spec,catalog);assert.equal(mapped.options.material,'135gr_silk_mc');assert.equal(mapped.options.pages,'48');assert.equal(mapped.options.copies,50);assert.equal(mapped.options.printingmethod,'digital');
for(const bad of [{innerPaper:'132 grs MC silk'},{format:'A4 plus'},{innerPrinting:'anders'},{innerFinish:['vernis']},{looseInsert:true},{coverType:'none'}])assert.throws(()=>mapBrochure({...spec,...bad},catalog));
assert.deepEqual(changedChoices(mapped.options,{...mapped.options,cover_material:'135gr_silk_mc',cover_material_selfcover:true,copies:50,pages:48}),[]);
assert.deepEqual(changedChoices(mapped.options,{...mapped.options,material:'170gr_silk_mc'}),['material']);
const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('gateway'))).toString('hex');
let mode='ok',calls=[];
const handler=createPrintcomHandler({env:()=> 'supplier-key',expectedHash:hash,fetcher:async(url,opts)=>{calls.push({url,opts});if(!url.includes('/price')&&!url.includes('/shipping/'))return Response.json(catalog);if(url.endsWith('/price')){const sent=JSON.parse(opts.body).options;return Response.json({options:{...sent,...(mode==='changed'?{material:'other'}:{})},prices:{salesPrice:193.64,normalPrice:220.05,currency:mode==='currency'?'USD':'EUR'},includes:{standard_bundle:'yes'}});}if(mode==='shipping-failed')return Response.json({}, {status:503});return Response.json({results:[{deliveryDate:'2026-11-25',possibilities:[{method:'DHG_EUROPLUS',urgency:'standard',price:{cost:6.95,urgency:0},allowedDeliveryPromises:[0],latestDeliveryDates:{0:'2026-11-26'},submission:'2026-11-20T12:00:00Z'},{method:'EXPRESS',urgency:'urgent',price:{cost:100,urgency:10},allowedDeliveryPromises:[0]}]}]});}});
const send=s=>handler(new Request('https://test.invalid',{method:'POST',headers:{'x-supplier-gateway':'gateway'},body:JSON.stringify({action:'quote',siteUser:'owner',actorEmail:'arnoud@stunnenberg.nl',payload:{spec:s}})}));
let r=await send(spec);assert.equal(r.status,200);let q=await r.json();assert.equal(q.product,193.64);assert.equal(q.deliveries.length,1);assert.equal(q.deliveries[0].cost,6.95);assert.equal(Math.round((q.product+q.deliveries[0].cost)*100)/100,200.59);assert.equal(q.vatIncluded,false);assert.equal(calls.length,3);
for(const value of ['changed','currency','shipping-failed']){mode=value;r=await send(spec);assert.equal(r.status,422);assert.ok((await r.json()).error);}
mode='ok';const before=calls.length;r=await send({...spec,innerPaper:'unsupported'});assert.equal(r.status,422);assert.equal(calls.length,before+1);
const proxyEnv={PRINTCOM_FUNCTION_URL:'https://function.test',PRINTCOM_GATEWAY_KEY:'gateway'};let forwarded;
const request=(extra={},origin='https://portal.test')=>new Request('https://portal.test/api/printcom/quote',{method:'POST',headers:{'content-type':'application/json',origin,'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'arnoud@stunnenberg.nl',...extra},body:JSON.stringify({spec:{...spec,email:'do-not-send@example.test',memo:'do not send'},actorEmail:'other@example.test'})});
assert.equal((await printcomRoute(request({'oai-authenticated-user-email':'other@example.test'}),proxyEnv)).status,403);
assert.equal((await printcomRoute(request({},'https://evil.test'),proxyEnv)).status,403);
r=await printcomRoute(request(),proxyEnv,async(url,opts)=>{forwarded=JSON.parse(opts.body);return handler(new Request(url,opts));});assert.equal(r.status,200);assert.equal(forwarded.actorEmail,'arnoud@stunnenberg.nl');assert.equal(forwarded.payload.spec.email,undefined);assert.equal(forwarded.payload.spec.memo,undefined);
console.log('PASS: exact catalogue matching, selfcover/total pages, missing choices, changed supplier options, shipping/currency failures, authenticated proxy and product-only disclosure.');

const clothSpec={supplier:'print.com',productKind:'doeken-banners',sku:'fabric-banner',technique:'Inkjet',catalogOptions:{copies:3}};
const clothProduct={sku:'fabric-banner',active:true,name:'Fabric banner',properties:[
 {slug:'copies',title:'Aantal',required:true,min:1,max:50},
 {slug:'printingmethod',title:'Druktechniek',options:[{slug:'inkjet'}]}
]};
const clothActions=[];
const clothRequest=new Request('https://portal.test/api/printcom/quote',{method:'POST',
 headers:{origin:'https://portal.test','content-type':'application/json',
  'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'arnoud@stunnenberg.nl'},
 body:JSON.stringify({spec:clothSpec})});
const clothResponse=await printcomRoute(clothRequest,proxyEnv,async(url,options)=>{
 const {action,payload}=JSON.parse(options.body);
 clothActions.push(action);
 if(action==='product')return Response.json({result:clothProduct});
 assert.deepEqual(payload,{sku:'fabric-banner',options:{copies:3,printingmethod:'inkjet'}});
 if(action==='price')return Response.json({result:{options:payload.options,prices:{currency:'EUR',salesPrice:42}}});
 assert.equal(action,'shipping');
 return Response.json({result:{results:[{deliveryDate:'2026-12-18',possibilities:[{
  method:'DHG_EUROPLUS',urgency:'standard',allowedDeliveryPromises:[0],price:{cost:6.95,urgency:0}
 }]}]}});
});
assert.equal(clothResponse.status,200);
const clothPrice=await clothResponse.json();
assert.equal(clothPrice.product,42);
assert.equal(clothPrice.deliveries[0].cost,6.95);
assert.deepEqual(clothActions,['product','price','shipping']);
