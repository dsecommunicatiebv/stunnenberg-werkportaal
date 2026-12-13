const gatewayHash='abceb47e69fea8903514cc407b454a6cd202cb433dec48ecaf50b94534c7a52f';
const owner='arnoud@stunnenberg.nl';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});

export function createPlanningRosterHandler({env,fetcher=fetch,expectedHash=gatewayHash}:{
 env:(key:string)=>string, fetcher?:typeof fetch, expectedHash?:string
}){
 return async(request:Request)=>{
  if(request.method!=='POST')return json({error:'Verkeerde methode.'},405);
  const gateway=request.headers.get('x-roster-gateway')||'';
  const authorization=request.headers.get('authorization')||'';
  if(!gateway||gateway.length>512||!authorization.startsWith('Bearer '))return json({error:'Geen toegang.'},403);
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(gateway)));
  const hash=Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
  let difference=0;
  for(let i=0;i<hash.length;i++)difference|=hash.charCodeAt(i)^expectedHash.charCodeAt(i);
  if(difference)return json({error:'Geen toegang.'},403);
  let body;
  try{body=await request.json();}catch{return json({error:'Ongeldige invoer.'},400);}
  if(typeof body?.siteUser!=='string'||!body.siteUser||body.siteUser.length>200)return json({error:'Geen toegang.'},403);
  try{
   const base=env('SUPABASE_URL');
   const identity=await fetcher(new URL('/auth/v1/user',base),{
    headers:{Authorization:authorization,apikey:request.headers.get('apikey')||env('SUPABASE_ANON_KEY')},
    redirect:'error'
   });
   if(!identity.ok)return json({error:'Geen toegang.'},403);
   const user=await identity.json();
   if(user.id!==body.siteUser||user.email?.toLowerCase()!==owner||!user.email_confirmed_at||!user.identities?.some((entry:{provider:string})=>entry.provider==='azure'))
    return json({error:'Geen toegang.'},403);
   const url=new URL('/rest/v1/hr_profiles',base);
   url.search=new URLSearchParams({
    id:'neq.MARG',select:'id,name,department,roster,capacity_percentage,in_service,start_date,out_of_service,end_date,removed'
   }).toString();
   const key=env('SUPABASE_SERVICE_ROLE_KEY');
   const response=await fetcher(url,{headers:{apikey:key,Authorization:'Bearer '+key},redirect:'error'});
   if(!response.ok)return json({error:'Actuele personeelsroosters kunnen niet worden opgehaald.'},503);
   const rows=await response.json();
   return json({people:rows.map(p=>({
    id:p.id,name:p.name,department:p.department,roster:p.roster,percentage:Number(p.capacity_percentage),
    inService:p.in_service,start:p.start_date||'',outOfService:p.out_of_service,end:p.end_date||'',removed:p.removed
   }))});
  }catch{return json({error:'Actuele personeelsroosters kunnen niet worden opgehaald.'},503);}
 };
}
if(typeof Deno!=='undefined')Deno.serve(createPlanningRosterHandler({env:key=>Deno.env.get(key)||''}));
