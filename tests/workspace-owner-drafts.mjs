import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWorkspaceHandler} from '../supabase/functions/workspace/index.ts';

test('workspace draft writes authenticate the Azure owner and cannot revive archived rows',async()=>{
 const email='arnoud@stunnenberg.nl',gateway='fixture-workspace-gateway';
 const payload={actorEmail:email,kind:'requests',id:'R1',deleted:false,revision:2,
  data:{id:'R1',subject:'Werk',status:'calc',calculationResult:{final:105}}};
 let archived=false,stored,totalAccess=0;
 const edge=createWorkspaceHandler({expectedHash:createHash('sha256').update(gateway).digest('hex'),
  env:name=>({SUPABASE_URL:'https://database.example',SUPABASE_ANON_KEY:'test-public',SUPABASE_SERVICE_ROLE_KEY:'test-private'})[name],
  fetcher:async(url,options)=>{
   const target=new URL(url);
   if(target.pathname==='/auth/v1/user'){
    if(options.headers.Authorization!=='Bearer verified')return Response.json({}, {status:401});
    return Response.json({id:'owner-id',email,email_confirmed_at:'confirmed',identities:[{provider:'azure'}]});
   }
   totalAccess++;
   assert.equal(options.headers.Authorization,'Bearer test-private');
   if(options.method==='GET')return Response.json([{status:'calc',data:{}}]);
   assert.equal(target.searchParams.get('deleted'),'eq.false');
   if(archived)return Response.json([]);
   stored=JSON.parse(options.body);
   return Response.json([stored]);
  }});
 const call=(fields={},headers={Authorization:'Bearer verified'})=>edge(new Request('https://database.example/functions/v1/workspace',{
  method:'POST',headers,body:JSON.stringify({action:'write',siteUser:'owner-id',payload,...fields})}));
 assert.equal((await call({}, {Authorization:'Bearer invalid'})).status,403);
 assert.equal((await call({siteUser:'someone-else'})).status,403);
 assert.equal((await call({action:'create-order'})).status,403);
 assert.equal((await call({payload:{...payload,deleted:true}})).status,403);
 assert.equal((await call({payload:{...payload,kind:'orders'}})).status,403);
 assert.equal(totalAccess,0);
 const ok=await call();
 assert.equal(ok.status,200);
 assert.equal((await ok.json()).data.calculationResult.final,105);
 assert.equal(stored.updated_by,'owner-id');
 archived=true;
 assert.equal((await call()).status,409);
 assert.equal((await call({action:'status'}, {'x-personnel-gateway':'wrong-key'})).status,403);
});

test('the signed-in Werkportaal owner can retry plan items and their settings with revision checks',async(t)=>{
 const {createApp}=await import('../server/app.mjs');
 const origin='https://app.stunnenberg.nl',database='https://database.example',
  endpoint=database+'/functions/v1/workspace',email='arnoud@stunnenberg.nl';
 const owner={user:{id:'owner-id',email},accessToken:'verified',setCookies:[]};
 const stored=new Map();
 const edge=createWorkspaceHandler({
  env:key=>({SUPABASE_URL:database,SUPABASE_ANON_KEY:'test-public',SUPABASE_SERVICE_ROLE_KEY:'test-private'})[key],
  fetcher:async(url,options)=>{
   const target=new URL(url);
   if(target.pathname==='/auth/v1/user'){
    assert.equal(options.headers.Authorization,'Bearer verified');
    return Response.json({id:owner.user.id,email,email_confirmed_at:'confirmed',identities:[{provider:'azure'}]});
   }
   assert.equal(options.headers.Authorization,'Bearer test-private');
   const table=target.pathname.split('/').at(-1);
   if(table==='portal_app_order_lines')return Response.json([{id:'600007-1',route:'Drukwerk',customer_number:12,data:{orderNumber:'600007'}}]);
   if(table==='portal_app_order_headers')return Response.json([{id:'order:600007',customer_number:12,data:{customerNumber:12}}]);
   if(table==='portal_customer_mutations')return Response.json([]);
   assert.ok(['portal_app_plan_items','portal_app_plan_settings'].includes(table));
   const row=JSON.parse(options.body),key=table+'/'+row.id,old=stored.get(key);
   if(options.method==='PATCH'){
    assert.equal(target.searchParams.get('deleted'),'eq.false');
    if(old?.revision!==Number(target.searchParams.get('revision').slice(3)))return Response.json([]);
   }
   stored.set(key,row);
   return Response.json([row]);
  }
 });
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(String(url).endsWith('/rpc/portal_write_access_planning')){
   assert.equal(options.headers.Authorization,'Bearer verified');
   return Response.json({ok:true,id:'900002',revision:2});
  }
  assert.equal(String(url),endpoint);
  assert.equal(options.headers['x-personnel-gateway'],undefined);
  return edge(new Request(url,options));
 });
 const app=createApp({origin,supabase:database,publicKey:'test-public',workerEnv:{WORKSPACE_FUNCTION_URL:endpoint}},{
  auth:{handle:async()=>null,authenticate:async request=>request.headers.get('cookie')==='owner'?owner:
   {user:{id:'other-id',email:'other@example.test'},setCookies:[]}},
  worker:{async fetch(){assert.fail('Planning fell back to the legacy gateway');}}
 });
 const request=(payload,cookie='owner')=>new Request(origin+'/api/cloud/write',{
  method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(payload)
 });
 const plan={kind:'plan',id:'900001',deleted:false,revision:0,data:{id:900001,sourceLineId:'600007-1',
  orderNumber:'600007',planningGroup:'Drukwerk:600007',workCode:'location',date:'2027-01-05',
  hours:2,people:['Berry','Jeffrey'],hard:true,start:'10:30',planningTimeBasis:'end'}};
 assert.equal((await app(request(plan,'other'))).status,403);
 assert.equal(stored.size,0);
 const saved=await app(request(plan));
 assert.equal(saved.status,200);
 assert.deepEqual((await saved.json()).data,{...plan.data,central:true});
 const second=await app(request({...plan,revision:1,data:{...plan.data,people:['Berry','Jeffrey','John']}}));
 assert.equal(second.status,200);
 const stale=await app(request({...plan,revision:1}));
 assert.equal(stale.status,409);
 assert.equal((await stale.json()).conflict,true);
 const settings={kind:'orderPlanningSettings',id:'Drukwerk:600007',deleted:false,revision:0,
  data:{designStart:'2027-01-04',due:'2027-01-05',flexProduction:false}};
 const settingsSaved=await app(request(settings));
 assert.equal(settingsSaved.status,200);
 assert.deepEqual((await settingsSaved.json()).data,settings.data);

 const access={...plan,id:'900002',revision:1,data:{...plan.data,id:900002,sourceLineId:'access:102:fixture'}};
 assert.equal((await app(request(access))).status,200);
 for(const payload of [access,{...plan,deleted:true}]){
  const unsignedPath=await edge(new Request(endpoint,{method:'POST',
   headers:{Authorization:'Bearer verified'},body:JSON.stringify({action:'write',siteUser:owner.user.id,payload:{...payload,actorEmail:email}})}));
  assert.equal(unsignedPath.status,403);
 }
 assert.equal(stored.size,2);
});

test('the signed-in owner can read just the current production records for one order',async()=>{
 const config={supabase:'https://database.example',publicKey:'public',workerEnv:{WORKSPACE_FUNCTION_URL:'https://database.example/functions/v1/workspace'}};
 const owner={user:{id:'owner',email:'arnoud@stunnenberg.nl'},accessToken:'verified'};
 const checked=[];
 const edge=createWorkspaceHandler({env:key=>key==='SUPABASE_URL'?config.supabase:'fixture',
  async fetcher(url,options){
   const target=new URL(url);
   if(target.pathname==='/auth/v1/user')return Response.json({...owner.user,email_confirmed_at:'confirmed',identities:[{provider:'azure'}]});
   checked.push(target.pathname);
   const id=target.pathname.endsWith('_headers')?'order:600007':target.pathname.endsWith('_lines')?'600007-1':'123456';
   assert.equal(target.searchParams.get('deleted'),'eq.false');
   return Response.json([{id,data:{productionResetAt:'2026-12-15T20:34:39.513607Z'},revision:2,deleted:false}]);
  }});
 const {createWorkspaceAccess}=await import('../server/workspace-read.mjs');
 const access=createWorkspaceAccess(config,(url,options)=>edge(new Request(url,options)));
 const request=()=>new Request('https://app.stunnenberg.nl/api/cloud/production-state?number=600007');
 assert.equal((await access(request(),{...owner,user:{...owner.user,email:'other@example.com'}})).status,403);
 assert.equal(checked.length,0);
 const result=await access(request(),owner);
 assert.equal(result.status,200);
 assert.deepEqual((await result.json()).records.map(row=>[row.kind,row.id,row.revision]),
  [['orderHeaders','order:600007',2],['orders','600007-1',2],['plan','123456',2]]);
});
