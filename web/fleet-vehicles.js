const FleetVehicles=(()=>{
 const relations=new WeakMap(),editors=new WeakMap();
 const apiUrl=number=>'/api/directory/vehicles?relation='+encodeURIComponent(number);
 async function request(url,body){
  const response=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await response.json().catch(()=>null);
  if(!response.ok||data==null)throw Error(data?.error||'De gegevens konden niet worden opgehaald.');
  return data;
 }
 function renderList(panel,vehicles){
  panel.innerHTML=`<div class="actions">
   <button class="btn primary" type="button" data-fleet-add>+ Voertuig toevoegen</button>
   <button class="btn" type="button" data-fleet-view-folders>Mappen bekijken</button>
   <button class="btn" type="button" data-fleet-add-folder>Map voor merk en type aanmaken</button>
  </div>${vehicles.length?`<div class="table-scroll"><table><thead><tr><th>Kenteken</th><th>Merk en type</th><th>Bouwjaar</th><th>Map op P:</th><th></th></tr></thead>
   <tbody>${vehicles.map(vehicle=>`<tr><td>${esc(vehicle.plate)}</td><td>${esc(vehicle.make+' '+vehicle.model)}</td><td>${esc(vehicle.year||'—')}</td>
    <td>${vehicle.path?`<span title="${esc(vehicle.path)}">${esc(vehicle.path.split('\\').at(-1))}</span>`:'—'}</td>
    <td><button class="btn small" type="button" data-fleet-edit="${esc(vehicle.id)}">Bewerken</button></td></tr>`).join('')}</tbody></table></div>`:
   '<p class="subtext">Bij deze relatie zijn nog geen voertuigen vastgelegd.</p>'}`;
 }
 async function activate(form){
  const panel=form.querySelector('[data-directory-vehicles]'),state=relations.get(form);
  if(!panel||!state||state.loading)return;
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
 function select(form,customer){
  const panel=form.querySelector('[data-directory-vehicles]');
  if(!panel)return;
  if(!customer){relations.delete(form);panel.textContent='Selecteer een klant.';return;}
  if(relations.get(form)?.number!==customer.number)relations.set(form,{number:customer.number,name:customer.name});
  if(!panel.closest('[data-directory-panel]').hidden)void activate(form);
 }
 function edit(directory,state,vehicle={},mode='vehicle'){
  const folderOnly=mode==='create-folder',browseOnly=mode==='browse';
  const field=(name,label,attributes='')=>`<label><span class="label">${label}</span>
   <input class="field" name="${name}" value="${esc(vehicle[name]||'')}" ${attributes}></label>`;
  const inferred=Object.entries(ProjectFleets.customers).find(([,names])=>names.includes(state.name));
  showModal(browseOnly?'Wagenparkmappen bekijken':folderOnly?'Map voor merk en type aanmaken':vehicle.id?'Voertuig bewerken':'Voertuig toevoegen',`<form id="fleet-vehicle-form" class="box">
   <fieldset data-fleet-fields><div class="form-grid">
    ${OrderProjects.fleetSelectFields(vehicle.manager??inferred?.[0],vehicle.customer??(inferred?state.name:undefined))}
    ${browseOnly?'':field('make','Merk','required maxlength="80"')+field('model','Type','required maxlength="80"')}
    ${mode==='vehicle'?field('plate','Kenteken','required maxlength="18"')+field('year','Bouwjaar (optioneel)','inputmode="numeric" maxlength="4"'):''}
    ${folderOnly?'':`<div class="wide">${browseOnly?'':field('path','Map op P:','maxlength="450" placeholder="P:\\Projects\\• Wagenparken\\…"')}
     <div class="actions"><button class="btn small" type="button" data-fleet-browse>Map zoeken</button>
      ${browseOnly?'':'<button class="btn small" type="button" data-fleet-create-folder>Map voor merk en type aanmaken</button>'}</div>
     <div data-fleet-browser hidden></div></div>`}
   </div><div class="actions">${browseOnly?'':`<button class="btn primary" type="submit">${folderOnly?'Map aanmaken':'Opslaan'}</button>`}
   <button class="btn" type="button" data-action="close">Sluiten</button></div></fieldset>
   <p role="status" data-fleet-status></p>
  </form>`,state.name);
  const form=document.querySelector('#fleet-vehicle-form');
  editors.set(form,{directory,state,vehicle,folderOnly,browseOnly,sequence:0});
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
   const saved=await request(apiUrl(state.number),{...data,manager,customer,
    action:create?'create-folder':'save',id:vehicle.id,revision:vehicle.revision});
   if(create){
    if(form.isConnected){
     if(!folderOnly)form.elements.namedItem('path').value=saved.path;
     status.textContent='Map beschikbaar op P: '+saved.path;
    }
   }else{
    state.vehicles=[saved,...(state.vehicles||[]).filter(row=>row.id!==saved.id)].sort((a,b)=>a.plate.localeCompare(b.plate,'nl'));
    if(directory.isConnected&&relations.get(directory)===state)renderList(directory.querySelector('[data-directory-vehicles]'),state.vehicles);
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
   const path=['P:\\Projects',ProjectFleets.root,manager,customer,...relative].join('\\');
   const result=await request('/api/orders/projects?'+new URLSearchParams({path}));
   if(!form.isConnected||editor.sequence!==token)return;
   editor.browser={path,relative};
   const folders=result.entries.filter(item=>item.directory&&item.name&&!/[\\/]/.test(item.name)&&!/^\.\.?$/.test(item.name));
   container.innerHTML=`<p class="subtext">${esc(path)}</p><div class="actions">
    ${relative.length?'<button class="btn small" type="button" data-fleet-folder-up>Omhoog</button>':''}
    ${relative.length&&!editor.browseOnly?'<button class="btn small" type="button" data-fleet-folder-use>Gebruik deze map</button>':''}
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
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-fleet-add],[data-fleet-add-folder],[data-fleet-view-folders],[data-fleet-edit],[data-fleet-reload]');
  if(button){
   const directory=button.closest('#customer-browser-form'),state=relations.get(directory);
   if(!state)return;
   if(button.hasAttribute('data-fleet-reload'))return activate(directory);
   if(button.hasAttribute('data-fleet-add-folder'))return edit(directory,state,{},'create-folder');
   if(button.hasAttribute('data-fleet-view-folders'))return edit(directory,state,{},'browse');
   const record=state.vehicles?.find(vehicle=>vehicle.id===button.dataset.fleetEdit);
   return edit(directory,state,record);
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
  if(editor.browseOnly)return browse(event.target);
  return save(event.target,editor.folderOnly);
 });
 return {select,activate};
})();
