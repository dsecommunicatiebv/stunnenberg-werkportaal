const vm=require('vm'),fs=require('fs'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
(async()=>{
 const store={},rows=new Map(),events={};let offline=false,failLocal=false,denyWrites=false,writeAttempts=0,quoteAttempts=0;
 const ctx=vm.createContext({console,crypto:webcrypto,TextEncoder,btoa,structuredClone,Map,Set,URL,Date,Promise,setTimeout,Blob,localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{if(failLocal)throw Error('quota');store[k]=v;}},window:{confirm:()=>true,addEventListener(){}},document:{querySelector:()=>null,addEventListener:(k,f)=>(events[k]??=[]).push(f)},fetch:async(path,opts)=>{if(offline)throw Error('offline');const url=new URL(path,'https://example.test');if(path.startsWith('/api/cloud/read')){const kind=url.searchParams.get('kind');return {ok:true,json:async()=>({records:[...rows.values()].filter(r=>r.kind===kind).map(r=>structuredClone(r)),more:false})};}const body=JSON.parse(opts.body);
 if(url.pathname==='/api/cloud/issue-quote-link'){
  quoteAttempts++;
  assert.equal(body.sourceKey,'request:SHARED');
  assert.equal(body.expected.lines.SHARED,rows.get('requests|SHARED').revision);
  return {ok:true,json:async()=>({token:body.token})};
 }
 if(url.pathname==='/api/cloud/order-projects'){
  const record=rows.get('orderHeaders|'+body.id);
  assert.equal(record.revision,body.revision);
  record.data.workflowHistory=[...(record.data.workflowHistory||[]),{action:'orderProjectsChanged',root:body.root,locations:body.locations}];
  record.revision++;
  return {ok:true,json:async()=>structuredClone(record)};
 }
 if(url.pathname==='/api/cloud/archive-request'){
  const archived=Object.entries(body.lines).map(([id,revision])=>{
   const record=rows.get('requests|'+id);
   assert.equal(record.revision,revision);
   record.deleted=true;record.revision++;
   return structuredClone(record);
  });
  return {ok:true,json:async()=>({ok:true,records:archived})};
 }
 writeAttempts++;
 if(denyWrites&&(denyWrites!=='otherOnly'||body.id!=='SHARED'))return {ok:false,json:async()=>({error:'Geen toegang.'})};
 const key=body.kind+'|'+body.id,existing=rows.get(key);if(existing?existing.revision!==body.revision:body.revision!==0)return {ok:false,json:async()=>({error:'Conflict: elders gewijzigd'})};const row={...body,revision:body.revision+1};rows.set(key,structuredClone(row));return {ok:true,json:async()=>({revision:row.revision})};}});
 vm.runInContext("let db={dossiers:[{id:'D1',title:'Aanvraag',customerNumber:3932}],requests:[{id:'L1',dossierId:'D1',customerNumber:3932,subject:'Brochures',calculation:{hours:2},calculationResult:{final:123.45}}],customerRecords:{'3932:company:default':{customerNumber:3932,kind:'company',values:{name:'ATAG'}}},orders:[{id:'KEEP'}],billingFinance:{},customerVatRates:{}},clientMode=false,view='Overzicht';function render(){}",ctx);
 vm.runInContext(fs.readFileSync('web/cloud-storage.js','utf8'),ctx);const run=s=>vm.runInContext(s,ctx),C=run('CloudStorage');
 await C.upload();assert.equal(C.status().mode,'connected');assert.equal(rows.size,3);assert.equal(rows.get('requests|L1').data.calculationResult.final,123.45);assert.ok(![...rows.values()].some(r=>r.data.orders));assert.equal(run('db.orders[0].id'),'KEEP');assert.ok(store['dse-before-central-v1']);
 const hash=await C.signature({data:{id:'D2',customerNumber:3932,title:'Andere browser'},deleted:false});rows.set('dossiers|D2',{id:'D2',kind:'dossiers',revision:1,deleted:false,data:{id:'D2',customerNumber:3932,title:'Andere browser'}});await C.upload();assert.equal(run("db.dossiers.some(d=>d.id==='D2')"),true);assert.equal(rows.get('dossiers|D2').deleted,false,'new records from another browser must never be marked deleted');
 run("db.requests[0].subject='Gewijzigd'");await C.flush();assert.equal(rows.get('requests|L1').data.subject,'Gewijzigd');const previous=structuredClone(rows.get('requests|L1'));rows.get('requests|L1').data.subject='Centrale wijziging';rows.get('requests|L1').revision++;
 run("db.requests[0].subject='Lokale wijziging'");await C.flush();assert.equal(C.status().mode,'error');assert.equal(run('db.requests[0].subject'),'Lokale wijziging');assert.equal(rows.get('requests|L1').data.subject,'Centrale wijziging');
 await C.download();assert.equal(C.status().mode,'connected');assert.equal(run('db.requests[0].subject'),'Centrale wijziging');assert.ok(store['dse-before-central-v1-latest']);assert.equal(JSON.parse(store['dse-before-central-v1']).requests[0].subject,'Brochures','original pre-migration backup remains intact');
 run('db.requests=[]');await C.flush();assert.equal(rows.get('requests|L1').deleted,true);assert.equal(rows.get('requests|L1').data.subject,'Centrale wijziging');
 offline=true;await C.upload();assert.equal(C.status().mode,'error');assert.equal(run('db.orders[0].id'),'KEEP');offline=false;
 const localBefore=run('JSON.stringify(db)');failLocal=true;await C.download();assert.equal(run('JSON.stringify(db)'),localBefore,'local storage failure does not replace current data');failLocal=false;
 const local=new Map([['requests|L1',{kind:'requests',id:'L1',data:{id:'L1',subject:'different'},deleted:false}]]),remote=new Map([['requests|L1',{kind:'requests',id:'L1',data:{id:'L1',subject:'server'},deleted:false,revision:1,hash:'different-hash'}]]);await assert.rejects(()=>C.mergeForUpload(local,remote,null),/versie|verschillen/);
 // Opening Actielijsten also connects a browser that already has local work.
 for(const key of Object.keys(store))delete store[key];
 rows.clear();
 rows.set('requests|CENTRAL',{kind:'requests',id:'CENTRAL',revision:1,deleted:false,data:{id:'CENTRAL',subject:'Centraal dossier'}});
 rows.set('requests|SHARED',{kind:'requests',id:'SHARED',revision:4,deleted:false,data:{id:'SHARED',subject:'Centrale versie'}});
 run(`db={dossiers:[{id:'DRAFT',standalonePurpose:'temporary'}],requests:[{id:'LOCAL',subject:'Lokaal dossier'},
  {id:'SHARED',subject:'Oude lokale versie'},{id:'TEMP',dossierId:'DRAFT',standalonePurpose:'temporary'}]}`);
 assert.equal((await C.refreshForActions()).conflicts,1);
 assert.equal(rows.size,2,'opening Actielijsten performs no writes');
 assert.ok(run("['LOCAL','TEMP','CENTRAL'].every(id=>db.requests.some(r=>r.id===id))"));
 assert.equal(run("db.requests.find(r=>r.id==='SHARED').subject"),'Centrale versie');
 assert.equal(JSON.parse(store['dse-before-central-v1']).requests.find(r=>r.id==='SHARED').subject,'Oude lokale versie');
 rows.get('requests|CENTRAL').data.subject='Centraal gewijzigd';rows.get('requests|CENTRAL').revision++;
 await C.refreshForActions();
 assert.equal(run("db.requests.find(r=>r.id==='CENTRAL').subject"),'Centraal gewijzigd');
 assert.equal(rows.size,2);
 run("db.requests.find(r=>r.id==='CENTRAL').subject='Oude lokale demoversie'");
 const retired=rows.get('requests|CENTRAL');retired.deleted=true;retired.data.retiredDemo=true;retired.revision++;
 await C.refreshForActions();
 assert.equal(run("db.requests.some(r=>r.id==='CENTRAL')"),false);
 assert.equal(C.archivedWork().some(row=>row.data.id==='CENTRAL'),false);
 const beforeOutage=run('JSON.stringify(db)');
 offline=true;
 await assert.rejects(()=>C.refreshForActions(),/offline/);
 assert.equal(run('JSON.stringify(db)'),beforeOutage);
 assert.equal(C.status().busy,false);
 offline=false;
 // Saving folders is independent of unrelated writes and works for a newly created order.
 const order={id:'order:600007',orderNumber:'600007',title:'Proeforder',client:'Proefklant',createdAt:'2026-12-15',central:true};
 rows.set('orderHeaders|'+order.id,{kind:'orderHeaders',id:order.id,data:order,revision:1,deleted:false});
 await C.refreshForActions();
 run("db.billingFinance={pending:{terms:14}}");
 denyWrites=true;
 await C.flush();
 vm.runInContext(fs.readFileSync('web/order-projects.js','utf8'),ctx);
 ctx.fetch=((previous)=>async(path,opts)=>{
  if(path==='/api/orders/projects/setup')return {ok:false,json:async()=>({error:'P: is niet aangesloten.'})};
  return previous(path,opts);
 })(ctx.fetch);
 const projects=run('OrderProjects'),writesBeforePaths=writeAttempts;
 const result=await projects.configure(run('db.orderHeaders[0]'),'Proeforder');
 assert.equal(result,'Mappaden opgeslagen. P: is niet aangesloten.');
 assert.equal(writeAttempts,writesBeforePaths);
 assert.match(projects.locations(run('db.orderHeaders[0]')).proofs,/600007_Proeforder\\proeven$/);
 assert.equal(rows.get('orderHeaders|'+order.id).data.title,order.title);
 denyWrites=false;
 // The old general write endpoint must never block removal of a selected request.
 run("db.requests.push({id:'PENDING',subject:'Andere lokale aanvraag'})");
 denyWrites=true;
 await C.flush();
 assert.equal(C.status().mode,'error');
 const writesBeforeQuote=writeAttempts;
 run("db.requests.find(r=>r.id==='SHARED').subject='Opgeslagen offertecorrectie'");
 ctx.OrderConversion={target:()=>({sourceKey:'request:SHARED',rows:[{id:'SHARED'}]})};
 denyWrites='otherOnly';
 const pdf=new TextEncoder().encode('%PDF-1.4');
 await C.issueQuoteLink('SHARED',{number:'230019',title:'Offerte',version:1},pdf,()=>{},'a'.repeat(64));
 assert.equal(writeAttempts,writesBeforeQuote+1,'only the selected quote may be written');
 assert.equal(rows.get('requests|SHARED').data.subject,'Opgeslagen offertecorrectie');
 assert.equal(quoteAttempts,1);
 assert.equal(rows.has('requests|PENDING'),false);
 denyWrites=true;
 run("db.requests.find(r=>r.id==='SHARED').subject='Verboden offertecorrectie'");
 await assert.rejects(()=>C.issueQuoteLink('SHARED',{number:'230019',title:'Offerte',version:1},pdf,()=>{},'a'.repeat(64)),/Geen toegang/);
 assert.equal(quoteAttempts,1);
 const failedWriteAttempts=writeAttempts;
 await C.archiveRequest('SHARED',()=>({group:false,lineIds:['SHARED']}));
 assert.equal(writeAttempts,failedWriteAttempts);
 assert.equal(rows.get('requests|SHARED').deleted,true);
 assert.ok(run("db.requests.some(r=>r.id==='PENDING'&&r.subject==='Andere lokale aanvraag')"));
 assert.equal(run("db.requests.some(r=>r.id==='SHARED')"),false);
 await C.archiveRequest('LOCAL',()=>({group:false,lineIds:['LOCAL']}));
 assert.equal(writeAttempts,failedWriteAttempts);
 assert.equal(rows.has('requests|LOCAL'),false);
 assert.equal(run("db.requests.some(r=>r.id==='LOCAL')"),false);
 assert.ok(JSON.parse(store['dse-before-central-v1-latest']).requests.some(r=>r.id==='LOCAL'));
 console.log('PASS: individual records/calculators preserved, unrelated orders untouched, original/latest backups, cross-browser additions retained, conflict never overwrites local/server data, explicit central reload, soft-delete history, offline and local-storage failures.');
})().catch(e=>{console.error(e);process.exitCode=1});
