import {createHash} from 'node:crypto';
import {Readable,Transform} from 'node:stream';
import {createGunzip} from 'node:zlib';

const kinds=['orders','planning','billing'];
const noCache={'Content-Type':'application/json','Cache-Control':'private, no-store'};
const plainLimit=64*1024*1024;

function inflateWithLimit(bytes){
 const gzip=createGunzip();
 let size=0;
 const bounded=new Transform({transform(chunk,_,done){
  size+=chunk.length;
  if(size>plainLimit)done(Error('Orderarchief is te groot.'));
  else done(null,chunk);
 }});
 gzip.on('error',error=>bounded.destroy(error));
 bounded.on('close',()=>gzip.destroy());
 gzip.pipe(bounded);
 gzip.end(bytes);
 return Readable.toWeb(bounded,{strategy:{highWaterMark:64*1024,size:chunk=>chunk.byteLength}});
}

export function createOrderArchive(config,fetcher=fetch){
 const cache=new Map();
 async function load(kind,accessToken){
  async function get(parameters){
   const response=await fetcher(new URL('/rest/v1/rpc/portal_read_order_archive',config.supabase),{
    method:'POST',
    headers:{'Content-Type':'application/json',apikey:config.publicKey,Authorization:'Bearer '+accessToken},
    body:JSON.stringify({p_kind:kind,...parameters}),
    signal:AbortSignal.timeout(15000)
   });
   if(!response.ok)throw Object.assign(Error('Historisch archief ophalen mislukt.'),{status:response.status});
   const data=await response.json();
   if(!data)throw Error('Historisch archief ontbreekt.');
   return data;
  }
  const {digest,part_count:count,compressed_bytes:size}=await get({});
  if(!/^[a-f0-9]{64}$/.test(digest)||!Number.isInteger(count)||count<1||count>64
     ||!Number.isInteger(size)||size<1||size>12*1024*1024)throw Error('Ongeldig archief.');
  const parts=[];
  for(let offset=0;offset<count;offset+=5){
   const batch=await Promise.all(Array.from({length:Math.min(count-offset,5)},(_,i)=>get({p_digest:digest,p_part:offset+i})));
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
 return async (kind,request,accessToken)=>{
  if(!kinds.includes(kind))return Response.json({error:'Onbekend archief.'},{status:400,headers:noCache});
  if(!accessToken)return Response.json({error:'Aanmelding vereist.'},{status:401,headers:noCache});
  if(!cache.has(kind))cache.set(kind,load(kind,accessToken).catch(error=>{cache.delete(kind);throw error;}));
  try{
   const bytes=await cache.get(kind);
   const gzip=(request.headers.get('accept-encoding')||'').split(',').some(value=>{
    const [encoding,quality]=value.trim().toLowerCase().split(';');
    return encoding==='gzip'&&(!quality||Number(quality.split('=')[1])>0);
   });
   if(!gzip&&bytes.readUInt32LE(bytes.length-4)>plainLimit)throw Error('Orderarchief is te groot.');
   return new Response(gzip?Readable.toWeb(Readable.from([bytes])):inflateWithLimit(bytes),{
    headers:{...noCache,Vary:'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip','Content-Length':String(bytes.length)}:{})}
   });
  }catch(error){
   console.warn('Orderarchief ophalen mislukt',kind,error.status||error.name);
   return Response.json({error:'De historische '+(kind==='planning'?'planning':'orders')+' konden niet worden opgehaald.'},
    {status:503,headers:noCache});
  }
 };
}
