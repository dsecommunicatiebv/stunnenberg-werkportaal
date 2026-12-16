import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import {createAccessOrderEdits} from '../server/access-order-edits.mjs';

const key='access:102:drij:42';
const edit={key,po:'PO-123',customerReference:'Referentie 44',description:'Nieuwe omschrijving',revision:0};

test('archive edits require a verified owner and a real historical order',async()=>{
 const state=[];
 const api=createAccessOrderEdits({supabase:'https://db.test.invalid',publicKey:'public'},
  async id=>id===key?{key}:null,async(url,request)=>{
   assert.equal(request.headers.Authorization,'Bearer verified');
   const data=JSON.parse(request.body);
   if(url.pathname.endsWith('portal_read_access_order_edits'))return Response.json(state);
   assert.equal(data.p_po,edit.po);
   assert.equal(data.p_customer_reference,edit.customerReference);
   state.push({...edit,revision:1});
   return Response.json(state[0]);
  });
 const url='https://app.test.invalid/api/orders/archive/edits';
 const owner={user:{email:'arnoud@stunnenberg.nl'},accessToken:'verified'};
 const post=payload=>new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 assert.equal((await api.handle(post(edit),{})).status,403);
 assert.equal((await api.handle(post({...edit,key:'access:102:drij:999'}),owner)).status,404);
 assert.equal((await api.handle(post(edit),owner)).status,200);
 const read=await api.handle(new Request(url),owner);
 assert.deepEqual((await read.json()).edits,[{...edit,revision:1}]);
});

test('open displays separate editable purchase order and customer reference and searches saved values',async()=>{
 const archive={source:'MDB 102',report:{},groups:[{key,number:'726171',route:'Drukwerk',client:'Voorbeeld',
  customerNumber:10,description:'Oorspronkelijk',referenceTotal:null,lines:[],sources:[{po:'OLD-PO',reference:'Oude referentie'}]}]};
 let modal='',stored={...edit,revision:1};
 const submits=[];
 const ctx=vm.createContext({
  db:{orders:[],requests:[],plan:[]},view:'Orders zoeken',clientMode:false,window:{},
  document:{querySelector(){return null;},addEventListener(type,fn){if(type==='submit')submits.push(fn);}},
  esc:s=>String(s??''),CustomerBrands:{number:r=>r.customerNumber||0},render(){},
  FormData:class{get(key){return {description:'Aangepast',po:'PO-987',customerReference:'Nieuwe klantreferentie'}[key];}},
  showModal(_,body){modal=body;},
  async fetch(url,options){
   if(url==='/api/orders/archive')return Response.json(archive);
   if(!options.body)return Response.json({edits:[stored]});
   stored={...JSON.parse(options.body),revision:2};
   return Response.json(stored);
  }
 });
 for(const script of ['access-orders','order-search'])vm.runInContext(readFileSync('web/'+script+'.js','utf8'),ctx);
 await vm.runInContext('AccessOrders.ensure()',ctx);
 const search=vm.runInContext('OrderSearch',ctx);
 search.preview(key);
 assert.match(modal,/name="po"[^>]+value="PO-123"/);
 assert.match(modal,/name="customerReference"[^>]+>Referentie 44/);
 assert.equal(search.search({query:'Referentie 44'})[0]?.number,'726171');
 const status={hidden:true},button={disabled:false},title={textContent:edit.description};
 const form={id:'access-order-edit',dataset:{key,revision:'1'},querySelector:selector=>selector==='[type=submit]'?button:status,
  closest:()=>({querySelector:()=>title})};
 for(const fn of submits)await fn({target:form,preventDefault(){}});
 assert.equal(form.dataset.revision,'2');
 assert.equal(title.textContent,'Aangepast');
 assert.equal(search.search({query:'Nieuwe klantreferentie'})[0]?.number,'726171');
 assert.equal(search.find(key).accessEdit.po,'PO-987');
 assert.equal(search.find(key).description,'Aangepast');
});
