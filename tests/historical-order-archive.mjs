import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createOrderArchive} from '../server/order-archive.mjs';
import {createImportedOrderLookup} from '../server/imported-order-lookup.mjs';
import {createWorker} from '../worker/index.mjs';

test('historical archive keeps the existing owner gate and validates compressed data',async()=>{
 const group={key:'access:102:drij:42'};
 const document={source:'MDB 102',groups:[group],report:{}};
 const zipped=gzipSync(JSON.stringify(document));
 const digest=createHash('sha256').update(zipped).digest('hex');
 const calls=[];
 const loader=createOrderArchive({supabase:'https://test.invalid',publicKey:'test'},
  async(endpoint,init)=>{
   assert.equal(endpoint.pathname,'/rest/v1/rpc/portal_read_order_archive');
   assert.equal(init.headers.Authorization,'Bearer session-test-token');
   const parameters=JSON.parse(init.body);
   calls.push(parameters);
   return Response.json(parameters.p_part===0?{content:zipped.toString('base64')}:{digest,part_count:1,compressed_bytes:zipped.length});
  });
 const worker=createWorker();
 const url='https://test.invalid/api/orders/archive';
 const env={READ_ORDER_ARCHIVE:(kind,request)=>loader(kind,request,'session-test-token')};
 const anonymous=await worker.fetch(new Request(url),env);
 assert.equal(anonymous.status,403);
 assert.equal(calls.length,0);
 const headers={'oai-authenticated-user-id':'test-owner','oai-authenticated-user-email':'arnoud@stunnenberg.nl'};
 const compressed=await worker.fetch(new Request(url,{headers:{...headers,'accept-encoding':'gzip'}}),env);
 assert.equal(compressed.status,200);
 assert.equal(compressed.headers.get('content-encoding'),'gzip');
 assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(await compressed.arrayBuffer()))),document);
 const plain=await worker.fetch(new Request(url,{headers}),env);
 assert.deepEqual(await plain.json(),document);
 assert.deepEqual(calls,[{p_kind:'orders'},{p_kind:'orders',p_digest:digest,p_part:0}]);
 const noSession=await loader('orders',new Request(url));
 assert.equal(noSession.status,401);
});

test('historical records can be searched and copied without carrying over old planning',()=>{
 const line={id:'123',order:{subject:'Bedrukte enveloppen',description:'Met links venster',qty:500,price:78},activities:[]};
 const group={key:'access:102:drij:42',number:'726171',route:'Drukwerk',client:'Parket Winkel Zevenaar',
  customerNumber:3179,description:'Enveloppen',referenceTotal:78,lines:[line],sources:[{quoteNumber:226177},line.order]};
 const db={requests:[],dossiers:[],orders:[],plan:[]};
 const ctx=vm.createContext({
  db,clientMode:false,window:{},document:{addEventListener(){}},
  AccessOrders:{groups:()=>[group]},
  CustomerBrands:{number:r=>r.customerNumber||0},
  MaterialWishes:{article:value=>value,types:()=>[]},
  Dossiers:{create(values){const d={id:'new',...values};db.dossiers.push(d);return d;},attach(row,id){row.dossierId=id;}}
 });
 vm.runInContext(readFileSync('web/date-fields.js','utf8'),ctx);
 vm.runInContext(readFileSync('web/order-search.js','utf8'),ctx);
 const orderSearch=vm.runInContext('OrderSearch',ctx);
 assert.equal(orderSearch.search({customer:'parket zevenaar',description:'links venster'})[0]?.number,'726171');
 assert.equal(orderSearch.search({query:'226177'})[0]?.number,'726171');
 const draft=orderSearch.copy(group.key,{customerNumber:3179,client:group.client,title:group.description});
 assert.equal(draft.copySource.orderNumber,'726171');
 assert.equal(db.requests[0].copiedReferencePrice,78);
 assert.equal(db.requests[0].qty,500);
 assert.equal(db.plan.length,0);
});

test('a combined order is searchable by its number, route and year while retaining both work lines',()=>{
 const db={orders:[
  {id:'600001-1',orderNumber:'600001',route:'Belettering',subject:'Belettering',central:true},
  {id:'600001-2',orderNumber:'600001',route:'Drukwerk',subject:'Drukwerk',central:true}
 ],orderHeaders:[{orderNumber:'600001',documentNumber:'Cord-27-0001',documentYear:2027,documentRoute:'Combi',title:'Combi'}],plan:[]};
 const ctx=vm.createContext({db,clientMode:false,window:{},document:{addEventListener(){}},
  CustomerBrands:{known:[],number:()=>1}});
 for(const file of ['date-fields.js','document-numbers.js','order-search.js'])vm.runInContext(readFileSync('web/'+file,'utf8'),ctx);
 const orders=vm.runInContext('OrderSearch',ctx);
 const found=orders.search({query:'Cord-27-0001',route:'Combi',year:2027});
 assert.equal(found.length,1);
 assert.equal(found[0].number,'600001');
 assert.equal(found[0].lines.length,2);
 assert.equal(orders.search({query:'600001',year:2026}).length,0);
});

test('the order search waits for the imported header and keeps planning subjects out of its description',async()=>{
 const archiveKey='access:102:belettering:24032',number='526882';
 const title='beletteringen pand Elst (ex-Stronati)',subject='Verwijderen bestaande gevelbelettering';
 const order={id:'59926',subject,price:680};
 const group={key:archiveKey,number,route:'Belettering',client:'Voorbeeld',
  description:subject,referenceTotal:3600,sources:[{generalDescription:title,orderDate:'2026-12-02T00:00'}],lines:[{id:'59926',order}]};
 const handlers=new Map(),table={};
 let resolveArchive;
 const ctx=vm.createContext({
  db:{plan:[{order:'526882-59926',orderNumber:number,accessArchiveKey:archiveKey,route:'Belettering',
   subject:'Planner benoemt de afzonderlijke klus',date:'2027-01-04'}],orderHeaders:[],orders:[]},
  view:'Orders zoeken',clientMode:false,window:{},esc:String,money:String,render(){},
  document:{querySelector:()=>table,addEventListener:(type,fn)=>handlers.set(type,fn)},
  CustomerBrands:{known:[],number:()=>1},
  fetch:url=>url==='/api/orders/archive'?new Promise(resolve=>{resolveArchive=resolve;}):Response.json({edits:[]})
 });
 for(const script of ['date-fields.js','access-orders.js','order-search.js'])vm.runInContext(readFileSync('web/'+script,'utf8'),ctx);
 const load=vm.runInContext('AccessOrders.ensure()',ctx);
 const search=vm.runInContext('OrderSearch',ctx);
 assert.equal(search.search({query:number}).length,0);
 resolveArchive(Response.json({source:'MDB 102',sourceRun:'verified-import',report:{},groups:[group]}));
 await load;
 const results=search.search({query:number});
 assert.equal(results.length,1);
 assert.equal(results[0].description,title);
 assert.equal(search.search({description:subject})[0].key,archiveKey);
 const form={querySelector:selector=>({value:({'[name=query]':number,'[name=route]':'all'})[selector]??''})};
 handlers.get('input')({target:{matches:()=>true,closest:()=>form}});
 assert.match(table.innerHTML,/<td><strong>beletteringen pand Elst \(ex-Stronati\)<\/strong>/);
 assert.match(table.innerHTML,/02-12-2026/);
 assert.doesNotMatch(table.innerHTML,/Verwijderen bestaande|Planner benoemt|Alleen planning|04-01-2027/);
});

test('a complete order number opens the Supabase order when the bulk archive is unavailable',async()=>{
 const number='526882',key='access:102:belettering:24032',title='beletteringen pand Elst (ex-Stronati)';
 const owner={user:{email:'arnoud@stunnenberg.nl'},accessToken:'test-session'};
 const calls=[];
 const lookup=createImportedOrderLookup({supabase:'https://test.invalid',publicKey:'test'},async (url,options)=>{
  assert.equal(url.pathname,'/rest/v1/rpc/portal_lookup_imported_orders');
  assert.equal(options.headers.Authorization,'Bearer test-session');
  calls.push(JSON.parse(options.body));
  return Response.json([{route:'belettering',header:{orderid:24032,ordernummer:526882,klantnaam:'Voorbeeld',
   algemene_omschrijving:title,orderbedrag:3600,locaangeleverd:'P:\\Projects\\526882',
   contactpersoon:'Voorbeeld Contact',contactgsm:'06 12345678'},
   lines:[{line:{orderregelid:59926,ordernummer:526882,orderregelomschrijving:'Verwijderen gevelbelettering'},
    articles:[{artikelnummer:123}]}],edit:null}]);
 });
 const endpoint='https://test.invalid/api/orders/lookup?number='+number;
 assert.equal((await lookup.handle(new Request(endpoint),{user:{email:'someone@example.com'}})).status,403);
 const handlers=new Map(),table={};
 let lookupRequests=0;
 const ctx=vm.createContext({
  db:{plan:[],orders:[],orderHeaders:[]},view:'Orders zoeken',clientMode:false,window:{},URLSearchParams,esc:String,money:String,render(){},
  document:{querySelector:()=>table,addEventListener:(type,fn)=>handlers.set(type,fn)},
  fetch:url=>{
   if(!url.startsWith('/api/orders/lookup?'))return Promise.reject(Error('Bulkarchief niet beschikbaar'));
   if(++lookupRequests===1)return new Response('',{headers:{'Content-Type':'application/json'}});
   return lookup.handle(new Request('https://test.invalid'+url),owner);
  }
 });
 for(const script of ['date-fields.js','access-orders.js','order-search.js'])vm.runInContext(readFileSync('web/'+script,'utf8'),ctx);
 const form={querySelector:s=>({value:({'[name=query]':number,'[name=route]':'all'})[s]??''})};
 handlers.get('input')({target:{matches:()=>true,closest:()=>form}});
 await new Promise(resolve=>setImmediate(resolve));
 const loaded=vm.runInContext(`OrderSearch.find('${key}')`,ctx);
 assert.equal(loaded.description,title);
 assert.equal(loaded.sources[0].orderContact,'Voorbeeld Contact');
 assert.equal(loaded.sources[0].orderMobile,'06 12345678');
 assert.equal(loaded.lines[0].order.accessDetails[0].data.artikelnummer,123);
 assert.match(table.innerHTML,/beletteringen pand Elst \(ex-Stronati\)/);
 assert.equal(lookupRequests,2);
 const fromPlanning=await lookup.find(key,owner.accessToken);
 assert.equal(fromPlanning.projectFolders.supplied,loaded.projectFolders.supplied);
 assert.deepEqual(calls,[{p_number:number},{p_key:key}]);
});

test('order header puts the client beside the number and only shows known contact details',()=>{
 const group={key:'access:102:belettering:24032',number:'526882',client:'Voorbeeld & Partners',route:'Belettering',
  description:'Order',lines:[],sources:[{orderContact:'Anne Voorbeeld',orderMobile:'06 12345678'}]};
 let header;
 const ctx=vm.createContext({
  clientMode:false,window:{},AccessOrders:{groups:()=>[group]},
  document:{addEventListener(){}},esc:value=>String(value??'').replaceAll('&','&amp;'),
  showModal(title,body,subtitle,tabs,heading){header=heading;}
 });
 vm.runInContext(readFileSync('web/order-search.js','utf8'),ctx);
 vm.runInContext(`OrderSearch.preview('${group.key}')`,ctx);
 assert.match(header,/526882<\/span> <strong class="order-identity-client">Voorbeeld &amp; Partners<\/strong>/);
 assert.match(header,/Anne Voorbeeld · GSM 06 12345678/);
 group.sources[0]={orderContact:'',orderMobile:'0'};
 vm.runInContext(`OrderSearch.preview('${group.key}')`,ctx);
 assert.match(header,/data-order-preview-contact hidden><\/p>/);
 assert.doesNotMatch(header,/GSM/);
});

test('historical order details lead with sequence, description, status, line total and invoice',()=>{
 const group={key:'access:102:belettering:42',number:'526882',client:'Proefklant',route:'Belettering',
  description:'Testorder',referenceTotal:null,sources:[],lines:[
   {id:'interne-regel-77821',order:{volgnr:4,subject:'<div>Voor<strong>zijde</strong><br>Foto&nbsp;&amp; tekst</div>',status:'factuur',price:125.5,invoice:20261234}},
   {id:'interne-regel-77822',order:{subject:'Achterzijde',status:'order',orderregelBedrag:0,invoice:0}}
  ]};
 let html;
 const ctx=vm.createContext({
  clientMode:false,window:{},document:{addEventListener(){}},
  AccessOrders:{groups:()=>[group]},esc:value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),money:value=>`€ ${value.toFixed(2)}`,
  showModal(title,body){html=body;}
 });
 vm.runInContext(readFileSync('web/order-search.js','utf8'),ctx);
 vm.runInContext(`OrderSearch.preview('${group.key}')`,ctx);
 assert.match(html,/<th scope="col">Volgnr\.<\/th><th scope="col">Omschrijving<\/th><th scope="col">Status<\/th><th scope="col" class="money">Regeltotaal<\/th><th scope="col">Factuurnummer<\/th>/);
 assert.doesNotMatch(html,/interne-regel-7782[12]/);
 assert.match(html,/<th scope="row">4<\/th><td><strong class="order-preview-description">Voorzijde Foto &amp; tekst<\/strong>[\s\S]*?<td>Gefactureerd<\/td>\s*<td class="money">€ 125.50<\/td><td>20261234<\/td>/);
 assert.match(html,/<th scope="row">2<\/th><td><strong class="order-preview-description">Achterzijde<\/strong>[\s\S]*?<td>Order<\/td>\s*<td class="money">€ 0.00<\/td><td><\/td>/);
});

test('inactive orders are omitted and inactive lines can be shown without renumbering',()=>{
 const group={key:'access:102:belettering:24032',number:'526882',client:'Voorbeeld',route:'Belettering',
  description:'Order',referenceTotal:60,sources:[{status:'order'}],lines:[
   {id:'1',order:{subject:'Zichtbare regel',status:'order'}},
   ...['Verwijderd',' vervallen ','Verloren'].map((status,index)=>({id:String(index+2),
    order:{subject:'Verborgen regel '+index,status}})),
   {id:'5',order:{subject:'Laatste regel',status:'factuur'}}
  ]};
 const orders=[group,...['verwijderd','vervallen','verloren'].map((status,index)=>({
  ...group,key:'access:102:belettering:'+(100+index),number:String(600100+index),sources:[{status}]
 }))];
 const events=[],hiddenRows=[{hidden:true},{hidden:true},{hidden:true}],counter={};
 const attributes={'aria-expanded':'false','aria-controls':'order-lines-list'};
 const button={dataset:{total:'5',hidden:'3'},getAttribute:key=>attributes[key],
  setAttribute:(key,value)=>{attributes[key]=value;},closest:()=>({querySelector:()=>counter})};
 const screen={querySelectorAll:()=>hiddenRows,querySelector:()=>null};
 let html;
 const ctx=vm.createContext({
  db:{},clientMode:false,window:{},AccessOrders:{groups:()=>orders},esc:String,money:String,
  document:{getElementById:()=>screen,addEventListener(type,fn){if(type==='click')events.push(fn);}},
  showModal(_,body){html=body;}
 });
 for(const script of ['dossiers.js','order-search.js'])vm.runInContext(readFileSync('web/'+script,'utf8'),ctx);
 const search=vm.runInContext('OrderSearch',ctx);
 assert.equal(search.search({customer:'Voorbeeld'}).length,1);
 search.preview(group.key);
 assert.match(html,/Orderregels <span[^>]+>\(2\)/);
 assert.match(html,/Onzichtbare regels zichtbaar/);
 assert.equal((html.match(/data-inactive-order-line hidden/g)||[]).length,3);
 assert.match(html,/<tr id="order-preview-line-4"><th scope="row">5<\/th>/);
 const event={target:{closest:selector=>selector==='[data-order-line-toggle]'?button:null}};
 events.forEach(fn=>fn(event));
 assert(hiddenRows.every(row=>!row.hidden));
 assert.equal(counter.textContent,'(5)');
 assert.equal(attributes['aria-expanded'],'true');
 events.forEach(fn=>fn(event));
 assert(hiddenRows.every(row=>row.hidden));
 assert.equal(counter.textContent,'(2)');
});

test('the order opens current Supabase planning immediately and isolates the matching order',async()=>{
 const archiveKey='access:102:belettering:24032';
 const group={key:archiveKey,number:'526882',client:'Proefklant',route:'Belettering',
  description:'Testorder',referenceTotal:null,lines:[],sources:[]};
 const content={};
 const section={isConnected:true,querySelector:()=>content};
 const make=(subject,extra={})=>({subject,orderNumber:'526882',accessArchiveKey:archiveKey,
  date:'2026-12-16',dept:'Studio',people:['Luc'],hours:1,action:'Prepress',...extra});
 let html,resolveFetch;
 const called=[];
 const ctx=vm.createContext({
  db:{plan:[make('Oude lokale regel')],orders:[],orderHeaders:[]},clientMode:false,window:{},
  document:{querySelector:()=>section,addEventListener(){}},
  AccessOrders:{groups:()=>[group]},
  CloudStorage:{currentPlanning(options){called.push(options.centralOnly);return new Promise(resolve=>{resolveFetch=resolve;});}},
  DateFields:{show:value=>value},esc:String,showModal(title,body){html=body;}
 });
 for(const script of ['order-search.js','planning.js'])vm.runInContext(readFileSync('web/'+script,'utf8'),ctx);
 vm.runInContext(`OrderSearch.preview('${archiveKey}')`,ctx);
 assert.match(html,/Actuele planning/);
 assert.doesNotMatch(html,/Historische planning/);
 assert.deepEqual(called,[true]);
 resolveFetch([make('Actuele planregel'),make('Andere route',{accessArchiveKey:'access:102:drij:24032'}),
  make('Andere order',{orderNumber:'526917'}),make('Centrale order met hetzelfde nummer',{accessArchiveKey:undefined})]);
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(content.innerHTML,/Actuele planregel/);
 assert.doesNotMatch(content.innerHTML,/Oude lokale regel|Andere route|Andere order|Centrale order met hetzelfde nummer/);
});

test('imported order and planning show file counts before any folder is opened',async()=>{
 const archiveKey='access:102:belettering:24032',number='526882';
 const group={key:archiveKey,number,route:'Belettering',client:'Voorbeeld',description:'Order',
  lines:[],sources:[],projectFolders:{supplied:'P:\\Projects\\Bestanden',photos:'P:\\Projects\\Fotos'}};
 const task={id:123,orderNumber:number,order:number+'-59926',accessArchiveKey:archiveKey,subject:'Voorbereiden',
  dept:'Studio',people:['Luc'],date:'2026-12-16',hours:1,sort:1};
 const buttons=['supplied','photos','design','proofs'].map(folder=>{
  const badge={setAttribute(){}};
  return {badge,dataset:{orderProjectFolder:folder},querySelector:()=>badge};
 });
 const panel={isConnected:true,querySelectorAll:()=>buttons};
 const requests=[];
 const ctx=vm.createContext({
  db:{plan:[task],orders:[],orderHeaders:[]},clientMode:false,window:{},AccessOrders:{groups:()=>[group]},
  DateFields:{show:String},esc:String,icon:()=>'',showModal(){},
  document:{querySelector:selector=>selector==='[data-order-projects]'?panel:null,addEventListener(){}},
  fetch:url=>{
   const request=new URL(url,'https://test.invalid');
   assert.equal(request.pathname,'/api/orders/projects/imported');
   assert.equal(request.searchParams.get('archiveKey'),archiveKey);
   assert.equal(request.searchParams.get('count'),'1');
   const folder=request.searchParams.get('folder');
   requests.push(folder);
   return Promise.resolve(folder==='supplied'?Response.json({fileCount:3}):folder==='photos'?
    Response.json({fileCount:0}):Response.json({error:'Map ontbreekt'},{status:404}));
  },URLSearchParams
 });
 for(const script of ['order-projects.js','order-search.js','planning.js'])vm.runInContext(readFileSync('web/'+script,'utf8'),ctx);
 vm.runInContext(`OrderSearch.preview('${archiveKey}')`,ctx);
 assert.deepEqual(requests,['supplied','photos']);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(buttons.map(button=>button.badge.textContent),['3','0','—','—']);
 requests.length=0;
 vm.runInContext('Planning.open(123)',ctx);
 assert.deepEqual(requests,['supplied','photos','design','proofs']);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(buttons.map(button=>button.badge.textContent),['3','0','—','—']);
});
