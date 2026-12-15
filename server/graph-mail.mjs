export const testRecipient='info@stunnenberg.nl';

export function readGraphMail(env){
 const tenant=env.INVOICE_MAIL_TENANT_ID?.trim();
 const sender=env.INVOICE_MAIL_SENDER?.trim();
 const clientId=env.INVOICE_MAIL_CLIENT_ID?.trim();
 const clientSecret=env.INVOICE_MAIL_CLIENT_SECRET?.trim();
 return tenant&&/^[a-z0-9.-]+$/i.test(tenant)&&sender&&/^[a-z0-9._+-]+@stunnenberg\.nl$/i.test(sender)&&clientId&&clientSecret?
  {tenant,sender,clientId,clientSecret}:null;
}

export async function graphClient(settings,fetcher=fetch){
 if(!settings)throw Error('Microsoft 365-verzendmailbox is nog niet aangesloten.');
 const {tenant,sender,clientId,clientSecret}=settings;
 const response=await fetcher('https://login.microsoftonline.com/'+tenant+'/oauth2/v2.0/token',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),body:new URLSearchParams({
   client_id:clientId,client_secret:clientSecret,
   scope:'https://graph.microsoft.com/.default',grant_type:'client_credentials'
  })
 });
 if(!response.ok)throw Error('Microsoft 365-verzendtoegang geweigerd (HTTP '+response.status+').');
 const {access_token:token}=await response.json();
 if(!token)throw Error('Microsoft 365 gaf geen verzendtoegang.');
 return async body=>fetcher('https://graph.microsoft.com/v1.0/users/'+encodeURIComponent(sender)+'/sendMail',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{authorization:'Bearer '+token,'content-type':'application/json'},body
 });
}
