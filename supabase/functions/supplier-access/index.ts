const gatewayHash='97165dd6b953cc0b6cfe14e13704c63087fc681366b419566161204cf465edf9';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});

export function createSupplierAccessHandler({env,fetcher=fetch,expectedHash=gatewayHash}:{
 env:(key:string)=>string,fetcher?:typeof fetch,expectedHash?:string
}){
 async function db(table:string,params:Record<string,string>,method='GET',body?:unknown){
  const key=env('SUPABASE_SERVICE_ROLE_KEY');
  const endpoint=new URL('/rest/v1/'+table,env('SUPABASE_URL'));
  endpoint.search=new URLSearchParams(params).toString();
  return fetcher(endpoint,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'return=representation'},...(body?{body:JSON.stringify(body)}:{})});
 }
 return async(request:Request)=>{
  if(request.method!=='POST')return json({error:'Verkeerde methode.'},405);
  const gateway=request.headers.get('x-supplier-gateway')||'';
  if(!gateway||gateway.length>512)return json({error:'Geen toegang.'},403);
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(gateway)));
  const hash=Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
  let difference=0;
  for(let i=0;i<hash.length;i++)difference|=hash.charCodeAt(i)^expectedHash.charCodeAt(i);
  if(difference)return json({error:'Geen toegang.'},403);
  let body;
  try{body=await request.json();}catch{return json({error:'Ongeldige invoer.'},400);}
  const {action,siteUser,payload}=body||{};
  if(!siteUser||payload?.actorEmail!=='arnoud@stunnenberg.nl')return json({error:'Geen toegang.'},403);
  const {number,knownRelation,baseSupplier,revision,sealed}=payload;
  if(!Number.isSafeInteger(number)||number<1||!['read','write'].includes(action))return json({error:'Ongeldige invoer.'},400);
  const authorization=request.headers.get('authorization')||'';
  if(!authorization.startsWith('Bearer '))return json({error:'Geen toegang.'},403);
  try{
   const identity=await fetcher(new URL('/auth/v1/user',env('SUPABASE_URL')),{
    headers:{Authorization:authorization,apikey:request.headers.get('apikey')||env('SUPABASE_ANON_KEY')},redirect:'error'
   });
   if(!identity.ok)return json({error:'Geen toegang.'},403);
   const user=await identity.json();
   if(user.id!==siteUser||user.email?.toLowerCase()!==payload.actorEmail||!user.email_confirmed_at||!user.identities?.some((entry:{provider:string})=>entry.provider==='azure'))return json({error:'Geen toegang.'},403);
   const response=await db('portal_customer_mutations',{id:'eq.'+number+':company:default',select:'data,deleted',limit:'1'});
   if(!response.ok)return json({error:'Opslag niet beschikbaar.'},503);
   const [company]=await response.json();
   if(company?.deleted||knownRelation!==true&&company?.data?.created!==true)return json({error:'Relatie niet gevonden.'},404);
   const values=company?.data?.values;
   if(values?.relationCreditorEnabled===false||values?.relationCreditorEnabled!==true&&baseSupplier!==true)return json({error:'Geen actieve leverancier.'},404);
   const table='portal_supplier_access';
   if(action==='read'){
    const result=await db(table,{relation_number:'eq.'+number,select:'sealed,revision,key_version,source_additions',limit:'1'});
    if(!result.ok)return json({error:'Opslag niet beschikbaar.'},503);
    const [row]=await result.json();
    return json(row||{sealed:'',revision:0});
   }
   if(!Number.isSafeInteger(revision)||revision<0||typeof sealed!=='string'||!/^[A-Za-z0-9_-]{38,7000}$/.test(sealed))return json({error:'Ongeldige opslag.'},422);
   const next=revision+1;
   const result=revision===0?await db(table,{},'POST',{relation_number:number,sealed,revision:next,key_version:'primary'}):
    await db(table,{relation_number:'eq.'+number,revision:'eq.'+revision},'PATCH',{sealed,revision:next,key_version:'primary',updated_at:new Date().toISOString()});
   if(result.status===409)return json({error:'Versie gewijzigd.'},409);
   if(!result.ok)return json({error:'Opslag niet beschikbaar.'},503);
   const rows=await result.json();
   return rows.length?json({revision:next}):json({error:'Versie gewijzigd.'},409);
  }catch{return json({error:'Opslag niet beschikbaar.'},503);}
 };
}

if(typeof Deno!=='undefined')Deno.serve(createSupplierAccessHandler({env:key=>Deno.env.get(key)||''}));
