const CreditNotes=(()=>{
 const text=value=>String(value??'').trim();
 const key=value=>text(value).toUpperCase();
 const money=cents=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(cents/100);
 const numberPattern=/^(?:[a-z]{0,12}[-/ ]*)?\d[\w/-]*$/i;
 const credits=header=>header.billingWorkflow?.creditNotes||[];
 const invoices=header=>header.billingWorkflow?.registeredInvoices||[];

 function available(header,orders){
  const notes=credits(header),commissions=header.billingWorkflow?.commissions||[];
  return invoices(header).map(invoice=>{
   const credited=new Set(notes.filter(note=>key(note.original)===key(invoice.number)).flatMap(note=>note.lines.map(line=>line.id)));
   const lines=(invoice.ids||[]).flatMap(id=>{
    if(credited.has(id))return [];
    const commission=invoice.kind==='commission';
    const source=(commission?commissions:orders).find(line=>line.id===id&&key(line.invoiceNumber)===key(invoice.number));
    const snapshot=invoice.lineSnapshot?.[id];
    const cents=snapshot?.amountCents??(commission?source?.amountCents:source?.invoiceAmountCents);
    if(!Number.isSafeInteger(cents))return [];
    const description=snapshot?snapshot.description:commission?'Provisie behorend bij factuur '+source.baseNumber:source.subject;
    return [{id,description,amountCents:-cents,tax:invoice.taxLines?.[id]}];
   });
   return {invoice,lines};
  }).filter(group=>group.lines.length);
 }

 function panel(header,editable){
  const notes=credits(header),originals=invoices(header);
  if(!originals.length&&!notes.length)return '';
  const order=text(header.orderNumber);
  const enabled=editable&&header.central&&available(header,db.orders||[]).length;
  return `<section class="box"><h3>Geregistreerde facturen</h3>
   <ul>${originals.map(invoice=>`<li>${esc(invoice.number)} · ${esc(invoice.recipient?.name||'')} · ${invoice.kind==='commission'?'Provisie':'Orderregels'} · ${esc(money(invoice.amountCents))} excl. btw · ${invoice.sentAt?'Verzonden':'Verzending open'} · ${invoice.yukiBookedAt?'Yuki '+esc(invoice.yukiReference):'Yuki open'}</li>`).join('')}</ul>
   ${enabled?`<button class="btn small" type="button" data-credit-order="${esc(order)}">Creditfactuur maken</button>`:''}
   ${notes.length?`<h4>Creditfacturen</h4><ul>${notes.map(note=>`<li><strong>${esc(note.number)}</strong> · bij factuur ${esc(note.original)} · ${esc(note.recipient?.name||'')} · ${esc(money(note.amountCents))} excl. btw · ${esc(money(note.amountCents+note.vatCents))} incl. btw <small>${esc(note.reason)}</small></li>`).join('')}</ul>`:''}
  </section>`;
 }

 function open(order){
  const header=(db.orderHeaders||[]).find(row=>text(row.orderNumber)===order);
  if(!header?.central)return;
  const groups=available(header,db.orders||[]);
  if(!groups.length){toast('Er zijn geen factuurregels meer om te crediteren.');return;}
  showModal('Creditfactuur maken',`<form id="credit-note-form" data-order="${esc(order)}">
   <p>Order ${esc(order)}. Kies de te crediteren regels. Gebruik per oorspronkelijke factuur een creditfactuurnummer uit je factuurprogramma.</p>
   <label class="calc-check"><input type="checkbox" data-credit-all checked> Hele order crediteren</label>
   ${groups.map(({invoice,lines},groupIndex)=>`<fieldset data-credit-group><legend>Factuur ${esc(invoice.number)} · ${esc(invoice.recipient?.name||'Factuurontvanger')}</legend>
    <label><span class="label">Creditfactuurnummer</span><input class="field" data-credit-number maxlength="40"></label>
    <ul>${lines.map((line,lineIndex)=>`<li><label class="calc-check"><input type="checkbox" data-credit-line value="${groupIndex}:${lineIndex}" checked> ${esc(line.description||line.id)} · ${esc(money(line.amountCents))} excl. btw</label>
     ${line.tax?`<small>Btw ${esc(line.tax.rate)}% ${esc(line.tax.code)}</small>`:`<label><span class="label">Btw op oorspronkelijke factuur (%)</span><input class="field" data-credit-rate type="number" step="0.0001" min="0" max="100"></label>
      <label><span class="label">Oorspronkelijke btw-code (indien vermeld)</span><input class="field" data-credit-code maxlength="40"></label>`}</li>`).join('')}</ul>
    </fieldset>`).join('')}
   <label><span class="label">Reden</span><textarea class="field" name="reason" required maxlength="500" rows="2"></textarea></label>
   <p data-credit-error role="alert" class="op-save-error" hidden></p>
   <div data-credit-preview hidden></div>
   <p class="subtext">Registratie bewaart de creditfactuur bij de order. Verzending en boeken in Yuki verlopen via je factuurprogramma.</p>
   <div class="actions"><button class="btn primary" type="submit">Preview bekijken</button><button class="btn" type="button" data-credit-back="${esc(order)}">Terug naar order</button></div>
   </form>`);
  active={order,groups,payload:null,busy:false};
 }

 function selection(form){
  const reason=text(form.elements.reason.value),notes=[];
  const preview=[];
  for(const [groupIndex,field] of [...form.querySelectorAll('[data-credit-group]')].entries()){
   const {invoice,lines}=active.groups[groupIndex];
   const picked=[...field.querySelectorAll('[data-credit-line]')].flatMap((box,index)=>{
    if(!box.checked)return [];
    const line=lines[index],row=box.closest('li'),rateInput=row.querySelector('[data-credit-rate]');
    const rate=line.tax?.rate??(rateInput?.value===''||!rateInput?.validity.valid?NaN:Number(rateInput.value));
    if(!Number.isFinite(rate))throw Error('Vul voor alle geselecteerde regels het oorspronkelijke btw-percentage in.');
    return [{...line,rate,code:line.tax?.code??text(row.querySelector('[data-credit-code]')?.value)}];
   });
   if(!picked.length)continue;
   const number=text(field.querySelector('[data-credit-number]').value);
   if(!numberPattern.test(number)||/^0+$/.test(number)||number.length>40)throw Error('Vul bij elke geselecteerde factuur een geldig creditfactuurnummer in.');
   notes.push({number,original:invoice.number,lines:picked.map(({id,rate,code})=>({id,rate,code}))});
   preview.push({invoice,number,picked});
  }
  if(!notes.length)throw Error('Vink minimaal één factuurregel aan.');
  if(new Set(notes.map(note=>key(note.number))).size!==notes.length)throw Error('Gebruik voor elke creditfactuur een eigen nummer.');
  if(!reason)throw Error('Vul de reden voor de creditfactuur in.');
  return {payload:{order:active.order,reason,notes},preview};
 }

 function previewHtml(preview){
  return preview.map(({invoice,number,picked})=>{
   const groups=new Map();
   let subtotal=0;
   for(const line of picked){
    const key=JSON.stringify([line.rate,line.code]),group=groups.get(key)||{rate:line.rate,cents:0};
    group.cents+=line.amountCents;
    groups.set(key,group);
    subtotal+=line.amountCents;
   }
   const vat=[...groups.values()].reduce((sum,group)=>sum+Math.sign(group.cents)*Math.round(Math.abs(group.cents)*group.rate/100),0);
   return `<section class="box"><h3>Creditfactuur ${esc(number)}</h3><p>Bij factuur ${esc(invoice.number)} · ${esc(invoice.recipient?.name||'')}</p>
    <ul>${picked.map(line=>`<li>${esc(line.description||line.id)} · ${esc(money(line.amountCents))}</li>`).join('')}</ul>
    <p>Excl. btw ${esc(money(subtotal))} · Btw ${esc(money(vat))} · Incl. btw <strong>${esc(money(subtotal+vat))}</strong></p></section>`;
  }).join('');
 }

 let active;
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-credit-order],[data-credit-back]');
  if(clientMode||!button||active?.busy)return;
  if(button.dataset.creditOrder)open(button.dataset.creditOrder);
  else OrderConversion.show(button.dataset.creditBack,{editable:true});
 });
 document.addEventListener('input',event=>{
  const form=event.target.closest?.('#credit-note-form');
  if(!form||!active)return;
  const boxes=[...form.querySelectorAll('[data-credit-line]')],all=form.querySelector('[data-credit-all]');
  if(event.target===all){for(const box of boxes)box.checked=all.checked;}
  else if(boxes.includes(event.target))all.checked=boxes.every(box=>box.checked);
  active.payload=null;
  form.querySelector('[data-credit-preview]').hidden=true;
  form.querySelector('[type=submit]').textContent='Preview bekijken';
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(clientMode||form.id!=='credit-note-form'||!active)return;
  event.preventDefault();
  if(active.busy)return;
  const button=form.querySelector('[type=submit]'),error=form.querySelector('[data-credit-error]');
  error.hidden=true;
  try{
   if(!active.payload){
    const {payload,preview}=selection(form),output=form.querySelector('[data-credit-preview]');
    active.payload=payload;
    output.innerHTML=previewHtml(preview);
    output.hidden=false;
    button.textContent='Creditfactuur registreren';
    return;
   }
   active.busy=true;
   button.disabled=true;
   const numbers=await CloudStorage.registerCreditNotes(active.payload);
   if(form.isConnected)OrderConversion.show(active.order,{editable:true});
   toast('Centraal geregistreerd: '+numbers.join(', '));
  }catch(reason){error.textContent=reason.message;error.hidden=false;}
  finally{active.busy=false;button.disabled=false;}
 });
 return {panel,available};
})();
