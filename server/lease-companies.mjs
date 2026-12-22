const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});

export function createLeaseCompanies(config,{loadRelation,fetcher=fetch}){
 return async (request,session)=>{
  const forbidden=()=>reply({error:'Alleen de interne beheerder kan leasemaatschappijen instellen.'},403);
  if(session.user?.email?.toLowerCase()!=='arnoud@stunnenberg.nl'||!session.accessToken)return forbidden();
  if(!['GET','POST'].includes(request.method))return reply({error:'Ongeldige aanvraag.'},405);
  try{
   let name='portal_read_lease_companies',args={};
   if(request.method==='POST'){
    if(request.headers.get('origin')!==config.origin||!request.headers.get('content-type')?.startsWith('application/json'))return forbidden();
    const raw=await request.text();
    if(raw.length>1024)return reply({error:'De aanvraag is te groot.'},413);
    let data;
    try{data=JSON.parse(raw);}catch{return reply({error:'Ongeldige lease-instelling.'},400);}
    const {number,enabled,revision}=data??{};
    if(!Number.isSafeInteger(number)||number<1||typeof enabled!=='boolean'||!Number.isInteger(revision)||revision<0)
     return reply({error:'Controleer de lease-instelling.'},422);
    const relation=await loadRelation(number,session);
    if(!relation?.name||((relation.blocked||relation.inactive)&&enabled))return reply({error:'Kies een actieve relatie.'},422);
    name='portal_save_lease_company';
    args={p_number:number,p_name:relation.name,p_enabled:enabled,p_revision:revision};
   }
   const response=await fetcher(new URL('/rest/v1/rpc/'+name,config.supabase),{
    method:'POST',headers:{apikey:config.publicKey,Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},
    body:JSON.stringify(args),signal:AbortSignal.timeout(10000)
   });
   const result=await response.json();
   if(result?.code==='40001')return reply({error:result.message},409);
   if(result?.code==='22023')return reply({error:result.message},422);
   if(response.status===401||response.status===403||result?.code==='42501')return forbidden();
   if(response.ok)return reply(result);
  }catch{/* Connectivity and provider errors share the same response. */}
  return reply({error:'De leasemaatschappijen konden niet worden opgehaald of opgeslagen.'},503);
 };
}
