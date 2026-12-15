import {graphClient,testRecipient} from './graph-mail.mjs';

export function createProductionCompletionMail(config,fetcher=fetch){
 const settings=config.productionCompletionMail;
 return async (request,session)=>{
  const reply=(data,status=200)=>Response.json(data,{status});
  if(session.user?.email?.toLowerCase()!=='arnoud@stunnenberg.nl'||!session.accessToken){
   return reply({error:'Alleen de interne beheerder kan afmeldmails verzenden.'},403);
  }
  if(request.method==='GET')return reply({available:!!settings});
  if(request.method!=='POST')return reply({error:'Verkeerde methode.'},405);
  if(!settings)return reply({error:'Rechtstreeks mailen wacht op de Microsoft 365-verzendmailbox.'},503);
  const {number,body}=await request.json().catch(()=>({}))||{};
  if(typeof number!=='string'||!/^[1-9]\d{0,14}$/.test(number)||typeof body!=='string'||!body.trim()||body.length>10000){
   return reply({error:'Controleer het ordernummer en de mailtekst.'},422);
  }
  try{
   const ready=await fetcher(config.workerEnv.WORKSPACE_FUNCTION_URL,{
    method:'POST',signal:AbortSignal.timeout(12000),
    headers:{apikey:config.publicKey,Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},
    body:JSON.stringify({action:'production-mail-ready',siteUser:session.user.id,
     payload:{actorEmail:session.user.email.toLowerCase(),number}})
   });
   if(!ready.ok)return reply({error:'De centrale afmelding is niet bevestigd. De mail is niet verstuurd.'},502);
   if(!(await ready.json()).ready)return reply({error:'De complete productie is nog niet centraal afgemeld.'},409);
  }catch{return reply({error:'De centrale afmelding kon niet worden gecontroleerd. De mail is niet verstuurd.'},502);}
  try{
   const send=await graphClient(settings,fetcher);
   const accepted=await send(JSON.stringify({message:{
    subject:'[TEST] Gereedmelding order '+number,body:{contentType:'Text',content:body},
    toRecipients:[{emailAddress:{address:testRecipient}}]
   }}));
   if(accepted.status===202)return reply({accepted:true,recipient:testRecipient});
   if(!accepted.ok)return reply({error:'Microsoft 365 heeft de afmeldmail geweigerd.'},502);
  }catch{}
  return reply({error:'Microsoft 365 heeft de verzending niet bevestigd. Controleer de testmailbox vóór je opnieuw verzendt.'},502);
 };
}
