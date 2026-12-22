const BillingSetup=(()=>{
 const escText=value=>esc(value??'');
 const text=value=>String(value??'').trim();
 const sessions=new WeakMap();
 const latest=header=>(header?.workflowHistory||[]).findLast(event=>event.action==='orderBillingSetupChanged')?.setup||header?.billingSetup||{};
 function payer(header,line){
  const setup=latest(header),override=setup.payers?.[line?.id]||setup.payers?.[line?.sourceRequestId];
  const saved=override?.useDefault?setup.payer:override||setup.payer;
  return saved||customerPayer(header,line);
 }
 function customerPayer(header,line){
  return {customerNumber:Number(header?.customerNumber||line?.customerNumber)||0,name:header?.client||line?.client||'',default:true,
   invoiceId:text((typeof OrderAddresses!=='undefined'?OrderAddresses.invoice(header)?.id:'')||header?.invoiceId||header?.invoiceAddress?.id)};
 }
 const endCustomer=(header,line)=>latest(header).endCustomers?.[line?.id]||
  latest(header).endCustomers?.[line?.sourceRequestId]||latest(header).endCustomer;
 const vehicle= line=>typeof MontageVehicle!=='undefined'&&MontageVehicle.vehicleWork(line)||
  ['voertuig','vehicle','voertuigbelettering','wrap'].includes(text(line?.type).toLowerCase())||!!line?.vehicleFolderPath;
 const leaseName=line=>text(line?.vehicleData?.leasemaatschappij??line?.leasemaatschappij??line?.leaseCompany??line?.vehicleSpecs?.leasemaatschappij);
 const partner=name=>/^(easy2lease|vanleermobility|carlectra)(?:bv|nv)?$/.test(text(name).toLowerCase().replace(/[^a-z0-9]/g,''));
 const payerNeedsReview=(header,line)=>{
  const setup=latest(header),override=setup.payers?.[line?.id]||setup.payers?.[line?.sourceRequestId];
  return !!line?.repair?.billable&&!Object.hasOwn(setup.payers||{},line.id)||
   !!leaseName(line)&&!override&&!setup.payer;
 };
 function payerName(p){return [p?.name||'Onbekend',p?.addressLabel].filter(Boolean).join(' · ');}
 function invoiceRecipient(header,line){
  return (header.billingWorkflow?.registeredInvoices||[]).find(invoice=>invoice.kind==='main'&&invoice.ids?.includes(line.id))?.recipient||line.invoiceRecipient;
 }
 function commissionHistory(header){
  return (header.billingWorkflow?.commissions||[]).map(entry=>
   `<li>${escText(entry.payer?.name)} · ${escText(entry.rate)}% · ${money(Number(entry.amountCents)/100)} · hoofdfactuur ${escText(entry.baseNumber)} ·
    ${entry.invoiceNumber?'Geregistreerd · '+escText(entry.invoiceNumber):'Te crediteren'}</li>`).join('');
 }
 function summary(header,lines,{conversion=false}={}){
  const setup=latest(header),contact=confirmation(header),defaultPayer=payer(header);
  const history=commissionHistory(header);
  const overrides=conversion?lines.filter(line=>payerKey(payer(header,line))!==payerKey(defaultPayer)):[];
  return `<section class="box" aria-label="${conversion?'Controle factuur en bevestiging':'Factuurontvangers en provisie'}">
   <dl>${lines.some(vehicle)?`<dt>Opdrachtgever</dt><dd>${escText(header.client)}</dd>
    <dt>Eindklant</dt><dd>${escText(endCustomer(header)?.name||[...new Set(lines.map(line=>endCustomer(header,line)?.name).filter(Boolean))].join(' · ')||'Nog kiezen')}</dd>`:''}<dt>Standaard factuurontvanger</dt><dd>${escText(payerName(defaultPayer))}</dd>
    <dt>Orderbevestiging aan</dt><dd>${escText([contact.name,contact.email].filter(Boolean).join(' · ')||'Niet ingesteld')}</dd>
    <dt>Provisie</dt><dd>${setup.commission?'Ingesteld · '+escText(setup.commission.name)+' · '+escText(setup.commission.rate)+'%':'Niet ingesteld'}</dd></dl>
   ${overrides.length?`<ul>${overrides.map(line=>`<li>${escText(line.subject)} · factuur aan ${escText(payerName(payer(header,line)))}</li>`).join('')}</ul>`:''}
   ${history?`<ul aria-label="Provisie per hoofdfactuur">${history}</ul>`:''}</section>`;
 }
 function lineSummary(header,line){
  const registered=invoiceRecipient(header,line),target=registered||payer(header,line);
  if(!registered&&payerNeedsReview(header,line))return '<small class="subtext">Factuurontvanger nog bevestigen</small>';
  if(registered||vehicle(line)||payerKey(target)!==payerKey(payer(header))||line.repair?.billable)
   return `<small class="subtext">Factuur aan ${escText(payerName(target))}</small>`;
  return '';
 }
 const payerKey=target=>Number(target.customerNumber||0)+'|'+text(target.invoiceId);
 function confirmation(header){
  return latest(header).confirmation||(typeof OrderAddresses!=='undefined'?OrderAddresses.contact(header):{name:header.contactName,email:header.contactEmail});
 }
 function endCustomerSummary(header,line){
  const name=endCustomer(header,line)?.name;
  return name?`<small class="subtext">Eindklant ${escText(name)}</small>`:'';
 }
 function named(value,fallback){return value?.name||fallback;}
 function button(kind,id){
  if(clientMode)return '';
  return `<button type="button" class="btn small" data-billing-setup="${escText(kind)}" data-billing-id="${escText(id)}">Factuur- en bevestigingsgegevens</button>`;
 }
 function target(kind,id){
  const record=kind==='order'?(db.orderHeaders||[]).find(h=>h.id===id):kind==='dossier'?Dossiers.get(id):(db.requests||[]).find(r=>r.id===id);
  if(!record||Dossiers.inactive(record)||kind!=='order'&&(record.orderNumber||record.standalonePurpose))return null;
  const lines=kind==='order'?(db.orders||[]).filter(line=>String(line.orderNumber)===String(record.orderNumber)):kind==='dossier'?Dossiers.activeLines(id):[record];
  return {kind,id,record,lines};
 }
 function closeTo(state){
  if(state.kind==='order')return OrderConversion.show(state.record.orderNumber,{editable:true});
  if(state.kind==='dossier')return Dossiers.open(state.id);
  return openDetail(state.id,'offerte',true);
 }
 function home(kind,id){
  const state=target(kind,id);
  if(!state)return toast('Open eerst een actieve order of offerte.');
  const {record,lines}=state,setup=latest(record);
  const edit=(role,label,line='')=>`<button type="button" class="btn small" data-billing-edit="${role}" data-billing-kind="${kind}" data-billing-id="${escText(id)}" data-billing-line="${escText(line)}">${label}</button>`;
  showModal('Factuur- en bevestigingsgegevens',`
   <div class="billing-setup-cards">
    ${lines.some(vehicle)?`<section class="box"><h3>Opdrachtgever</h3><p>${escText(record.client)}</p>
     <h3>Standaard eindklant</h3><p>${escText(named(setup.endCustomer,'Nog kiezen'))}</p>${edit('endCustomer','Eindklant kiezen')}</section>`:''}
    <section class="box"><h3>Standaard factuurontvanger</h3><p>${escText(named(setup.payer,record.client))}</p>${edit('payer','Ontvanger kiezen')}</section>
    <section class="box"><h3>Orderbevestiging</h3><p>${escText(named(setup.confirmation,record.contactName||record.client))}</p>${edit('confirmation','Ontvanger kiezen')}</section>
    <section class="box"><h3>Provisie</h3><p>${escText(setup.commission?setup.commission.name+' · '+setup.commission.rate+'%':'Geen tussenpersoon gekozen')}</p>${edit('commission','Provisie instellen')}</section>
   </div>
   ${partner(record.client)&&lines.some(vehicle)?`<section class="box"><p>Gebruik de standaard eindklant voor de hoofdfactuur en stel 10% provisie in voor ${escText(record.client)}. Bestaande ontvangers per regel blijven gelden.</p>
    <button type="button" class="btn small" data-billing-partner="${escText(kind)}" data-billing-id="${escText(id)}">Eindklant en 10% provisie instellen</button></section>`:''}
   <section class="box"><h3>Factuurontvanger per regel</h3><div class="table-scroll"><table>
    <thead><tr><th>Regel</th>${lines.some(vehicle)?'<th>Eindklant</th>':''}<th>Factuurontvanger</th><th>Actie</th></tr></thead><tbody>
    ${lines.map(line=>`<tr><td>${escText(line.subject)}</td>${lines.some(vehicle)?`<td>${vehicle(line)?escText(endCustomer(record,line)?.name||'Nog kiezen')+' '+edit('lineEndCustomer','Eindklant kiezen',line.id):'—'}</td>`:''}<td>${invoiceRecipient(record,line)?escText(payerName(invoiceRecipient(record,line))):payerNeedsReview(record,line)?'Nog bevestigen':escText(payerName(payer(record,line)))}</td><td>${edit('line','Factuurontvanger kiezen',line.id)} ${leaseName(line)?edit('lease','Leasemaatschappij gebruiken',line.id):''} ${vehicle(line)&&endCustomer(record,line)?edit('billEndCustomer','Eindklant gebruiken',line.id):''}</td></tr>`).join('')}
    </tbody></table></div></section>
   <div class="actions">${kind==='order'?`<button type="button" class="btn" data-billing-back-order="${escText(record.orderNumber)}">Terug naar order</button>`:'<button type="button" class="btn" data-action="previous-drawer">Terug naar offerte</button>'}</div>`,
   escText(record.title||record.subject));
  drawerBack=()=>closeTo(state);
 }
 const roles={billEndCustomer:'Eindklant als factuurontvanger',endCustomer:'Standaard eindklant',lineEndCustomer:'Eindklant voor deze regel',lease:'Leasemaatschappij als factuurontvanger',payer:'Standaard factuurontvanger',line:'Factuurontvanger voor deze regel',confirmation:'Ontvanger van de orderbevestiging',commission:'Tussenpersoon voor provisie'};
 const endCustomerRole=role=>role==='endCustomer'||role==='lineEndCustomer';
 function directoryChoices(data,confirmation){
  if(confirmation)return (data.contacts||[]).filter(row=>!row.blocked&&text(row.email)).map(row=>({id:text(row.id),title:row.name+' · '+row.email}));
  const options=(data.billing||[]).filter(row=>!row.blocked);
  return options.map(row=>({id:text(row.id),title:Directory.addressText(row),default:row.default}));
 }
 async function choose(form,number,saved={}){
  const state=sessions.get(form),token=++state.token;
  state.relationship=null;
  const box=form.querySelector('[data-billing-choice]');
  box.textContent='Gegevens ophalen…';
  try{
   const data=await Directory.customer(number,{invoice:state.role!=='confirmation'&&!endCustomerRole(state.role)});
   if(!form.isConnected||state.token!==token)return;
   if(data.customer.blocked)throw Error('Deze relatie is geblokkeerd.');
   state.relationship=data;
   if(endCustomerRole(state.role)){box.innerHTML=`<p><strong>${escText(data.customer.name)}</strong></p>`;return;}
   const isConfirmation=state.role==='confirmation',options=directoryChoices(data,isConfirmation);
   const selected=text(isConfirmation?saved.contactId:saved.invoiceId)||options.find(row=>row.default)?.id||(options.length===1?options[0].id:'');
   box.innerHTML=`<p><strong>${escText(data.customer.name)}</strong></p><label><span class="label">${isConfirmation?'Contactpersoon':'Factuuradres'}</span>
    <select class="field" name="addressId"><option value="">${isConfirmation?'Algemeen e-mailadres':'Standaard factuuradres'}</option>
    ${options.map(option=>`<option value="${escText(option.id)}" ${option.id===selected?'selected':''}>${escText(option.title)}</option>`).join('')}
    </select></label>`;
  }catch(error){if(form.isConnected&&state.token===token)box.textContent=error.message;}
 }
 function edit(kind,id,role,line){
  const current=target(kind,id);
  const item=current?.lines.find(item=>item.id===line);
  if(!current||!Object.hasOwn(roles,role)||['line','lease','lineEndCustomer','billEndCustomer'].includes(role)&&!item)return;
  const setup=structuredClone(latest(current.record));
  const saved=(role==='line'?payer(current.record,item):role==='lineEndCustomer'?endCustomer(current.record,item):setup[role])||{};
  const lease=role==='lease'?leaseName(item):'';
  showModal(roles[role],`<form id="billing-relationship-form" class="box">
   <label><span class="label">Relatie zoeken</span><input class="field" data-billing-search autocomplete="off" placeholder="Naam of klantnummer" value="${escText(lease)}"></label>
   <div class="directory-results" data-billing-results aria-live="polite"></div>
   <div data-billing-choice></div>
   ${role==='confirmation'||endCustomerRole(role)?'':`<label><span class="label">PO-nummer van deze ontvanger (indien bekend)</span><input name="po" class="field" maxlength="200" value="${escText(saved.po)}"></label>`}
   ${role==='commission'?`<label><span class="label">Provisiepercentage</span><input class="field" name="rate" type="number" min="0.01" max="100" step="0.01" value="${escText(saved.rate)}" required></label>`:''}
   <p class="note" role="alert" data-billing-error hidden></p>
   <div class="actions"><button class="btn primary" type="submit" data-save-action>Opslaan</button>
    <button class="btn" type="button" data-billing-clear>${role==='commission'?'Provisie verwijderen':'Standaard gebruiken'}</button>
    <button class="btn" type="button" data-action="previous-drawer">Terug</button></div>
  </form>`);
  const form=document.querySelector('#billing-relationship-form');
  sessions.set(form,{...current,role,line,setup,history:structuredClone(current.record.workflowHistory),token:0});
  drawerBack=()=>home(kind,id);
  const number=Number(role==='billEndCustomer'?endCustomer(current.record,item)?.customerNumber:saved.customerNumber||(endCustomerRole(role)?0:current.record.customerNumber));
  if(lease&&Number(item.vehicleData?.leaseCompanyNumber)>0)void choose(form,Number(item.vehicleData.leaseCompanyNumber));
  else if(lease)void searchRelations(form,lease,{suggest:true});
  else if(number)void choose(form,number,saved);
 }
 async function store(form,clear=false){
  const state=sessions.get(form);
  if(clientMode||!state||state.busy)return;
  state.busy=true;
  const error=form.querySelector('[data-billing-error]');error.hidden=true;
  try{
   const {kind,id,role,line,setup,record,relationship,history}=state;
   let value;
   if(!clear){
    if(!relationship)throw Error('Selecteer eerst een relatie.');
    const fields=new FormData(form),choice=text(fields.get('addressId')),customer=relationship.customer;
    value={customerNumber:Number(customer.number),name:customer.name};
    if(role==='confirmation'){
     const person=(relationship.contacts||[]).find(row=>text(row.id)===choice&&!row.blocked);
     const address=text(person?.email||(!choice?customer.email:''));
     if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))throw Error('Kies een contactpersoon met een geldig e-mailadres.');
     value={...value,name:person?.name||customer.name,contactId:choice,email:address,company:customer.name};
    }else if(!endCustomerRole(role)){
     const options=(relationship.billing||[]).filter(row=>!row.blocked);
     if(choice&&!options.some(row=>text(row.id)===choice))throw Error('Kies een factuuradres van deze relatie.');
     const defaults=options.filter(row=>row.default);
     const address=choice?options.find(row=>text(row.id)===choice):defaults.length===1?defaults[0]:options.length===1?options[0]:null;
     if(!address&&options.length>1)throw Error('Kies het factuuradres.');
     value={...value,invoiceId:text(address?.id),addressLabel:address?Directory.addressText(address):'',po:text(fields.get('po'))};
     if(role==='commission'){
      const rate=Number(fields.get('rate'));
      if(!Number.isFinite(rate)||rate<=0||rate>100||Math.abs(rate*100-Math.round(rate*100))>0.000001)throw Error('Vul een geldig provisiepercentage in.');
      value.rate=rate;
     }
    }
   }
   if(role==='lineEndCustomer'){
    setup.endCustomers??={};
    if(clear)delete setup.endCustomers[line];else setup.endCustomers[line]=value;
   }else if(['line','lease','billEndCustomer'].includes(role)){
    setup.payers??={};
    if(clear){const source=state.lines.find(item=>item.id===line)?.sourceRequestId;if(state.lines.find(item=>item.id===line)?.repair?.billable||leaseName(state.lines.find(item=>item.id===line))||source&&setup.payers[source])setup.payers[line]={useDefault:true};else delete setup.payers[line];}else setup.payers[line]=value;
   }else if(clear)delete setup[role];else setup[role]=value;
   if(kind==='order')await OrderAddresses.recordChange(record,{action:'orderBillingSetupChanged',setup},history);
   else{
    if(target(kind,id)?.record!==record)throw Error('De offerte is gewijzigd. Open deze opnieuw.');
    const before=record.billingSetup;
    record.billingSetup=setup;
    if(save()===false){if(before===undefined)delete record.billingSetup;else record.billingSetup=before;throw Error('Opslaan is niet gelukt.');}
    if(typeof CloudStorage!=='undefined')await CloudStorage.sync();
   }
   if(form.isConnected)home(kind,id);
   toast('Factuur- en bevestigingsgegevens opgeslagen.');
  }catch(reason){error.hidden=false;error.textContent=reason.message;}
  finally{state.busy=false;}
 }
 const nameKey=value=>text(value).toLowerCase().replace(/[^a-z0-9]/g,'').replace(/(?:bv|nv)$/,'');
 async function searchRelations(form,query,{suggest=false}={}){
  const state=sessions.get(form),results=form.querySelector('[data-billing-results]'),token=++state.token;
  state.relationship=null;
  form.querySelector('[data-billing-choice]').textContent='';
  if(query.length<2){results.textContent='';return;}
  try{
   const exact=hits=>hits.filter(row=>String(row.number)===query||nameKey(row.name)===nameKey(query));
   let hits=await Directory.lookup(query).catch(error=>{
    if(!suggest||nameKey(query)===query.toLowerCase())throw error;
    return [];
   });
   if(!form.isConnected||state.token!==token)return;
   if(suggest&&!exact(hits).length&&nameKey(query)!==query.toLowerCase()){
    const normalized=await Directory.lookup(nameKey(query)).catch(()=>[]);
    if(!form.isConnected||state.token!==token)return;
    const matches=exact(normalized);
    if(matches.length)hits=matches;
   }
   const matches=exact(hits);
   if(suggest&&matches.length===1)return choose(form,Number(matches[0].number));
   results.innerHTML=hits.map(row=>`<button type="button" class="btn small" data-billing-pick="${escText(row.number)}">${escText(row.name)} · ${escText(row.number)}</button>`).join('')||'Geen relatie gevonden.';
  }catch(error){if(form.isConnected&&state.token===token)results.textContent=error.message;}
 }
 async function applyPartner(button){
  const state=target(button.dataset.billingPartner,button.dataset.billingId);
  if(!state||!partner(state.record.client))return;
  const {record,kind,id}=state,history=structuredClone(record.workflowHistory),previous=record.billingSetup;
  const setup=structuredClone(latest(record)),end=setup.endCustomer;
  if(!end)return toast('Kies eerst de standaard eindklant.');
  button.disabled=true;
  try{
   const billing=async number=>{
    const data=await Directory.customer(Number(number),{invoice:true});
    const options=(data.billing||[]).filter(row=>!row.blocked);
    const defaults=options.filter(row=>row.default);
    const address=defaults.length===1?defaults[0]:options.length===1?options[0]:null;
    if(data.customer.blocked||!address)throw Error('Kies handmatig een geldig factuuradres voor '+data.customer.name+'.');
    return {customerNumber:Number(data.customer.number),name:data.customer.name,invoiceId:text(address.id),addressLabel:Directory.addressText(address)};
   };
   const [recipient,broker]=await Promise.all([billing(end.customerNumber),billing(record.customerNumber)]);
   setup.payer={...recipient,po:Number(setup.payer?.customerNumber)===recipient.customerNumber?text(setup.payer.po):''};
   setup.commission={...broker,rate:10,endCustomerNumber:recipient.customerNumber};
   if(kind==='order')await OrderAddresses.recordChange(record,{action:'orderBillingSetupChanged',setup},history);
   else{
    if(target(kind,id)?.record!==record||record.billingSetup!==previous)throw Error('De offerte is gewijzigd. Open deze opnieuw.');
    record.billingSetup=setup;
    if(save()===false){record.billingSetup=previous;throw Error('Opslaan is niet gelukt.');}
    if(typeof CloudStorage!=='undefined')await CloudStorage.sync();
   }
   if(button.isConnected)home(kind,id);
   toast('Factuurontvanger en 10% provisie opgeslagen.');
  }catch(error){toast(error.message);}
  finally{button.disabled=false;}
 }
 document.addEventListener('input',event=>{
  if(clientMode||!event.target.matches?.('[data-billing-search]'))return;
  void searchRelations(event.target.closest('form'),event.target.value.trim());
 });
 document.addEventListener('click',event=>{
  const b=event.target.closest?.('[data-billing-partner],[data-billing-setup],[data-billing-edit],[data-billing-pick],[data-billing-clear],[data-billing-back-order]');
  if(clientMode||!b)return;
  if(b.dataset.billingPartner)return applyPartner(b);
  if(b.dataset.billingSetup)return home(b.dataset.billingSetup,b.dataset.billingId);
  if(b.dataset.billingEdit)return edit(b.dataset.billingKind,b.dataset.billingId,b.dataset.billingEdit,b.dataset.billingLine);
  if(b.dataset.billingBackOrder)return OrderConversion.show(b.dataset.billingBackOrder,{editable:true});
  if(b.dataset.billingPick){const form=b.closest('form');form.querySelector('[data-billing-results]').textContent='';return choose(form,Number(b.dataset.billingPick));}
  if(b.hasAttribute('data-billing-clear'))return store(b.closest('form'),true);
 });
 document.addEventListener('submit',event=>{
  if(event.target.id!=='billing-relationship-form')return;
  event.preventDefault();store(event.target);
 });
 return {button,latest,endCustomer,endCustomerSummary,vehicle,leaseName,payer,payerKey,payerName,customerPayer,payerNeedsReview,confirmation,home,summary,lineSummary,commissionHistory};
})();
