const SupplierAccess=(()=>{
 const fields=['orderEmail','accountNumber','webshop','login','password'];
 const publicFields=fields.slice(0,3);
 const secretFields=fields.slice(3);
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
 function clearSecrets(panel){
  for(const name of secretFields)field(panel,name).value='';
  field(panel,'password').type='password';
  panel.querySelector('[data-supplier-access-reveal]').textContent='Opgeslagen inloggegevens tonen';
 }
 function loadPublic(panel,result){
  const state=panels.get(panel);
  state.revision=result.revision;
  for(const name of publicFields){
   const input=field(panel,name);
   input.value=result[name]||'';
   input.defaultValue=input.value;
  }
  field(panel,'login').placeholder=result.hasLogin?'Opgeslagen':'';
  field(panel,'password').placeholder=result.hasPassword?'Opgeslagen':'';
  panel.querySelector('[data-supplier-access-reveal]').hidden=!result.hasLogin&&!result.hasPassword;
  panel.querySelector('[data-supplier-access-fields]').disabled=false;
  panel.dataset.dirty='no';
  clearSecrets(panel);
  status(panel).textContent='Opgeslagen gegevens';
 }
 async function load(panel){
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
   if(panel.isConnected)loadPublic(panel,result);
  }catch(reason){
   if(panel.isConnected){error(panel,reason.message);status(panel).textContent='';reload.hidden=false;}
  }
 }
 function render(form,data){
  const area=form.querySelector('[data-directory-supplier-access]');
  if(!area)return;
  const supplier=CustomerRecords.relationRoles(data.roles,data.customer).creditorNumber;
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
     <label><span class="label">Login bij leverancier</span><input class="field" data-supplier-access-field="login" maxlength="254" autocomplete="off"></label>
     <label><span class="label">Wachtwoord bij leverancier</span><input class="field" data-supplier-access-field="password" maxlength="500" type="password" autocomplete="new-password"></label>
    </div>
    <div class="actions">
     <button type="button" class="btn primary" data-supplier-access-save>Bestelgegevens opslaan</button>
     <button type="button" class="btn small" data-supplier-access-reveal hidden>Opgeslagen inloggegevens tonen</button>
    </div>
   </fieldset>
   <p class="note" data-supplier-access-error role="alert" hidden></p>
   <button type="button" class="btn small" data-supplier-access-reload hidden>Opnieuw laden</button>
   <span class="subtext" data-record-status role="status">Bestelgegevens laden…</span>
  </section>`;
  const panel=area.querySelector('[data-supplier-access]');
  panels.set(panel,{number:Number(data.customer.number),revision:0,busy:false,revealVersion:0});
  load(panel);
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
   if(button.hasAttribute('data-supplier-access-reveal')){
    const password=field(panel,'password');
    if(password.type==='text'){
     password.type='password';
     button.textContent='Opgeslagen inloggegevens tonen';
     if(panel.dataset.dirty!=='yes')clearSecrets(panel);
     return;
    }
    const revealVersion=++state.revealVersion;
    const result=await request(panel,'reveal');
    if(!panel.isConnected||revealVersion!==state.revealVersion)return;
    if(state.revision!==result.revision)throw Error('De bestelgegevens zijn tussentijds gewijzigd. Open de relatie opnieuw.');
    for(const name of secretFields){const input=field(panel,name);if(!input.value)input.value=result[name]||'';}
    password.type='text';
    button.textContent='Inloggegevens verbergen';
    return;
   }
   const values=Object.fromEntries(publicFields.map(name=>[name,field(panel,name).value]));
   for(const name of secretFields){const input=field(panel,name);if(input.value||field(panel,'password').type==='text')values[name]=input.value;}
   const inputs=panel.querySelector('[data-supplier-access-fields]');
   inputs.disabled=true;
   try{
    const result=await request(panel,'save',values);
    if(panel.isConnected){loadPublic(panel,result);status(panel).textContent='Bestelgegevens opgeslagen';}
   }finally{inputs.disabled=false;}
  }catch(reason){if(panel.isConnected)error(panel,reason.message);}
  finally{state.busy=false;button.disabled=false;}
 }
 function hide(form){
  const panel=form.querySelector('[data-supplier-access]');
  if(!panel)return;
  panels.get(panel).revealVersion++;
  if(panel.dataset.dirty!=='yes')clearSecrets(panel);
  else field(panel,'password').type='password';
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest?.('[data-supplier-access-save],[data-supplier-access-reveal],[data-supplier-access-reload]');
  if(button?.hasAttribute?.('data-supplier-access-save')||button?.hasAttribute?.('data-supplier-access-reveal')||button?.hasAttribute?.('data-supplier-access-reload'))handle(button);
 });
 return {render,hide};
})();
