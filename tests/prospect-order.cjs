const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');

const ctx=vm.createContext({document:{addEventListener(){}},structuredClone});
for(const file of ['vat-catalog','customer-names','prospect-flow','order-conversion']){
 vm.runInContext(fs.readFileSync('web/'+file+'.js','utf8'),ctx);
}
const {ProspectFlow,OrderConversion,CustomerNames}=vm.runInContext('({ProspectFlow,OrderConversion,CustomerNames})',ctx);
const ready=record=>({record,rows:[{...record,status:'ready',calculation:{reviewed:true},calculationResult:{final:20}}]});
const invoice={name:'Testbedrijf',street:'Teststraat 1',postalCode:'1234 AB',city:'Ede',country:'Nederland',mailAddress:'factuur@example.com',vatId:6};

test('3059 vereist omzetting voor een order en kan wel worden geoffreerd',()=>{
 const prospect={customerNumber:'3059',isProspect:false,invoiceAddress:invoice};
 assert.equal(ProspectFlow.is(prospect),true);
 assert.match(OrderConversion.issues(ready(prospect)).join(' '),/om naar klant.*factuurgegevens/);
 assert.equal(OrderConversion.issues(ready(prospect),{forQuote:true}).length,0);
 assert.equal(ProspectFlow.is({customerNumber:0,isProspect:true}),true);
 assert.equal(ProspectFlow.isRegistered(3059),false);
});

test('6859 blijft particulier, ook met een oude prospectmarkering',()=>{
 const privateCustomer={customerNumber:6859,isProspect:true};
 assert.equal(ProspectFlow.is(privateCustomer),false);
 assert.equal(ProspectFlow.isRegistered(6859),false);
 assert.equal(OrderConversion.issues(ready(privateCustomer)).length,0);
 assert.equal(privateCustomer.customerNumber,6859);
});

test('omgezette prospect kan pas verder met volledige factuurgegevens',()=>{
 const customer={customerNumber:4001,prospectOrigin:{},invoiceAddress:invoice};
 assert.equal(OrderConversion.issues(ready(customer)).length,0);
 for(const change of [{name:''},{street:' '},{mailAddress:'test'},{vatId:9},{vatId:5}]){
  const updated={...customer,invoiceAddress:{...invoice,...change}};
  assert.match(OrderConversion.issues(ready(updated)).join(' '),/factuurgegevens/);
 }
 assert.equal(ProspectFlow.completeInvoice({...invoice,vatId:5,vatNumber:'DE12345'}),true);
});

test('gedeelde nummers overschrijven individuele namen niet',()=>{
 const records=[{customerNumber:3059,client:'Prospect BV'},{customerNumber:6859,client:'Particuliere klant'}];
 CustomerNames.remember({number:3059,name:'Prospect'});
 CustomerNames.remember({number:6859,name:'Particulier'});
 CustomerNames.normalize({requests:records});
 assert.deepEqual(records.map(CustomerNames.name),['Prospect BV','Particuliere klant']);
});

test('order vraagt eerst toestemming om het klantformulier te vullen',()=>{
 let modal='';
 const options=['yes','no'].map(choice=>({dataset:{prospectCopy:choice},addEventListener(_,handler){this.choose=handler;}}));
 const record={id:'prospect',customerNumber:3059,subject:'Offerte',client:'Prospect BV',contactName:'Test',
  prospectContact:{street:'Teststraat',houseNumber:'12a',email:'prospect@example.com',mobile:'0612345678'},
  invoiceAddress:{vatId:6,street:'Factuurstraat 2'}};
 Object.assign(ctx,{
  clientMode:false,db:{requests:[record]},Dossiers:{get(){return null;},inactive(){return false;}},
  esc:value=>String(value??''),showModal(_,body){modal=body;}
 });
 ctx.document.querySelectorAll=()=>options;
 ProspectFlow.open(record.id,'order');
 assert.match(modal,/Klantgegevens invullen op basis van de prospectgegevens\?/);
 assert.doesNotMatch(modal,/<form/);
 options[0].choose();
 assert.match(modal,/name="name" type="text" value="Prospect BV"/);
 assert.match(modal,/name="street" type="text" value="Teststraat 12a"/);
 assert.match(modal,/name="contactMobile" type="tel" value="0612345678"/);
 assert.match(modal,/name="invoiceStreet" type="text" value="Factuurstraat 2"/);
 ProspectFlow.open(record.id,'order');
 options[1].choose();
 assert.match(modal,/name="name" type="text" value=""/);
 assert.doesNotMatch(modal,/value="Factuurstraat 2"/);
});
