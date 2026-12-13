export function createPersonnelAccessStore(config,fetcher=fetch){
 const endpoint=new URL('/functions/v1/personnel-access',config.supabase);
 return async (user,accessToken,action,siteUser,session,payload)=>{
  if(!accessToken||user?.id!==siteUser)return {status:403,data:{error:'Geen toegang.'}};
  const response=await fetcher(endpoint,{
   method:'POST',
   headers:{
    'Content-Type':'application/json',
    'x-personnel-access-gateway':config.personnelAccessGatewayKey,
    apikey:config.publicKey,
    Authorization:'Bearer '+accessToken
   },
   body:JSON.stringify({action,siteUser,session,payload}),
   redirect:'error',
   signal:AbortSignal.timeout(12000)
  });
  return {status:response.status,data:await response.json()};
 };
}
