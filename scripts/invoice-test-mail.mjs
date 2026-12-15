import {pathToFileURL} from 'node:url';
import {loadInvoicePrint} from '../server/invoice-print.mjs';
import {workInvoiceXml} from '../web/work-invoice-xml.mjs';

export const testRecipient='info@stunnenberg.nl';
const dateTime=new Intl.DateTimeFormat('sv-SE',{
 timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'
});
const validNumber=/^(?:WP-20[0-9]{2}-[0-9]{6}|[BDC]fac-[0-9]{2}-[0-9]{4})$/;

export function scheduledHour(date){
 const hour=Number(dateTime.formatToParts(date).find(part=>part.type==='hour').value);
 const previous=new Date(date.getTime()-3600000);
 const previousHour=Number(dateTime.formatToParts(previous).find(part=>part.type==='hour').value);
 return previousHour===1&&(hour===2||hour===3);
}

export function messageFor(invoice,pdf,documents){
 if(!validNumber.test(invoice.number))throw Error('Ongeldig factuurnummer in de wachtrij.');
 const base='Factuur-'+invoice.number;
 if(documents.length!==2)throw Error('Leveringsvoorwaarden of tips & tricks ontbreken.');
 const attachments=[{name:base+'.pdf',contentType:'application/pdf',bytes:pdf},
  {name:base+'.xml',contentType:'application/xml',bytes:Buffer.from(workInvoiceXml(invoice))},...documents];
 return {message:{
  subject:'[TEST] Uw factuur '+invoice.number+' van Stunnenberg',
  body:{contentType:'Text',content:'Interne test van de nachtmail. In de bijlage staan de factuur-pdf, XML, leveringsvoorwaarden en tips & tricks.'},
  toRecipients:[{emailAddress:{address:testRecipient}}],
  attachments:attachments.map(({name,contentType,bytes})=>({
   '@odata.type':'#microsoft.graph.fileAttachment',name,contentType,contentBytes:bytes.toString('base64')
  }))
 }};
}

function required(env,key){
 const value=env[key]?.trim();
 if(!value)throw Error('Render mist '+key+'.');
 return value;
}

async function graphClient(env,fetcher){
 const tenant=required(env,'INVOICE_MAIL_TENANT_ID');
 const sender=required(env,'INVOICE_MAIL_SENDER');
 if(!/^[a-z0-9.-]+$/.test(tenant)||!/^[a-z0-9._+-]+@stunnenberg\.nl$/i.test(sender))throw Error('Controleer de Microsoft 365-tenant en verzendmailbox.');
 const response=await fetcher('https://login.microsoftonline.com/'+tenant+'/oauth2/v2.0/token',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),body:new URLSearchParams({
   client_id:required(env,'INVOICE_MAIL_CLIENT_ID'),client_secret:required(env,'INVOICE_MAIL_CLIENT_SECRET'),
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

function database(env,fetcher){
 const base=new URL(required(env,'SUPABASE_URL')),key=required(env,'INVOICE_MAIL_SUPABASE_KEY');
 if(base.protocol!=='https:')throw Error('Gebruik de HTTPS-URL van Supabase.');
 const headers={apikey:key,'content-type':'application/json'};
 if(key.startsWith('eyJ'))headers.authorization='Bearer '+key;
 return async (name,input={})=>{
  const response=await fetcher(new URL('/rest/v1/rpc/'+name,base),{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers,body:JSON.stringify(input)
  });
  if(!response.ok)throw Error('Factuurwachtrij niet bereikbaar (HTTP '+response.status+').');
  return response.json();
 };
}

export async function processQueue({rpc,print,chromium,send,report=console.warn}){
 const result={accepted:0,failed:0};
 for(let job=await rpc('portal_claim_invoice_test_mail');job;job=await rpc('portal_claim_invoice_test_mail')){
  const {invoice,claim}=job;
  const setState=state=>rpc('portal_update_invoice_test_mail',{p_number:invoice.number,p_claim:claim,p_state:state});
  let body;
  try{
   body=JSON.stringify(messageFor(invoice,await print.pdf(invoice,chromium),print.documents));
   if(Buffer.byteLength(body)>4000000)throw Error('De factuurbijlagen zijn te groot voor directe verzending.');
  }catch(error){
   await setState('queued');
   report('Bijlagen konden niet worden voorbereid voor '+invoice.number+'.');
   result.failed++;
   continue;
  }
  if(!await setState('submitting'))continue;
  let state='review',stop=false;
  try{
   const response=await send(body);
   if(response.status===202)state='accepted';
   else if([401,403,429].includes(response.status)){
    state='queued';
    stop=true;
   }
  }catch{
   // The server might have accepted the message. Keep it out of automatic retries.
  }
  if(!await setState(state))throw Error('Microsoft 365-resultaat kon niet worden vastgelegd.');
  if(state==='accepted')result.accepted++;
  else{
   result.failed++;
   report('Testfactuur '+invoice.number+' kreeg status '+state+'.');
  }
  if(stop)break;
 }
 return result;
}

export async function main(env=process.env,now=new Date(),fetcher=fetch){
 if(!scheduledHour(now))return;
 if(env.INVOICE_TEST_MAIL_ENABLED!=='true')throw Error('De nachtmail is uitgeschakeld.');
 const chromium=required(env,'INVOICE_CHROMIUM');
 const rpc=database(env,fetcher);
 const send=await graphClient(env,fetcher);
 const print=await loadInvoicePrint();
 const result=await processQueue({rpc,print,chromium,send});
 console.log('Factuurtestmail',result);
 if(result.failed)process.exitCode=1;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 main().catch(error=>{
  console.error(error.message);
  process.exitCode=1;
 });
}
