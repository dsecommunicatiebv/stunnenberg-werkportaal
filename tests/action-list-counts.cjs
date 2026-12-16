const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');

test('Actielijsten counts the dossiers shown by each list and its active filters',async()=>{
 const order=(id,orderNumber,subject)=>({id,orderNumber,client:'Voorbeeldklant',subject,status:'ordered',price:100});
 const events=new Map(),nodes=new Map();
 const context=vm.createContext({
  db:{orders:[order('100-1','100','Folie'),order('100-2','100','Paneel'),order('200-1','200','Poster')],
   requests:[{id:'D1-1',dossierId:'D1',status:'new',subject:'Brochure'},{id:'D1-2',dossierId:'D1',status:'calc',subject:'Opmaak'},
    {id:'D2-1',status:'new',subject:'Geveltekst'}],lastCalculatedRequestId:'D1-2',
   plan:[{id:1,order:'100-1',dept:'Studio'},{id:2,order:'100-2',dept:'Studio'},{id:3,order:'200-1',dept:'Logistiek'}]},
  view:'Overzicht',clientMode:false,esc:value=>String(value??''),price:row=>row.price||0,money:String,
  DateFields:{show:value=>value||''},render(){},recentCalculation:()=>'<section class="recent-calculation"></section>',
  OrderPlanning:{invoiced:()=>false,testOrders:()=>[order('TEST01-1','TEST01','Proefplanning')]},
  document:{addEventListener(type,fn){events.set(type,[...(events.get(type)||[]),fn]);},querySelector:selector=>nodes.get(selector)}
 });
 vm.runInContext(fs.readFileSync('web/action-lists.js','utf8'),context);
 const lists=vm.runInContext('ActionLists',context);
 const click=async button=>{
  const target={dataset:{},...button};
  for(const listener of events.get('click'))await listener({target:{closest:selector=>selector.includes('[data-al-stage]')?target:null},preventDefault(){}});
 };
 const tileCount=stage=>Number(lists.page().match(new RegExp(`data-al-count="${stage}">(\\d+)`))[1]);
 const headings=(html=lists.page())=>(html.match(/class="al-order-group[^"\n]*"/g)||[]).length;
 const search=value=>{for(const listener of events.get('input'))listener({target:{id:'al-search',value}});};
 const result={},productionCount={},studioCount={},requestCount={};
 nodes.set('#al-results',result);
 nodes.set('[data-al-count="planned"]',productionCount);
 nodes.set('[data-al-count="request"]',requestCount);
 nodes.set('[data-al-department="Studio"] strong',studioCount);

 assert.equal(tileCount('request'),2);
 await click({dataset:{alStage:'request'}});
 assert.equal(headings(),tileCount('request'));
 search('brochure');
 assert.equal(requestCount.textContent,1);
 assert.equal(headings(result.innerHTML),1);

 await click({dataset:{alStage:'planned'}});
 assert.equal(tileCount('planned'),2);
 assert.equal(headings(),2);
 assert.match(lists.page(),/Studio <strong>1<\/strong>/);
 await click({dataset:{alStage:'planned',alDepartment:'Studio'}});
 assert.equal(tileCount('planned'),1);
 assert.equal(headings(),1);
 search('Poster');
 assert.equal(productionCount.textContent,0);
 assert.equal(studioCount.textContent,0);
 assert.equal(headings(result.innerHTML),0);
 await click({dataset:{alStage:'planned',alDepartment:'Logistiek'}});
 assert.equal(tileCount('planned'),1);
 assert.equal(headings(),1);

 assert.equal(tileCount('schedule'),1);
 await click({dataset:{alStage:'schedule'}});
 assert.match(lists.page(),/data-al-test-order="TEST01"/);
 await click({hasAttribute:name=>name==='data-al-test-orders'});
 assert.equal(tileCount('schedule'),0);
 assert.doesNotMatch(lists.page(),/data-al-test-order="TEST01"/);
 context.LegacyExamples={enabled:true};
 assert.equal(tileCount('schedule'),0);
 assert.doesNotMatch(lists.page(),/data-al-test-orders/);

 assert.equal(tileCount('concepts'),1);
 await click({dataset:{alStage:'concepts'}});
 assert.match(lists.page(),/class="recent-calculation"/);

 // A saved calculation may already appear in the worklist for the same dossier.
 context.db.requests[1].calculationSavedAt='2026-12-15T10:00:00Z';
 assert.equal(tileCount('concepts'),1);
 assert.doesNotMatch(lists.page(),/class="recent-calculation"/);
 assert.equal((lists.page().match(/data-calculation-open="D1-2"/g)||[]).length,1);

 context.CustomerProjects={
  pendingChanges:()=>[{kind:'requests',r:{id:'D2-1'},c:{id:'C1'}}],
  changeRequests:()=>'<article>Open wijzigingsverzoek</article>'
 };
 assert.equal(tileCount('concepts'),1);
 assert.match(lists.page(),/Concepten hervatten · 1 wijzigingsverzoek/);
 assert.match(lists.page(),/Open wijzigingsverzoek/);

 context.db.requests[1].status='sent';
 assert.equal(tileCount('concepts'),0);
 assert.doesNotMatch(lists.page(),/class="recent-calculation"/);
});

test('In productie keeps the order identity, status, description and actions in their columns',()=>{
 const orderNumber='600007';
 const context=vm.createContext({
  db:{orders:[{id:orderNumber+'-1',orderNumber,client:'Zorgtaxi',subject:'Lange omschrijving van een orderregel',status:'ordered'}],
   requests:[],orderHeaders:[{orderNumber,client:'Zorgtaxi',title:'Dubbelzijdige stickers'}],
   plan:[{id:1,order:orderNumber+'-1',dept:'Logistiek'}]},
  view:'Overzicht',clientMode:false,esc:value=>String(value??''),price:()=>0,money:String,
  DateFields:{show:value=>value||''},render(){},
  document:{addEventListener(){},querySelector(){return null;}}
 });
 vm.runInContext(fs.readFileSync('web/action-lists.js','utf8'),context);
 const lists=vm.runInContext('ActionLists',context);
 lists.openStage('planned');
 const html=lists.page();
 assert.match(html,/al-order-lines-table/);
 assert.match(html,/<th colspan="2" scope="rowgroup">\s+600007 · Zorgtaxi\s+<span class="al-production-title">Dubbelzijdige stickers<\/span><\/th>\s+<td><span class="badge al-production-state">[^<]+<\/span><\/td>\s+<td><div class="al-row-actions">/);
 assert.match(html,/<td>600007-1<\/td><td>Lange omschrijving van een orderregel<\/td>\s+<td><span class="badge">In productie<\/span><\/td>\s+<td><button[^>]+>Openen<\/button><\/td>/);
});
