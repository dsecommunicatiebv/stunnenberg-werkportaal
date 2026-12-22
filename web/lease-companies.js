const LeaseCompanies=(()=>{
 const endpoint='/api/directory/lease-companies';
 const models=new WeakMap();
 const byNumber=new Map();
 let loading;
 const nameKey=value=>String(value??'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/(?:bv|nv)$/,'');
 async function request(values){
  const response=await fetch(endpoint,values?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}:{cache:'no-store'});
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data)throw Error(data?.error||'De leasemaatschappijen zijn tijdelijk niet beschikbaar.');
  return data;
 }
 function load(refresh=false){
  if(!loading||refresh)loading=request().then(entries=>{
   if(!Array.isArray(entries))throw Error('De leasemaatschappijen zijn tijdelijk niet beschikbaar.');
   byNumber.clear();
   for(const entry of entries)byNumber.set(Number(entry.number),entry);
  }).catch(error=>{loading=null;throw error;});
  return loading;
 }
 function relationFlag(number){
  return `<div class="directory-lease-role"><span class="label">Leasemaatschappij</span>
   <label class="calc-check"><input type="checkbox" data-lease-role="${esc(number)}" disabled> Leasemaatschappij</label>
   <small role="status" data-lease-status></small></div>`;
 }
 async function mountFlag(box){
  const field=box?.querySelector('[data-lease-role]');
  if(!field||models.has(field))return;
  const number=Number(field.dataset.leaseRole);
  const status=box.querySelector('[data-lease-status]');
  models.set(field,{number,status});
  status.textContent='Ophalen…';
  try{
   await load(true);
   if(!field.isConnected)return;
   field.checked=byNumber.get(number)?.enabled===true;
   field.defaultChecked=field.checked;
   field.disabled=false;
   status.textContent='';
  }catch(error){status.textContent=error.message;}
 }
 function vehicleField(line){
  const name=String(line.vehicleData?.leasemaatschappij??line.leasemaatschappij??line.leaseCompany??line.vehicleSpecs?.leasemaatschappij??'');
  return `<label><span class="label">Leasemaatschappij</span>
   <select class="field" name="vehicle-lease-company" data-lease-select disabled><option value="">Geen leasemaatschappij</option>
   ${name?`<option value="legacy" selected>${esc(name)}</option>`:''}</select>
   <small role="status" data-lease-status></small></label>`;
 }
 async function mountVehicle(form,line){
  const field=form?.querySelector('[data-lease-select]');
  if(!field)return;
  const legacy=field.value==='legacy'?field.selectedOptions[0].textContent:'';
  const number=Number(line.vehicleData?.leaseCompanyNumber||0);
  const status=field.closest('label').querySelector('[data-lease-status]');
  status.textContent='Ophalen…';
  try{
   await load(true);
   if(!field.isConnected)return;
   const active=[...byNumber.values()].filter(entry=>entry.enabled);
   const names=legacy?active.filter(entry=>nameKey(entry.name)===nameKey(legacy)):[];
   const selected=number?active.find(entry=>entry.number===number):names.length===1?names[0]:null;
   const options=[new Option('Geen leasemaatschappij','')];
   if(legacy&&!selected)options.push(new Option(legacy+' (bestaande vermelding)','legacy'));
   options.push(...active.map(entry=>new Option(entry.name,String(entry.number))));
   field.replaceChildren(...options);
   field.value=selected?String(selected.number):legacy?'legacy':'';
   field.disabled=false;
   status.textContent=active.length?'':'Markeer relaties als leasemaatschappij bij Relatiegegevens.';
  }catch(error){status.textContent=error.message;}
 }
 function readVehicle(form,vehicleData){
  const field=form.querySelector('[data-lease-select]');
  if(!field||field.disabled||field.value==='legacy')return;
  if(!field.value){vehicleData.leasemaatschappij='';delete vehicleData.leaseCompanyNumber;return;}
  const relation=byNumber.get(Number(field.value));
  if(!relation?.enabled)throw Error('Kies een actieve leasemaatschappij.');
  vehicleData.leasemaatschappij=relation.name;
  vehicleData.leaseCompanyNumber=relation.number;
 }
 document.addEventListener('change',async event=>{
  const field=event.target,model=models.get(field);
  if(clientMode||!model||field.disabled)return;
  const {number,status}=model,previous=byNumber.get(number),enabled=field.checked;
  field.disabled=true;
  status.textContent='Opslaan…';
  try{
   const saved=await request({number,enabled,revision:previous?.revision||0});
   byNumber.set(number,saved);
   field.defaultChecked=saved.enabled;
   status.textContent='Opgeslagen';
  }catch(error){
   field.checked=previous?.enabled===true;
   status.textContent=error.message;
   loading=null;
  }finally{field.disabled=false;}
 });
 return {relationFlag,mountFlag,vehicleField,mountVehicle,readVehicle};
})();
