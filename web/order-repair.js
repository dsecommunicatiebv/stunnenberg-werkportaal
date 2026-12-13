const OrderRepair=(()=>{
 const steps=[
  ['Opmaak',['design'],/dtp|opmaak|ontwerp|vormgeving/i,'studio'],
  ['Prepress',['prepress','preprint'],/prepress|preprint/i,'studio'],
  ['Plotten',['cut'],/plot|summa rol/i,'machine'],
  ['Lamineren',['laminate'],/lamin/i,'machine'],
  ['Snijden',['flat'],/snij|contour/i,'machine'],
  ['Pellen',['pel'],/pell/i,'machine'],
  ['Frezen',['mill'],/frez|frezen/i,'machine'],
  ['Zagen',['saw'],/zaag|zagen/i,'machine'],
  ['Werkplaats',['workshop'],/werkplaats/i,'montage'],
  ['Locatie',['location'],/locatie/i,'montage'],
  ['Verzenden',['delivery'],/verzend|aflever/i,'delivery']
 ];
 const localDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'});
 const planStates={planned:'Gepland',overdue:'Plandatum verstreken, nog niet afgemeld',done:'Afgemeld'};
 function planned(line,plan,today=localDay.format(new Date())){
  const ids=new Set([line.id,line.sourceOrderregelId].filter(Boolean).map(String));
  const rows=plan.filter(task=>task.date&&!task.deleted&&!task.deletedAt&&
   !/^(?:deleted|verwijderd|cancelled|canceled|geannuleerd|vervallen|lost|verloren)$/i.test(task.status||'')&&
   [task.sourceLineId,task.order,task.orderregelid].some(id=>ids.has(String(id)))&&
   (!task.orderNumber||String(task.orderNumber)===String(line.orderNumber)));
  return rows.map(task=>{
   let position=steps.findIndex(([,codes])=>codes.includes(task.workCode));
   if(position<0&&!task.workCode)position=steps.findIndex(([, ,pattern])=>pattern.test(task.action||''));
   const step=steps[position];
   const date=DateFields.iso(task.date);
   const state=date&&date<today?(task.done?'done':'overdue'):'planned';
   return {label:step?.[0]||task.action||task.workCode||'Gepland',tone:step?.[3]||'extra',
    date:date||task.date,state,status:task.done?planStates.done:planStates[state],position:position<0?steps.length:position};
  }).sort((a,b)=>a.position-b.position||String(a.date).localeCompare(String(b.date)));
 }
 function badges(line,plan){
  const items=planned(line,plan);
  return items.length?`<ul class="order-plan-badges" aria-label="Geplande werkzaamheden">${items.map(item=>
   `<li class="order-plan-badge order-plan-badge-${item.tone} order-plan-badge-${item.state}" title="${esc(item.status)}">${esc(item.label)} <time datetime="${esc(item.date)}">${esc(DateFields.show(item.date))}</time><span class="visually-hidden"> · ${esc(item.status)}</span></li>`).join('')}</ul>`:'';
 }
 function open(number,copyId=''){
  const h=(db.orderHeaders||[]).find(item=>String(item.orderNumber)===String(number)&&item.central);
  const source=copyId?(db.orders||[]).find(item=>item.id===copyId&&String(item.orderNumber)===String(number)&&item.central):null;
  if(!h||copyId&&!source)return toast('Open eerst een centrale order en een geldige bronregel.');
  const route=source?.route||h.routes?.[0]||'Belettering';
  const candidates=[['order','Standaard factuurontvanger',BillingSetup.payer(h)],
   ['customer','Orderklant',BillingSetup.customerPayer(h)]];
  if(source)candidates.unshift(['source','Betaler oorspronkelijke regel',BillingSetup.payer(h,source)]);
  const payerOptions=new Map();
  for(const [choice,role,target] of candidates){
   const key=BillingSetup.payerKey(target);
   if(target.customerNumber&&!payerOptions.has(key))payerOptions.set(key,{choice,role,target,key});
  }
  showModal(source?'Kopiëren als herstelregel':'Herstelregel toevoegen',`
   <form id="order-repair-form" data-order="${esc(number)}" data-copy="${esc(copyId)}" data-token="${esc(crypto.randomUUID())}">
    <section class="box">
     <p>Order ${esc(number)} · ${esc(h.title||'')}</p>
     <label><span class="label">Omschrijving herstelwerk</span><input class="field" name="subject" maxlength="500" value="${esc(source?.subject||'')}" required></label>
     <label><span class="label">Klacht en uit te voeren herstel</span><textarea class="field" name="memo" rows="4" maxlength="4000"></textarea></label>
     <div class="form-grid">
      <label><span class="label">Aantal</span><input class="field" name="qty" type="number" min="0.001" max="999999" step="0.001" value="${esc(source?.qty??1)}" required></label>
      <label><span class="label">Werkroute</span>${source?`<input class="field" name="route" readonly value="${esc(route)}">`:
       `<select class="field" name="route"><option ${route==='Belettering'?'selected':''}>Belettering</option><option ${route==='Drukwerk'?'selected':''}>Drukwerk</option></select>`}</label>
     </div>
     <label><span class="label">Gewenste hersteldatum</span><input class="field" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" name="due"></label>
     <label class="calc-check"><input name="billable" type="checkbox"> Dit herstel wordt gefactureerd</label>
     <label data-repair-price hidden><span class="label">Regelbedrag excl. btw</span><input class="field" name="price" type="number" min="0.01" max="99999999.99" step="0.01"></label>
     <label data-repair-payer hidden><span class="label">Bevestig de factuurontvanger</span>
      <select class="field" name="payerChoice"><option value="">Kies de betaler</option>
       ${[...payerOptions.values()].map(({choice,role,target,key})=>`<option value="${esc(choice)}" data-key="${esc(key)}">${esc(role)} · ${esc(BillingSetup.payerName(target))}</option>`).join('')}
      </select></label>
     <p class="subtext">Kosteloos herstel krijgt bij afmelding de status 0-factuur.</p>
    </section>
    <p class="op-save-error" role="alert" data-repair-error hidden></p>
    <div class="actions"><button class="btn primary" type="submit" data-save-action>Herstelregel opslaan</button>
    <button class="btn" type="button" data-repair-back="${esc(number)}">Terug naar order</button></div>
   </form>`);
 }
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-order-repair],[data-repair-back],[data-repair-plan],[data-repair-buy]');
  if(!button?.dataset||clientMode)return;
  if(button.dataset.repairBack)return OrderConversion.show(button.dataset.repairBack,{editable:true});
  if(button.dataset.orderRepair)return open(button.dataset.orderRepair,button.dataset.repairCopy);
  const line=(db.orders||[]).find(item=>item.id===(button.dataset.repairPlan||button.dataset.repairBuy));
  if(!line?.repair)return;
  if(button.dataset.repairPlan)return OrderPlanning.open(line.route+':'+line.orderNumber,{lineId:line.id});
  if(typeof PurchaseOrders!=='undefined')return PurchaseOrders.forOrderLine(line);
 });
 document.addEventListener('change',event=>{
  const field=event.target,form=field.form;
  if(form?.id!=='order-repair-form'||field.name!=='billable')return;
  form.querySelector('[data-repair-price]').hidden=!field.checked;
  form.elements.price.required=field.checked;
  form.querySelector('[data-repair-payer]').hidden=!field.checked;
  form.elements.payerChoice.required=field.checked;
  if(!field.checked)form.elements.payerChoice.value='';
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id!=='order-repair-form'||clientMode)return;
  event.preventDefault();
  const button=form.querySelector('[type=submit]'),error=form.querySelector('[data-repair-error]');
  if(button.disabled)return;
  const fields=new FormData(form),values={orderNumber:form.dataset.order,copyId:form.dataset.copy,token:form.dataset.token,
   subject:fields.get('subject'),memo:fields.get('memo'),route:fields.get('route'),qty:fields.get('qty'),
   billable:fields.has('billable'),price:fields.get('price'),due:DateFields.iso(fields.get('due')),payerChoice:fields.get('payerChoice'),
   payerKey:form.elements.payerChoice.selectedOptions[0]?.dataset.key||''};
  button.disabled=true;
  error.hidden=true;
  try{
   await CloudStorage.addOrderRepair(values);
   if(form.isConnected)OrderConversion.show(values.orderNumber,{editable:true});
   toast('Herstelregel opgeslagen.');
  }catch(reason){error.hidden=false;error.textContent=reason.message;}
  finally{button.disabled=false;}
 });
 return {badges,planned};
})();
