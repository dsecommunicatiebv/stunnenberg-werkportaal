// Editable prototype billing metadata. Access exports remain read-only.
const BillingFinance=(()=>{
 const vatNumber=['vatNumber','Btw-nummer'];
 const bankFields=[['chamberNumber','KvK-nummer'],['swiftCode','BIC'],['iban','IBAN'],['bankAccount','Bankrekening']];
 const fields=[...bankFields,vatNumber],known=new Map();
 const store=()=>{try{return db.billingFinance||{};}catch{return {};}};
 function key(customer,billing){const number=Number(customer?.number);if(!Number.isSafeInteger(number)||number<1||billing&&(!billing.id||Number(billing.customerNumber)!==number))return '';return 'customer:'+number+':invoice:'+(billing?.id||'default');}
 function values(customer,billing){const k=key(customer,billing),source=billing||customer||{},override=store()[k]||{};return Object.fromEntries(fields.map(([name])=>[name,Object.hasOwn(override,name)?override[name]:source[name]??'']));}
 function apply(data){const result=structuredClone(data);for(const billing of result.billing||[])Object.assign(billing,values(result.customer,billing));if(!(result.billing||[]).length){const override=store()[key(result.customer)];if(override)for(const [name] of fields)if(Object.hasOwn(override,name))result.customer[name]=override[name];}return result;}
 function field([name,label],value,disabled){
  return `<label><span class="label">${label}</span><input class="field" data-finance-field="${name}" value="${esc(value)}" maxlength="${name==='iban'?42:100}" ${disabled?'disabled':''} autocomplete="off"></label>`;
 }
 function vatNumberField(customer,billing){
  return field(vatNumber,values(customer,billing).vatNumber,!!billing?.blocked||(typeof clientMode!=='undefined'&&clientMode));
 }
 function readFields(container){
  const change={};
  for(const [name,label] of fields){
   const input=container.querySelector('[data-finance-field="'+name+'"]');
   if(!input)throw Error('Het veld '+label+' ontbreekt.');
   let value=String(input.value||'').trim();
   if(name==='iban'||name==='swiftCode')value=value.replace(/\s/g,'').toUpperCase();
   if(value.length>(name==='iban'?34:100))throw Error('Controleer '+label+': de invoer is te lang.');
   change[name]=value;
  }
  return change;
 }
 function editor(customer,billing,{showSave=true}={}){const k=key(customer,billing);if(!k)return '';known.set(k,{customerNumber:Number(customer.number),invoiceId:String(billing?.id||''),blocked:!!billing?.blocked});const v=values(customer,billing),disabled=!!billing?.blocked||(typeof clientMode!=='undefined'&&clientMode);return `<fieldset class="invoice-finance" data-billing-finance="${esc(k)}" ${showSave?'':'data-finance-grouped'}><legend>Registratie- en bankgegevens</legend><div class="${showSave?'form-grid':'customer-bank-row'}">${(showSave?fields:bankFields).map(entry=>field(entry,v[entry[0]],disabled)).join('')}</div><p class="subtext">Geldt voor deze factuurontvanger. Wijzigingen worden in deze demo in deze browser bewaard; Access wordt niet aangepast.</p><div class="note" data-finance-error hidden role="alert"></div><div class="actions">${showSave?`<button class="btn primary" type="button" data-finance-save="${esc(k)}" ${disabled?'disabled':''} data-save-action>Registratie- en bankgegevens opslaan</button>`:''}<span data-finance-status role="status"></span></div></fieldset>`;}
 function persist(box,k){if(typeof clientMode!=='undefined'&&clientMode||box?.isConnected===false)return;const record=known.get(k),error=box?.querySelector('[data-finance-error]'),status=box?.querySelector('[data-finance-status]');if(!record||record.blocked||!box||box.dataset.billingFinance!==k)return;let change;
  try{change=readFields(box);}
  catch(e){if(error){error.hidden=false;error.textContent=e.message;}return;}
  db.billingFinance??={};const previous=db.billingFinance[k];db.billingFinance[k]={...change,customerNumber:record.customerNumber,invoiceId:record.invoiceId,updatedAt:new Date().toISOString()};let stored=false;try{stored=save()!==false;}catch{}
  if(!stored){if(previous===undefined)delete db.billingFinance[k];else db.billingFinance[k]=previous;if(error){error.hidden=false;error.textContent='Opslaan is niet gelukt. Je invoer blijft hier staan.';}if(status)status.textContent='';return;}
  if(error)error.hidden=true;for(const [name] of fields)box.querySelector('[data-finance-field="'+name+'"]').value=change[name];if(status)status.textContent='Opgeslagen';toast('Factuurgegevens opgeslagen.');
 }
 document.addEventListener('click',e=>{const button=e.target.closest?.('[data-finance-save]');if(button){e.preventDefault();persist(button.closest('[data-billing-finance]'),button.dataset.financeSave);}});
 document.addEventListener('input',e=>{const box=e.target.closest?.('[data-billing-finance]');if(box){const status=box.querySelector('[data-finance-status]');if(status)status.textContent='Nog niet opgeslagen';}});
 document.addEventListener('keydown',e=>{if(e.key!=='Enter'||!e.target.matches?.('[data-finance-field]'))return;const box=e.target.closest('[data-billing-finance]');if(box){e.preventDefault();if(!box.hasAttribute('data-finance-grouped'))persist(box,box.dataset.billingFinance);}});
 return {editor,apply,values,vatNumberField,readFields};
})();
