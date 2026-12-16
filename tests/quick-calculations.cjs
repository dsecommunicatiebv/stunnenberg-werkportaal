const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const scripts=[...fs.readFileSync('web/index.html','utf8').matchAll(/<script src="([^"?]+)/g)].map(m=>m[1]);
function boot(initial={}){const stored={...initial},nodes={},events={};let fail=false;const stub=()=>({dataset:{},innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){}},focus(){},addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]});const ctx=vm.createContext({console,Date,Intl,structuredClone,crypto:require('crypto').webcrypto,localStorage:{getItem:k=>stored[k]??null,setItem:(k,v)=>{if(fail)throw Error('quota');stored[k]=v;},removeItem:k=>{if(fail)throw Error('quota');delete stored[k];}},FormData:class{constructor(f){this.data=f.values||{};}get(k){return this.data[k]??null;}*[Symbol.iterator](){yield*Object.entries(this.data);}},document:{body:{style:{}},activeElement:null,querySelector:s=>nodes[s]??(nodes[s]=stub()),addEventListener:(n,f)=>(events[n]??=[]).push(f)},window:{location:{hash:'',origin:'https://example.test'},scrollTo(){},confirm:()=>true,addEventListener:(n,f)=>(events['window:'+n]??=[]).push(f)},setTimeout:()=>1,clearTimeout(){}});for(const file of scripts)vm.runInContext(fs.readFileSync('web/'+file,'utf8'),ctx,{filename:file});const run=s=>vm.runInContext(s,ctx);run('Vehicle.update=()=>{};Cloths.update=()=>{};Displays.update=()=>{};PrintWork.update=()=>{};Calculation.update=()=>{}');return {ctx,run,stored,nodes,events,fail:v=>fail=v,Q:run('QuickCalculations')};}
function start(env,id){env.run(`Dossiers.startStandalone();globalThis.q={id:${JSON.stringify(id)},subject:'Telefonische prijs',route:'Belettering',type:'glasfolies',glassApplication:'internal',qty:1,format:'A4',material:'Folie',client:'',customerNumber:0,status:'calc',description:'Voorbeeld',history:[],files:[],date:new Date().toISOString().slice(0,10),calculation:{...Calculation.defaults({type:'glasfolies',route:'Belettering'}),lines:[{description:'Test',tariff:'amount',qty:1,rate:100}],orderCosts:false}};Dossiers.attach(q,Dossiers.context().id);Dossiers.consume();db.requests.push(q);save()`);return env.run('q');}
const e=boot(),Q=e.Q,q=start(e,'quick-1');assert.equal(Q.lifetimeDays(),60);let main=JSON.parse(e.stored['dse-prototype-v1']);assert.ok(!main.requests.some(r=>r.id===q.id));assert.ok(!main.dossiers.some(d=>d.id===q.dossierId));assert.ok(JSON.parse(e.stored['dse-quick-calculations-v1']).requests.some(r=>r.id===q.id));assert.equal(e.run('QuoteNumbers.number(q)'),'');e.run("view='Calculaties'");assert.ok(!e.run('reqs()').some(r=>r.id===q.id));assert.equal(e.run('listData([q]).length'),0);assert.ok(Q.recoveryBanner().includes('quick-1'));
Q.openSaveChoices(q.id);for(const choice of ['standard','customer','short'])assert.ok(e.nodes['#overlay'].innerHTML.includes('data-quick-choose="'+choice+'"'));
// Refresh restores temporary input without promoting it into the ordinary database.
const refreshed=boot(e.stored);assert.ok(refreshed.run('db.requests.some(r=>r.id==="quick-1")'));assert.ok(!JSON.parse(refreshed.stored['dse-prototype-v1']).requests.some(r=>r.id==='quick-1'));
// A failed promotion leaves the temporary calculation and all its input intact.
e.fail(true);assert.throws(()=>Q.promote(q.id,'standard',{shortDescription:'Basis glasfolie'}),/Opslaan/);assert.equal(e.run('q.standalonePurpose'),'temporary');assert.equal(e.run('Dossiers.get(q.dossierId).standalonePurpose'),'temporary');e.fail(false);
Q.promote(q.id,'standard',{shortDescription:'Basis glasfolie'});main=JSON.parse(e.stored['dse-prototype-v1']);assert.equal(main.requests.find(r=>r.id===q.id).standalonePurpose,'standard');assert.ok(e.run('StandardCalculations.sources()').some(r=>r.id===q.id));e.run("view='Standaardcalculaties'");const page=e.run('StandardCalculations.page()');for(const action of ['data-standard-library-use','data-standard-edit','data-standard-customer'])assert.ok(page.includes(action));
const sourceJSON=JSON.stringify(e.run('db.requests.find(r=>r.id==="quick-1")'));const copy=e.run('StandardCalculations.libraryUse("quick-1")');assert.notEqual(copy.id,q.id);Q.promote(copy.id,'customer',{client:'Testklant',customerNumber:123,title:'Glasfolie klant',po:'PO-123',contactName:'Contact',invoiceId:'invoice-1',invoiceAddress:{id:'invoice-1',customerNumber:123,name:'Testklant'}});assert.equal(copy.client,'Testklant');assert.equal(copy.customerNumber,123);assert.equal(copy.po,'PO-123');assert.equal(copy.standalonePurpose,undefined);assert.equal(copy.calculation.reviewed,false);assert.equal(JSON.stringify(e.run('db.requests.find(r=>r.id==="quick-1")')),sourceJSON,'using a standard for a customer leaves the source unchanged');assert.ok(JSON.parse(e.stored['dse-prototype-v1']).requests.some(r=>r.id===copy.id));assert.equal(e.run('Dossiers.get(db.requests.find(r=>r.customerNumber===123).dossierId).invoiceId'),'invoice-1');
const short=start(e,'quick-short');Q.promote(short.id,'short',{shortDescription:'Prijs voor later'});assert.equal(e.run('view'),'Korte calculaties');assert.equal(e.nodes['#overlay'].innerHTML,'','successful short save closes the calculation drawer');assert.equal(e.run('activeId'),null);assert.match(Q.page(),/Korte calculatie bewaard:<\/strong> Prijs voor later/);assert.equal(short.standalonePurpose,'short');assert.equal(short.shortDescription,'Prijs voor later');assert.ok(JSON.parse(e.stored['dse-prototype-v1']).requests.some(r=>r.id===short.id));assert.ok(Q.page().includes('Prijs voor later'));e.run("view='Offertes'");assert.ok(!e.run('reqs()').some(r=>r.id===short.id));e.run("view='Calculaties'");assert.ok(!e.run('reqs()').some(r=>r.id===short.id));
e.fail(true);Q.discard(short.id);assert.ok(e.run('db.requests.some(r=>r.id==="quick-short")'));e.fail(false);Q.discard(short.id);assert.ok(!JSON.parse(e.stored['dse-prototype-v1']).requests.some(r=>r.id===short.id));
// Configurable lifetime applies to temporary and saved-short calculations only.
const aged=start(e,'aged');aged.quickCreatedAt=new Date(Date.now()-61*86400000).toISOString();assert.equal(Q.expired(aged),true);const standard=e.run('db.requests.find(r=>r.id==="quick-1")');standard.quickCreatedAt=aged.quickCreatedAt;assert.equal(Q.expired(standard),false);assert.equal(Q.expired(copy),false);Q.prune();assert.ok(!e.run('db.requests.some(r=>r.id==="aged")'));
const boundary=start(e,'boundary');boundary.quickCreatedAt=new Date(Date.now()-5*86400000).toISOString();e.run("db.masterData??={};db.masterData.settings??={};db.masterData.settings.quickLifetimeDays=3");assert.equal(Q.expired(boundary),true);assert.throws(()=>Q.promote('boundary','short',{shortDescription:'Vervallen voorbeeld'}),/verlopen/);e.run('save()');assert.ok(!JSON.parse(e.stored['dse-prototype-v1']).requests.some(r=>r.id==='boundary'),'expired shorts do not enter saved storage');
// An older saved short is cleaned on reload; standards and customer requests survive.
const recovery=boot(e.stored);assert.ok(recovery.run('db.requests.some(r=>r.id==="quick-1")'));assert.ok(recovery.run('db.requests.some(r=>r.customerNumber===123)'));assert.ok(!recovery.run('db.requests.some(r=>r.id==="boundary")'));
recovery.run('clientMode=true');assert.throws(()=>recovery.Q.promote('quick-1','customer',{}),/medewerkers/);
console.log('PASS: temporary-only recovery, refresh, three save choices, atomic promotion/rollback, template management and immutable customer copies, named short list, delete rollback, configurable expiry and standard/customer exemptions.');

// A failed short save retains the choice screen and temporary data; no success transition.
const retry=start(e,'save-retry');Q.openSaveChoices(retry.id);const beforeFailure=e.nodes['#overlay'].innerHTML;e.fail(true);assert.throws(()=>Q.promote(retry.id,'short',{shortDescription:'Nog bewaren'}),/Opslaan/);e.fail(false);assert.equal(e.nodes['#overlay'].innerHTML,beforeFailure);assert.equal(retry.standalonePurpose,'temporary');
console.log('PASS: successful short save returns to the named short-calculation list with confirmation; failed saves keep the input screen and temporary data.');

// Short signage quotes can start an outsourced line with either requested supplier.
const outsourced=boot();
outsourced.run("WorkThirdParty.update=()=>{};Dossiers.startStandalone(()=>chooseCalculation('sign'))");
const shortMenu=outsourced.nodes['#overlay'].innerHTML;
assert.match(shortMenu,/data-action="new-work-third-party"/);
assert.doesNotMatch(shortMenu,/data-action="new-cloths"/);
outsourced.run('WorkThirdParty.start();globalThis.third=db.requests.find(row=>row.type==="werk-derden")');
assert.equal(outsourced.run('third.standalonePurpose'),'temporary');
assert.equal(outsourced.run('third.customerNumber'),0);
assert.match(outsourced.nodes['#overlay'].innerHTML,/work-third-party-calc-form/);
outsourced.run("third.calculation.parts=WorkThirdParty.defaults(third).parts;third.calculation.parts[0].supplierManual='Probo';third.calculation.parts[0].purchase=25;save()");
outsourced.run("QuickCalculations.promote(third.id,'short',{shortDescription:'Doek via leverancier'})");
const reopened=boot(outsourced.stored);
const savedThird=reopened.run("db.requests.find(row=>row.type==='werk-derden'&&row.standalonePurpose==='short')");
assert.equal(savedThird.calculation.parts[0].purchase,25);
assert.equal(savedThird.calculation.parts[0].supplierManual,'Probo');
const editor=reopened.run("WorkThirdParty.editor(db.requests.find(row=>row.type==='werk-derden'&&row.standalonePurpose==='short'))");
assert.match(editor,/data-third-probo>Probo<\/button>/);
assert.match(editor,/data-third-printcom>Print\.com<\/button>/);
assert.match(editor,/placeholder="Kies een andere leverancier"[^>]+value="Probo"/);
assert.ok(editor.indexOf('name="qty"')<editor.indexOf('name="subject"'));
assert.ok(editor.indexOf('name="subject"')<editor.indexOf('id="third-supplier-label"'));
assert.ok(editor.indexOf('id="third-supplier-label"')<editor.indexOf('data-third-probo'));
assert.ok(editor.indexOf('data-third-probo')<editor.indexOf('data-third-printcom'));
assert.ok(editor.indexOf('data-third-printcom')<editor.indexOf('placeholder="Kies een andere leverancier"'));
assert.doesNotMatch(editor,/data-third-add|Prijsinvoer openen/);
reopened.run("chooseCalculation('sign')");
assert.match(reopened.nodes['#overlay'].innerHTML,/data-action="new-cloths"/);

console.log("PASS: outsourced short calculations preserve the supplier and show the Probo action.");

// A supplier price returned by Probo is copied to the direct Werk derden fields.
const direct=boot(outsourced.stored);
const directId=direct.run("db.requests.find(row=>row.type==='werk-derden'&&row.standalonePurpose==='short').id");
const specDetails={open:false};
const fields={
 supplierManual:{value:''},
 purchase:{value:''},
 memo:{value:'',maxLength:1500,closest:()=>specDetails}
};
for(const name of ['markup','extraPurchase','extraMarkup','prepressHours','prepressRate'])fields[name]={value:'0'};
for(const [name,field] of Object.entries(fields))field.dataset={thirdField:name};
const responseStatus={hidden:true};
let quantity='1';
const qtyField={get value(){return quantity;},set value(value){quantity=String(value);}};
const directForm={
 dataset:{requestId:directId},
 hasAttribute:name=>name==='data-third-direct',
 elements:{qty:qtyField,subject:{value:'Decostof zonder frame'},description:{value:''},invoiceReference:{value:''},
  reviewed:{checked:false},orderCosts:{checked:false},manualTotal:{value:''}},
 querySelector:selector=>selector==='[data-third-error]'?responseStatus:
  selector.startsWith('[data-third-field=')?article.querySelector(selector):responseStatus,
 querySelectorAll:selector=>selector==='[data-third-part]'?[article]:[]
};
const article={isConnected:true,querySelector:selector=>fields[selector.match(/"([^"]+)"/)[1]],querySelectorAll:()=>Object.values(fields)};
const dialog={isConnected:true,addEventListener(){},setAttribute(){},showModal(){},close(){this.isConnected=false;},querySelector:()=>({})};
direct.ctx.document.createElement=()=>dialog;
direct.ctx.document.body.append=()=>{};
direct.run(`ProboIntake.mount=(root,config)=>{
  globalThis.proboInput=config;
  config.onApply({purchase:17.84,qty:1,format:'150 × 200 cm',paper:'Decostof',productName:'Doek zonder frame',code:'deco-fabric'});
 };`);
const proboButton={dataset:{},hasAttribute:name=>name==='data-third-probo',
 closest:selector=>selector==='#work-third-party-calc-form'?directForm:article};
const proboTarget={closest:selector=>selector.startsWith('[data-third-add]')?proboButton:null};
for(const handler of direct.events.click)handler({target:proboTarget});
assert.equal(direct.run('proboInput.value.qty'),1);
assert.equal(direct.run('proboInput.focusSearch'),true);
assert.equal(fields.supplierManual.value,'Probo');
assert.equal(Number(fields.purchase.value.replace(',','.')),17.84);
assert.match(fields.memo.value,/Doek zonder frame · 150 × 200 cm · Decostof/);
assert.equal(specDetails.open,true);
assert.equal(dialog.isConnected,false);

direct.run(`PrintApiIntake.mount=(root,config)=>{globalThis.printInput=config;};`);
const printButton={...proboButton,hasAttribute:name=>name==='data-third-printcom'};
const printTarget={closest:selector=>selector.startsWith('[data-third-add]')?printButton:null};
for(const handler of direct.events.click)handler({target:printTarget});
assert.equal(fields.supplierManual.value,'Print.com');
assert.equal(fields.purchase.value,'');
assert.equal(fields.memo.value,'');
assert.equal(direct.run('printInput.source.customerInput.quickProductId'),'doeken-banners');
assert.equal(direct.run('printInput.searchCatalogue'),true);

const otherSupplierField=fields.supplierManual;
otherSupplierField.value='Andere leverancier';
otherSupplierField.closest=selector=>selector==='#work-third-party-calc-form'?directForm:null;
otherSupplierField.matches=()=>false;
otherSupplierField.hasAttribute=()=>false;
for(const handler of direct.events.change||[])handler({target:otherSupplierField});
assert.equal(direct.run('WorkThirdParty.read').call(null,directForm).parts[0].supplierName,'Andere leverancier');

const customer=boot();
customer.run(`
 const order=Dossiers.create({client:'Testklant',customerNumber:1,title:'Doeken'});
 const orderRow={id:'customer-cloth',subject:'Doeken',qty:1,route:'Belettering',status:'calc',calculation:{
  articleBased:true,articles:[{articleId:'customer-article',workType:'werk-derden',description:'Peesdoek',calculation:{}}]}};
 Dossiers.attach(orderRow,order.id);
 db.requests.push(orderRow);
`);
const customerButton={dataset:{lineArticleEdit:'customer-article',lineArticleLine:'customer-cloth'},closest:()=>null};
const customerClick={closest:selector=>selector.startsWith('[data-line-article-new]')?customerButton:null};
for(const handler of customer.events.click)handler({target:customerClick});
const customerEditor=customer.nodes['#overlay'].innerHTML;
assert.match(customerEditor,/data-kind="werk-derden"/);
assert.match(customerEditor,/data-third-probo>Probo<\/button>[\s\S]+data-third-printcom>Print\.com<\/button>[\s\S]+placeholder="Kies een andere leverancier"/);
assert.match(customerEditor,/list="third-supplier-customer-article"/);
