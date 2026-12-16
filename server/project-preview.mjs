import {constants} from 'node:fs';
import {lstat,open,realpath} from 'node:fs/promises';
import {extname,isAbsolute,relative,resolve,sep} from 'node:path';
import {projectFolderParts} from '../worker/index.mjs';

export const previewBytesLimit=12*1024*1024;
export const previewResultLimit=Math.ceil(previewBytesLimit/3)*4+4096;
const formats={
 '.pdf':['application/pdf','255044462d'],
 '.png':['image/png','89504e470d0a1a0a'],
 '.jpg':['image/jpeg','ffd8ff'],
 '.jpeg':['image/jpeg','ffd8ff'],
 '.gif':['image/gif','47494638'],
 '.webp':['image/webp','52494646']
};
const errorWithCode=(code)=>Object.assign(Error(code),{code});
const json=(error,status)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
const importedFolders=new Set(['supplied','photos','design','proofs']);
const importedKey=/^access:102:(?:drij|belettering):\d{1,15}$/;
const locationFields={supplied:'locAangeleverd',photos:'locFotos',design:'locOntwerp',proofs:'locProeven'};
const folderFormats={photos:new Set(['.jpg','.jpeg']),design:new Set(['.pdf']),proofs:new Set(['.pdf'])};

async function importedParts(findOrder,key,folder,session,number){
 if(!importedKey.test(key)||!importedFolders.has(folder))return null;
 const order=await findOrder(key,session.accessToken);
 if(!order||number!==undefined&&order.number!==number)return null;
 const location=String(order.projectFolders?.[folder]??'').trim().replaceAll('/','\\').replace(/\\+$/,'');
 return projectFolderParts(location.replace(/^\\\\stun-dcfs01\\projects\$\\projects(?=\\)/i,()=> 'P:\\Projects'));
}

function isProjectOwner(session){
 return session.user?.email?.toLowerCase()==='arnoud@stunnenberg.nl'&&session.accessToken;
}

export function createImportedProjectList({findOrder,readFolder}){
 return async (request,session)=>{
  if(!isProjectOwner(session))return json('Alleen de interne beheerder kan projectmappen bekijken.',403);
  if(request.method!=='GET')return json('Gebruik GET.',405);
  const {searchParams}=new URL(request.url);
  const key=searchParams.get('archiveKey')||'',folder=searchParams.get('folder')||'';
  try{
   const parts=await importedParts(findOrder,key,folder,session);
   if(!parts?.length)return json('Bij deze order is geen locatie voor deze map op P: gekoppeld.',404);
   if(!readFolder)return json('De P:-schijf is in deze omgeving nog niet aangesloten.',503);
   const result=await readFolder(parts,{countOnly:searchParams.get('count')==='1'});
   return Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
  }catch(error){
   if(error.code==='ENOENT')return json('Deze projectmap is niet gevonden.',404);
   return json(error.code==='PROJECTS_OFFLINE'?error.message:'De projectmap kon niet worden gelezen.',503);
  }
 };
}

function within(root,path){
 const difference=relative(root,path);
 return !!difference&&!isAbsolute(difference)&&difference!=='..'&&!difference.startsWith('..'+sep);
}

export function projectPreviewReader(directory){
 if(!directory)return undefined;
 return async parts=>{
  const root=await realpath(directory);
  let current=root;
  for(const segment of parts.slice(0,-1)){
   current=resolve(current,segment);
   if(!within(root,current)||!(await lstat(current)).isDirectory())throw errorWithCode('ENOENT');
  }
  const path=resolve(current,parts.at(-1)),fileInfo=await lstat(path);
  if(!within(root,path)||!fileInfo.isFile()||!within(root,await realpath(path)))throw errorWithCode('ENOENT');
  if(fileInfo.size>previewBytesLimit)throw errorWithCode('PROJECTS_FILE_TOO_LARGE');
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
   const info=await file.stat();
   if(!info.isFile()||info.ino!==fileInfo.ino||info.dev!==fileInfo.dev)throw errorWithCode('ENOENT');
   if(info.size>previewBytesLimit)throw errorWithCode('PROJECTS_FILE_TOO_LARGE');
   const bytes=Buffer.alloc(info.size+1);
   let bytesRead=0;
   while(bytesRead<bytes.length){
    const chunk=await file.read(bytes,bytesRead,bytes.length-bytesRead,bytesRead);
    if(!chunk.bytesRead)break;
    bytesRead+=chunk.bytesRead;
   }
   if(bytesRead!==info.size)throw errorWithCode('PROJECTS_UNAVAILABLE');
   return bytes.subarray(0,bytesRead);
  }finally{await file.close();}
 };
}

function mimeType(name,bytes){
 const [type,signature]=formats[extname(name).toLowerCase()];
 if(!bytes.subarray(0,signature.length/2).equals(Buffer.from(signature,'hex')))return '';
 if(type==='image/webp'&&bytes.subarray(8,12).toString('ascii')!=='WEBP')return '';
 return type;
}

export function createProjectPreview({readFile,workspaceAccess,findOrder}){
 return async (request,session)=>{
  const origin=new URL(request.url).origin;
  if(!isProjectOwner(session)||request.headers.get('origin')!==origin)
   return json('Alleen de interne beheerder kan projectbestanden bekijken.',403);
  if(request.method!=='POST')return json('Gebruik POST.',405);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json('Ongeldige aanvraag.',415);
  const input=await request.json().catch(()=>null);
  const number=input?.orderNumber,name=input?.name,folder=input?.folder??'supplied';
  if(typeof number!=='string'||!/^\d{1,15}$/.test(number)||typeof name!=='string'||name.length>255||
   /[\\/]/.test(name)||!projectFolderParts('P:\\Projects\\'+name))return json('Ongeldige order of bestandsnaam.',400);
  if(!importedFolders.has(folder))return json('Ongeldige projectmap.',400);
  const extension=extname(name).toLowerCase();
  if(!Object.hasOwn(formats,extension)||folder!=='supplied'&&!folderFormats[folder].has(extension))
   return json('Voor dit bestandstype is geen voorvertoning beschikbaar.',415);
  if(!readFile)return json('De P:-schijf is in deze omgeving nog niet aangesloten.',503);
  try{
   let parts;
   if(input.archiveKey!==undefined){
    if(typeof input.archiveKey!=='string')return json('Ongeldige order.',400);
    parts=await importedParts(findOrder,input.archiveKey,folder,session,number);
   }else{
    const lookup=new Request(origin+'/api/cloud/production-state?number='+number);
    const order=await workspaceAccess(lookup,session);
    if(!order.ok)return json(order.status===404?'Deze order staat nog niet centraal.':'De gekoppelde ordermap kon niet worden gecontroleerd.',order.status);
    const {records}=await order.json();
    const header=records.find(record=>record.kind==='orderHeaders'&&String(record.data?.orderNumber)===number)?.data;
    const entry=header?.workflowHistory?.findLast?.(event=>event.action==='orderProjectsChanged');
    const location=String(entry?.locations?.[folder]??header?.[locationFields[folder]]??'').trim().replaceAll('/','\\').replace(/\\+$/,'');
    parts=projectFolderParts(location);
   }
   if(!parts?.length)return json('Bij deze order is geen locatie voor deze map op P: gekoppeld.',404);
   const bytes=await readFile([...parts,name]);
   if(bytes.length>previewBytesLimit)throw errorWithCode('PROJECTS_FILE_TOO_LARGE');
   const type=mimeType(name,bytes);
   if(!type)return json('Dit bestand heeft geen geldig PDF- of afbeeldingsformaat.',415);
   return new Response(bytes,{headers:{
    'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"sandbox; default-src 'none'"
   }});
  }catch(error){
   if(error.code==='ENOENT')return json('Dit bestand is niet meer in de projectmap gevonden.',404);
   if(error.code==='PROJECTS_FILE_TOO_LARGE')return json('Dit bestand is groter dan 12 MB en kan niet worden voorvertoond.',413);
   if(error.code==='PROJECTS_PREVIEW_UPDATE')return json('Start de nieuwe P:-koppeling op de Windows-computer met toegang tot de P:-schijf.',503);
   if(error.code==='PROJECTS_OFFLINE')return json('De Windows-koppeling met de P:-schijf is niet actief.',503);
   return json('Het bestand kon niet van de P:-schijf worden gelezen.',503);
  }
 };
}
