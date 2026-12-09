import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWorker} from '../worker/index.mjs';
const owner={'oai-authenticated-user-id':'site-user-1','oai-authenticated-user-email':'arnoud@stunnenberg.nl'},key='dummy-only-not-a-real-google-key';let called=0,last;
const api=createWorker({}, {fetch:async(url,options)=>{called++;last={url,options};return Response.json({routes:[{distanceMeters:30500,duration:'1800s'}]});}});
const req=(body,headers={})=>new Request('https://site.example/api/maps/route',{method:'POST',headers:{...owner,'Content-Type':'application/json',Origin:'https://site.example',...headers},body:JSON.stringify(body)});
const env={GOOGLE_MAPS_API_KEY:key};
assert.equal((await api.fetch(new Request('https://site.example/api/maps/status'))).status,403);
assert.equal((await api.fetch(new Request('https://site.example/api/maps/status',{headers:owner}),{})).status,200);
assert.deepEqual(await (await api.fetch(new Request('https://site.example/api/maps/status',{headers:owner}),{})).json(),{configured:false,provider:'Google Routes API'});
assert.equal((await api.fetch(req({from:'Elst',to:'Arnhem'}),{})).status,503);assert.equal(called,0);
assert.equal((await api.fetch(req(null),env)).status,400);assert.equal((await api.fetch(req({from:'',to:'Arnhem'}),env)).status,400);
assert.equal((await api.fetch(req({from:'Elst',to:'Arnhem'},{Origin:'https://other.example'}),env)).status,403);
assert.equal((await api.fetch(req({from:'Elst',to:'Arnhem'},{'oai-authenticated-user-email':'other@example.com'}),env)).status,403);
assert.equal((await api.fetch(req({from:'x'.repeat(5000),to:'Arnhem'}),env)).status,400);
const response=await api.fetch(req({from:'Einsteinweg 8, Elst',to:'Arnhem'}),env),result=await response.json();assert.equal(response.status,200);assert.equal(result.distanceKm,31);assert.equal(result.hours,.5);assert.equal(result.durationSeconds,1800);assert.equal(result.distanceMeters,30500);
assert.equal(last.url,'https://routes.googleapis.com/directions/v2:computeRoutes');assert.equal(last.options.headers['X-Goog-Api-Key'],key);assert.equal(last.options.headers['X-Goog-FieldMask'],'routes.distanceMeters,routes.duration');assert.equal(JSON.parse(last.options.body).routingPreference,'TRAFFIC_UNAWARE');assert.ok(!JSON.stringify(result).includes(key));
const denied=createWorker({}, {fetch:async()=>Response.json({error:{message:'do not leak '+key}},{status:403})});const error=await denied.fetch(req({from:'Elst',to:'Arnhem'}),env);assert.equal(error.status,502);assert.ok(!(await error.text()).includes(key));
for(const [reason,text] of [['SERVICE_DISABLED','niet ingeschakeld'],['BILLING_DISABLED','Facturering'],['API_KEY_HTTP_REFERRER_BLOCKED','websitebeperking'],['API_KEY_IP_ADDRESS_BLOCKED','IP-adres'],['API_KEY_SERVICE_BLOCKED','geen toegang'],['API_KEY_INVALID','herkent']]){
 const upstream=createWorker({}, {fetch:async()=>Response.json({error:{message:'do not leak '+key,details:[{reason,metadata:{key,consumer:'private-project'}}]}},{status:403})});
 const denied=await upstream.fetch(req({from:'Elst',to:'Arnhem'}),env),body=await denied.json();assert.equal(body.code,reason);assert.match(body.error,new RegExp(text));assert.equal(body.upstreamStatus,403);assert.ok(!JSON.stringify(body).includes(key));assert.ok(!JSON.stringify(body).includes('private-project'));
}
const missing=createWorker({}, {fetch:async()=>Response.json({routes:[]})});assert.equal((await missing.fetch(req({from:'Elst',to:'Arnhem'}),env)).status,422);
for(let i=1;i<15;i++)assert.equal((await api.fetch(req({from:'Elst',to:'Arnhem'}),env)).status,200);assert.equal((await api.fetch(req({from:'Elst',to:'Arnhem'}),env)).status,429);
const built=await readFile(new URL('../dist/server/index.js',import.meta.url),'utf8');assert.ok(!built.includes('PRIVATE KEY'));const deployed=(await import('data:text/javascript;base64,'+Buffer.from(built).toString('base64'))).default;
assert.equal(typeof deployed.fetch,'function');const html=await deployed.fetch(new Request('https://site.example/'));assert.equal(html.status,200);assert.match(await html.text(),/Stunnenberg/);const vehicle=await deployed.fetch(new Request('https://site.example/vehicle.js?v=1'));assert.equal(vehicle.status,200);assert.match(await vehicle.text(),/fetchRoute/);
const setup=await deployed.fetch(new Request('https://site.example/maps-key-instellen.html'));assert.equal(setup.status,200);assert.match(await setup.text(),/RSA-OAEP/);assert.equal((await deployed.fetch(new Request('https://site.example/.maps-setup/key.pem'))).status,404);
console.log('PASS: Worker assets, identity and origin guards, no-key status, body limits, Google Routes request, conversion, sanitized errors, request limits, and no private key in deployment. No live Google request made.');
