const OrderProjects=(()=>{
 const folders={supplied:'Aangeleverd',photos:"Foto's",design:'Ontwerp',proofs:'Proeven'};
 const projectsRoot='P:\\Projects';
 const diskNames={supplied:'aangeleverd',photos:"foto's",design:'ontwerp',proofs:'proeven'};
 const projectEntry=header=>(header.workflowHistory||[]).findLast(event=>event.action==='orderProjectsChanged');
 const segment=(value,separator)=>String(value??'').normalize('NFC').trim()
  .replace(/[<>:"/\\|?*\x00-\x1f]+/g,separator).replace(/\s+/g,separator).replace(/[. ]+$/,'');
 function description(value){
  const name=segment(value,'_');
  if(!name||!/[\p{L}\p{N}]/u.test(name)||name.length>100)throw Error('Vul een mapomschrijving in van maximaal 100 tekens.');
  return name;
 }
 function vehicleOrder(header,lines=(db.orders||[]).filter(line=>
  String(line.orderNumber||String(line.id??'').split('-')[0])===String(header.orderNumber)&&(!header.central||line.central))){
  return typeof MontageVehicle!=='undefined'&&Object.keys(orderFolderScope(header.client,header.customerNumber)).length>0&&[header,...lines].some(MontageVehicle.vehicleWork);
 }
 function orderFolderScope(client,number){
  const scope=typeof FleetCustomerSettings==='undefined'?ProjectFleets.effectiveScope(client,number):FleetCustomerSettings.scope(client,number);
  return Object.fromEntries(Object.entries(scope).map(([manager,names])=>[manager,names.filter(name=>ProjectFleets.includes(manager,name))]).filter(([,names])=>names.length));
 }
 function fleetSelection(values){
  const {fleetManager:manager,fleetCustomer:customer}=values;
  if(!ProjectFleets.includes(manager,customer))throw Error('Kies een wagenparkbeheerder en een klant van die beheerder.');
  return {manager,customer};
 }
 function customerOptions(manager,selected,scoped=ProjectFleets.customers){
  const names=Object.hasOwn(scoped,manager)?scoped[manager]:[];
  return '<option value="">'+(names.length?'Kies een klant':'Kies eerst een beheerder')+'</option>'+names.map(name=>
   `<option value="${esc(name)}" ${name===selected?'selected':''}>${esc(name)}</option>`).join('');
 }
 function fleetFields(header){
  const [, , route, manager, customer]=(projectEntry(header)?.root||'').split('\\');
  return route===ProjectFleets.root?fleetSelectFields(manager,customer,header.client,header.customerNumber):fleetSelectFields('','',header.client,header.customerNumber);
 }
 function fleetSelectFields(manager='',customer='',client,number){
  const scoped=client===undefined?ProjectFleets.customers:orderFolderScope(client,number),managers=Object.keys(scoped);
  const initial=Object.hasOwn(scoped,manager)?manager:client!==undefined&&managers.length===1?managers[0]:'';
  const names=scoped[initial]||[],initialCustomer=names.includes(customer)?customer:client!==undefined&&names.length===1?names[0]:'';
  return `<label><span class="label">Wagenparkbeheerder</span><select class="field" name="fleetManager" required ${client===undefined?'':`data-fleet-order-client="${esc(client)}" data-fleet-order-number="${esc(number??'')}"`}>
   <option value="">Kies een beheerder</option>${managers.map(name=>
    `<option value="${esc(name)}" ${name===initial?'selected':''}>${esc(name)}</option>`).join('')}</select></label>
   <label><span class="label">Klant in het wagenpark</span><select class="field" name="fleetCustomer" required ${initial?'':'disabled'}>
    ${customerOptions(initial,initialCustomer,scoped)}</select></label>`;
 }
 function generated(header,value,fleet){
  const number=String(header.orderNumber),name=description(value);
  let parent;
  if(fleet){
   if(!/^\d{6}$/.test(number))throw Error('Ordernummer ontbreekt voor de projectmappen.');
   const {manager,customer}=fleet;
   if(!ProjectFleets.includes(manager,customer))throw Error('Kies een geldige wagenparkbeheerder en klant.');
   parent=[ProjectFleets.root,manager,customer];
  }else{
   const client=segment(header.client,' '),created=new Date(header.createdAt);
   if(!/^\d{6}$/.test(number)||!client||!Number.isFinite(created.getTime()))throw Error('Ordernummer, klant of aanmaakdatum ontbreekt voor de projectmappen.');
   const year=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',year:'numeric'}).format(created);
   parent=['• '+year,client,'• '+number.slice(0,3)];
  }
  const root=[projectsRoot,...parent,number+'_'+name].join('\\');
  return {action:'orderProjectsChanged',root,locations:paths(Object.fromEntries(Object.entries(diskNames).map(([key,folder])=>[key,root+'\\'+folder])))};
 }
 async function setup(header){
  const root=projectEntry(header)?.root;
  if(!root)throw Error('Deze order heeft geen automatisch opgebouwde projectmap.');
  const res=await fetch('/api/orders/projects/setup',{method:'POST',credentials:'same-origin',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({path:root})});
  const data=await res.json().catch(()=>null);
  if(!res.ok||data?.ready!==true)throw Error(data?.error||'De projectmappen zijn nog niet aangemaakt.');
 }
 function recordLocations(header,entry,history){
  return header.central?CloudStorage.saveOrderProjects(header.id,entry,history):OrderAddresses.recordChange(header,entry,history);
 }
 async function configure(header,value,{replace=false,history=header.workflowHistory,fleet}={}){
  const previous=locations(header);
  if(replace||!Object.values(previous).some(Boolean)){
   const next=generated(header,value,fleet);
   try{
    if(JSON.stringify(previous)!==JSON.stringify(next.locations)||projectEntry(header)?.root!==next.root){
     await recordLocations(header,next,history);
    }
   }
   catch(error){throw Error('De mappaden van order '+header.orderNumber+' zijn nog niet opgeslagen. '+error.message);}
  }
  const current=headerFor(String(header.orderNumber))||header;
  if(!projectEntry(current)?.root)return 'Deze order heeft al eigen maplocaties.';
  try{await setup(current);return 'Projectmappen staan op P:.';}
  catch(error){return 'Mappaden opgeslagen. '+error.message;}
 }
 const legacy={supplied:'locAangeleverd',photos:'locFotos',design:'locOntwerp',proofs:'locProeven'};
 const sessions=new WeakMap(),openedCounts=new WeakSet();
 const headerFor=number=>(db.orderHeaders||[]).find(h=>String(h.orderNumber)===number);
 const normalize=path=>String(path??'').trim().replaceAll('/','\\').replace(/\\+$/,'');
 function locations(header){
  const selected=projectEntry(header)?.locations;
  return Object.fromEntries(Object.keys(folders).map(key=>[key,normalize(selected?.[key]??header[legacy[key]])]));
 }
 function paths(values){
  return Object.fromEntries(Object.entries(folders).map(([key,label])=>{
   const path=normalize(values[key]);
   if(path&&(!/^P:\\Projects\\[^\\]+(?:\\[^\\]+)*$/i.test(path)||path.length>450||
    path.split('\\').slice(2).some(part=>/^[. ]+$|[<>:"|?*\x00-\x1f]|[. ]$|^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(part)))){
    throw Error(label+': kies een map onder P:\\Projects.');
   }
   return [key,path];
  }));
 }
 function panel(header,planning,editable,orderLabel=''){
  return `<section class="box order-projects" data-order-projects="${esc(header.orderNumber)}" data-projects-archive-key="${esc(header.archiveKey||'')}" data-projects-editable="${editable}">
   <div class="actions order-project-toolbar" role="group" aria-label="Projectmappen">
    <strong>Projectmappen</strong>
    ${editable?'<button class="btn small" type="button" data-order-project-generate>Aanmaken</button>':''}
    ${Object.entries(folders).map(([key,label])=>`<button class="btn order-project-folder" type="button" data-order-project-folder="${key}" aria-expanded="false">
     ${label}<span class="order-project-count" data-project-file-count aria-label="Aantal bestanden onbekend" title="Aantal bestanden onbekend">—</span>
    </button>`).join('')}
    ${planning}${orderLabel}
   </div>
   <div data-order-project-content hidden aria-live="polite"></div>
  </section>`;
 }
 function editDescription(header){
  if(typeof FleetCustomerSettings!=='undefined'&&!FleetCustomerSettings.ready())return FleetCustomerSettings.whenReady(()=>editDescription(header));
  const number=String(header.orderNumber),prefix=number+'_',root=projectEntry(header)?.root||'';
  const fleet=vehicleOrder(header);
  const folder=root.split('\\').at(-1),suggestion=folder.startsWith(prefix)?folder.slice(prefix.length):String(header.title||'').slice(0,100);
  showModal('Projectmappen aanmaken',`<form id="order-projects-form" class="box">
   ${fleet?`<div class="form-grid">${fleetFields(header)}</div>`:''}
   <label><span class="label">Ordermapnaam</span>
    <input class="field" name="projectDescription" maxlength="100" required value="${esc(suggestion)}" placeholder="Kropman_Peugeot_308_Z-888-BV"></label>
   <p class="note" data-projects-error hidden role="alert"></p>
   <div class="actions"><button type="submit" class="btn primary">Aanmaken</button>
    <button type="button" class="btn" data-return-existing-order="${esc(number)}">Terug naar order</button></div>
  </form>`,'Order '+number);
  sessions.set(document.querySelector('#order-projects-form'),{header,generate:true,fleet,history:structuredClone(header.workflowHistory)});
 }
 async function readFolder(path,{countOnly=false,archiveKey='',folder=''}={}){
  const url=archiveKey?'/api/orders/projects/imported?'+new URLSearchParams({archiveKey,folder}):
   '/api/orders/projects?path='+encodeURIComponent(path);
  const response=await fetch(url+(countOnly?'&count=1':''),{credentials:'same-origin',cache:'no-store'});
  const reply=await response.json().catch(()=>null);
  if(!response.ok||!reply||!countOnly&&!Array.isArray(reply.entries))throw Error(reply?.error||'De map kon niet worden gelezen. Probeer het opnieuw.');
  return reply;
 }
 function countBadge(button,value,label){
  const badge=button.querySelector('[data-project-file-count]');
  if(!badge)return;
  badge.textContent=value;
  badge.title=label;
  badge.setAttribute('aria-label',label);
 }
 function showCount(button,result){
  const count=result?.fileCount,exact=result?.fileCountExact!==false;
  const known=Number.isSafeInteger(count)&&count>=0&&(exact||count>0);
  const label=!known?'Aantal bestanden onbekend':(exact?'':'Minstens ')+count+(count===1?' bestand':' bestanden');
  countBadge(button,known?(exact?'':'≥')+count:'—',label);
 }
 async function hydrate(header,section){
  const {archiveKey,projectFolders}=header;
  const assigned=archiveKey?projectFolders:locations(header),requests=new Map();
  await Promise.all(Array.from(section?.querySelectorAll?.('[data-order-project-folder]')||[],async button=>{
   const folder=button.dataset.orderProjectFolder,path=assigned?.[folder];
   if(assigned&&!path){
    countBadge(button,'—','Geen map gekoppeld');
    return;
   }
   countBadge(button,'…','Aantal bestanden ophalen');
   const key=archiveKey?folder:path;
   if(!requests.has(key))requests.set(key,readFolder(path,{countOnly:true,archiveKey,folder}).catch(()=>null));
   const count=await requests.get(key);
   if(section.isConnected&&!openedCounts.has(button))showCount(button,count);
  }));
 }
 async function browse(form,path){
  const session=sessions.get(form),token=++session.sequence;
  const body=form.querySelector('[data-project-picker-content]'),current=form.querySelector('[data-project-picker-path]');
  current.textContent=path;
  body.textContent='Mappen ophalen…';
  const up=form.querySelector('[data-project-picker-up]');
  up.disabled=path===projectsRoot;
  form.querySelector('[data-project-picker-use]').disabled=path===projectsRoot;
  session.path=path;
  try{
   const reply=await readFolder(path);
   if(!form.isConnected||session.sequence!==token)return;
   const foldersOnly=reply.entries.filter(entry=>entry.directory&&typeof entry.name==='string'&&!/^(?:\.|\.\.)$|[\\/]/.test(entry.name));
   body.innerHTML=foldersOnly.length?foldersOnly.map(entry=>
    `<button type="button" class="btn small" data-project-picker-child="${esc(entry.name)}">${esc(entry.name)}</button>`).join(''):'Geen submappen.';
   if(reply.truncated)body.insertAdjacentHTML('beforeend','<p>Alleen de eerste 500 items worden getoond.</p>');
  }catch(error){if(form.isConnected&&session.sequence===token)body.textContent=error.message;}
 }
 function pick(header,key){
  if(!Object.hasOwn(folders,key))return;
  showModal(folders[key]+' · map kiezen',`<form id="order-projects-form" class="box">
   <div class="actions"><button type="button" class="btn small" data-project-picker-up>Omhoog</button>
    <button type="button" class="btn small" data-project-picker-use>Gebruik deze map</button>
    <span data-project-picker-path></span></div>
   <div class="directory-results" data-project-picker-content aria-live="polite"></div>
   <label><span class="label">Maplocatie</span><input class="field" name="path" maxlength="450" required value="${esc(locations(header)[key])}" placeholder="P:\\Projects\\…"></label>
   <p class="note" data-projects-error hidden role="alert"></p>
   <div class="actions"><button type="submit" class="btn primary">Map koppelen</button>
    <button type="button" class="btn" data-return-existing-order="${esc(header.orderNumber)}">Terug naar order</button></div>
  </form>`,'Order '+header.orderNumber);
  const form=document.querySelector('#order-projects-form');
  sessions.set(form,{header,key,history:structuredClone(header.workflowHistory),sequence:0});
  return browse(form,projectsRoot);
 }
 const previewFormats={supplied:/\.(?:pdf|jpe?g|png|gif|webp)$/i,photos:/\.jpe?g$/i,design:/\.pdf$/i,proofs:/\.pdf$/i};
 async function previewFile(header,name,folder){
  const dialog=document.createElement('dialog'),controller=new AbortController();
  dialog.className='pc-dialog order-project-preview';
  dialog.setAttribute('aria-label','Projectbestand bekijken');
  dialog.innerHTML=`<div class="pc-heading"><h3>${esc(name)}</h3>
   <button type="button" class="btn" data-project-preview-close>Sluiten</button></div>
   <p role="status" data-preview-status>Bestand ophalen van P:…</p>
   <div data-preview-file></div>`;
  const status=dialog.querySelector('[data-preview-status]'),container=dialog.querySelector('[data-preview-file]');
  let pdf,objectUrl;
  dialog.querySelector('[data-project-preview-close]').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();});
  dialog.addEventListener('close',()=>{
   controller.abort();
   if(pdf)void pdf.destroy().catch(()=>{});
   if(objectUrl)URL.revokeObjectURL(objectUrl);
   dialog.remove();
  },{once:true});
  document.body.append(dialog);
  dialog.showModal();
  try{
   const response=await fetch('/api/orders/projects/preview',{
    method:'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({orderNumber:String(header.orderNumber),name,folder,archiveKey:header.archiveKey})
   });
   if(!response.ok){
    const reply=await response.json().catch(()=>null);
    throw Error(reply?.error||'Het bestand kon niet worden opgehaald.');
   }
   const file=await response.blob();
   if(!dialog.isConnected)return;
   if(file.type!=='application/pdf'){
    const image=document.createElement('img');
    image.alt=name;
    image.onerror=()=>{status.textContent='Deze afbeelding kan niet worden geopend.';};
    objectUrl=URL.createObjectURL(file);
    image.src=objectUrl;
    container.replaceChildren(image);
    status.textContent='';
    return;
   }
   status.textContent='PDF weergeven…';
   const {readPdf,renderPage}=await import('/foil-pdf.mjs');
   if(!dialog.isConnected)return;
   pdf=await readPdf(file);
   if(!dialog.isConnected){await pdf.destroy().catch(()=>{});return;}
   container.innerHTML=`<div class="actions" data-preview-navigation ${pdf.doc.numPages===1?'hidden':''}>
    <button type="button" class="btn small" data-preview-previous>Vorige pagina</button>
    <button type="button" class="btn small" data-preview-next>Volgende pagina</button>
   </div><canvas aria-label="PDF-voorvertoning"></canvas>`;
   const canvas=container.querySelector('canvas'),previous=container.querySelector('[data-preview-previous]'),
    next=container.querySelector('[data-preview-next]');
   let page=1;
   const draw=async()=>{
    previous.disabled=true;next.disabled=true;
    try{
     await renderPage(pdf.doc,page,canvas);
     if(!dialog.isConnected)return;
     status.textContent='Pagina '+page+' van '+pdf.doc.numPages;
     previous.disabled=page<=1;next.disabled=page>=pdf.doc.numPages;
    }catch{if(dialog.isConnected)status.textContent='Deze PDF-pagina kan niet worden weergegeven.';}
   };
   previous.onclick=()=>{page--;void draw();};
   next.onclick=()=>{page++;void draw();};
   await draw();
  }catch(error){if(dialog.isConnected)status.textContent=error.message||'Voorvertoning mislukt.';}
 }
 async function openFolder(section,button,header){
  const key=button.dataset.orderProjectFolder;
  if(!Object.hasOwn(folders,key))return;
  const panel=section.querySelector('[data-order-project-content]');
  if(button.getAttribute('aria-expanded')==='true'){
   button.setAttribute('aria-expanded','false');panel.hidden=true;return;
  }
  for(const item of section.querySelectorAll('[data-order-project-folder]'))item.setAttribute('aria-expanded',String(item===button));
  panel.hidden=false;
  const archiveKey=header.archiveKey,path=archiveKey?'':locations(header)[key];
  if(!path&&!archiveKey){
   if(section.dataset.projectsEditable==='true')return pick(header,key);
   panel.textContent='Bij deze order is nog geen locatie gekoppeld aan '+folders[key]+'.';return;
  }
  const heading=`<h3>${folders[key]}</h3>${path?`<p class="subtext">${esc(path)}</p>`:''}
   ${section.dataset.projectsEditable==='true'?`<button class="textlink" type="button" data-order-project-pick="${key}">Map wijzigen</button>`:''}`;
  panel.innerHTML=heading+'<p>Mapinhoud ophalen…</p>';
  try{
   const reply=await readFolder(path,{archiveKey,folder:key});
   if(!section.isConnected||button.getAttribute('aria-expanded')!=='true')return;
   openedCounts.add(button);
   showCount(button,reply);
   panel.innerHTML=heading+(reply.entries.length?`<ul class="order-project-files">${reply.entries.map(entry=>`<li>
    ${!entry.directory&&previewFormats[key].test(entry.name)?
      `<button type="button" class="textlink" data-order-project-preview="${esc(entry.name)}" data-preview-folder="${key}">${esc(entry.name)}</button>`:
      `<span>${entry.directory?'Map · ':''}${esc(entry.name)}</span>`}</li>`).join('')}</ul>`:'<p>Deze map is leeg.</p>')+
    (reply.truncated?'<p>Alleen de eerste 500 items worden getoond.</p>':'');
  }catch(err){if(section.isConnected&&button.getAttribute('aria-expanded')==='true')panel.innerHTML=heading+`<p>${esc(err.message)}</p>`;}
 }
 document.addEventListener('click',async event=>{
  if(clientMode)return;
  const control=event.target.closest?.('[data-project-picker-up],[data-project-picker-child],[data-project-picker-use]');
  if(control){
   const form=control.closest('form'),session=sessions.get(form);
   if(!session?.key)return;
   if(control.hasAttribute('data-project-picker-up')){
    const parent=session.path.slice(0,session.path.lastIndexOf('\\'));
    return browse(form,parent.length>=projectsRoot.length?parent:projectsRoot);
   }
   if(control.hasAttribute('data-project-picker-child'))return browse(form,session.path+'\\'+control.dataset.projectPickerChild);
   if(session.path!==projectsRoot)form.elements.namedItem('path').value=session.path;
   return;
  }
  const button=event.target.closest?.('[data-order-project-folder],[data-order-project-pick],[data-order-project-generate],[data-order-project-preview]');
  if(!button)return;
  const section=button.closest('[data-order-projects]');
  const {orderProjects:orderNumber,projectsArchiveKey:archiveKey}=section.dataset;
  const header=archiveKey?{orderNumber,archiveKey}:headerFor(orderNumber);
  if(!header){
   const content=section.querySelector('[data-order-project-content]');
   content.hidden=false;
   content.textContent='Bij deze order zijn nog geen projectmappen gekoppeld.';
   return;
  }
  if(button.hasAttribute('data-order-project-preview'))return previewFile(header,button.dataset.orderProjectPreview,button.dataset.previewFolder);
  if(button.hasAttribute('data-order-project-generate'))return editDescription(header);
  if(button.hasAttribute('data-order-project-pick'))return pick(header,button.dataset.orderProjectPick);
  return openFolder(section,button,header);
 });
 document.addEventListener('change',event=>{
  const field=event.target;
  if(field.name!=='fleetManager'||!['order-projects-form','order-conversion-form','fleet-vehicle-form'].includes(field.form?.id))return;
  const customer=field.form.elements.namedItem('fleetCustomer');
  customer.innerHTML=customerOptions(field.value,'',field.dataset?.fleetOrderClient===undefined?undefined:
   orderFolderScope(field.dataset.fleetOrderClient,field.dataset.fleetOrderNumber));
  customer.disabled=!field.value;
 });
 document.addEventListener('submit',async event=>{
  const form=event.target,session=sessions.get(form);
  if(clientMode||!session)return;
  event.preventDefault();
  const button=form.querySelector('[type=submit]'),error=form.querySelector('[data-projects-error]');
  if(button.disabled)return;
  button.disabled=true;error.hidden=true;
  try{
   const {header,history,generate,key,fleet}=session,values=Object.fromEntries(new FormData(form));
   let message='Map gekoppeld aan de order.';
   if(generate)message=await configure(header,values.projectDescription,{replace:true,history,fleet:fleet?fleetSelection(values):undefined});
   else{
    const previous=locations(header),next=paths({...previous,[key]:values.path});
    if(!next[key])throw Error('Kies een map onder P:\\Projects.');
    if(previous[key]!==next[key])await recordLocations(header,{action:'orderProjectsChanged',locations:next},history);
   }
   if(form.isConnected)OrderConversion.show(header.orderNumber,{editable:true});
   toast(message);
  }catch(err){error.textContent=err.message;error.hidden=false;}
  finally{button.disabled=false;}
 });
 return {panel,paths,locations,generated,description,configure,hydrate,vehicleOrder,fleetFields,fleetSelection,fleetSelectFields};
})();
