import {createCipheriv,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createApp} from '../server/app.mjs';

const origin='https://app.stunnenberg.nl';
const owner={id:'owner',email:'arnoud@stunnenberg.nl'};
const token='fixture-probo-account-token';
const relationNumber=5475;
const key=randomBytes(32);

function seal(apiToken){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from('supplier-access:'+relationNumber));
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify({apiToken,password:'fixture-supplier-password'})),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64url');
}

const request=(path,body)=>new Request(origin+'/api/probo/'+path,{method:'POST',
 headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});

test('the signed-in Werkportaal uses only the stored Probo token for catalogue and price requests',async t=>{
 let apiToken='\uFEFFBa\u200Bsic\u00A0'+token.slice(0,8)+'\r\n\u200F'+token.slice(8)+'\t',proboStatus=200;
 let priceResponse={status:'ok',prices:[{products_purchase_price:12.34,
  deliveries:[{prices:{purchase_shipping_price:4.5,purchase_packaging_price:1}}]},
  {products_purchase_price:25,deliveries:[{prices:{purchase_shipping_price:7,purchase_packaging_price:2}}]}]};
 const requests=[];
 const cloth={code:'deco-fabric',options:[
  {code:'amount',value:'1'},{code:'width',value:'150'},{code:'height',value:'200'},{code:'without-frame'}
 ]};
 const upstream=t.mock.method(globalThis,'fetch',async (url,options)=>{
  const target=new URL(url);
  requests.push(target.href);
  if(target.pathname==='/functions/v1/supplier-access'){
   const {action,payload}=JSON.parse(options.body);
   assert.equal(action,'read');
   assert.equal(payload.number,relationNumber);
   assert.equal(payload.baseSupplier,true);
   assert.equal(options.headers.Authorization,'Bearer verified-owner-token');
   return Response.json({sealed:seal(apiToken),revision:5,key_version:'primary'});
  }
  assert.equal(target.origin,'https://api.proboprints.com');
  assert.equal(options.headers.Authorization,'Basic '+token);
  assert.equal(options.redirect,'manual');
  if(proboStatus!==200)return Response.json({}, {status:proboStatus});
  if(target.pathname==='/products'){
   assert.equal(options.method,'GET');
   return Response.json({data:[{code:'deco-fabric',translations:{nl:{title:'Dekostof'}}}]});
  }
  assert.deepEqual(JSON.parse(options.body).products,[cloth]);
  if(target.pathname==='/products/configure')return Response.json({status:'ok',products:[{
   code:cloth.code,can_order:true,amount:1,width:150,height:200,selected_options:[
    {code:'width',name:'Breedte',value:150,unit_code:'cm'},
    {code:'height',name:'Hoogte',value:200,unit_code:'cm'},{code:'without-frame',name:'Zonder frame'}
   ]
  }]});
  assert.equal(target.pathname,'/price');
  return Response.json(priceResponse);
 });
 let sessionUser=owner;
 const app=createApp({origin,supabase:'https://database.example',publicKey:'publishable-key',supplierAccessKey:key,
  supplierAccessGatewayKey:'fixture-gateway',workerEnv:{WORKSPACE_FUNCTION_URL:'https://database.example/functions/v1/workspace'}},
  {auth:{async handle(){return null;},async authenticate(){return {user:sessionUser,accessToken:'verified-owner-token',setCookies:[]};}},
   data:{directory:{customers:[{number:relationNumber}]},accessSupplierIndex:{[relationNumber]:'204780'}}});
 const search=()=>app(request('search',{query:'decostof'}));
 const check=()=>app(request('test',{}));
 const connection=await check();
 assert.equal(connection.status,200);
 assert.deepEqual(await connection.json(),{connected:true});
 const product=await search();
 assert.equal(product.status,200);
 assert.deepEqual(await product.json(),{products:[{code:'deco-fabric',name:'Dekostof'}]});
 apiToken='“Authorization: Basic '+token+'”';
 const configured=await app(request('configure',cloth));
 assert.equal(configured.status,200);
 const execution=await configured.json();
 assert.deepEqual([execution.complete,execution.amount,execution.width,execution.height],[true,1,150,200]);
 assert.deepEqual(execution.rows.at(-1),['Zonder frame','Zonder frame']);
 apiToken='Basic "'+token+'"';
 const price=await app(request('price',cloth));
 assert.equal(price.status,200);
 const result=await price.text();
 assert.deepEqual(JSON.parse(result),{purchase:12.34,shipping:4.5,packaging:1});
 assert.doesNotMatch(result,/fixture-(?:probo|supplier)/);
 assert.deepEqual(requests.filter(url=>url.startsWith('https://api.proboprints.com')), [
  'https://api.proboprints.com/products?language=nl',
  'https://api.proboprints.com/products?language=nl','https://api.proboprints.com/products/configure','https://api.proboprints.com/price'
 ]);
 priceResponse={status:'ok',prices:{products_purchase_price:12.34},
  deliveries:[{prices:{purchase_shipping_price:4.5,purchase_packaging_price:1}}]};
 assert.deepEqual(await (await app(request('price',cloth))).json(),{purchase:12.34,shipping:4.5,packaging:1});
 priceResponse={status:'ok',prices:[]};
 assert.equal((await app(request('price',cloth))).status,502);
 apiToken='curl --header "Authorization: Basic '+token+'" https://api.proboprints.com/products';
 assert.deepEqual(await (await check()).json(),{connected:true});
 apiToken='https://eu.pwpush.com/copy-example';
 const link=await check();
 assert.equal(link.status,503);
 assert.match((await link.json()).error,/\(link\)/);
 apiToken=token;
 proboStatus=403;
 const rejected=await check();
 assert.equal(rejected.status,502);
 assert.match((await rejected.json()).error,/HTTP 403/);
 const requestCount=requests.filter(url=>url.startsWith('https://api.proboprints.com')).length;
 apiToken=token+'!';
 const invalid=await check();
 assert.equal(invalid.status,503);
 assert.match((await invalid.json()).error,/ongeldige tekens/);
 assert.equal(requests.filter(url=>url.startsWith('https://api.proboprints.com')).length,requestCount);
 apiToken='';
 const missing=await search();
 assert.equal(missing.status,503);
 assert.match((await missing.json()).error,/Vul het API-token in bij de bestelgegevens/);
 const calls=upstream.mock.callCount();
 sessionUser={id:'other',email:'other@example.com'};
 assert.equal((await check()).status,403);
 assert.equal(upstream.mock.callCount(),calls);
});
