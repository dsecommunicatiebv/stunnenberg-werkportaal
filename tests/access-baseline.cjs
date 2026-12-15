const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');

test('Access cutover backs up old browser-only work and keeps imported or centrally tracked work',()=>{
 const store={'st-central-storage-v1':JSON.stringify({entries:{'requests|central-draft':{revision:2}}})};
 const context=vm.createContext({document:{documentElement:{dataset:{workspace:'live'}}},
  localStorage:{getItem:key=>store[key]??null,setItem:(key,value)=>{store[key]=value;}}});
 vm.runInContext(fs.readFileSync('web/legacy-examples.js','utf8'),context);
 const clean=vm.runInContext('LegacyExamples.clean',context);
 const old={dossiers:[{id:'old-dossier'}],requests:[{id:'old',dossierId:'old-dossier'},{id:'central-draft'},
  {id:'new',createdAt:'2026-12-15T10:00:00Z'},{id:'imported',accessArchiveKey:'access:102:order'}],
  orders:[{id:'old-order'}],plan:[{id:'old-plan',order:'old-order'},{id:'imported-plan',sourceLineId:'access:102:orderregel:1'}],
  customerRecords:{customer:{values:{name:'Voorbeeld'}}}};
 const result=clean(old);
 assert.equal(result.requests.map(row=>row.id).join(','),'central-draft,new,imported');
 assert.equal(result.orders.length,0);
 assert.equal(result.dossiers.length,0);
 assert.equal(result.plan[0].id,'imported-plan');
 assert.equal(result.customerRecords,old.customerRecords);
 assert.equal(JSON.parse(store['st-before-access-baseline-v1']).orders[0].id,'old-order');
 result.requests.push({id:'just-created'});
 assert.ok(clean(result).requests.some(row=>row.id==='just-created'));
});
