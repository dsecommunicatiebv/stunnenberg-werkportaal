import assert from 'node:assert/strict';
import test from 'node:test';
import {createWorkspaceAccess} from '../server/workspace-read.mjs';
import {createWorkspaceHandler} from '../supabase/functions/workspace/index.ts';
import {createProductionCompletionMail} from '../server/production-completion-mail.mjs';

const origin='https://app.stunnenberg.nl',supabase='https://database.example',
 endpoint=supabase+'/functions/v1/workspace',email='arnoud@stunnenberg.nl';
const owner={user:{id:'owner',email},accessToken:'verified'};
const config={origin,supabase,publicKey:'public',workerEnv:{WORKSPACE_FUNCTION_URL:endpoint}};
const post=(path,payload)=>new Request(origin+path,{
 method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(payload)
});

test('central production completion updates a confirmed line and then its order header, retaining other fields',async()=>{
 const order={data:{id:'600007-1',price:125,status:'ordered',history:['Bestaand']},revision:3};
 const header={data:{id:'order:600007',status:'ordered',po:'P1'},revision:4};
 let taskDone=false;
 const edge=createWorkspaceHandler({env:key=>key==='SUPABASE_URL'?supabase:'fixture',
  async fetcher(url,options){
   const target=new URL(url);
   if(target.pathname==='/auth/v1/user'){
    assert.equal(options.headers.Authorization,'Bearer verified');
    return Response.json({id:'owner',email,email_confirmed_at:'confirmed',identities:[{provider:'azure'}]});
   }
   if(target.pathname.endsWith('/portal_app_plan_items'))return Response.json([{data:{done:taskDone,workCode:'print'}},{data:{done:false,workCode:'delivery'}}]);
   const row=target.pathname.endsWith('/portal_app_order_headers')?header:order;
   if(options.method==='PATCH'){
    assert.equal(target.searchParams.get('revision'),'eq.'+row.revision);
    Object.assign(row,JSON.parse(options.body));
   }
   return Response.json([row]);
  }
 });
 const access=createWorkspaceAccess(config,(url,options)=>edge(new Request(url,options)));
 const change={kind:'orders',id:'600007-1',revision:3,status:'productionDone',completedAt:'2026-12-15T20:20:00.000Z'};
 const request=payload=>post('/api/cloud/complete-production',payload);
 assert.equal((await access(request(change),{...owner,user:{...owner.user,email:'other@example.com'}})).status,403);
 assert.equal((await access(request(change),owner)).status,409);
 taskDone=true;
 const saved=await access(request({...change,data:{price:1}}),owner);
 assert.equal(saved.status,200);
 assert.equal(order.data.price,125);
 assert.equal(order.data.history.length,2);
 assert.equal((await access(request(change),owner)).status,200);
 assert.equal(order.revision,4);
 const next=await access(request({...change,kind:'orderHeaders',id:'order:600007',revision:4}),owner);
 assert.equal(next.status,200);
 assert.equal(header.data.productionDone,true);
 assert.equal(header.data.po,'P1');
});

test('sending a completion mail requires confirmed production and uses the test address only',async()=>{
 let ready=false,sent=0;
 const settings={tenant:'example',sender:email,clientId:'fixture',clientSecret:'fixture'};
 const handler=createProductionCompletionMail({...config,productionCompletionMail:settings},async(url,options)=>{
  if(url===endpoint)return Response.json({ready});
  if(url.startsWith('https://login.microsoftonline.com/'))return Response.json({access_token:'graph-token'});
  assert.equal(options.headers.authorization,'Bearer graph-token');
  const message=JSON.parse(options.body).message;
  assert.deepEqual(message.toRecipients,[{emailAddress:{address:'info@stunnenberg.nl'}}]);
  assert.equal(message.subject,'[TEST] Gereedmelding order 600007');
  sent++;
  return new Response(null,{status:202});
 });
 const request=()=>post('/api/production-completion-mail',{number:'600007',body:'Uw order is gereed.',to:'customer@example.com'});
 assert.equal((await handler(request(),owner)).status,409);
 assert.equal(sent,0);
 ready=true;
 assert.equal((await handler(request(),owner)).status,200);
 assert.equal(sent,1);
 const unavailable=createProductionCompletionMail(config);
 assert.deepEqual(await (await unavailable(new Request(origin+'/api/production-completion-mail'),owner)).json(),{available:false});
});
