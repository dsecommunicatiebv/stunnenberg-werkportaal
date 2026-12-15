// VAT belongs only to billing details; company-level VAT is not a source.
// Customer billing data may include the server's fallback for Dutch debtors.
const CustomerVAT=(()=>{
 const loaded=new Map(),pending=new Map();
 const round=v=>Math.round((v+Number.EPSILON)*100)/100;
 function rate(value){if(value===null||value===undefined||String(value).trim()==='')return null;const text=String(value).trim().replace(/\s*%$/,'').replace(',','.');if(!/^\d+(?:\.\d+)?$/.test(text))return null;const n=Number(text);return Number.isFinite(n)&&n>=0&&n<=100?n:null;}
 function billingChoice(number){const entry=loaded.get(number);if(!entry?.complete)return '';const rows=(entry.data?.billing||[]).filter(b=>!b.blocked&&Number(b.customerNumber)===number),defaults=rows.filter(b=>b.default);return defaults.length===1?String(defaults[0].id):rows.length===1?String(rows[0].id):'';}
 function identity(head={}){const number=Number(head.customerNumber||0),invoiceId=String(head.invoiceId||head.invoiceAddress?.id||(['sent','approved','declined','question'].includes(head.status)&&Number(head.vatSnapshot?.customerNumber)===number?head.vatSnapshot?.invoiceId:'')||billingChoice(number)||''),recordId=String(head.vatRecordId||head.id||'');return {number:Number.isSafeInteger(number)&&number>0?number:0,invoiceId,recordId,key:number>0?'customer:'+number+':invoice:'+(invoiceId||'default'):'record:'+recordId};}
 const ruleFor=o=>typeof VATCatalog==='undefined'?null:VATCatalog.from(o);
 const readRate=o=>{const rule=ruleFor(o),value=rate(o?.vatPercentage??o?.vatRate);if(rule&&typeof MasterData!=='undefined'&&MasterData.vatConfigured(o))return rule.rate;if(rule&&value!==null&&value!==rule.rate)return null;return rule?rule.rate:value;};
 const storeData=()=>{try{return db;}catch{return {};}};
 function resolve(head={}){
  const id=identity(head),snapshot=head.vatSnapshot,rawInvoice=String(head.invoiceId||head.invoiceAddress?.id||''),oldKey=id.number?'customer:'+id.number+(rawInvoice?':invoice:'+rawInvoice:':main'):'record:'+id.recordId;
  if(['sent','approved','declined','question'].includes(head.status)&&snapshot&&[id.key,oldKey].includes(snapshot.key)&&rate(snapshot.rate)!==null)return {...id,rate:rate(snapshot.rate),source:'Vastgelegd bij aanbieden',rule:snapshot.rule||ruleFor(snapshot)};
  const entry=loaded.get(id.number),data=entry?.data,billing=data?.billing?.find(b=>String(b.id)===id.invoiceId&&Number(b.customerNumber)===id.number&&!b.blocked);
  if(id.invoiceId&&entry?.complete&&!billing)return {...id,rate:null,source:'Kies een geldig factuuradres'};
  if(!id.invoiceId&&entry?.complete&&(data?.billing||[]).length)return {...id,rate:null,source:'Kies het factuuradres voor deze offerte'};
  const override=storeData().customerVatRates?.[id.key];if(override){const value=readRate({...override,vatPercentage:override.rate});return {...id,rate:value,rule:ruleFor(override),source:value===null?'Controleer de btw-regeling bij Factuurgegevens':'Ingesteld bij Factuurgegevens'};}
  if(id.invoiceId){if(readRate(billing)!==null)return {...id,rate:readRate(billing),rule:ruleFor(billing),source:billing.vatPolicyDefault==='nl-debtor'?'Standaard voor Nederlandse debiteuren':'Factuurgegevens',policyDefault:billing.vatPolicyDefault};if(entry?.complete)return {...id,rate:null,source:'Factuurpercentage ontbreekt'};const address=head.invoiceAddress;if(String(address?.id||'')===id.invoiceId&&(!address?.customerNumber||Number(address.customerNumber)===id.number)&&readRate(address)!==null)return {...id,rate:readRate(address),rule:ruleFor(address),source:'Vastgelegde factuurgegevens'};return {...id,rate:null,source:'Factuurpercentage ontbreekt'};}
  // Only the billing block is a source. Former customer-level VAT settings are not used.
  const address=entry?.complete?data?.customer?.invoiceAddress:head.invoiceAddress;
  if(readRate(address)!==null)return {...id,rate:readRate(address),rule:ruleFor(address),source:address.vatPolicyDefault==='nl-debtor'?'Standaard voor Nederlandse debiteuren':'Factuurgegevens',policyDefault:address.vatPolicyDefault};
  return {...id,rate:null,source:'Factuurpercentage ontbreekt'};
 }
 async function ensure(head,{fresh=false,invoice=false}={}){const id=identity(head);if(!id.number||typeof Directory==='undefined'||(typeof clientMode!=='undefined'&&clientMode))return true;const active=pending.get(id.number);if(active)return fresh&&!active.fresh?active.promise.then(()=>ensure(head,{fresh:true,invoice})):active.promise;if(!fresh&&loaded.get(id.number)?.complete)return true;const promise=Directory.customer(id.number,{refresh:fresh,invoice}).then(data=>{loaded.set(id.number,{data,complete:true});return true;}).catch(()=>{loaded.set(id.number,{...loaded.get(id.number),error:true});return false;}).finally(()=>pending.delete(id.number));pending.set(id.number,{promise,fresh});return promise;}
 const isComplete=tax=>tax.rate!==null&&(typeof VATCatalog==='undefined'||!!tax.rule);
 const sameTax=(a,b)=>a.rate===b.rate&&String(a.rule?.code||a.rule?.id||'')===String(b.rule?.code||b.rule?.id||'');
 async function check(head){if(typeof clientMode!=='undefined'&&clientMode)return {status:'snapshot'};const frozen=['sent','approved','declined','question'].includes(head.status),before=resolve(head),invoiceId=identity(head).invoiceId,ok=await ensure(head,{fresh:true});if(!ok)return {status:'offline'};const current=resolve({...head,status:'calc',vatSnapshot:null,...(frozen?{invoiceId,invoiceAddress:null}:{})});if(!isComplete(current))return {status:'missing',current};const offered=resolve(head);return {status:frozen&&!sameTax(offered,current)?'mismatch':!frozen&&!sameTax(before,current)?'updated':'match',current,offered};}
 const taxText=tax=>tax?.rate===null||tax?.rate===undefined?'niet ingesteld':tax.rate.toLocaleString('nl-NL')+'% · '+(tax.rule?.description||'soort niet ingesteld');
 function checkHtml(report){if(!report||!['checking','offline','missing','mismatch'].includes(report.status))return '';const warning=['offline','missing','mismatch'].includes(report.status),message=report.status==='checking'?'Btw-regeling en percentage controleren…':report.status==='offline'?'Btw-controle niet gelukt. De factuurgegevens konden niet opnieuw worden opgehaald.':report.status==='missing'?'Btw-regeling of percentage ontbreekt bij Factuurgegevens. Controleer het gekozen factuuradres.':report.status==='mismatch'?'Let op: de aangeboden offerte wijkt af van Factuurgegevens. Offerte: '+taxText(report.offered)+'. Factuurgegevens: '+taxText(report.current)+'. De aangeboden versie is behouden; controleer dit vóór een nieuwe versie.':(report.status==='updated'?'Btw bijgewerkt vanuit Factuurgegevens: ':'Btw gecontroleerd met Factuurgegevens: ')+taxText(report.current)+'.';return `<p class="quote-vat-check ${warning?'quote-vat-warning':''}" role="${warning?'alert':'status'}">${esc(message)}</p>`;}
 function displayLabel(value,description){
  const label=String(description??'').trim();
  const regulation=label?'BTW '+label.replace(/^btw(?:\s+|$)/i,''):'';
  return (regulation?'('+regulation+') ':'')+'Btw '+Number(value).toLocaleString('nl-NL')+'%';
 }
 function amount(base,tax){return tax.rate===null?null:round(base*tax.rate/100);}
 function controls(head){if(typeof clientMode!=='undefined'&&clientMode)return '';const id=identity(head);if(!id.number&&!id.recordId)return '';return `<button type="button" class="btn small" data-vat-edit="${esc(id.key)}" data-vat-customer="${id.number}" data-vat-invoice="${esc(id.invoiceId)}" data-vat-record="${esc(id.recordId)}">Btw-percentage ${resolve(head).rate===null?'instellen':'wijzigen'}</button>`;}
 function summary(base,head,complete=true,{editing=true,deferMissing=false}={}){base=round(Number(base));const tax=resolve(head),vat=amount(base,tax);return `<div><span>${complete?'Totaal excl. btw':'Bekend subtotaal excl. btw'}</span> <strong>${money(base)}</strong></div>${complete&&vat!==null?`<div><span>${esc(displayLabel(tax.rate,tax.rule?.description))}</span> <strong>${money(vat)}</strong></div><div class="quote-grand-total"><span>Inclusief btw</span> <strong>${money(round(base+vat))}</strong></div>`:!complete?`<p>Er zijn nog ongecalculeerde regels. Het subtotaal is nog geen volledige offerteprijs.</p>${tax.rate===null?'':`<p class="quote-vat-explanation">${esc(displayLabel(tax.rate,tax.rule?.description))}</p>`}`:deferMissing?'':'<p class="quote-vat-missing">Btw-percentage ontbreekt. Stel dit in bij Factuurgegevens.</p>'}${editing&&!['sent','approved','declined','question'].includes(head.status)?`<div class="quote-vat-controls">${controls(head)}</div>`:''}`;}
 function edit(button){if(typeof clientMode!=='undefined'&&clientMode)return;const head={customerNumber:Number(button.dataset.vatCustomer||0),invoiceId:button.dataset.vatInvoice||'',id:button.dataset.vatRecord||''},tax=resolve(head),choices=(loaded.get(tax.number)?.data?.billing||[]).filter(b=>!b.blocked&&Number(b.customerNumber)===tax.number);showModal('Btw-regeling — Factuurgegevens',`<form id="customer-vat-form" data-key="${esc(tax.key)}" data-customer="${tax.number}" data-invoice="${esc(tax.invoiceId)}" data-record="${esc(tax.recordId)}"><p>Deze btw-regeling hoort bij de factuurgegevens en wordt gebruikt op de offerte.</p>${choices.length?`<label><span class="label">Factuuradres</span><select class="field" name="vatInvoiceId" required><option value="">Kies het factuuradres</option>${choices.map(b=>`<option value="${esc(b.id)}" ${String(b.id)===tax.invoiceId?'selected':''}>${esc(b.name||b.id)}${b.city?' · '+esc(b.city):''}</option>`).join('')}</select></label>`:''}${typeof VATCatalog!=='undefined'?`<label><span class="label">Btw-regeling</span><select class="field" name="vatId" required><option value="">Kies een btw-regeling</option>${(typeof MasterData==='undefined'?VATCatalog.entries:MasterData.records('vat',VATCatalog.entries,tax.rule?.id)).map(r=>`<option value="${r.id}" ${tax.rule?.id===r.id?'selected':''}>${esc(r.description)} · ${r.rate}% · ${esc(r.code)}</option>`).join('')}</select></label>`:''}<label><span class="label">Btw-percentage (%)</span><input class="field" name="vatPercentage" inputmode="decimal" required ${typeof VATCatalog!=='undefined'?'readonly':''} value="${tax.rate===null?'':esc(tax.rate.toLocaleString('nl-NL',{useGrouping:false}))}" placeholder="Bijvoorbeeld 21 of 0"></label><p data-vat-rule-text>${esc(tax.rule?.text||'Kies de juiste regeling uit de btw-tabel.')}</p><p class="subtext">Voor Nederlandse debiteuren is 21% het standaardtarief. Kies de regeling die voor deze factuurgegevens geldt.</p><div class="note" data-vat-error hidden role="alert"></div><div class="actions"><button type="submit" class="btn primary" data-save-action>Btw-percentage opslaan</button><button type="button" class="btn" data-action="close">Annuleren</button></div></form>`);}
 document.addEventListener('change',e=>{if(e.target.name!=='vatInvoiceId')return;const f=e.target.closest?.('#customer-vat-form');if(!f)return;const tax=resolve({customerNumber:Number(f.dataset.customer),invoiceId:e.target.value,id:f.dataset.record});f.dataset.invoice=e.target.value;f.dataset.key=tax.key;const select=f.querySelector('[name=vatId]');if(select)select.value=tax.rule?.id||'';f.querySelector('[name=vatPercentage]').value=tax.rate===null?'':String(tax.rate).replace('.',',');f.querySelector('[data-vat-rule-text]').textContent=tax.rule?.text||'Kies de juiste regeling.';});
 document.addEventListener('change',e=>{if(e.target.name!=='vatId')return;const f=e.target.closest?.('#customer-vat-form');if(!f||typeof VATCatalog==='undefined')return;const row=VATCatalog.find(e.target.value);f.querySelector('[name=vatPercentage]').value=row?row.rate.toLocaleString('nl-NL'):'';f.querySelector('[data-vat-rule-text]').textContent=row?[row.text,row.memo].filter(Boolean).join(' — '):'Kies de juiste regeling.';});
 function field(customer,billing){const prior=loaded.get(Number(customer.number)),old=prior?.data||{},records=[...(old.billing||[])].filter(b=>String(b.id)!==String(billing?.id));if(billing)records.push(billing);loaded.set(Number(customer.number),{data:{customer,billing:records},complete:!!prior?.complete});const head={customerNumber:customer.number,invoiceId:billing?.id||'',invoiceAddress:billing||customer.invoiceAddress},tax=resolve(head);return `<div class="customer-vat-field"><span>Btw-percentage: </span><strong>${tax.rate===null?'Niet ingevuld':esc(tax.rate.toLocaleString('nl-NL'))+'%'}</strong> ${controls(head)}</div>`;}
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-vat-edit]');if(b)edit(b);});
 document.addEventListener('submit',event=>{
  const form=event.target;
  if(form.id!=='customer-vat-form')return;
  event.preventDefault();
  if(typeof clientMode!=='undefined'&&clientMode)return;
  const values=new FormData(form),error=form.querySelector('[data-vat-error]');
  const rule=typeof VATCatalog==='undefined'?null:VATCatalog.find(values.get('vatId'));
  const value=rule?rule.rate:rate(values.get('vatPercentage'));
  const fail=message=>{error.hidden=false;error.textContent=message;};
  if(typeof VATCatalog!=='undefined'&&!rule)return fail('Kies een btw-regeling uit de btw-tabel.');
  if(value===null)return fail('Vul een percentage van 0 t/m 100 in. Een komma is toegestaan.');
  const customerNumber=Number(form.dataset.customer),record=form.dataset.record;
  const selected=values.get('vatInvoiceId')??form.dataset.invoice;
  const available=loaded.get(customerNumber)?.data?.billing||[];
  const address=available.find(b=>!b.blocked&&Number(b.customerNumber)===customerNumber&&String(b.id)===String(selected));
  if(available.length&&!address)return fail('Kies een geldig factuuradres.');
  const {key,invoiceId}=identity({customerNumber,invoiceId:selected,id:record});
  const owner=[...(db.dossiers||[]),...(db.requests||[])].find(r=>r.id===record);
  const oldInvoice=owner&&{invoiceId:owner.invoiceId,invoiceAddress:owner.invoiceAddress};
  if(owner&&address&&values.get('vatInvoiceId')!=null){
   owner.invoiceId=invoiceId;
   owner.invoiceAddress=structuredClone(address);
  }
  const rates=db.customerVatRates??={},previous=rates[key];
  rates[key]={rate:value,...(rule?{vatId:rule.id,vatCode:rule.code,vatText:rule.text,showVatNumber:rule.showVatNumber}:{}),
   customerNumber,invoiceId,updatedAt:new Date().toISOString()};
  let stored=false;
  try{stored=save()!==false;}catch{}
  if(!stored){
   if(owner&&oldInvoice)Object.assign(owner,oldInvoice);
   if(previous===undefined)delete rates[key];
   else rates[key]=previous;
   return fail('Opslaan is niet gelukt. Je invoer blijft hier staan.');
  }
  closeModal();
  if(record&&typeof Dossiers!=='undefined'&&Dossiers.get(record))Dossiers.open(record,true);
  else if(record&&db.requests.some(r=>r.id===record))openDetail(record,'offerte',true);
  else if(typeof Directory!=='undefined')Directory.refreshVat?.();
  toast('Btw-percentage opgeslagen.');
 });
 const hasOverride=head=>{const value=storeData().customerVatRates?.[identity(head).key];return !!value&&readRate({...value,vatPercentage:value.rate})!==null;};
 return {check,checkHtml,isComplete,hasOverride,displayLabel,rate,identity,resolve,ensure,amount,round,summary,controls,field};
})();
