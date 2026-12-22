const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function load(context, ...scripts) {
 for (const script of scripts) vm.runInContext(fs.readFileSync('web/'+script+'.js','utf8'),context,{filename:script+'.js'});
}

const lease = {customerNumber:30,name:'Lease Test',invoiceId:'address-30',po:'LEASE-PO'};
const endCustomer = {customerNumber:20,name:'Orona Test'};
const folder = ['P:','Projects','• Wagenparken','Bliq Mobility','Orona','KIA EV3'].join('\\');
const head = {id:'order:600008',orderNumber:'600008',client:'Bliq Mobility',customerNumber:10,central:true,
 title:'Belettering test',po:'OPDRACHT-PO',documentRoute:'Belettering',
 billingSetup:{endCustomer,payers:{'600008-1':lease,'600008-2':lease},commission:{customerNumber:10,name:'Bliq Mobility',rate:10}}};
const lines = ['TEST-01','TEST-02'].map((kenteken,index)=>({
 id:'600008-'+(index+1),lineNumber:index+1,orderNumber:'600008',client:head.client,customerNumber:10,central:true,subject:'Voertuig '+(index+1),
 type:'voertuigbelettering',route:'Belettering',qty:1,format:'Voertuig',price:100,productionDone:true,productionCompletedAt:'2026-12-22',
 vehicleData:{kenteken,vin:'TESTVIN0000'+(index+1),leasemaatschappij:lease.name,contractnummer:'CONTRACT-'+(index+1)},vehicleFolderPath:folder
}));

test('vehicle identifiers find the order and repeating copies exactly one vehicle to a new draft',()=>{
 const db={orderHeaders:[structuredClone(head)],orders:structuredClone(lines),plan:[],requests:[],dossiers:[]};
 const context=vm.createContext({
  db,structuredClone,crypto:require('node:crypto').webcrypto,clientMode:false,window:{location:{}},document:{addEventListener(){}},
  CustomerBrands:{known:[],number:row=>row.customerNumber},
  MaterialWishes:{article:value=>value,types:()=>['voertuigbelettering']},
  DateFields:{timestamp:()=>''},
  Dossiers:{
   inactive:()=>false,
   create(values){const dossier={id:'draft',...values};db.dossiers.push(dossier);return dossier;},
   attach(row,id){row.dossierId=id;}
  }
 });
 load(context,'billing-setup','order-search');
 const search=vm.runInContext('OrderSearch',context),find=query=>search.search({query,route:'all',description:'',customer:''});
 assert.equal(find('test 02')[0].number,'600008');
 assert.equal(find('TESTVIN00002')[0].number,'600008');
 assert.equal(search.search({query:'',customer:'Orona test',description:'',route:'all'})[0].number,'600008');
 const before=JSON.stringify(db.orders);
 const draft=search.copy('Belettering:600008',{client:head.client,customerNumber:head.customerNumber,title:'Herhaling'},
  {repeatLineId:lines[1].id});
 assert.equal(db.requests.length,1);
 assert.equal(db.requests[0].vehicleData.kenteken,'TEST-02');
 assert.equal(db.requests[0].vehicleData.chassisnummer,'TESTVIN00002');
 assert.equal(db.requests[0].repeatVehicleFolderPath,folder);
 assert.equal(db.requests[0].price,undefined);
 assert.equal(db.requests[0].po,undefined);
 assert.equal(draft.billingSetup.endCustomer.name,endCustomer.name);
 assert.equal(draft.billingSetup.payer,undefined);
 assert.equal(JSON.stringify(db.orders),before);
});

test('one lease invoice combines two ready vehicle lines and retains the details of each vehicle',async()=>{
 const context=vm.createContext({
  clientMode:false,document:{addEventListener(){}},render(){},structuredClone,esc:value=>String(value??''),
  CustomerVAT:{isComplete:tax=>tax?.rate===21},DateFields:{show:value=>value}
 });
 load(context,'order-addresses','billing-setup','invoice-preparation','action-lists');
 const actions=vm.runInContext('ActionLists',context);
 const invoice=vm.runInContext('InvoicePreparation',context);
 const billing=vm.runInContext('BillingSetup',context);
 const ready=actions.derive({orders:lines,orderHeaders:[head],requests:[],plan:[]}).filter(row=>row.stage==='invoice');
 assert.equal(ready.length,2);
 const address={id:lease.invoiceId,customerNumber:30,name:lease.name,street:'Teststraat 1',postalCode:'1234 AB',city:'Elst',
  country:'Nederland',invoiceEmail:'lease@example.test'};
 const proposal=await invoice.prepare(ready,async target=>{
  assert.equal(target.customerNumber,lease.customerNumber);
  return {customer:{number:30,poRequired:true},billing:[address]};
 },()=>({rate:21}));
 assert.equal(proposal.errors.length,0);
 assert.equal(proposal.payer.name,lease.name);
 assert.equal(proposal.lines.length,2);
 assert.equal(proposal.subtotal,20000);
 for(const [index,line] of proposal.lines.entries()){
  assert.ok(line.details.includes('Eindklant Orona Test'));
  assert.ok(line.details.includes('Contractnummer CONTRACT-'+(index+1)));
  assert.ok(line.details.includes('Kenteken TEST-0'+(index+1)));
  assert.ok(line.details.includes('Chassisnummer TESTVIN0000'+(index+1)));
  assert.ok(line.details.includes('PO LEASE-PO'));
  assert.ok(!line.details.includes('PO OPDRACHT-PO'));
 }
 const different={...head,billingSetup:{...head.billingSetup,payers:{...head.billingSetup.payers,'600008-2':{...lease,invoiceId:'other'}}}};
 await assert.rejects(invoice.prepare([ready[0],{...ready[1],head:different}],async()=>null,()=>null),/één factuurontvanger/);
 assert.equal(billing.payerNeedsReview({...head,billingSetup:{}},lines[0]),true);
});
