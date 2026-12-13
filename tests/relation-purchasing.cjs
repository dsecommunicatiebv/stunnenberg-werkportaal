const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');

test('existing and edited purchasing profiles control the Werk derden suppliers',()=>{
 const context=vm.createContext({});
 vm.runInContext(fs.readFileSync('web/work-third-party-catalog.js','utf8'),context);
 const suppliers=vm.runInContext('WorkThirdPartySuppliers',context);
 assert.equal(suppliers.options(52,'Belettering').find(row=>row[2]===119)[5],7277);
 assert.ok(suppliers.settings(5475).articleTypes.includes(13));
 assert.equal(suppliers.options(13,'Belettering').find(row=>row[5]===5475)[0],28);
 assert.ok(!suppliers.options(13,'Drukwerk').some(row=>row[5]===5475));
 assert.equal(suppliers.options(95,'Belettering').find(row=>row[0]===139)[5],6940);
 assert.equal(suppliers.options(107,'Belettering').find(row=>row[0]===151)[5],2584);
 const records={
  '5475:company:default':{kind:'company',customerNumber:5475,values:{name:'Probo',relationCreditorEnabled:true,purchaseCategories:['Drukwerk'],purchaseArticleTypes:[13,95]}},
  '100001:company:default':{kind:'company',customerNumber:100001,values:{name:'Nieuwe leverancier',relationCreditorEnabled:true,purchaseCategories:['Belettering','Drukwerk'],purchaseArticleTypes:[13]}}
 };
 assert.ok(!suppliers.options(13,'Belettering',records).some(row=>row[5]===5475));
 assert.equal(suppliers.options(13,'Drukwerk',records).find(row=>row[5]===5475)[0],28);
 assert.equal(suppliers.options(95,'Drukwerk',records).find(row=>row[5]===5475)[0],'relation:5475');
 assert.equal(suppliers.options(13,'Belettering',records).find(row=>row[5]===100001)[0],'relation:100001');
 const custom='custom:aa0f28f1-fddf-412b-9597-320a4370554a';
 const probo=records['5475:company:default'].values;
 probo.purchaseCustomArticles=[{id:custom,name:'Custom proefartikel'}];
 probo.purchaseArticleTypes.push(custom);
 assert.equal(suppliers.articleTypes(records).find(row=>row[0]===custom)[1],'Custom proefartikel');
 assert.equal(suppliers.options(custom,'Drukwerk',records).find(row=>row[5]===5475)[0],'relation:5475');
 records['100001:company:default'].values.purchaseArticleTypes.push(custom);
 probo.purchaseArticleTypes=probo.purchaseArticleTypes.filter(id=>id!==custom);
 assert.equal(suppliers.options(custom,'Drukwerk',records).find(row=>row[5]===5475),undefined);
 assert.ok(suppliers.options(custom,'Drukwerk',records).some(row=>row[5]===100001));
 records['5475:company:default'].values.relationCreditorEnabled=false;
 assert.ok(!suppliers.options(13,'Drukwerk',records).some(row=>row[5]===5475));
 assert.ok(suppliers.settings(5475,records['5475:company:default'].values).articleTypes.includes(13));
});
