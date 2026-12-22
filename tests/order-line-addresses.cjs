const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({document:{addEventListener(){}},Directory:{addressText:a=>[a.name,a.street,a.postalCode,a.city].filter(Boolean).join(' · ')},esc:value=>String(value??'')});
for(const file of ['order-addresses','order-labels','order-overview','customer-records']){
 vm.runInContext(fs.readFileSync('web/'+file+'.js','utf8'),context,{filename:file+'.js'});
}
const addresses=vm.runInContext('OrderAddresses',context);
const labels=vm.runInContext('OrderLabels',context);
const overview=vm.runInContext('OrderOverview',context);
const records=vm.runInContext('CustomerRecords',context);
const standard={name:'Orderadres',street:'Orderstraat 1',postalCode:'1000 AA',city:'Testplaats'};
const shipping={...standard,name:'Verzending',street:'Verzendstraat 2'};
const montage={...standard,name:'Montage',street:'Montagestraat 3'};
const destination=(use,address)=>({use,source:'manual',address});
const header={orderNumber:'600008',calculationDestination:destination('shipping',standard)};

test('separate overrides use the matching address and reset independently',()=>{
 const line={id:'600008-1',lineDestinations:{shipping:destination('shipping',shipping),montage:destination('montage',montage)}};
 assert.equal(addresses.effectiveLineDestination(header,line,'shipping').address.street,shipping.street);
 assert.equal(addresses.effectiveLineDestination(header,line,'montage').address.street,montage.street);
 assert.match(labels.details(line,header).address,/Verzendstraat 2/);
 assert.doesNotMatch(labels.details(line,header).address,/Montagestraat/);
 assert.equal(addresses.activityDestination({workCode:'location'},{header,line}).address.street,montage.street);
 assert.equal(addresses.activityDestination({workCode:'delivery'},{header,line}).address.street,shipping.street);
 assert.equal(addresses.activityDestination({workCode:'workshop'},{header,line}),undefined);

 const legacy={...line,executionMode:'verzenden',executionAddress:shipping,lineDestinations:undefined};
 assert.equal(addresses.effectiveLineDestination(header,legacy,'shipping').address.street,shipping.street);
 const reset={...legacy,lineDestinations:{shipping:null,montage:line.lineDestinations.montage}};
 assert.match(labels.details(reset,header).address,/Orderstraat 1/);
 assert.equal(addresses.effectiveLineDestination(header,reset,'montage').address.street,montage.street);
 assert.equal(addresses.effectiveLineDestination(header,{},'montage'),null);
 assert.equal(labels.orderDetails(header,{},[line,reset]).address,'');
 context.db={orders:[line],orderHeaders:[header]};
 assert.match(overview.locationBlock({orderNumber:'600008',sourceLineId:line.id,workCode:'location'}),/Montagestraat 3/);
 assert.match(overview.locationBlock({orderNumber:'600008',sourceLineId:line.id,workCode:'delivery'}),/Verzendstraat 2/);
});

test('both address choices can be saved together and incomplete addresses are rejected',()=>{
 const values=new Map();
 for(const [purpose,address] of [['shipping',shipping],['montage',montage]]){
  values.set('line-address-'+purpose+'-mode','manual');
  for(const [key,value] of Object.entries(address))values.set('line-address-'+purpose+'-'+key,value);
 }
 const saved=addresses.readLineAddresses(values,{});
 assert.equal(saved.shipping.address.street,shipping.street);
 assert.equal(saved.montage.address.street,montage.street);
 values.set('line-address-shipping-mode','order');
 assert.equal(addresses.readLineAddresses(values,{lineDestinations:saved}).shipping,null);
 values.delete('line-address-montage-city');
 assert.throws(()=>addresses.readLineAddresses(values,{lineDestinations:saved}),/Montageadres.*postcode en plaats/);
});

test('relation labels report saved debtor and creditor states separately from the actions',()=>{
 const html=records.relationRoleFields({debtorNumbers:['206286'],creditorNumber:''},{number:6947});
 assert.match(html,/Debiteur: <strong data-relation-role-status>Ja/);
 assert.match(html,/Crediteur: <strong data-relation-role-status>Nee/);
 assert.match(html,/>Debiteur uit<\/button>/);
 assert.match(html,/>Leverancier aan<\/button>/);
});

test('the order retains both defaults and clearing one does not revive an old choice',()=>{
 const legacyShipping=destination('shipping',{...standard,street:'Oud historisch verzendadres'});
 const legacyMontage=destination('montage',montage);
 const events=[
  {action:'orderDestinationChanged',destination:legacyShipping},
  {action:'orderDestinationChanged',destination:legacyMontage}
 ];
 const order={orderNumber:'600008',workflowHistory:events};
 assert.equal(addresses.orderDestination(order,'shipping'),null);
 assert.equal(addresses.orderDestination(order,'montage').address.street,montage.street);
 events.push({action:'orderDestinationChanged',purpose:'shipping',destination:destination('shipping',shipping)});
 events.push({action:'orderDestinationChanged',purpose:'montage',destination:legacyMontage});
 assert.equal(addresses.effectiveLineDestination(order,{},'shipping').address.street,shipping.street);
 assert.equal(addresses.effectiveLineDestination(order,{},'montage').address.street,montage.street);
 assert.match(addresses.info(order,[],true),/Standaard verzendadres bewerken/);
 assert.match(addresses.info(order,[],true),/Standaard montageadres bewerken/);
 assert.throws(()=>addresses.destination('workshop','shipping'),/soort adres|Kies een volledig adres/);
 events.push({action:'orderDestinationChanged',purpose:'shipping',destination:{source:'none',use:'shipping'}});
 assert.equal(addresses.orderDestination(order,'shipping').source,'none');
 assert.equal(addresses.orderDestination(order,'montage').address.street,montage.street);
 assert.equal(labels.details({id:'600008-1'},order).address,'');
});
