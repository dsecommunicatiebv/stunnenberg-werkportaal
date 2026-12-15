const vm=require('vm'),fs=require('fs'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
(async()=>{
 const rows=new Map();let orderCounter=600000,loseReply=false,blockOrderWrite=false;
 const fixture={dossiers:[{id:'D1',title:'Project',client:'Test',customerNumber:100,contactName:'Anna'}],requests:[{id:'R1',dossierId:'D1',subject:'Werk',client:'Test',customerNumber:100,route:'Belettering',status:'ready',version:1,history:[],calculation:{reviewed:true},calculationResult:{final:123.45}}],orders:[{id:'LOCAL-KEEP'}],plan:[{id:9001,subject:'Demo'}],orderHeaders:[],orderPlanningSettings:{},customerRecords:{},billingFinance:{},customerVatRates:{}};
 const record=(kind,id,data,revision=1)=>({kind,id,data:structuredClone(data),revision,deleted:false});
 function browser(initial){const storage={};const ctx=vm.createContext({console,crypto:webcrypto,TextEncoder,structuredClone,Map,Set,URL,Date,Promise,setTimeout,Blob,Uint32Array,localStorage:{getItem:k=>storage[k]||null,setItem:(k,v)=>storage[k]=v},window:{confirm:()=>true,addEventListener(){}},document:{querySelector:()=>null,addEventListener(){}},fetch:async(path,opts)=>{const url=new URL(path,'https://example.test');if(url.pathname==='/api/cloud/production-state')return {ok:true,json:async()=>({records:[...rows.values()].filter(r=>r.kind==='plan'&&String(r.data.orderNumber)===url.searchParams.get('number'))})};if(path.startsWith('/api/cloud/read'))return {ok:true,json:async()=>({records:[...rows.values()].filter(r=>r.kind===url.searchParams.get('kind')).map(r=>structuredClone(r)),more:false})};const b=JSON.parse(opts.body);if(path==='/api/cloud/create-order'){
  const old=[...rows.values()].find(r=>r.kind==='orderHeaders'&&r.data.sourceKey===b.sourceKey);if(old)return {ok:true,json:async()=>({ok:true,existing:true,header:old.data,records:[...rows.values()].filter(r=>r.id===old.id||r.kind==='orders'&&r.data.orderNumber===old.data.orderNumber||r.kind==='requests'&&r.data.orderNumber===old.data.orderNumber||r.kind==='dossiers'&&r.data.orderNumber===old.data.orderNumber)})};
  const group=rows.get('dossiers|D1'),r=rows.get('requests|R1');assert.equal(b.expected.header,group.revision);assert.equal(b.expected.lines.R1,r.revision);const number=String(++orderCounter),h=record('orderHeaders','order:'+number,{...group.data,id:'order:'+number,orderNumber:number,sourceKey:b.sourceKey,sourceDossierId:'D1',sourceRequestIds:['R1'],routes:['Belettering'],central:true,total:123.45}),o=record('orders',number+'-1',{...r.data,id:number+'-1',orderNumber:number,sourceRequestId:'R1',price:123.45,approvedSnapshot:structuredClone(r.data),central:true}),q=record('requests','R1',{...r.data,status:'ordered',orderNumber:number,orderLineId:o.id},r.revision+1),g=record('dossiers','D1',{...group.data,orderNumber:number},group.revision+1);for(const x of [h,o,q,g])rows.set(x.kind+'|'+x.id,x);if(loseReply){loseReply=false;throw Error('reply lost');}return {ok:true,json:async()=>({ok:true,header:h.data,records:[h,o,q,g]})};}
  if(blockOrderWrite&&b.kind==='orders')return {ok:false,status:403,json:async()=>({error:'Geen toegang.'})};
  const k=b.kind+'|'+b.id,old=rows.get(k);if(old?old.revision!==b.revision:b.revision!==0)return {ok:false,status:409,json:async()=>({error:'Conflict: elders gewijzigd'})};const x=record(b.kind,b.id,b.data,b.revision+1);x.deleted=!!b.deleted;if(b.kind==='orderHeaders'&&x.data.poWorkflow?.orderOverride)x.data.poWorkflow.orderOverride.actor='server-authenticated-arnoud';rows.set(k,x);return {ok:true,json:async()=>({revision:x.revision,data:structuredClone(x.data)})};}});
 ctx.initial=structuredClone(initial);vm.runInContext("let db=initial,clientMode=false,view='Overzicht';function render(){};const DateFields={iso:v=>/^20\\d\\d-\\d\\d-\\d\\d$/.test(v)?v:''};const OrderConversion={target(id){const d=db.dossiers.find(x=>x.id===id);return {id,sourceKey:'dossier:'+id,record:d,dossier:d,rows:db.requests.filter(r=>r.dossierId===id)}},existing(t){return db.orderHeaders.find(h=>h.sourceKey===t.sourceKey)}};",ctx);vm.runInContext(fs.readFileSync('web/cloud-storage.js','utf8'),ctx);return {ctx,C:vm.runInContext('CloudStorage',ctx),run:s=>vm.runInContext(s,ctx),storage};}
 const a=browser(fixture);await a.C.upload();assert.equal(rows.size,2,'demo orders/plans must not silently be uploaded');const h=await a.C.convertOrder('D1',{due:'2026-12-01',acceptanceConfirmed:'yes',acceptanceMethod:'phone',acceptedBy:'Anna'});assert.equal(h.orderNumber,'600001');assert.equal(a.run('db.requests[0].status'),'ordered');assert.equal(a.run('db.orders.find(o=>o.central).price'),123.45);assert.ok(a.run("db.orders.some(o=>o.id==='LOCAL-KEEP')"));assert.equal((await a.C.convertOrder('D1',{})).orderNumber,h.orderNumber);assert.equal(orderCounter,600001);
 const pid=a.C.nextPlanId();assert.ok(Number.isSafeInteger(pid));a.ctx.pid=pid;a.run("db.plan.push({id:pid,sourceLineId:'600001-1',orderNumber:'600001',planningGroup:'Belettering:600001',date:'2026-12-01',hours:1,people:['Luc']});db.orderPlanningSettings['Belettering:600001']={due:'2026-12-02'}");await a.C.flush();assert.ok(rows.has('plan|'+pid));assert.equal(rows.get('plan|'+pid).data.central,true);assert.ok(rows.has('orderPlanningSettings|Belettering:600001'));
 a.run("db.orderHeaders[0].poWorkflow={orderOverride:{by:'Arnoud',reason:'PO later'}}");await a.C.flush();assert.equal(a.run('db.orderHeaders[0].poWorkflow.orderOverride.actor'),'server-authenticated-arnoud');const revision=rows.get('orderHeaders|order:600001').revision;await a.C.flush();assert.equal(rows.get('orderHeaders|order:600001').revision,revision,'server-normalized metadata must not trigger repeated writes');
 const b=browser({...fixture,dossiers:[],requests:[]});await b.C.upload();assert.equal(b.run('db.orderHeaders[0].orderNumber'),'600001');assert.equal(b.run('db.plan.find(p=>p.central).hours'),1);assert.ok(b.run("db.orders.some(o=>o.id==='LOCAL-KEEP')"));b.run('db.plan.find(p=>p.central).hours=2');await b.C.flush();a.run('db.plan.find(p=>p.sourceLineId).hours=3');await a.C.flush();assert.equal(a.C.status().mode,'error');assert.equal(rows.get('plan|'+pid).data.hours,2);assert.equal(a.run('db.plan.find(p=>p.sourceLineId).hours'),3);await a.C.download();assert.equal(a.run('db.plan.find(p=>p.central).hours'),2);assert.ok(a.storage['dse-before-central-v1-latest']);
 const fresh=browser(fixture);fresh.run('const browserHadSavedData=false');await fresh.C.boot();assert.equal(fresh.run('db.orderHeaders[0].orderNumber'),'600001');assert.ok(!fresh.run("db.orders.some(o=>o.id==='LOCAL-KEEP')"),'fresh browser replaces demo seed, while existing browsers preserve legacy data');assert.equal(fresh.run('db.plan.find(p=>p.central).hours'),2);
 // A pending change in another collection must not block saving one order's planning.
 blockOrderWrite=true;
 fresh.ctx.pid=pid;
 fresh.run("db.orders.find(o=>o.central).subject='Lokale orderwijziging';db.plan.find(p=>p.id===pid).hours=4;db.orderPlanningSettings['Belettering:600001'].due='2026-12-03'");
 await fresh.C.flush();
 assert.equal(fresh.C.status().error,'Geen toegang.');
 assert.equal(rows.get('plan|'+pid).data.hours,2);
 await fresh.C.syncOrderPlanning({planIds:[pid],settingsId:'Belettering:600001'});
 assert.equal(rows.get('plan|'+pid).data.hours,4);
 assert.equal(rows.get('orderPlanningSettings|Belettering:600001').data.due,'2026-12-03');
 assert.notEqual(rows.get('orders|600001-1').data.subject,'Lokale orderwijziging');
 assert.equal(fresh.run('db.orders.find(o=>o.central).subject'),'Lokale orderwijziging');
 const savedRevision=rows.get('plan|'+pid).revision;
 await fresh.C.syncOrderPlanning({planIds:[pid],settingsId:'Belettering:600001'});
 assert.equal(rows.get('plan|'+pid).revision,savedRevision);
 b.ctx.pid=pid;
 b.run("db.plan.find(p=>p.id===pid).hours=5");
 await assert.rejects(b.C.syncOrderPlanning({planIds:[pid]}),/Planregel.*elders gewijzigd/);
 assert.equal(rows.get('plan|'+pid).data.hours,4);
 blockOrderWrite=false;
 // An explicit central reset clears an unconfirmed local completion without discarding other planning edits.
 fresh.run(`db.plan.find(p=>p.id===pid).done=true;
  db.plan.find(p=>p.id===pid).doneDate='2026-12-15T20:01:00Z';
  db.plan.find(p=>p.id===pid).instructions='Lokale werkinstructie';
  db.orders.find(o=>o.central).productionDone=true;
  db.orders.find(o=>o.central).productionCompletedAt='2026-12-15T20:01:00Z';
  db.orders.find(o=>o.central).status='productionDone';
  db.orders.find(o=>o.central).history=['Eerdere actie','Productie afgemeld · 2026-12-15T20:01:00Z'];
  db.orderHeaders[0].productionDone=true;
  db.orderHeaders[0].status='productionDone';`);
 for(const key of ['plan|'+pid,'orders|600001-1','orderHeaders|order:600001']){
  const row=rows.get(key);
  row.revision++;
  row.data.productionResetAt='2026-12-15T20:05:00Z';
 }
 await fresh.C.refreshForActions();
 assert.equal(fresh.run('db.plan.find(p=>p.id===pid).done'),undefined);
 assert.equal(fresh.run('db.plan.find(p=>p.id===pid).instructions'),'Lokale werkinstructie');
 assert.equal(fresh.run('db.orders.find(o=>o.central).status'),rows.get('orders|600001-1').data.status);
 assert.equal(fresh.run('db.orders.find(o=>o.central).productionDone'),undefined);
 assert.equal(fresh.run('db.orders.find(o=>o.central).history.includes("Productie afgemeld · 2026-12-15T20:01:00Z")'),false);
 assert.equal(fresh.run('db.orderHeaders[0].status'),rows.get('orderHeaders|order:600001').data.status);
 // A stale browser can save a draft after a marker-only reset, while a genuine remote edit still conflicts.
 fresh.run("db.plan.find(p=>p.id===pid).hours=6");
 await fresh.C.syncOrderPlanning({planIds:[pid]});
 const planned=rows.get('plan|'+pid);
 assert.equal(planned.data.hours,6);
 planned.revision++;
 planned.data.productionResetAt='2026-12-15T20:06:00Z';
 fresh.run("db.plan.find(p=>p.id===pid).date='2026-12-04';db.plan.find(p=>p.id===pid).done=true");
 await assert.rejects(fresh.C.syncOrderPlanning({planIds:[pid],retryAfterReset:false}),/elders gewijzigd/);
 await fresh.C.syncOrderPlanning({planIds:[pid]});
 assert.equal(rows.get('plan|'+pid).data.date,'2026-12-04');
 assert.equal(rows.get('plan|'+pid).data.done,undefined);
 assert.equal(fresh.run('db.plan.find(p=>p.id===pid).productionResetAt'),'2026-12-15T20:06:00Z');
 const changed=rows.get('plan|'+pid);
 changed.revision++;
 changed.data.productionResetAt='2026-12-15T20:07:00Z';
 changed.data.date='2026-12-05';
 fresh.run("db.plan.find(p=>p.id===pid).date='2026-12-06'");
 await assert.rejects(fresh.C.syncOrderPlanning({planIds:[pid]}),/elders gewijzigd/);
 assert.equal(rows.get('plan|'+pid).data.date,'2026-12-05');
 // Lost replies must recover the one already committed order, not allocate another.
 rows.clear();orderCounter=600000;const c=browser(fixture);await c.C.upload();loseReply=true;await assert.rejects(()=>c.C.convertOrder('D1',{}),/reply lost/);assert.equal(orderCounter,600001);const recovered=await c.C.convertOrder('D1',{});assert.equal(recovered.orderNumber,'600001');assert.equal(orderCounter,600001);assert.equal(c.run('db.requests[0].status'),'ordered');
 console.log('PASS: separate browser caches see the same central order/planning/settings, source revisions advance, no demo upload, local legacy data retained, stale planning never overwrites another browser, backups and lost-response idempotent recovery.');
})().catch(e=>{console.error(e);process.exitCode=1});
