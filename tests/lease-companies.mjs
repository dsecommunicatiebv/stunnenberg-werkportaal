import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createLeaseCompanies} from '../server/lease-companies.mjs';

test('only the owner can mark an existing active relation as a lease company',async()=>{
 const config={origin:'https://app.stunnenberg.nl',supabase:'https://supabase.example',publicKey:'public-key'};
 const path=config.origin+'/api/directory/lease-companies';
 const owner={user:{email:'arnoud@stunnenberg.nl'},accessToken:'owner-token'};
 const entry={number:6923,name:'Easy2Lease bv',enabled:true,revision:1};
 let writes=0;
 const handle=createLeaseCompanies(config,{
  loadRelation:async number=>number===6923?{name:entry.name}:null,
  fetcher:async (url,options)=>{
   assert.equal(options.headers.Authorization,'Bearer owner-token');
   if(url.pathname.endsWith('/portal_read_lease_companies'))return Response.json([entry]);
   assert.equal(url.pathname,'/rest/v1/rpc/portal_save_lease_company');
   assert.deepEqual(JSON.parse(options.body),{p_number:6923,p_name:entry.name,p_enabled:true,p_revision:0});
   return ++writes===1?Response.json(entry):Response.json({code:'40001',message:'Gewijzigd'},{status:409});
  }
 });
 const save=(number,origin=config.origin)=>new Request(path,{method:'POST',
  headers:{origin,'Content-Type':'application/json'},
  body:JSON.stringify({number,enabled:true,revision:0,name:'Naam uit browser'})
 });
 assert.equal((await handle(save(6923),{user:{email:'other@example.test'},accessToken:'other'})).status,403);
 assert.equal((await handle(save(6923,'https://other.example'),owner)).status,403);
 assert.equal((await handle(save(999),owner)).status,422);
 assert.equal(writes,0);
 assert.deepEqual(await (await handle(save(6923),owner)).json(),entry);
 assert.deepEqual(await (await handle(new Request(path),owner)).json(),[entry]);
 assert.equal((await handle(save(6923),owner)).status,409);
});
