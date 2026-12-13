import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {createSupplierAccess} from '../server/supplier-access.mjs';
import {createSupplierAccessHandler} from '../supabase/functions/supplier-access/index.ts';

test('supplier credentials stay encrypted, are revealed on demand, and can be changed only for an active supplier',async()=>{
 const gateway='test-gateway',owner={id:'owner',email:'arnoud@stunnenberg.nl'},origin='https://portal.example';
 const rows=new Map(), companies=new Map();
 const edge=createSupplierAccessHandler({
  expectedHash:createHash('sha256').update(gateway).digest('hex'),
  env:key=>key==='SUPABASE_URL'?'https://database.example':'test-service-role',
  fetcher:async(url,request)=>{
   if(url.pathname==='/auth/v1/user'){
    if(request.headers.Authorization!=='Bearer verified-owner-token')return Response.json({}, {status:401});
    return Response.json({...owner,email_confirmed_at:'confirmed',identities:[{provider:'azure'}]});
   }
   if(url.pathname.endsWith('/portal_customer_mutations')){
    const number=Number(url.searchParams.get('id').split(':')[0].slice(3));
    return Response.json(companies.has(number)?[companies.get(number)]:[]);
   }
   const number=Number(url.searchParams.get('relation_number')?.slice(3));
   if(request.method==='GET')return Response.json(rows.has(number)?[rows.get(number)]:[]);
   const record=JSON.parse(request.body);
   if(request.method==='POST'){
    if(rows.has(record.relation_number))return Response.json({}, {status:409});
    rows.set(record.relation_number,record);
   }else{
    if(rows.get(number)?.revision!==Number(url.searchParams.get('revision').slice(3)))return Response.json([]);
    rows.set(number,record);
   }
   return Response.json([record]);
  }
 });
 const config={origin,publicKey:'test-publishable',supplierAccessKey:randomBytes(32),
  workerEnv:{PERSONNEL_GATEWAY_KEY:gateway,WORKSPACE_FUNCTION_URL:'https://database.example/functions/v1/workspace'}};
 const directory={customers:[{number:42},{number:43},{number:44,blocked:true}]};
 const access=createSupplierAccess(config,{directory,relationNumbers:{42:[0,100],44:[0,101]}},(url,options)=>edge(new Request(url,options)));
 const call=(action,body={},user=owner,requestOrigin=origin)=>access(new Request(origin+'/api/purchase/supplier-access',{
  method:'POST',headers:{origin:requestOrigin,'Content-Type':'application/json'},body:JSON.stringify({number:42,action,...body})
 }),user,'verified-owner-token');
 assert.equal((await call('read',{}, {id:'other',email:'other@example.com'})).status,403);
 assert.equal((await call('read',{},owner,'https://other.example')).status,403);
 assert.equal((await call('read',{number:43})).status,404);
 assert.equal((await call('read',{number:44})).status,404);
 assert.equal((await edge(new Request('https://database.example/functions/v1/supplier-access',{method:'POST'}))).status,403);
 const badToken=await edge(new Request('https://database.example/functions/v1/supplier-access',{
  method:'POST',headers:{'x-personnel-gateway':gateway,Authorization:'Bearer invalid'},
  body:JSON.stringify({action:'read',siteUser:owner.id,payload:{number:42,actorEmail:owner.email,knownRelation:true,baseSupplier:true}})
 }));
 assert.equal(badToken.status,403);
 assert.equal((await (await call('read')).json()).revision,0);

 const values={orderEmail:'orders@example.com',accountNumber:'00047',webshop:'example.com',login:'portal-user',password:' secret password '};
 const result=await (await call('save',{revision:0,values})).json();
 assert.equal(result.revision,1);
 assert.equal(result.webshop,'https://example.com/');
 assert.equal(result.accountNumber,'00047');
 assert.equal(result.hasPassword,true);
 assert.equal('password' in result,false);
 assert.doesNotMatch(JSON.stringify(rows.get(42)),/secret password|portal-user|orders@example/);
 const read=await (await call('read')).json();
 assert.equal('password' in read,false);
 assert.equal('login' in read,false);
 const secret=await (await call('reveal')).json();
 assert.deepEqual(secret,{revision:1,login:'portal-user',password:' secret password '});
 assert.equal((await call('save',{revision:0,values})).status,409);
 assert.equal((await call('save',{revision:1,values:{...values,webshop:'http://example.com'}})).status,422);
 await call('save',{revision:1,values:{orderEmail:'updated@example.com',accountNumber:'00047',webshop:'example.com'}});
 assert.equal((await (await call('reveal')).json()).password,' secret password ');
 companies.set(42,{data:{values:{relationCreditorEnabled:false}}});
 assert.equal((await call('reveal')).status,404);
 companies.set(42,{data:{values:{relationCreditorEnabled:true}}});
 assert.equal((await (await call('reveal')).json()).password,' secret password ');
});
