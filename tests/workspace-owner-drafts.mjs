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
