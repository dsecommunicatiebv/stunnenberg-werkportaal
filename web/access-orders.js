// Imported orders and their edits are loaded from Supabase.
const AccessOrders=(()=>{
 let promise=null,data=null,error='',editsError='';
 const direct=new Map(),pending=new Map();
 let orders=[];
 async function orderRequest(url,{message,options={},retry=false}){
  for(let attempt=0;;attempt++){
   let response,result;
   try{
    response=await fetch(url,{credentials:'same-origin',cache:'no-store',...options});
    result=await response.json().catch(()=>null);
   }catch{
    if(retry&&attempt===0)continue;
    throw Error(message+' Controleer je verbinding en probeer het opnieuw.');
   }
   if(response.status===401)throw Error('Je sessie is verlopen. Meld je opnieuw aan.');
   if(response.status===403)throw Error(result?.error||'Je hebt geen toegang tot deze ordergegevens.');
   if(retry&&attempt===0&&(response.status>=500||response.ok&&result===null))continue;
   if(!response.ok||result===null)throw Error(result?.error||(message+' Probeer het opnieuw.'));
   return result;
  }
 }
 function refreshGroups(){
  const groups=new Map((data?.groups||[]).map(group=>[group.key,group]));
  for(const rows of direct.values())for(const row of rows)groups.set(row.key,row);
  orders=[...groups.values()];
 }
 function lookup(number){
  if(clientMode||!(/^[1-9][0-9]{0,14}$/).test(number))return Promise.resolve([]);
  if(direct.has(number))return Promise.resolve(direct.get(number));
  if(pending.has(number))return pending.get(number);
  const request=orderRequest('/api/orders/lookup?'+new URLSearchParams({number}),{
   message:'De order kon niet worden opgehaald.',retry:true
  }).then(result=>{
    if(!Array.isArray(result.groups))throw Error('Het portaal ontving ongeldige ordergegevens. Probeer het opnieuw.');
    direct.set(number,result.groups);
    refreshGroups();
    return result.groups;
   }).finally(()=>pending.delete(number));
  pending.set(number,request);
  return request;
 }
 function orderEdits(values){
  return orderRequest('/api/orders/archive/edits',{
   message:values?'De ordergegevens konden niet worden opgeslagen.':'De opgeslagen ordergegevens konden niet worden opgehaald.',
   options:values?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}:{}
  });
 }
 function applyEdit(group,edit){
  return edit?{...group,description:edit.description,accessEdit:edit}:group;
 }
 function ensure(){
  if(clientMode)return Promise.resolve();
  if(promise)return promise;
  editsError='';
  const archive=orderRequest('/api/orders/archive',{message:'De orderlijst kon niet worden opgehaald.'});
  promise=Promise.all([archive,orderEdits().catch(reason=>{editsError=reason.message;return {edits:[]};})]).then(([archive,changes])=>{
   if(!Array.isArray(archive.groups)||!archive.report)throw Error('Orderexport heeft een ongeldig formaat.');
   for(const group of archive.groups){
    if(archive.sourceRun)group.description=group.missingHead?'':group.sources[0]?.generalDescription||'';
    if(archive.source==='MDB 102')group.sources.push(...group.lines.map(line=>line.order));
   }
   const edits=new Map(changes.edits.map(edit=>[edit.key,edit]));
   data={...archive,groups:archive.groups.map(group=>applyEdit(group,edits.get(group.key)))};error='';
   refreshGroups();
  }).catch(reason=>{error=reason.message||'Orderexport ophalen mislukt.';})
   .finally(()=>{if(!clientMode&&view==='Orders zoeken')render();});
  return promise;
 }
 function groups(){return clientMode?[]:orders;}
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
   const update=group=>group.key===edit.key?applyEdit(group,edit):group;
   if(data)data.groups=data.groups.map(update);
   for(const [number,rows] of direct)direct.set(number,rows.map(update));
   refreshGroups();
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
  if(event.target.closest?.('[data-orders-reload]')){promise=null;data=null;error='';refreshGroups();ensure();render();return;}
 });
 return {ensure,lookup,groups,ready:()=>data!==null,loadError,editOrder};
})();
