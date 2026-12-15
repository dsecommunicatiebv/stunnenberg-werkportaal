// Offer email preparation and customer interaction preview. No outbound transport is configured.
const QuoteDelivery=(()=>{
 const documents=[{id:'terms',label:'Leveringsvoorwaarden',name:'Stunnenberg_leveringsvoorwaarden.pdf',path:'assets/documents/Stunnenberg_leveringsvoorwaarden.pdf'},{id:'tt',label:'T&T beletteringen',name:'T&T_Stunnenberg_beletteringen.pdf',path:'assets/documents/TT_Stunnenberg_beletteringen.pdf'},{id:'specs',label:'Aanleverspecificaties',name:'Aanleverspecificaties_DSE_2026.pdf',path:'assets/documents/Aanleverspecificaties_DSE_2026.pdf'}];
 let current=null;
 function target(id){const request=db.requests.find(r=>r.id===id),dossier=typeof Dossiers==='undefined'?null:Dossiers.get(request?.dossierId||id),rows=dossier?Dossiers.activeLines(dossier.id):request&&!Dossiers.inactive(request)?[request]:[];if(!rows.length)throw Error('Voeg eerst een gecalculeerde regel toe aan de aanvraag.');if(rows.some(r=>r.standalonePurpose))throw Error('Koppel deze calculatie eerst aan een klant.');return {id:dossier?.id||request.id,record:dossier||request,rows,dossier};}
 function ready(t,{pdf=false}={}){
  if(t.rows.some(r=>r.orderNumber))throw Error('Deze aanvraag is al omgezet naar een order. Open de order om verder te werken.');
  if(pdf){
   if(!t.rows.every(QuoteLetter.hasPdfPrice))throw Error('Bereken en bewaar eerst de prijs van alle offerteregels.');
   return;
  }
  if(t.rows.some(r=>r.status!=='ready'||!Number.isFinite(price(r))||price(r)<=0))throw Error('Sla eerst alle calculatieregels op als offerte.');
 }
 function lastSentVersion(t){
  const handoff=t.record.deliveryHandoff;
  if(handoff?.confirmedAt&&handoff.contentFingerprint)
   return {revision:handoff.revision,contentFingerprint:handoff.contentFingerprint};
  return handoff?.previousSent;
 }
 function canQueueOffer(t,revision){
  return t.rows.every(r=>['calc','ready','sent'].includes(r.status))&&
   (t.rows.some(r=>r.status!=='sent')||revision>(lastSentVersion(t)?.revision??revision));
 }
 function canConfirmSent(t){
  const handoff=t.record.deliveryHandoff;
  return !!handoff&&!handoff.confirmedAt&&(canQueueOffer(t,handoff.revision)||
   !t.record.emailSentAt&&t.rows.every(r=>r.status==='sent'));
 }
 async function offerRevision(t,m){
  const content=QuoteLetter.render({...m,date:'',status:'ready',version:1,showDraftPrices:true,
   head:{...m.head,status:'ready'},lines:m.lines.map(line=>({...line,status:'ready'}))},{editing:false});
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content));
  const contentFingerprint=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
  const sent=lastSentVersion(t),draft=t.record.deliveryHandoff;
  let revision;
  if(sent)revision=sent.revision+(sent.contentFingerprint===contentFingerprint?0:1);
  else if(draft?.contentFingerprint===contentFingerprint)revision=draft.revision;
  else{
   const changed=t.rows.some(row=>row.deliveryResponse?.kind==='question'||
    row.emailSentAt&&row.status!=='sent');
   const previous=draft?.revision||(!t.dossier?draft?.versions?.find(row=>row.id===t.id)?.version:undefined);
   revision=changed?previous?Number(previous)+1:Math.max(Number(m.version)||1,2):Number(m.version)||1;
  }
  return {revision,contentFingerprint};
 }
 function model(t){return t.dossier?QuoteLetter.dossierModel(t.dossier):QuoteLetter.model(t.rows[0]);}
 function fingerprint(t,withTax=true){const head=t.record;return JSON.stringify({head:[head.client,head.customerNumber,head.title,head.po,head.invoiceId,head.contactEmail,head.poRequired],rows:t.rows.map(r=>[r.id,r.version,r.status,price(r),r.calculationSavedAt,r.subject,r.description,r.productSpecification]),tax:!withTax||typeof CustomerVAT==='undefined'?null:CustomerVAT.resolve(model(t).head),production:QuoteLetter.productionText?.(model(t).head)});}
 function defaultCc(t,m,to){return typeof CustomerRecords==='undefined'?'':CustomerRecords.mailCc(m.head?.customerNumber||t.record.customerNumber,to);}
 function defaults(t,m){const previous=t.record.emailDraft||{},contact=m.contact||t.rows[0].contactName||'',first=contact.trim().split(/\s+/)[0]||'klant';const draft={to:m.email||t.rows[0].contactEmail||'',subject:'Offerte '+QuoteLetter.referenceNumber(m)+' · '+m.title,body:'Beste '+first+',\n\nConform je verzoek ontvang je in de bijlage onze aanbieding voor: **'+m.title+'**.',personal:'',closing:'Mochten er nog vragen zijn, neem dan gerust contact met mij op.',signature:true,aiNotice:true,newsletter:true,attachments:['terms','specs',...(t.rows.some(r=>r.route==='Belettering')?['tt']:[])],...structuredClone(previous)};if(previous.subject&&/^(?:[1-9]\d{0,5}|[BDC]off-\d{2}-\d{4})$/.test(String(m.number))){
  const pattern=new RegExp('(^|[^0-9])'+m.number+'(?:-[0-9]+)?(?=$|[^0-9])');
  const reference=QuoteLetter.referenceNumber(m);
  draft.subject=pattern.test(draft.subject)?draft.subject.replace(pattern,(_,prefix)=>prefix+reference):
   m.version>1?draft.subject+' · '+reference:draft.subject;
 }return {...draft,cc:draft.ccOverride===true?draft.cc:defaultCc(t,m,draft.to)};}
 function capture(form=document.querySelector('#quote-delivery-form')){if(!current||form?.id!=='quote-delivery-form')return current?.draft;const f=new FormData(form);if(f.get('cc')!==null&&String(f.get('cc')||'')!==current.draft.cc)current.draft.ccOverride=true;for(const key of ['to','cc','subject','body','personal','closing'])current.draft[key]=String(f.get(key)||'');for(const key of ['signature','aiNotice','newsletter'])current.draft[key]=f.get(key)==='yes';current.draft.attachments=[...form.querySelectorAll('[data-delivery-attachment]:checked')].map(e=>e.value);return current.draft;}
 const mailParagraphStyle='margin:0 0 10px;line-height:1.4';
 function paragraphs(text){
  return esc(text).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').split(/\n\s*\n/).filter(Boolean)
   .map(part=>`<p style="${mailParagraphStyle}">${part.replaceAll('\n','<br>')}</p>`).join('');
 }
 function selected(d){return documents.filter(doc=>d.attachments.includes(doc.id));}
 const termsNotice='Voor alle diensten en leveringen gelden onze leveringsvoorwaarden in de bijlage.';
 function offerViewHtml(personalLink,file,withTerms){
  if(file&&!personalLink)return '';
  const button=file?`<a href="${esc(personalLink+'/bekijken')}"
    style="display:inline-block;border:12px solid #fac400;background-color:#fac400;color:#111111;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;text-decoration:none;white-space:nowrap">Offerte bekijken</a>`:
   '<button type="button" class="btn primary" data-delivery-customer data-next-action>Offerte bekijken</button>';
  return `<p style="${mailParagraphStyle}">Open je offerte om die goed te keuren of een wijziging door te geven. Na je akkoord ontvang je een opdrachtbevestiging en plannen we je order in.</p>
   <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr>
    <td ${file?'bgcolor="#fac400" style="border-radius:6px"':''} valign="middle">${button}</td>
    ${withTerms?`<td valign="middle" style="padding-left:12px;color:#575757;font-family:Arial,sans-serif;font-size:13px;line-height:17px">${termsNotice}</td>`:''}
   </tr></table>`;
 }
 function signatureHtml(file){
  const image=file?'cid:stunnenberg-signature':'assets/email-signature-arnoud-bedrijfswagenplus.png?v=accessoires';
  return `<img src="${image}"
   alt="Met vriendelijke groet, Arnoud de Waal — Stunnenberg — 0481 35 00 48. BedrijfswagenPlus: bedrijfswageninrichtingen - elektronica - accessoires"
   style="display:block;width:100%;max-width:760px;height:auto;margin-bottom:12px">`;
 }
 function emailHtml(d,m,{file=false,personalLink=''}={}){
  const docs=selected(d),specs=docs.find(doc=>doc.id==='specs');
  const withTerms=docs.some(doc=>doc.id==='terms');
  const offerButton=offerViewHtml(personalLink,file,withTerms);
  const documentLabel=doc=>file?esc(doc.name):`<a href="${esc(doc.path)}" target="_blank" rel="noopener">${esc(doc.name)}</a>`;
  const newsletter=MailRouting.mailto({to:'arnoud@stunnenberg.nl',subject:'Aanmelding nieuwsbrief',body:'Ik wil graag op de lijst.\n\nNaam: '+m.client});
  const subscribe=`<a href="${esc(newsletter)}"
   style="display:inline-block;background-color:#fac400;border:3px solid #fac400;border-left-width:8px;border-right-width:8px;border-radius:4px;color:#111111;font-size:12px;line-height:14px;font-weight:bold;text-decoration:none">Aanmelden</a>`;
  const notes=[
   d.aiNotice&&specs&&`<strong>AI-bestanden aanleveren.</strong> Lever je zelf een ontwerp of AI-bestand aan? Lees in ${documentLabel(specs)} het hoofdstuk over aanleveren van AI-bestanden om fouten en extra kosten te voorkomen.`,
   d.newsletter&&`Onze nieuwsbrief ontvangen? ${subscribe}`,
   !offerButton&&withTerms&&termsNotice,
   docs.length&&`<strong>Bijlagen</strong> · ${docs.map(documentLabel).join(' · ')}`
  ].filter(Boolean);
  return `<article class="delivery-mail"><div class="delivery-mail-body">
   ${paragraphs(d.body)}${paragraphs(d.personal)}${offerButton}${paragraphs(d.closing)}
   ${d.signature?signatureHtml(file):''}
   ${notes.length?`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td style="padding:8px 0 0;border-top:1px solid #e6e6e6;font-family:Arial,sans-serif;font-size:13px;line-height:17px;color:#575757">
     ${notes.map((note,index)=>`<p style="margin:0 0 ${index===notes.length-1?'0':'5px'};font-size:13px;line-height:17px">${note}</p>`).join('')}
    </td>
   </tr></table>`:''}
  </div></article>`;
 }
 function emailFields(d){
  return `<div class="form-grid">
   <label><span class="label">Aan</span><input class="field" type="email" name="to" value="${esc(d.to)}" required></label>
   <label><span class="label">CC</span><input class="field" type="email" name="cc" maxlength="254" value="${esc(d.cc)}"></label>
   <label class="wide"><span class="label">Onderwerp</span><input class="field" name="subject" value="${esc(d.subject)}" maxlength="300" required></label>
  </div>
  <label><span class="label">Aanhef en toelichting</span><textarea class="field" name="body" rows="3">${esc(d.body)}</textarea></label>
  <div class="delivery-message-fields">
   <label><span class="label">Persoonlijke toelichting</span><textarea class="field" name="personal" rows="2" placeholder="Optioneel">${esc(d.personal)}</textarea></label>
   <label><span class="label">Afsluitende tekst</span><textarea class="field" name="closing" rows="2">${esc(d.closing)}</textarea></label>
  </div>
  <div class="delivery-options">${[
   ['signature','Handtekening Arnoud de Waal'],
   ['aiNotice','Toelichting aanleveren AI-bestanden'],
   ['newsletter','Aanmeldlink nieuwsbrief']
  ].map(([key,label])=>`<label class="calc-check"><input name="${key}" type="checkbox" value="yes" ${d[key]?'checked':''}> ${label}</label>`).join('')}</div>`;
 }
 function compose(){if(!current)return;const {draft:d,model:m}=current;const canConfirm=!MailRouting.testRecipient&&canConfirmSent(target(current.id));
  const heading=`<h2>Offerte verzenden</h2>
   <p>${MailRouting.notice?
    (current.directTestMail?MailRouting.notice:'Rechtstreeks verzenden wacht op de Microsoft 365-koppeling. '+MailRouting.notice):
    'Open het gedownloade concept in Outlook en bevestig daarna de verzending.'}</p>`;
  showModal('Offerte verzenden',`<form id="quote-delivery-form"><div class="delivery-heading"><div><span class="eyebrow">Offerte ${esc(QuoteLetter.referenceNumber(m))}</span><h3>${esc(m.title)}</h3><p>${esc(m.client)}${m.contact?' · '+esc(m.contact):''}</p></div><div class="delivery-top-actions">
   <button type="button" class="btn" data-delivery-customer>Klantweergave bekijken</button>
  <div class="delivery-archive" data-delivery-archive ${current.pdf?'':'hidden'}>
   <button type="button" class="btn" data-delivery-save-pdf data-save-action>PDF opslaan</button>
   <button type="button" class="btn" data-delivery-link-archive ${QuoteMailFile.canLinkArchive(current.pdf)?'':'hidden'}>Offertemap kiezen</button>
   <details><summary>Offertemappen</summary>
   <p class="subtext" data-delivery-archive-help ${QuoteMailFile.canLinkArchive(current.pdf)?'':'hidden'}>Kies bij de eerste keer de map voor deze werkroute.</p>
   ${QuoteMailFile.fileDetails(m).archives.map(({route,path})=>
    `<p class="subtext">Offertemap ${esc(route)} <code>${esc(path)}</code></p>`).join('')}
   </details>
   <p data-delivery-archive-status role="status">${esc(current.archiveStatus||'')}</p>
  </div>
  </div></div><div class="delivery-layout"><section class="box delivery-editor"><h3>E-mailinfo</h3>${emailFields(d)}<div class="delivery-attachment-heading"><h3>Bijlagen</h3><input class="field" data-delivery-search aria-label="Bijlagen zoeken" placeholder="Bijlagen zoeken…"></div><div class="delivery-documents">${documents.map(doc=>`<div class="delivery-document" data-delivery-document="${doc.id}"><label class="calc-check"><input type="checkbox" data-delivery-attachment value="${doc.id}" ${d.attachments.includes(doc.id)?'checked':''}><span><strong>${esc(doc.label)}</strong><small>${esc(doc.name)}</small></span></label><a class="textlink" href="${doc.path}" target="_blank" rel="noopener">Bekijken ↗</a></div>`).join('')}</div></section>
   <section class="delivery-preview"><h3>E-mailpreview</h3><div data-delivery-mail>${emailHtml(d,m)}</div></section>
   <div class="delivery-send-actions">
    <button type="button" class="btn primary" data-delivery-pdf>${MailRouting.testRecipient&&!current.directTestMail?'Outlook-concept downloaden':'E-mail verzenden'}</button>
    <p data-delivery-pdf-status role="status" hidden></p>
    <div class="note" data-delivery-error hidden role="alert"></div>
   </div>
   <div class="delivery-editor-actions">
    <button type="button" class="btn" data-delivery-save data-save-action>Opslaan</button>
    ${current.pdfOnly?'':'<button type="submit" class="btn" data-delivery-simulate>Aanbieden testen · geen e-mail</button>'}
    <button type="button" class="btn" data-delivery-confirm-sent ${canConfirm?'':'hidden style="display:none"'}>Verzending bevestigen</button>
   </div>
  </div>
</form>`,'','',heading);}
 async function testMailAvailable(){
  if(!MailRouting.testRecipient)return false;
  try{
   const response=await fetch('/api/quote-test-mail',{credentials:'same-origin',cache:'no-store'});
   return response.ok&&(await response.json()).available===true;
  }catch{return false;}
 }
 async function sendTestMail(draft,html,offer){
  let binary='';
  for(let offset=0;offset<offer.data.length;offset+=8192)
   binary+=String.fromCharCode(...offer.data.subarray(offset,offset+8192));
  const response=await fetch('/api/quote-test-mail',{
   method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({subject:draft.subject.trim(),html,pdfName:offer.name,pdf:btoa(binary),
    documents:selected(draft).map(document=>document.id),signature:draft.signature})
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.accepted!==true)throw Error(result.error||'Kon de verzending van de testmail niet bevestigen.');
 }
 async function open(id,{pdf=false}={}){if(clientMode)return false;let t=target(id);ready(t,{pdf});if(typeof ActionLists!=='undefined')ActionLists.trackRequest(t.id);if(typeof ProspectFlow!=='undefined'&&ProspectFlow.is(t.record)&&ProspectFlow.offerIssues(t.record).length)return ProspectFlow.open(t.id,'quote');if(typeof QuoteNumbers!=='undefined'&&QuoteNumbers.annual?.()){await QuoteNumbers.ensure(t.record);t=target(id);ready(t,{pdf});}const initial=fingerprint(t,false),m=model(t);if(typeof CustomerVAT!=='undefined'){const ok=await CustomerVAT.ensure(m.head,{fresh:true}),tax=CustomerVAT.resolve(m.head);if((!ok&&!CustomerVAT.hasOverride?.(m.head))||!(CustomerVAT.isComplete?CustomerVAT.isComplete(tax):tax.rate!==null))throw Error('Controleer eerst de btw-regeling bij Factuurgegevens.');}if(typeof Directory!=='undefined'&&m.head.customerNumber&&(!m.contact||!m.email)){try{const data=await Directory.customer(m.head.customerNumber);if(Number(data.customer?.number)===Number(m.head.customerNumber)){const contact=data.contacts?.find(c=>String(c.id)===String(t.record.contactId))||data.contacts?.find(c=>m.contact&&c.name===m.contact);if(contact){m.contact=contact.name||m.contact;m.email=contact.email||m.email;}}}catch{}}
 const directTestMail=await testMailAvailable();
 t=target(id);ready(t,{pdf});if(initial!==fingerprint(t,false))throw Error('De calculatie is gewijzigd. Open het verzendvoorbeeld opnieuw.');const finalModel=model(t),plannedVersion=await offerRevision(t,finalModel);if(initial!==fingerprint(target(id),false))throw Error('De calculatie is gewijzigd. Open het verzendvoorbeeld opnieuw.');finalModel.version=plannedVersion.revision;if(pdf)finalModel.showDraftPrices=true;if(!finalModel.contact&&m.contact)finalModel.contact=m.contact;if(!finalModel.email&&m.email)finalModel.email=m.email;current={id:t.id,model:structuredClone(finalModel),plannedVersion,draft:defaults(t,finalModel),fingerprint:fingerprint(t),offered:false,directTestMail,pdfOnly:t.rows.some(r=>r.status==='calc')};
 if(pdf&&finalModel.email){
  current.draft.to=finalModel.email;
  if(!current.draft.ccOverride)current.draft.cc=defaultCc(t,finalModel,current.draft.to);
 }
 compose();
 if(pdf&&current.draft.to)await downloadPdf(document.querySelector('[data-delivery-pdf]'),{captureForm:false});
 return true;}
 async function downloadPdf(button,{captureForm=true}={}){
  if(clientMode||!current||!button||button.disabled)return;
  const session=current,draft=structuredClone(captureForm?capture():session.draft);
  let advanced=false;
  try{
   validateDraft(MailRouting.route(draft));
   const t=target(session.id);
   ready(t,{pdf:true});
   if(t.rows.some(row=>row.status==='question'))throw Error('Sla de aangepaste calculatie eerst op voordat je de gewijzigde offerte verstuurt.');
   if(session.fingerprint!==fingerprint(t))throw Error('De offerte is gewijzigd. Open het mailconcept opnieuw.');
   button.disabled=true;
   const previousError=document.querySelector('[data-delivery-error]');
   if(previousError)previousError.hidden=true;
   const status=document.querySelector('[data-delivery-pdf-status]');
   if(status){status.hidden=false;status.textContent='Offerte en bijlagen klaarmaken…';}
   const link=CloudStorage.newQuoteLink();
   const offer=await QuoteMailFile.preparePdf(session.model,{personalLink:link.url});
   if(!button.isConnected||current!==session)return;
   const verify=()=>{
    if(!button.isConnected||current!==session||session.fingerprint!==fingerprint(target(session.id)))
     throw Error('De offerte is gewijzigd. Open het mailconcept opnieuw.');
   };
   await CloudStorage.issueQuoteLink(session.id,session.model,offer.data,verify,link.token);
   const html=emailHtml(draft,session.model,{file:true,personalLink:link.url});
   const file=session.directTestMail?null:await QuoteMailFile.prepare(session.model,draft,html,selected(draft),offer);
   if(!button.isConnected||current!==session)return;
   const latest=target(session.id);
   if(session.fingerprint!==fingerprint(latest))throw Error('De offerte is gewijzigd. Open het mailconcept opnieuw.');
   if(MailRouting.testRecipient&&!session.pdfOnly){
    advanced=await CloudStorage.advanceQuoteTest(session.id,verify);
    session.fingerprint=fingerprint(target(session.id));
    if(advanced&&typeof ActionLists!=='undefined')ActionLists.openStage('waiting');
   }
   if(session.directTestMail){
    if(status)status.textContent='Testmail doorgeven aan Microsoft 365…';
    await sendTestMail(draft,html,offer);
   }else QuoteMailFile.download(file);
   session.pdf=file?.pdf||offer;
   const archive=document.querySelector('[data-delivery-archive]');
   if(archive){
    archive.hidden=!session.pdf;
    for(const control of archive.querySelectorAll?.('[data-delivery-link-archive],[data-delivery-archive-help]')||[])
     control.hidden=!QuoteMailFile.canLinkArchive(session.pdf);
   }
   if(!MailRouting.testRecipient&&canQueueOffer(latest,session.plannedVersion.revision)){
    const previousSent=lastSentVersion(latest);
    atomic(latest,()=>{
     latest.record.emailDraft=structuredClone(draft);
     latest.record.deliveryHandoff={...deliveryRecord(latest,draft,new Date()),...session.plannedVersion,
      ...(previousSent?{previousSent}:{}),fingerprint:session.fingerprint};
    });
    const confirmButton=document.querySelector('[data-delivery-confirm-sent]');
    if(confirmButton){confirmButton.hidden=false;confirmButton.style.display='';}
    if(typeof render==='function')render();
   }
   if(status){
    const mailStatus=session.directTestMail?'Microsoft 365 heeft de testmail naar '+MailRouting.testRecipient+' aangenomen.':
     MailRouting.notice||'Verstuur het gedownloade .eml-bestand in Outlook en klik daarna op Verzending bevestigen.';
    status.textContent=mailStatus+(advanced?' De testofferte staat op Wachten op fiat.':'');
   }
   await archivePdf(session,{automatic:true});
  }catch(err){
   if(button.isConnected&&current===session){
    const status=document.querySelector('[data-delivery-pdf-status]');
    if(status)status.hidden=true;
    error(err.message+(advanced?' De testofferte staat op Wachten op fiat.':''));
   }
  }finally{button.disabled=false;}
 }
 async function archivePdf(session,{automatic=false,link=false}={}){
  if(!session.pdf||session.archiveBusy)return;
  session.archiveBusy=true;
  try{
   if(link)await QuoteMailFile.linkArchive(session.pdf);
   const message=await QuoteMailFile.savePdf(session.pdf,{automatic:automatic||link});
   session.archiveStatus=message||(link?'Offertemap gekoppeld.':'');
  }catch(error){
   if(error.name!=='AbortError')session.archiveStatus='De PDF kon niet worden opgeslagen: '+error.message;
  }finally{
   session.archiveBusy=false;
   const status=current===session&&document.querySelector('[data-delivery-archive-status]');
   if(status)status.textContent=session.archiveStatus||'';
  }
 }
 function error(message){const node=document.querySelector('[data-delivery-error]');if(node){node.textContent=message;node.hidden=false;node.scrollIntoView?.({block:'nearest'});}else toast(message);}
 function saveDraft(){const t=target(current.id),prior=t.record.emailDraft;capture();t.record.emailDraft={...structuredClone(current.draft),savedAt:new Date().toISOString()};if(save()===false){if(prior===undefined)delete t.record.emailDraft;else t.record.emailDraft=prior;throw Error('Het e-mailconcept kon niet worden opgeslagen. Je invoer is behouden.');}toast('E-mailconcept bewaard.');return true;}
 function validateDraft(d){if(!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(String(d.to||'').trim()))throw Error('Vul één geldig e-mailadres voor de ontvanger in.');const cc=String(d.cc||'').trim();if(cc&&(cc.length>254||!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(cc)))throw Error('Vul één geldig CC-mailadres in.');if(!String(d.subject||'').trim()||/[\r\n]/.test(d.subject))throw Error('Vul een onderwerp op één regel in.');if(!String(d.body||'').trim())throw Error('Vul de e-mailtekst in.');}
 function atomic(t,change){const before=t.rows.map(r=>structuredClone(r)),owner=t.dossier?structuredClone(t.record):null;try{change();if(save()===false)throw Error('Opslaan is niet gelukt. De status is behouden.');}catch(e){for(const [i,r] of t.rows.entries()){Object.keys(r).forEach(k=>delete r[k]);Object.assign(r,before[i]);}if(owner){Object.keys(t.record).forEach(k=>delete t.record[k]);Object.assign(t.record,owner);}throw e;}}
 function deliveryRecord(t,draft,at){
  return {createdAt:at.toISOString(),to:draft.to,documents:selected(draft).map(({id,name})=>({id,name})),
   versions:t.rows.map(({id,version})=>({id,version}))};
 }
 function confirmSent(){
  if(MailRouting.testRecipient)throw Error(MailRouting.notice);
  if(clientMode||!current)return false;
  const t=target(current.id),handoff=t.record.deliveryHandoff;
  if(!canConfirmSent(t))throw Error('Maak eerst een Outlook-concept voor deze offerte.');
  const draft=t.record.emailDraft;
  if(handoff.fingerprint?handoff.fingerprint!==fingerprint(t):
    JSON.stringify(handoff.versions)!==JSON.stringify(deliveryRecord(t,draft,new Date()).versions))
   throw Error('De offerte is gewijzigd. Maak eerst een nieuw Outlook-concept.');
  ready(t,{pdf:true});
  queueOffer(t,draft);
  if(typeof ActionLists!=='undefined')ActionLists.openRequest(t.rows[0]);else render();
  closeModal();
  toast('Verzending bevestigd. De offerte staat op Wachten op fiat.');
  return true;
 }
 function queueOffer(t,draft,{demo=false}={}){
  const now=new Date(),date=now.toISOString().slice(0,10),expiry=new Date(now);
  expiry.setDate(expiry.getDate()+14);
  const tax=typeof CustomerVAT==='undefined'?null:CustomerVAT.resolve(model(t).head);
  atomic(t,()=>{
   t.record.emailDraft=structuredClone(draft);
   for(const row of t.rows){
    if(tax)row.vatSnapshot={key:tax.key,rate:tax.rate,customerNumber:tax.number,invoiceId:tax.invoiceId,
     rule:tax.rule?structuredClone(tax.rule):null,vatId:tax.rule?.id??null,vatCode:tax.rule?.code||'',
     vatText:tax.rule?.text||'',showVatNumber:tax.rule?.showVatNumber??false,checkedAt:now.toISOString()};
    row.status='sent';
    row.sentAt=date;
    if(!demo){
     row.emailSentAt=now.toISOString();
     row.statusStartedAt=now.toISOString();
    }
    row.expires=expiry.toISOString().slice(0,10);
    row.history??=[];
    row.history.push((demo?'Aanbieden getest vanuit e-mailpreview':'Verzending in Outlook bevestigd')+
     ' · '+DateFields.show(date)+(demo?' · geen e-mail verstuurd':''));
   }
   if(demo)t.record.deliveryPreview=deliveryRecord(t,draft,now);
   else {
    t.record.emailSentAt=now.toISOString();
    t.record.deliveryHandoff.confirmedAt=t.record.emailSentAt;
   }
  });
 }
 async function startQuoteTest(form){
  const button=form.querySelector('[data-delivery-simulate]');
  if(!button||button.disabled||!current)return;
  const session=current;
  button.disabled=true;
  try{
   const verify=()=>{
    if(!form.isConnected||current!==session||session.fingerprint!==fingerprint(target(session.id)))
     throw Error('De offerte is gewijzigd. Open de actuele offerte opnieuw.');
   };
   await CloudStorage.advanceQuoteTest(session.id,verify);
   closeModal();
   ActionLists.openStage('waiting');
   toast('Testofferte staat op Wachten op fiat.');
  }finally{button.disabled=false;}
 }
 function simulate(draft){if(clientMode||!current)throw Error('Open eerst het verzendvoorbeeld.');if(draft)current.draft=structuredClone(draft);else capture();const t=target(current.id);ready(t);if(current.fingerprint!==fingerprint(t))throw Error('De calculatie is gewijzigd sinds de preview. Open het verzendvoorbeeld opnieuw.');validateDraft(current.draft);queueOffer(t,current.draft,{demo:true});current.offered=true;current.offeredDraft=structuredClone(current.draft);current.model=structuredClone(model(t));current.fingerprint=fingerprint(t);if(typeof ActionLists!=='undefined')ActionLists.openStage('waiting');else render();customer();toast('Demo-aanbod vastgelegd. Er is geen e-mail verstuurd.');return true;}
 function customer(){if(!current)return;capture();const m=structuredClone(current.model),d=current.offered?current.offeredDraft:current.draft;if(current.offered){m.status='sent';m.isDossier=false;m.head.status='sent';m.head.expires=m.lines[0]?.expires;m.head.vatSnapshot=m.lines[0]?.vatSnapshot;}showModal('Naar de offerte',`<section class="delivery-customer"><div class="delivery-customer-intro"><span class="eyebrow">Klantweergave · ${current.offered?'demo-aanbod':'preview'}</span><h2>Je offerte staat klaar.</h2><p>${esc(m.title)} · ${esc(m.client)}</p></div><div class="note">Dit is een voorbeeld in de app. Er is geen e-mail verzonden of externe klantlink aangemaakt.</div>${QuoteLetter.render(m,{editing:false})}<section class="box"><h3>Bijbehorende documenten</h3><div class="delivery-customer-docs">${selected(d).map(doc=>`<a class="btn small" href="${doc.path}" target="_blank" rel="noopener">${esc(doc.label)} ↗</a>`).join('')||'<p>Geen aanvullende documenten geselecteerd.</p>'}</div></section><section class="box"><h3>Hoe wil je reageren?</h3><div class="actions"><button type="button" class="btn primary" data-delivery-response="approve">${icon('check')} Accepteren</button><button type="button" class="btn" data-delivery-response="question">${icon('mail')} Vraag stellen</button></div></section><button type="button" class="textlink" data-delivery-compose>← Terug naar e-mailpreview</button></section>`,'Bekijk de prijs, specificaties en bijlagen. Reageren hieronder is een demonstratie.');}
 function response(kind){if(!current||!['approve','question'].includes(kind))return;showModal(kind==='approve'?'Offerte accepteren':'Vraag over de offerte',`<form id="delivery-response-form" data-kind="${kind}"><div class="note">${current.offered?'Je reactie wordt als demoreactie bij de aanvraag vastgelegd.':'Je test de klantweergave. Dit verandert de aanvraag nog niet.'} Er wordt geen echte opdracht geplaatst of e-mail verzonden.</div><label><span class="label">Je naam</span><input class="field" name="name" value="${esc(current.model.contact||'')}" required></label><label><span class="label">${kind==='approve'?'Opmerking (optioneel)':'Je vraag'}</span><textarea class="field" name="message" rows="4" ${kind==='question'?'required':''}></textarea></label>${kind==='approve'?`<label class="calc-check"><input type="checkbox" name="confirm" value="yes" required> Ik ga in deze demo akkoord met de getoonde offerteversie, specificaties en geselecteerde voorwaarden.</label>`:''}<div class="note" data-delivery-error hidden role="alert"></div><div class="actions"><button type="submit" class="btn primary">${kind==='approve'?'Akkoord bevestigen (demo)':'Vraag indienen (demo)'}</button><button type="button" class="btn" data-delivery-customer>Terug naar offerte</button></div></form>`);}
 function respond(kind,name,message,confirm){if(!current||!['approve','question'].includes(kind))throw Error('Open eerst de offerte.');name=String(name||'').trim();message=String(message||'').trim();if(!name||kind==='question'&&!message||kind==='approve'&&!confirm)throw Error(kind==='approve'?'Vul je naam in en bevestig het akkoord.':'Vul je naam en vraag in.');if(current.offered){const t=target(current.id);if(current.fingerprint!==fingerprint(t)||t.rows.some(r=>r.status!=='sent'))throw Error('Deze offerteversie is gewijzigd of er is al gereageerd. Open de aanvraag opnieuw.');const time=new Date().toISOString();atomic(t,()=>{for(const r of t.rows){r.status=kind==='approve'?'approved':'question';r.history.push((kind==='approve'?'Demo-akkoord':'Demovraag')+' door '+name+' · versie '+r.version+' · '+time+(message?' · '+message:''));if(kind==='question')r.missing=message;r.deliveryResponse={kind,name,message,at:time,version:r.version,documents:selected(current.offeredDraft).map(d=>d.name),demo:true};}});current.fingerprint=fingerprint(t);current.offered=false;render();}
 showModal(kind==='approve'?'Akkoord ontvangen (demo)':'Vraag ontvangen (demo)',`<section class="box"><h3>${kind==='approve'?'Bedankt voor je akkoord.':'Bedankt voor je vraag.'}</h3><p>${kind==='approve'?'Het akkoord op de getoonde offerte is getest.':'Je vraag is getest en staat klaar voor opvolging.'}</p><p class="subtext">Dit is een demonstratie. Er is geen echte opdracht geplaatst of e-mail verzonden.</p></section><button type="button" class="btn" data-action="close">Sluiten</button>`);return true;}
 document.addEventListener('input',e=>{if(e.target.hasAttribute?.('data-delivery-search')){const q=e.target.value.toLocaleLowerCase('nl-NL');for(const node of document.querySelectorAll('[data-delivery-document]')){const d=documents.find(x=>x.id===node.dataset.deliveryDocument);node.hidden=!`${d.label} ${d.name}`.toLocaleLowerCase('nl-NL').includes(q);}return;}if(!e.target.closest?.('#quote-delivery-form'))return;capture();const node=document.querySelector('[data-delivery-mail]');if(node)node.innerHTML=emailHtml(current.draft,current.model);});
 document.addEventListener('change',e=>{if(!e.target.closest?.('#quote-delivery-form'))return;capture();const node=document.querySelector('[data-delivery-mail]');if(node)node.innerHTML=emailHtml(current.draft,current.model);});
 document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-delivery-save-pdf],[data-delivery-link-archive]');
  if(!button||clientMode||!current?.pdf||current.archiveBusy||button.disabled)return;
  button.disabled=true;
  try{await archivePdf(current,{link:button.hasAttribute('data-delivery-link-archive')});}
  finally{button.disabled=false;}
 });
 document.addEventListener('click',e=>{
 const button=e.target.closest?.('[data-quote-pdf-mail],[data-delivery-pdf]');
  if(!button||clientMode)return;
  if(button.dataset.quotePdfMail)return open(button.dataset.quotePdfMail,{pdf:true}).catch(err=>error(err.message));
  return downloadPdf(button);
 });
 document.addEventListener('click',e=>{
  if(!e.target.closest?.('[data-delivery-confirm-sent]'))return;
  try{confirmSent();}catch(err){error(err.message);}
 });
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-delivery-customer],[data-delivery-compose],[data-delivery-save],[data-delivery-response]');if(!b)return;e.preventDefault();try{if(b.hasAttribute('data-delivery-customer'))customer();if(b.hasAttribute('data-delivery-compose'))compose();if(b.hasAttribute('data-delivery-save'))saveDraft();if(b.dataset.deliveryResponse)response(b.dataset.deliveryResponse);}catch(err){error(err.message);}});
 document.addEventListener('submit',e=>{if(!['quote-delivery-form','delivery-response-form'].includes(e.target.id))return;e.preventDefault();try{if(e.target.id==='quote-delivery-form'){if(MailRouting.testRecipient)return startQuoteTest(e.target).catch(reason=>error(reason.message));simulate();}else{const f=new FormData(e.target);respond(e.target.dataset.kind,f.get('name'),f.get('message'),f.get('confirm')==='yes');}}catch(err){error(err.message);}});
 return {open,confirmSent,target,defaults,capture,emailHtml,compose,customer,response,respond,simulate,validateDraft,documents,saveDraft};
})();
