import {createPersonnelHandler,hash} from '../personnel/index.ts';

const gatewayHash='7b5381f5fa22d153774b3cd5951765997bd130c3c09140299e1400cfa9ae175f';
const actions=new Set(['login','list','save','pin','logout','announcements','announcement-publish','announcement-read','announcement-pin']);
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});

export function createPersonnelAccessHandler({env,fetcher=fetch,expectedHash=gatewayHash}:{
 env:(key:string)=>string, fetcher?:typeof fetch, expectedHash?:string
}){
 const personnel=createPersonnelHandler({env,fetcher,gatewayHash:expectedHash});
 return async(request:Request)=>{
  if(request.method!=='POST')return json({error:'Verkeerde methode.'},405);
  const authorization=request.headers.get('authorization')||'';
  const gateway=request.headers.get('x-personnel-access-gateway')||'';
  if(!authorization.startsWith('Bearer ')||!gateway||gateway.length>512)return json({error:'Geen toegang.'},403);
  const digest=await hash(gateway);
  let difference=0;
  for(let i=0;i<digest.length;i++)difference|=digest.charCodeAt(i)^expectedHash.charCodeAt(i);
  if(difference)return json({error:'Geen toegang.'},403);
  let bodyText,body;
  try{
   bodyText=await request.text();
   if(bodyText.length>12000)return json({error:'Invoer te groot.'},413);
   body=JSON.parse(bodyText);
  }catch{return json({error:'Ongeldige invoer.'},400);}
  if(!actions.has(body?.action))return json({error:'Onbekende bewerking.'},400);
  try{
   const identity=await fetcher(new URL('/auth/v1/user',env('SUPABASE_URL')),{
    headers:{Authorization:authorization,apikey:request.headers.get('apikey')||env('SUPABASE_ANON_KEY')},
    redirect:'error'
   });
   if(!identity.ok)return json({error:'Geen toegang.'},403);
   const user=await identity.json();
   if(!user.id||user.id!==body.siteUser||!user.email_confirmed_at||!user.identities?.some((entry:{provider:string})=>entry.provider==='azure'))
    return json({error:'Geen toegang.'},403);
   return personnel(new Request(request.url,{
    method:'POST',headers:{'Content-Type':'application/json','x-personnel-gateway':gateway},body:bodyText
   }));
  }catch{return json({error:'De personeelsdienst is tijdelijk niet bereikbaar.'},503);}
 };
}

if(typeof Deno!=='undefined'&&import.meta.main)Deno.serve(createPersonnelAccessHandler({env:key=>Deno.env.get(key)||''}));
