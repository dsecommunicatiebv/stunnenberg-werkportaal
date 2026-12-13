// Access history uses its own read-only archive and never enters the active planning.
const AccessOrders=(()=>{
 let promise=null,data=null,error='',planning=null;
 async function read(kind='orders'){
  const url='/api/orders/archive'+(kind==='orders'?'':'?kind='+kind);
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store'});
  const archive=await response.json();
  if(!response.ok)throw Error(archive.error||'Historisch archief ophalen mislukt.');
  return archive;
 }
 function ensure(){
  if(clientMode)return Promise.resolve();
  if(promise)return promise;
  promise=read().then(archive=>{
   if(!Array.isArray(archive.groups)||!archive.report)throw Error('Orderexport heeft een ongeldig formaat.');
   for(const group of archive.groups){
    if(archive.source==='MDB 102')group.sources.push(...group.lines.map(line=>line.order));
   }
   data=archive;error='';
  }).catch(reason=>{error=reason.message||'Orderexport ophalen mislukt.';})
   .finally(()=>{if(!clientMode&&view==='Orders zoeken')render();});
  return promise;
 }
 function groups(){return clientMode?[]:data?.groups||[];}
 function loadError(){
  if(error)return `<p class="subtext" role="alert">${esc(error)} <button type="button" class="textlink" data-orders-reload>Opnieuw proberen</button></p>`;
  return promise&&!data?'<p class="subtext" role="status">Historische orders worden geladen…</p>':'';
 }
 function planningData(){
  if(!planning)planning=read('planning').then(archive=>{
   if(!archive.groups||!Array.isArray(archive.unlinked))throw Error('Historische planning heeft een ongeldig formaat.');
   return archive;
  }).catch(reason=>{planning=null;throw reason;});
  return planning;
 }
 const hours=value=>value==null?'—':Number(value).toLocaleString('nl-NL',{maximumFractionDigits:2});
 const day=value=>value?DateFields.show(value):'—';
 const flag=value=>value===true?'Ja':value===false?'Nee':'Onbekend';
 const differences={
  lineDoneItemsOpen:'Orderregel staat klaar terwijl geplande items openstaan.',
  itemsDoneLineOpen:'Alle items staan klaar terwijl de orderregel openstaat.'
 };
 function lineTable(lines){
  if(!lines.length)return '';
  return `<h4>Status per orderregel</h4><div class="table-scroll"><table><thead><tr>
    <th>Orderregel</th><th>Planitems klaar</th><th>Planitems klaar op</th><th>Items klaar / totaal</th><th>Verschil</th>
   </tr></thead><tbody>${lines.map(line=>`<tr>
    <td>${esc(line.id)}</td><td>${flag(line.done)}</td><td>${esc(day(line.date))}</td>
    <td>${line.doneItems} / ${line.items}</td><td>${esc(differences[line.comparison]||'—')}</td></tr>`).join('')}</tbody></table></div>`;
 }
 function planTable(items){
  if(!items.length)return '<p>Geen gekoppelde planningsitems in MDB 102.</p>';
  return `<h4>Planningsitems</h4><div class="table-scroll"><table><thead><tr>
    <th>Werkdag</th><th>Order / regel</th><th>Activiteit</th><th>Medewerker / machine</th>
    <th>Geplande uren</th><th>Gewerkte uren</th><th>Item klaar</th><th>Item klaar op</th><th>Gereedgemeld</th><th>Status</th>
   </tr></thead><tbody>${items.map(item=>`<tr>
    <td>${esc(day(item.date))}</td><td>${esc(item.orderNumber||item.orderId||'—')} / ${esc(item.lineId||'—')}</td>
    <td>${esc(item.description||item.orderDescription||item.product||'—')}<small>${esc(item.work)}</small></td>
    <td>${esc([item.people,item.machine].filter(Boolean).join(' / ')||'—')}</td>
    <td>${esc(hours(item.planned))}</td><td>${esc(hours(item.worked))}</td>
    <td>${flag(item.itemDone)}</td><td>${esc(day(item.itemDoneDate))}</td>
    <td>${flag(item.reportedDone)}${item.reportedDoneDate?' · '+esc(day(item.reportedDoneDate)):''}</td>
    <td>${esc(item.status||'—')}</td></tr>`).join('')}</tbody></table></div>`;
 }
 async function showPlanning(key,container){
  container.textContent='Historische planning wordt geladen…';
  try{
   const archive=await planningData();
   if(container.isConnected)container.innerHTML=lineTable(archive.lineStatus?.[key]||[])+planTable(key===null?archive.unlinked:archive.groups[key]||[]);
  }catch(reason){
   if(container.isConnected){
    container.innerHTML=`<p role="alert">${esc(reason.message)} <button type="button" class="textlink" data-history-plans>Opnieuw proberen</button></p>`;
   }
  }
 }
 function planningSection(key){
  return `<section class="box" data-history-key="${esc(key)}"><h3>Historische planning</h3><div data-history-plan-results><button type="button" class="btn small" data-history-plans>Planningsregels tonen</button></div></section>`;
 }
 function historyLinks(){
  return data?.source==='MDB 102'?'<button type="button" class="textlink" data-history-unlinked>Planningsregels zonder gekoppelde orderregel</button>':'';
 }
 document.addEventListener('click',event=>{
  if(clientMode)return;
  if(event.target.closest?.('[data-orders-reload]')){promise=null;data=null;error='';ensure();render();return;}
  if(event.target.closest?.('[data-history-unlinked]')){
   showModal('Planningsregels zonder gekoppelde orderregel','<section class="box" data-history-key=""><div data-history-plan-results></div></section>');
   const container=document.querySelector('[data-history-plan-results]');
   if(container)void showPlanning(null,container);
   return;
  }
  const button=event.target.closest?.('[data-history-plans]');
  const container=button?.closest('[data-history-plan-results]');
  if(container)void showPlanning(container.closest('[data-history-key]').dataset.historyKey||null,container);
 });
 return {ensure,groups,loadError,planningSection,historyLinks};
})();
