const FleetCustomerSettings=(()=>{
 const root=['P:\\Projects',ProjectFleets.root].join('\\');
 let rows=[],pending,ready=false,available=false;
 const managers=Object.keys(ProjectFleets.customers);
 const managerOf=name=>managers.find(manager=>ProjectFleets.managerKey(manager)===ProjectFleets.managerKey(name));
 const record=number=>rows.find(row=>Number(row.number)===Number(number));
 async function request(url,body){
  const response=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await response.json().catch(()=>null);
  if(!response.ok||data==null)throw Error(data?.error||'De wagenparkinstellingen konden niet worden opgehaald.');
  return data;
 }
 function load(){
  if(pending)return pending;
  pending=request('/api/directory/fleet-settings').then(result=>{
   if(!Array.isArray(result))throw Error('De wagenparkinstellingen konden niet worden opgehaald.');
   rows=result;ProjectFleets.setSettings(rows);available=true;
  }).finally(()=>{pending=null;ready=true;});
  return pending;
 }
 const whenReady=action=>(ready?Promise.resolve():load().catch(()=>{})).then(action);
 const scope=(name,number)=>available?ProjectFleets.effectiveScope(name,number):{};
 function inferred(relation){
  const entry=Object.entries(ProjectFleets.orderScope(relation.name))[0];
  return entry?{manager:entry[0],folder:entry[1][0],enabled:true,revision:0}:{enabled:false,revision:0};
 }
 function status(container,relation){
  if(!relation){container.replaceChildren();return;}
  if(!available){container.innerHTML=ready?'<p role="alert">De wagenparkinstellingen zijn tijdelijk niet beschikbaar.</p><button class="btn small" type="button" data-fleet-settings-retry>Opnieuw proberen</button>':'<p class="subtext">Wagenparkinstelling ophalen…</p>';return;}
  const manager=managerOf(relation.name);
  if(manager){
   container.innerHTML=`<p><strong>Wagenparkbeheerder</strong> · ${esc(manager)}</p><p class="subtext">${esc(root+'\\'+manager)}</p>`;
   return;
  }
  const configured=record(relation.number),current=configured||inferred(relation);
  container.innerHTML=`<p><strong>Wagenparkklant</strong> · ${current.enabled?'Ja':'Nee'}</p>${current.enabled?
   `<p><strong>Wagenparkbeheerder</strong> · ${esc(current.manager)}</p><p class="subtext">${esc([root,current.manager,current.folder].join('\\'))}</p>`:''}
   <button class="btn small" type="button" data-fleet-settings-edit>Wagenparkinstelling wijzigen</button>`;
 }
 function edit(relation,onSave){
  const configured=record(relation.number)||inferred(relation);
  const dialog=document.createElement('dialog');
  dialog.className='pc-dialog';
  dialog.setAttribute('aria-label','Wagenparkinstelling wijzigen');
  dialog.innerHTML=`<div class="pc-heading"><h3>Wagenparkinstelling wijzigen</h3><button class="btn" type="button" data-fleet-settings-close>Sluiten</button></div>
   <p>${esc(relation.name)}</p><form><label class="calc-check"><input type="checkbox" name="enabled" ${configured.enabled?'checked':''}> Wagenparkklant</label>
   <fieldset class="form-grid" data-fleet-settings-fields><div><label class="label" for="fleet-settings-manager">Wagenparkbeheerder</label>
    <select class="field" id="fleet-settings-manager" name="manager" required></select></div>
   <div><label class="label" for="fleet-settings-folder">Klantmap op P:</label>
    <select class="field" id="fleet-settings-folder" name="folder" required></select></div></fieldset>
   <p role="status" data-fleet-settings-status></p><button class="btn primary" type="submit">Opslaan</button></form>`;
  dialog.querySelector('[data-fleet-settings-close]').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();});
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
  const form=dialog.querySelector('form'),enabled=form.elements.namedItem('enabled'),manager=form.elements.namedItem('manager'),folder=form.elements.namedItem('folder');
  const fields=form.querySelector('fieldset'),message=dialog.querySelector('[data-fleet-settings-status]'),save=form.querySelector('[type=submit]');
  let version=0;
  function display(){fields.hidden=fields.disabled=!enabled.checked;}
  async function folders(path){
   const data=await request('/api/orders/projects?'+new URLSearchParams({path}));
   return data.entries.filter(entry=>entry.directory).map(entry=>entry.name);
  }
  async function loadFolders(initial=''){
   const token=++version;
   folder.replaceChildren(new Option('Kies een klantmap',''));
   folder.disabled=true;
   message.textContent='';
   if(!manager.value)return;
   try{
    message.textContent='Klantmappen ophalen…';
    const names=await folders(root+'\\'+manager.value);
    if(!dialog.isConnected||token!==version)return;
    folder.append(...names.map(name=>new Option(name,name)));
    folder.value=names.find(name=>ProjectFleets.customerKey(name)===ProjectFleets.customerKey(initial))||'';
    folder.disabled=false;
    message.textContent=names.length?'':'Geen klantmappen gevonden.';
   }catch(error){if(dialog.isConnected&&token===version)message.textContent=error.message;}
  }
  async function loadManagers(){
   manager.replaceChildren(new Option('Kies een beheerder',''));
   manager.disabled=true;
   message.textContent='Wagenparkbeheerders ophalen…';
   try{
    const names=(await folders(root)).filter(managerOf);
    if(!dialog.isConnected)return;
    manager.append(...names.map(name=>new Option(name,name)));
    manager.value=names.find(name=>managerOf(name)===managerOf(configured.manager))||'';
    manager.disabled=false;
    await loadFolders(configured.folder);
   }catch(error){if(dialog.isConnected)message.textContent=error.message;}
  }
  enabled.onchange=()=>{display();if(enabled.checked&&manager.options.length<2)void loadManagers();};
  manager.onchange=()=>void loadFolders();
  form.onsubmit=async event=>{
   event.preventDefault();
   if(save.disabled)return;
   if(enabled.checked&&(!manager.value||!folder.value)){message.textContent='Kies een beheerder en klantmap.';return;}
   save.disabled=true;
   const before=[enabled,manager,folder].map(field=>[field,field.disabled]);
   const payload={number:Number(relation.number),enabled:enabled.checked,manager:enabled.checked?manager.value:configured.manager||'',
    folder:enabled.checked?folder.value:configured.folder||'',revision:configured.revision};
   for(const [field] of before)field.disabled=true;
   try{
    const row=await request('/api/directory/fleet-settings',payload);
    rows=[...rows.filter(old=>Number(old.number)!==Number(row.number)),row];ProjectFleets.setSettings(rows);
    onSave();if(dialog.isConnected)dialog.close();
    toast('Wagenparkinstelling opgeslagen.');
   }catch(error){message.textContent=error.message;for(const [field,disabled] of before)field.disabled=disabled;save.disabled=false;}
  };
  display();if(enabled.checked)void loadManagers();
 }
 return {load,ready:()=>ready,whenReady,scope,record,status,edit};
})();
