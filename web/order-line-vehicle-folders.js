const OrderLineVehicleFolders=(()=>{
 const root=['P:\\Projects',ProjectFleets.root].join('\\');
 const isVehicle=line=>typeof MontageVehicle!=='undefined'&&MontageVehicle.vehicleWork(line);
 const orderScope=(client,number)=>typeof FleetCustomerSettings==='undefined'?ProjectFleets.effectiveScope(client,number):FleetCustomerSettings.scope(client,number);
 const folderName=path=>path.split('\\').at(-1);
 const description=path=>path||'Geen voertuigmap gekozen.';
 async function list(path){
  const response=await fetch('/api/orders/projects?'+new URLSearchParams({path}),{cache:'no-store'});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!Array.isArray(result?.entries))throw Error(result?.error||'De map kon niet worden opgehaald.');
  return result;
 }
 function conversionFields(lines,units,client,number){
  if(!Object.keys(orderScope(client,number)).length)return '';
  const fields=lines.filter(isVehicle).map(line=>{
   const count=units(line),copied=line.repeatVehicleFolderPath||'';
   const [, , ,manager,customer]=copied.split('\\');
   const previous=ProjectFleets.allowsOrder(client,manager,customer,number)?copied:'';
   return `<fieldset><legend>${esc(line.subject||'Voertuig')}</legend>${Array.from({length:count},(_,index)=>
    `<div class="actions" data-vehicle-folder-draft data-source="${esc(line.id)}" data-unit="${index+1}" data-vehicle-client="${esc(client)}" data-vehicle-relation="${esc(number??'')}" ${previous?'data-vehicle-path="'+esc(previous)+'"':''}>
     ${count>1?`<strong>Auto ${index+1} van ${count}</strong>`:''}<span data-vehicle-folder-label>${previous?esc(folderName(previous)):description('')}</span>
     <button class="btn small" type="button" data-choose-line-vehicle-folder>${previous?'Map wijzigen':'Voertuigmap kiezen'}</button></div>`).join('')}</fieldset>`;
  });
  return fields.length?`<section class="box"><h3>Voertuigmappen</h3>${fields.join('')}</section>`:'';
 }
 function selections(form){
  return [...form.querySelectorAll('[data-vehicle-folder-draft][data-vehicle-path]')].map(({dataset})=>
   ({sourceId:dataset.source,unit:Number(dataset.unit),path:dataset.vehiclePath}));
 }
 function lineFields(line,{editable=false,client,number}={}){
  if(!isVehicle(line)||!Object.keys(orderScope(client,number)).length)return '';
  const path=line.vehicleFolderPath||'';
  if(!path&&!editable)return '';
  const [, , ,manager,customer]=path.split('\\');
  const visiblePath=ProjectFleets.allowsOrder(client,manager,customer,number)?path:'';
  const buttons=`${visiblePath?'<button class="btn small" type="button" data-view-line-vehicle-folder>Map bekijken</button>':''}
   ${editable?`<button class="btn small" type="button" data-choose-line-vehicle-folder>${path?'Map wijzigen':'Voertuigmap kiezen'}</button>`:''}`;
  return `<div class="wide" data-vehicle-folder-line="${esc(line.id)}" data-vehicle-path="${esc(path)}" data-vehicle-customer-path="${esc(line.vehicleFolderCustomerPath||'')}" data-vehicle-client="${esc(client)}" data-vehicle-relation="${esc(number??'')}">
   <span class="label">Voertuigmap</span><p>${esc(description(visiblePath))}</p><div class="actions">${buttons}</div></div>`;
 }
 function dialog(title,body){
  const element=document.createElement('dialog');
  element.className='pc-dialog';
  element.setAttribute('aria-label',title);
  element.innerHTML=`<div class="pc-heading"><h3>${esc(title)}</h3><button class="btn" type="button" data-vehicle-dialog-close>Sluiten</button></div>${body}`;
  element.querySelector('[data-vehicle-dialog-close]').onclick=()=>element.close();
  element.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();});
  element.addEventListener('close',()=>element.remove(),{once:true});
  document.body.append(element);
  element.showModal();
  return element;
 }
 function choose(current,client,number,customerPath,onChoose){
  const element=dialog('Voertuigmap kiezen',`<div class="form-grid">
   <label><span class="label">Wagenparkbeheerder</span><select class="field" data-vehicle-level></select></label>
   <label><span class="label">Klant in het wagenpark</span><select class="field" data-vehicle-level disabled></select></label>
   <label><span class="label">Merk en type</span><select class="field" data-vehicle-level disabled></select></label></div>
   <p role="status" data-vehicle-dialog-status></p>
   <div class="actions"><button class="btn primary" type="button" data-vehicle-dialog-choose disabled>Gebruik deze map</button>
   ${current?'<button class="btn" type="button" data-clear-vehicle-link>Koppeling verwijderen</button>':''}</div>`);
  const fields=[...element.querySelectorAll('[data-vehicle-level]')],status=element.querySelector('[data-vehicle-dialog-status]');
  const apply=element.querySelector('[data-vehicle-dialog-choose]'),saved=current?current.split('\\').slice(3):[];
  const placeholders=['Kies een beheerder','Kies een klant','Kies een merk-typemap'];
  const scope=Object.entries(orderScope(client,number));
  const clear=element.querySelector('[data-clear-vehicle-link]');
  let version=0;
  function reset(index){
   for(const [offset,field] of fields.slice(index).entries()){
    field.replaceChildren(new Option(placeholders[index+offset],''));
    field.disabled=true;
   }
   apply.disabled=true;
  }
  async function load(index,prefill=[]){
   const token=++version;
   reset(index);
   status.textContent='Mappen ophalen…';
   try{
    const result=await list([root,...fields.slice(0,index).map(field=>field.value)].join('\\'));
    if(!element.isConnected||token!==version)return;
    const folders=result.entries.filter(({directory,name})=>directory&&(index===0?
     scope.some(([manager])=>ProjectFleets.managerKey(manager)===ProjectFleets.managerKey(name)):
     index===1?ProjectFleets.allowsOrder(client,fields[0].value,name,number):!/^\d{6}_/.test(name)));
    fields[index].append(...folders.map(item=>new Option(item.name,item.name)));
    fields[index].disabled=!folders.length;
    status.textContent=!folders.length?'Geen submappen gevonden.':result.truncated?'Alleen de eerste 500 items worden getoond.':'';
    const value=folders.find(item=>item.name===prefill[index])?.name;
    if(value){
     fields[index].value=value;
     if(index<2)await load(index+1,prefill);
     else apply.disabled=false;
    }
   }catch(error){if(element.isConnected&&token===version)status.textContent=error.message;}
  }
  fields.forEach((field,index)=>field.addEventListener('change',()=>{
   if(index===2){apply.disabled=!field.value;return;}
   if(field.value)void load(index+1);
   else{version++;reset(index+1);status.textContent='';}
  }));
  async function commit(path){
   apply.disabled=true;
   if(clear)clear.disabled=true;
   const enabled=fields.filter(field=>!field.disabled);
   for(const field of enabled)field.disabled=true;
   status.textContent='Map opslaan…';
   try{await onChoose(path);if(element.isConnected)element.close();}
   catch(error){
    if(element.isConnected){status.textContent=error.message;for(const field of enabled)field.disabled=false;
     apply.disabled=fields.some(field=>!field.value);if(clear)clear.disabled=false;}
   }
  }
  apply.onclick=()=>void commit([root,...fields.map(field=>field.value)].join('\\'));
  if(clear)clear.onclick=()=>void commit('');
  if(customerPath){
   const [manager,customer]=customerPath.split('\\').slice(3);
   fields[0].replaceChildren(new Option(manager,manager));
   fields[1].replaceChildren(new Option(customer,customer));
   fields[0].disabled=fields[1].disabled=true;
   if(ProjectFleets.allowsOrder(client,manager,customer,number))void load(2,saved);
   else status.textContent='De gekoppelde wagenparkklant is niet beschikbaar voor deze order.';
  }else void load(0,saved);
 }
 function view(path){
  const element=dialog('Voertuigmap bekijken','<p data-vehicle-location></p><button class="btn small" type="button" data-vehicle-up hidden>Omhoog</button><div aria-live="polite" data-vehicle-entries></div>');
  const location=element.querySelector('[data-vehicle-location]'),up=element.querySelector('[data-vehicle-up]'),body=element.querySelector('[data-vehicle-entries]');
  let version=0;
  async function show(parts){
   const token=++version,folder=[path,...parts].join('\\');
   location.textContent=folder;
   up.hidden=!parts.length;
   up.onclick=()=>void show(parts.slice(0,-1));
   body.textContent='Mapinhoud ophalen…';
   try{
    const result=await list(folder);
    if(!element.isConnected||token!==version)return;
    body.innerHTML=result.entries.length?`<ul class="order-project-files">${result.entries.map(item=>`<li>${item.directory?
     `<button class="textlink" type="button" data-vehicle-directory="${esc(item.name)}">${esc(item.name)}</button>`:`<span>${esc(item.name)}</span>`}</li>`).join('')}</ul>`:'<p>Deze map is leeg.</p>';
    for(const button of body.querySelectorAll('[data-vehicle-directory]'))button.onclick=()=>void show([...parts,button.dataset.vehicleDirectory]);
    if(result.truncated)body.insertAdjacentHTML('beforeend','<p>Alleen de eerste 500 items worden getoond.</p>');
   }catch(error){if(element.isConnected&&token===version)body.textContent=error.message;}
  }
  void show([]);
 }
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-choose-line-vehicle-folder],[data-view-line-vehicle-folder]');
  if(!button||clientMode)return;
  const row=button.closest('[data-vehicle-folder-draft],[data-vehicle-folder-line]'),path=row.dataset.vehiclePath||'';
  if(button.hasAttribute('data-view-line-vehicle-folder'))return view(path);
  const client=row.dataset.vehicleClient,number=row.dataset.vehicleRelation;
  choose(path,client,number,row.dataset.vehicleCustomerPath,async next=>{
   if(!row.isConnected)throw Error('Open de orderregel opnieuw.');
   if(row.hasAttribute('data-vehicle-folder-draft')){
    if(next)row.dataset.vehiclePath=next;
    else delete row.dataset.vehiclePath;
    row.querySelector('[data-vehicle-folder-label]').textContent=next?folderName(next):description('');
    button.textContent=next?'Map wijzigen':'Voertuigmap kiezen';
    return;
   }
   const updated=await CloudStorage.saveLineVehicleFolder(row.dataset.vehicleFolderLine,next,path);
   if(row.isConnected)row.outerHTML=lineFields(updated,{editable:true,client,number});
   toast(next?'Voertuigmap opgeslagen.':'Koppeling verwijderd.');
  });
 });
 return {conversionFields,selections,lineFields};
})();
