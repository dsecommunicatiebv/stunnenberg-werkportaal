// Store only the selected source ID. Read its latest calculation when pasting.
const CalculationClipboard=(()=>{
 const storageKey='stunnenberg-calculatieregel-klembord';
 const engines=['calculation','printCalculation','vehicleCalculation','displayCalculation','clothCalculation'];
 const reusable=['type','route','subject','description','qty','format','material','materialRef','laminateRef',
  'panelRef','panelWithPrint','panelWithCutText','materialWish','glassApplication','vehicleWorkflow'];
 const productSpecs=['type','route','stickerMaterial','stickerSpecs','glassKind','glassSpecs','panelSpecs','clothSpecs','supplier'];
 const omitted=new Set(['approval','pricing','adjustments','reviewedAt','planned','planningExtras','photos','images','files',
  'projectPaths','workNotes','intakeNotes','memo','notes','orderReference','orderNumber','orderId','orderregelId',
  'orderedDate','confirmedDate','expectedDate','supplierOrderNumber','supplierInvoiceNumber','supplierOrderId',
  'orderDate','deliveryDate','invoice','invoiceId','invoiceNumber','customerNumber','customerName','client',
  'contactName','contactEmail','contactPhone','executionMode','executionAddress','executionAddressId','billing',
  'approvedSnapshot','history','purchaseOrder','billingSetup','po','kenteken','plate','vin','chassisnummer',
  'berijder','driver','vehicleDetails','vehicleData','vehicleSpecs','travelRoute','zonweringDetailId','confignr',
  'leverdatum','deliverTo','destination','receivedAt','address','postalCode','street','email','phone','company']);
 const label='Kopie van calculatieregel. Controleer materialen, aantallen, prijzen en werkzaamheden.';
 let draft=null;

 function source(id){
  if(id.startsWith('order-lookup:')&&typeof OrderSearch!=='undefined'){
   const [key,lineId]=JSON.parse(id.slice('order-lookup:'.length));
   return OrderSearch.clipboardSource(key,lineId);
  }
  const order=(db.orders||[]).find(row=>row.id===id);
  const request=order?(db.requests||[]).find(row=>row.id===(order.sourceRequestId||order.requestId)):(db.requests||[]).find(row=>row.id===id);
  if(!order)return request;
  const result={...order};
  for(const key of engines)if(request?.[key])result[key]=request[key];
  return result;
 }
 function selected(){
  try{return localStorage.getItem(storageKey)||'';}catch{return '';}
 }
 function copy(id){
  const line=source(id);
  if(!line||!engines.some(key=>line[key]))throw Error('Deze regel heeft geen herbruikbare calculatie.');
  localStorage.setItem(storageKey,id);
  toast('Regel naar klembord. Open het doeldossier of de doelorder en kies Plak regel klembord.');
 }
 function buttons(id,{disabledHint=false}={}){
  if(clientMode)return '';
  const line=source(id),available=line&&engines.some(key=>line[key]);
  if(!available&&!disabledHint)return '';
  return `<button type="button" class="btn small" data-calc-copy="${esc(id)}" ${available?'':'disabled title="Voor deze regel is geen broncalculatie beschikbaar"'}>Regel naar klembord</button>`;
 }
 function pasteButton(kind,id){
  return !clientMode?`<button type="button" class="btn small" data-calc-paste="${esc(id)}" data-calc-target="${kind}">Plak regel klembord</button>`:'';
 }
 function lookupButton(key,id){
  return buttons('order-lookup:'+JSON.stringify([key,id]),{disabledHint:true});
 }
 function toolbar(line){
  if(clientMode)return '';
  const order=(db.orderHeaders||[]).find(row=>String(row.orderNumber)===String(line.orderNumber)&&row.central);
  const dossier=!line.orderNumber&&line.dossierId&&Dossiers.get(line.dossierId);
  const paste=order&&!Dossiers.inactive(order)?pasteButton('order',order.orderNumber)
   :dossier&&editableDossier(dossier)?pasteButton('dossier',dossier.id):'';
  return `<div class="actions">${buttons(line.id,{disabledHint:true})}${paste}</div>`;
 }
 function quoteActions(lines){
  if(clientMode||!lines.length)return '';
  if(lines.length===1)return `<div class="actions">${buttons(lines[0].id,{disabledHint:true})}</div>`;
  return `<div aria-label="Offerteregels naar klembord">${lines.map(line=>`<div class="actions">
   <span>${esc(line.lineNumber||'')} · ${esc(line.subject)}</span>${buttons(line.id,{disabledHint:true})}</div>`).join('')}</div>`;
 }
 function inputs(line){
  const clone=Object.fromEntries(reusable.filter(key=>line[key]!==undefined).map(key=>[key,structuredClone(line[key])]));
  const ids=new Map();
  function clean(value){
   if(!value||typeof value!=='object')return;
   for(const key of Object.keys(value)){
    if(omitted.has(key)){delete value[key];continue;}
    if(key==='travel'){
     if(value.travel&&typeof value.travel==='object')Object.assign(value.travel,{enabled:false,to:'',hours:0,distance:0,route:null});
    }else if(key==='localId')value[key]=crypto.randomUUID();
    else if(key==='reviewed')value[key]=false;
    else if(key==='final')value[key]='';
    else if(key==='id'&&typeof value[key]==='string'){
     if(!ids.has(value[key]))ids.set(value[key],crypto.randomUUID());
     value[key]=ids.get(value[key]);
    }
    clean(value[key]);
   }
  }
  for(const key of engines)if(line[key]){
   clone[key]=structuredClone(line[key]);
   clean(clone[key]);
   clone[key].reviewed=false;
  }
  if(line.customerInput){
   clone.customerInput=Object.fromEntries(productSpecs.filter(key=>line.customerInput[key]!==undefined)
    .map(key=>[key,structuredClone(line.customerInput[key])]));
   clean(clone.customerInput);
  }
  if(line.zonweringDetails?.length){
   clone.zonweringDetails=structuredClone(line.zonweringDetails);
   clean(clone.zonweringDetails);
  }
  clone.subject=String(clone.subject||'Gekopieerde calculatieregel').trim().slice(0,500);
  return clone;
 }
 function editableDossier(dossier){
  return !Dossiers.lines(dossier.id).some(row=>row.orderNumber||['sent','approved','ordered','invoiced'].includes(row.status));
 }
 function targetDossier(id){
  const dossier=Dossiers.get(id);
  if(!dossier||!editableDossier(dossier))throw Error('Plak de regel in een bewerkbaar calculatieconcept.');
  return dossier;
 }
 function pasteDossier(id,line){
  const dossier=targetDossier(id);
  const now=new Date().toISOString();
  const row={...line,id:'A-'+crypto.randomUUID(),date:now.slice(0,10),createdAt:now,status:'calc',version:1,
   due:'In overleg',dueISO:'',files:[],missing:label,history:['Calculatieregel gekopieerd · '+now]};
  Dossiers.attach(row,dossier.id);
  db.requests.unshift(row);
  let stored=false;
  try{stored=save()!==false;}finally{if(!stored)db.requests=db.requests.filter(item=>item.id!==row.id);}
  if(!stored)throw Error('De nieuwe calculatieregel kon niet worden opgeslagen.');
  render();
  openDetail(row.id,'calculatie',true);
 }
 function currentLine(){
  const line=source(selected());
  if(!line||!engines.some(key=>line[key]))throw Error('Kopieer eerst een regel met een calculatie.');
  return line;
 }
 function showPaste(kind,id){
  const original=currentLine(),line=inputs(original);
  const target=kind==='order'?(db.orderHeaders||[]).find(header=>header.central&&String(header.orderNumber)===id):targetDossier(id);
  if(!target)throw Error('Open eerst een centrale order of een calculatieconcept.');
  if(line.type==='zonwering'&&!Zonwering.allowed(target.customerNumber))throw Error('Deze klant heeft geen toegang tot de aparte zonweringroute.');
  draft={id,kind,line,token:crypto.randomUUID()};
  showModal('Plak regel klembord',`
   <form id="calculation-clipboard-form">
    <p>${esc(kind==='order'?'Order '+id:target.title||'Calculatie')} · ${esc(target.client||'')}</p>
    <label><span class="label">Regelomschrijving</span><input class="field" name="subject" required maxlength="500" value="${esc(line.subject)}"></label>
    <label><span class="label">Aantal</span><input class="field" name="qty" type="number" step="0.001" min="0.001" max="999999" required value="${esc(line.qty||1)}"></label>
    ${kind==='order'?'<label><span class="label">Regelbedrag excl. btw</span><input class="field" name="price" type="number" required min="0" max="99999999.99" step="0.01"></label>':''}
    <p class="subtext">${label}</p>
    <p data-clipboard-error hidden role="alert"></p>
    <div class="actions"><button type="submit" class="btn primary">Regel plakken</button><button type="button" class="btn" data-action="close">Annuleren</button></div>
   </form>`);
 }
 document.addEventListener('click',e=>{
  if(clientMode)return;
  const button=e.target.closest?.('[data-calc-copy],[data-calc-paste]');
  if(!button?.dataset)return;
  try{
   if(button.dataset.calcCopy)copy(button.dataset.calcCopy);
   if(button.dataset.calcPaste)showPaste(button.dataset.calcTarget,button.dataset.calcPaste);
  }catch(error){toast(error.message);}
 });
 document.addEventListener('submit',async e=>{
  const form=e.target;
  if(form.id!=='calculation-clipboard-form'||clientMode||!draft)return;
  e.preventDefault();e.stopImmediatePropagation();
  const button=form.querySelector('[type=submit]'),error=form.querySelector('[data-clipboard-error]'),current=draft;
  if(button.disabled)return;
  button.disabled=true;error.hidden=true;
  try{
   const values=new FormData(form),line={...current.line,subject:String(values.get('subject')).trim(),qty:Number(values.get('qty'))};
   if(!line.subject||!Number.isFinite(line.qty)||line.qty<=0)throw Error('Vul een omschrijving en een positief aantal in.');
   if(current.kind==='order'){
    await CloudStorage.pasteOrderLine({orderNumber:current.id,token:current.token,line,price:values.get('price')});
    if(form.isConnected)OrderConversion.show(current.id,{editable:true});
   }else pasteDossier(current.id,line);
   if(draft===current)draft=null;
   toast('Nieuwe regel geplakt.');
  }catch(reason){error.textContent=reason.message;error.hidden=false;}
  finally{button.disabled=false;}
 },true);
 return {buttons,pasteButton,inputs,lookupButton,toolbar,quoteActions};
})();
