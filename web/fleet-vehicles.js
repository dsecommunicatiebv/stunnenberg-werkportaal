const FleetVehicles=(()=>{
 const relations=new WeakMap(),editors=new WeakMap();
 const root=['P:\\Projects',ProjectFleets.root].join('\\');
 const apiUrl=number=>'/api/directory/vehicles'+(number?'?relation='+encodeURIComponent(number):'');
 const folderUrl=path=>'/api/orders/projects?'+new URLSearchParams({path});
 const foldersOnly=result=>result.entries.filter(item=>item.directory&&item.name&&!/[\\/]/.test(item.name)&&!/^\.\.?$/.test(item.name));
 async function request(url,body){
  const response=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await response.json().catch(()=>null);
  if(!response.ok||data==null)throw Error(data?.error||'De gegevens konden niet worden opgehaald.');
  return data;
 }
 function renderList(panel,vehicles){
  panel.innerHTML=vehicles.length?`<div class="table-scroll"><table><thead><tr><th>Kenteken</th><th>Merk en type</th><th>Bouwjaar</th><th>Map op P:</th><th></th></tr></thead>
   <tbody>${vehicles.map(vehicle=>`<tr><td>${esc(vehicle.plate)}</td><td>${esc(vehicle.make+' '+vehicle.model)}</td><td>${esc(vehicle.year||'—')}</td>
    <td>${vehicle.path?`<span title="${esc(vehicle.path)}">${esc(vehicle.path.split('\\').at(-1))}</span>`:'—'}</td>
    <td><button class="btn small" type="button" data-fleet-edit="${esc(vehicle.id)}">Bewerken</button></td></tr>`).join('')}</tbody></table></div>`:
   '';
 }
 function branch(path,label,open=false){
  return `<details data-fleet-branch="${esc(path)}" ${open?'open':''}><summary>${esc(label)}</summary><div data-fleet-children></div></details>`;
 }
 async function expand(node,{refresh=false,reveal=''}={}){
  if(!node||node.dataset.loading==='true'||node.dataset.loaded==='true'&&!refresh)return;
  const path=node.dataset.fleetBranch,children=node.querySelector(':scope > [data-fleet-children]');
  node.dataset.loading='true';
  children.innerHTML='<p class="subtext" role="status">Mappen ophalen…</p>';
  try{
   const result=await request(folderUrl(path));
   const folders=foldersOnly(result);
   if(!node.isConnected)return;
   children.innerHTML=folders.map(item=>branch(path+'\\'+item.name,item.name)).join('')||'<p class="subtext">Geen submappen.</p>';
   if(result.truncated)children.insertAdjacentHTML('beforeend','<p class="subtext">Alleen de eerste 500 items worden getoond.</p>');
   node.dataset.loaded='true';
  }catch(error){
   if(node.isConnected){
    delete node.dataset.loaded;
    children.innerHTML=`<p role="alert">${esc(error.message)}</p><button class="btn small" type="button" data-fleet-tree-retry>Opnieuw proberen</button>`;
   }
  }finally{delete node.dataset.loading;}
  if(reveal){
   const next=[...children.querySelectorAll(':scope > [data-fleet-branch]')].find(item=>reveal.toLowerCase().startsWith((item.dataset.fleetBranch+'\\').toLowerCase()));
   if(next){next.open=true;void expand(next,{reveal});}
  }
 }
 async function loadVehicles(form){
  const panel=form.querySelector('[data-fleet-registered]'),state=relations.get(form);
  if(!panel)return;
  if(!state){panel.replaceChildren();return;}
  if(state.loading)return;
  if(state.vehicles){renderList(panel,state.vehicles);return;}
  state.loading=true;
  panel.textContent='Voertuigen ophalen…';
  try{
   const vehicles=await request(apiUrl(state.number));
   if(!Array.isArray(vehicles))throw Error('De voertuigen konden niet worden opgehaald.');
   state.vehicles=vehicles;
   if(form.isConnected&&relations.get(form)===state)renderList(panel,vehicles);
  }catch(error){
   if(form.isConnected&&relations.get(form)===state)panel.innerHTML=`<p role="alert">${esc(error.message)}</p>
    <button class="btn small" type="button" data-fleet-reload>Opnieuw proberen</button>`;
  }finally{state.loading=false;}
 }
 function activate(form){
  const panel=form.querySelector('[data-directory-vehicles]');
  if(!panel)return;
  if(!panel.querySelector('[data-fleet-tree]')){
   panel.innerHTML=`<div class="actions"><button class="btn primary" type="button" data-fleet-add-folder>Merk-type map aanmaken</button></div>
    <div class="fleet-folder-tree" data-fleet-tree>${branch(root,'Wagenparken',true)}</div><div data-fleet-registered></div>`;
   void expand(panel.querySelector('[data-fleet-branch]'));
  }
  void loadVehicles(form);
 }
 function select(form,customer){
  const panel=form.querySelector('[data-directory-vehicles]');
  if(!panel)return;
  if(!customer)relations.delete(form);
  else if(relations.get(form)?.number!==customer.number)relations.set(form,{number:customer.number,name:customer.name});
  if(!panel.closest('[data-directory-panel]').hidden)activate(form);
 }
 function edit(directory,state,vehicle={},folderOnly=false){
  const field=(name,label,attributes='')=>`<label><span class="label">${label}</span>
   <input class="field" name="${name}" value="${esc(vehicle[name]||'')}" ${attributes}></label>`;
  const selected=directory.querySelector('[data-fleet-selected]')?.dataset.fleetBranch;
  const [, , , manager,customer]=(selected||'').split('\\');
  const inferred=Object.entries(ProjectFleets.customers).find(([,names])=>names.includes(state?.name));
  const defaultManager=ProjectFleets.includes(manager,customer)?manager:inferred?.[0];
  const defaultCustomer=ProjectFleets.includes(manager,customer)?customer:inferred?state.name:undefined;
  showModal(folderOnly?'Merk-type map aanmaken':'Voertuig bewerken',`<form id="fleet-vehicle-form" class="box">
   <fieldset data-fleet-fields><div class="form-grid">
    ${OrderProjects.fleetSelectFields(vehicle.manager??defaultManager,vehicle.customer??defaultCustomer)}
    ${field('make','Merk','required maxlength="80"')+field('model','Type','required maxlength="80"')}
    ${folderOnly?'':field('plate','Kenteken','required maxlength="18"')+field('year','Bouwjaar (optioneel)','inputmode="numeric" maxlength="4"')}
    ${folderOnly?'':`<div class="wide">${field('path','Map op P:','maxlength="450" placeholder="P:\\Projects\\• Wagenparken\\…"')}
     <div class="actions"><button class="btn small" type="button" data-fleet-browse>Map zoeken</button>
      <button class="btn small" type="button" data-fleet-create-folder>Merk-type map aanmaken</button></div>
     <div data-fleet-browser hidden></div></div>`}
   </div><div class="actions"><button class="btn primary" type="submit">${folderOnly?'Map aanmaken':'Opslaan'}</button>
   <button class="btn" type="button" data-action="close">Sluiten</button></div></fieldset>
   <p role="status" data-fleet-status></p>
  </form>`,state?.name||'Wagenparken');
  const form=document.querySelector('#fleet-vehicle-form');
  editors.set(form,{directory,state,vehicle,folderOnly,sequence:0});
 }
 function refreshTree(directory,createdPath){
  const tree=directory.querySelector('[data-fleet-tree]');
  if(!tree)return;
  const path=createdPath.toLowerCase();
  const parent=[...tree.querySelectorAll('[data-fleet-branch]')].findLast(node=>
   path.startsWith(node.dataset.fleetBranch.toLowerCase()+'\\'));
  if(!parent)return;
  for(let branch=parent;branch;branch=branch.parentElement.closest('[data-fleet-branch]'))branch.open=true;
  void expand(parent,{refresh:true,reveal:createdPath});
 }
 const values=form=>Object.fromEntries(new FormData(form));
 const statusOf=form=>form.querySelector('[data-fleet-status]');
 async function save(form,create){
  const editor=editors.get(form),inputs=form.querySelector('[data-fleet-fields]'),status=statusOf(form);
  if(!editor||inputs.disabled)return;
  const {state,vehicle,directory,folderOnly}=editor;
  try{
   const data=values(form),{manager,customer}=OrderProjects.fleetSelection(data);
   inputs.disabled=true;
   status.textContent=create?'Map op P: aanmaken…':'Voertuig opslaan…';
   const saved=await request(apiUrl(state?.number),{...data,manager,customer,
    action:create?'create-folder':'save',id:vehicle.id,revision:vehicle.revision});
   if(create){
    refreshTree(directory,saved.path);
    if(form.isConnected){
     if(!folderOnly)form.elements.namedItem('path').value=saved.path;
     status.textContent='Map beschikbaar op P: '+saved.path;
    }
   }else{
    state.vehicles=[saved,...(state.vehicles||[]).filter(row=>row.id!==saved.id)].sort((a,b)=>a.plate.localeCompare(b.plate,'nl'));
    if(directory.isConnected&&relations.get(directory)===state)renderList(directory.querySelector('[data-fleet-registered]'),state.vehicles);
    if(form.isConnected)closeModal();
    toast('Voertuig opgeslagen.');
   }
  }catch(error){status.textContent=error.message;}
  finally{inputs.disabled=false;}
 }
 async function browse(form,relative=[]){
  const editor=editors.get(form),container=form.querySelector('[data-fleet-browser]'),token=++editor.sequence;
  container.hidden=false;
  container.textContent='Mappen ophalen…';
  try{
   const {manager,customer}=OrderProjects.fleetSelection(values(form));
   const path=[root,manager,customer,...relative].join('\\');
   const result=await request(folderUrl(path));
   if(!form.isConnected||editor.sequence!==token)return;
   editor.browser={path,relative};
   const folders=foldersOnly(result);
   container.innerHTML=`<p class="subtext">${esc(path)}</p><div class="actions">
    ${relative.length?'<button class="btn small" type="button" data-fleet-folder-up>Omhoog</button>':''}
    ${relative.length?'<button class="btn small" type="button" data-fleet-folder-use>Gebruik deze map</button>':''}
    ${folders.map(item=>`<button class="btn small" type="button" data-fleet-folder-child="${esc(item.name)}">${esc(item.name)}</button>`).join('')||'<span>Geen submappen.</span>'}
   </div>${result.truncated?'<p class="subtext">Alleen de eerste 500 items worden getoond.</p>':''}`;
  }catch(error){if(form.isConnected&&editor.sequence===token)container.textContent=error.message;}
 }
 document.addEventListener('change',event=>{
  const {form,name}=event.target;
  if(!['fleetManager','fleetCustomer'].includes(name)||!editors.has(form))return;
  const editor=editors.get(form),path=form.elements.namedItem('path');
  editor.sequence++;
  if(path)path.value='';
  const browser=form.querySelector('[data-fleet-browser]');
  if(browser)browser.hidden=true;
 });
 document.addEventListener('toggle',event=>{
  if(event.target.open&&event.target.matches?.('[data-fleet-branch]'))void expand(event.target);
 },true);
 document.addEventListener('click',event=>{
  const summary=event.target.closest?.('[data-fleet-branch] > summary');
  if(summary){
   const node=summary.parentElement,tree=node.closest('[data-fleet-tree]');
   tree.querySelector('[data-fleet-selected]')?.removeAttribute('data-fleet-selected');
   node.setAttribute('data-fleet-selected','');
  }
  const retry=event.target.closest?.('[data-fleet-tree-retry]');
  if(retry)return expand(retry.closest('[data-fleet-branch]'));
  const button=event.target.closest?.('[data-fleet-add-folder],[data-fleet-edit],[data-fleet-reload]');
  if(button){
   const directory=button.closest('#customer-browser-form'),state=relations.get(directory);
   if(button.hasAttribute('data-fleet-add-folder'))return edit(directory,state,{},true);
   if(!state)return;
   if(button.hasAttribute('data-fleet-reload'))return loadVehicles(directory);
   const record=state.vehicles?.find(vehicle=>vehicle.id===button.dataset.fleetEdit);
   if(record)return edit(directory,state,record);
   return;
  }
  const navigation=event.target.closest?.('[data-fleet-browse],[data-fleet-create-folder],[data-fleet-folder-child],[data-fleet-folder-up],[data-fleet-folder-use]');
  if(!navigation)return;
  const form=navigation.closest('#fleet-vehicle-form'),editor=editors.get(form);
  if(!editor)return;
  if(navigation.hasAttribute('data-fleet-create-folder'))return save(form,true);
  if(navigation.hasAttribute('data-fleet-browse'))return browse(form);
  const {path,relative}=editor.browser;
  if(navigation.hasAttribute('data-fleet-folder-up'))return browse(form,relative.slice(0,-1));
  if(navigation.hasAttribute('data-fleet-folder-child'))return browse(form,[...relative,navigation.dataset.fleetFolderChild]);
  form.elements.namedItem('path').value=path;
  form.querySelector('[data-fleet-browser]').hidden=true;
 });
 document.addEventListener('submit',event=>{
  const editor=editors.get(event.target);
  if(!editor)return;
  event.preventDefault();
  return save(event.target,editor.folderOnly);
 });
 return {select,activate};
})();
