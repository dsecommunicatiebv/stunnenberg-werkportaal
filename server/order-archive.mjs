import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';

const kinds=['orders','planning'];
const noCache={'Content-Type':'application/json','Cache-Control':'private, no-store'};

export function createOrderArchive(env, fetcher=fetch){
 const cache=new Map();
 async function load(kind,request){
  async function get(payload){
   const response=await fetcher(env.WORKSPACE_FUNCTION_URL,{
    method:'POST',
    headers:{'Content-Type':'application/json',apikey:env.PERSONNEL_PUBLISHABLE_KEY,
     'x-personnel-gateway':env.PERSONNEL_GATEWAY_KEY},
    body:JSON.stringify({action:'access-order-archive',siteUser:request.headers.get('oai-authenticated-user-id'),
     payload:{...payload,kind,actorEmail:request.headers.get('oai-authenticated-user-email')}}),
    signal:AbortSignal.timeout(15000)
   });
   if(!response.ok)throw Error('Historisch archief ophalen mislukt.');
   return response.json();
  }
  const {digest,part_count:count,compressed_bytes:size}=await get({});
  if(!/^[a-f0-9]{64}$/.test(digest)||!Number.isInteger(count)||count<1||count>64
     ||!Number.isInteger(size)||size<1||size>12*1024*1024)throw Error('Ongeldig archief.');
  const parts=[];
  for(let offset=0;offset<count;offset+=5){
   const batch=await Promise.all(Array.from({length:Math.min(count-offset,5)},(_,i)=>get({digest,part:offset+i})));
   for(const {content} of batch){
    if(typeof content!=='string'||content.length>250000)throw Error('Ongeldig archiefdeel.');
    parts.push(Buffer.from(content,'base64'));
   }
  }
  const bytes=Buffer.concat(parts);
  if(bytes.length!==size||createHash('sha256').update(bytes).digest('hex')!==digest){
   throw Error('Het archief is onvolledig.');
  }
  return bytes;
 }
 return async (kind,request)=>{
  if(!kinds.includes(kind))return Response.json({error:'Onbekend archief.'},{status:400,headers:noCache});
  if(!cache.has(kind))cache.set(kind,load(kind,request).catch(error=>{cache.delete(kind);throw error;}));
  try{
   const bytes=await cache.get(kind);
   const gzip=(request.headers.get('accept-encoding')||'').split(',').some(value=>{
    const [encoding,quality]=value.trim().toLowerCase().split(';');
    return encoding==='gzip'&&(!quality||Number(quality.split('=')[1])>0);
   });
   return new Response(gzip?bytes:gunzipSync(bytes,{maxOutputLength:64*1024*1024}),{
    headers:{...noCache,Vary:'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip'}:{})}
   });
  }catch{
   return Response.json({error:'De historische '+(kind==='planning'?'planning':'orders')+' konden niet worden opgehaald.'},
    {status:503,headers:noCache});
  }
 };
}
