const OrderAddresses=(()=>{
 const sources={workshop:'Stunnenberg · werkplaats',customer:'Bij klant',manual:'Eenmalig handmatig',relation:'Bij andere relatie / klant'};
 const shippingMethods={email:'Mailen',pickup:'Ophalen'};
 const workshop={name:'Stunnenberg',street:'Einsteinweg 8',postalCode:'6662 PW',city:'Elst',country:'Nederland'};
 const workshopLabel='Stunnenberg · Einsteinweg 8, 6662 PW Elst';
 const fields={name:'Naam op adres',contact:'Ter attentie van',street:'Straat en huisnummer',postalCode:'Postcode',city:'Plaats',country:'Land'};
 const text=value=>String(value??'').trim();
 const snapshot=a=>Object.fromEntries(Object.keys(fields).map(key=>[key,text(a?.[key])]));
 const complete=a=>!!(text(a?.street)&&text(a?.postalCode)&&text(a?.city));
 const eventValue=(header,action,field)=>(header?.workflowHistory||[]).findLast(event=>event.action===action)?.[field];
 const saved=header=>eventValue(header,'orderDestinationChanged','destination')||header.calculationDestination;
 const contact=header=>eventValue(header,'orderContactChanged','contact')||{id:header.contactId,name:header.contactName,phone:header.contactPhone,mobile:header.contactMobile,email:header.contactEmail};
 const invoice=header=>eventValue(header,'orderInvoiceAddressChanged','address')||header?.invoiceAddress;
 const addressOption=(a,selected)=>`<option value="${esc(a.id)}" ${selected?'selected':''}>${esc(addressText(a))}</option>`;
 const invoiceEmail=address=>text(address?.invoiceEmail)||text(address?.mailAddress);
 const billingKey=address=>text(address.id)||'customer-address';
 function invoiceChoices(data){
  const number=Number(data.customer?.number),addresses=data.billing||[];
  const usable=address=>address&&!address.blocked&&(!address.customerNumber||Number(address.customerNumber)===number);
  const records=addresses.length?addresses.filter(usable):usable(data.customer?.invoiceAddress)?[data.customer.invoiceAddress]:[];
  return records.map(address=>({...address,id:text(address.id),customerNumber:number}));
 }
 function billingDetails(header,data){
  const choices=invoiceChoices(data),snapshot=invoice(header),override=snapshot&&snapshot!==header.invoiceAddress;
  const id=text(override?snapshot.id:header.invoiceId||snapshot?.id);
  const defaults=choices.filter(address=>address.default);
  const selected=id?choices.find(address=>address.id===id):
   defaults.length===1?defaults[0]:choices.length===1?choices[0]:null;
  const blocked=id&&(data.billing||[]).some(address=>text(address.id)===id&&address.blocked);
  const address=blocked?null:override?{...selected,...snapshot}:
   selected?{...snapshot,...selected,invoiceEmail:invoiceEmail(selected)||invoiceEmail(snapshot)}:null;
  return {choices,selected,address,display:address||(!blocked?snapshot:null)};
 }
 const missingPO='GeenPO nummer bekend!!!';
 function poDetails(header,lines=[],customer){
  const order=customer?.poRequired===true?{...header,poRequired:true}:header;
  if(typeof OrderPO!=='undefined')return OrderPO.state(order,lines);
  const needed=order.poRequired===true||lines.some(line=>line.poRequired===true);
  const po=[order.po,...lines.map(line=>line.po)].map(text).find(value=>value&&!['0','—','-'].includes(value))||'';
  return {needed,po,missing:needed&&!po};
 }

 async function recordChange(header,entry,expected=header.workflowHistory){
  const live=(db.orderHeaders||[]).find(h=>h.id===header.id);
  if(!live||Dossiers.inactive(live)||JSON.stringify(live.workflowHistory)!==JSON.stringify(expected))throw Error('De order is intussen gewijzigd. Open de order opnieuw.');
  const next=[...(expected||[]),{...entry,at:new Date().toISOString()}];
  if(live.central)await CloudStorage.updateExistingOrder('orderHeaders',live.id,{workflowHistory:next},{workflowHistory:expected});
  else{
   live.workflowHistory=next;
   if(save()===false){if(expected===undefined)delete live.workflowHistory;else live.workflowHistory=expected;throw Error('De wijziging kon niet worden opgeslagen.');}
  }
 }
 const addressText=a=>typeof a==='string'?a:Directory.addressText(a||{});
 const routeAddress=a=>typeof a==='string'?text(a):complete(a)
  ?[text(a.street),[text(a.postalCode),text(a.city)].join(' '),text(a.country)||'Nederland'].join(', '):'';
 const workshopRouteAddress=routeAddress(workshop);
 function travelDestination(row,{shipping=false}={}){
  const destination=(typeof Dossiers==='undefined'?null:Dossiers.get(row.dossierId))?.calculationDestination;
  if(destination!==undefined){
   const external=destination&&destination.source!=='workshop'&&
    (destination.use==='montage'||shipping&&destination.use==='shipping');
   return external?routeAddress(destination.address):'';
  }
  const modes=shipping?['locatie','location','verzenden']:['locatie','location'];
  return modes.includes(row.executionMode)?routeAddress(row.executionAddress):'';
 }
 const select=(form,name)=>form.elements.namedItem(name);
 const current=form=>form.isConnected;
 let sequence=0;
 const sessions=new WeakMap();

 const purposes={shipping:'Verzendadres',montage:'Montageadres'};
 function orderDestination(header,use){
  if(!header)return null;
  const configured=saved(header);
  if(configured?.use===use)return configured;
  return use==='shipping'&&header.verzendadres?{use,address:header.verzendadres}:null;
 }
 function legacyLineDestination(line,use){
  if(use==='shipping'){
   const address=line?.verzendadres||(line?.executionMode==='verzenden'&&line.executionAddress);
   return address?{use,address}:null;
  }
  if(line?.executionMode==='werkplaats')return {use,source:'workshop',address:workshop};
  return ['locatie','location'].includes(line?.executionMode)&&line.executionAddress?
   {use,address:line.executionAddress}:null;
 }
 function effectiveLineDestination(header,line,use){
  const settings=line?.lineDestinations;
  if(settings&&Object.hasOwn(settings,use))return settings[use]||orderDestination(header,use);
  return legacyLineDestination(line,use)||orderDestination(header,use);
 }
 function destinationText(value){
  return value?.address?addressText(value.address):shippingMethods[value?.source]||'';
 }
 function lineAddressFields(header,line){
  return `<div class="wide form-grid">${Object.entries(purposes).map(([use,label])=>{
   const saved=line.lineDestinations?.[use];
   const legacy=!Object.hasOwn(line.lineDestinations||{},use)&&legacyLineDestination(line,use);
   const mode=saved?'manual':legacy?'legacy':'order';
   const field=(name)=>'line-address-'+use+'-'+name;
   const standard=destinationText(orderDestination(header,use));
   const previous=saved?.address||(typeof legacy?.address==='object'?legacy.address:{});
   return `<fieldset data-line-address-fields>
    <legend>${label}</legend>
    <label><span class="label">Adreskeuze</span><select class="field" data-line-address-mode name="${field('mode')}">
     ${choice('order','Orderadres gebruiken',mode)}
     ${legacy?choice('legacy','Bestaand regeladres behouden',mode):''}
     ${choice('manual','Afwijkend adres',mode)}
    </select></label>
    <p class="subtext" data-line-address-summary>${standard?'Orderadres · '+esc(standard):'Geen '+label.toLowerCase()+' ingesteld op de order.'}</p>
    ${legacy?`<p class="subtext" data-line-address-legacy ${mode==='legacy'?'':'hidden'}>${esc(destinationText(legacy))}</p>`:''}
    <div class="form-grid" data-line-address-inputs ${mode==='manual'?'':'hidden'}>
     ${Object.entries(fields).map(([key,title])=>`<label><span class="label">${title}</span>
      <input class="field" name="${field(key)}" maxlength="200" value="${esc(previous?.[key]||(key==='country'?'Nederland':''))}" ${mode==='manual'?'':'disabled'}></label>`).join('')}
    </div>
   </fieldset>`;
  }).join('')}</div>`;
 }
 function readLineAddresses(values,line){
  const result={...line.lineDestinations};
  for(const use of Object.keys(purposes)){
   const prefix='line-address-'+use+'-';
   const mode=values.get(prefix+'mode');
   if(mode==='order'){
    if(line.lineDestinations?.[use]||legacyLineDestination(line,use))result[use]=null;
   }else if(mode==='manual'){
    const address=Object.fromEntries(Object.keys(fields).map(key=>[key,values.get(prefix+key)]));
    try{result[use]=destination('manual',use,address);}
    catch(error){throw Error(purposes[use]+' · '+error.message);}
   }
  }
  return result;
 }
 function activityDestination(task,{header,line}={}){
  const code=task.workCode,action=text(task.action);
  const use=code==='delivery'||!code&&/verzend|aflever/i.test(action)?'shipping':
   ['location','travel'].includes(code)||!code&&/montage op locatie|monteren op locatie|^reizen/i.test(action)?'montage':null;
  if(!use)return undefined;
  if(typeof db!=='undefined'&&!header){
   const number=String(task.orderNumber||task.order||'').split('-')[0];
   header=(db.orderHeaders||[]).find(order=>String(order.orderNumber)===number);
   if(!line)line=(db.orders||[]).find(row=>[task.sourceLineId,task.order,task.orderregelid].some(id=>id!=null&&String(id)===String(row.id)));
  }
  // Existing plan details remain the fallback when the order never supplied an address for this activity.
  if(!orderDestination(header,use)&&!line?.lineDestinations?.[use]&&!Object.hasOwn(line?.lineDestinations||{},use))return undefined;
  return effectiveLineDestination(header,line,use)||{use};
 }
 document.addEventListener('change',event=>{
  const field=event.target;
  if(!field.matches?.('[data-line-address-mode]'))return;
  const box=field.closest('[data-line-address-fields]'),inputs=box.querySelector('[data-line-address-inputs]');
  inputs.hidden=field.value!=='manual';
  for(const input of inputs.querySelectorAll('input'))input.disabled=inputs.hidden;
  const legacy=box.querySelector('[data-line-address-legacy]');
  if(legacy)legacy.hidden=field.value!=='legacy';
 });

 function initial(header,lines){
  const destination=saved(header);
  if(destination)return destination;
  const shipping=header.verzendadres;
  if(shipping)return {use:'shipping',address:shipping};
  const withAddress=lines.filter(line=>line.executionAddress||line.verzendadres||line.executionMode==='werkplaats');
  if(!withAddress.length)return null;
  const destinations=withAddress.map(line=>line.executionMode==='werkplaats'
   ?{use:'montage',source:'workshop',address:workshop}
   :{use:line.executionMode==='verzenden'||line.verzendadres?'shipping':'montage',address:line.verzendadres||line.executionAddress});
  return destinations.every(d=>d.use===destinations[0].use&&addressText(d.address)===addressText(destinations[0].address))
   ?destinations[0]:{multiple:true};
 }

 const editAction=(action,header,label,disabled=false)=>`<div class="order-card-actions"><button type="button" class="btn small order-card-edit"
  ${action}="${esc(header.orderNumber)}" aria-label="${label}" ${disabled?'disabled':''}>Bewerken</button></div>`;
 function info(header,lines,editable){
  const destination=initial(header,lines),person=contact(header),billing=invoice(header),po=poDetails(header,lines);
  const destinationLabel=destination?.use==='shipping'?'Verzendgegevens':destination?.use==='montage'?'Montageadres':'Verzend- of montageadres';
  const value=destination?.multiple?'Verschillende adressen per orderregel':destination?.address?addressText(destination.address):shippingMethods[destination?.source]||'Nog niet gekozen';
  return `<div class="order-address-summary" data-order-address-summary data-order-number="${esc(header.orderNumber)}">
   <div><h3>Klant en contact</h3>
    <dl><dt>Klant</dt><dd>${esc(header.client||'—')}${header.customerNumber?' · '+esc(header.customerNumber):''}</dd>
    <dt><label for="order-contact-select">Contactpersoon</label></dt><dd><select class="field" id="order-contact-select" data-order-contact-select disabled>
      <option value="${esc(person.id||'')}">${esc(person.name||'Contactpersoon kiezen')}</option></select></dd>
    <dt>Bedrijfstelefoon</dt><dd data-order-company-phone>${esc(header.companyPhone||header.customerPhone||'—')}</dd>
    <dt>Telefoon contactpersoon</dt><dd data-order-contact-phone>${esc(person.phone||'—')}</dd>
    <dt>Gsm</dt><dd data-order-mobile>${esc(person.mobile||'—')}</dd>
    <dt>E-mail</dt><dd>${esc(person.email||'—')}</dd></dl>
    ${editable?editAction('data-order-customer-edit',header,'Klantgegevens bewerken',!header.customerNumber):''}</div>
   <div><h3>${destinationLabel}</h3>
    <label class="visually-hidden" for="order-use-select">Adres gebruiken voor</label>
    <select class="field" id="order-use-select" data-order-use-select ${!editable||destination?.source==='workshop'?'disabled':''}>
     <option value="shipping" ${destination?.use==='shipping'?'selected':''}>Verzendadres</option>
     <option value="montage" ${destination?.use!=='shipping'?'selected':''}>Montageadres</option></select>
    <label class="visually-hidden" for="order-destination-select">Adres kiezen</label>
    <select class="field" id="order-destination-select" data-order-destination-select ${editable?'':'disabled'}>
     <option value="workshop" ${destination?.source==='workshop'?'selected':''}>${esc(workshopLabel)}</option>
     <option value="" ${destination?.source!=='workshop'?'selected':''}>${esc(value)}</option></select>
    ${sources[destination?.source]?`<p class="subtext">${esc(sources[destination.source])}</p>`:''}
    ${editable?editAction('data-order-destination',header,'Verzend- of montageadres bewerken'):''}</div>
   <div><h3>Factuuradres orderklant</h3><label class="visually-hidden" for="order-invoice-select">Factuuradres</label>
    <select class="field" id="order-invoice-select" data-order-invoice-select disabled><option value="">${esc(addressText(billing)||'Nog niet beschikbaar')}</option></select>
    <p class="order-address-value" data-order-invoice-address>${esc(addressText(billing))}</p>
    <dl><dt>Factuurmailadres</dt><dd data-order-invoice-email>${esc(invoiceEmail(billing)||'—')}</dd>
     <dt>PO verplicht</dt><dd data-order-po-required>${po.needed?'Ja':'Nee'}</dd>
     <dt>PO-nummer</dt><dd data-order-invoice-po>${esc(po.po||'—')}</dd></dl>
    <p class="order-po-warning" data-order-po-warning ${po.missing?'':'hidden'} role="status">${missingPO}</p>
    ${editable?editAction('data-order-invoice-edit',header,'Factuuradres bewerken',!billing):''}</div>
  </div>`;
 }

 const summaryData=new WeakMap();
 async function hydrate(header,root,editable=true,lines=[]){
  if(!root||!header.customerNumber||typeof Directory==='undefined')return;
  try{
   const data=await Directory.customer(Number(header.customerNumber));
   if(!root.isConnected)return;
   summaryData.set(root,data);
   const {customer,contacts=[]}=data,person=contact(header);
   if(customer.phone)root.querySelector('[data-order-company-phone]').textContent=customer.phone;
   const registered=contacts.find(c=>person.id&&String(c.id)===String(person.id));
   if(!person.phone&&registered?.phone)root.querySelector('[data-order-contact-phone]').textContent=registered.phone;
   if(!person.mobile&&(registered?.mobile||customer.mobile))root.querySelector('[data-order-mobile]').textContent=registered?.mobile||customer.mobile;
   const personSelect=root.querySelector('[data-order-contact-select]');
   personSelect.innerHTML=`<option value="">${esc(registered?'Kies een contactpersoon':person.name||'Kies een contactpersoon')}</option>`+
    contacts.map(c=>`<option value="${esc(c.id)}" ${registered===c?'selected':''}>${esc(c.name)}</option>`).join('');
   personSelect.disabled=!editable||!contacts.length;
   const {choices,selected:billDefault,display:address}=billingDetails(header,data),billSelect=root.querySelector('[data-order-invoice-select]');
   billSelect.innerHTML='<option value="">Kies een factuuradres</option>'+
    choices.map(choice=>addressOption({...choice,id:billingKey(choice)},choice===billDefault)).join('');
   billSelect.disabled=!editable||!choices.length;
   const billEdit=root.querySelector('[data-order-invoice-edit]');
   if(billEdit)billEdit.disabled=!address;
   root.querySelector('[data-order-invoice-address]').textContent=addressText(address)||'Nog niet beschikbaar';
   root.querySelector('[data-order-invoice-email]').textContent=invoiceEmail(address)||'—';
   const po=poDetails(header,lines,customer);
   root.querySelector('[data-order-po-required]').textContent=po.needed?'Ja':'Nee';
   root.querySelector('[data-order-invoice-po]').textContent=po.po||'—';
   root.querySelector('[data-order-po-warning]').hidden=!po.missing;
   const destination=saved(header),dSelect=root.querySelector('[data-order-destination-select]');
   const selected=destination?.source==='customer'?String(destination.address?.id||''):destination?.source||'';
   const options=Directory.addressChoices(data).filter(complete);
   const placeholder=dSelect.querySelector?.('option[value=""]')?.textContent||'Kies een adres';
   const shipping=(destination||initial(header,lines))?.use==='shipping';
   const optionsHtml=shipping?Object.entries(shippingMethods).map(([key,label])=>choice(key,label,selected)).join(''):
    choice('workshop',workshopLabel,selected);
   const customerSelected=options.some(a=>String(a.id)===selected),methodSelected=shipping?Object.hasOwn(shippingMethods,selected):selected==='workshop';
   dSelect.innerHTML=optionsHtml+choice('',customerSelected||methodSelected?'Kies een adres':placeholder,customerSelected||methodSelected?null:'')+
    options.map(a=>addressOption(a,String(a.id)===selected)).join('')+
    '<option value="mode:manual">Eenmalig handmatig…</option><option value="mode:relation">Bij andere relatie / klant…</option>';
   dSelect.disabled=!editable;
  }catch{}
 }

 document.addEventListener('change',async event=>{
  const field=event.target,root=field.closest?.('[data-order-address-summary]'),data=summaryData.get(root);
  if(clientMode||!root||!field.value||!field.matches?.('[data-order-contact-select],[data-order-invoice-select],[data-order-destination-select],[data-order-use-select]'))return;
  const pickingWorkshop=field.matches('[data-order-destination-select]')&&field.value==='workshop';
  if(!data&&!pickingWorkshop)return;
  const header=(db.orderHeaders||[]).find(h=>String(h.orderNumber)===root.dataset.orderNumber);
  if(!header)return;
  const use=root.querySelector('[data-order-use-select]').value;
  if(field.matches('[data-order-destination-select]')&&field.value.startsWith('mode:'))return open(String(header.orderNumber),field.value.slice(5),use);
  field.disabled=true;
  try{
   let entry;
   if(field.matches('[data-order-contact-select]')){
    const chosen=data.contacts.find(c=>String(c.id)===field.value);
    if(!chosen)return;
    entry={action:'orderContactChanged',contact:{id:chosen.id,name:chosen.name,phone:chosen.phone,mobile:chosen.mobile,email:chosen.email}};
   }else if(field.matches('[data-order-invoice-select]')){
    const address=invoiceChoices(data).find(a=>billingKey(a)===field.value);
    if(!address)return;
    entry={action:'orderInvoiceAddressChanged',address};
   }else if(field.matches('[data-order-use-select]')){
    const selected=saved(header);
    if(!selected||selected.source==='workshop'||Object.hasOwn(shippingMethods,selected.source))return open(String(header.orderNumber),'customer',use);
    entry={action:'orderDestinationChanged',destination:{...selected,use}};
   }else{
    const address=pickingWorkshop?null:Directory.addressChoices(data).find(a=>String(a.id)===field.value);
    const selected=pickingWorkshop?destination('workshop','montage'):Object.hasOwn(shippingMethods,field.value)?destination(field.value,'shipping'):destination('customer',use,{},address,header.customerNumber);
    entry={action:'orderDestinationChanged',destination:selected};
   }
   await recordChange(header,entry);
   if(root.isConnected)OrderConversion.show(header.orderNumber,{editable:true});
   toast('Keuze opgeslagen bij de order.');
  }catch(error){toast(error.message);if(root.isConnected)OrderConversion.show(header.orderNumber,{editable:true});}
  finally{field.disabled=false;}
 });

 document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-order-customer-edit]');
  if(clientMode||!button||typeof Directory==='undefined')return;
  const header=(db.orderHeaders||[]).find(h=>String(h.orderNumber)===button.dataset.orderCustomerEdit);
  if(!header?.customerNumber||Dossiers.inactive(header))return;
  const scrolled=document.querySelector('.drawer')?.scrollTop||0;
  showModal('Klantgegevens bewerken',`<div data-order-customer-editor>${Directory.page({embedded:true})}
   <div class="actions"><button type="button" class="btn" data-action="previous-drawer">Terug naar order</button></div></div>`,
   esc(header.client)+' · order '+esc(header.orderNumber));
  const form=document.querySelector('[data-order-customer-editor] #customer-browser-form');
  drawerBack=()=>{
   if(typeof CustomerRecords!=='undefined'&&!CustomerRecords.allowLeave(form))return;
   OrderConversion.show(header.orderNumber,{editable:true});
   const drawer=document.querySelector('.drawer');
   if(drawer)drawer.scrollTop=scrolled;
  };
  if(form)await Directory.prefill(form,Number(header.customerNumber));
 });

 const invoiceSessions=new WeakMap();
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-order-invoice-edit]');
  if(clientMode||!button)return;
  const root=button.closest('[data-order-address-summary]'),data=summaryData.get(root);
  const header=(db.orderHeaders||[]).find(h=>String(h.orderNumber)===button.dataset.orderInvoiceEdit);
  if(!header)return;
  const address=data?billingDetails(header,data).display:invoice(header);
  if(!address)return;
  showModal('Factuuradres bewerken',`<form id="order-invoice-edit" class="box"><div class="form-grid">${Object.entries(fields).map(([key,label])=>`
   <label><span class="label">${label}</span><input class="field" name="${key}" maxlength="200" value="${esc(address[key]||'')}"></label>`).join('')}
   <label><span class="label">Factuurmailadres</span><input class="field" type="email" name="invoiceEmail" maxlength="254" value="${esc(invoiceEmail(address))}"></label></div>
   <p class="note" data-destination-error hidden role="alert"></p><div class="actions"><button class="btn primary" type="submit" data-save-action>Opslaan bij order</button>
   <button class="btn" type="button" data-return-existing-order="${esc(header.orderNumber)}">Terug naar order</button></div></form>`);
  invoiceSessions.set(document.querySelector('#order-invoice-edit'),{header,address,history:structuredClone(header.workflowHistory)});
 });
 document.addEventListener('submit',async event=>{
  const form=event.target,session=invoiceSessions.get(form);
  if(clientMode||!session)return;
  event.preventDefault();
  const button=form.querySelector('[type="submit"]'),error=form.querySelector('[data-destination-error]');
  if(button.disabled)return;
  button.disabled=true;error.hidden=true;
  try{
   const values=Object.fromEntries(new FormData(form)),updated=snapshot(values),email=text(values.invoiceEmail);
   if(!complete(updated)||!updated.name||!updated.country||Object.values(updated).some(value=>value.length>200))throw Error('Vul de factuurnaam en het volledige adres in.');
   if(email&&(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))throw Error('Vul een geldig factuurmailadres in.');
   const {header,address,history}=session;
   await recordChange(header,{action:'orderInvoiceAddressChanged',address:{...address,...updated,invoiceEmail:email,mailAddress:email?address.mailAddress:'',customerNumber:header.customerNumber}},history);
   if(current(form))OrderConversion.show(header.orderNumber,{editable:true});
   toast('Factuuradres opgeslagen bij de order.');
  }catch(err){error.textContent=err.message;error.hidden=false;}
  finally{button.disabled=false;}
 });

 function setChoices(form,data){
  const session=sessions.get(form),addresses=Directory.addressChoices(data).filter(complete);
  session.addresses=addresses;
  const field=select(form,'addressId'),preferred=session.initial?.address,customerNumber=Number(data.customer.number);
  field.innerHTML=`<option value="">Kies een adres</option>${addresses.map(a=>`<option value="${esc(a.id)}">${esc(addressText(a))}</option>`).join('')}`;
  const stored=Number(session.initial?.relationshipNumber)===customerNumber?addresses.find(a=>String(a.id)===String(preferred?.id)):null;
  field.value=stored?.id||(addresses.length===1?String(addresses[0].id):'');
  form.querySelector('[data-address-state]').textContent=addresses.length?'':'Deze relatie heeft geen volledig adres. Kies zo nodig Eenmalig handmatig.';
 }
 async function loadAddresses(form,number){
  const session=sessions.get(form);
  const token=++sequence;session.token=token;session.relationshipNumber=number;session.addresses=[];
  const state=form.querySelector('[data-address-state]');
  select(form,'addressId').innerHTML='<option value="">Kies een adres</option>';
  state.textContent=number?'Adressen ophalen…':'';
  if(!number)return;
  try{
   const data=await Directory.customer(Number(number));
   if(!current(form)||session.token!==token)return;
   if(data.customer.blocked)throw Error('Deze relatie is geblokkeerd.');
   setChoices(form,data);
  }catch(error){if(current(form)&&session.token===token)state.textContent=error.message;}
 }

 function mode(form){
  const session=sessions.get(form),source=select(form,'source').value;
  session.token=++sequence;session.addresses=[];
  for(const name of ['purpose','picker','relation','manual','workshop'])form.querySelector('[data-address-'+name+']').hidden=
   name==='purpose'?source==='workshop'||Object.hasOwn(shippingMethods,source):name==='picker'?!['customer','relation'].includes(source):source!==name;
  if(source==='customer')loadAddresses(form,session.header.customerNumber);
  if(source==='relation'){
   form.querySelector('[data-relation-results]').innerHTML='';
   loadAddresses(form,session.initial?.source==='relation'?session.initial.relationshipNumber:0);
  }
 }

 function open(number,forcedSource,forcedUse){
  const header=(db.orderHeaders||[]).find(h=>String(h.orderNumber)===number);
  if(clientMode||!header||Dossiers.inactive(header))return;
  const original=saved(header),lines=(db.orders||[]).filter(o=>String(o.orderNumber||o.id.split('-')[0])===number);
  const prev=original||initial(header,lines);
  showModal('Verzend- of montageadres',`<form id="order-destination-form" class="box">
   <label><span class="label">Adres kiezen</span><select class="field" name="source">
    ${Object.entries({...sources,...shippingMethods}).map(([key,label])=>`<option value="${key}" ${(forcedSource||prev?.source||'customer')===key?'selected':''}>${label}</option>`).join('')}
   </select></label>
   <label data-address-purpose><span class="label">Gebruiken als</span><select class="field" name="use">
    <option value="shipping" ${(forcedUse||prev?.use)==='shipping'?'selected':''}>Verzendadres</option>
    <option value="montage" ${(forcedUse||prev?.use)!=='shipping'?'selected':''}>Montageadres</option></select></label>
   <p data-address-workshop hidden>${esc(addressText(workshop))}</p>
   <div data-address-relation hidden><label><span class="label">Andere relatie zoeken</span>
    <input class="field" data-order-relation-query autocomplete="off" placeholder="Klantnaam of klantnummer" value="${prev?.source==='relation'?esc(prev.relationshipName||prev.address?.name||''):''}"></label>
    <div class="directory-results" data-relation-results aria-live="polite"></div></div>
   <div data-address-picker hidden><label><span class="label">Adres</span><select class="field" name="addressId"><option value="">Kies een adres</option></select></label>
    <p class="subtext" data-address-state aria-live="polite"></p></div>
   <div class="form-grid" data-address-manual hidden>${Object.entries(fields).map(([key,label])=>`<label><span class="label">${label}</span>
    <input class="field" name="${key}" maxlength="200" value="${prev?.source==='manual'?esc(prev.address?.[key]||''):''}"></label>`).join('')}</div>
   <p class="note" data-destination-error hidden role="alert"></p>
   <div class="actions"><button class="btn primary" type="submit" data-save-action>Adres opslaan</button>
    <button class="btn" type="button" data-return-existing-order="${esc(number)}">Terug naar order</button></div>
  </form>`,'Order '+number);
  const form=document.querySelector('#order-destination-form');
  sessions.set(form,{header,initial:original,history:structuredClone(header.workflowHistory),addresses:[]});
  mode(form);
 }

 function destination(source,use,manual,selected,relationshipNumber){
  if(use==='shipping'&&Object.hasOwn(shippingMethods,source))return {source,use};
  if(source==='workshop')return {source,use:'montage',address:{...workshop}};
  if(!Object.hasOwn(sources,source)||!['shipping','montage'].includes(use))throw Error('Kies het soort adres.');
  if(source==='manual'){
   const address=snapshot(manual);
   if(!complete(address)||Object.values(address).some(value=>value.length>200))throw Error('Vul straat, huisnummer, postcode en plaats in.');
   return {source,use,address};
  }
  if(!selected||!complete(selected))throw Error('Kies een volledig adres uit de lijst.');
  const number=Number(relationshipNumber);
  if(!Number.isSafeInteger(number)||number<=0||Number(selected.customerNumber??number)!==number)throw Error('Kies een adres van de geselecteerde relatie.');
  return {source,use,relationshipNumber:number,relationshipName:selected.name||'',address:{...snapshot(selected),id:selected.id}};
 }

 const choice=(key,label,selected)=>`<option value="${esc(key)}" ${key===selected?'selected':''}>${esc(label)}</option>`;
 const draftPanels=new WeakMap();
 const clientAddresses=new WeakMap();
 const draftKey=value=>value?.source==='customer'?'customer:'+String(value.address?.id||''):value?.source||'';
 function draftChoices(use,addresses,selected,stored){
  if(!use)return choice('','Kies eerst montage of verzenden','');
  const first=use==='shipping'?Object.entries(shippingMethods):[['workshop',workshopLabel]];
  const customer=addresses.map(a=>['customer:'+String(a.id),addressText(a)]);
  if(stored?.source==='customer'&&selected===draftKey(stored)&&!customer.some(([key])=>key===selected))
   customer.push([selected,addressText(stored.address)]);
  return [...first,...customer,['relation','Andere relatie zoeken'],['manual','Eenmalig adres invoeren'],['','Kies een optie']]
   .map(([key,label])=>choice(key,label,selected)).join('');
 }
 function draftPanel(stored,locked){
  const use=stored?.use||'';
  return `<fieldset class="calculation-destination" data-calculation-destination ${locked?'disabled':''}>
   <legend>Montageadres / verzendgegevens</legend>
   <label><span class="label">Uitvoering</span><select class="field" data-draft-use>
    ${choice('','Nog niet gekozen',use)}${choice('montage','Montageadres',use)}${choice('shipping','Verzenden',use)}
   </select></label>
   <label><span class="label">${use==='shipping'?'Verzenden of afleveren':'Adres kiezen'}</span><select class="field" data-draft-source>
    ${draftChoices(use,[],draftKey(stored),stored)}
   </select></label>
   <p class="subtext" data-draft-address>${esc(stored?.address?addressText(stored.address):'')}</p>
   <div data-draft-relation ${stored?.source==='relation'?'':'hidden'}>
    <label><span class="label">Andere relatie zoeken</span><input class="field" data-draft-query autocomplete="off" value="${esc(stored?.source==='relation'?stored.relationshipName:'')}"></label>
    <div class="directory-results" data-draft-results aria-live="polite"></div>
    <label><span class="label">Adres van deze relatie</span><select class="field" data-draft-relation-address>
     ${stored?.source==='relation'?choice(String(stored.address.id),addressText(stored.address),String(stored.address.id)):choice('','Kies eerst een relatie','')}
    </select></label>
   </div>
   <div class="form-grid" data-draft-manual ${stored?.source==='manual'?'':'hidden'}>
    ${Object.entries(fields).map(([key,label])=>`<label><span class="label">${label}</span>
    <input class="field" data-draft-address-part="${key}" maxlength="200" value="${esc(stored?.source==='manual'?stored.address[key]:'')}"></label>`).join('')}
   </div>
  </fieldset>`;
 }
 function mountDraft(form,stored){
  const root=form?.querySelector?.('[data-calculation-destination]');
  if(!root||draftPanels.has(root))return;
  draftPanels.set(root,{stored,relationNumber:stored?.relationshipNumber,relationName:stored?.relationshipName,
   relationAddresses:stored?.source==='relation'?[stored.address]:[],token:0});
 }
 function draftCustomer(form,data){
  const root=form.querySelector('[data-calculation-destination]'),session=draftPanels.get(root);
  if(!session)return;
  const number=Number(data?.customer?.number||0),previous=clientAddresses.get(root);
  const source=root.querySelector('[data-draft-source]'),use=root.querySelector('[data-draft-use]').value;
  const addresses=data?Directory.addressChoices(data).filter(complete):[];
  clientAddresses.set(root,{number,addresses});
  const original=session.stored?.source==='customer'&&session.stored.relationshipNumber===number?session.stored:null;
  const same=!!original||previous?.number===number;
  const selected=source.value.startsWith('customer:')&&!same?'':source.value;
  source.innerHTML=draftChoices(use,addresses,selected,original);
  updatePanel(root);
 }
 function updatePanel(root){
  const source=root.querySelector('[data-draft-source]').value;
  const session=draftPanels.get(root),customer=clientAddresses.get(root);
  const address=source==='workshop'?workshop:(customer?.addresses||[]).find(a=>'customer:'+a.id===source)||
   (source.startsWith('customer:')&&draftKey(session.stored)===source?session.stored.address:null);
  root.querySelector('[data-draft-address]').textContent=address?addressText(address):'';
  root.querySelector('[data-draft-manual]').hidden=source!=='manual';
  root.querySelector('[data-draft-relation]').hidden=source!=='relation';
 }
 function readDraft(form){
  const root=form?.querySelector?.('[data-calculation-destination]');
  if(!root)return undefined;
  const session=draftPanels.get(root),use=root.querySelector('[data-draft-use]').value,source=root.querySelector('[data-draft-source]').value;
  if(!use)return null;
  if(!source)throw Error('Kies een optie voor montage of verzenden.');
  if(source==='manual')return destination(source,use,Object.fromEntries([...root.querySelectorAll('[data-draft-address-part]')].map(input=>[input.dataset.draftAddressPart,input.value])));
  if(source==='relation'){
   const id=root.querySelector('[data-draft-relation-address]').value;
   const value=destination(source,use,{},session?.relationAddresses.find(a=>String(a.id)===id),session?.relationNumber);
   return {...value,relationshipName:session.relationName};
  }
  if(source.startsWith('customer:')){
   const customer=clientAddresses.get(root),stored=session?.stored;
   const n=Number(form.querySelector('[name=customerNumber]')?.value);
   const address=(customer?.number===n?customer.addresses.find(a=>'customer:'+a.id===source):null)||
    (stored?.source==='customer'&&stored.relationshipNumber===n&&draftKey(stored)===source?stored.address:null);
   return destination('customer',use,{},address,n);
  }
  return destination(source,use);
 }
 function lineDestination(value){
  if(!value?.address)return {executionMode:'',executionAddress:null,executionAddressId:''};
  return {executionMode:value.source==='workshop'?'werkplaats':value.use==='shipping'?'verzenden':'locatie',
   executionAddress:{...value.address},executionAddressId:value.address.id||''};
 }
 document.addEventListener('change',event=>{
  const field=event.target,root=field.closest?.('[data-calculation-destination]');
  if(!root||!draftPanels.has(root)||clientMode)return;
  if(field.hasAttribute('data-draft-use')){
   const source=root.querySelector('[data-draft-source]');
   source.innerHTML=draftChoices(field.value,clientAddresses.get(root)?.addresses||[],'',null);
  }
  if(field.matches('[data-draft-use],[data-draft-source]'))updatePanel(root);
 });
 document.addEventListener('input',async event=>{
  const field=event.target;
  if(clientMode||!field.matches?.('[data-draft-query]'))return;
  const root=field.closest('[data-calculation-destination]'),session=draftPanels.get(root);
  if(!session)return;
  const token=++session.token,q=field.value.trim(),out=root.querySelector('[data-draft-results]');
  session.relationAddresses=[];session.relationNumber=0;
  root.querySelector('[data-draft-relation-address]').innerHTML=choice('','Kies eerst een relatie','');
  out.textContent='';
  if(q.length<2)return;
  try{
   const matches=await Directory.lookup(q);
   if(root.isConnected&&session.token===token)out.innerHTML=matches.map(item=>`<button type="button" class="btn small" data-draft-relation-pick="${esc(item.number)}">${esc(item.name)} · ${esc(item.number)}</button>`).join('')||'Geen relatie gevonden.';
  }catch(error){if(root.isConnected&&session.token===token)out.textContent=error.message;}
 });
 document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-draft-relation-pick]');
  if(clientMode||!button)return;
  const root=button.closest('[data-calculation-destination]'),session=draftPanels.get(root);
  if(!session)return;
  const token=++session.token;
  const out=root.querySelector('[data-draft-results]');
  try{
   const data=await Directory.customer(Number(button.dataset.draftRelationPick));
   if(!root.isConnected||token!==session.token)return;
   if(data.customer.blocked||data.customer.inactive)throw Error('Deze relatie is niet beschikbaar.');
   session.relationNumber=Number(data.customer.number);
   session.relationName=data.customer.name;
   session.relationAddresses=Directory.addressChoices(data).filter(complete);
   root.querySelector('[data-draft-query]').value=data.customer.name;
   root.querySelector('[data-draft-relation-address]').innerHTML=choice('','Kies een adres','')+
    session.relationAddresses.map(a=>addressOption(a,false)).join('');
   out.textContent=session.relationAddresses.length?'':'Deze relatie heeft geen volledig adres.';
  }catch(error){if(root.isConnected&&session.token===token)out.textContent=error.message;}
 });

 document.addEventListener('change',event=>{
  const form=event.target.closest?.('#order-destination-form');
  if(!clientMode&&form&&event.target.name==='source')mode(form);
 });
 document.addEventListener('input',async event=>{
  if(clientMode||!event.target.matches?.('[data-order-relation-query]'))return;
  const form=event.target.closest('form'),q=event.target.value.trim(),box=form.querySelector('[data-relation-results]');
  const session=sessions.get(form);session.initial=null;
  loadAddresses(form,0);
  const token=session.token;
  if(q.length<2){box.textContent='';return;}
  box.textContent='Zoeken…';
  try{
   const results=await Directory.lookup(q);
   if(!current(form)||session.token!==token)return;
   box.innerHTML=results.map(c=>`<button type="button" class="btn small" data-order-relation-pick="${esc(c.number)}">${esc(c.name)} · ${esc(c.number)}${c.city?' · '+esc(c.city):''}</button>`).join('')||'Geen relatie gevonden.';
  }catch(error){if(current(form)&&session.token===token)box.textContent=error.message;}
 });
 document.addEventListener('click',event=>{
  if(clientMode)return;
  const button=event.target.closest?.('[data-order-destination],[data-order-relation-pick]');
  if(!button)return;
  if(button.dataset.orderDestination)return open(button.dataset.orderDestination);
  const form=button.closest('form');
  form.querySelector('[data-order-relation-query]').value=button.textContent.trim();
  form.querySelector('[data-relation-results]').innerHTML='';
  loadAddresses(form,Number(button.dataset.orderRelationPick));
 });
 document.addEventListener('submit',async event=>{
  const form=event.target,session=sessions.get(form);
  if(clientMode||!session)return;
  event.preventDefault();
  const button=form.querySelector('[type="submit"]'),error=form.querySelector('[data-destination-error]');
  if(button.disabled)return;
  button.disabled=true;error.hidden=true;
  try{
   const {header,history,addresses,relationshipNumber}=session,values=new FormData(form);
   const selected=addresses.find(a=>String(a.id)===String(values.get('addressId')));
   const entry={action:'orderDestinationChanged',at:new Date().toISOString(),
    destination:destination(values.get('source'),Object.hasOwn(shippingMethods,values.get('source'))?'shipping':values.get('use'),Object.fromEntries(values),selected,relationshipNumber)};
   await recordChange(header,entry,history);
   if(current(form))OrderConversion.show(header.orderNumber,{editable:true});
   toast('Orderadres opgeslagen.');
  }catch(err){error.textContent=err.message;error.hidden=false;}
  finally{button.disabled=false;}
 });

 return {routeAddress,orderDestination,effectiveLineDestination,activityDestination,destinationText,lineAddressFields,readLineAddresses,travelDestination,workshopRouteAddress,info,hydrate,initial,saved,destination,draftPanel,mountDraft,draftCustomer,readDraft,lineDestination,contact,invoice,billingDetails,poDetails,missingPO,recordChange};
})();
