const SupplierAccess=(()=>{
 const publicFields=['orderEmail','accountNumber','webshop','contact','phone'];
 const maskedFields=['password','apiToken'];
 const secretFields=['login',...maskedFields];
 const proboRelationNumber=5475;
 const panels=new WeakMap();
 const field=(panel,name)=>panel.querySelector('[data-supplier-access-field="'+name+'"]');
 const status=panel=>panel.querySelector('[data-record-status]');
 function error(panel,message){
  const notice=panel.querySelector('[data-supplier-access-error]');
  notice.textContent=message;
  notice.hidden=!message;
 }
 async function request(panel,action,values){
  const state=panels.get(panel);
  const response=await fetch('/api/purchase/supplier-access',{
   method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({number:state.number,action,revision:state.revision,values})
  });
  const result=await response.json();
  if(!response.ok)throw Object.assign(Error(result.error||'Bestelgegevens ophalen mislukt.'),{status:response.status});
  return result;
 }
 async function checkProbo(panel){
  const state=panels.get(panel);
  const notice=panel.querySelector('[data-probo-connection-status]');
  if(!notice)return;
  state.proboCheck?.abort();
  const button=panel.querySelector('[data-supplier-access-test-probo]');
  if(!state.hasApiToken){
   state.proboCheck=null;
   button.disabled=false;
   notice.textContent='Er is geen API-token opgeslagen.';
   return;
  }
  const check=new AbortController();
  state.proboCheck=check;
  button.disabled=true;
  notice.textContent='Verbinding met Probo testen…';
  try{
   const response=await fetch('/api/probo/test',{
    method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:'{}',signal:AbortSignal.any([check.signal,AbortSignal.timeout(25000)])
   });
   const result=await response.json();
   if(!response.ok||result.connected!==true)throw Error(result.error||'De Probo-verbinding kon niet worden bevestigd.');
   if(panel.isConnected&&state.proboCheck===check)notice.textContent='Probo-verbinding in orde. Het opgeslagen token werkt.';
  }catch(reason){
   if(panel.isConnected&&state.proboCheck===check)notice.textContent=reason.message||'De Probo-verbinding kon niet worden bevestigd.';
  }finally{
   if(state.proboCheck===check){
    state.proboCheck=null;
    button.disabled=false;
   }
  }
 }
 function setSecretsVisible(panel,visible){
  for(const name of maskedFields)field(panel,name).type=visible?'text':'password';
  panel.querySelector('[data-supplier-access-reveal]').textContent=visible?'Inloggegevens verbergen':'Opgeslagen inloggegevens tonen';
 }
 function clearSecrets(panel){
  for(const name of secretFields)field(panel,name).value='';
  setSecretsVisible(panel,false);
 }
 function renderSource(panel,sources){
  const area=panel.querySelector('[data-supplier-access-source]');
  if(!area)return;
  area.parentElement.hidden=!sources?.length;
  area.innerHTML=(sources||[]).map(row=>{
   const details=[
    ['Contactpersoon',row.contact],['Telefoon',row.phone],['Bestel-e-mailadres',row.orderEmail],['Website',row.webshop],
    ['Productgroepen',row.productGroups?.join(' · ')],['Rubrieken',row.categories?.join(' · ')],
    ['Opslagen uit Access',row.markups?.map(value=>value+'%').join(' · ')],['Memo',row.memo]
   ].filter(([,value])=>value);
   return `<div><strong>${esc(row.name)} · ${esc(row.supplierId)}</strong><dl>${details.map(([label,value])=>`<dt>${label}</dt><dd>${esc(value)}</dd>`).join('')}</dl></div>`;
  }).join('');
 }
 function loadPublic(panel,result){
  const state=panels.get(panel);
  state.revision=result.revision;
  state.loaded=true;
  state.hasApiToken=result.hasApiToken===true;
  renderSource(panel,result.source);
  for(const name of publicFields){
   const input=field(panel,name);
   input.value=result[name]||'';
   input.defaultValue=input.value;
  }
  field(panel,'login').placeholder=result.hasLogin?'Opgeslagen':'';
  field(panel,'password').placeholder=result.hasPassword?'Opgeslagen':'';
  field(panel,'apiToken').placeholder=result.hasApiToken?'Opgeslagen':'';
  panel.querySelector('[data-supplier-access-reveal]').hidden=!result.hasLogin&&!result.hasPassword&&!result.hasApiToken;
  panel.querySelector('[data-supplier-access-fields]').disabled=false;
  panel.dataset.dirty='no';
  clearSecrets(panel);
  status(panel).textContent='Opgeslagen gegevens';
 }
 async function load(panel){
  const state=panels.get(panel);
  if(state.loading)return;
  state.loading=true;
  error(panel,'');
  const reload=panel.querySelector('[data-supplier-access-reload]');
  reload.hidden=true;
  try{
    let result;
   for(let attempt=0;;attempt++){
    try{result=await request(panel,'read');break;}
    catch(reason){
     if(reason.status!==404||attempt===2||!panel.isConnected)throw reason;
     await new Promise(resolve=>setTimeout(resolve,400));
    }
   }
   if(panel.isConnected){
    loadPublic(panel,result);
    if(state.number===proboRelationNumber)void checkProbo(panel);
   }
  }catch(reason){
   if(panel.isConnected){error(panel,reason.message);status(panel).textContent='';reload.hidden=false;}
  }finally{state.loading=false;}
 }
 function activate(form){
  const panel=form.querySelector('[data-supplier-access]');
  if(panel&&!panels.get(panel)?.loaded)load(panel);
 }
 function render(form,data){
  const area=form.querySelector('[data-directory-supplier-access]');
  if(!area)return;
  const supplier=CustomerRecords.relationRoles(data.roles,data.customer).supplier;
  const existing=area.querySelector('[data-supplier-access]');
  if(!supplier){area.replaceChildren();return;}
  if(existing&&panels.get(existing)?.number===Number(data.customer.number))return;
  area.innerHTML=`<section class="directory-supplier-access" data-supplier-access data-record-editor data-dirty="no">
   <fieldset class="directory-role-editor" data-supplier-access-fields disabled>
    <legend>Bestelgegevens leverancier</legend>
    <div class="directory-role-fields">
     <label><span class="label">Bestel-e-mailadres</span><input class="field" data-supplier-access-field="orderEmail" type="email" maxlength="254"></label>
     <label><span class="label">Klantnummer bij leverancier</span><input class="field" data-supplier-access-field="accountNumber" maxlength="120"></label>
     <label><span class="label">Webshop</span><input class="field" data-supplier-access-field="webshop" inputmode="url" maxlength="1000"></label>
     <label><span class="label">Contactpersoon leverancier</span><input class="field" data-supplier-access-field="contact" maxlength="254"></label>
     <label><span class="label">Telefoon leverancier</span><input class="field" data-supplier-access-field="phone" type="tel" maxlength="120"></label>
     <label><span class="label">Login bij leverancier</span><input class="field" data-supplier-access-field="login" maxlength="254" autocomplete="off"></label>
     <label><span class="label">Wachtwoord bij leverancier</span><input class="field" data-supplier-access-field="password" maxlength="500" type="password" autocomplete="new-password"></label>
     <label><span class="label">API-token</span><input class="field" data-supplier-access-field="apiToken" maxlength="1024" type="password" autocomplete="off"></label>
    </div>
    <div class="actions">
     <button type="button" class="btn primary" data-supplier-access-save>Bestelgegevens opslaan</button>
     <button type="button" class="btn small" data-supplier-access-reveal hidden>Opgeslagen inloggegevens tonen</button>
     ${Number(data.customer.number)===proboRelationNumber?'<button type="button" class="btn small" data-supplier-access-test-probo>Verbinding met Probo testen</button>':''}
    </div>
   </fieldset>
   ${Number(data.customer.number)===proboRelationNumber?'<p class="note" data-probo-connection-status role="status"></p>':''}
   <details class="directory-supplier-source" hidden><summary>Geïmporteerde leveranciersgegevens</summary><p class="subtext">Dit is het Excel-bronoverzicht. Wijzig de actieve bestelgegevens in de velden hierboven.</p><div data-supplier-access-source></div></details>
   <p class="note" data-supplier-access-error role="alert" hidden></p>
   <button type="button" class="btn small" data-supplier-access-reload hidden>Opnieuw laden</button>
   <span class="subtext" data-record-status role="status">Bestelgegevens laden…</span>
  </section>`;
  const panel=area.querySelector('[data-supplier-access]');
  panels.set(panel,{number:Number(data.customer.number),revision:0,busy:false,revealVersion:0});
  if(!area.closest('[data-directory-panel]')?.hidden)activate(form);
 }
 async function handle(button){
  const panel=button.closest('[data-supplier-access]');
  const state=panels.get(panel);
  if(!state||state.busy)return;
  state.busy=true;
  button.disabled=true;
  error(panel,'');
  try{
   if(button.hasAttribute('data-supplier-access-reload')){await load(panel);return;}
   if(button.hasAttribute('data-supplier-access-test-probo')){await checkProbo(panel);return;}
   if(button.hasAttribute('data-supplier-access-reveal')){
    const password=field(panel,'password');
    if(password.type==='text'){
     if(panel.dataset.dirty==='yes')setSecretsVisible(panel,false);
     else clearSecrets(panel);
     return;
    }
    const revealVersion=++state.revealVersion;
    const result=await request(panel,'reveal');
    if(!panel.isConnected||revealVersion!==state.revealVersion)return;
    if(state.revision!==result.revision)throw Error('De bestelgegevens zijn tussentijds gewijzigd. Open de relatie opnieuw.');
    for(const name of secretFields){const input=field(panel,name);if(!input.value)input.value=result[name]||'';}
    setSecretsVisible(panel,true);
    return;
   }
   const values=Object.fromEntries(publicFields.map(name=>[name,field(panel,name).value]));
   for(const name of secretFields){const input=field(panel,name);if(input.value||field(panel,'password').type==='text')values[name]=input.value;}
   const inputs=panel.querySelector('[data-supplier-access-fields]');
   inputs.disabled=true;
   try{
    const result=await request(panel,'save',values);
    if(panel.isConnected){
     loadPublic(panel,result);
     status(panel).textContent='Bestelgegevens opgeslagen';
     if(state.number===proboRelationNumber&&Object.hasOwn(values,'apiToken'))await checkProbo(panel);
    }
   }finally{inputs.disabled=false;}
  }catch(reason){if(panel.isConnected)error(panel,reason.message);}
  finally{state.busy=false;button.disabled=false;}
 }
 function hide(form){
  const panel=form.querySelector('[data-supplier-access]');
  if(!panel)return;
  panels.get(panel).revealVersion++;
  if(panel.dataset.dirty!=='yes')clearSecrets(panel);
  else setSecretsVisible(panel,false);
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest?.('[data-supplier-access-save],[data-supplier-access-reveal],[data-supplier-access-reload],[data-supplier-access-test-probo]');
  if(button)void handle(button);
 });
 return {render,hide,activate};
})();
