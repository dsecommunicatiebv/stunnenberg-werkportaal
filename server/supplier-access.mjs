import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

const owner='arnoud@stunnenberg.nl';
const empty={orderEmail:'',accountNumber:'',webshop:'',login:'',password:'',apiToken:'',contact:'',phone:'',source:[]};
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});

function encrypt(key,number,values){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key,iv,{authTagLength:16});
 cipher.setAAD(Buffer.from('supplier-access:'+number));
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify(values),'utf8'),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64url');
}

function decrypt(key,number,sealed){
 if(!sealed)return {...empty};
 const payload=Buffer.from(sealed,'base64url');
 const decipher=createDecipheriv('aes-256-gcm',key,payload.subarray(0,12),{authTagLength:16});
 decipher.setAAD(Buffer.from('supplier-access:'+number));
 decipher.setAuthTag(payload.subarray(12,28));
 return JSON.parse(Buffer.concat([decipher.update(payload.subarray(28)),decipher.final()]).toString('utf8'));
}

function clean(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Controleer de bestelgegevens.');
 const fields={};
 for(const [name,limit] of Object.entries({orderEmail:254,accountNumber:120,webshop:1000,login:254,password:500,apiToken:1024,contact:254,phone:120})){
  if(!Object.hasOwn(input,name)&&['login','password','apiToken','contact','phone'].includes(name))continue;
  if(typeof input[name]!=='string'||input[name].length>limit||name==='apiToken'&&Buffer.byteLength(input[name],'utf8')>limit)throw Error('Controleer de bestelgegevens.');
  fields[name]=name==='password'||name==='apiToken'?input[name]:input[name].trim();
 }
 if(fields.orderEmail&&!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(fields.orderEmail))throw Error('Vul een geldig bestel-e-mailadres in.');
 if(fields.webshop){
  let url;
  try{url=new URL(fields.webshop.includes('://')?fields.webshop:'https://'+fields.webshop);}catch{}
  if(!url||url.protocol!=='https:'||!url.hostname.includes('.')||url.username||url.password)throw Error('Vul een geldig HTTPS-webshopadres in.');
  fields.webshop=url.href;
 }
 return fields;
}

export function createSupplierAccess(config,data,fetcher=fetch){
 const key=config.supplierAccessKey;
 const customers=new Map((data.directory?.customers||[]).map(row=>[Number(row.number),row]));
 const workspace=config.workerEnv?.WORKSPACE_FUNCTION_URL;
 const endpoint=workspace?new URL('/functions/v1/supplier-access',workspace):null;
 const storageConfigured=key&&endpoint&&config.supplierAccessGatewayKey;
 function supplierStorage(number,user,accessToken){
  const known=customers.get(number);
  const base={number,knownRelation:!!known,baseSupplier:!!data.relationNumbers?.[number]?.[1]||Object.hasOwn(data.accessSupplierIndex||{},number),actorEmail:owner};
  return async (operation,fields)=>{
   const response=await fetcher(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json','x-supplier-gateway':config.supplierAccessGatewayKey,apikey:config.publicKey,Authorization:'Bearer '+accessToken},
    body:JSON.stringify({action:operation,siteUser:user.id,payload:{...base,...fields}}),signal:AbortSignal.timeout(12000)
   });
   if(!response.ok){
    if(response.status===409)return {status:409,error:'De bestelgegevens zijn tussentijds gewijzigd. Open de relatie opnieuw.'};
    if(response.status===404)return {status:404,error:'Deze relatie heeft geen actieve leveranciersrol.'};
    if(response.status===401||response.status===403){
     console.warn('Supplier access: storage authorization rejected',response.status);
     return {status:503,error:'De verbinding met de leveranciersopslag is tijdelijk niet beschikbaar.'};
    }
    throw Error('Storage unavailable');
   }
   return {status:200,...await response.json()};
  };
 }
 function supplierRecord(number,stored){
  const storedKey=stored.key_version==='access-import'?config.supplierImportKey:key;
  if(stored.sealed&&!storedKey)throw Error('Missing supplier import key');
  return {...empty,...decrypt(storedKey,number,stored.sealed)};
 }
 async function readApiToken(number,user,accessToken){
  if(!accessToken||user?.email?.toLowerCase()!==owner)throw Error('Geen toegang.');
  if(!storageConfigured)throw Error('Leveranciersopslag is niet beschikbaar.');
  const known=customers.get(number);
  if(known?.blocked||!known&&number<100001)return '';
  const storage=supplierStorage(number,user,accessToken);
  const stored=await storage('read');
  if(stored.status===404)return '';
  if(stored.status!==200)throw Error('Leveranciersopslag is niet beschikbaar.');
  return supplierRecord(number,stored).apiToken;
 }
 async function handle(request,user,accessToken){
  if(!accessToken||user?.email?.toLowerCase()!==owner)return json({error:'Geen toegang.'},403);
  if(request.method!=='POST')return json({error:'Verkeerde methode.'},405);
  if(request.headers.get('origin')!==config.origin||!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Niet toegestaan.'},403);
  if(!storageConfigured)return json({error:'Bestelgegevens zijn tijdelijk niet beschikbaar.'},503);
  let input;
  try{const body=await request.text();if(body.length>8000)return json({error:'Invoer te groot.'},413);input=JSON.parse(body);}catch{return json({error:'Ongeldige invoer.'},400);}
  const {action,number,revision,values}=input||{};
  if(!['read','reveal','save'].includes(action)||!Number.isSafeInteger(number)||number<1)return json({error:'Ongeldige relatie.'},400);
  const known=customers.get(number);
  if(known?.blocked||!known&&number<100001)return json({error:'Leverancier niet gevonden.'},404);
  const storage=supplierStorage(number,user,accessToken);
  try{
   const stored=await storage('read');
   if(stored.status!==200)return json({error:stored.error},stored.status);
   const record=supplierRecord(number,stored);
   const publicData=({login,password,apiToken,orderEmail,accountNumber,webshop,contact,phone,source})=>{
    const sources=new Map(source.map(entry=>[entry.supplierId,entry]));
    for(const entry of stored.source_additions||[])if(!sources.has(entry.supplierId))sources.set(entry.supplierId,entry);
    return {orderEmail,accountNumber,webshop,contact,phone,source:[...sources.values()],hasLogin:!!login,hasPassword:!!password,hasApiToken:!!apiToken};
   };
   if(action==='save'){
    if(revision!==stored.revision)return json({error:'De bestelgegevens zijn tussentijds gewijzigd. Open de relatie opnieuw.'},409);
    let normalized;
    try{normalized=clean(values);}catch(error){return json({error:error.message},422);}
    const next={...record,...normalized};
    const updated=await storage('write',{revision,sealed:encrypt(key,number,next)});
    if(updated.status!==200)return json({error:updated.error},updated.status);
    return json({revision:updated.revision,...publicData(next)});
   }
   if(action==='reveal')return json({revision:stored.revision,login:record.login,password:record.password,apiToken:record.apiToken});
   return json({revision:stored.revision,...publicData(record)});
  }catch{return json({error:'Bestelgegevens zijn tijdelijk niet beschikbaar.'},503);}
 }
 return {handle,readApiToken};
}
