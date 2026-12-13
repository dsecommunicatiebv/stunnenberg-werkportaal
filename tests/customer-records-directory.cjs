const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
(async()=>{const events={},db={requests:[],customerRecords:{'1:company:default':{customerNumber:1,kind:'company',id:'',values:{name:'Nieuwe klantnaam',searchName:'Oude zoeknaam'}}}},boxes=Object.fromEntries(['results','overview','company','contacts','addresses','billing','colors','purchase'].map(k=>[k,{innerHTML:'',textContent:''}])),field={client:{value:''},customerNumber:{value:''},contactId:{value:'',innerHTML:''},contactName:{value:''},contactPhone:{value:''},contactMobile:{value:''},contactEmail:{value:''}};const purchaseTab={hidden:true,getAttribute:()=>null};
const settingsTab={hidden:true,getAttribute:()=>null};
boxes.purchase.querySelector=()=>null;
const form={id:'customer-browser-form',dataset:{},querySelectorAll:()=>[],querySelector:s=>{if(s==='[data-directory-tab="purchase"]')return purchaseTab;if(s==='[data-directory-tab="supplier-settings"]')return settingsTab;if(s==='[name=contactId]'&&boxes.contacts.innerHTML.includes('data-record-editor'))return null;const match=s.match(/name=([^\]]+)/);if(match)return field[match[1]];if(s==='[data-directory-panel="contacts"]')return boxes.contacts;for(const key of Object.keys(boxes))if(s==='[data-directory-'+key+']')return boxes[key];return null;}};
const ctx=vm.createContext({Date,Intl,structuredClone,db,clientMode:false,save:()=>true,toast(){},esc:s=>String(s??''),document:{addEventListener:(n,f)=>(events[n]??=[]).push(f)},window:{addEventListener(){}},fetch:async url=>{const n=Number(url.split('number=')[1]);return {ok:true,json:async()=>({customer:{number:n,name:'Klant '+n},roles:n===1?{customerNumber:'1',debtorNumbers:['402','03051'],creditorNumber:'204780'}:undefined,contacts:[{id:'c1',customerNumber:n,name:'Contact '+n,default:true}],addresses:[],colors:[],billing:[]})};}});for(const file of ['work-third-party-catalog.js','customer-records.js','directory.js'])vm.runInContext(fs.readFileSync('web/'+file,'utf8'),ctx);const D=vm.runInContext('Directory',ctx);await D.prefill(form,1);assert.ok(boxes.company.innerHTML.includes('Nieuwe klantnaam'));
assert.doesNotMatch(boxes.company.innerHTML,/data-record-field="searchName"|Zoeknaam/);
const C=vm.runInContext('CustomerRecords',ctx);
assert.equal(C.search([],'Oude zoeknaam')[0].number,1);
assert.equal(C.search([],'Nieuwe klantnaam')[0].number,1);
assert.match(boxes.company.innerHTML,/<legend>Relatierollen<\/legend>/);
assert.match(boxes.company.innerHTML,/<span class="label">Relatienummer<\/span><input[^>]*value="1" readonly>/);
assert.match(boxes.company.innerHTML,/data-record-field="relationDebtorNumber" value="402"/);
assert.match(boxes.company.innerHTML,/data-extra-debtors>03051/);
assert.match(boxes.company.innerHTML,/data-record-field="relationCreditorNumber" value="204780"/);
assert.match(boxes.company.innerHTML,/Debiteur uit/);
assert.match(boxes.company.innerHTML,/Leverancier uit/);
assert.doesNotMatch(D.page(),/data-directory-role-actions|data-directory-roles/);
assert.equal(purchaseTab.hidden,false);
assert.equal(settingsTab.hidden,false);
assert.match(boxes.purchase.innerHTML,/data-purchase-category value="Belettering"/);
assert.match(boxes.purchase.innerHTML,/data-purchase-category value="Drukwerk"/);
const registration=C.relationRoleFields(undefined,undefined,{registration:true});
assert.match(registration,/name="relationDebtorEnabled"/);
assert.match(registration,/name="relationCreditorNumber"/);
const registrationInputs={
  relationDebtorEnabled:{checked:true},relationDebtorNumber:{value:'00045'},
  relationCreditorEnabled:{checked:false},relationCreditorNumber:{value:''}
};
const registrationForm={querySelector:s=>registrationInputs[s.match(/name="([^"]+)"/)[1]]};
assert.equal(C.readRelationRoleFields(registrationForm,{registration:true}).relationDebtorNumber,'00045');
registrationInputs.relationCreditorEnabled.checked=true;
assert.throws(()=>C.readRelationRoleFields(registrationForm,{registration:true}),/crediteurnummer/);

const editorHtml=boxes.company.innerHTML;
assert.match(editorHtml,/data-record-field="relationDebtorEnabled" data-relation-role-toggle checked/);
assert.match(editorHtml,/data-record-field="relationCreditorNumber" value="204780"/);
const fields=Object.fromEntries([...editorHtml.matchAll(/<input[^>]*data-record-field="([^"]+)"[^>]*>/g)]
  .map(([html,name])=>[name,{value:html.match(/value="([^"]*)"/)?.[1]||'',checked:html.includes(' checked')}]));
const error={},status={},key='1:company:default';
const panel={
 dataset:{recordEditor:key},closest:()=>form,querySelectorAll:()=>Object.values(fields),
 querySelector:s=>s==='[data-record-error]'?error:s==='[data-record-status]'?status:fields[s.match(/data-record-field="([^"]+)"/)?.[1]]
};
const roleNumberLabel={hidden:false};
const toggle={...fields.relationCreditorEnabled,checked:false,matches:s=>s==='[data-relation-role-toggle]',
 closest:()=>({querySelector:()=>roleNumberLabel})};
events.change[0]({target:toggle});
assert.equal(roleNumberLabel.hidden,true);

const saveButton={dataset:{recordSave:key},closest:()=>panel};
const saveCompany=()=>events.click.find(listener=>listener.toString().includes('[data-record-save]'))({target:{closest:()=>saveButton},preventDefault(){}});
fields.relationDebtorNumber.value='00045';
fields.relationCreditorEnabled.checked=false;
saveCompany();
assert.equal(error.hidden,true);
assert.equal(status.textContent,'Opgeslagen');
const stored=db.customerRecords[key].values;
assert.equal(stored.relationCreditorNumber,'204780');
assert.equal(stored.relationCreditorEnabled,false);
assert.equal(C.relationRoles({debtorNumbers:['402','03051']},stored).debtorNumbers.join(', '),'00045, 03051');
assert.equal(purchaseTab.hidden,true);
assert.equal(settingsTab.hidden,true);
const oldHit={number:1,name:'Nieuwe klantnaam',roles:{debtorNumbers:['402','03051'],creditorNumber:'204780'}};
assert.equal(C.search([oldHit],'204780',{includeRoles:true}).length,0);
assert.equal(C.search([oldHit],'402',{includeRoles:true}).length,0);
assert.equal(C.search([],'00045',{includeRoles:true})[0].number,1);

fields.relationCreditorEnabled.checked=true;
saveCompany();
assert.equal(purchaseTab.hidden,false);
assert.equal(C.search([],'204780',{includeRoles:true})[0].number,1);
const supplierAction={dataset:{roleAction:'Creditor',roleActionLabel:'Leverancier'},closest:()=>panel};
const creditorToggle=fields.relationCreditorEnabled;
Object.assign(creditorToggle,{type:'checkbox',defaultChecked:true,
 matches:s=>s==='input'||s==='[data-relation-role-toggle]',
 closest:s=>s==='[data-record-editor]'?panel:{querySelector:selector=>selector==='[data-role-action]'?supplierAction:selector==='[data-role-extra]'?null:roleNumberLabel}
});
const clickSupplierRole=()=>events.click.find(listener=>listener.toString().includes('[data-role-action],[data-purchase-save]'))({target:{closest:()=>supplierAction}});
clickSupplierRole();
assert.equal(supplierAction.textContent,'Leverancier aan');
assert.equal(purchaseTab.hidden,true);
assert.equal(db.customerRecords[key].values.relationCreditorNumber,'204780');
clickSupplierRole();
assert.equal(supplierAction.textContent,'Leverancier uit');
assert.equal(purchaseTab.hidden,false);

const checkedCategory={value:'Drukwerk',checked:true};
const checkedArticle={value:'13',checked:true};
const purchaseStatus={},purchaseError={};
const purchasePanel={
 dataset:{dirty:'yes'},
 querySelectorAll:s=>s==='[data-purchase-draft]'?[]:s.includes('purchase-category')?[checkedCategory]:s.includes('purchase-type')?[checkedArticle]:[checkedCategory,checkedArticle],
 querySelector:s=>s==='[data-record-error]'?purchaseError:purchaseStatus
};
const purchaseButton={hasAttribute:()=>true,closest:s=>s==='#customer-browser-form'?form:purchasePanel};
events.click.find(listener=>listener.toString().includes('[data-purchase-save]'))({target:{closest:()=>purchaseButton}});
assert.equal(JSON.stringify(db.customerRecords[key].values.purchaseCategories),'["Drukwerk"]');
assert.equal(JSON.stringify(db.customerRecords[key].values.purchaseArticleTypes),'[13]');
assert.equal(db.customerRecords[key].values.relationCreditorNumber,'204780');
assert.equal(purchaseStatus.textContent,'Opgeslagen');
const customId='custom:f04b7f36-a2a8-4081-9903-b65cc839d529';
let draft=true;
const newArticle={value:customId,checked:true,closest:s=>s==='[data-purchase-draft]'&&!draft?null:draftRow};
const draftRow={
 querySelector:s=>s==='[data-purchase-type]'?newArticle:{textContent:'Nieuwe folie'},
 removeAttribute(){draft=false;}
};
purchasePanel.querySelectorAll=s=>s==='[data-purchase-draft]'?(draft?[draftRow]:[]):s.includes('purchase-category')?[checkedCategory]:s.includes('purchase-type')?(newArticle.checked?[checkedArticle,newArticle]:[checkedArticle]):[checkedCategory,checkedArticle,newArticle];
const purchaseSave=()=>events.click.find(listener=>listener.toString().includes('[data-purchase-save]'))({target:{closest:()=>purchaseButton}});
purchaseSave();
assert.equal(JSON.stringify(db.customerRecords[key].values.purchaseCustomArticles),JSON.stringify([{id:customId,name:'Nieuwe folie'}]));
assert.ok(db.customerRecords[key].values.purchaseArticleTypes.includes(customId));
newArticle.checked=false;
purchaseSave();
assert.ok(!db.customerRecords[key].values.purchaseArticleTypes.includes(customId));
assert.equal(db.customerRecords[key].values.purchaseCustomArticles.length,1);


assert.ok(boxes.contacts.innerHTML.includes('data-record-editor'));await D.prefill(form,2);assert.ok(boxes.company.innerHTML.includes('Klant 2'));assert.ok(boxes.contacts.innerHTML.includes('Contact 2'));assert.equal(field.customerNumber.value,2);assert.match(boxes.company.innerHTML,/Debiteur aan/);assert.match(boxes.company.innerHTML,/Leverancier aan/);
assert.equal(C.relationRoles({supplier:true},{}).supplier,true);
assert.equal(C.relationRoles({supplier:true},{relationCreditorEnabled:false}).supplier,false);
form.id='dossier-header-form';boxes.contacts.innerHTML='';await D.prefill(form,1);assert.equal(field.contactId.value,'c1');assert.equal(field.contactName.value,'Contact 1');assert.equal(D.enrich({},form).client,'Nieuwe klantnaam');
console.log('PASS: actual Directory selections with editable contact panels, repeated customer selection, updated company lookup and ordinary dossier contact prefill.');})().catch(e=>{console.error(e);process.exitCode=1});
