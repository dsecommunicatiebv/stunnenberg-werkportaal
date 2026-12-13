export function createRosterStore(config,fetcher=fetch){
 const endpoint=new URL('/functions/v1/planning-rosters',config.supabase);
 return async (user,accessToken)=>{
  if(!config.rosterAccessGatewayKey||!user?.id||!accessToken)throw Error('Actuele personeelsroosters kunnen niet worden opgehaald.');
  const response=await fetcher(endpoint,{
   method:'POST',
   headers:{
    'Content-Type':'application/json',
    'x-roster-gateway':config.rosterAccessGatewayKey,
    apikey:config.publicKey,
    Authorization:'Bearer '+accessToken
   },
   body:JSON.stringify({siteUser:user.id}),
   redirect:'error',
   signal:AbortSignal.timeout(10000)
  });
  const result=response.ok?await response.json():null;
  if(!Array.isArray(result?.people))throw Error('Actuele personeelsroosters kunnen niet worden opgehaald.');
  return result.people;
 };
}
