import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {createRosterStore} from '../server/roster-store.mjs';
import {createPlanningRosterHandler} from '../supabase/functions/planning-rosters/index.ts';
import {createWorker} from '../worker/index.mjs';

test('availability displays the authenticated central roster without a local corrections export',async()=>{
 const gateway='test-gateway';
 const owner={id:'owner',email:'arnoud@stunnenberg.nl'};
 const headers={'oai-authenticated-user-id':owner.id,'oai-authenticated-user-email':owner.email};
 const day='2026-12-14';
 const profile={id:'P1',name:'Testmedewerker',department:'Studio',roster:[0,8,8,8,8,8,0],capacity_percentage:100,in_service:true,removed:false};
 const edge=createPlanningRosterHandler({
  expectedHash:createHash('sha256').update(gateway).digest('hex'),
  env:key=>key==='SUPABASE_URL'?'https://database.example':'test-key',
  fetcher:async(url,request)=>{
   if(url.pathname==='/auth/v1/user'){
    if(request.headers.Authorization!=='Bearer valid-token')return Response.json({}, {status:401});
    return Response.json({...owner,email_confirmed_at:'confirmed',identities:[{provider:'azure'}]});
   }
   assert.equal(url.pathname,'/rest/v1/hr_profiles');
   assert.equal(url.searchParams.get('id'),'neq.MARG');
   assert.doesNotMatch(url.searchParams.get('select'),/birth_date|mobile|address|pin/);
   assert.equal(request.method,undefined);
   return Response.json([profile]);
  }
 });
 const store=createRosterStore({supabase:'https://database.example',publicKey:'test-publishable',rosterAccessGatewayKey:gateway},
  (url,options)=>edge(new Request(url,options)));
 const direct=await edge(new Request('https://database.example/functions/v1/planning-rosters',{method:'POST'}));
 assert.equal(direct.status,403);
 await assert.rejects(()=>store(owner,'wrong-token'),/kunnen niet worden opgehaald/);
 const worker=createWorker({}, {capacity:{people:[]},yearCards:{people:[]}});
 const url='https://portal.example/api/planning/capacity?start='+day+'&end='+day;
 const env={PERSONNEL_GATEWAY_KEY:'legacy',LOAD_CENTRAL_ROSTERS:()=>store(owner,'valid-token')};
 const loaded=await worker.fetch(new Request(url,{headers}),env);
 assert.equal(loaded.status,200);
 const result=await loaded.json();
 assert.equal(result.profiles[0].id,'P1');
 assert.equal(result.days[day].Studio.available,8);
 assert.deepEqual(result.registrations,[]);
 const year=await worker.fetch(new Request('https://portal.example/api/planning/year-cards',{headers}),env);
 assert.equal(year.status,200);
 assert.equal((await year.json()).people[0].id,'P1');
 assert.equal((await worker.fetch(new Request(url),env)).status,403);
 const broken=await worker.fetch(new Request(url,{headers}),{LOAD_CENTRAL_ROSTERS:()=>store(owner,'wrong-token')});
 assert.equal(broken.status,503);
 assert.match((await broken.json()).error,/Actuele personeelsroosters/);
});
