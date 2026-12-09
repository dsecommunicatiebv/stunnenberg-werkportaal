const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const nodes={},handlers={},stored={};const stub=()=>({innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){}},focus(){},querySelectorAll:()=>[]});
const c={console,crypto:require('crypto').webcrypto,Intl,Date,structuredClone,localStorage:{getItem:k=>stored[k]??null,setItem:(k,v)=>stored[k]=v},document:{body:{style:{}},activeElement:null,querySelector:s=>nodes[s]??(nodes[s]=stub()),addEventListener:(n,f)=>(handlers[n]??=[]).push(f)},window:{location:{hash:'',origin:'https://example.test'},scrollY:0,scrollTo(){}},setTimeout:()=>1,clearTimeout(){}};vm.createContext(c);
for(const f of ['date-fields.js','calculation.js','zonwering.js','access-catalog.js','sticker-layout.js','vehicle.js','customer-brands.js','request-materials.js','panel-catalog.js','displays.js','cloths.js','print-work.js','panel-input.js','material-wishes.js','prospects.js','quote-letter.js','dossiers.js','app.js'])vm.runInContext(fs.readFileSync('web/'+f,'utf8'),c);
const run=s=>vm.runInContext(s,c),Q=run('QuoteLetter');run('Vehicle.update=()=>{};Cloths.update=()=>{};Displays.update=()=>{};PrintWork.update=()=>{};Calculation.update=()=>{}');

(async()=>{
 const r={id:'A-ADDRESS',customerNumber:3932,client:'ATAG Nederland',subject:'Brochures',status:'ready',date:'2026-11-16',price:100};c.r=r;
 const addressNodes=[];c.document.querySelectorAll=s=>s==='[data-quote-recipient]'?addressNodes:[];
 let calls=0;c.Directory={customer:async n=>{calls++;assert.equal(n,3932);return {customer:{number:3932,street:'Voorbeeldweg 10',postalCode:'1234 AB',city:'Elst',country:'Nederland'}}}};
 const before=JSON.stringify(r);const node={dataset:{quoteRecipient:'3932:A-ADDRESS'},innerHTML:''};addressNodes.push(node);
 assert.ok(Q.request(r).includes('Adresgegevens ontbreken'));
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(node.innerHTML.includes('Voorbeeldweg 10'));assert.ok(node.innerHTML.includes('1234 AB Elst'));
 assert.ok(Q.request(r).includes('Voorbeeldweg 10'));assert.equal(JSON.stringify(r),before);
 const stored=Q.model({...r,customerAddress:{street:'Opgeslagenstraat 2',postalCode:'2222 ZZ',city:'Arnhem'}});assert.equal(stored.street,'Opgeslagenstraat 2');
 const other=Q.model({...r,customerNumber:99});assert.equal(other.street,'');
 const d=run('Dossiers.create({client:"ATAG Nederland",customerNumber:3932,title:"Brochures"})');c.d=d;run('db.requests.unshift(r);Dossiers.attach(r,d.id)');assert.equal(Q.model(r).street,'Voorbeeldweg 10');
 run('clientMode=true');const client={...r,id:'A-CLIENT',dossierId:null,customerNumber:77};Q.request(client);await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1,'client view never calls private directory');
 run('clientMode=false');c.Directory.customer=async()=>({customer:{number:100,street:'Ander bedrijf 1',postalCode:'3333 XX',city:'Elders'}});const wrong={...r,id:'A-WRONG',dossierId:null,customerNumber:88};Q.request(wrong);await new Promise(resolve=>setImmediate(resolve));assert.equal(Q.model(wrong).street,'','reject another customer response');
 let printed='';c.window.open=()=>({document:{open(){},write:s=>printed=s,close(){}}});c.CustomerVAT={ensure:async()=>true,resolve:()=>({rate:21}),hasOverride:()=>false,identity:()=>({key:'test'}),summary:()=>''};c.Directory.customer=async()=>({customer:{number:55,street:'Printadres 7',postalCode:'5555 AA',city:'Elst'}});Q.printRequest({...r,id:'A-PRINT',dossierId:null,customerNumber:55});await new Promise(resolve=>setImmediate(resolve));assert.ok(printed.includes('Printadres 7'),'PDF waits for missing address');
 console.log('PASS: missing request/dossier address loads for matching customer, live recipient refresh, saved address preserved, no record mutation, no cross-customer data and no private fetch from client view.');
})().catch(e=>{console.error(e);process.exitCode=1;});
