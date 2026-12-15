import {readFile} from 'node:fs/promises';
import {graphClient,testRecipient} from './graph-mail.mjs';

const allowedDocuments=new Map([
 ['terms','Stunnenberg_leveringsvoorwaarden.pdf'],
 ['tt','TT_Stunnenberg_beletteringen.pdf'],
 ['specs','Aanleverspecificaties_DSE_2026.pdf']
]);
const signatureName='email-signature-arnoud-bedrijfswagenplus.png';
const validFilename=/^Offerte-(?:[1-9][0-9]{0,5}|[BDC]off-[0-9]{2}-[0-9]{4})(?:-[1-9][0-9]{0,14})?\.pdf$/i;

function attachment(name,contentBytes,contentType='application/pdf'){
 return {'@odata.type':'#microsoft.graph.fileAttachment',name,contentType,contentBytes};
}

export function createQuoteTestMail(settings,{fetcher=fetch,read=readFile}={}){
 return async (request,session)=>{
  const reply=(value,status=200)=>Response.json(value,{status});
  if(session.user?.email?.toLowerCase()!=='arnoud@stunnenberg.nl'||!session.accessToken)
   return reply({error:'Alleen de interne beheerder kan testoffertes mailen.'},403);
  if(request.method==='GET')return reply({available:!!settings});
  if(request.method!=='POST')return reply({error:'Verkeerde methode.'},405);
  if(!settings)return reply({error:'Rechtstreeks verzenden wacht op de Microsoft 365-koppeling.'},503);
  if(!request.headers.get('content-type')?.startsWith('application/json'))
   return reply({error:'Ongeldig testmailverzoek.'},400);

  const data=await request.json().catch(()=>null);
  if(typeof data?.subject!=='string'||!data.subject.trim()||data.subject.length>300||
   typeof data.html!=='string'||!data.html.trim()||Buffer.byteLength(data.html)>24000||
   typeof data.pdfName!=='string'||!validFilename.test(data.pdfName)||
   typeof data.pdf!=='string'||data.pdf.length>254000||!/^JVBERi0[A-Za-z0-9+/]*={0,2}$/.test(data.pdf)||
   !Array.isArray(data.documents)||data.documents.length>allowedDocuments.size||
   data.documents.some(id=>!allowedDocuments.has(id))||typeof data.signature!=='boolean')
   return reply({error:'Controleer het onderwerp, de tekst en de bijlagen van de testmail.'},422);

  let send,attachments;
  try{
   attachments=[attachment(data.pdfName,data.pdf),...await Promise.all([...new Set(data.documents)].map(async id=>{
    const name=allowedDocuments.get(id);
    return attachment(name,(await read(new URL('../web/assets/documents/'+name,import.meta.url))).toString('base64'));
   }))];
   if(data.signature){
    const signature=await read(new URL('../web/assets/'+signatureName,import.meta.url));
    attachments.push({...attachment(signatureName,signature.toString('base64'),'image/png'),
     isInline:true,contentId:'stunnenberg-signature'});
   }
   send=await graphClient(settings,fetcher);
  }catch{
   return reply({error:'Microsoft 365-verzending of de bijlagen zijn tijdelijk niet beschikbaar.'},503);
  }
  try{
   const response=await send(JSON.stringify({message:{
    subject:'[TEST] '+data.subject.trim().replace(/[\r\n]/g,' '),
    body:{contentType:'HTML',content:data.html},
    toRecipients:[{emailAddress:{address:testRecipient}}],attachments
   }}));
   if(response.status===202)return reply({accepted:true});
   if([401,403].includes(response.status))return reply({error:'Microsoft 365 geeft het Werkportaal geen recht om via de ingestelde mailbox te verzenden.'},503);
   if(response.status===429)return reply({error:'Microsoft 365 is druk. Probeer het over enkele minuten opnieuw.'},503);
  }catch{
   // A timed-out request may still have reached Microsoft 365.
  }
  return reply({error:'Microsoft 365 heeft de verzending niet bevestigd. Controleer de testmailbox voordat je opnieuw klikt.'},502);
 };
}
