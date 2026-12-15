import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createCipheriv,randomBytes} from 'node:crypto';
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
    rows.set(number,{...rows.get(number),...record});
   }
   return Response.json([record]);
  }
 });
 const importKey=randomBytes(32);
 const config={origin,publicKey:'test-publishable',supplierAccessKey:randomBytes(32),supplierImportKey:importKey,supplierAccessGatewayKey:gateway,
  workerEnv:{PERSONNEL_GATEWAY_KEY:gateway,WORKSPACE_FUNCTION_URL:'https://database.example/functions/v1/workspace'}};
 const directory={customers:[{number:42},{number:43},{number:44,blocked:true}]};
 const access=createSupplierAccess(config,{directory,relationNumbers:{42:[0,100],44:[0,101]},accessSupplierIndex:{43:''}},(url,options)=>edge(new Request(url,options)));
 const call=(action,body={},user=owner,requestOrigin=origin)=>access.handle(new Request(origin+'/api/purchase/supplier-access',{
  method:'POST',headers:{origin:requestOrigin,'Content-Type':'application/json'},body:JSON.stringify({number:42,action,...body})
 }),user,'verified-owner-token');
 assert.equal((await call('read',{}, {id:'other',email:'other@example.com'})).status,403);
 assert.equal((await call('read',{},owner,'https://other.example')).status,403);
 assert.equal((await call('read',{number:43})).status,200);
 assert.equal((await call('read',{number:44})).status,404);
 assert.equal((await edge(new Request('https://database.example/functions/v1/supplier-access',{method:'POST'}))).status,403);
 const badToken=await edge(new Request('https://database.example/functions/v1/supplier-access',{
  method:'POST',headers:{'x-supplier-gateway':gateway,Authorization:'Bearer invalid'},
  body:JSON.stringify({action:'read',siteUser:owner.id,payload:{number:42,actorEmail:owner.email,knownRelation:true,baseSupplier:true}})
 }));
 assert.equal(badToken.status,403);
 const wrongGateway=createSupplierAccess({...config,supplierAccessGatewayKey:'different-key'},{
  directory,relationNumbers:{42:[0,100]}
 },(url,options)=>edge(new Request(url,options)));
 const disconnected=await wrongGateway.handle(new Request(origin+'/api/purchase/supplier-access',{
  method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({number:42,action:'read'})
 }),owner,'verified-owner-token');
 assert.equal(disconnected.status,503);
 assert.match((await disconnected.json()).error,/verbinding met de leveranciersopslag/);
 assert.equal((await (await call('read')).json()).revision,0);

 const iv=randomBytes(12);
 const imported=createCipheriv('aes-256-gcm',importKey,iv,{authTagLength:16});
 imported.setAAD(Buffer.from('supplier-access:43'));
 const content=Buffer.concat([imported.update(JSON.stringify({
  orderEmail:'import@example.com',password:'import password',contact:'Contact uit Access',
  source:[{supplierId:5,categories:['Belettering']}],unknownSecret:'internal'
 })),imported.final()]);
 rows.set(43,{revision:1,key_version:'access-import',source_additions:[{supplierId:6,name:'Aanvullende leverancier'},{supplierId:5,name:'Dubbel bronrecord'}],sealed:Buffer.concat([iv,imported.getAuthTag(),content]).toString('base64url')});
 const importedRead=await (await call('read',{number:43})).json();
 assert.equal(importedRead.contact,'Contact uit Access');
 assert.deepEqual(importedRead.source,[{supplierId:5,categories:['Belettering']},{supplierId:6,name:'Aanvullende leverancier'}]);
 assert.equal(importedRead.hasPassword,true);
 assert.equal(importedRead.hasApiToken,false);
 assert.equal('unknownSecret' in importedRead,false);
 assert.equal('password' in importedRead,false);
 assert.equal((await (await call('reveal',{number:43})).json()).password,'import password');
 const importedSave=await call('save',{number:43,revision:1,values:{orderEmail:'saved@example.com',accountNumber:'',webshop:''}});
 assert.equal(importedSave.status,200);
 assert.equal(rows.get(43).key_version,'primary');
 assert.equal((await (await call('read',{number:43})).json()).source[1].supplierId,6);
 assert.equal((await (await call('reveal',{number:43})).json()).password,'import password');

 const values={orderEmail:'orders@example.com',accountNumber:'00047',webshop:'example.com',login:'portal-user',password:' secret password ',apiToken:'test-token.42'};
 const result=await (await call('save',{revision:0,values})).json();
 assert.equal(result.revision,1);
 assert.equal(result.webshop,'https://example.com/');
 assert.equal(result.accountNumber,'00047');
 assert.equal(result.hasPassword,true);
 assert.equal('password' in result,false);
 assert.equal(result.hasApiToken,true);
 assert.equal('apiToken' in result,false);
 assert.doesNotMatch(JSON.stringify(rows.get(42)),/secret password|portal-user|orders@example|test-token/);
 const read=await (await call('read')).json();
 assert.equal('password' in read,false);
 assert.equal('login' in read,false);
 assert.equal('apiToken' in read,false);
 const secret=await (await call('reveal')).json();
 assert.deepEqual(secret,{revision:1,login:'portal-user',password:' secret password ',apiToken:'test-token.42'});
 assert.equal((await call('save',{revision:0,values})).status,409);
 assert.equal((await call('save',{revision:1,values:{...values,webshop:'http://example.com'}})).status,422);
 assert.equal((await call('save',{revision:1,values:{...values,apiToken:'a'.repeat(1025)}})).status,422);
 await call('save',{revision:1,values:{orderEmail:'updated@example.com',accountNumber:'00047',webshop:'example.com'}});
 assert.equal((await (await call('reveal')).json()).password,' secret password ');
 assert.equal((await (await call('reveal')).json()).apiToken,'test-token.42');
 companies.set(42,{data:{values:{relationCreditorEnabled:false}}});
 assert.equal((await call('reveal')).status,404);
 companies.set(42,{data:{values:{relationCreditorEnabled:true}}});
 assert.equal((await (await call('reveal')).json()).password,' secret password ');
 const cleared=await call('save',{revision:2,values:{orderEmail:'updated@example.com',accountNumber:'00047',webshop:'example.com',apiToken:''}});
 assert.equal((await cleared.json()).hasApiToken,false);
 assert.equal((await (await call('reveal')).json()).apiToken,'');
});
