const SupplierPriceUpdates=(()=>{
 function date(value){
  const dateOnly=value.length===10;
  return new Date(dateOnly?value+'T12:00:00Z':value).toLocaleString('nl-NL',{
   timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',
   ...(dateOnly?{}:{hour:'2-digit',minute:'2-digit'})
  });
 }

 function resultText(result){
  if(result?.outcome==='compared')return result.changes+' prijswijzigingen gevonden'+(result.review?' · '+result.review+' ter controle':'');
  if(result?.outcome==='no-changes')return result.review?'Geen prijswijzigingen · '+result.review+' ter controle':'Geen prijswijzigingen';
  if(result?.outcome==='failed')return 'Laatste controle mislukt';
  return '';
 }

 function resultFor(result,latest,previous){
  const status=resultText(result);
  return status&&(!latest?.lastUpdatedAt||Date.parse(result.at)>=Date.parse(latest.lastUpdatedAt))
   ?status:latest?.summary||previous?.summary||'Nog geen prijsupdate vastgelegd';
 }

 function checkDateText(result){
  const checkedAt=result?.lastCheckedAt;
  return checkedAt?'Laatste geslaagde prijscheck: '+date(checkedAt):'';
 }

 function latestProcessing(updates){
  const suppliers=typeof MaterialCatalog==='undefined'?null:MaterialCatalog.priceUpdateSuppliers();
  if(suppliers===false)return '<p class="subtext" role="status">De prijsupdate-instellingen zijn tijdelijk niet bereikbaar.</p>';
  if(!suppliers)return '<p class="subtext" role="status">Instellingen voor prijsupdates ophalen uit de centrale catalogus…</p>';
  if(!suppliers.length)return '<p class="subtext">Voor geen enkele leverancier is prijsupdate ingeschakeld.</p>';
  return `<div class="table-scroll"><table>
   <thead><tr><th scope="col">Actie</th><th scope="col">Laatste geslaagde prijsupdate</th><th scope="col">Resultaat</th><th scope="col">Beheer</th></tr></thead>
   <tbody>${suppliers.map(({id,key,name,result})=>{
    const latest=MaterialCatalog.importSummary(key||id);
    const previous=updates[key],lastUpdate=latest?.lastUpdatedAt||previous?.lastUpdatedAt||previous?.date;
    return `<tr><th scope="row">${key?`<button type="button" class="btn primary" data-supplier-import="${esc(key)}"
     aria-label="Prijsupdate ${esc(name)}">${esc(name)}</button>`:esc(name)}</th>
     <td>${lastUpdate?esc(date(lastUpdate)):'—'}</td>
     <td><span data-supplier-result="${esc(key||id)}">${key?esc(resultFor(result,latest,previous)):'Prijsupdate nog niet ingericht'}</span>
     ${key==='panelVision'?'<div class="subtext" data-panel-vision-check-date>'+esc(checkDateText(result))+'</div>':''}</td>
     <td><button type="button" class="btn small" data-remove-price-supplier="${esc(id)}"
      aria-label="${esc(name)} uit de updatelijst verwijderen">Verwijderen</button></td></tr>`;
   }).join('')}</tbody></table></div>`;
 }

 function updateSupplierChoices(form){
  const query=form.elements.search.value.trim().toLocaleLowerCase('nl');
  const suppliers=(MaterialCatalog.priceUpdateSuppliers(false)||[]).filter(s=>s.name.toLocaleLowerCase('nl').includes(query)||s.id.includes(query));
  const select=form.elements.supplier;
  const selected=select.value;
  select.innerHTML=`<option value="">${suppliers.length?'Kies een leverancier':'Geen leveranciers gevonden'}</option>`+
   suppliers.map(({id,name})=>`<option value="${esc(id)}">${esc(name)}</option>`).join('');
  if(suppliers.some(s=>s.id===selected))select.value=selected;
  if(query&&suppliers.length===1)select.value=suppliers[0].id;
 }

 document.addEventListener('click',event=>{
  if(clientMode)return;
  if(event.target.closest('[data-add-price-supplier]')){
   showModal('Leverancier toevoegen',`<form id="price-update-supplier-form">
    <div class="form-grid">
     <label><span class="label">Zoek leverancier</span><input type="search" class="field" name="search" autocomplete="off"></label>
     <label><span class="label">Leverancier</span><select class="field" name="supplier" required></select></label>
    </div>
    <p data-price-supplier-feedback role="status"></p>
    <div class="actions"><button type="submit" class="btn primary" data-save-action>Toevoegen aan updatelijst</button></div>
   </form>`);
   const form=document.getElementById('price-update-supplier-form');
   updateSupplierChoices(form);
   form.elements.search.addEventListener('input',()=>updateSupplierChoices(form));
   form.elements.search.focus();
   return;
  }
  const remove=event.target.closest('[data-remove-price-supplier]');
  if(!remove)return;
  const supplier=(MaterialCatalog.priceUpdateSuppliers()||[]).find(s=>s.id===remove.dataset.removePriceSupplier);
  if(!supplier)return;
  showModal('Leverancier uit updatelijst verwijderen',`<form id="price-update-supplier-form" data-remove>
   <input type="hidden" name="supplier" value="${esc(supplier.id)}">
   <p>${esc(supplier.name)} uit de updatelijst halen?</p>
   <p data-price-supplier-feedback role="status"></p>
   <div class="actions"><button type="submit" class="btn primary">Uit updatelijst verwijderen</button></div>
  </form>`);
 });

 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(clientMode||form.id!=='price-update-supplier-form')return;
  event.preventDefault();
  const button=form.querySelector('button[type="submit"]');
  if(button.disabled)return;
  const enabled=!form.hasAttribute('data-remove');
  button.disabled=true;
  try{
   await MaterialCatalog.setPriceUpdateSupplier(form.elements.supplier.value,enabled);
   if(form.isConnected)closeModal();
   render();
   toast(enabled?'Leverancier toegevoegd aan de updatelijst.':'Leverancier uit de updatelijst gehaald.');
  }catch(error){form.querySelector('[data-price-supplier-feedback]').textContent=error.message;}
  finally{button.disabled=false;}
 });

 function renderResult(key,result){
  const cell=document.querySelector('[data-supplier-result="'+key+'"]');
  if(cell)cell.textContent=resultFor(result,MaterialCatalog.importSummary(key),AccessCatalog.supplierPriceUpdates?.[key]);
  if(key==='panelVision'){
   const checkDate=document.querySelector('[data-panel-vision-check-date]');
   if(checkDate)checkDate.textContent=checkDateText(result);
  }
 }

 function matchingDetails(status){
  return `<details class="box supplier-price-details"><summary>Koppeling snijfolies</summary>
   <p>De prijscode, leverancier en rolbreedte bepalen welke groepsprijs bij een snijfolie hoort.</p>
   ${status.map(s=>`
    <div class="calc-line"><span>${esc(s.supplier)}</span><strong>${s.linked} van ${s.total} kleuren gekoppeld</strong></div>
    ${s.review.length?`<details><summary>${s.review.length} koppelingen controleren</summary>
     <div class="table-scroll"><table>
      <thead><tr><th>Kleur</th><th>Prijscode</th><th>Breedte</th><th>Reden</th></tr></thead>
      <tbody>${s.review.map(m=>`<tr><td>${esc(m.code+' · '+m.name)}</td><td>${esc(m.group)}</td>
       <td>${esc(m.width)} cm</td><td>${esc(m.priceGroupStatus)}</td></tr>`).join('')}</tbody>
     </table></div></details>`:''}`).join('')}
   <p class="subtext">De groepsprijs wijzig je onder Materialen → Prijsgroepen snijfolie. Een expliciet handmatig ingestelde kleurprijs blijft voorrang houden.</p>
  </details>`;
 }

 function reviewDetails(review){
  if(!review.length)return '';
  return `<details class="box supplier-price-details"><summary>Leveranciersprijzen ter controle (${review.length})</summary>
   <p>Bij deze groepen wijken prijzen, artikelnummers of breedtes af. De bestaande groepsprijs blijft staan.</p>
   <div class="table-scroll"><table>
    <thead><tr><th>Leverancier</th><th>Prijscode</th><th>Reden</th></tr></thead>
    <tbody>${review.map(g=>`<tr><td>${esc(g.supplier)}</td><td>${esc(g.group)}</td><td>${esc(g.reason)}</td></tr>`).join('')}</tbody>
   </table></div>
  </details>`;
 }

 function page(){
  const updates=AccessCatalog.supplierPriceUpdates||{};
  const central=typeof MaterialCatalog!=='undefined'&&MaterialCatalog.ready();
  const status=typeof FoilPrices!=='undefined'?FoilPrices.status():[];
  return `<div class="supplier-price-overview">
   <div class="actions"><button type="button" class="btn" data-add-action data-add-price-supplier
    ${MaterialCatalog.priceUpdateSuppliers(false)?.length?'':'disabled'}>Leverancier toevoegen</button></div>
   ${latestProcessing(updates)}
   ${central?'<p class="subtext">Prijsupdates worden per artikel opgeslagen in Supabase.</p>':matchingDetails(status)}
   ${central?'':reviewDetails(AccessCatalog.cutPriceGroupReview||[])}
  </div>`;
 }
 return {page,renderResult};
})();
