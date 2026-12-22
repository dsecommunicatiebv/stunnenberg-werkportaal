// Individual business records, never a whole browser database upload. Local data remains a recoverable cache.
const CloudStorage=(()=>{
 const kinds=['dossiers','requests','customerRecords','billingFinance','customerVatRates','orderHeaders','orders','plan','orderPlanningSettings'],arrays=new Set(['dossiers','requests','orderHeaders','orders','plan']),key='st-central-storage-v1',backupKey='dse-before-central-v1';
 let mode='off',error='',busy=false,lastSave='',baseline=new Map(),scheduled=false;
 const html=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
 const stamp=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');
 const recordKey=(kind,id)=>kind+'|'+id;
 // Older display formatting can be present in the browser cache. Keep the
 // confirmed values from central storage and retain pending workflow changes.
 function restoreOrderFormatting(record,stored){
  if(!record||!stored||stored.deleted||stored.data.central!==true||record.data.central!==true)return record;
  const fields=record.kind==='orderHeaders'?['client','title']:record.kind==='orders'?['approvedSnapshot']:[];
  if(!fields.length)return record;
  const data={...record.data};
  for(const field of fields){
   if(Object.hasOwn(stored.data,field))data[field]=structuredClone(stored.data[field]);
   else delete data[field];
  }
  return {...record,data};
 }
 // An explicit central reset also clears a pending completion from another browser.
 function applyProductionReset(local,central,{force=false}={}){
  const at=central.data?.productionResetAt;
  if(!at||!local||central.deleted||!force&&String(local.data.productionResetAt||'')>=at)return local;
  const fields=central.kind==='plan'?['done','doneDate','parked','planCompletion']:
   ['orders','orderHeaders'].includes(central.kind)?['productionDone','productionCompletedAt','status']:[];
  if(!fields.length)return local;
  const data={...local.data,productionResetAt:at};
  if(central.kind==='orders'&&Array.isArray(data.history)&&data.productionCompletedAt){
   const label='Productie afgemeld · '+data.productionCompletedAt;
   data.history=data.history.filter(entry=>entry!==label);
  }
  for(const field of fields){
   if(Object.hasOwn(central.data,field))data[field]=structuredClone(central.data[field]);
   else delete data[field];
  }
  return {...local,data};
 }
 async function onlyResetMarkerChanged(previous,current){
  if(!previous||current.deleted||current.revision!==previous.revision+1||!current.data?.productionResetAt)return false;
  const before={...current.data};
  delete before.productionResetAt;
  if(await signature({data:before,deleted:false})===previous.hash)return true;
  if(!previous.data?.productionResetAt||previous.data.productionResetAt===current.data.productionResetAt)return false;
  before.productionResetAt=previous.data.productionResetAt;
  return await signature({data:before,deleted:false})===previous.hash;
 }
 function managed(kind,data,source=db,id=data?.id){
 if(kind==='orders'||kind==='orderHeaders')return data?.central===true;
 if(kind==='plan')return data?.central===true||baseline.has(recordKey(kind,id))||(source.orders||[]).some(o=>o.central&&String(o.id)===String(data?.sourceLineId))||!!(source.requests||[]).find(r=>String(r.id)===String(data?.sourceLineId)&&Number(r.customerNumber)>0&&baseline.has(recordKey('requests',r.id)));
 if(kind==='orderPlanningSettings')return baseline.has(recordKey(kind,id))||(source.orderHeaders||[]).some(h=>h.central&&(h.routes||[]).some(route=>route+':'+h.orderNumber===id));
 return true;
 }
 function snapshot(source=db){const clean=typeof QuickCalculations==='undefined'?source:QuickCalculations.persistentSnapshot(source),records=new Map();for(const kind of kinds){const rows=arrays.has(kind)?(clean[kind]||[]).map(data=>[data.id,data]):Object.entries(clean[kind]||{});for(const [id,data] of rows)if(id&&data&&managed(kind,data,clean,id)){const value=structuredClone(data);if(kind==='plan')value.central=true;const key=recordKey(kind,id);records.set(key,restoreOrderFormatting({id:String(id),kind,data:value,deleted:false},baseline.get(key)));}}return records;}
 async function signature(record){return stamp({data:record.data,deleted:record.deleted});}
 async function api(action,payload){const path=action==='read'?'read?kind='+encodeURIComponent(payload.kind)+'&offset='+payload.offset+(payload.withoutInvoiceSource?'&withoutInvoiceSource=1':''):action;const post=!['read','status','quote-link-updates'].includes(action)&&!action.startsWith('production-state?');const r=await fetch('/api/cloud/'+path,{method:post?'POST':'GET',credentials:'same-origin',cache:'no-store',...(post?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error||'Centrale opslag is niet bereikbaar.'),{status:r.status});return data;}
 async function remote(){
  const pages=await Promise.all(kinds.map(async kind=>{
   const records=[];
   for(let offset=0;;offset+=50){
    const result=await api('read',{kind,offset});
    records.push(...await Promise.all(result.records.map(async row=>[
     recordKey(kind,row.id),{...row,kind,hash:await signature(row)}
    ])));
    if(!result.more)return records;
   }
  }));
  return new Map(pages.flat());
 }
 async function refreshForActions(){
  if(clientMode)return;
  await idle();
  busy=true;
  try{
   const cloud=await remote();
   if(clientMode||view!=='Overzicht')return;
   const meta=storedMeta();
   const local=snapshot(),before=JSON.stringify([...local.values()]);
   const {merged,base,conflicts}=await mergeForUpload(local,cloud,meta,{useCentralOnFirstConflict:true});
   if(clientMode||view!=='Overzicht')return;
   if(JSON.stringify([...snapshot().values()])!==before)throw Error('Er zijn intussen lokale wijzigingen gemaakt. Probeer het opnieuw.');
   if(!meta?.connected||conflicts)backup();
   apply(merged);
   baseline=base;
   mode='connected';
   error='';
   persistMeta();
   return {conflicts};
  }finally{
   busy=false;
   repaint();
  }
 }
 async function currentPlanning({centralOnly=false}={}){
  const rows=new Map();
  for(let offset=0;;offset+=50){
   const page=await api('read',{kind:'plan',offset,withoutInvoiceSource:centralOnly});
   for(const record of page.records)rows.set(String(record.id),record);
   if(!page.more)break;
  }
  const central=[...rows.values()].filter(row=>!row.deleted).map(row=>row.data);
  if(centralOnly)return central;
  const local=(db.plan||[]).filter(row=>!rows.has(String(row.id))&&!row.central);
  return [...local,...central];
 }
 async function refreshOrderProduction(number){
  if(clientMode)throw Error('Alleen medewerkers kunnen de centrale order openen.');
  await idle();
  busy=true;
  try{
   const {records}=await api('production-state?number='+encodeURIComponent(number));
   const previous=storedMeta()?.entries||{};
   let backedUp=false;
   for(const record of records){
    const id=String(record.id),key=recordKey(record.kind,id);
    const rows=db[record.kind]??=[];
    const index=rows.findIndex(row=>String(row.id)===id);
    const local=index<0?null:{id,kind:record.kind,deleted:false,data:rows[index]};
    const updated=applyProductionReset(local,record,{force:true});
    const old=baseline.get(key)||previous[key];
    const hash=await signature(record);
    const unchanged=local&&old&&await signature(local)===old.hash;
    if(local&&updated===local&&!unchanged)continue;
    if(local&&updated!==local&&!backedUp){backup();backedUp=true;}
    const data=structuredClone(updated!==local?updated.data:record.data);
    if(index<0)rows.push(data);
    else rows[index]=data;
    if(!local||unchanged||await signature({data,deleted:false})===hash||await onlyResetMarkerChanged(old,record)){
     baseline.set(key,{...record,id,hash});
     persistMeta({onlyKey:key});
    }
   }
   cache();
   return true;
  }finally{busy=false;repaint();}
 }
 async function refreshAccessPlanning(){
  await idle();
  const records=[];
  for(let offset=0;;offset+=50){
   const page=await api('read',{kind:'plan',offset});
   records.push(...page.records.filter(row=>row.data?.accessArchiveKey));
   if(!page.more)break;
  }
  await idle();
  const local=new Map((db.plan||[]).map(row=>[String(row.id),row]));
  for(const entry of records){
   const key=recordKey('plan',entry.id),previous=baseline.get(key),row=local.get(entry.id);
   if(previous&&row&&await signature({data:row,deleted:false})!==previous.hash)continue;
   if(entry.deleted)local.delete(entry.id);
   else local.set(entry.id,structuredClone(entry.data));
   baseline.set(key,{...entry,kind:'plan',hash:await signature(entry)});
  }
  db.plan=[...local.values()];
  cache();
  if(mode==='connected')persistMeta();
 }
 async function saveAccessPlanning(task){
  await idle();
  const id=String(task.id),key=recordKey('plan',id);
  const old=baseline.get(key);
  if(old&&!old.deleted&&old.hash===await signature({data:task,deleted:false}))return true;
  const response=await api('write',{kind:'plan',id,data:task,deleted:false,revision:old?.revision||0});
  const canonical={kind:'plan',id,data:response.data||task,revision:response.revision,deleted:false};
  baseline.set(key,{...canonical,hash:await signature(canonical)});
  const index=db.plan.findIndex(row=>String(row.id)===id);
  if(index!==-1)db.plan[index]=structuredClone(canonical.data);
  cache();
  if(mode==='connected')persistMeta();
  return true;
 }
 function storedMeta(){try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}}
 function persistMeta({onlyKey}={}){
  const entries=onlyKey?{...storedMeta()?.entries}:{};
  const records=onlyKey?[[onlyKey,baseline.get(onlyKey)]]:baseline;
  for(const [id,r] of records)entries[id]={revision:r.revision,hash:r.hash};
  localStorage.setItem(key,JSON.stringify({connected:true,entries,lastSave}));
 }
 function repaint(){if(typeof view!=='undefined'&&view==='Centrale opslag'&&typeof render==='function')render();}
 function page(){const records=snapshot(),counts=Object.fromEntries(kinds.map(k=>[k,[...records.values()].filter(r=>r.kind===k).length]));return `<section class="heading"><div><h1>Centrale opslag.</h1><p>Aanvragen, calculaties, nieuwe orders en planning centraal bewaren.</p></div></section><section class="panel cloud-panel"><h2>${mode==='connected'?'Deze browser is aangesloten':mode==='error'?'Controle nodig':'Overstappen naar centrale opslag'}</h2><p>De bestaande browsergegevens blijven als kopie behouden. Iedere aanvraag, calculatieregel en klantmutatie wordt afzonderlijk opgeslagen. Een wijziging elders wordt niet stilzwijgend overschreven.</p><div class="kv">${[['Aanvragen / dossierkoppen',counts.dossiers],['Calculatieregels',counts.requests],['Klant-, contact- en adresmutaties',counts.customerRecords],['Factuur- en btw-instellingen',counts.billingFinance+counts.customerVatRates],['Centrale orders',counts.orderHeaders],['Centrale orderregels',counts.orders],['Centrale planningsregels',counts.plan]].map(([label,n])=>`<div><span>${label}</span><strong>${n}</strong></div>`).join('')}</div>${error?`<p class="note" role="alert">${html(error)}</p>`:''}<div class="actions"><button class="btn primary" data-cloud-upload ${busy?'disabled':''} data-save-action>${mode==='connected'||mode==='error'?'Lokale wijzigingen opnieuw centraal opslaan':'Gegevens uit deze browser centraal bewaren'}</button><button class="btn" data-cloud-download ${busy?'disabled':''}>Centrale gegevens ophalen</button><button class="btn" data-cloud-backup>Lokale veiligheidskopie downloaden</button></div><p class="subtext">${lastSave?'Laatste centrale opslag: '+html(DateFields.timestamp(lastSave,{time:true,seconds:true})):''}</p><h3>Deze stap</h3><p>Aanvraagkoppen, calculatieregels, klantmutaties, factuurinstellingen en btw-keuzes. Nieuwe orders worden met één centraal nummer vastgelegd; hun planningsregels en leverafspraken worden eveneens centraal bewaard.</p><h3>Volgende stap</h3><p>Dagafwijkingen, stamgegevens, centrale offertenummering en het oorspronkelijke Access-orderarchief volgen nog. Nieuwe orders krijgen hun nummer centraal en bewaren hun regels en planning in Supabase. Oudere lokaal aangemaakte orders blijven in deze browser behouden en moeten afzonderlijk worden overgenomen. De Microsoft-login volgt na de configuratie door ICT.</p><p class="subtext">‘Bekijk als klant’ blijft een demo. Deze aansluiting verleent geen externe klanttoegang en verstuurt geen e-mail.</p></section>`;}
 function backup(){const value=JSON.stringify(db);if(!localStorage.getItem(backupKey))localStorage.setItem(backupKey,value);else if(localStorage.getItem(backupKey)!==value)localStorage.setItem(backupKey+'-latest',value);}
 function cache(){localStorage.setItem('dse-prototype-v1',JSON.stringify(typeof QuickCalculations==='undefined'?db:QuickCalculations.persistentSnapshot(db)));}
 function apply(records,fresh=false){const draft={...db},temporaryRequests=(db.requests||[]).filter(r=>typeof QuickCalculations==='undefined'?r.standalonePurpose==='temporary':QuickCalculations.isTemporary(r,db)),temporaryDossiers=(db.dossiers||[]).filter(r=>r.standalonePurpose==='temporary');for(const kind of kinds){const rows=[...records.values()].filter(r=>r.kind===kind&&!r.deleted);if(arrays.has(kind)){const incoming=rows.map(r=>structuredClone(r.data)),keep=!fresh&&['orders','orderHeaders','plan'].includes(kind)?(db[kind]||[]).filter(r=>!managed(kind,r,draft)):[];if(keep.some(a=>incoming.some(b=>String(a.id)===String(b.id))))throw Error('Een lokaal order- of planningsnummer is centraal al in gebruik. Je lokale kopie is behouden.');draft[kind]=[...incoming,...keep];}else{const keep=!fresh&&kind==='orderPlanningSettings'?Object.fromEntries(Object.entries(db[kind]||{}).filter(([id,data])=>!managed(kind,data,draft,id))):{};draft[kind]={...keep,...Object.fromEntries(rows.map(r=>[r.id,structuredClone(r.data)]))};}}
 if(typeof MapOptions!=='undefined')MapOptions.normalizeRecords(draft);
 draft.requests.push(...temporaryRequests.filter(r=>!draft.requests.some(x=>x.id===r.id)));draft.dossiers.push(...temporaryDossiers.filter(r=>!draft.dossiers.some(x=>x.id===r.id)));localStorage.setItem('dse-prototype-v1',JSON.stringify(typeof QuickCalculations==='undefined'?draft:QuickCalculations.persistentSnapshot(draft)));for(const kind of kinds)db[kind]=draft[kind];}
 async function mergeForUpload(local,cloud,meta,{useCentralOnFirstConflict=false}={}){
  const merged=new Map(local),base=new Map();
  let conflicts=0;
  for(const [id,c] of cloud){
   if(c.deleted&&(c.data?.retiredDemo===true||c.data?.retiredBeforeAccess===true||c.kind==='requests'&&typeof LegacyExamples!=='undefined'&&LegacyExamples.enabled&&LegacyExamples.archivedRequest(c.data))){
    merged.delete(id);base.set(id,c);continue;
   }
   const old=meta?.entries?.[id],formatted=restoreOrderFormatting(local.get(id),c);
   const l=applyProductionReset(formatted,c),lh=l?await signature(l):null;
   if(l)merged.set(id,l);
   if(lh===c.hash){base.set(id,c);continue;}
   if(l!==formatted&&await onlyResetMarkerChanged(old,c)){base.set(id,c);continue;}
   if(!old){
    if(l){
     if(!useCentralOnFirstConflict)throw Error('Een lokale en centrale versie verschillen. Download eerst je lokale veiligheidskopie en kies bewust voor centrale gegevens ophalen.');
     conflicts++;
    }
    if(c.deleted)merged.delete(id);else merged.set(id,c);
    base.set(id,c);
   }else if(lh===old.hash){merged.set(id,c);base.set(id,c);}
   else{base.set(id,{...c,revision:old.revision,hash:old.hash});}
  }
  for(const id of Object.keys(meta?.entries||{}))if(!cloud.has(id))throw Error('Eerder opgeslagen centrale gegevens ontbreken. Je lokale kopie is behouden.');
  return {merged,base,conflicts};
 }
 async function upload({flushPending=true}={}){if(busy||clientMode)return;busy=true;error='';repaint();try{const local=snapshot(),localBefore=JSON.stringify([...local.values()]),meta=storedMeta(),cloud=await remote();if(JSON.stringify([...snapshot().values()])!==localBefore)throw Error('Er zijn intussen lokale wijzigingen gemaakt. Klik opnieuw om de laatste versie over te nemen.');const {merged,base}=await mergeForUpload(local,cloud,meta);backup();apply(merged);baseline=base;mode='connected';persistMeta();}catch(e){mode='error';error=e.message;}finally{busy=false;repaint();}if(flushPending&&mode==='connected')await flush();}
 async function download(){if(busy||clientMode)return;if(snapshot().size&&!window.confirm('De centrale aanvragen en klantmutaties openen? De huidige gegevens worden eerst als lokale veiligheidskopie bewaard. Niet centraal opgeslagen wijzigingen blijven alleen in die kopie staan.'))return;busy=true;error='';repaint();try{const before=JSON.stringify([...snapshot().values()]),records=await remote();if(JSON.stringify([...snapshot().values()])!==before)throw Error('Er zijn intussen lokale wijzigingen gemaakt. Klik opnieuw om de laatste versie te behouden.');if(![...records.values()].some(r=>!r.deleted)&&snapshot().size)throw Error('Er staan nog geen gegevens centraal. Kies eerst gegevens uit deze browser centraal bewaren.');backup();apply(records);baseline=records;mode='connected';lastSave=new Date().toISOString();persistMeta();}catch(e){mode='error';error=e.message;}finally{busy=false;repaint();if(typeof render==='function')render();}}
 async function writeRecord(record,{scoped=false,localHash=record.hash}={}){
  const {kind,id,data,deleted,revision}=record;
  const response=await api('write',{kind,id,data,deleted,revision});
  const canonical=response.data?{...record,data:response.data}:record;
  canonical.hash=await signature(canonical);
  const key=recordKey(kind,id);
  if(response.data){
   const live=snapshot().get(key);
   if(live&&await signature(live)===localHash){
    if(arrays.has(kind)){
     const index=(db[kind]||[]).findIndex(row=>String(row.id)===id);
     if(index>=0)db[kind][index]=structuredClone(response.data);
    }else{
     db[kind]??={};
     db[kind][id]=structuredClone(response.data);
    }
    cache();
   }
  }
  baseline.set(key,{...canonical,revision:response.revision});
  lastSave=new Date().toISOString();
  persistMeta({onlyKey:scoped?key:undefined});
 }
 async function flush(){
  if(busy||mode!=='connected'||clientMode)return;
  busy=true;
  repaint();
  try{
   for(let pass=0;pass<8;pass++){
    const current=snapshot(),changes=[];
    for(const [key,record] of current){
     const hash=await signature(record),old=baseline.get(key);
     if(!old||old.hash!==hash)changes.push({...record,hash,revision:old?.revision||0});
    }
    for(const [key,old] of baseline){
     if(!old.deleted&&!current.has(key))changes.push({...old,deleted:true,hash:await signature({...old,deleted:true})});
    }
    if(!changes.length)break;
    changes.sort((a,b)=>kinds.indexOf(a.kind)-kinds.indexOf(b.kind));
    for(const record of changes)await writeRecord(record);
   }
  }catch(reason){mode='error';error=reason.message;}
  finally{busy=false;repaint();}
 }
 async function adoptCustomer(records){if(clientMode)throw Error('Alleen medewerkers kunnen klantgegevens overnemen.');for(const row of records||[]){if(row.kind!=='customerRecords'||!row.data?.customerNumber||!row.revision)continue;const record={...row,hash:await signature(row)};db.customerRecords??={};db.customerRecords[row.id]=structuredClone(row.data);baseline.set(recordKey('customerRecords',row.id),record);}cache();persistMeta();}
 async function customerChange(kind,id,message){
 if(!clientMode||!['requests','orders'].includes(kind))throw Error('Open het project vanuit je klantoverzicht.');
 const local=(db[kind]||[]).find(r=>r.id===id);if(!local||!(kind==='orders'?customerOwnsOrder(local):Zonwering.matches(local)))throw Error('Dit project is niet beschikbaar.');
 const text=String(message||'').trim();if(!text||text.length>4000)throw Error('Vul je aanpassing in (maximaal 4000 tekens).');
 await idle();if(mode!=='connected')throw Error('Het verzoek is nog niet verzonden: de centrale opslag is niet verbonden. Neem contact op met Stunnenberg.');
 const old=baseline.get(recordKey(kind,id));if(!old||old.deleted)throw Error('Dit project is nog niet centraal beschikbaar. Het verzoek is niet verzonden.');
 const data=structuredClone(old.data),change={id:crypto.randomUUID(),message:text,createdAt:new Date().toISOString(),customerNumber:Zonwering.customerNumber(),status:'open'};data.customerChanges??=[];data.customerChanges.push(change);
 const response=await api('write',{kind,id,data,deleted:false,revision:old.revision});const canonical={...old,data:response.data||data,revision:response.revision};canonical.hash=await signature(canonical);baseline.set(recordKey(kind,id),canonical);const index=db[kind].findIndex(r=>r.id===id);db[kind][index]=structuredClone(canonical.data);cache();lastSave=new Date().toISOString();persistMeta();return change;
 }
 function saved(){if(mode!=='connected'||clientMode)return;if(!scheduled){scheduled=true;Promise.resolve().then(()=>{scheduled=false;flush();});}}
 async function boot(){const meta=storedMeta();if(typeof db==='undefined'||clientMode)return;if(!meta?.connected){if(typeof browserHadSavedData==='undefined'||browserHadSavedData)return;mode='checking';busy=true;repaint();try{const before=JSON.stringify([...snapshot().values()]),records=await remote();if(before!==JSON.stringify([...snapshot().values()]))throw Error('Er zijn intussen wijzigingen gemaakt. Open Centrale opslag om verder te gaan.');if(!records.size){mode='off';repaint();return;}backup();apply(records,true);baseline=records;mode='connected';persistMeta();if(typeof render==='function')render();}catch(e){mode='error';error=e.message;}finally{busy=false;}repaint();return;}mode='checking';busy=true;lastSave=meta.lastSave||'';repaint();try{const local=snapshot(),before=JSON.stringify([...local.values()]),cloud=await remote();if(JSON.stringify([...snapshot().values()])!==before)throw Error('Er zijn intussen lokale wijzigingen gemaakt. Open Centrale opslag en klik opnieuw opslaan.');const {merged,base}=await mergeForUpload(local,cloud,meta);backup();apply(merged);baseline=base;mode='connected';persistMeta();if(typeof render==='function')render();busy=false;await flush();}catch(e){mode='error';error=e.message;}finally{busy=false;}repaint();}
 async function idle(){const start=Date.now();while(busy){if(Date.now()-start>25000)throw Error('De centrale opslag is nog bezig. Probeer opnieuw zodra opslaan klaar is.');await new Promise(resolve=>setTimeout(resolve,30));}}
 async function sync(){if(clientMode)throw Error('Alleen medewerkers kunnen centraal opslaan.');await idle();if(mode!=='connected')await upload();else await flush();await idle();if(mode!=='connected')throw Error(error||'Sluit eerst de centrale opslag aan.');return true;}
 async function syncOrderPlanning({planIds,settingsId,calculationIds=[],retryAfterReset=true}){
  if(clientMode)throw Error('Alleen medewerkers kunnen de planning opslaan.');
  await idle();
  busy=true;
  try{
   const records=snapshot(),previous=storedMeta()?.entries||{};
   const planKeys=[...new Set(planIds.map(id=>recordKey('plan',String(id))))];
   const planRecords=planKeys.map(key=>records.get(key));
   if(!planRecords.length||planRecords.some(record=>!record)){
    throw Error('Neem deze order eerst centraal over om de planning op te slaan.');
   }
   const settingsKey=settingsId?recordKey('orderPlanningSettings',settingsId):null;
   const settings=settingsKey&&records.get(settingsKey);
   if(settingsKey&&!settings)throw Error('De centrale order ontbreekt bij de planningsinstellingen.');
   const labels={plan:'Planregel',orderPlanningSettings:'Planningsinstellingen',requests:'Calculatie',orders:'Orderregel'};
   const currentByOrder=new Map();
   for(const record of [...planRecords,...(settings?[settings]:[]),...calculationIds.map(key=>records.get(key)).filter(Boolean)]){
    const key=recordKey(record.kind,record.id);
    const old=baseline.get(key)||previous[key];
    const hash=await signature(record);
    if(hash===old?.hash)continue;
    try{
     await writeRecord({...record,hash,revision:old?.revision||0},{scoped:true});
    }catch(error){
     const number=String(record.data.orderNumber||'');
     if(retryAfterReset&&record.kind==='plan'&&error.status===409&&/^\d+$/.test(number)){
      try{
       if(!currentByOrder.has(number)){
        const current=await api('production-state?number='+encodeURIComponent(number));
        currentByOrder.set(number,current.records);
       }
       const central=currentByOrder.get(number).find(row=>row.kind===record.kind&&String(row.id)===record.id);
       if(central&&await onlyResetMarkerChanged(old,central)){
        const rebased=applyProductionReset(record,central,{force:true});
        await writeRecord({...rebased,hash:await signature(rebased),revision:central.revision},{scoped:true,localHash:hash});
        continue;
       }
      }catch(retryError){throw Error(labels[record.kind]+' · '+retryError.message);}
     }
     throw Error(labels[record.kind]+' · '+error.message);
    }
   }
   return true;
  }finally{busy=false;repaint();}
 }
 function productionPending(number){
  const matches=row=>String(row.orderNumber)===String(number);
  return (db.plan||[]).some(row=>{
   if(!matches(row)||!row.done)return false;
   const saved=baseline.get(recordKey('plan',String(row.id)))?.data;
   return saved&&saved.done!==true;
  })||['orders','orderHeaders'].some(kind=>(db[kind]||[]).some(row=>{
    if(!matches(row)||!row.productionDone)return false;
    const saved=baseline.get(recordKey(kind,String(row.id)))?.data;
    return saved&&(!saved.productionDone||saved.status!==row.status);
   }));
 }
 async function syncOrderProduction({planIds,lineIds,headerId}){
  await syncOrderPlanning({planIds,retryAfterReset:false});
  await idle();
  busy=true;
  try{
   const records=snapshot(),previous=storedMeta()?.entries||{};
   const keys=[...new Set(lineIds.map(id=>recordKey('orders',String(id))))];
   if(headerId)keys.push(recordKey('orderHeaders',String(headerId)));
   for(const key of keys){
    const record=records.get(key),old=baseline.get(key)||previous[key];
    if(!record||!old?.revision||!record.data.productionDone){
     throw Error('De afgemelde orderregel of orderkop is niet centraal beschikbaar.');
    }
    const {id,kind,data}=record;
    if(old.data?.productionDone&&old.data.status===data.status)continue;
    const saved=await api('complete-production',{id,kind,revision:old.revision,
     completedAt:data.productionCompletedAt,status:data.status});
    const canonical={...record,data:saved.data,revision:saved.revision};
    canonical.hash=await signature(canonical);
    const local=(db[kind]||[]).find(item=>String(item.id)===id);
    if(local){
     const {productionDone,productionCompletedAt,status}=saved.data;
     Object.assign(local,{productionDone,productionCompletedAt,status});
     if(kind==='orders'){
      local.history??=[];
      const marker='Productie afgemeld · '+productionCompletedAt;
      if(!local.history.includes(marker))local.history.push(marker);
     }
    }
    baseline.set(key,canonical);
    lastSave=new Date().toISOString();
    cache();
    persistMeta({onlyKey:key});
   }
   return true;
  }finally{busy=false;repaint();}
 }
 async function updateExistingOrder(kind,id,changes,expected){
  if(clientMode)throw Error('Alleen medewerkers kunnen een order wijzigen.');
  const allowed=kind==='orders'?['subject','description','productSpecification','status','invoiceAdjustments','vehicleData','kenteken','lineDestinations']:kind==='orderHeaders'?['expectedDeliveryDate','workflowHistory']:[];
  if(!allowed.length||Object.keys(changes).some(key=>!allowed.includes(key)))throw Error('Deze ordervelden kunnen hier niet worden gewijzigd.');
  if(Object.hasOwn(changes,'status')&&!['ordered','vervallen','zeroInvoice'].includes(changes.status))throw Error('Kies een geldige orderregelstatus.');
  await idle();
  const key=recordKey(kind,id),old=baseline.get(key);
  if(mode!=='connected'||!old||old.deleted)throw Error('Haal eerst de actuele order op via Centrale opslag.');
  busy=true;
  try{
   const local=restoreOrderFormatting(snapshot().get(key),old);
   if(!local||await signature(local)!==old.hash||Object.keys(changes).some(field=>JSON.stringify(old.data[field])!==JSON.stringify(expected[field]))){
    throw Error('De order is intussen gewijzigd. Open de actuele order opnieuw.');
   }
   if(Object.keys(changes).every(field=>JSON.stringify(old.data[field])===JSON.stringify(changes[field])))return;
   const data={...old.data,...changes};
   const event=kind==='orderHeaders'&&changes.workflowHistory?.at(-1);
   const fields=kind==='orders'&&(Object.hasOwn(changes,'vehicleData')||Object.hasOwn(changes,'lineDestinations'))?changes:
    event?.action==='orderDestinationChanged'?{destination:event.destination}:
    event?.action==='orderBillingSetupChanged'?{billingSetup:event.setup}:null;
   const response=fields?await api('order-details',{kind,id,revision:old.revision,values:fields}):
    await api('write',{kind,id,data,deleted:false,revision:old.revision});
   const canonical={...old,data:response.data||data,revision:response.revision};
   canonical.hash=await signature(canonical);
   baseline.set(key,canonical);
   const index=db[kind].findIndex(row=>String(row.id)===id);
   if(index>=0){
    const current=db[kind][index];
    const updated={...canonical.data};
    for(const [field,value] of Object.entries(current)){
     if(!Object.hasOwn(changes,field)&&JSON.stringify(value)!==JSON.stringify(local.data[field]))updated[field]=value;
    }
    db[kind][index]=updated;
   }
   lastSave=new Date().toISOString();
   try{cache();persistMeta();}
   catch{throw Error('De wijziging staat centraal. De lokale kopie kon niet worden opgeslagen.');}
  }finally{busy=false;repaint();}
 }
 async function saveRepeatedVehicle(draft,line,sourceId){
  if(clientMode)throw Error('Alleen medewerkers kunnen een orderregel herhalen.');
  await idle();
  const source=baseline.get(recordKey('orders',sourceId));
  if(!source?.revision||source.deleted)throw Error('Open eerst de actuele centrale orderregel.');
  busy=true;
  try{
   const records=await api('repeat-vehicle-line',{source:sourceId,revision:source.revision,draft,line});
   if(!Array.isArray(records)||!records.some(row=>row.kind==='dossiers'&&row.id===draft.id)||
    !records.some(row=>row.kind==='requests'&&row.id===line.id))throw Error('Het herhaalconcept kon niet worden bevestigd.');
   await acceptCentralRecords(records);
  }finally{busy=false;repaint();}
 }
 async function acceptCentralRecords(records){
  const updated=[];
  for(const record of records){
   const entry={...record,hash:await signature(record)},key=recordKey(record.kind,record.id);
   updated.push([key,entry]);
  }
  const merged=snapshot();
  for(const [key,entry] of updated)merged.set(key,entry);
  apply(merged);
  for(const [key,entry] of updated)baseline.set(key,entry);
  lastSave=new Date().toISOString();persistMeta();
 }
 function newQuoteLink(){
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
  return {token,url:'https://stunnenberg-offerte-akkoord.werkruimte-v-1901.chatgpt.site/#'+token};
 }
 async function withQuoteRecords(id,verify,action){
  await idle();
  if(!baseline.size&&mode!=='connected'){
   await upload({flushPending:false});
   if(mode!=='connected')throw Error(error||'De centrale opslag is niet bereikbaar.');
  }
  await idle();
  busy=true;
  try{
   verify();
   const target=OrderConversion.target(id);
   const header=target.dossier?recordKey('dossiers',target.id):null;
   const lineKeys=target.rows.map(row=>[row.id,recordKey('requests',row.id)]);
   const keys=[...(header?[header]:[]),...lineKeys.map(([,key])=>key)];
   const current=snapshot();
   for(const key of keys){
    const record=current.get(key),old=baseline.get(key);
    if(!record||old?.deleted)throw Error('Open de actuele offerte opnieuw.');
    const hash=await signature(record);
    if(old?.hash!==hash)await writeRecord({...record,hash,revision:old?.revision||0});
   }
   verify();
   const expected={header:header?baseline.get(header)?.revision:undefined,
    lines:Object.fromEntries(lineKeys.map(([line,key])=>[line,baseline.get(key)?.revision]))};
   if((header&&!Number.isInteger(expected.header))||Object.values(expected.lines).some(revision=>!Number.isInteger(revision)))
    throw Error('De offerte is nog niet centraal beschikbaar.');
   return await action(target.sourceKey,expected);
  }finally{busy=false;repaint();}
 }
 async function issueQuoteLink(id,model,pdf,verify,token){
  if(clientMode)throw Error('Alleen medewerkers kunnen een klantlink maken.');
  if(pdf.length>190000)throw Error('De offerte-pdf is te groot voor een persoonlijke link.');
  return withQuoteRecords(id,verify,async(sourceKey,expected)=>{
   let binary='';
   for(let offset=0;offset<pdf.length;offset+=8192)binary+=String.fromCharCode(...pdf.subarray(offset,offset+8192));
   const {token:issued}=await api('issue-quote-link',{sourceKey,expected,token,offer:{
    number:String(model.number),title:model.title,version:Number(model.version)||1,pdf:btoa(binary)
   }});
   if(issued!==token)throw Error('De persoonlijke klantlink kon niet worden gemaakt.');
  });
 }
 async function saveQuoteWorkflow(id,verify,endpoint,acceptance){
  if(clientMode)throw Error('Alleen medewerkers kunnen de offertestatus wijzigen.');
  return withQuoteRecords(id,verify,async(sourceKey,expected)=>{
   const {records}=await api(endpoint,{sourceKey,expected,acceptance});
   if(!Array.isArray(records))throw Error('De offertestatus kon niet worden bevestigd.');
   if(records.length)await acceptCentralRecords(records);
   return records.length>0;
  });
 }
 const advanceQuoteTest=(id,verify)=>saveQuoteWorkflow(id,verify,'quote-workflow-test');
 const acceptQuote=(id,verify,acceptance)=>saveQuoteWorkflow(id,verify,'quote-acceptance',acceptance);
 let checkingQuoteReplies=false;
 async function refreshQuoteReplies(){
  const visible=()=>!clientMode&&view==='Overzicht'&&!document.hidden&&!document.querySelector('#overlay .drawer');
  if(checkingQuoteReplies||!baseline.size||busy||!visible())return;
  checkingQuoteReplies=true;
  try{
   const result=await api('quote-link-updates');
   if(busy||!visible()||!Array.isArray(result.records))return;
   const local=snapshot();
   const changed=result.records.filter(row=>{
    const stored=baseline.get(recordKey(row.kind,row.id));
    return stored&&!stored.deleted&&row.revision>stored.revision;
   });
   for(const row of changed){
    const key=recordKey(row.kind,row.id);
    if(!local.has(key)||await signature(local.get(key))!==baseline.get(key)?.hash)return;
   }
   if(changed.length&&!busy&&visible()){
    const latest=snapshot();
    if(changed.some(row=>{
     const key=recordKey(row.kind,row.id);
     return JSON.stringify(latest.get(key))!==JSON.stringify(local.get(key));
    }))return;
    await acceptCentralRecords(changed);
    render();
   }
  }catch{/* Opening the workspace still reloads central records. */}
  finally{checkingQuoteReplies=false;}
 }
 async function saveOrderProjects(id,entry,history){
  if(clientMode)throw Error('Alleen medewerkers kunnen projectmappen koppelen.');
  await idle();
  const key=recordKey('orderHeaders',id),stored=baseline.get(key),local=snapshot().get(key);
  if(!stored||stored.deleted||!local)throw Error('Haal de centrale order opnieuw op.');
  busy=true;
  try{
   if(stored.hash!==await signature(local)||JSON.stringify(stored.data.workflowHistory)!==JSON.stringify(history))
    throw Error('De order is intussen gewijzigd. Open de actuele order opnieuw.');
   const record=await api('order-projects',{id,revision:stored.revision,locations:entry.locations,root:entry.root});
   if(record?.kind!=='orderHeaders'||record.id!==id||!Number.isInteger(record.revision))
    throw Error('Opslaan van de projectmappen kon niet worden bevestigd.');
   await acceptCentralRecords([record]);
  }finally{busy=false;repaint();}
 }
 async function saveLineVehicleFolder(id,path,expected){
  if(clientMode)throw Error('Alleen medewerkers kunnen voertuigprojectmappen koppelen.');
  await idle();
  const key=recordKey('orders',id),stored=baseline.get(key),local=snapshot().get(key);
  if(!stored||stored.deleted||!local)throw Error('Haal de centrale orderregel opnieuw op.');
  busy=true;
  try{
   if(stored.hash!==await signature(local)||(stored.data.vehicleFolderPath||'')!==expected){
    throw Error('De regel is intussen gewijzigd. Open de actuele orderregel opnieuw.');
   }
   if(path===expected)return stored.data;
   const record=await api('order-line-vehicle-folder',{id,revision:stored.revision,path});
   if(record?.kind!=='orders'||record.id!==id||(record.data?.vehicleFolderPath||'')!==path||!Number.isInteger(record.revision)){
    throw Error('Opslaan van de voertuigmap kon niet worden bevestigd.');
   }
   await acceptCentralRecords([record]);
   return record.data;
  }finally{busy=false;repaint();}
 }
 async function saveOrderConfirmation(id,confirmation){
  if(clientMode)throw Error('Alleen medewerkers kunnen een opdrachtbevestiging opslaan.');
  await idle();
  const stored=baseline.get(recordKey('orderHeaders',id));
  if(!stored||stored.deleted)throw Error('Haal de centrale order opnieuw op.');
  busy=true;repaint();
  try{
   const record=await api('order-confirmation',{id,revision:stored.revision,confirmation});
   if(record?.kind!=='orderHeaders'||record.id!==id||!Number.isInteger(record.revision))throw Error('Opslaan kon niet worden bevestigd.');
   await acceptCentralRecords([record]);
  }finally{busy=false;repaint();}
 }
 async function archiveRequest(id,resolve){
  if(clientMode)throw Error('Alleen medewerkers kunnen een aanvraag verwijderen.');
  await idle();
  function selection(){
   const {group,lineIds}=resolve();
   const lineRecords=lineIds.map(lineId=>baseline.get(recordKey('requests',lineId)));
   const groupRecord=group?baseline.get(recordKey('dossiers',id)):null;
   const records=group?[groupRecord,...lineRecords]:lineRecords;
   return {group,lineIds,lineRecords,groupRecord,records};
  }
  let target=selection();
  if(target.records.some(record=>!record)){
   if(!await refreshForActions())throw Error('Open de actuele aanvraag opnieuw.');
   target=selection();
  }
  if(target.records.some(record=>record?.deleted))throw Error('De aanvraag is intussen verwijderd. Open de actuele actielijst.');
  if(target.records.every(record=>!record)){
   backup();
   const remaining=snapshot();
   if(target.group)remaining.delete(recordKey('dossiers',id));
   for(const lineId of target.lineIds)remaining.delete(recordKey('requests',lineId));
   apply(remaining);
   return;
  }
  if(target.records.some(record=>!Number.isInteger(record?.revision)))
   throw Error('Deze aanvraag heeft nog lokale en centrale regels. Open de actuele aanvraag opnieuw.');
  const groupRevision=target.groupRecord?.revision??null;
  const lines=Object.fromEntries(target.lineIds.map((lineId,index)=>[lineId,target.lineRecords[index].revision]));
  busy=true;repaint();
  try{
   const result=await api('archive-request',{id,groupRevision,lines});
   if(!result.ok||!Array.isArray(result.records))throw Error('Centrale opslag kon het verwijderen niet bevestigen.');
   await acceptCentralRecords(result.records);
  }finally{busy=false;repaint();}
 }
 async function addOrderLine(action,values){
  if(clientMode)throw Error('Alleen medewerkers kunnen een orderregel toevoegen.');
  await sync();
  const revision=baseline.get(recordKey('orderHeaders','order:'+values.orderNumber))?.revision;
  if(!Number.isInteger(revision))throw Error('Neem deze order eerst centraal over.');
  busy=true;repaint();
  try{
   const result=await api(action,{...values,revision});
   if(!result.ok||!result.line||!Array.isArray(result.records))throw Error('De centrale opslag kon de orderregel niet bevestigen.');
   await acceptCentralRecords(result.records);
   return result.line;
  }finally{busy=false;repaint();}
 }
 const addOrderRepair=values=>addOrderLine('add-order-repair',values);
 const pasteOrderLine=values=>addOrderLine('paste-order-line',values);
 async function registerInvoice(payload,checkSelection){
  if(clientMode)throw Error('Alleen medewerkers kunnen een factuur registreren.');
  await idle();
  busy=true;repaint();
  try{
   checkSelection();
   const expected={headers:{},lines:{}},current=snapshot(),previous=storedMeta()?.entries||{};
   async function revision(kind,id){
    const key=recordKey(kind,id),confirmed=baseline.get(key)||previous[key],record=current.get(key);
    if(!confirmed?.revision||!record||await signature(record)!==confirmed.hash){
     throw Error('Sla de wijzigingen aan deze order eerst centraal op en open de factuur opnieuw.');
    }
    return confirmed.revision;
   }
   for(const item of payload.items){
    expected.headers[item.order]??=await revision('orderHeaders','order:'+item.order);
    if(item.kind==='line')expected.lines[item.id]=await revision('orders',item.id);
   }
   checkSelection();
   const result=await api('register-invoice',{...payload,expected});
   if(!result.ok||!Array.isArray(result.records))throw Error('De centrale registratie kon niet worden bevestigd.');
   await acceptCentralRecords(result.records);
   return result.number;
  }finally{busy=false;repaint();}
 }
 async function registerCreditNotes(payload){
  if(clientMode)throw Error('Alleen medewerkers kunnen een creditfactuur registreren.');
  await sync();
  busy=true;repaint();
  try{
   const result=await api('register-credit-notes',payload);
   if(!result.ok||!Array.isArray(result.records)||!Array.isArray(result.numbers))throw Error('De centrale registratie kon niet worden bevestigd.');
   await acceptCentralRecords(result.records);
   return result.numbers;
  }finally{busy=false;repaint();}
 }
 async function convertOrder(id,values={},expected){
  if(clientMode)throw Error('Alleen medewerkers kunnen een order maken.');
  const verify=()=>{
   const t=OrderConversion.target(id);
   if(expected&&expected!==JSON.stringify({record:t.record,rows:t.rows}))
    throw Error('De aanvraag is intussen gewijzigd. Open de ordercontrole opnieuw.');
  };
  return withQuoteRecords(id,verify,async(sourceKey,versions)=>{
   const t=OrderConversion.target(id),prior=OrderConversion.existing(t);
   if(prior?.central)return prior;
   if(prior)throw Error('Deze bestaande order staat nog lokaal. Bewaar eerst een veiligheidskopie; deze order moet afzonderlijk worden overgenomen.');
   if(typeof OrderPO!=='undefined')OrderPO.assertCreate(t.record,values);
   const raw=String(values.due||'').trim(),due=raw?DateFields.iso(raw):'';
   if(raw&&!due)throw Error('Vul een geldige leverdatum in.');
   const floor=Math.max(600000,...(db.orderHeaders||[]).map(h=>/^6\d{5}$/.test(h.orderNumber)?Number(h.orderNumber):600000),
    ...(db.orders||[]).map(o=>/^6\d{5}$/.test(o.orderNumber)?Number(o.orderNumber):600000));
   backup();
   const result=await api('create-order',{sourceKey,expected:versions,values:{...values,due,numberFloor:floor}});
   if(!result.ok||!result.header||!Array.isArray(result.records))throw Error('De centrale orderreactie is onvolledig. Haal de centrale gegevens opnieuw op.');
   try{await acceptCentralRecords(result.records);}
   catch{throw Error('De order staat centraal, maar de lokale kopie kon niet worden bijgewerkt. Maak ruimte vrij en haal de centrale gegevens opnieuw op.');}
   return result.header;
  });
 }
 function nextPlanId(){const values=new Uint32Array(2);crypto.getRandomValues(values);return 1000000000000+(values[0]%1000000)*4294967296+values[1];}
 function downloadBackup(){const accessBaseline=localStorage.getItem('st-before-access-baseline-v1');const data=JSON.stringify({...(accessBaseline?{voorAccessStart:JSON.parse(accessBaseline)}:{}),eersteKopie:JSON.parse(localStorage.getItem(backupKey)||JSON.stringify(db)),laatsteKopie:JSON.parse(localStorage.getItem(backupKey+'-latest')||localStorage.getItem(backupKey)||JSON.stringify(db))}),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Stunnenberg-lokale-veiligheidskopie.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-cloud-upload],[data-cloud-download],[data-cloud-backup]');if(!b||clientMode)return;if(b.hasAttribute('data-cloud-upload'))upload();if(b.hasAttribute('data-cloud-download'))download();if(b.hasAttribute('data-cloud-backup'))downloadBackup();});
 if(typeof window!=='undefined')window.addEventListener?.('beforeunload',e=>{if(mode==='connected'&&busy||mode==='error'){e.preventDefault();e.returnValue='';}});
 if(typeof window!=='undefined'){
  window.setInterval?.(refreshQuoteReplies,30000);
  window.addEventListener?.('focus',refreshQuoteReplies);
 }
 document.addEventListener('DOMContentLoaded',()=>{
  if(view!=='Overzicht'||clientMode||typeof ActionLists==='undefined')void boot();
 });
 function archivedWork(){
  if(clientMode)return [];
  return [...baseline.values()].filter(row=>row.deleted&&['orders','requests'].includes(row.kind)&&row.data?.id&&row.data.retiredDemo!==true&&row.data.retiredBeforeAccess!==true)
   .map(({kind,data})=>({kind,data:structuredClone(data)}));
 }
 return {archivedWork,saveRepeatedVehicle,saveOrderProjects,saveLineVehicleFolder,saveOrderConfirmation,archiveRequest,newQuoteLink,issueQuoteLink,advanceQuoteTest,acceptQuote,adoptCustomer,customerChange,page,saved,upload,download,flush,boot,snapshot,mergeForUpload,sync,syncOrderPlanning,syncOrderProduction,productionPending,refreshForActions,currentPlanning,refreshOrderProduction,refreshAccessPlanning,saveAccessPlanning,updateExistingOrder,addOrderRepair,pasteOrderLine,registerInvoice,registerCreditNotes,convertOrder,nextPlanId,status:()=>({mode,error,busy,lastSave}),signature};
})();
