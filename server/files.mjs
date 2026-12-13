import {readFile,readdir,realpath,stat} from 'node:fs/promises';
import {resolve,relative,join,extname} from 'node:path';
import {gunzipSync} from 'node:zlib';
const within=(root,path)=>{const r=relative(root,path);return !r.startsWith('..')&&!r.startsWith('/');};
export async function loadFiles(root,privateDir){
 const web=await realpath(join(root,'web')),privateRoot=await realpath(privateDir);
 if(within(web,privateRoot)||within(privateRoot,web))throw Error('Private data and webroot must be separate.');
 const data={};
 for(const [key,file,field] of [['directory','customer-directory.json','customers'],['capacity','planning-capacity.json','people'],['yearCards','year-cards.json','people'],['orderArchive','order-archive.json','groups']]){
  const path=await realpath(join(privateRoot,file));if(!within(privateRoot,path)||(await stat(path)).isFile()!==true)throw Error('Invalid private data file.');
  data[key]=JSON.parse(await readFile(path,'utf8'));if(!Array.isArray(data[key][field]))throw Error('Invalid private data structure: '+file);
 }
 const previewFile='access-preview.json';
 const previewParts=Number(process.env.ACCESS_PREVIEW_GZIP_PARTS||0);
 if(!Number.isInteger(previewParts)||previewParts<0||previewParts>40)throw Error('Invalid Access preview configuration.');
 const previewPath=await realpath(join(privateRoot,previewFile)).catch(error=>{
  if(error.code==='ENOENT')return null;
  throw error;
 });
 let previewContent;
 if(previewPath){
  if(!within(privateRoot,previewPath)||!(await stat(previewPath)).isFile())throw Error('Invalid private data file.');
  previewContent=await readFile(previewPath,'utf8');
 }else if(previewParts){
  const compressedParts=Array.from({length:previewParts},(_,index)=>process.env['ACCESS_PREVIEW_GZIP_'+(index+1)]);
  if(compressedParts.some(part=>!part))throw Error('Missing Access preview configuration.');
  previewContent=gunzipSync(Buffer.from(compressedParts.join(''),'base64'),{maxOutputLength:8*1024*1024}).toString('utf8');
 }
 if(previewContent!==undefined){
  const preview=JSON.parse(previewContent);
  if(!['customers','contacts','addresses','suppliers'].every(key=>Array.isArray(preview?.[key])))throw Error('Invalid private data structure: '+previewFile);
  data.accessPreview=preview;
 }
 const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.mjs':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.pdf':'application/pdf'},assets={};
 async function walk(dir){for(const item of await readdir(dir,{withFileTypes:true})){if(item.isSymbolicLink())throw Error('Symlinks are forbidden in webroot.');const path=join(dir,item.name);if(item.isDirectory())await walk(path);else if(item.isFile())assets['/'+relative(web,path).replaceAll('\\','/')]={type:mime[extname(path)]||'application/octet-stream',data:(await readFile(path)).toString('base64')};}}
 await walk(web);return {assets,data};
}
