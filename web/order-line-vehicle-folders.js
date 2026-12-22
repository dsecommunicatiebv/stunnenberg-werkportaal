const OrderLineVehicleFolders=(()=>{
 const root=['P:\\Projects',ProjectFleets.root].join('\\');
 const isVehicle=line=>typeof MontageVehicle!=='undefined'&&MontageVehicle.vehicleWork(line);
 const folderName=path=>path.split('\\').at(-1);
 const description=path=>path||'Geen voertuigmap gekozen.';
 async function list(path){
  const response=await fetch('/api/orders/projects?'+new URLSearchParams({path}),{cache:'no-store'});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!Array.isArray(result?.entries))throw Error(result?.error||'De map kon niet worden opgehaald.');
  return result;
 }
 function conversionFields(lines,units){
  const fields=lines.filter(isVehicle).map(line=>{
   const count=units(line);
   return `<fieldset><legend>${esc(line.subject||'Voertuig')}</legend>${Array.from({length:count},(_,index)=>
    `<div class="actions" data-vehicle-folder-draft data-source="${esc(line.id)}" data-unit="${index+1}">
     ${count>1?`<strong>Auto ${index+1} van ${count}</strong>`:''}<span data-vehicle-folder-label>${description('')}</span>
     <button class="btn small" type="button" data-choose-line-vehicle-folder>Voertuigmap kiezen</button></div>`).join('')}</fieldset>`;
  });
  return fields.length?`<section class="box"><h3>Voertuigmappen</h3>${fields.join('')}</section>`:'';
 }
 function selections(form){
  return [...form.querySelectorAll('[data-vehicle-folder-draft][data-vehicle-path]')].map(({dataset})=>
   ({sourceId:dataset.source,unit:Number(dataset.unit),path:dataset.vehiclePath}));
 }
 function lineFields(line,{editable=false}={}){
  const path=line.vehicleFolderPath||'';
  if(!path&&(!editable||!isVehicle(line)))return '';
  const buttons=`${path?'<button class="btn small" type="button" data-view-line-vehicle-folder>Map bekijken</button>':''}
   ${editable?`<button class="btn small" type="button" data-choose-line-vehicle-folder>${path?'Map wijzigen':'Voertuigmap kiezen'}</button>`:''}`;
  return `<div class="wide" data-vehicle-folder-line="${esc(line.id)}" data-vehicle-path="${esc(path)}">
   <span class="label">Voertuigmap</span><p>${esc(description(path))}</p><div class="actions">${buttons}</div></div>`;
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
 function choose(current,onChoose){
  const element=dialog('Voertuigmap kiezen',`<div class="form-grid">
   <label><span class="label">Wagenparkbeheerder</span><select class="field" data-vehicle-level></select></label>
   <label><span class="label">Klant in het wagenpark</span><select class="field" data-vehicle-level disabled></select></label>
   <label><span class="label">Merk en type</span><select class="field" data-vehicle-level disabled></select></label></div>
   <p role="status" data-vehicle-dialog-status></p>
   <div class="actions"><button class="btn primary" type="button" data-vehicle-dialog-choose disabled>Gebruik deze map</button></div>`);
  const fields=[...element.querySelectorAll('[data-vehicle-level]')],status=element.querySelector('[data-vehicle-dialog-status]');
  const apply=element.querySelector('[data-vehicle-dialog-choose]'),saved=current?current.split('\\').slice(3):[];
  const placeholders=['Kies een beheerder','Kies een klant','Kies een merk-typemap'];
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
    const folders=result.entries.filter(item=>item.directory);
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
  apply.onclick=async()=>{
   const names=fields.map(field=>field.value);
   if(apply.disabled||names.some(name=>!name))return;
   apply.disabled=true;
   const enabled=fields.filter(field=>!field.disabled);
   for(const field of enabled)field.disabled=true;
   status.textContent='Map opslaan…';
   try{await onChoose([root,...names].join('\\'));if(element.isConnected)element.close();}
   catch(error){
    if(element.isConnected){status.textContent=error.message;for(const field of enabled)field.disabled=false;apply.disabled=false;}
   }
  };
  void load(0,saved);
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
  choose(path,async next=>{
   if(!row.isConnected)throw Error('Open de orderregel opnieuw.');
   if(row.hasAttribute('data-vehicle-folder-draft')){
    row.dataset.vehiclePath=next;
    row.querySelector('[data-vehicle-folder-label]').textContent=folderName(next);
    button.textContent='Map wijzigen';
    return;
   }
   const updated=await CloudStorage.saveLineVehicleFolder(row.dataset.vehicleFolderLine,next,path);
   if(row.isConnected)row.outerHTML=lineFields(updated,{editable:true});
   toast('Voertuigmap opgeslagen.');
  });
 });
 return {conversionFields,selections,lineFields};
})();
