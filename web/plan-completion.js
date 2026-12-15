// Complete one montage activity and prepare a separate customer follow-up.
const PlanCompletion=(()=>{
 const text=value=>String(value??'').trim();
 const email=value=>/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(value);
 const decimal=value=>/^\d+(?:[.,]\d{1,2})?$/.test(value)?Number(value.replace(',','.')):NaN;
 const showHours=value=>String(value??'').replace('.',',');
 const orderNumber=p=>String(p.orderNumber||p.orderId||String(p.order||p.id||'').split(/\s*\/\s*|-/)[0]);
 const dialNumber=value=>value.replace(/^(\+31|0031)[\s.-]*\(0\)/,'$1').replace(/[\s().-]/g,'').replace(/^00/,'+');
 const phone=value=>/^\+?\d{6,15}$/.test(dialNumber(value));
 let busy=false,pendingMail=null,pendingCall=null;

 const {vehicleKeys,vehicleLabels,vehicleValue,vehicleId,vehicleDetails}=MontageVehicle;

 function archivedVehicleLine(lookup){
  if(typeof AccessOrders==='undefined'||(!lookup.ids.length&&!lookup.vehicleId))return null;
  const groups=AccessOrders.groups().filter(group=>String(group.number)===lookup.number&&
   String(group.route).toLowerCase()===lookup.route&&
   (!lookup.customerNumber||!group.customerNumber||Number(group.customerNumber)===lookup.customerNumber));
  const lines=groups.flatMap(group=>group.lines.map(line=>line.order||line))
   .filter(line=>!lookup.vehicleId||!vehicleId(line)||vehicleId(line)===lookup.vehicleId);
  const exact=lines.filter(line=>[line.sourceOrderregelId,line.id].some(id=>lookup.ids.includes(text(id))));
  if(exact.length)return exact.length===1?exact[0]:null;
  if(!lookup.vehicleId)return null;
  const linked=lines.find(line=>vehicleId(line)===lookup.vehicleId&&line.vehicleData);
  if(linked)return linked;
  // Access vehicle IDs identify a vehicle across orders.
  return AccessOrders.groups().filter(group=>!lookup.customerNumber||!group.customerNumber||Number(group.customerNumber)===lookup.customerNumber)
   .flatMap(group=>group.lines.map(line=>line.order||line))
   .find(line=>vehicleId(line)===lookup.vehicleId&&line.vehicleData)||null;
 }
 function vehicleBlock(fields){
  if(!fields)return '';
  return `<section class="plan-completion-vehicle"><h3>Voertuigtypering</h3>
   <p><strong>VoertuigID</strong> ${esc(fields[0]||'—')}</p>
   <div class="plan-completion-vehicle-values">${vehicleKeys.map((key,index)=>`<label><span class="label">${vehicleLabels[index+1]}</span><input class="field" name="vehicle:${key}" maxlength="120" value="${esc(fields[index+1]||'')}"></label>`).join('')}</div>
   <button class="btn small" type="submit" value="vehicle" data-save-action>Voertuiggegevens opslaan</button>
  </section>`;
 }

 function vehicleEdits(values,fields){
  if(!fields||!vehicleKeys.some(key=>values.has('vehicle:'+key)))return null;
  const edits=vehicleKeys.map((key,index)=>text(values.get('vehicle:'+key)??fields[index+1]));
  if(edits.some(value=>value.length>120))throw Error('Voertuigvelden mogen maximaal 120 tekens bevatten.');
  if(edits.every((value,index)=>value===fields[index+1]))return null;
  return {...(fields[0]?{voertuigid:fields[0]}:{}),...Object.fromEntries(vehicleKeys.map((key,index)=>[key,edits[index]]))};
 }

 function putVehicle(data,task,vehicle){
  if(!vehicle)return;
  const line=(data.orders||[]).find(o=>String(o.id)===String(task.sourceLineId||task.order));
  const updatedAt=new Date().toISOString();
  for(const record of [task,line].filter(Boolean)){
   record.vehicleData={...record.vehicleData,...vehicle};
   record.vehicleUpdatedAt=updatedAt;
  }
 }

 function info(task,data=db){
  const number=orderNumber(task);
  const line=(data.orders||[]).find(o=>String(o.id)===String(task.sourceLineId||task.order));
  const header=(data.orderHeaders||[]).find(h=>String(h.orderNumber)===number);
  const source=(data.requests||[]).find(r=>r.id===(line?.sourceRequestId||task.sourceLineId));
  const dossier=(data.dossiers||[]).find(d=>d.id===(header?.sourceDossierId||source?.dossierId));
  const records=[task,line,header,source,dossier].filter(Boolean);
  const field=key=>records.map(r=>text(r[key])).find(Boolean)||'';
  const recipient=[...records.map(r=>text(r.afmeldmail)),...records.map(r=>text(r.contactEmail))].find(email)||'';
  const telephone=[...records.map(r=>text(r.contactPhone)),...records.map(r=>text(r.contactMobile))].find(phone)||'';
  const po=typeof OrderPO==='undefined'?null:OrderPO.state(header||line||task,line?[line]:[],data);
  const vehicleRecords=[line,task,source].filter(Boolean);
  const vehicleLookup={
   number,route:text(line?.route||task.route||'Belettering').toLowerCase(),
   customerNumber:Number(field('customerNumber'))||0,vehicleId:vehicleValue(...vehicleRecords.map(vehicleId)),
   ids:[line?.sourceOrderregelId,line?.id,task.sourceOrderregelId,task.orderregelid,task.sourceLineId,task.order]
    .map(text).filter(id=>/^[1-9]\d*$/.test(id))
  };
  const archived=archivedVehicleLine(vehicleLookup);
  if(archived)vehicleRecords.push(archived);
  if(!line&&!archived&&typeof Planning!=='undefined'){
   const demo=Planning.demoVehicleData(task);
   if(demo)vehicleRecords.push({vehicleData:demo});
  }
  const id=vehicleValue(...vehicleRecords.map(vehicleId));
  if(id){
   for(const record of [...(data.orders||[]),...(data.plan||[])]){
    if(record.vehicleUpdatedAt&&vehicleId(record)===id&&!vehicleRecords.includes(record)){
     const customer=Number(record.customerNumber)||0;
     if(!vehicleLookup.customerNumber||!customer||vehicleLookup.customerNumber===customer)vehicleRecords.push(record);
    }
   }
  }
  return {vehicleRecords,vehicleLookup,vehicle:vehicleDetails(vehicleRecords),orderNumber:number,client:header?.client||line?.client||field('client'),subject:line?.subject||task.subject||task.action||'',
   title:header?.title||header?.generalDescription||line?.orderTitle||line?.generalDescription||dossier?.title||task.orderTitle||task.generalDescription||task.subject||'',
   reference:field('customerReference')||field('po'),contact:field('contactName'),recipient,telephone,
   cc:typeof CustomerRecords==='undefined'?'':CustomerRecords.mailCc(field('customerNumber'),recipient,data),
   deliveryBlocked:po?.missing&&!po.deliveryAllowed};
 }

 function taskById(id){return (db.plan||[]).find(p=>String(p.id)===String(id)&&p.dept==='Montage');}
 function promptOrder(number){
  if(clientMode)return false;
  const header=(db.orderHeaders||[]).find(order=>String(order.orderNumber)===String(number));
  if(!header?.productionDone)return false;
  const task=(db.plan||[]).find(item=>orderNumber(item)===String(number));
  const orderContact=typeof OrderAddresses==='undefined'?{}:OrderAddresses.contact(header);
  const details=info(task||header);
  details.contact=orderContact.name||details.contact;
  details.recipient=details.recipient||orderContact.email||'';
  details.subject='';
  const line=(db.orders||[]).find(item=>String(item.id)===String(task?.sourceLineId||task?.order));
  const landline=orderContact.phone||line?.contactPhone||task?.contactPhone||'';
  const mobile=orderContact.mobile||line?.contactMobile||task?.contactMobile||'';
  const numberHtml=value=>phone(text(value))?`<a href="tel:${esc(dialNumber(text(value)))}">${esc(value)}</a>`:'Onbekend';
  const release=typeof ActionLists==='undefined'?'':ActionLists.releaseButton(number);
  const message=CompletionMail.draft(details,false);
  showModal('Productie afgemeld',`<section class="plan-completion" data-production-followup>
   <p>Hoe wil je de klant informeren?</p>
   <div class="actions">
    <button class="btn" type="button" data-production-call aria-controls="production-call-details" aria-expanded="false">Klant bellen</button>
    <button class="btn primary" type="button" data-production-mail>Afmeldmail sturen</button>
    <button class="btn" type="button" data-action="close">Nu niets doen</button>
    ${release}
   </div>
   <div id="production-call-details" hidden><dl>${callContact(details)}
    <dt>Vast nummer</dt><dd>${numberHtml(landline)}</dd><dt>Mobiel</dt><dd>${numberHtml(mobile)}</dd>
   </dl></div>
   <p role="status" data-production-mail-status hidden></p>
  </section>`,`Order ${esc(number)} · <strong class="op-completion-customer">${esc(details.client)}</strong>`);
  const panel=document.querySelector('[data-production-followup]');
  const call=panel.querySelector('[data-production-call]');
  const contacts=panel.querySelector('#production-call-details');
  call.addEventListener('click',()=>{
   contacts.hidden=!contacts.hidden;
   call.setAttribute('aria-expanded',String(!contacts.hidden));
  });
  const button=panel.querySelector('[data-production-mail]');
  const status=panel.querySelector('[data-production-mail-status]');
  button.addEventListener('click',async ()=>{
   let sent=false;
   button.disabled=true;
   status.hidden=false;
   status.textContent='Verzendmogelijkheid controleren…';
   try{
    const options={credentials:'same-origin',cache:'no-store'};
    const available=await fetch('/api/production-completion-mail',options);
    const capability=await available.json();
    if(!available.ok)throw Error(capability.error||'Verzenden is tijdelijk niet beschikbaar.');
    if(!panel.isConnected)return;
    if(!capability.available){
     status.textContent='Rechtstreeks verzenden is nog niet aangesloten. ';
     const link=document.createElement('a');
     link.href=CompletionMail.outlookUrl(message);
     link.target='_blank';
     link.rel='noopener noreferrer';
     link.textContent='Open het afmeldmailconcept voor '+MailRouting.testRecipient+' in Outlook';
     status.append(link);
     return;
    }
    const response=await fetch('/api/production-completion-mail',{...options,method:'POST',
     headers:{'Content-Type':'application/json'},body:JSON.stringify({number:String(number),body:message.body})});
    const result=await response.json();
    if(!response.ok||!result.accepted)throw Error(result.error||'Verzending niet bevestigd.');
    status.textContent='Afmeldmail aangeboden bij Microsoft 365 voor '+result.recipient+'.';
    sent=true;
   }catch(error){status.textContent=error.message;}
   finally{button.disabled=sent;}
  });
  return true;
 }

 function open(id,previous){
  if(clientMode||busy)return;
  pendingMail=null;
  pendingCall=null;
  const task=taskById(id);
  if(!task)return;
  const details=info(task);
  if(typeof ActionLists!=='undefined')ActionLists.trackPlanning(task);
  const next=taskById(task.planCompletion?.followUpId);
  const vehicle=details.vehicle&&previous?.vehicle?[details.vehicle[0],...vehicleKeys.map(key=>previous.vehicle[key])]:details.vehicle;
  showModal('Montageregel afmelden',`<form id="plan-completion" class="plan-completion" data-id="${esc(id)}" novalidate>
   <dl><dt>Ordernummer</dt><dd>${esc(details.orderNumber||'—')}</dd><dt>Klant</dt><dd>${esc(details.client||'—')}</dd><dt>Regelomschrijving</dt><dd>${esc(details.subject||'—')}</dd></dl>
   <div data-completion-vehicle>${vehicleBlock(vehicle)}</div>
   <label><span class="label">Werkelijk gewerkte uren (totaal)</span><input class="field" name="worked" inputmode="decimal" value="${esc(showHours(previous?.worked??task.worked??0))}"></label>
   <details class="plan-completion-remaining" data-completion-remaining ${next||previous?.remaining?'open':''}>
    <summary>Resturen opnieuw inplannen</summary>
    <div class="form-grid">
     <label><span class="label">Nieuwe werkdag</span><input class="field" name="remainingDate" data-date inputmode="numeric" placeholder="dd-mm-jjjj" value="${esc(DateFields.show(previous?.remaining?.date||next?.date||''))}"></label>
     <label><span class="label">Resturen per monteur</span><input class="field" name="remainingHours" inputmode="decimal" value="${esc(showHours(previous?.remaining?.hours??next?.hours))}"></label>
    </div>
   </details>
   <p class="note" data-completion-status role="status" hidden></p>
   <div class="actions">
    <button class="btn primary" type="submit" value="email">Afmelden en mailen</button>
    <button class="btn" type="submit" value="call">Afmelden en bellen</button>
    <button class="btn" type="submit" value="only">Alleen afmelden</button>
    ${typeof Planning!=='undefined'&&Planning.nextOpenItem(task)?'<button class="btn" type="submit" value="next" data-save-action>Opslaan en volgende</button>':''}
   </div>
  </form>`);
  const lookup=details.vehicleLookup;
  if(typeof AccessOrders==='undefined'||(!lookup.ids.length&&!lookup.vehicleId)||details.vehicle?.every(Boolean))return;
  const container=document.querySelector('#plan-completion [data-completion-vehicle]');
  if(!container)return;
  void AccessOrders.ensure().then(()=>{
   if(!container.isConnected||previous?.vehicle||Array.from(container.querySelectorAll('input')).some(input=>input.value!==input.defaultValue))return;
   const archived=archivedVehicleLine(lookup);
   if(archived)container.innerHTML=vehicleBlock(vehicleDetails([...details.vehicleRecords,archived]));
  });
 }

 function stageCompletion(task,change,method){
  const proposed=structuredClone(db);
  putVehicle(proposed,proposed.plan.find(p=>p.id===task.id),change.vehicle);
  const completed=OrderPlanning.completePlanItem(proposed,task.id,method,change.worked,{remaining:change.remaining});
  return {proposed,completed};
 }

 function isPartial(data,completed,number){
  const openLines=(data.orders||[]).some(line=>orderNumber(line)===number&&!line.productionDone&&!OrderPlanning.invoiced(line)&&!['cancelled','canceled','geannuleerd','vervallen','verloren'].includes(String(line.status||'').toLowerCase()));
  return !!completed.planCompletion.followUpId||openLines||data.plan.some(p=>!p.done&&orderNumber(p)===number&&p.workCode!=='delivery'&&!/aflever|verzend/i.test(p.action||''));
 }

 async function persist(proposed,task){
  const managed=typeof CloudStorage!=='undefined'&&CloudStorage.snapshot().has('plan|'+task.id);
  const persistent=typeof QuickCalculations==='undefined'?proposed:QuickCalculations.persistentSnapshot(proposed);
  localStorage.setItem('dse-prototype-v1',JSON.stringify(persistent));
  if(typeof QuickCalculations!=='undefined')QuickCalculations.retainTransient(proposed,db);
  db=proposed;
  if(managed||task.central){
   try{
    if(typeof CloudStorage==='undefined')throw Error('Centrale opslag is niet aangesloten.');
    await CloudStorage.sync();
    if(!CloudStorage.snapshot().has('plan|'+task.id))throw Error('Deze montageregel staat nog niet in de centrale planning.');
   }catch(error){throw Error('De wijzigingen staan in deze browser. Centraal opslaan is nog niet bevestigd. '+error.message);}
  }
  render();
 }

 function invoiceNotice(task,details,mailLink='',nextId){
  if(typeof ActionLists==='undefined')return false;
  const current=taskById(task.id)||task;
  const {line}=OrderPlanning.planLine?.(db,current)||{};
  const next=nextId?`<button type="button" class="btn" data-completion-next="${esc(nextId)}" data-next-action>Volgende activiteit</button>`:'';
  if(line?.repair&&line.status==='zeroInvoice'){
   showModal('Afmelding opgeslagen',`<p>De herstelregel is afgerond als 0-factuur.</p><div class="actions">${next}<button type="button" class="btn" data-action="close">Sluiten</button></div>`);
   return true;
  }
  const issue=ActionLists.invoicePreparationIssue(db,current);
  const release=ActionLists.releaseButton(details.orderNumber);
  if(!issue&&!release)return false;
  const action=issue?.action==='po'
   ?`<button type="button" class="btn primary" data-completion-invoice="po" data-completion-order="${esc(details.orderNumber)}">PO-nummer aanvullen</button>`
   :issue?.action==='details'&&typeof OrderOverview!=='undefined'
    ?`<button type="button" class="btn primary" data-completion-invoice="details" data-completion-task="${esc(current.id)}">Orderdetails aanvullen</button>`:'';
  showModal(issue?(issue.inQueue?'Facturatiegegevens ontbreken':'Nog niet te factureren'):'Afmelding opgeslagen',`<section class="plan-completion">
   <dl>
    <dt>Klant</dt><dd>${esc(details.client||'—')}</dd>
    <dt>Ordernummer</dt><dd>${esc(details.orderNumber||'—')}</dd>
    <dt>Algemene omschrijving</dt><dd>${esc(details.title||'—')}</dd>
    <dt>Regelomschrijving</dt><dd>${esc(details.subject||'—')}</dd>
    ${issue?`<dt>Reden</dt><dd>${esc(issue.reason)}</dd>`:''}
   </dl>
   <div class="actions">${action}${release}${next}<button type="button" class="btn ${action||release?'':'primary'}" data-action="close">Sluiten</button>${mailLink?`<a class="btn" href="${esc(mailLink)}" target="_blank" rel="noopener noreferrer">Openen in Outlook op het web</a>`:''}</div>
  </section>`,(!issue||issue.inQueue)?'De orderregel staat in Gereedgemeld / te factureren.':'');
  return true;
 }

 function showMail(details,message){
  showModal('Gereedmail controleren',`<form id="plan-completion-mail" class="plan-completion" novalidate>
   <dl><dt>Bedrijf</dt><dd>${esc(details.client||'—')}</dd><dt>Contact</dt><dd>${esc(details.contact||'—')}</dd></dl>
   ${MailRouting.notice?`<p class="note">${MailRouting.notice}</p>`:''}
   <label><span class="label">Mailadres</span><input class="field" name="to" type="email" value="${esc(message.to)}"></label>
   <label><span class="label">CC (optioneel)</span><input class="field" name="cc" type="email" maxlength="254" value="${esc(message.cc)}"></label>
   <label><span class="label">Onderwerp</span><input class="field" name="subject" maxlength="180" value="${esc(message.subject)}"></label>
   <label><span class="label">Voorstel berichttekst</span><textarea class="field" name="body" rows="8" maxlength="10000">${esc(message.body)}</textarea></label>
   <div class="plan-completion-mail-signature">${CompletionMail.signatureHtml()}</div>
   <p class="note" data-completion-status role="status" hidden></p>
   <div class="actions">
    <button class="btn primary" type="submit" value="file">Outlook-concept met logo</button>
    <button class="btn" type="submit" value="web">Openen in Outlook op het web</button>
    <button class="btn" type="button" data-completion-back>Terug naar afmelding</button>
   </div>
   <p class="subtext">Open het gedownloade .eml-bestand in Outlook voor het concept met logo. Outlook op het web krijgt de tekst en adresgegevens mee.</p>
  </form>`);
 }

 function callContact(details){
  return `<dt>Bedrijf</dt><dd><strong class="op-completion-customer">${esc(details.client||'—')}</strong></dd><dt>Contactpersoon</dt><dd>${esc(details.contact||'—')}</dd>`;
 }

 function showCall(details){
  const telephone=details.telephone;
  showModal('Klant bellen',`<form id="plan-completion-call" class="plan-completion" novalidate>
   <dl>${callContact(details)}${telephone?`<dt>Telefoonnummer</dt><dd><a class="textlink" href="tel:${esc(dialNumber(telephone))}">${esc(telephone)}</a></dd>`:''}</dl>
   ${telephone?`<input type="hidden" name="phone" value="${esc(telephone)}">`:`<label><span class="label">Telefoonnummer</span><input class="field" name="phone" type="tel" autocomplete="tel" required></label>
    <p><a class="textlink" data-completion-dial hidden>Bellen</a></p>`}
   <p class="note" data-completion-status role="status" hidden></p>
   <div class="actions">
    <button class="btn primary" type="submit">Klaar en sluiten</button>
    <button class="btn" type="button" data-completion-back>Terug naar afmelding</button>
   </div>
  </form>`);
 }

 function downloadMail(content,number){
  const url=URL.createObjectURL(new Blob([content],{type:'message/rfc822'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='Gereedmelding-'+number.replace(/[^\w-]/g,'')+'.eml';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
 }

 async function withStatus(form,message,action){
  const status=form.querySelector('[data-completion-status]');
  const say=value=>{status.textContent=value;status.hidden=false;};
  const buttons=[...form.querySelectorAll('button')];
  busy=true;
  for(const button of buttons)button.disabled=true;
  if(message)say(message);
  try{await action(say);}
  catch(error){say(error.message);}
  finally{
   busy=false;
   for(const button of buttons)button.disabled=false;
  }
 }

 async function submit(form,method){
  if(clientMode||busy||!['vehicle','email','call','only','next'].includes(method))return;
  let nextId;
  await withStatus(form,'',async say=>{
   const task=taskById(form.dataset.id);
   if(!task)throw Error('Deze montageregel bestaat niet meer.');
   const values=new FormData(form),details=info(task);
   const vehicle=vehicleEdits(values,details.vehicle);
   if(method==='vehicle'){
    if(vehicle){
     const proposed=structuredClone(db);
     putVehicle(proposed,proposed.plan.find(p=>p.id===task.id),vehicle);
     say('Voertuiggegevens opslaan…');
     await persist(proposed,task);
    }
    say('Voertuiggegevens opgeslagen.');
    return;
   }
   const worked=decimal(text(values.get('worked')));
   if(!Number.isFinite(worked)||worked>10000)throw Error('Vul de werkelijk gewerkte uren in, bijvoorbeeld 2,5.');
   const remainingDate=text(values.get('remainingDate')),remainingHours=text(values.get('remainingHours'));
   const remaining=form.querySelector('[data-completion-remaining]')?.open||remainingDate||remainingHours?{date:DateFields.iso(remainingDate),hours:decimal(remainingHours)}:null;
   const change={worked,remaining,vehicle};
   const {proposed,completed}=stageCompletion(task,change,method==='next'?'only':method);
   if(method==='email'){
    pendingMail={id:task.id,change};
    showMail(details,CompletionMail.draft(details,isPartial(proposed,completed,details.orderNumber)));
    return;
   }
   if(method==='call'){
    pendingCall={id:task.id,change};
    showCall(details);
    return;
   }
   say('Montageregel afmelden…');
   await persist(proposed,task);
   const next=method==='next'&&typeof Planning!=='undefined'?Planning.nextOpenItem(task):null;
   if(invoiceNotice(task,details,'',next?.id))return;
   if(next)nextId=next.id;
   else closeModal();
   toast(remaining?'Uitgevoerd deel afgemeld en resturen ingepland.':'Montageregel afgemeld.');
  });
  if(nextId!==undefined)open(nextId);
 }

 async function submitCall(form){
  if(clientMode||busy||!pendingCall)return;
  const {id,change}=pendingCall;
  return withStatus(form,'',async say=>{
   const telephone=text(new FormData(form).get('phone'));
   if(!phone(telephone))throw Error('Vul een geldig telefoonnummer in.');
   const task=taskById(id);
   if(!task)throw Error('Deze montageregel bestaat niet meer.');
   const details=info(task),{proposed}=stageCompletion(task,change,'call');
   say('Montageregel afmelden…');
   await persist(proposed,task);
   pendingCall=null;
   if(invoiceNotice(task,details))return;
   closeModal();
   toast(change.remaining?'Uitgevoerd deel afgemeld en resturen ingepland.':'Montageregel afgemeld.');
  });
 }

 async function submitMail(form,format){
  if(clientMode||busy||!pendingMail||!['file','web'].includes(format))return;
  const {id,change}=pendingMail;
  return withStatus(form,'Gereedmelding opslaan…',async()=>{
   const values=new FormData(form);
   const message={to:text(values.get('to')),cc:text(values.get('cc')),subject:text(values.get('subject')).replace(/\s+/g,' '),body:text(values.get('body'))};
   if(!email(MailRouting.testRecipient||message.to)||!message.subject||message.subject.length>180||!message.body||message.body.length>10000)throw Error('Controleer het mailadres, onderwerp en bericht.');
   if(!MailRouting.testRecipient&&message.cc&&(!email(message.cc)||message.cc.length>254))throw Error('Vul één geldig CC-mailadres in.');
   if(message.cc.toLowerCase()===message.to.toLowerCase())message.cc='';
   const task=taskById(id);
   if(!task)throw Error('Deze montageregel bestaat niet meer.');
   const details=info(task);
   const {proposed}=stageCompletion(task,change,MailRouting.testRecipient?'only':'email');
   let content='',draftWindow=null;
   try{
    if(format==='file'){
     const response=await fetch(CompletionMail.logo);
     if(!response.ok)throw Error('Het logo kon niet worden opgehaald. Probeer opnieuw of open het bericht in Outlook op het web.');
     content=CompletionMail.eml(message,new Uint8Array(await response.arrayBuffer()));
    }else{
     draftWindow=window.open('','_blank');
     if(draftWindow)draftWindow.opener=null;
    }
    await persist(proposed,task);
   }catch(error){
    draftWindow?.close();
    throw error;
   }
   pendingMail=null;
   const url=CompletionMail.outlookUrl(message);
   if(content)downloadMail(content,details.orderNumber);
   if(draftWindow&&!draftWindow.closed)draftWindow.location.replace(url);
   if(invoiceNotice(task,details,url))return;
   showModal(change.remaining?'Afmelding en resturen opgeslagen':'Montageregel afgemeld',`<section class="plan-completion">
    <p>${esc(details.orderNumber)} · ${esc(details.client)} · ${esc(details.subject)}</p>
    ${content?'<p>Open het gedownloade Outlook-concept met logo om het bericht te verzenden.</p>':''}
    <div class="actions"><a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Openen in Outlook op het web</a>
    <button type="button" class="btn" data-action="close">Sluiten</button></div>
   </section>`);
  });
 }

 document.addEventListener('click',event=>{
  if(clientMode||busy)return;
  const next=event.target.closest?.('[data-completion-next]');
  if(next?.dataset.completionNext){
   const task=taskById(next.dataset.completionNext);
   if(task&&!task.done&&!task.parked)open(task.id);
   else{closeModal();toast('Deze activiteit staat niet meer open.');}
   return;
  }
  const invoiceAction=event.target.closest?.('[data-completion-invoice]');
  if(invoiceAction?.hasAttribute?.('data-completion-invoice')){
   if(invoiceAction.dataset.completionInvoice==='po')ActionLists.openPO(invoiceAction.dataset.completionOrder);
   if(invoiceAction.dataset.completionInvoice==='release')ActionLists.openRelease(invoiceAction.dataset.completionOrder);
   if(invoiceAction.dataset.completionInvoice==='details')OrderOverview.open(invoiceAction.dataset.completionTask);
   return;
  }
  const followUp=pendingMail||pendingCall;
  if(!event.target.closest?.('[data-completion-back]')||!followUp)return;
  open(followUp.id,followUp.change);
 });
 document.addEventListener('input',event=>{
  const {target}=event;
  if(target.name!=='phone'||target.form?.id!=='plan-completion-call')return;
  const link=target.form.querySelector('[data-completion-dial]');
  if(!link)return;
  const telephone=text(target.value);
  link.hidden=!phone(telephone);
  if(link.hidden)link.removeAttribute('href');
  else link.href='tel:'+dialNumber(telephone);
 });
 document.addEventListener('submit',event=>{
  if(event.target.id==='plan-completion'){
   event.preventDefault();
   return submit(event.target,event.submitter?.value);
  }
  if(event.target.id==='plan-completion-call'){
   event.preventDefault();
   return submitCall(event.target);
  }
  if(event.target.id==='plan-completion-mail'){
   event.preventDefault();
   return submitMail(event.target,event.submitter?.value);
  }
 });
 return {open,promptOrder,openInvoiceNotice(id){
  const task=taskById(id);
  if(!clientMode&&task)invoiceNotice(task,info(task));
 }};
})();
