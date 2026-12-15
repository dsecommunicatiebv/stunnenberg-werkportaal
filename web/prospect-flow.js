// Prospects retain their dossier/line IDs through calculation, quotation and customer registration.
const ProspectFlow=(()=>{
 const isPrivate=r=>Number(r?.customerNumber)===6859;
 const is=r=>Number(r?.customerNumber)===3059||(r?.isProspect===true&&Number(r.customerNumber||0)===0);
 const isRegistered=n=>Number.isSafeInteger(Number(n))&&Number(n)>0&&![3059,6859].includes(Number(n));
 const invoiceWarning='Vul de factuurgegevens en btw-regeling van de klant volledig in.';
 const validEmail=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value||'').trim());
 function completeInvoice(a){
  if(!a)return false;
  const rule=VATCatalog.from(a);
  return ['name','street','postalCode','city','country'].every(key=>String(a[key]||'').trim())
   &&validEmail(String(a.invoiceEmail||'').trim()||a.mailAddress)
   &&!!rule&&(rule.id!==5||!!String(a.vatNumber||'').trim());
 }
 const target=id=>OrderConversion.target(id);
 function offerIssues(r){const a=r.customerAddress||{},b=r.invoiceAddress||{},out=[];if(!r.contactName||!r.contactEmail)out.push('Vul contactpersoon en e-mailadres in.');if(!a.street||!a.postalCode||!a.city||!a.country)out.push('Vul het adres van de prospect in.');if(!VATCatalog.from(b))out.push('Kies de btw-regeling voor de offerte.');return out;}
 function orderIssues(r){
  if(isPrivate(r))return [];
  if(is(r)||r.prospectOrigin&&!isRegistered(r.customerNumber))
   return ['Zet de prospect eerst om naar klant en vul de factuurgegevens aan.'];
  return r.prospectOrigin&&!completeInvoice(r.invoiceAddress)?[invoiceWarning]:[];
 }
 function values(form){const v=Object.fromEntries(new FormData(form)),rule=VATCatalog.find(v.vatId);for(const k of Object.keys(v))v[k]=String(v[k]).trim();for(const k of ['name','contactName','contactEmail','street','postalCode','city','country'])if(!v[k])throw Error('Vul naam, contactpersoon, e-mail en adres volledig in.');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.contactEmail))throw Error('Controleer het e-mailadres.');if(!rule)throw Error('Kies een btw-regeling.');if(rule.id===5&&!v.vatNumber)throw Error('Vul het buitenlandse btw-nummer in bij btw verlegd.');v.vatPercentage=rule.rate;v.vatId=rule.id;v.vatCode=rule.code;v.invoiceEmail=v.invoiceEmail||v.contactEmail;if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.invoiceEmail))throw Error('Controleer het factuurmailadres.');return v;}
 function applyDetails(t,v){const address={name:v.name,street:v.street,postalCode:v.postalCode,city:v.city,country:v.country};for(const r of [...new Set([t.record,...t.rows])])Object.assign(r,{client:v.name,contactName:v.contactName,contactEmail:v.contactEmail,contactPhone:v.contactPhone,contactMobile:v.contactMobile||'',prospectContact:{street:v.street,postalCode:v.postalCode,city:v.city,country:v.country,email:v.contactEmail,phone:v.contactPhone,mobile:v.contactMobile||''},customerAddress:structuredClone(address),invoiceAddress:{...address,contact:v.contactName,invoiceEmail:v.invoiceEmail,mailAddress:v.invoiceEmail,vatId:v.vatId,vatCode:v.vatCode,vatPercentage:v.vatPercentage,vatNumber:v.vatNumber||''}});}
 function applyCustomer(t,data,at=new Date().toISOString()){const c=data.customer,p=data.contacts.find(p=>p.default),b=data.billing.find(b=>b.default&&!b.blocked)||data.billing.find(b=>!b.blocked);if(!isRegistered(c?.number)||!completeInvoice(b))throw Error('Klantregistratie mist een eigen klantnummer of volledige factuurgegevens.');for(const r of [...new Set([t.record,...t.rows])]){r.prospectOrigin??={client:r.client,contact:structuredClone(r.prospectContact||{}),sourceId:t.id};Object.assign(r,{client:c.name,customerNumber:c.number,isProspect:false,prospectConvertedAt:at,contactId:p?.id||'',contactName:p?.name||'',contactEmail:p?.email||'',contactPhone:p?.phone||'',contactMobile:p?.mobile||'',invoiceId:b.id,invoiceAddress:structuredClone(b),customerAddress:{name:c.name,street:c.street,postalCode:c.postalCode,city:c.city,country:c.country},poRequired:c.poRequired===true});r.history??=[];r.history.push('Prospect gekoppeld aan klant '+c.number+' · '+at);}Directory.remember(data);if(typeof CustomerNames!=='undefined')CustomerNames.remember(c);}
 function prospectValues(r){
  const source=r.prospectContact||{},a=r.customerAddress||{},b=r.invoiceAddress||{};
  return {
   name:r.client||a.name,contactName:r.contactName,contactEmail:r.contactEmail||source.email,
   contactPhone:r.contactPhone||source.phone,contactMobile:r.contactMobile||source.mobile,
   street:a.street||[source.street,source.houseNumber].filter(Boolean).join(' '),
   postalCode:a.postalCode||source.postalCode,city:a.city||source.city,country:a.country||source.country,
   invoiceName:b.name&&b.name!==(r.client||a.name)?b.name:'',
   invoiceStreet:b.street&&b.street!==(a.street||[source.street,source.houseNumber].filter(Boolean).join(' '))?b.street:'',
   invoicePostalCode:b.postalCode&&b.postalCode!==(a.postalCode||source.postalCode)?b.postalCode:'',
   invoiceCity:b.city&&b.city!==(a.city||source.city)?b.city:'',
   invoiceCountry:b.country&&b.country!==(a.country||source.country)?b.country:'',
   invoiceEmail:b.invoiceEmail||b.mailAddress||r.contactEmail||source.email,
   vatId:VATCatalog.from(b)?.id,vatNumber:b.vatNumber
  };
 }
 function open(id,next='details',direct=false,copy=null,projects=true){
  if(clientMode)return;
  const t=target(id),r=t.record,ordering=next==='order';
  if(!is(r))return Dossiers.open(t.id);
  if(ordering&&copy===null){
   showModal('Prospect omzetten naar klant',`<p><strong>Klantgegevens invullen op basis van de prospectgegevens?</strong></p>
    <p>Controleer de factuurgegevens vóór het registreren. Bij registratie maakt het portaal een nieuw relatienummer en debiteurnummer aan.</p>
    <div class="actions">
     <button type="button" class="btn primary" data-prospect-copy="yes">Ja, gegevens overnemen</button>
     <button type="button" class="btn" data-prospect-copy="no">Nee, zelf invullen</button>
     <button type="button" class="btn" data-action="close">Annuleren</button>
    </div>`,r.title||r.subject);
   for(const button of document.querySelectorAll('[data-prospect-copy]')){
    button.addEventListener('click',()=>open(t.id,next,direct,button.dataset.prospectCopy==='yes'));
   }
   return;
  }
  const v=copy===false?{}:prospectValues(r);
  const field=(key,label,type='text',fallback='')=>`<label><span class="label">${label}</span><input class="field" name="${key}" type="${type}" value="${esc(v[key]||fallback)}"></label>`;
  showModal(ordering?'Prospect omzetten naar klant':'Prospectgegevens',`<form id="prospect-details-form" data-source="${esc(t.id)}" data-next="${next}" data-direct="${direct}" data-projects="${projects}">
   <p>${ordering?'Controleer de gegevens en vul de factuurgegevens aan. Zoek eerst of het bedrijf al klant is.':'Je kunt calculeren en offreren zonder definitief klantnummer.'}</p>
   <div class="actions"><button type="button" class="btn" data-prospect-existing="${esc(t.id)}">Bestaande klant zoeken / koppelen</button></div>
   <div class="form-grid">
    ${field('name','Bedrijfsnaam')}${field('contactName','Contactpersoon')}${field('contactEmail','E-mail','email')}
    ${field('contactPhone','Telefoon','tel')}${field('contactMobile','Mobiel','tel')}
    ${field('street','Adres en huisnummer')}${field('postalCode','Postcode')}${field('city','Plaats')}${field('country','Land','text',copy===false?'':'Nederland')}
   </div>
   <fieldset class="form-grid"><legend>Factuurgegevens</legend>
    ${ordering?'<p class="wide subtext">Laat velden voor de factuurnaam en het factuuradres leeg om de bedrijfsnaam en het bedrijfsadres te gebruiken.</p>'+field('invoiceName','Factuurnaam')+field('invoiceStreet','Factuuradres en huisnummer')+field('invoicePostalCode','Factuurpostcode')+field('invoiceCity','Factuurplaats')+field('invoiceCountry','Factuurland'):''}
    ${field('invoiceEmail','Factuurmail (leeg = contactmail)','email')}
    <label><span class="label">Btw-regeling *</span><select class="field" name="vatId"><option value="">Maak een keuze</option>${VATCatalog.entries.map(rule=>`<option value="${rule.id}" ${v.vatId===rule.id?'selected':''}>${esc(rule.description)} · ${rule.rate}%</option>`).join('')}</select></label>
    ${field('vatNumber','Btw-nummer')}
   </fieldset>
   ${ordering?'<label class="calc-check"><input type="checkbox" name="checked" required> Ik heb gecontroleerd dat dit bedrijf nog geen klant is.</label>':''}
   <p class="note" data-prospect-error hidden role="alert"></p>
   <div class="actions"><button class="btn primary" type="submit" ${ordering?'data-next-action':'data-save-action'}>${ordering?'Als klant registreren en verder naar order':'Prospectgegevens opslaan'}</button>
    <button class="btn" type="button" data-action="close">Annuleren</button>
   </div>
  </form>`,r.title||r.subject);
 }
 function banner(r){if(!is(r))return '';const id=r.dossierId||r.id;return `<div class="note"><strong>Prospect</strong> · calculatie en offerte mogelijk zonder klantnummer. Zet de prospect voor een order om naar klant en vul de factuurgegevens aan.<div class="actions"><button type="button" class="btn small" data-prospect-details="${esc(id)}">Prospectgegevens aanvullen</button></div></div>`;}
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-prospect-details],[data-prospect-existing]');if(!b||clientMode)return;e.preventDefault();if(b.dataset.prospectDetails)open(b.dataset.prospectDetails);else PhoneIntake.link(b.dataset.prospectExisting);});
 document.addEventListener('submit',async e=>{if(e.target.id!=='prospect-details-form')return;e.preventDefault();e.stopImmediatePropagation();if(clientMode)return;const f=e.target,button=f.querySelector('[type=submit]'),error=f.querySelector('[data-prospect-error]');if(button.disabled)return;button.disabled=true;const before=structuredClone(db);let persisted=false;try{const t=target(f.dataset.source),v=values(f),next=f.dataset.next,direct=f.dataset.direct==='true',projects=f.dataset.projects!=='false';if(next==='order'&&!new FormData(f).has('checked'))throw Error('Controleer eerst of het bedrijf al klant is.');if(next==='order'){await CloudStorage.sync();const response=await fetch('/api/prospects/register',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({sourceId:t.id,values:v})}),data=await response.json();if(!response.ok)throw Error(data.error||'Klantregistratie niet gelukt.');await CloudStorage.adoptCustomer(data.workspaceRecords);applyCustomer(t,data);if(save()===false)throw Error('Klant is geregistreerd, maar de koppeling kon niet lokaal worden opgeslagen. Probeer opnieuw; hetzelfde klantnummer wordt hergebruikt.');persisted=true;await CloudStorage.sync();render();OrderConversion.preview(t.id,{direct,projects});const debtor=data.customer.relationDebtorNumber||t.record.invoiceAddress.debtorNumber;if(debtor)toast('Relatie '+t.record.customerNumber+' en debiteur '+debtor+' aangemaakt.');return;}applyDetails(t,v);if(save()===false)throw Error('Opslaan mislukt.');persisted=true;render();if(next==='quote')await QuoteDelivery.open(t.id);else if(t.dossier)Dossiers.open(t.id);else openDetail(t.rows[0].id,'aanvraag',true);}catch(err){if(!persisted)db=before;error.textContent=err.message;error.hidden=false;button.disabled=false;}},true);
 return {is,isRegistered,completeInvoice,invoiceWarning,offerIssues,orderIssues,open,banner,applyDetails,applyCustomer};
})();
