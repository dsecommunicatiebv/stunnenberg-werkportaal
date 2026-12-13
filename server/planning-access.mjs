const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

export function createPlanningAccess(config,fetcher=fetch){
 async function rpc(name,token,args){
  try{
   const response=await fetcher(new URL('/rest/v1/rpc/'+name,config.supabase),{
    method:'POST',headers:{'Content-Type':'application/json',apikey:config.publicKey,Authorization:'Bearer '+token},
    body:JSON.stringify(args),signal:AbortSignal.timeout(12000)
   });
   const result=await response.json();
   if(response.ok)return json(result);
   if(response.status===401||response.status===403||result.code==='42501'){
    return json({error:'Geen toegang tot de centrale planning.'},403);
   }
   if(['40001','23514'].includes(result.code))return json({error:result.message,conflict:true},409);
   if(['22007','22008','22023','22P02'].includes(result.code))return json({error:'Controleer de werkdag, uren en medewerkers.'},400);
   console.warn('Centrale planning niet beschikbaar',name,response.status,result.code||'');
  }catch(error){
   console.warn('Centrale planning niet beschikbaar',name,error.name);
  }
  return json({error:'De centrale planning kon niet worden opgehaald of opgeslagen.'},503);
 }
 return async function planningAccess(request,session){
  const url=new URL(request.url);
  const read=request.method==='GET'&&url.pathname==='/api/cloud/read'&&url.searchParams.get('kind')==='plan';
  const write=request.method==='POST'&&url.pathname==='/api/cloud/write'&&request.headers.get('content-type')?.startsWith('application/json');
  if(!read&&!write)return null;
  const origin=request.headers.get('origin');
  if(read&&origin&&origin!==url.origin)return json({error:'Niet toegestaan.'},403);
  let payload;
  if(write){
   try{payload=await request.clone().json();}catch{return null;}
   if(payload?.kind!=='plan'||!String(payload?.data?.sourceLineId||'').startsWith('access:102:'))return null;
  }
  if(session.user?.email?.toLowerCase()!=='arnoud@stunnenberg.nl'||!session.accessToken){
   return json({error:'Geen toegang tot de centrale planning.'},403);
  }
  if(read){
   const offset=Number(url.searchParams.get('offset')||0);
   if(!Number.isInteger(offset)||offset<0||offset>100000)return json({error:'Ongeldige pagina.'},400);
   return rpc('portal_read_workspace_planning',session.accessToken,{p_offset:offset});
  }
  return rpc('portal_write_access_planning',session.accessToken,{
   p_id:String(payload.id??''),p_revision:payload.revision,p_data:payload.data,p_deleted:payload.deleted===true
  });
 };
}
