// Only selected customer data is retrieved from the owner-authorised server API.
const Directory=(()=>{
 const state=new WeakMap(),cache=new Map(),unmatched=new WeakMap();
 async function request(path){const res=await fetch('/api/directory/'+path,{credentials:'same-origin',cache:'no-store'});const data=await res.json();if(!res.ok)throw Error(data.error||'Klantgegevens ophalen mislukt.');return data;}
 async function customer(n,{refresh=false}={}){if(refresh)cache.delete(n);if(!cache.has(n))cache.set(n,request('customer?number='+encodeURIComponent(n)).catch(e=>{cache.delete(n);throw e;}));return cache.get(n).then(data=>{const current=typeof CustomerRecords!=='undefined'?CustomerRecords.apply(data):data;if(typeof CustomerNames!=='undefined')CustomerNames.remember(current.customer);return typeof BillingFinance!=='undefined'?BillingFinance.apply(current):current;});}
 function invoiceField(){return '<label class="wide" data-header-invoice hidden><span class="label">Factuuradres (optioneel)</span><select class="field" name="invoiceId" disabled><option value="">Selecteer eerst een klant</option></select></label>';}
 function customerFields(browser=false,{allowCreate=false}={}){return `<label class="wide"><span class="label">Klant zoeken *</span><input class="field" name="client" data-directory-search required autocomplete="off" placeholder="Typ klantnaam of klantnummer (minimaal 2 tekens)"><span class="subtext">Kies een zoekresultaat om contactpersonen, adressen en klantkleuren op te halen. ${allowCreate?'Bij een nieuwe klant kun je de klantgegevens aanmaken.':'Een nieuwe naam mag ook handmatig.'}</span><div data-directory-results class="directory-results" aria-live="polite"></div></label><label><span class="label">Klantnummer</span><input class="field" name="customerNumber" readonly placeholder="Na selectie">
 ${allowCreate?'<button type="button" class="btn primary" data-directory-create-missing aria-label="Aanmaken van een nieuwe klant" hidden>Aanmaken</button>':''}</label><div class="wide" data-directory-overview></div>${browser?'':invoiceField()}`;}
 function contactFields(readonly=false,saved={},nameLabel='Naam contactpersoon',{showCc=false}={}){
  const cc=showCc?`<label><span class="label">CC-mail</span><input class="field" type="email" data-calculation-cc value="${esc(calculationCc(saved.customerNumber))}" readonly></label>`:'';
  return `<fieldset class="wide vehicle-option"><legend>Contactpersoon</legend><label><span class="label">Kies contactpersoon</span><select class="field" name="contactId" data-directory-contact disabled><option value="${esc(saved.contactId||'')}">${esc(saved.contactName||'Selecteer eerst een klant')}</option></select></label><div class="form-grid${showCc?' calculation-contact-grid':''}">${[['contactName',nameLabel,'text'],['contactPhone','Telefoonnummer','tel'],['contactMobile','Mobiel nummer','tel'],['contactEmail','E-mailadres','email']].map(([name,label,type])=>`<label><span class="label">${label}</span><input class="field" name="${name}" type="${type}" value="${esc(saved[name]||'')}" ${readonly?'readonly':''}></label>`).join('')}${cc}</div><p class="subtext">${readonly?'Selecteer een contactpersoon om telefoon, mobiel en e-mail te bekijken.':'Bij geen passende contactpersoon kun je de gegevens handmatig invullen.'}</p></fieldset>`;}
 const calculationCc=number=>typeof CustomerRecords==='undefined'?'':CustomerRecords.mailCc(number);
 function setCalculationCc(form,customerNumber){
  const field=form.querySelector('[data-calculation-cc]');
  if(field)field.value=customerNumber?calculationCc(customerNumber):'';
 }
 const set=(f,n,v)=>{const e=f.querySelector('[name='+n+']');if(e)e.value=v||'';};
 function resetContact(f){setCalculationCc(f);const invoice=f.querySelector('[name=invoiceId]');if(invoice){invoice.value='';invoice.disabled=true;invoice.innerHTML='<option value="">Selecteer eerst een klant</option>';const box=f.querySelector('[data-header-invoice]');if(box)box.hidden=true;}for(const n of ['contactName','contactPhone','contactMobile','contactEmail'])set(f,n,'');const s=f.querySelector('[name=contactId]');if(s){s.value='';s.disabled=true;s.innerHTML='<option value="">Selecteer eerst een klant</option>';}}
 function applyContact(f){const data=state.get(f),id=f.querySelector('[name=contactId]')?.value,c=data?.contacts.find(c=>c.id===id);for(const [n,k] of [['contactName','name'],['contactPhone','phone'],['contactMobile','mobile'],['contactEmail','email']])set(f,n,c?.[k]||'');}
 const addressText=a=>[a.name,a.street,[a.postalCode,a.city].filter(Boolean).join(' '),a.country].filter(Boolean).join(' · ');
 function colorsHtml(colors){return colors.length?`<ul class="customer-colors">${colors.map(c=>`<li><strong>${esc(c.code||'Zonder code')}</strong> · ${esc(c.description)}<br><small>${[c.ink?'Inkt / PMS':'',c.foil?'Snijfolie':'',c.paint?'Verf / RAL':''].filter(Boolean).join(' · ')||'Soort niet gemarkeerd'}</small>${c.notes?`<p>${esc(c.notes)}</p>`:''}</li>`).join('')}</ul>`:'<p>Geen klantkleuren in de aangeleverde export.</p>';}
 async function lookup(q,options){
  const params=new URLSearchParams({q});
  if(options?.includeRoles)params.set('roles','1');
  const {customers}=await request('search?'+params);
  return typeof CustomerRecords!=='undefined'?CustomerRecords.search(customers,q,options):customers;
 }
 function showCreateChoice(f,visible=false){
  const button=f.querySelector('[data-directory-create-missing]');
  if(!button)return;
  button.hidden=!visible;
  f.querySelector('[name=customerNumber]').hidden=visible;
 }
 const dismissedCustomerLists=new WeakSet();
 function setCustomerList(input,list,open){
  list.hidden=!open;
  input.setAttribute('aria-expanded',String(open));
  if(open)return;
  list.querySelector('[aria-selected="true"]')?.setAttribute('aria-selected','false');
  input.removeAttribute('aria-activedescendant');
 }
 function clearCustomerList(f){
  const list=f.querySelector('[data-directory-listbox]');
  if(!list)return;
  setCustomerList(f.querySelector('[data-directory-combobox]'),list,false);
  list.replaceChildren();
 }
 function roleEntries(customer,roles){
  return [
   ['Relatienummer',[roles?.customerNumber||String(customer.number)]],
   ['Debiteur',roles?.debtorNumbers||[]],
   ['Crediteur',roles?.creditorNumber?[roles.creditorNumber]:[]]
  ];
 }
 function renderRelationRoles(f,data){
  const summary=f.querySelector('[data-directory-roles]');
  if(!summary)return;
  const roles=data&&typeof CustomerRecords!=='undefined'?CustomerRecords.relationRoles(data.roles,data.customer):data?.roles;
  summary.innerHTML=data?roleEntries(data.customer,roles).filter(([,numbers])=>numbers.length)
   .map(([label,numbers])=>`<div><dt>${label}</dt><dd>${numbers.map(esc).join(', ')}</dd></div>`).join(''):'';
  summary.hidden=!data;
  const actions=f.querySelector('[data-directory-role-actions]');
  if(actions){
   actions.hidden=!data;
   actions.innerHTML=data?`<button type="button" class="btn" data-directory-role-toggle="Debtor">Debiteur ${roles?.debtorNumbers?.length?'uit':'aan'}</button>
    <button type="button" class="btn" data-directory-role-toggle="Creditor">Leverancier ${roles?.creditorNumber?'uit':'aan'}</button>`:'';
  }
  const purchase=f.querySelector('[data-directory-tab="purchase"]');
  if(purchase){
   purchase.hidden=!roles?.creditorNumber;
   if(purchase.hidden&&purchase.getAttribute('aria-selected')==='true')switchTab(f,'company',{preserveChanges:true});
   if(typeof CustomerRecords!=='undefined')CustomerRecords.renderPurchasePanel(f,data,!purchase.hidden);
  }
 }
 function showCustomerList(f,input,list,customers,box,q){
  list.innerHTML=customers.map((c,index)=>{
   const matches=roleEntries(c,c.roles).flatMap(([label,numbers])=>numbers.filter(n=>n.startsWith(q)).map(n=>label+' '+n));
   const details=[matches.join(' · ')||c.number,c.city,c.inactive?'Inactief':''].filter(Boolean).map(esc).join(' · ');
   return `<li id="directory-customer-option-${index}" role="option" aria-selected="false" data-directory-pick="${esc(c.number)}">
    <strong>${esc(c.name)}</strong><span>${details}</span>
   </li>`;
  }).join('');
  setCustomerList(input,list,customers.length>0&&!dismissedCustomerLists.has(f));
  box.textContent=customers.length?'':'Geen klant gevonden.';
 }
 function dismissCustomerList(input){
  const f=input.form;
  dismissedCustomerLists.add(f);
  setCustomerList(input,f.querySelector('[data-directory-listbox]'),false);
 }
 function customerListKey(e){
  const input=e.target;
  if(clientMode||e.isComposing||!input.matches?.('[data-directory-combobox]'))return;
  const f=input.form,list=f.querySelector('[data-directory-listbox]');
  const current=list.querySelector('[aria-selected="true"]');
  if(e.key==='Escape'){
   if(!list.hidden)e.preventDefault();
   dismissCustomerList(input);
   return;
  }
  if(e.key==='Enter'){
   if(list.hidden||!current)return;
   e.preventDefault();
   return pick(f,Number(current.dataset.directoryPick));
  }
  if(!['ArrowDown','ArrowUp'].includes(e.key))return;
  const options=[...list.children];
  if(!options.length)return;
  e.preventDefault();
  const step=e.key==='ArrowDown'?1:-1;
  const index=current?options.indexOf(current)+step:step===1?0:options.length-1;
  const next=options[Math.max(0,Math.min(index,options.length-1))];
  dismissedCustomerLists.delete(f);
  setCustomerList(input,list,true);
  current?.setAttribute('aria-selected','false');
  next.setAttribute('aria-selected','true');
  input.setAttribute('aria-activedescendant',next.id);
  next.scrollIntoView({block:'nearest'});
 }
 document.addEventListener('keydown',customerListKey);
 document.addEventListener('click',e=>{
  const input=e.target;
  if(clientMode||!input.matches?.('[data-directory-combobox]'))return;
  const f=input.form,list=f.querySelector('[data-directory-listbox]');
  dismissedCustomerLists.delete(f);
  if(list.children.length)setCustomerList(input,list,true);
 });
 document.addEventListener('mousedown',e=>{
  if(e.target.closest?.('[data-directory-listbox] [role="option"]'))e.preventDefault();
 });
 function dismissOutsideCustomerList(e){
  if(e.target.closest?.('[data-directory-combobox],[data-directory-listbox]'))return;
  const input=document.querySelector('[data-directory-combobox]');
  if(input)dismissCustomerList(input);
 }
 document.addEventListener('pointerdown',dismissOutsideCustomerList);
 document.addEventListener('focusin',dismissOutsideCustomerList);
 const searchableCustomerQuery=(q,includeRoles)=>q.length>=2||(includeRoles&&/^\d$/.test(q));
 async function search(f){const input=f.querySelector('[data-directory-search]'),q=input.value.trim(),box=f.querySelector('[data-directory-results]');if(typeof CustomerRecords!=='undefined'&&!CustomerRecords.allowLeave(f)){input.value=state.get(f)?.customer.name||input.value;return;}state.delete(f);renderRelationRoles(f,null);unmatched.delete(f);showCreateChoice(f);set(f,'customerNumber','');resetContact(f);if(typeof OrderAddresses!=='undefined')OrderAddresses.draftCustomer(f,null);f.querySelector('[data-directory-overview]').innerHTML='';if(f.id==='customer-browser-form'&&typeof CustomerRecords!=='undefined'){CustomerRecords.updateCounts(f);const contacts=f.querySelector('[data-directory-panel="contacts"]');if(contacts)contacts.innerHTML='<p class="subtext">Selecteer een klant.</p>';}if(f.id==='customer-browser-form')for(const name of ['company','addresses','billing','colors']){const el=f.querySelector('[data-directory-'+name+']');if(el)el.innerHTML='<p class="subtext">Selecteer een klant.</p>';}const list=f.querySelector('[data-directory-listbox]');if(list){clearCustomerList(f);dismissedCustomerLists.delete(f);}const seq=String(Number(f.dataset.directorySeq||0)+1);f.dataset.directorySeq=seq;if(!searchableCustomerQuery(q,!!list)){box.innerHTML='';return;}box.textContent='Zoeken…';try{const canCreate=f.id==='dossier-header-form';
 const customers=await lookup(q,{includeRoles:!!list,includeInactive:canCreate||f.querySelector('[data-directory-include-inactive]')?.checked===true});
 if(f.dataset.directorySeq!==seq||f.isConnected===false)return;
 if(list){showCustomerList(f,input,list,customers,box,q);return;}
 if(canCreate&&!customers.length&&/\p{L}/u.test(q)){
  unmatched.set(f,q);
  showCreateChoice(f,true);
  box.innerHTML=`<p>Geen klant gevonden. Klopt de naam? Klik op Aanmaken om de klantgegevens in te vullen.</p>
   <button type="button" class="btn small" data-directory-revise>Zoekterm aanpassen</button>`;
  return;
 }box.innerHTML=customers.map(c=>`<button class="btn small" type="button" data-directory-pick="${c.number}">${esc(c.name)} · ${c.number}${c.city?' · '+esc(c.city):''}${c.inactive?' · Inactief':''}</button>`).join('')||'Geen klant gevonden. Vul een nieuwe naam in of pas je zoekterm aan.';}catch(e){if(f.dataset.directorySeq===seq)box.textContent=e.message;}}
 async function pick(f,n,{existing}={}){if(typeof CustomerRecords!=='undefined'&&!CustomerRecords.allowLeave(f))return;const seq=String(Number(f.dataset.directorySeq||0)+1);f.dataset.directorySeq=seq;unmatched.delete(f);showCreateChoice(f);const box=f.querySelector('[data-directory-results]');clearCustomerList(f);box.textContent='Klantgegevens ophalen…';try{const data=await customer(n);if(f.dataset.directorySeq!==seq||f.isConnected===false)return;if(data.customer.blocked)throw Error('Deze klant is geblokkeerd.');if(data.customer.inactive&&f.id!=='customer-browser-form')throw Error('Deze klant is inactief.');state.set(f,data);set(f,'client',data.customer.name);set(f,'customerNumber',data.customer.number);resetContact(f);setCalculationCc(f,data.customer.number);if(typeof OrderAddresses!=='undefined')OrderAddresses.draftCustomer(f,data);const select=f.querySelector('[name=contactId]');if(select){select.disabled=false;select.innerHTML='<option value="">'+(['customer-browser-form','dossier-header-form','third-dossier-title'].includes(f.id)?'Selecteer een contactpersoon':'Handmatig invullen / geen keuze')+'</option>'+[...data.contacts].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'nl',{sensitivity:'base',numeric:true})).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}${c.role?' · '+esc(c.role):''}</option>`).join('');}const invoiceSelect=f.querySelector('[name=invoiceId]');if(invoiceSelect){const records=(data.billing||[]).filter(b=>!b.blocked);invoiceSelect.disabled=!records.length;invoiceSelect.innerHTML='<option value="">Nog geen factuuradres gekozen</option>'+records.map(b=>`<option value="${esc(b.id)}">${esc(addressText(b))}${b.default?' · Standaard':''}</option>`).join('');const defaults=records.filter(b=>b.default);if(existing){if(records.some(record=>String(record.id)===String(existing.invoiceId)))invoiceSelect.value=existing.invoiceId;}else if(defaults.length===1)invoiceSelect.value=defaults[0].id;else if(records.length===1)invoiceSelect.value=records[0].id;const box=f.querySelector('[data-header-invoice]');if(box)box.hidden=false;}const defaults=data.contacts.filter(c=>c.default);if(select&&existing){
 if(data.contacts.some(contact=>String(contact.id)===String(existing.contactId)))select.value=existing.contactId;
 for(const key of ['contactName','contactPhone','contactMobile','contactEmail'])set(f,key,existing[key]);
 }else if(select&&defaults.length===1){select.value=defaults[0].id;applyContact(f);}box.innerHTML='';f.querySelector('[data-directory-overview]').innerHTML=`<div class="note"><strong>${esc(data.customer.name)}</strong><p>${esc([data.customer.street,data.customer.postalCode,data.customer.city].filter(Boolean).join(' · '))}</p><p>Algemeen: ${esc(data.customer.phone||'—')} · ${esc(data.customer.mobile||'—')} · ${esc(data.customer.email||'—')}</p><p>${data.contacts.length} contactpersonen · ${data.addresses.length} adressen · ${data.colors.length} klantkleuren</p><details><summary>Klantkleuren bekijken</summary>${colorsHtml(data.colors)}</details></div>`;if(f.id==='customer-browser-form'){renderRelationRoles(f,data);renderBrowser(data,f);}}catch(e){if(f.dataset.directorySeq===seq)box.textContent=e.message;}}
 function enrich(v,f){const data=state.get(f);if(!data)return v;const invoiceId=f.querySelector('[name=invoiceId]')?.value||'',invoice=(data.billing||[]).find(b=>b.id===invoiceId&&!b.blocked);if(invoiceId&&!invoice)throw Error('Kies een factuuradres van deze klant.');return {...v,poRequired:data.customer.poRequired===true,invoiceId:invoice?.id||'',invoiceAddress:invoice?Object.fromEntries(['id','customerNumber','name','contact','street','postalCode','city','country','mailAddress','invoiceEmail','invoiceCc','paymentDays','vatPercentage','vatId','vatCode','vatNumber'].map(k=>[k,invoice[k]??''])):null,client:data.customer.name,customerNumber:data.customer.number,contactId:f.querySelector('[name=contactId]')?.value||'',customerAddress:{name:data.customer.name,street:data.customer.street,postalCode:data.customer.postalCode,city:data.customer.city,country:data.customer.country}};}
 function requireHeader(v,f){
 if(unmatched.get(f)===String(v.client||'').trim())throw Error('Klik op Aanmaken als de naam klopt, of pas je zoekterm aan.');
 const data=state.get(f);if(!data||String(v.customerNumber)!==String(data.customer.number)||String(v.client)!==String(data.customer.name))throw Error('Selecteer eerst een klant uit de zoekresultaten.');if(typeof CustomerRecords!=='undefined'&&CustomerRecords.inactive(data.customer.number))throw Error('Deze klant is inactief.');const id=f.querySelector('[name=contactId]')?.value||'',contact=data.contacts.find(c=>String(c.id)===String(id));if(data.contacts.length&&!contact)throw Error('Selecteer een contactpersoon van deze klant.');if(!contact&&!String(v.contactName||'').trim())throw Error('Deze klant heeft nog geen contactpersonen. Vul de naam van de contactpersoon in.');const result=enrich(v,f);return contact?{...result,contactId:contact.id,contactName:contact.name||'',contactPhone:contact.phone||'',contactMobile:contact.mobile||'',contactEmail:contact.email||''}:result;}
 function summary(d){return `${d.invoiceAddress?`<p><strong>Gekozen factuuradres:</strong> ${esc(addressText(d.invoiceAddress))}</p>`:''}${d.customerAddress?`<p>${esc(addressText(d.customerAddress))}</p>`:''}${!clientMode&&d.customerNumber?`<button class="textlink" data-directory-colors="${d.customerNumber}">Klantkleuren bekijken</button>`:''}`;}
 const modes={werkplaats:'Werkplaats',locatie:'Locatie',verzenden:'Verzenden'};
 function fulfilment(r){return r.executionMode?`<p class="subtext"><strong>${modes[r.executionMode]||''}</strong>${r.executionAddress?' · '+esc(addressText(r.executionAddress)):''}</p>`:'';}
 function controls(r){return clientMode?'':`<button class="textlink" type="button" data-directory-fulfilment="${r.id}">${r.executionMode?'Uitvoering / adres wijzigen':'Werkplaats, locatie of verzenden'}</button>${r.executionMode==='verzenden'&&r.executionAddress?`<br><button class="textlink" type="button" data-directory-label="${r.id}">Etiket afdrukken</button>`:''}`;}
 function choices(data){const a=data.addresses.slice();const c=data.customer;if(c.street&&c.city)a.unshift({id:'customer:'+c.number,customerNumber:c.number,name:c.name,street:c.street,postalCode:c.postalCode,city:c.city,country:c.country,contact:''});return a;}
 async function openFulfilment(id){if(clientMode)return;const r=db.requests.find(r=>r.id===id),d=Dossiers.get(r?.dossierId);if(!r||!d)return;if(!d.customerNumber){toast('Koppel eerst een klantnummer om adressen te kiezen.');return;}try{const data=await customer(d.customerNumber),addresses=choices(data);showModal('Uitvoering en adres',`<form id="fulfilment-form" data-line-id="${r.id}"><p>${esc(r.subject)}</p><label><span class="label">Waar wordt dit uitgevoerd?</span><select class="field" name="executionMode" required><option value="">Maak een keuze</option>${Object.entries(modes).map(([v,label])=>`<option value="${v}" ${r.executionMode===v?'selected':''}>${label}</option>`).join('')}</select></label><label data-execution-address><span class="label">Locatie- of verzendadres</span><select class="field" name="addressId"><option value="">Kies het juiste adres</option>${addresses.map(a=>`<option value="${esc(a.id)}" ${r.executionAddressId===a.id?'selected':''}>${esc(addressText(a))}${a.id.startsWith('customer:')?' (klantadres; controleer bestemming)':''}</option>`).join('')}</select></label><p class="subtext">Werkplaats heeft geen extern adres nodig. Voor locatie of verzenden kies je bewust het juiste adres. Deze keuze is nog niet gekoppeld aan een echte Access-planning.</p><div class="actions"><button class="btn primary" type="submit" data-save-action>Opslaan</button><button class="btn" type="button" data-dossier-open="${d.id}">Terug naar regels</button></div></form>`,esc(d.client));const f=document.querySelector('#fulfilment-form');state.set(f,{addresses});syncExecution(f);}catch(e){toast(e.message);}}
 function syncExecution(f){const mode=f.querySelector('[name=executionMode]').value,select=f.querySelector('[name=addressId]'),box=f.querySelector('[data-execution-address]');box.hidden=mode==='werkplaats';select.disabled=mode==='werkplaats';select.required=mode==='locatie'||mode==='verzenden';}
 function storeExecution(r,mode,id,addresses){if(!modes[mode])throw Error('Kies werkplaats, locatie of verzenden.');const a=addresses.find(a=>a.id===id);if(mode!=='werkplaats'&&(!a||a.customerNumber!==r.customerNumber))throw Error('Kies een adres van deze klant.');if(mode!=='werkplaats'&&(!a.street||!a.city))throw Error('Dit adres is onvolledig. Kies een volledig adres.');r.executionMode=mode;r.executionAddressId=mode==='werkplaats'?'':id;r.executionAddress=mode==='werkplaats'?null:structuredClone(a);}
 function labelHtml(r,d){if(r.executionMode!=='verzenden'||!r.executionAddress)throw Error('Kies eerst verzenden en een volledig adres.');const a=r.executionAddress;return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Verzendetiket</title><style>body{font:16px Arial;color:#000;padding:10mm;max-width:100mm}h1{font-size:21px}p{white-space:pre-wrap;line-height:1.5}button{padding:12px}@media print{button,.help{display:none}body{padding:0;margin:0} @page{margin:5mm}}</style></head><body><h1>${esc(a.name||d.client)}</h1>${a.contact?`<p>T.a.v. ${esc(a.contact)}</p>`:''}<p>${esc(a.street)}<br>${esc(a.postalCode)} ${esc(a.city)}${a.country?'<br>'+esc(a.country):''}</p><hr><p>${esc(d.title)}<br>Regel ${r.lineNumber} · ${esc(r.subject)}${d.po?'<br>PO: '+esc(d.po):''}</p><p class="help">Dit is een adreslabel, geen vervoerderslabel met frankering of tracking. Kies de netwerkprinter en het juiste etiketformaat in het afdrukvenster.</p><button onclick="window.print()">Etiket afdrukken</button></body></html>`;}
 function printLabel(id){if(clientMode)return;const r=db.requests.find(r=>r.id===id),d=Dossiers.get(r?.dossierId);if(!r||!d)return;try{const html=labelHtml(r,d),w=window.open('','_blank');if(!w){toast('Sta het openen van het afdrukvenster toe.');return;}w.opener=null;w.document.write(html);w.document.close();}catch(e){toast(e.message);}}
 document.addEventListener('input',e=>{if(clientMode||!e.target.matches?.('[data-directory-search]'))return;return search(e.target.closest('#dossier-header-form,#customer-browser-form,#order-copy-form,#quick-customer-form'));});
 document.addEventListener('change',e=>{if(clientMode)return;if(e.target.matches?.('[data-directory-invoice-view]')){const f=e.target.closest('form'),data=state.get(f);if(data)f.querySelector('[data-directory-billing]').innerHTML=billingHtml(data,e.target.value);}if(e.target.matches?.('[data-directory-contact]'))applyContact(e.target.closest('form'));if(e.target.name==='executionMode'&&e.target.closest('#fulfilment-form'))syncExecution(e.target.closest('form'));});
 document.addEventListener('click',async e=>{if(clientMode)return;const b=e.target.closest?.('[data-directory-pick],[data-directory-colors],[data-directory-fulfilment],[data-directory-label],[data-directory-revise]');if(!b)return;if(b.hasAttribute?.('data-directory-revise')){
  const input=b.closest('form').querySelector('[data-directory-search]');
  input.focus();input.select();return;
 }if(b.dataset.directoryPick)await pick(b.closest('form'),Number(b.dataset.directoryPick));if(b.dataset.directoryColors){try{const data=await customer(Number(b.dataset.directoryColors));showModal('Klantkleuren',colorsHtml(data.colors),'Klantgebonden inkt/PMS, snijfolie en verf/RAL. Geen automatische materiaalkoppeling.');}catch(err){toast(err.message);}}if(b.dataset.directoryFulfilment)openFulfilment(b.dataset.directoryFulfilment);if(b.dataset.directoryLabel)printLabel(b.dataset.directoryLabel);});
 document.addEventListener('submit',e=>{if(e.target.id!=='fulfilment-form')return;e.preventDefault();if(clientMode)return;try{const f=e.target,data=new FormData(f),r=db.requests.find(r=>r.id===f.dataset.lineId);if(!r)throw Error('Regel niet gevonden.');storeExecution(r,data.get('executionMode'),data.get('addressId'),state.get(f)?.addresses||[]);save();render();Dossiers.open(r.dossierId);}catch(err){toast(err.message);}});
 const browserTabs=[['company','Bedrijfsgegevens'],['contacts','Contactpersonen'],['addresses','Adresgegevens'],['billing','Factuurgegevens'],['colors','Klantkleuren'],['purchase','Inkoop artikelen']];
 function kv(items){return '<div class="kv">'+items.map(([label,value])=>`<div><span>${label}</span><strong>${esc(value===undefined||value===null||value===''?'Niet aangeleverd':value)}</strong></div>`).join('')+'</div>';}
 function financeHtml(c,b=null){const primary=b||c;if(typeof BillingFinance!=='undefined')return BillingFinance.editor(c,b)+(typeof CustomerVAT!=='undefined'?CustomerVAT.field(c,b):'');return `<section class="invoice-finance"><h3>Registratie- en bankgegevens</h3>${kv([['KvK-nummer',primary.chamberNumber],['Btw-nummer',primary.vatNumber],['IBAN',primary.iban],['Bankrekening',primary.bankAccount]])}${typeof CustomerVAT!=='undefined'?CustomerVAT.field(c,b):''}</section>`;}
 function billingHtml(data,selectedId=''){const records=data.billing||[];if(records.length){const b=records.find(r=>r.id===selectedId)||records.find(r=>r.default)||records[0];return `<h3>Factuurgegevens</h3><label><span class="label">Factuuradres kiezen (${records.length})</span><select class="field" name="invoiceViewId" data-directory-invoice-view>${records.map(r=>`<option value="${esc(r.id)}" ${r.id===b.id?'selected':''}>${esc(r.name||r.id)}${r.city?' · '+esc(r.city):''}${r.default?' · Standaard':''}${r.blocked?' · Geblokkeerd':''}</option>`).join('')}</select></label>${financeHtml(data.customer,b)}${kv([['Factuuradres-ID',b.id],['Factuurnaam',b.name],['Contactpersoon',b.contact],['Factuuradres',b.street],['Postcode',b.postalCode],['Plaats',b.city],['Land',b.country],['E-mail factuur',String(b.invoiceEmail||'').trim()||b.mailAddress],['E-mail administratie',b.administrationEmail],['CC factuur',b.invoiceCc],['Telefoon factuur',b.invoicePhone],['Telefoon administratie',b.administrationPhone],['Betalingstermijn',b.paymentDays!==undefined&&b.paymentDays!==''?b.paymentDays+' dagen':''],['Betalingswijze (bronwaarde)',b.paymentMethod],['Debiteurnummer',b.debtorNumber],['Standaardfactuuradres',b.default?'Ja':'Nee'],['Geblokkeerd',b.blocked?'Ja':'Nee']])}<p class="subtext">Bron: aparte factuurgegevens. Registratie- en bankgegevens kun je hierboven aanpassen. Er wordt niets naar Access teruggeschreven.</p>`;}const c=data.customer,a=c.invoiceAddress||{},emails=data.contacts.filter(p=>p.invoiceContact&&p.email).map(p=>p.email);return `<h3>Factuurgegevens</h3><p class="note">Geen apart factuurrecord gekoppeld. Hieronder staan de beschikbare factuurvelden uit het klantrecord.</p>${financeHtml(c)}${kv([['Factuurnaam',c.name],['Factuuradres',a.street],['Postcode',a.postalCode],['Plaats',a.city],['Land',a.country],['Factuurmail via gemarkeerde contactpersonen',emails.join(', ')],['Betalingstermijn',c.paymentDays!==undefined&&c.paymentDays!==''?c.paymentDays+' dagen':'']])}`;}
 function renderBrowser(data,f){if(typeof CustomerRecords!=='undefined'){CustomerRecords.render(f,data);return;}const c=data.customer;f.querySelector('[data-directory-overview]').innerHTML=`<p class="subtext"><strong>${esc(c.name)} · ${c.number}</strong> — ${data.contacts.length} contactpersonen · ${data.addresses.length} adressen · ${data.colors.length} klantkleuren</p>`;f.querySelector('[data-directory-company]').innerHTML='<h3>Bedrijfsgegevens</h3>'+kv([['Relatienummer',c.number],['Bedrijfsnaam',c.name],['Bedrijfstelefoon',c.phone],['Mobiel',c.mobile],['Bedrijfs-e-mail',c.email]]);f.querySelector('[data-directory-addresses]').innerHTML='<h3>Adresgegevens</h3><p class="subtext">Locatie- en verzendadressen van deze klant. Kies bij een aanvraagregel bewust het juiste uitvoeringsadres.</p>'+ (data.addresses.map(a=>`<section class="box"><strong>${esc(a.name||c.name)}${a.default?' · Standaardadres':''}</strong>${kv([['Adresnummer',a.id],['Adres',a.street],['Postcode',a.postalCode],['Plaats',a.city],['Land',a.country],['Contactpersoon',a.contact],['Telefoon',a.phone],['Mobiel',a.mobile],['E-mail',a.email]])}</section>`).join('')||'<p>Geen extra adressen in deze export.</p>');f.querySelector('[data-directory-billing]').innerHTML=billingHtml(data);f.querySelector('[data-directory-colors]').innerHTML='<h3>Klantkleuren</h3><p class="subtext">Inkt/PMS, snijfolie en verf/RAL; meerdere soorten per kleurvermelding zijn mogelijk.</p>'+colorsHtml(data.colors);}
 function switchTab(f,key,{preserveChanges=false}={}){if(!preserveChanges&&typeof CustomerRecords!=='undefined'&&!CustomerRecords.allowLeave(f.querySelector('[data-directory-panel]:not([hidden])')||f))return false;if(!browserTabs.some(([id])=>id===key)||key==='purchase'&&f.querySelector('[data-directory-tab="purchase"]')?.hidden)return false;f.querySelectorAll('[data-directory-tab]').forEach(b=>{const selected=b.dataset.directoryTab===key;b.setAttribute('aria-selected',String(selected));b.tabIndex=selected?0:-1;b.classList.toggle('active',selected);});f.querySelectorAll('[data-directory-panel]').forEach(p=>p.hidden=p.dataset.directoryPanel!==key);return true;}
 function page({embedded=false}={}){
  if(clientMode)return '<div class="empty">Alleen beschikbaar in de interne omgeving.</div>';
  const heading=`<section class="heading"><div><h1>Relatiegegevens</h1><p>De vertrouwde klantindeling, met gegevens per onderwerp.</p></div></section>`;
  const customer=embedded?'<div data-directory-results aria-live="polite"></div><div data-directory-overview></div>':`
   <div class="directory-customer-row">
    <label><span class="label">Relatienummer</span><input class="field" name="customerNumber" readonly></label>
    <div class="directory-customer-search">
     <div class="directory-search-caption">
      <div class="directory-search-controls">
       <label class="label" for="directory-customer-search-input">Klant zoeken</label>
       <label class="calc-check directory-inactive-filter"><input type="checkbox" data-directory-include-inactive><span>Ook inactieve klanten zoeken</span></label>
      </div>
      <span class="subtext" id="directory-customer-help">Typ minimaal 2 tekens voor een naam of zoek op nummer.</span>
     </div>
     <div class="directory-combobox">
      <input id="directory-customer-search-input" class="field" name="client" data-directory-search data-directory-combobox autocomplete="off"
       role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="directory-customer-options"
       placeholder="Zoek op naam, relatie-, debiteur- of crediteurnummer" aria-describedby="directory-customer-help">
      <ul id="directory-customer-options" class="directory-customer-options" data-directory-listbox role="listbox" aria-label="Gevonden klanten" hidden></ul>
     </div>
    </div>
    <div class="directory-results" data-directory-results aria-live="polite"></div>
    <button type="button" class="btn" data-directory-add-customer data-add-action>+ Relatie toevoegen</button>
   </div>
   <div class="directory-relation-header"><dl class="directory-relation-roles" data-directory-roles aria-label="Rollen en nummers" hidden></dl>
   <div class="directory-role-actions" data-directory-role-actions hidden></div></div>
   <div data-directory-overview hidden></div>`;
  return `${embedded?'':heading}<section class="box"><form id="customer-browser-form"${embedded?'':' class="directory-customer-page"'}>${customer}${embedded?'':'<div class="directory-tab-frame">'}<div class="tabs directory-tabs" role="tablist" aria-label="Klantgegevens per onderwerp">${browserTabs.filter(([id])=>!embedded||id!=='purchase').map(([id,label],i)=>`<button class="${i===0?'active':''}" id="directory-tab-${id}" type="button" role="tab" data-directory-tab="${id}" ${id==='purchase'?'hidden':''} aria-selected="${i===0}" tabindex="${i===0?0:-1}" aria-controls="directory-panel-${id}">${label}${['contacts','addresses','billing'].includes(id)?` <span class="directory-tab-count" data-directory-count="${id}">0</span>`:''}</button>`).join('')}</div>${browserTabs.filter(([id])=>!embedded||id!=='purchase').map(([id])=>`<section class="directory-tab-panel" role="tabpanel" id="directory-panel-${id}" aria-labelledby="directory-tab-${id}" data-directory-panel="${id}" tabindex="0" ${id==='company'?'':'hidden'}>${id==='contacts'?contactFields(true):`<div data-directory-${id}><p class="subtext">Selecteer een klant.</p></div>`}</section>`).join('')}${embedded?'':'</div>'}</form></section>`;
 }
 let registration;
 function openRegistration(form,{name='',resume,existing}={}){
  if(typeof CustomerRecords!=='undefined'&&!CustomerRecords.allowLeave(form))return;
  const sourceId='direct-customer:'+crypto.randomUUID();
  registration={form,sourceId,resume,existing};
  const field=(name,label,{type='text',value='',required=false}={})=>`<label><span class="label">${label}</span><input class="field" name="${name}" type="${type}" value="${esc(value)}" maxlength="500" ${required?'required':''}></label>`;
  showModal('Relatie toevoegen',`<form id="directory-add-customer-form">
   <div class="form-grid">
    ${field('name','Naam relatie',{value:name,required:true})}
    ${field('phone','Telefoon',{type:'tel'})}
    ${field('email','E-mail',{type:'email'})}
    ${field('street','Adres en huisnummer')}
    ${field('postalCode','Postcode')}
    ${field('city','Plaats')}
    ${field('country','Land',{value:'Nederland'})}
   </div>
   ${typeof CustomerRecords!=='undefined'?CustomerRecords.relationRoleFields(undefined,undefined,{registration:true}):''}
   <p class="note" data-directory-registration-error hidden role="alert"></p>
   <div class="actions"><button type="submit" class="btn primary" data-save-action>Relatie opslaan</button><button type="button" class="btn" ${resume?'data-directory-registration-back':'data-action="close"'}>Annuleren</button></div>
  </form>`, 'Het Werkportaal kent het relatienummer toe.');
  if(resume&&typeof drawerBack!=='undefined')drawerBack=backFromRegistration;
 }
 function backFromRegistration(){
  if(!registration?.resume||registration.busy)return;
  const {resume}=registration;
  registration=null;
  resume();
 }
 function registerMissingCustomer(button){
  const form=button.closest('#dossier-header-form');
  const name=unmatched.get(form);
  if(!name||name!==form.querySelector('[data-directory-search]').value.trim())return;
  const existing=Object.fromEntries(new FormData(form));
  const resume=()=>{
   showModal('Klantcalculatie','<div data-directory-resume></div>');
   document.querySelector('[data-directory-resume]').replaceWith(form);
  };
  openRegistration(form,{name,resume,existing});
 }
 document.addEventListener('click',e=>{
  if(clientMode)return;
  const button=e.target.closest?.('[data-directory-add-customer],[data-directory-create-missing],[data-directory-registration-back]');
  if(!button)return;
  if(button.hasAttribute?.('data-directory-create-missing')&&!button.hidden)registerMissingCustomer(button);
  else if(button.hasAttribute?.('data-directory-registration-back'))backFromRegistration();
  else if('directoryAddCustomer' in button.dataset)openRegistration(button.closest('#customer-browser-form'));
 });
 document.addEventListener('submit',async e=>{
  const editor=e.target;
  if(editor.id!=='directory-add-customer-form')return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if(clientMode||!registration)return;
  const active=registration,{form,sourceId,resume,existing}=active,button=editor.querySelector('[type=submit]'),error=editor.querySelector('[data-directory-registration-error]');
  if(button.disabled)return;
  button.disabled=true;
  active.busy=true;
  error.hidden=true;
  try{
   const values=Object.fromEntries([...new FormData(editor)].map(([name,value])=>[name,value.trim()]));
   if(!values.name)throw Error('Vul de naam van de relatie in.');
   if(typeof CustomerRecords!=='undefined')Object.assign(values,CustomerRecords.readRelationRoleFields(editor,{registration:true}));
   const response=await fetch('/api/prospects/register',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({sourceId,values})});
   const data=await response.json();
   if(!response.ok||!data.customer?.number)throw Error(data?.error||'De klant kon niet worden opgeslagen.');
   cache.set(data.customer.number,Promise.resolve(data));
   if(typeof CloudStorage!=='undefined')await CloudStorage.adoptCustomer(data.workspaceRecords);
   if(registration?.sourceId===sourceId&&editor.isConnected){
    registration=null;
    if(resume)resume();
    else closeModal();
    if(form.isConnected)await pick(form,data.customer.number,{existing});
   }
   toast('Relatie '+data.customer.number+' opgeslagen.');
  }catch(err){
   error.textContent=err.message;
   error.hidden=false;
  }finally{active.busy=false;button.disabled=false;}
 },true);
 document.addEventListener('change',e=>{
  if(clientMode||!e.target.matches?.('[data-directory-include-inactive]'))return;
  const form=e.target.closest('#customer-browser-form');
  if(form&&!state.has(form)&&searchableCustomerQuery(form.querySelector('[data-directory-search]').value.trim(),true))search(form);
 });
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-directory-tab]');if(b&&!clientMode)switchTab(b.closest('form'),b.dataset.directoryTab);});
 document.addEventListener('click',e=>{
  const button=e.target.closest?.('[data-directory-role-toggle]');
  if(!button?.dataset.directoryRoleToggle||clientMode||typeof CustomerRecords==='undefined')return;
  const form=button.closest('#customer-browser-form'),role=button.dataset.directoryRoleToggle;
  if(CustomerRecords.toggleRelationRole(form,role))form.querySelector('[data-directory-role-toggle="'+role+'"]')?.focus();
 });
 document.addEventListener('keydown',e=>{
  const button=e.target.closest?.('[data-directory-tab]');
  if(!button||clientMode||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const form=button.closest('form'),tabs=[...form.querySelectorAll('[data-directory-tab]:not([hidden])')];
  const i=tabs.indexOf(button),last=tabs.length-1;
  const next=tabs[e.key==='Home'?0:e.key==='End'?last:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length];
  if(switchTab(form,next.dataset.directoryTab))next.focus();
 });
 function refreshVat(){
  const f=document.querySelector('#customer-browser-form'),loaded=f&&state.get(f);
  if(!loaded)return;
  const data=typeof CustomerRecords!=='undefined'?CustomerRecords.apply(loaded):loaded;
  const picker=f.querySelector('[data-record-select="billing"]')||f.querySelector('[data-directory-invoice-view]');
  const container=f.querySelector('[data-directory-billing]'),vatNode=container?.querySelector?.('.customer-vat-field');
  if(vatNode&&typeof CustomerVAT!=='undefined'){
   const id=picker?.value||container.querySelector('[data-record-editor]')?.dataset.billingId||'';
   const billing=id?(data.billing||[]).find(b=>String(b.id)===id)||{id,customerNumber:data.customer.number}:null;
   vatNode.outerHTML=CustomerVAT.field(data.customer,billing);
   return;
  }
  container.innerHTML=billingHtml(data,picker?.value||'');
 }
 return {refreshRelationRoles:renderRelationRoles,remember:data=>cache.set(Number(data.customer.number),Promise.resolve(structuredClone(data))),refreshVat,prefill:pick,page,financeHtml,billingHtml,switchTab,customerFields,contactFields,invoiceField,enrich,requireHeader,summary,controls,fulfilment,colorsHtml,storeExecution,labelHtml,addressText,customer,lookup,addressChoices:choices};
})();
