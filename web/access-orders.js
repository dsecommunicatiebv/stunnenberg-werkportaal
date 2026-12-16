// Imported orders and their edits are loaded from Supabase.
const AccessOrders=(()=>{
 let promise=null,data=null,error='',editsError='';
 async function read(){
  const response=await fetch('/api/orders/archive',{credentials:'same-origin',cache:'no-store'});
  const archive=await response.json();
  if(!response.ok)throw Error(archive.error||'Orders ophalen mislukt.');
  return archive;
 }
 async function orderEdits(values){
  const response=await fetch('/api/orders/archive/edits',{credentials:'same-origin',cache:'no-store',
   ...(values?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}:{})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Ordergegevens opslaan mislukt.');
  return result;
 }
 function applyEdit(group,edit){
  return edit?{...group,description:edit.description,accessEdit:edit}:group;
 }
 function ensure(){
  if(clientMode)return Promise.resolve();
  if(promise)return promise;
  editsError='';
  promise=Promise.all([read(),orderEdits().catch(reason=>{editsError=reason.message;return {edits:[]};})]).then(([archive,changes])=>{
   if(!Array.isArray(archive.groups)||!archive.report)throw Error('Orderexport heeft een ongeldig formaat.');
   for(const group of archive.groups){
    if(archive.sourceRun)group.description=group.missingHead?'':group.sources[0]?.generalDescription||'';
    if(archive.source==='MDB 102')group.sources.push(...group.lines.map(line=>line.order));
   }
   const edits=new Map(changes.edits.map(edit=>[edit.key,edit]));
   data={...archive,groups:archive.groups.map(group=>applyEdit(group,edits.get(group.key)))};error='';
  }).catch(reason=>{error=reason.message||'Orderexport ophalen mislukt.';})
   .finally(()=>{if(!clientMode&&view==='Orders zoeken')render();});
  return promise;
 }
 function groups(){return clientMode?[]:data?.groups||[];}
 function loadError(){
  if(error)return `<p class="subtext" role="alert">${esc(error)} <button type="button" class="textlink" data-orders-reload>Opnieuw proberen</button></p>`;
  return promise&&!data?'<p class="subtext" role="status">Ordergegevens uit Supabase worden geladen…</p>':'';
 }
 function editOrder(group){
  if(!group.key.startsWith('access:102:')||group.missingHead)return '';
  if(editsError)return `<p class="note" role="alert">${esc(editsError)} <button type="button" class="textlink" data-orders-reload>Opnieuw proberen</button></p>`;
  const header=group.sources[0]||{};
  const refs=[...new Set([...String(header.reference||'').matchAll(/\bPO\s*(?:[- ]?(?:nummer|nr\.?)\s*)?[:#=]?\s*(\d{4,})\b/gi)].map(match=>match[1]))];
  const originalPo=String(header.po||'').trim();
  const po=group.accessEdit?.po??(originalPo&&!/^(?:0|—|-)$/u.test(originalPo)?originalPo:refs.length===1?refs[0]:'');
  const reference=group.accessEdit?.customerReference??header.reference??'';
  return `<details class="box order-preview-edit"><summary>Ordergegevens wijzigen</summary>
   <form id="access-order-edit" data-key="${esc(group.key)}" data-revision="${group.accessEdit?.revision||0}">
   <div class="form-grid">
    <label class="wide"><span class="label">Orderomschrijving</span><input class="field" name="description" maxlength="500" value="${esc(group.description)}"></label>
    <label><span class="label">PO-nummer</span><input class="field" name="po" maxlength="150" value="${esc(po)}"></label>
    <label><span class="label">Klantreferentie</span><textarea class="field" name="customerReference" maxlength="1000" rows="2">${esc(reference)}</textarea></label>
   </div>
   <p role="status" data-access-order-status hidden></p>
   <button type="submit" class="btn primary" data-save-action>Ordergegevens opslaan</button>
   </form></details>`;
 }
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(clientMode||form.id!=='access-order-edit')return;
  event.preventDefault();
  const button=form.querySelector('[type=submit]'),status=form.querySelector('[data-access-order-status]');
  if(button.disabled)return;
  button.disabled=true;status.hidden=true;
  try{
   const fields=new FormData(form);
   const edit=await orderEdits({key:form.dataset.key,revision:Number(form.dataset.revision),
    po:fields.get('po'),description:fields.get('description'),customerReference:fields.get('customerReference')});
   data.groups=data.groups.map(group=>group.key===edit.key?applyEdit(group,edit):group);
   const title=form.closest('.drawer')?.querySelector('[data-order-preview-title]');
   if(title)title.textContent=edit.description;
   form.dataset.revision=String(edit.revision);
   status.textContent='Ordergegevens opgeslagen.';
   status.hidden=false;
   if(view==='Orders zoeken')render();
  }catch(reason){
   status.textContent=reason.message;
   status.hidden=false;
  }finally{button.disabled=false;}
 });
 document.addEventListener('click',event=>{
  if(clientMode)return;
  if(event.target.closest?.('[data-orders-reload]')){promise=null;data=null;error='';ensure();render();return;}
 });
 return {ensure,groups,ready:()=>data!==null,loadError,editOrder};
})();
