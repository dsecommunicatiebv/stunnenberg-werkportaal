import {readFile,readdir,realpath,stat} from 'node:fs/promises';
import {resolve,relative,join,extname} from 'node:path';
import {gunzipSync} from 'node:zlib';
const within=(root,path)=>{const r=relative(root,path);return !r.startsWith('..')&&!r.startsWith('/');};
function readCompressedSetting(prefix){
 const count=Number(process.env[prefix+'_PARTS']||0);
 if(!Number.isInteger(count)||count<0||count>40)throw Error('Invalid compressed configuration: '+prefix);
 if(!count)return undefined;
 const parts=Array.from({length:count},(_,index)=>process.env[prefix+'_'+(index+1)]);
 if(parts.some(part=>!part))throw Error('Incomplete compressed configuration: '+prefix);
 return gunzipSync(Buffer.from(parts.join(''),'base64'),{maxOutputLength:8*1024*1024}).toString('utf8');
}
export async function loadFiles(root,privateDir){
 const web=await realpath(join(root,'web')),privateRoot=await realpath(privateDir);
 if(within(web,privateRoot)||within(privateRoot,web))throw Error('Private data and webroot must be separate.');
 const data={};
 for(const [key,file,field] of [['directory','customer-directory.json','customers'],['capacity','planning-capacity.json','people'],['yearCards','year-cards.json','people'],['orderArchive','order-archive.json','groups']]){
  const path=await realpath(join(privateRoot,file));if(!within(privateRoot,path)||(await stat(path)).isFile()!==true)throw Error('Invalid private data file.');
  data[key]=JSON.parse(await readFile(path,'utf8'));if(!Array.isArray(data[key][field]))throw Error('Invalid private data structure: '+file);
 }
 const previewFile='access-preview.json';
 const previewPath=await realpath(join(privateRoot,previewFile)).catch(error=>{
  if(error.code==='ENOENT')return null;
  throw error;
 });
 let previewContent;
 if(previewPath){
  if(!within(privateRoot,previewPath)||!(await stat(previewPath)).isFile())throw Error('Invalid private data file.');
  previewContent=await readFile(previewPath,'utf8');
 }else{
  previewContent=readCompressedSetting('ACCESS_PREVIEW_GZIP');
 }
 if(previewContent!==undefined){
  const preview=JSON.parse(previewContent);
  if(!['customers','contacts','addresses','suppliers'].every(key=>Array.isArray(preview?.[key])))throw Error('Invalid private data structure: '+previewFile);
  data.accessPreview=preview;
 }
 const relationNumbersContent=readCompressedSetting('ACCESS_RELATION_ROLES_GZIP');
 if(relationNumbersContent!==undefined){
  const numbers=JSON.parse(relationNumbersContent);
  if(!numbers||Array.isArray(numbers)||typeof numbers!=='object'||Object.entries(numbers).some(([number,roles])=>
   !/^[1-9]\d*$/.test(number)||!Array.isArray(roles)||roles.length!==2||roles.some(value=>!Number.isSafeInteger(value)||value<0)))
   throw Error('Invalid relation numbers.');
  data.relationNumbers=numbers;
 }
 if(process.env.ACCESS_SUPPLIER_DIRECTORY_INDEX){
  const suppliers=JSON.parse(process.env.ACCESS_SUPPLIER_DIRECTORY_INDEX);
  if(!suppliers||Array.isArray(suppliers)||typeof suppliers!=='object'||Object.entries(suppliers).some(([number,creditor])=>
   !/^[1-9]\d*$/.test(number)||typeof creditor!=='string'||!/^\d*$/.test(creditor)))
   throw Error('Invalid supplier directory index.');
  data.accessSupplierIndex=suppliers;
 }
 for(const [key,file] of [['supplierAccounts','purchase-supplier-accounts.json'],['purchaseOrderEmails','purchase-order-emails.json']]){
  try{
   const path=await realpath(join(privateRoot,file));
   if(!within(privateRoot,path)||(await stat(path)).isFile()!==true)throw Error('Invalid purchasing data file.');
   const entries=JSON.parse(await readFile(path,'utf8'));
   if(!entries||Array.isArray(entries)||typeof entries!=='object'||Object.entries(entries).some(([id,value])=>!/^\d{1,12}$/.test(id)||typeof value!=='string'))
    throw Error('Invalid purchasing data: '+file);
   data[key]=entries;
  }catch(error){if(error.code!=='ENOENT')throw error;}
 }
 const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.mjs':'application/javascript; charset=utf-8','.wasm':'application/wasm','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.pdf':'application/pdf'},assets={};
 async function walk(dir){for(const item of await readdir(dir,{withFileTypes:true})){if(item.isSymbolicLink())throw Error('Symlinks are forbidden in webroot.');const path=join(dir,item.name);if(item.isDirectory())await walk(path);else if(item.isFile())assets['/'+relative(web,path).replaceAll('\\','/')]={type:mime[extname(path)]||'application/octet-stream',data:(await readFile(path)).toString('base64')};}}
 await walk(web);
 const catalog=readCompressedSetting('ACCESS_CATALOG_GZIP');
 if(catalog!==undefined)assets['/access-catalog.js']={type:mime['.js'],data:Buffer.from(catalog).toString('base64')};
 return {assets,data};
}
