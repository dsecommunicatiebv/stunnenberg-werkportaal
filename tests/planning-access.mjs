import assert from 'node:assert/strict';
import test from 'node:test';
import {createPlanningAccess} from '../server/planning-access.mjs';

test('planning uses the verified Microsoft session for shared reads and Access edits',async()=>{
 const api='https://app.test.invalid/api/cloud/';
 const session={user:{email:'arnoud@stunnenberg.nl'},accessToken:'verified-session'};
 const seen=[];
 const access=createPlanningAccess({supabase:'https://db.test.invalid',publicKey:'publishable'},async(url,request)=>{
  assert.equal(request.headers.Authorization,'Bearer verified-session');
  seen.push([url.pathname,JSON.parse(request.body)]);
  if(url.pathname.endsWith('/portal_read_workspace_planning'))return Response.json({records:[],more:false});
  return Response.json({ok:true,id:'101',kind:'plan',revision:4,data:{hours:2}});
 });
 const read=new Request(api+'read?kind=plan&offset=50');
 assert.equal((await access(read,session)).status,200);
 assert.equal((await access(read,{user:{email:'different@test.invalid'},accessToken:'another'})).status,403);
 assert.equal((await access(read,{user:session.user})).status,403);
 const plan={id:101,kind:'plan',revision:3,data:{sourceLineId:'access:102:drij:1:orderregel:2',hours:2}};
 const write=payload=>new Request(api+'write',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 assert.equal((await access(write(plan),session)).status,200);
 assert.equal(await access(write({...plan,data:{sourceLineId:'600001-1'}}),session),null);
 assert.deepEqual(seen,[
  ['/rest/v1/rpc/portal_read_workspace_planning',{p_offset:50}],
  ['/rest/v1/rpc/portal_write_access_planning',{p_id:'101',p_revision:3,p_data:plan.data,p_deleted:false}]
 ]);
});

test('the order planning read uses the current Supabase records without looking up historical invoice data',async()=>{
 const plan={id:'active-1',done:true,accessArchiveKey:'access:102:belettering:24032',orderNumber:'526882'};
 const calls=[];
 const access=createPlanningAccess({supabase:'https://db.test.invalid',publicKey:'publishable'},async(url,request)=>{
  assert.equal(url.pathname,'/rest/v1/rpc/portal_read_workspace_planning');
  assert.equal(request.headers.Authorization,'Bearer verified-session');
  return Response.json({records:[{id:plan.id,data:plan}],more:false});
 },async task=>{calls.push(task.id);return {state:'open'};});
 const session={user:{email:'arnoud@stunnenberg.nl'},accessToken:'verified-session'};
 const url='https://app.test.invalid/api/cloud/read?kind=plan';
 const current=await access(new Request(url+'&withoutInvoiceSource=1'),session);
 assert.deepEqual((await current.json()).records[0].data,plan);
 assert.deepEqual(calls,[]);
 await access(new Request(url),session);
 assert.deepEqual(calls,[plan.id]);
});
