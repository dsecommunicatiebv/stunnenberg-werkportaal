// Fast internal call intake. A request for an order is intent, never an automatic acceptance.
const PhoneIntake=(()=>{
 let selected=null,sequence=0,session=0,busy=false;
 const staffByForm=new WeakMap();
 const kinds=[['private','Particulier'],['unknown','Onbekend bedrijf'],['existing','Bestaande klant']];
 const topics=['Drukwerk','Belettering','Interieurfolie','Werk derden','Anders'];
 const purposes=[['offerte','Offerte'],['opdracht','Opdracht'],['terugbellen','Terugbellen'],['afspraak-inmeten','Afspraak maken voor inmeten'],['telefonisch-advies','Telefonisch advies']];
 const now=(at=new Date())=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at).map(p=>[p.type,p.value]));return {date:parts.year+'-'+parts.month+'-'+parts.day,time:parts.hour+':'+parts.minute};};
 const field=(name,label,placeholder='',type='text',value='')=>`<label><span>${label}</span><input class="field" name="${name}" type="${type}" ${name==='due'?'data-calendar data-calendar-format="slash"':''} placeholder="${placeholder}" value="${esc(value)}"></label>`;
 const yesNo=(name,label)=>`<label><span>${label}</span><select class="field" name="${name}"><option value="no">Nee</option><option value="yes">Ja</option></select></label>`;
 function customerFields(intake=false){return `${intake?`<fieldset class="pi-purpose pi-customer-kinds"><legend>Type klant</legend>${kinds.map(([value,label])=>
  `<label><input type="radio" name="customerKind" value="${value}" ${value==='existing'?'checked':''}> ${label}</label>`).join('')}</fieldset>`:''}
 <label class="pi-customer"><span data-pi-customer-label>Klantnaam *</span><input class="field" name="client" autocomplete="off" placeholder="Zoek op klantnaam of klantnummer" required aria-describedby="pi-customer-status"><span id="pi-customer-status" aria-live="polite">Typ minimaal 2 tekens om te zoeken.</span><div data-pi-results></div></label><div class="pi-contact-row"><div data-pi-contact-person><label data-pi-contact-choice hidden><span>Contactpersoon</span><select class="field" name="contactChoice"></select></label><label data-pi-contact-name><span>Naam contactpersoon</span><input class="field" name="contactName" placeholder="Typ een nieuwe naam"></label></div>${field('contactEmail','E-mail','naam@bedrijf.nl','email')}${field('contactPhone','Telefoon / gsm','Telefoonnummer','tel')}</div>`;}
 function start(letterhead){if(clientMode)return;session++;selected=null;sequence++;busy=false;const stamp=now();showModal('Aanvraag invoeren',`<form id="phone-intake-form" class="phone-intake" ${letterhead?'data-letterhead':''} novalidate><div class="pi-audit"><label><span>Invoer door *</span><select class="field" name="enteredById" required disabled><option>Medewerkers ophalen…</option></select><button class="textlink" type="button" data-pi-staff-retry hidden>Opnieuw ophalen</button></label>${field('entryDate','Invoerdatum','','text',DateFields.show(stamp.date).replaceAll('-','/'))}${field('entryTime','Tijd','','text',stamp.time)}</div>${customerFields(true)}<label class="pi-title"><span>Onderwerp *</span><input class="field" name="title" maxlength="200" placeholder="Bijvoorbeeld drukwerk voor de beurs" required></label><div class="form-grid">
  ${letterhead?field('letterheadQuantity','Oplage briefpapier *','','number',letterhead.quantity):''}
  <label><span>Soort aanvraag</span><select class="field" name="topic"><option value="">Nog te bepalen</option>${topics.map(topic=>`<option>${topic}</option>`).join('')}</select></label>
  ${field('responseAt','Verwachte reactie uiterlijk','','datetime-local')}
  ${field('due','Gewenste leverdatum','dd/mm/jjjj')}
  ${yesNo('measure','Inmeten')}${yesNo('advice','Advies')}
 </div><fieldset class="form-grid" data-pi-site-address hidden><legend>Adres voor de opname</legend>
  ${field('siteStreet','Adres en huisnummer')}${field('sitePostalCode','Postcode')}${field('siteCity','Plaats')}
 </fieldset><label class="pi-title"><span>Specifieke vraag</span><textarea class="field" name="question" rows="3" maxlength="3000"></textarea></label>
 <fieldset class="pi-purpose"><legend>Reactiesoort</legend>${purposes.map(([v,n],i)=>`<label><input type="radio" name="purpose" value="${v}" ${i?'':'checked'}> ${n}</label>`).join('')}</fieldset><p class="note" data-pi-error hidden role="alert"></p><div class="actions"><button type="submit" class="btn primary" data-save-action>Aanvraag opslaan</button><button type="button" class="btn" data-action="close">Annuleren</button></div></form>`,'Telefonische aanvraag');const f=document.querySelector('#phone-intake-form');for(const n of ['entryDate','entryTime'])f.elements[n].readOnly=true;if(letterhead){
  f.elements.client.value=letterhead.customer;
  f.elements.title.value='Briefpapier';
  f.elements.topic.value='Drukwerk';
  void search(f);
 }
 f.elements.client.focus();void loadStaff(f);}
 function customerKind(form){return form.elements.customerKind?.value||'existing';}
 async function loadStaff(form){
  const menu=form.elements.enteredById,retry=form.querySelector('[data-pi-staff-retry]');
  const replace=(text)=>{menu.innerHTML=`<option value="">${esc(text)}</option>`;};
  menu.disabled=true;retry.hidden=true;replace('Medewerkers ophalen…');
  try{
   const response=await fetch('/api/intake/staff',{credentials:'same-origin',cache:'no-store'}),data=await response.json();
   if(!response.ok||!Array.isArray(data.staff))throw Error('Medewerkerslijst niet beschikbaar.');
   if(!form.isConnected)return;
   staffByForm.set(form,data.staff);
   replace(data.staff.length?'Kies een medewerker':'Geen actieve medewerkers');
   for(const person of data.staff)menu.insertAdjacentHTML('beforeend',`<option value="${esc(person.id)}">${esc(person.name)}</option>`);
   menu.disabled=!data.staff.length;retry.hidden=!!data.staff.length;
  }catch{
   if(form.isConnected){replace('Medewerkerslijst niet beschikbaar');retry.hidden=false;}
  }
 }
 const contactOptions=contacts=>'<option value="">Nieuwe / handmatige contactpersoon</option>'+
  contacts.map(c=>`<option value="${esc(c.id)}">${esc([c.name,c.email||c.phone||c.mobile].filter(Boolean).join(' · '))}</option>`).join('');
 const normalizedName=name=>String(name||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('nl-NL');
 function uniqueMatch(customers,query){
  const norm=normalizedName(query),matches=customers.filter(c=>Number(c.number)>0&&
   (String(c.number)===query||normalizedName(c.name)===norm));
  const unique=new Map(matches.map(c=>[String(c.number),c]));
  return unique.size===1?unique.values().next().value:null;
 }
 function resetContact(form){
  for(const name of ['contactName','contactEmail','contactPhone']){
   if(form.elements[name].value===form.dataset[name])form.elements[name].value='';
   delete form.dataset[name];
  }
  form.dataset.contactId='';
  form.elements.contactChoice.value='';
  form.querySelector('[data-pi-contact-choice]').hidden=true;
  form.querySelector('[data-pi-contact-name]').hidden=false;
 }
 async function search(form){
  if(customerKind(form)!=='existing')return;
  selected=null;
  resetContact(form);
  const token=++sequence,q=form.elements.client.value.trim(),box=form.querySelector('[data-pi-results]'),status=form.querySelector('#pi-customer-status');
  box.innerHTML='';
  if(q.length<2){status.textContent='Typ minimaal 2 tekens om te zoeken.';return;}
  status.textContent='Zoeken…';
  try{
   const response=await fetch('/api/directory/search?q='+encodeURIComponent(q),{credentials:'same-origin',cache:'no-store'}),data=await response.json();
   if(!response.ok)throw Error(data.error||'Zoeken is niet gelukt.');
   if(token!==sequence||!form.isConnected)return;
   const matches=data.customers||[];
   const customers=typeof CustomerRecords!=='undefined'?CustomerRecords.search(matches,q):matches,exact=uniqueMatch(customers,q);
   status.textContent=customers.length?'Kies de juiste klant.':'(klant onbekend)';
   box.innerHTML=customers.map(c=>`<button type="button" class="btn small" data-pi-customer="${esc(c.number)}">${esc(c.name)} (${esc(c.number)})</button>`).join('')+
    (customers.length?'<button type="button" class="textlink" data-pi-unknown>Andere / onbekende klant gebruiken</button>':'');
   if(exact)await pick(form,Number(exact.number),false);
  }catch(error){
   if(token!==sequence)return;
   status.textContent=error.message;
   box.innerHTML='<button type="button" class="textlink" data-pi-unknown>Als onbekende klant vastleggen</button>';
  }
 }
 function setCustomerKind(form,kind){
  const enabled=kind==='private';
  selected=null;sequence++;
  resetContact(form);
  form.querySelector('[data-pi-customer-label]').textContent=enabled?'Naam particulier *':'Klantnaam *';
  form.querySelector('[data-pi-contact-person]').hidden=enabled;
  form.querySelector('[data-pi-results]').textContent='';
  form.querySelector('#pi-customer-status').textContent=kind==='existing'?'Typ minimaal 2 tekens om te zoeken.':'';
  form.elements.client.placeholder=enabled?'Voor- en achternaam':kind==='unknown'?'Bedrijfsnaam':'Zoek op klantnaam of klantnummer';
  if(kind==='existing'&&form.elements.client.value.trim().length>=2)void search(form);
 }
 function contact(form,id){
  const person=selected?.contacts?.find(c=>String(c.id)===String(id)&&!c.blocked);
  const values={contactName:person?.name||'',contactEmail:person?.email||'',contactPhone:person?.phone||person?.mobile||''};
  for(const [name,value] of Object.entries(values)){
   const input=form.elements[name];
   if(person||input.value===form.dataset[name])input.value=value;
   if(person)form.dataset[name]=value;
   else delete form.dataset[name];
  }
  form.dataset.contactId=person?.id||'';
  form.querySelector('[data-pi-contact-name]').hidden=!!person;
 }
 async function pick(form,number,focus=true){
  const token=++sequence;
  try{
   const data=await Directory.customer(number);
   if(token!==sequence||!form.isConnected)return;
   if(data.customer.blocked)throw Error('Deze klant is geblokkeerd.');
   if(data.customer.inactive)throw Error('Deze klant is inactief.');
   selected=data;
   form.elements.client.value=data.customer.name;
   form.querySelector('#pi-customer-status').textContent='Klantnummer '+data.customer.number;
   form.querySelector('[data-pi-results]').innerHTML='';
   const people=(data.contacts||[]).filter(c=>!c.blocked).sort((a,b)=>a.name.localeCompare(b.name,'nl'));
   const menu=form.elements.contactChoice,def=people.find(c=>c.default);
   menu.innerHTML=contactOptions(people);
   menu.value=def?String(def.id):'';
   form.querySelector('[data-pi-contact-choice]').hidden=!people.length;
   contact(form,menu.value);
   if(focus)(people.length?menu:form.elements.contactName).focus();
  }catch(error){if(token===sequence&&form.isConnected)form.querySelector('#pi-customer-status').textContent=error.message;}
 }
 function create(values,lines,customer,at=new Date().toISOString()){
 const v=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,String(v??'').trim()]));if(!v.client||!v.title||!v.enteredBy)throw Error('Vul klantnaam, algemene orderomschrijving en invoer door in.');if(!purposes.some(([k])=>k===v.purpose))throw Error('Kies offerte, opdracht of terugbellen.');if(v.contactEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.contactEmail))throw Error('Controleer het e-mailadres.');if(v.topic&&!topics.includes(v.topic))throw Error('Controleer de soort aanvraag.');
 if(v.title.length>200||v.question?.length>3000)throw Error('Controleer de lengte van het onderwerp en de vraag.');
 const responseAt=v.responseAt||'',datePart=responseAt.slice(0,10);
 if(responseAt&&(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(responseAt)||DateFields.iso(datePart)!==datePart))
  throw Error('Controleer de verwachte responstijd.');
 const customerType=v.customerKind==='private'||v.privateCustomer==='on'||v.privateCustomer==='yes';
 const prepared=(lines.length?lines:[{qty:1,subject:'',due:v.due}]).map((l,i)=>{const qty=Number(String(l.qty).replace(',','.')),due=String(l.due||'').trim(),iso=due?DateFields.iso(due.replaceAll('/','-')):'';const subject=String(l.subject||'').trim()||((lines.length<=1)?v.title:'');
 if(!Number.isFinite(qty)||qty<=0||!subject)throw Error('Vul aantal en omschrijving in bij regel '+(i+1)+'.');if(due&&!iso)throw Error('Controleer de leverdatum bij regel '+(i+1)+' (dd/mm/jjjj).');return {qty,subject,dueISO:iso,due:iso?DateFields.show(iso):'In overleg'};});
 const interior=v.topic==='Interieurfolie';
 const c=customerType||v.customerKind==='unknown'?null:customer?.customer,contact=c?customer?.contacts?.find(p=>p.id===v.contactId):null,invoice=c?customer?.billing?.find(b=>b.default&&!b.blocked):null,stamp=now(new Date(at));
 const street=v.siteStreet||c?.street||'',postalCode=v.sitePostalCode||c?.postalCode||'',city=v.siteCity||c?.city||'';
 const hasSiteAddress=!!(v.siteStreet||v.sitePostalCode||v.siteCity);
 if(hasSiteAddress&&(!street||!postalCode||!city||street.length>180||city.length>100||postalCode.length>12))
  throw Error('Vul het adres, de postcode en plaats voor de opname volledig in.');
 const address=street&&postalCode&&city?{name:c?.name||v.client,street,postalCode,city,country:c?.country||'Nederland'}:null;
 const d=Dossiers.create({client:c?.name||v.client,customerNumber:c?.number||0,title:v.title,contactId:contact?.id||'',contactName:customerType?v.client:v.contactName,contactEmail:v.contactEmail,contactPhone:v.contactPhone,poRequired:c?.poRequired===true,invoiceId:invoice?.id||'',invoiceAddress:invoice||null,customerAddress:c?{name:c.name,street:c.street,postalCode:c.postalCode,city:c.city,country:c.country}:address});
 d.customerNumber=c?.number||0;d.isProspect=!c;
 if(customerType)d.privateCustomer=true;
 if(interior)d.interiorIntake=true;
 if(hasSiteAddress&&address)d.intakeAddress=address;
 if(!c)d.prospectContact={...address,email:v.contactEmail||'',phone:v.contactPhone||''};
 d.quickIntake={purpose:v.purpose,enteredBy:v.enteredBy,enteredById:v.enteredById||'',customerKind:v.customerKind||(customerType?'private':c?'existing':'unknown'),date:stamp.date,time:stamp.time,createdAt:at,
  topic:v.topic||'',question:v.question||'',responseAt,measure:v.measure==='yes',advice:v.advice==='yes'};d.createdAt=at;
 const rows=prepared.map((l,i)=>{const r={...l,id:'A-'+crypto.randomUUID(),route:'',type:'',format:'',material:'',description:v.question||'',date:stamp.date,createdAt:at,status:'new',statusStartedAt:at,version:1,missing:'Werksoort en product kiezen; aanvraag en calculatie aanvullen.',files:[],history:['Telefonische aanvraag vastgelegd door '+v.enteredBy+' · '+v.purpose+' · '+at],materialCost:0,production:0,hours:0,rate:95,margin:0,quickIntake:structuredClone(d.quickIntake),isProspect:!c,prospectContact:!c?{email:v.contactEmail,phone:v.contactPhone}:undefined};Dossiers.attach(r,d.id);r.lineNumber=i+1;
 if(hasSiteAddress&&address)r.executionAddress=structuredClone(address);
 if(interior){
  Object.assign(r,{type:'interieurwrap',route:'Belettering',status:'calc',interiorIntake:true,mobilePrivateDraft:customerType,
   missing:'Opname op locatie aanvullen met maten en foto’s.'});
  r.calculation=InteriorWrap.defaults(r);
 }
 return r;});db.requests.unshift(...rows);return {dossier:d,rows};
 }
 function responseText(q){return q?.responseAt?DateFields.show(q.responseAt.slice(0,10))+' om '+q.responseAt.slice(11,16):'';}
 function details(q,{flags=true}={}){
  if(!q)return '';
  const response=responseText(q);
  return `${q.topic?`<small>Soort ${esc(q.topic)}</small>`:''}${response?`<small>Reactie uiterlijk ${esc(response)}</small>`:''}
   ${flags&&typeof q.measure==='boolean'?`<small>Inmeten ${q.measure?'Ja':'Nee'} · Advies ${q.advice?'Ja':'Nee'}</small>`:''}
   ${q.question?`<p class="pi-question">${esc(q.question)}</p>`:''}`;
 }
 const purposeLabel=value=>purposes.find(([key])=>key===value)?.[1]||value;
 function badge(d){const q=d.quickIntake;if(!q)return '';return `<section class="pi-summary"><strong>Verzoek: ${esc(purposeLabel(q.purpose))}</strong><span>Invoer door ${esc(q.enteredBy)} · ${esc(DateFields.show(q.date).replaceAll('-','/'))} · ${esc(q.time)}</span>${details(q)}${!d.customerNumber?'<span>Prospect — calculeren en offreren zonder klantnummer.</span><button type="button" class="btn small" data-prospect-details="'+esc(d.id)+'">Prospectgegevens aanvullen</button>':''}</section>`;}
 function elaborate(id,route){if(clientMode)return;const r=db.requests.find(r=>r.id===id);if(!r?.quickIntake||r.route)return;const d=Dossiers.get(r.dossierId);if(!route){showModal('Aanvraag uitwerken',`<p>${esc(r.subject)} · ${esc(r.qty)} stuks · ${esc(r.due)}</p><div class="actions"><button class="btn primary" data-pi-route="Drukwerk" data-pi-line="${esc(id)}">Drukwerk</button><button class="btn" data-pi-route="Belettering" data-pi-line="${esc(id)}">Belettering</button></div>`,'Kies de werksoort voor deze bestaande aanvraagregel.');return;}const choices=route==='Drukwerk'?PrintWork.products:[['voertuigbelettering','Voertuigbelettering / wrap'],['snijfolies','Snijden / snijfolies'],['prints','Plotten / prints'],['doeken','Doeken / banners'],['displays','Plaatmateriaal / displays / borden'],['glasfolies','Glasfolies'],['interieurwrap','Interieurfolie'],['werk-derden','Werk derden'],['spuiten','Spuiten / zonwering bedrukken']];showModal('Kies de productsoort',`<p>${esc(r.subject)} · ${esc(r.qty)} stuks</p><div class="pi-products">${choices.map(([k,n])=>`<button class="btn" data-pi-product="${esc(k)}" data-pi-route-value="${route}" data-pi-line="${esc(id)}">${esc(n)}</button>`).join('')}</div>`,'Omschrijving, aantal en leverdatum worden overgenomen.');}
 function configure(id,route,type){const r=db.requests.find(r=>r.id===id);if(!r?.quickIntake||r.route)return;const before=structuredClone(r);try{r.route=route;r.type=['snijfolies','prints'].includes(type)?'stickers':type==='spuiten'?'anders':type;r.status='calc';if(route==='Drukwerk')r.printCalculation=PrintWork.defaults(r);else if(['snijfolies','prints'].includes(type)){r.compactCut=true;r.compactPrint=type==='prints';r.customerInput={stickerMaterial:r.compactPrint?'print':'cut'};r.vehicleCalculation=CutFoils.defaults(r);}else if(type==='doeken'){r.compactCloths=true;r.clothCalculation=CompactCloths.defaults(r);}else if(type==='displays'){r.compactPanels=true;r.displayCalculation=CompactPanels.defaults(r);}else if(type==='spuiten')r.calculation=SprayCalculation.defaults(r);else if(type==='werk-derden')r.calculation=WorkThirdParty.defaults(r,{orderCosts:true});else if(type==='interieurwrap')r.calculation=InteriorWrap.defaults(r);if(save()===false)throw Error('Opslaan mislukt; de aanvraag is behouden.');}catch(error){Object.keys(r).forEach(k=>delete r[k]);Object.assign(r,before);throw error;}render();openDetail(r.id,'calculatie',true);}
 function link(id){selected=null;session++;showModal('Klant koppelen',`<form id="phone-link-form" class="phone-intake" data-dossier="${esc(id)}">${customerFields()}<p class="note" data-pi-error hidden></p><button class="btn primary" type="submit">Klant koppelen</button></form>`,'De oorspronkelijke telefonische aanvraag blijft behouden.');}
 document.addEventListener('change',e=>{
  const field=e.target;
  const form=field.form;
  if(!['phone-intake-form','phone-link-form'].includes(form?.id))return;
  if(field.name==='contactChoice')contact(form,field.value);
  if(form.id!=='phone-intake-form')return;
  if(field.name==='customerKind'&&field.checked)setCustomerKind(form,field.value);
  if(['topic','measure'].includes(field.name))form.querySelector('[data-pi-site-address]').hidden=form.elements.topic.value!=='Interieurfolie'&&form.elements.measure.value!=='yes';
 });
 document.addEventListener('input',e=>{const form=e.target.closest?.('#phone-intake-form,#phone-link-form');if(!form)return;if(e.target.name==='client'&&customerKind(form)==='existing')search(form);if(e.target.name==='contactName')form.dataset.contactId='';});
 document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-pi-staff-retry],[data-pi-customer],[data-pi-unknown],[data-pi-route],[data-pi-product],[data-pi-link]');
  if(!button||clientMode)return;
  event.preventDefault();
  const form=button.closest('form'),value=button.dataset;
  try{
   if(button.hasAttribute('data-pi-staff-retry'))return await loadStaff(form);
   if(value.piCustomer)return await pick(form,Number(value.piCustomer));
   if(button.hasAttribute('data-pi-unknown')){
    const choice=form.querySelector('[name=customerKind][value=unknown]');
    if(choice){choice.checked=true;setCustomerKind(form,'unknown');}
    return;
   }
   if(value.piRoute)return elaborate(value.piLine,value.piRoute);
   if(value.piProduct)return configure(value.piLine,value.piRouteValue,value.piProduct);
   if(value.piLink)return link(value.piLink);
  }catch(error){toast(error.message);}
 });
 function linkSelected(form){
  if(!selected)throw Error('Selecteer een bestaande klant.');
  const d=Dossiers.get(form.dataset.dossier)||db.requests.find(r=>r.id===form.dataset.dossier);
  if(!d)throw Error('De aanvraag is niet meer beschikbaar.');
  const c=selected.customer,b=selected.billing?.find(b=>b.default&&!b.blocked)||selected.billing?.find(b=>!b.blocked);
  const invoice=b||c.invoiceAddress||null;
  if(!ProspectFlow.isRegistered(c.number))throw Error('Kies een klant met een eigen klantnummer.');
  if(!ProspectFlow.completeInvoice(invoice))throw Error(ProspectFlow.invoiceWarning+' Dat kan in Relatiegegevens.');
  d.prospectOrigin??={client:d.client,contact:structuredClone(d.prospectContact||{}),sourceId:d.id};
  Object.assign(d,{client:c.name,customerNumber:c.number,isProspect:false,poRequired:c.poRequired===true,
   invoiceId:b?.id||'',invoiceAddress:invoice,prospectConvertedAt:new Date().toISOString(),
   contactName:form.elements.contactName.value,contactPhone:form.elements.contactPhone.value,contactEmail:form.elements.contactEmail.value,
   customerAddress:{name:c.name,street:c.street,postalCode:c.postalCode,city:c.city,country:c.country}});
  for(const r of Dossiers.lines(d.id)){
   r.prospectOrigin??=structuredClone(d.prospectOrigin);
   r.prospectConvertedAt=d.prospectConvertedAt;
   const number=r.lineNumber;
   Dossiers.attach(r,d.id);
   r.lineNumber=number;r.isProspect=false;
  }
  return d;
 }
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(!['phone-intake-form','phone-link-form'].includes(form.id))return;
  event.preventDefault();event.stopImmediatePropagation();
  if(clientMode||busy)return;
  const error=form.querySelector('[data-pi-error]');
  error.hidden=true;
  busy=true;
  const currentSession=session;
  try{
   const linked=form.id==='phone-link-form';
   let dossier=form.dataset.savedId?Dossiers.get(form.dataset.savedId):null;
   if(!dossier){
    const before=structuredClone(db);
    try{
     if(linked)dossier=linkSelected(form);
     else{
      if(customerKind(form)==='existing'&&!selected)throw Error('Kies de bestaande klant uit de zoekresultaten.');
      const values=Object.fromEntries(new FormData(form));
      const employee=staffByForm.get(form)?.find(person=>String(person.id)===String(values.enteredById));
      if(!employee)throw Error('Kies een actieve medewerker bij Invoer door.');
      values.enteredBy=employee.name;
      values.contactId=form.dataset.contactId||'';
      if(form.hasAttribute('data-letterhead')){
       const quantity=Number(values.letterheadQuantity);
       if(!Number.isSafeInteger(quantity)||quantity<1)throw Error('Vul de oplage in hele vellen in.');
       if(typeof MasterData!=='undefined'&&!MasterData.isActive('printProducts','briefpapier'))
        throw Error('De productsoort Briefpapier is niet beschikbaar.');
       const draft=create(values,[{qty:quantity,subject:values.title,due:values.due}],selected);
       dossier=draft.dossier;
       const [line]=draft.rows;
       Object.assign(line,{route:'Drukwerk',type:'briefpapier',status:'calc',missing:'Briefpapiercalculatie aanvullen.'});
       line.printCalculation=PrintWork.defaults(line);
      }else dossier=create(values,[],selected).dossier;
     }
     if(save()===false)throw Error('Opslaan mislukt. Probeer opnieuw.');
    }catch(reason){db=before;throw reason;}
   }
   if(linked){
    render();
    if(Dossiers.get(dossier.id))Dossiers.open(dossier.id);else openDetail(dossier.id,'aanvraag',true);
    return;
   }
   form.dataset.savedId=dossier.id;
   if(typeof CloudStorage!=='undefined'){
    try{await CloudStorage.sync();}catch(reason){
     throw Error('De aanvraag staat in deze browser. Centrale opslag is nog niet bevestigd. '+reason.message);
    }
   }
   if(currentSession!==session||!form.isConnected)return;
   closeModal();
   if(typeof ActionLists!=='undefined')ActionLists.resume('request','request:'+dossier.id);else render();
   if(form.hasAttribute('data-letterhead')){
    const line=Dossiers.activeLines(dossier.id).find(item=>item.type==='briefpapier');
    if(line)openDetail(line.id,'calculatie',true);
   }
   const number=Dossiers.get(dossier.id)?.intakeNumber;
   toast((number?'Aanvraag '+number:'Aanvraag')+' opgeslagen bij Te calculeren aanvragen.');
  }catch(reason){error.hidden=false;error.textContent=reason.message;}
  finally{if(currentSession===session)busy=false;}
 },true);
 return {link,start,create,elaborate,configure,badge,details,purposeLabel,now,uniqueMatch};
})();
