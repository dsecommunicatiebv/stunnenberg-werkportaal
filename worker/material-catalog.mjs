export async function materialCatalogRoute(request,env,fetcher,json,ownerEmail){
 const actor=request.headers.get('oai-authenticated-user-id');
 const actorEmail=request.headers.get('oai-authenticated-user-email')?.toLowerCase();
 const url=new URL(request.url);
 const {origin}=url;
 if(!actor||actorEmail!==ownerEmail)return json({error:'Alleen de interne beheerder kan de materiaalcatalogus gebruiken.'},403);
 const list=request.method==='GET';
 if(!list&&(request.method!=='POST'||request.headers.get('origin')!==origin))
  return json({error:'Deze aanvraag is niet toegestaan.'},403);
 if(request.headers.get('origin')&&request.headers.get('origin')!==origin)
  return json({error:'Deze aanvraag is niet toegestaan.'},403);
 if(!env.WORKSPACE_FUNCTION_URL||!env.PERSONNEL_GATEWAY_KEY)
  return json({error:'De centrale materiaalcatalogus is nog niet ingesteld.'},503);
 let body={action:url.searchParams.get('leveranciers')==='1'?'suppliers':'list'};
 if(!list){
  if(!request.headers.get('content-type')?.startsWith('application/json'))
   return json({error:'Ongeldig aanvraagformaat.'},415);
  const reader=request.body?.getReader();
  if(!reader)return json({error:'Ongeldige aanvraag.'},400);
  const decoder=new TextDecoder();
  let size=0,content='';
  try{
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>240000){await reader.cancel();return json({error:'De aanvraag is te groot.'},413);}
    content+=decoder.decode(value,{stream:true});
   }
   body=JSON.parse(content+decoder.decode());
   if(!['save','import','price-update-result','price-update-supplier'].includes(body?.action))throw Error('Ongeldige actie.');
  }catch{return json({error:'Ongeldige aanvraag.'},400);}
  finally{reader.releaseLock();}
 }
 try{
  const endpoint=new URL('/functions/v1/materials',env.WORKSPACE_FUNCTION_URL);
  const response=await fetcher(endpoint.href,{method:'POST',headers:{
   'Content-Type':'application/json','x-personnel-gateway':env.PERSONNEL_GATEWAY_KEY,apikey:env.PERSONNEL_PUBLISHABLE_KEY||''
  },body:JSON.stringify({...body,actor,actorEmail})});
  const result=await response.json();
  if(response.status===401||response.status===403||response.status===404)
   return json({error:'De centrale materiaalcatalogus is niet bereikbaar.'},503);
  return json(result,response.status);
 }catch{return json({error:'De centrale materiaalcatalogus is tijdelijk niet bereikbaar.'},503);}
}
