// Per-tab customer maintenance in this browser; source exports are not changed.
const CustomerRecords=(()=>{
 const companyIdentity=[['name','Bedrijfsnaam','required']];
 const roleDefinitions=[['Debtor','Debiteur','Debiteurnummer'],['Creditor','Crediteur','Crediteurnummer']];
 const roleKey=(kind,field)=>'relation'+kind+field;
 function roleValues(roles={},values={}){
  const imported={Debtor:roles.debtorNumbers?.[0]||'',Creditor:roles.creditorNumber||''};
  return roleDefinitions.map(([kind,label,numberLabel])=>{
   const number=values[roleKey(kind,'Number')]??imported[kind];
   return {kind,label,numberLabel,number,enabled:values[roleKey(kind,'Enabled')]??(!!number||kind==='Creditor'&&roles.supplier===true)};
  });
 }
 function relationRoles(roles,values){
  const [debtor,creditor]=roleValues(roles,values);
  return {...roles,
   debtorNumbers:debtor.enabled?[...new Set([debtor.number,...(roles?.debtorNumbers||[]).slice(1)].filter(Boolean))]:[],
   creditorNumber:creditor.enabled?creditor.number:'',supplier:creditor.enabled
  };
 }
 const roleActionText=(label,enabled)=>label+(enabled?' uit':' aan');
 function relationRoleFields(roles,values,{registration=false}={}){
  const attribute=registration?'name':'data-record-field';
  const extraDebtors=(roles?.debtorNumbers||[]).slice(1);
  return `<fieldset class="directory-role-editor"><legend>Relatierollen</legend><div class="directory-role-fields ${registration?'':'directory-role-inline'}">
   ${registration?'':`<label class="directory-role-number"><span class="label">Relatienummer</span><input class="field directory-role-value" value="${esc(values.number)}" readonly></label>`}
   ${roleValues(roles,values).map(({kind,label,numberLabel,number,enabled})=>{
    const actionLabel=kind==='Creditor'?'Leverancier':label;
    const otherNumbers=extraDebtors.filter(item=>item!==number);
    const toggle=`<input type="checkbox" ${attribute}="${roleKey(kind,'Enabled')}" data-relation-role-toggle ${enabled?'checked':''} ${registration?'':'hidden'}>`;
    const fieldId='directory-role-value-'+kind.toLowerCase();
    const input=`<input class="field directory-role-value" id="${fieldId}" ${attribute}="${roleKey(kind,'Number')}" value="${esc(number)}" inputmode="numeric" maxlength="30" ${!registration&&!enabled?'readonly':''}>`;
    if(registration)return `<div data-relation-role><label class="calc-check">${toggle} ${label}</label>
      <label data-relation-role-number ${enabled?'':'hidden'}><span class="label">${numberLabel}</span>${input}</label></div>`;
    return `<div data-relation-role><div class="directory-role-caption"><label class="label" for="${fieldId}">${numberLabel}</label>
      <span class="subtext">${label}: <strong data-relation-role-status>${enabled?'Ja':'Nee'}</strong></span></div>
     <div class="directory-role-controls">${toggle}${input}
      <button type="button" class="btn small" data-role-action="${kind}" data-role-action-label="${actionLabel}">${roleActionText(actionLabel,enabled)}</button>
     </div>
     ${kind==='Debtor'&&extraDebtors.length?`<p class="subtext directory-role-note" data-role-extra ${enabled&&otherNumbers.length?'':'hidden'}>Overige debiteurnummers: <span data-extra-debtors>${otherNumbers.map(esc).join(', ')}</span></p>`:''}
    </div>`;
   }).join('')}
   ${!registration&&typeof LeaseCompanies!=='undefined'?LeaseCompanies.relationFlag(values.number):''}
  </div></fieldset>`;
 }
 function readRelationRoleFields(container,{registration=false,importedSupplier=false}={}){
  const attribute=registration?'name':'data-record-field',values={};
  for(const [kind,,numberLabel] of roleDefinitions){
   const enabled=container.querySelector(`[${attribute}="${roleKey(kind,'Enabled')}"]`)?.checked===true;
   const number=container.querySelector(`[${attribute}="${roleKey(kind,'Number')}"]`)?.value.trim()||'';
   if((number||enabled&&(kind!=='Creditor'||!importedSupplier))&&(!/^\d{1,30}$/.test(number)||!/[1-9]/.test(number)))throw Error('Vul een geldig '+numberLabel.toLowerCase()+' in.');
   values[roleKey(kind,'Enabled')]=enabled;
   values[roleKey(kind,'Number')]=number;
  }
  return values;
 }
 function syncRoleNumber(toggle){
  if(!toggle.matches?.('[data-relation-role-toggle]'))return;
  const role=toggle.closest('[data-relation-role]');
  const registrationNumber=role.querySelector('[data-relation-role-number]');
  if(registrationNumber)registrationNumber.hidden=!toggle.checked;
  const button=role.querySelector('[data-role-action]');
  if(button?.dataset?.roleActionLabel){
   button.textContent=roleActionText(button.dataset.roleActionLabel,toggle.checked);
   const status=role.querySelector('[data-relation-role-status]');
   if(status)status.textContent=toggle.checked?'Ja':'Nee';
   role.querySelector('.directory-role-value').readOnly=!toggle.checked;
   const extra=role.querySelector('[data-role-extra]');
   if(extra)extra.hidden=!toggle.checked||!extra.querySelector('span').textContent;
  }
 }
 const companyContact=[['phone','Bedrijfstelefoon'],['email','Bedrijfs-e-mail','email']];
 const companyMail=[['ccEmail','CC-mail','email'],['ccEmailByDefault','Standaard in CC bij klantmails','check']];
 const companySettings=[['poRequired','PO nodig','check'],['printDiscountEnabled','Staffelkorting drukwerk','check'],['printFixedMarkup','Opslag met staffelkorting (%)','percent']];
 const companyTiers=[1,2,3].map(tier=>[
  ['printLimit'+tier,'Korting schijf '+tier+' t/m (€)','amount'],
  ['printDiscount'+tier,'Korting schijf '+tier+' (%)','percent']
 ]);
 companyTiers.push([['printDiscount4','Korting boven hoogste schijf (%)','percent']]);
 const contactRows=[
  [['name','Naam contactpersoon','required'],['default','Standaardcontact','check']],
  [['email','E-mail','email'],['role','Functie']],
  [['phone','Werktelefoon'],['mobile','Mobiel'],['invoiceContact','Factuurcontact','check']]
 ];
 const addressFields=[['street','Adres en huisnummer'],['postalCode','Postcode'],['city','Plaats'],['country','Land']];
 const addressIdentity=[['name','Bedrijf / locatie','required'],['contact','Contactpersoon ter plaatse']];
 const addressContact=[['phone','Telefoon'],['email','E-mail','email'],['default','Standaardadres','check']];
 const companyAddressId='company-address';
 const billingIdentity=[['name','Factuurnaam','required'],['contact','Contactpersoon']];
 const billingAddress=[['street','Factuuradres en huisnummer'],...addressFields.slice(1)];
 const billingEmails=[['invoiceEmail','E-mail factuur','email'],['administrationEmail','E-mail administratie','email'],['invoiceCc','CC e-mail']];
 const billingDetails=[['invoicePhone','Telefoon factuur'],['administrationPhone','Telefoon administratie'] ];
 const paymentTerm=[['paymentDays','Betalingstermijn (dagen)','number']];
 const schemas={
  company:[...companyIdentity,...companyContact,...companyMail,...companySettings,...companyTiers.flat()],
  companyAddress:addressFields,contacts:contactRows.flat(),addresses:[...addressIdentity,...addressFields,...addressContact],colors:[['code','Kleurcode / waarde','required'],['description','Omschrijving'],['notes','Opmerking'],['ink','PMS / inkt','check'],['foil','Snijfolie','check'],['paint','Verf / RAL','check']],billing:[...billingIdentity,...billingAddress,...billingEmails,...billingDetails,...paymentTerm]};
 const labels={company:'Bedrijfsgegevens',companyAddress:'Bedrijfsadres',contacts:'Contactpersonen',addresses:'Adressen',colors:'Kleuren',billing:'Factuurgegevens'},panels=new Map(),forms=new WeakMap();
 const database=()=>{try{return db;}catch{try{return JSON.parse(localStorage.getItem('dse-prototype-v1')||'{}');}catch{return {};}}};
 const scope=(number,kind,id)=>Number(number)+':'+kind+':'+String(id||'default');
 function apply(data){
  const result=structuredClone(data),n=Number(result.customer.number),saved=database().customerRecords||{};
  Object.assign(result.customer,saved[scope(n,'company')]?.values||{});
  if(result.customer.primaryAddressHidden)for(const [name] of addressFields)result.customer[name]='';
  for(const kind of ['contacts','addresses','colors','billing']){
   result[kind]??=[];
   const entries=Object.values(saved).filter(v=>v.customerNumber===n&&v.kind===kind);
   const removed=new Set(entries.filter(entry=>entry.deleted).map(entry=>entry.id));
   result[kind]=result[kind].filter(row=>!removed.has(String(row.id)));
   if(kind==='billing'&&removed.has(''))delete result.customer.invoiceAddress;
   for(const entry of entries){
    if(entry.deleted)continue;
    let row=result[kind].find(x=>String(x.id)===entry.id);
    if(!row&&kind==='billing'&&!entry.id&&!result.billing.length){
     result.customer.invoiceAddress={...result.customer.invoiceAddress,...entry.values};
     continue;
    }
    if(!row&&entry.created){row={id:entry.id,customerNumber:n};result[kind].push(row);}
    if(row)Object.assign(row,entry.values);
   }
  }
  return result;
 }
 function poRequired(number,fallback=false){const values=database().customerRecords?.[scope(number,'company')]?.values;return values&&Object.prototype.hasOwnProperty.call(values,'poRequired')?values.poRequired===true:fallback===true;}
 const validCc=value=>value.length<=254&&/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(value);
 function mailCc(number,to='',data=database()){
  const record=data.customerRecords?.[scope(number,'company')];
  if(record?.deleted||record?.values?.ccEmailByDefault!==true)return '';
  const cc=String(record.values.ccEmail||'').trim();
  return validCc(cc)&&cc.toLowerCase()!==String(to).trim().toLowerCase()?cc:'';
 }
 const isCompany=kind=>kind==='company'||kind==='companyAddress';
 const source=(data,kind,id)=>isCompany(kind)?data.customer:kind==='billing'&&!(data.billing||[]).length?{id:'',customerNumber:data.customer.number,name:data.customer.name,paymentDays:data.customer.paymentDays,...data.customer.invoiceAddress}:((data[kind]||[]).find(x=>String(x.id)===String(id))||(data[kind]||[]).find(x=>x.default)||(data[kind]||[])[0]);
 function fields(record,entries){return entries.map(([name,label,type])=>type==='check'?`<label class="calc-check"><input type="checkbox" data-record-field="${name}" ${record[name]?'checked':''}> ${label}</label>`:`<label><span class="label">${label}${type==='required'?' *':''}</span><input class="field" data-record-field="${name}" value="${esc(record[name]??'')}" ${type==='email'?'type="email"':type==='number'?'inputmode="numeric"':''} maxlength="500"></label>`).join('');}
 function companyFields(record,roles){
  const row=entries=>`<div class="customer-company-row">${fields(record,entries)}</div>`;
  return `<div class="customer-company-fields">
   ${fields(record,companyIdentity)}
   ${relationRoleFields(roles,record)}
   <div class="customer-company-row customer-company-contact">
    ${fields(record,companyContact)}
    <div class="customer-company-cc">
     <div class="customer-company-cc-caption">
      <label class="label" for="customer-company-cc-email">CC-mail</label>
      <label class="calc-check" title="Standaard in CC bij klantmails">
       <input type="checkbox" data-record-field="ccEmailByDefault" aria-label="Standaard in CC bij klantmails" ${record.ccEmailByDefault?'checked':''}> Standaard
      </label>
     </div>
     <input class="field" id="customer-company-cc-email" type="email" data-record-field="ccEmail" maxlength="254" value="${esc(record.ccEmail??'')}">
    </div>
   </div>
   <div class="customer-company-settings">${fields(record,companySettings)}</div>
   <fieldset class="customer-discount-tiers">
    <legend>Kortingsschijven drukwerk</legend>
    <p class="subtext">Zonder staffelkorting geldt standaard 40% opslag op inkoop.</p>
    ${companyTiers.map(row).join('')}
   </fieldset>
  </div>`;
 }
 function hasAddress(record){return !!(record?.street||record?.postalCode||record?.city);}
 function updateCounts(form,data){
  const counts={
   contacts:data?.contacts?.length||0,
   addresses:(data?.addresses?.length||0)+Number(hasAddress(data?.customer)),
   billing:data?.billing?.length||Number(hasAddress(data?.customer?.invoiceAddress))
  };
  for(const [kind,count] of Object.entries(counts)){
   const badge=form.querySelector('[data-directory-count="'+kind+'"]');
   if(badge)badge.textContent=count;
  }
 }
 const pickerLabels={billing:'Factuuradres kiezen',addresses:'Adres kiezen',contacts:'Contactpersoon kiezen'};
 const addLabels={contacts:'Contactpersoon toevoegen',addresses:'Adres toevoegen',billing:'Factuuradres toevoegen',colors:'Toevoegen'};
 function addButton(kind){
  return `<button type="button" class="btn" data-record-add="${kind}" data-add-action>+ ${addLabels[kind]}</button>`;
 }
 function editorHeading(kind,created){
  const recordKind=kind==='companyAddress'?'addresses':kind;
  const title=created?({contacts:'Nieuwe contactpersoon',addresses:'Nieuw adres',billing:'Nieuw factuuradres'}[kind]||labels[kind]):labels[kind];
  if(!pickerLabels[recordKind])return '<h3>'+title+'</h3>';
  return `<header class="customer-record-heading"><h3>${title}</h3>${addButton(recordKind)}</header>`;
 }
 function recordPicker(kind,rows,recordId){
  if(!rows.length&&!pickerLabels[kind])return '';
  const options=rows.map(row=>`<option value="${esc(row.id)}" ${String(row.id)===recordId?'selected':''}>${esc(kind==='addresses'&&row.id!==companyAddressId?[row.name||row.id,row.street,row.city].filter(Boolean).join(' · '):row.name||row.code||row.description||row.id)}</option>`).join('');
  const newRecord=rows.some(row=>String(row.id)===recordId)?'':`<option value="${esc(recordId)}" selected>${recordId?'Nieuw record':'Geen records'}</option>`;
  return `<label class="customer-record-picker"><span class="label">${pickerLabels[kind]||'Kies een record'}</span><select class="field" data-record-select="${kind}" data-current-id="${esc(recordId)}" ${rows.length?'':'disabled'}>${newRecord}${options}</select></label>`;
 }
 function contactFields(record,picker){
  return `<div class="customer-contact-fields">
   <div class="customer-contact-row customer-contact-identity">${picker}${fields(record,contactRows[0])}</div>
   <div class="customer-contact-row customer-company-row">${fields(record,contactRows[1])}</div>
   <div class="customer-contact-row customer-contact-phone">${fields(record,contactRows[2])}</div>
  </div>`;
 }
 function addressEditorFields(record,picker,kind){
  return `<div class="customer-address-fields">
   ${picker}
   ${kind==='addresses'?'<div class="customer-address-identity">'+fields(record,addressIdentity)+'</div>':''}
   <div class="customer-address-line">${fields(record,addressFields)}</div>
   ${kind==='addresses'?'<div class="customer-address-contact">'+fields(record,addressContact)+'</div>':''}
  </div>`;
 }
 function billingFields(record,picker,customer,billing){
  const invoiceEmail=String(record.invoiceEmail||'').trim()||String(record.mailAddress||'').trim();
  return `<div class="customer-billing-fields">
   ${picker}
   <div class="customer-company-row">${fields(record,billingIdentity)}</div>
   <div class="customer-address-line">${fields(record,billingAddress)}</div>
   <div class="customer-billing-row">${fields({...record,invoiceEmail},billingEmails)}</div>
   <div class="customer-company-row">${fields(record,billingDetails)}</div>
   <div class="customer-billing-row customer-billing-tax">
    ${fields(record,paymentTerm)}
    ${typeof CustomerVAT!=='undefined'?CustomerVAT.field(customer,billing):''}
    ${typeof BillingFinance!=='undefined'?BillingFinance.vatNumberField(customer,billing):''}
   </div>
  </div>`;
 }
 function editor(raw,kind,id='',created=false){const data=apply(raw),n=Number(data.customer.number),record=created?{id,customerNumber:n,country:'Nederland',paymentDays:14}:source(data,kind,id);if(record&&kind==='company'&&typeof PrintPricing!=='undefined')Object.assign(record,{...PrintPricing.defaults(n),...record});if(!record)return editorHeading(kind,false)+(kind==='contacts'?'<p>Nog geen contactpersonen.</p>':'<p>Nog geen gegevens.</p>'+addButton(kind));const recordId=isCompany(kind)?'':String(record.id||''),key=scope(n,kind,recordId);panels.set(key,{data,kind,id:recordId,n,created});const rows=kind==='contacts'?[...(data.contacts||[])].sort((a,b)=>String(a.name).localeCompare(String(b.name),'nl',{sensitivity:'base'})):data[kind]||[];
 const addressPanel=kind==='addresses'||kind==='companyAddress';
 const addressRows=addressPanel?[...data.addresses,{id:companyAddressId,name:'Bedrijfsadres'}]:[];
 const pickerRows=kind==='billing'&&!rows.length&&!created&&(hasAddress(record)||record.invoiceEmail||record.mailAddress)
  ?[{id:'',name:'Standaardfactuuradres'}]:rows;
 const picker=addressPanel
  ?recordPicker('addresses',addressRows,kind==='companyAddress'?companyAddressId:recordId)
  :isCompany(kind)?'':recordPicker(kind,pickerRows,recordId);
 const removable=addressPanel||kind==='contacts'||kind==='billing';
 const canRemove=removable&&!created&&(recordId||hasAddress(record)||kind==='billing'&&(record.invoiceEmail||record.mailAddress));
 const body=addressPanel?addressEditorFields(record,picker,kind):kind==='contacts'?contactFields(record,picker)
  :kind==='billing'?billingFields(record,picker,data.customer,recordId?record:null)
  :picker+(kind==='company'?companyFields(record,data.roles):`<div class="form-grid">${fields(record,schemas[kind])}</div>`);
 return `<section data-record-editor="${esc(key)}" data-dirty="no" ${kind==='billing'?`data-billing-id="${esc(recordId)}"`:''}>${editorHeading(kind,created)}${body}${kind==='billing'&&typeof BillingFinance!=='undefined'?BillingFinance.editor(data.customer,recordId?record:null,{showSave:false}):''}<div class="note" data-record-error hidden role="alert"></div><div class="actions ${addressPanel?'customer-address-actions':''}"><button type="button" class="btn primary" data-record-save="${esc(key)}" data-save-action>Opslaan</button>${kind==='colors'?addButton(kind):''}${addressPanel?'<button type="button" class="btn" data-record-copy-to-billing>Overnemen naar Factuurgegevens</button>':''}${removable?`<button type="button" class="btn" data-record-remove ${canRemove?'':'disabled'}>× Verwijderen</button>`:''}${kind==='company'?`<button type="button" class="btn" data-customer-activity>${record.inactive?'Klant opnieuw activeren':'Klant inactief zetten'}</button><span data-customer-activity-status>${record.inactive?'Klant is inactief':''}</span>`:''}<span data-record-status role="status">${created?'Nieuw record':'Opgeslagen gegevens'}</span></div></section>`;
 }
 function render(form,raw){const data=apply(raw);forms.set(form,data);updateCounts(form,data);form.querySelector('[data-directory-overview]').innerHTML=`<p class="subtext"><strong>${esc(data.customer.name)} · ${data.customer.number}</strong></p>`;for(const kind of ['company','colors'])form.querySelector('[data-directory-'+kind+']').innerHTML=editor(data,kind);if(typeof LeaseCompanies!=='undefined')void LeaseCompanies.mountFlag(form.querySelector('[data-directory-company]'));form.querySelector('[data-directory-addresses]').innerHTML=editor(data,data.addresses.length?'addresses':'companyAddress');form.querySelector('[data-directory-panel="contacts"]').innerHTML=editor(data,'contacts');form.querySelector('[data-directory-billing]').innerHTML=editor(data,'billing');if(typeof SupplierAccess!=='undefined')SupplierAccess.render(form,data);}
 function allowLeave(form){const dirty=[...(form?.querySelectorAll?.('[data-record-editor][data-dirty="yes"]')||[])];if(!dirty.length)return true;if(typeof window==='undefined'||!window.confirm?.('Er zijn niet-opgeslagen wijzigingen. Wil je deze laten vervallen en verdergaan?'))return false;for(const panel of dirty){for(const input of panel.querySelectorAll('input')){if(input.type==='checkbox')input.checked=input.defaultChecked;else input.value=input.defaultValue;syncRoleNumber(input);syncPurchaseRemove(input);}for(const row of panel.querySelectorAll('[data-purchase-draft]'))row.remove();panel.dataset.dirty='no';const status=panel.querySelector('[data-record-status]');if(status)status.textContent='Wijzigingen vervallen';}return true;}
 function savePanel(panel,key){if(typeof clientMode!=='undefined'&&clientMode||panel.isConnected===false)return;const context=panels.get(key);if(!context)return;const {n,kind,id,created,data}=context,values={},error=panel.querySelector('[data-record-error]');try{for(const [name,label,type] of schemas[kind]){const el=panel.querySelector('[data-record-field="'+name+'"]');let value=type==='check'?el.checked:String(el.value||'').trim();if(type==='required'&&!value)throw Error('Vul '+label+' in.');if(type==='email'&&value&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error('Controleer '+label+'.');if(type==='number'){if(!/^\d+$/.test(value)||Number(value)>365)throw Error('Vul een betalingstermijn van 0 t/m 365 dagen in.');value=Number(value);}if(['percent','amount'].includes(type)){value=Number(value.replace(',','.'));if(!Number.isFinite(value)||value<0||type==='percent'&&value>100)throw Error('Controleer '+label+'.');}values[name]=value;}
 if(kind==='company'){
  Object.assign(values,readRelationRoleFields(panel,{importedSupplier:data.roles?.supplier===true}));
  const form=panel.closest('#customer-browser-form');
  const supplierEditor=form?.querySelector('[data-supplier-access]');
  if(!values.relationCreditorEnabled&&supplierEditor?.dataset.dirty==='yes'&&!allowLeave(form.querySelector('[data-directory-supplier-access]')))return;
 }
 if(kind==='billing'&&!values.invoiceEmail)values.mailAddress='';
 if(kind==='company'&&(values.ccEmail||values.ccEmailByDefault)&&!validCc(values.ccEmail))throw Error('Vul één geldig CC-mailadres in.');
 if(kind==='companyAddress')values.primaryAddressHidden=false;
 const finance=kind==='billing'&&typeof BillingFinance!=='undefined'?BillingFinance.readFields(panel):null;
 if(kind==='company'&&typeof PrintPricing!=='undefined')PrintPricing.validateCustomer(values);if(kind==='colors'&&!values.ink&&!values.foil&&!values.paint)throw Error('Kies PMS, snijfolie en/of verf.');const before=structuredClone(database().customerRecords||null),beforeFinance=structuredClone(database().billingFinance||null);db.customerRecords??={};const storageKind=isCompany(kind)?'company':kind,storageKey=scope(n,storageKind,id),previous=db.customerRecords[storageKey];
 db.customerRecords[storageKey]={...previous,customerNumber:n,kind:storageKind,id,deleted:false,created:created||!!previous?.created,values:{...previous?.values,...values},updatedAt:new Date().toISOString()};if(values.default)for(const row of data[kind]||[])if(String(row.id)!==id){const other=scope(n,kind,row.id),prior=db.customerRecords[other];db.customerRecords[other]={...prior,customerNumber:n,kind,id:String(row.id),created:prior?.created||false,values:{...prior?.values,default:false}};}
 if(finance){
  db.billingFinance??={};
  db.billingFinance['customer:'+n+':invoice:'+(id||'default')]={...finance,customerNumber:n,invoiceId:id,updatedAt:new Date().toISOString()};
 }
 let ok=false;try{ok=save()!==false;}catch{}if(!ok){if(before===null)delete db.customerRecords;else db.customerRecords=before;if(beforeFinance===null)delete db.billingFinance;else db.billingFinance=beforeFinance;throw Error('Opslaan is niet gelukt. Je invoer blijft hier staan.');}panel.dataset.dirty='no';for(const input of panel.querySelectorAll('input')){if(input.type==='checkbox')input.defaultChecked=input.checked;else input.defaultValue=input.value;}error.hidden=true;panel.querySelector('[data-record-status]').textContent='Opgeslagen';const refreshed=apply(data),form=panel.closest('#customer-browser-form');if(form){forms.set(form,refreshed);updateCounts(form,refreshed);if(kind==='company'&&typeof Directory!=='undefined')Directory.refreshPurchaseTab(form,refreshed);if(kind==='company'&&typeof SupplierAccess!=='undefined')SupplierAccess.render(form,refreshed);}panels.set(key,{...context,data:refreshed,created:false});
 if(kind==='company'){
  const extra=panel.querySelector('[data-extra-debtors]');
  if(extra){
   const numbers=(data.roles?.debtorNumbers||[]).slice(1).filter(number=>number!==values.relationDebtorNumber);
   extra.textContent=numbers.join(', ');
   extra.parentElement.hidden=!values.relationDebtorEnabled||!numbers.length;
  }
 }
 if(kind==='addresses'){
  const picker=panel.querySelector('[data-record-select="addresses"]');
  const selected=picker?.selectedOptions?.[0];
  if(selected)selected.textContent=[values.name,values.street,values.city].filter(Boolean).join(' · ');
 }
 if(['billing','addresses','contacts'].includes(kind)&&created&&panel.parentElement){
  const container=panel.parentElement;
  panel.outerHTML=editor(refreshed,kind,id);
  container.querySelector('[data-record-status]').textContent='Opgeslagen';
 }
 toast(labels[kind]+' opgeslagen.');}catch(e){error.hidden=false;error.textContent=e.message;}}
 function updateDirty(input){
  if(!input.matches?.('input'))return;
  const panel=input.closest('[data-record-editor]');
  if(!panel)return;
  const dirty=[...panel.querySelectorAll('input')].some(field=>!field.matches?.('[data-purchase-article-filter],[data-purchase-article-new],[data-lease-role]')&&(field.type==='checkbox'
   ?field.checked!==field.defaultChecked
   :field.value!==field.defaultValue));
  const state=dirty?'yes':'no';
  if(panel.dataset.dirty===state)return;
  panel.dataset.dirty=state;
  panel.querySelector('[data-record-status]').textContent=dirty?'Niet opgeslagen':'Opgeslagen gegevens';
 }
 document.addEventListener('input',e=>updateDirty(e.target));
 document.addEventListener('change',e=>{if(typeof clientMode!=='undefined'&&clientMode)return;const kind=e.target.dataset?.recordSelect;if(!kind){syncRoleNumber(e.target);updateDirty(e.target);return;}const form=e.target.closest('#customer-browser-form');if(!allowLeave(form)){e.target.value=e.target.dataset.currentId;return;}const panel=e.target.closest('[data-record-editor]'),data=forms.get(form);if(data)panel.outerHTML=kind==='addresses'&&e.target.value===companyAddressId?editor(data,'companyAddress'):editor(data,kind,e.target.value);});
 function purchaseArticleRow(id,name,{checked=false,duplicate=false,draft=false}={}){
  return `<div data-purchase-article ${draft?'data-purchase-draft':''}>
   <label class="calc-check"><input type="checkbox" data-purchase-type value="${esc(id)}" ${checked&&!draft?'checked':''}>
    <span data-purchase-article-name>${esc(name)}</span>${duplicate?' · '+esc(id):''}
   </label>
   <button type="button" class="directory-purchase-remove" data-purchase-remove aria-label="${esc(name)} loskoppelen" ${checked?'':'hidden'}>×</button>
  </div>`;
 }
 function syncPurchaseRemove(input){
  if(!input.matches?.('[data-purchase-type]'))return;
  input.closest('[data-purchase-article]').querySelector('[data-purchase-remove]').hidden=!input.checked;
 }
 function filterPurchaseArticles(panel){
  const filter=panel.querySelector('[data-purchase-article-filter]').value.trim().toLocaleLowerCase('nl');
  for(const row of panel.querySelectorAll('[data-purchase-article]'))
   row.hidden=!row.querySelector('[data-purchase-article-name]').textContent.toLocaleLowerCase('nl').includes(filter);
 }
 function addPurchaseArticle(panel){
  const input=panel.querySelector('[data-purchase-article-new]');
  const name=input.value.trim();
  if(!name){recordError(panel,'Vul de naam van het inkoopartikel in.');input.focus();return;}
  const existing=[...panel.querySelectorAll('[data-purchase-article-name]')].filter(item=>item.textContent.toLocaleLowerCase('nl')===name.toLocaleLowerCase('nl'));
  if(existing.length>1){recordError(panel,'Deze naam komt meer dan eenmaal voor. Selecteer de juiste soort in de lijst.');return;}
  if(!existing.length){
   const list=panel.querySelector('.directory-purchase-articles'),id='custom:'+crypto.randomUUID();
   list.insertAdjacentHTML('beforeend',purchaseArticleRow(id,name,{checked:true,draft:true}));
  }
  const row=existing[0]?.closest('[data-purchase-article]')||panel.querySelector('[data-purchase-article]:last-child');
  const check=row.querySelector('[data-purchase-type]');
  check.checked=true;
  syncPurchaseRemove(check);
  input.value='';
  panel.querySelector('[data-record-error]').hidden=true;
  panel.querySelector('[data-purchase-article-filter]').value='';
  filterPurchaseArticles(panel);
  updateDirty(check);
  check.focus();
 }
 function renderPurchasePanel(form,data,active){
  const area=form.querySelector('[data-directory-purchase]');
  if(!area)return;
  if(!active||typeof WorkThirdPartySuppliers==='undefined'){area.innerHTML='';return;}
  if(area.querySelector('[data-dirty="yes"]'))return;
  const {categories,articleTypes}=WorkThirdPartySuppliers.settings(data.customer.number,data.customer);
  const articles=WorkThirdPartySuppliers.articleTypes(database().customerRecords).sort((a,b)=>a[1].localeCompare(b[1],'nl'));
  const counts=new Map();
  for(const [,name] of articles)counts.set(name,(counts.get(name)||0)+1);
  area.innerHTML=`<section data-record-editor data-dirty="no">
   <fieldset class="directory-role-editor"><legend>Hoofdindeling</legend><div class="directory-role-fields">
    ${WorkThirdPartySuppliers.categories.map(category=>`<label class="calc-check"><input type="checkbox" data-purchase-category value="${esc(category)}" ${categories.includes(category)?'checked':''}> ${esc(category)}</label>`).join('')}
   </div></fieldset>
   <div class="directory-purchase-tools"><label class="directory-purchase-search"><span class="label">Inkoopartikel zoeken</span><input class="field" data-purchase-article-filter></label>
   <div class="directory-purchase-add"><label><span class="label">Nieuw inkoopartikel</span><input class="field" maxlength="160" data-purchase-article-new></label>
    <button type="button" class="btn small" data-purchase-add>Artikel toevoegen</button>
   </div></div>
   <fieldset class="directory-purchase-articles"><legend>Inkoopartikelen</legend>
    ${articles.map(([id,label])=>purchaseArticleRow(id,label,{checked:articleTypes.some(type=>String(type)===String(id)),duplicate:counts.get(label)>1})).join('')}
   </fieldset>
   <p class="note" data-record-error role="alert" hidden></p>
   <div class="actions"><button type="button" class="btn primary" data-purchase-save data-save-action>Opslaan</button><span data-record-status role="status">Opgeslagen gegevens</span></div>
  </section>`;
 }
 function savePurchase(panel,form){
  const data=forms.get(form);
  if(!data||!relationRoles(data.roles,apply(data).customer).supplier)return;
  const n=Number(data.customer.number),key=scope(n,'company'),previous=database().customerRecords?.[key];
  const purchaseCategories=[...panel.querySelectorAll('[data-purchase-category]:checked')].map(input=>input.value);
  const selected=[...panel.querySelectorAll('[data-purchase-type]:checked')];
  const purchaseArticleTypes=selected.map(input=>/^\d+$/.test(input.value)?Number(input.value):input.value);
  const added=selected.filter(input=>input.closest?.('[data-purchase-draft]')).map(input=>({
   id:input.value,name:input.closest('[data-purchase-article]').querySelector('[data-purchase-article-name]').textContent
  }));
  const purchaseCustomArticles=[...(previous?.values?.purchaseCustomArticles||[]),...added];
  if(!writeRecord(key,{...previous,customerNumber:n,kind:'company',id:'',values:{name:data.customer.name,...previous?.values,purchaseCategories,purchaseArticleTypes,purchaseCustomArticles}})){
   recordError(panel,'Opslaan van de inkoopartikelen is niet gelukt.');
   return;
  }
  for(const row of panel.querySelectorAll('[data-purchase-draft]')){
   if(row.querySelector('[data-purchase-type]').checked)row.removeAttribute('data-purchase-draft');
   else row.remove();
  }
  for(const input of panel.querySelectorAll('input[type="checkbox"]'))input.defaultChecked=input.checked;
  panel.dataset.dirty='no';
  panel.querySelector('[data-record-error]').hidden=true;
  panel.querySelector('[data-record-status]').textContent='Opgeslagen';
  forms.set(form,apply(data));
 }
 function toggleRelationRole(panel,kind){
  if(!panel||!roleDefinitions.some(([role])=>role===kind))return;
  const toggle=panel.querySelector('[data-record-field="'+roleKey(kind,'Enabled')+'"]');
  const input=panel.querySelector('[data-record-field="'+roleKey(kind,'Number')+'"]');
  const dirty=panel.dataset.dirty==='yes';
  toggle.checked=!toggle.checked;
  syncRoleNumber(toggle);
  updateDirty(toggle);
  const importedSupplier=kind==='Creditor'&&panels.get(panel.dataset.recordEditor)?.data.roles?.supplier===true;
  if(toggle.checked&&!input.value.trim()&&!importedSupplier){input.focus();return;}
  if(dirty){panel.querySelector('[data-record-save]').focus();return;}
  savePanel(panel,panel.dataset.recordEditor);
 }
 document.addEventListener('click',e=>{
  if(typeof clientMode!=='undefined'&&clientMode)return;
  const button=e.target.closest?.('[data-role-action],[data-purchase-save],[data-purchase-add],[data-purchase-remove]');
  if(button?.dataset?.roleAction)toggleRelationRole(button.closest('[data-record-editor]'),button.dataset.roleAction);
  else if(button?.hasAttribute?.('data-purchase-save'))savePurchase(button.closest('[data-record-editor]'),button.closest('#customer-browser-form'));
  else if(button?.hasAttribute?.('data-purchase-add'))addPurchaseArticle(button.closest('[data-record-editor]'));
  else if(button?.hasAttribute?.('data-purchase-remove')){
   const input=button.closest('[data-purchase-article]').querySelector('[data-purchase-type]');
   input.checked=false;
   syncPurchaseRemove(input);
   updateDirty(input);
   input.focus();
  }
 });
 document.addEventListener('input',e=>{
  const field=e.target;
  syncPurchaseRemove(field);
  if(field.matches?.('[data-purchase-article-filter]'))filterPurchaseArticles(field.closest('[data-record-editor]'));
 });
 document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||!e.target.matches?.('[data-purchase-article-new]'))return;
  e.preventDefault();
  addPurchaseArticle(e.target.closest('[data-record-editor]'));
 });
 function copyToBilling(panel,form){
  const context=panels.get(panel.dataset.recordEditor);
  const billing=form.querySelector('[data-directory-billing] [data-record-editor]');
  if(!context||!billing||!allowLeave(billing.parentElement))return;
  const customer=apply(context.data).customer;
  const read=name=>panel.querySelector('[data-record-field="'+name+'"]')?.value.trim();
  const address=Object.fromEntries(addressFields.map(([name])=>[name,read(name)]));
  if(!hasAddress(address)){
   const error=panel.querySelector('[data-record-error]');
   error.textContent='Vul eerst een adres in om over te nemen.';
   error.hidden=false;
   return;
  }
  panel.querySelector('[data-record-error]').hidden=true;
  const values={
   name:read('name')||customer.name,
   contact:read('contact'),
   invoicePhone:read('phone')|| (context.kind==='companyAddress'?customer.phone:undefined),
   invoiceEmail:read('email')|| (context.kind==='companyAddress'?customer.email:undefined)
  };
  for(const [name,value] of Object.entries({...values,...address})){
   if(value===undefined||value===''&&!Object.hasOwn(address,name))continue;
   const input=billing.querySelector('[data-record-field="'+name+'"]');
   input.value=value;
   updateDirty(input);
  }
  Directory.switchTab(form,'billing',{preserveChanges:true});
  billing.querySelector('[data-record-field="name"]').focus();
 }
 function writeRecord(key,record){
  const before=db.customerRecords?.[key];
  db.customerRecords??={};
  db.customerRecords[key]={...record,updatedAt:new Date().toISOString()};
  try{if(save()!==false)return true;}catch{}
  if(before)db.customerRecords[key]=before;
  else delete db.customerRecords[key];
  return false;
 }
 function recordError(panel,message){
  const error=panel.querySelector('[data-record-error]');
  error.textContent=message;
  error.hidden=false;
 }
 function removeRecord(panel,form){
  const context=panels.get(panel.dataset.recordEditor);
  if(!context||context.created)return;
  const {n,kind,id,data}=context;
  const subjects={contacts:'contactpersoon',addresses:'adres',companyAddress:'bedrijfsadres',billing:'factuurontvanger'};
  const subject=subjects[kind],record=source(apply(data),kind,id);
  if(!subject||!record||!id&&!hasAddress(record)&&!record.invoiceEmail&&!record.mailAddress)return;
  if(!window.confirm?.('Wil je dit record verwijderen uit de klantgegevens? Het gaat om het geselecteerde item: '+subject+'.'))return;
  const storageKind=isCompany(kind)?'company':kind,key=scope(n,storageKind,id);
  const previous=database().customerRecords?.[key];
  const change={...previous,customerNumber:n,kind:storageKind,id};
  if(kind==='companyAddress')change.values={...previous?.values,primaryAddressHidden:true};
  else change.deleted=true;
  if(!writeRecord(key,change)){
   recordError(panel,'Verwijderen is niet gelukt.');
   return;
  }
  const refreshed=apply(data);
  forms.set(form,refreshed);
  updateCounts(form,refreshed);
  const nextKind=storageKind==='addresses'&&!refreshed.addresses.length?'companyAddress':kind;
  panel.outerHTML=editor(refreshed,nextKind);
  toast('Verwijderd uit de klantgegevens.');
 }
 function inactive(number){return database().customerRecords?.[scope(number,'company')]?.values?.inactive===true;}
 function toggleActivity(panel,button){
  const key=panel.dataset.recordEditor,context=panels.get(key);
  if(!context||context.kind!=='company')return;
  const {n}=context,previous=database().customerRecords?.[key],next=!inactive(n);
  if(next&&!window.confirm?.('Wil je deze klant inactief zetten? De klanthistorie blijft beschikbaar.'))return;
  if(!writeRecord(key,{...previous,customerNumber:n,kind:'company',id:'',values:{...previous?.values,inactive:next}})){
   recordError(panel,'Klantstatus aanpassen is niet gelukt.');
   return;
  }
  panel.querySelector('[data-record-error]').hidden=true;
  button.textContent=next?'Klant opnieuw activeren':'Klant inactief zetten';
  panel.querySelector('[data-customer-activity-status]').textContent=next?'Klant is inactief':'';
  toast(next?'Klant is inactief.':'Klant is weer actief.');
 }
 document.addEventListener('click',e=>{if(typeof clientMode!=='undefined'&&clientMode)return;const b=e.target.closest?.('[data-record-save],[data-record-add],[data-record-copy-to-billing],[data-record-remove],[data-customer-activity]');if(!b)return;e.preventDefault();if('recordCopyToBilling' in b.dataset){
  copyToBilling(b.closest('[data-record-editor]'),b.closest('#customer-browser-form'));
 }else if('customerActivity' in b.dataset){
  toggleActivity(b.closest('[data-record-editor]'),b);
 }else if('recordRemove' in b.dataset){
  removeRecord(b.closest('[data-record-editor]'),b.closest('#customer-browser-form'));
 }else if(b.dataset.recordSave)savePanel(b.closest('[data-record-editor]'),b.dataset.recordSave);else if(b.dataset.recordAdd){const form=b.closest('#customer-browser-form');if(!allowLeave(form))return;const kind=b.dataset.recordAdd,data=forms.get(form),container=kind==='contacts'?form.querySelector('[data-directory-panel="contacts"]'):form.querySelector('[data-directory-'+kind+']');if(data&&container){
   container.innerHTML=editor(data,kind,'local:'+crypto.randomUUID(),true);
   container.querySelector('[data-record-field="name"],[data-record-field="code"]')?.focus();
  }}});
 if(typeof window!=='undefined')window.addEventListener?.('beforeunload',e=>{if(document.querySelector?.('[data-record-editor][data-dirty="yes"]')){e.preventDefault();e.returnValue='';}});
 function search(customers,q,{includeInactive=false,includeRoles=false}={}){
  const records=database().customerRecords||{};
  const query=q.toLocaleLowerCase('nl-NL'),numeric=includeRoles&&/^\d+$/.test(query);
  const numberMatches=number=>query.length===1?String(number)===query:String(number).startsWith(query);
  const matchesRole=roles=>[...(roles?.debtorNumbers||[]),roles?.creditorNumber||''].some(numberMatches);
  const matchesDirectory=c=>query.length===1?String(c.number)===query:
   [c.number,c.name,c.searchName].join(' ').toLocaleLowerCase('nl-NL').includes(query);
  const result=new Map();
  for(const customer of customers){
   const values=records[scope(customer.number,'company')]?.values||{};
   const row={...customer,...values};
   if(includeRoles)row.roles=relationRoles(customer.roles,values);
   if(numeric&&matchesRole(customer.roles)&&!matchesRole(row.roles)&&!matchesDirectory(row))continue;
   result.set(Number(customer.number),row);
  }
  for(const entry of Object.values(records)){
   if(entry.kind!=='company'||entry.deleted)continue;
   const number=entry.customerNumber,values=entry.values;
   const row={number,...values};
   if(includeRoles)row.roles=relationRoles(undefined,values);
   if(!result.has(number)&&(matchesDirectory(row)||numeric&&matchesRole(row.roles)))result.set(number,row);
  }
  const visible=[...result.values()].filter(c=>includeInactive||!c.inactive);
  const exact=c=>[String(c.number),...(c.roles?.debtorNumbers||[]),c.roles?.creditorNumber].includes(query);
  return numeric?visible.sort((a,b)=>Number(exact(b))-Number(exact(a))):visible;
 }
 return {search,apply,render,editor,allowLeave,poRequired,mailCc,updateCounts,inactive,relationRoles,relationRoleFields,readRelationRoleFields,renderPurchasePanel};
})();
