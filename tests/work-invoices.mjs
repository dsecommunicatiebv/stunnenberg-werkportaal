import assert from 'node:assert/strict';
import test from 'node:test';
import {createWorkInvoiceApi} from '../server/work-invoices.mjs';

const session={user:{email:'arnoud@stunnenberg.nl'},accessToken:'verified'};
const sourceKey='access:102:drij:9:orderregel:7',planId='123';
const draft={subject:'Opmaak',pricingMode:'hourly',hours:24,hourlyRateCents:9500};
const candidate={id:planId,revision:3,sourceKey,data:{done:true,customerNumber:25,accessInvoiceDraft:draft}};
const source={archiveKey:'access:102:drij:9',orderNumber:'726001',sourceLineId:7,title:'Voorbeeld',
 subject:'Opmaak',price:1920,quantity:1,po:'PO-123',vatCode:'O21',vatPercentage:21};
const address={id:'88',name:'Debiteur',street:'Straat 1',postalCode:'1234 AB',city:'Plaats',country:'Nederland',
 invoiceEmail:'factuur@example.test',paymentDays:30};
const date='2026-01-08',requestId='10000000-0000-4000-8000-000000000001';
const payload={requestId,items:[{id:planId,deliveryDate:date,amount:228000,vatRate:21,quantity:24,
 subject:'Opmaak',po:'PO-BEWAARD',customerReference:'Referentie 44'}],address,total:275880};
const url='https://app.test.invalid/api/work-invoices';

test('issuing validates current data, keeps explicit delivery and returns the numbered invoice',async()=>{
 let stored,calls=0;
 const api=createWorkInvoiceApi({supabase:'https://db.test.invalid',publicKey:'public'},{
  async lookup(){calls++;return {state:'linked',source:{...source}};},
  orderEdits:{async find(){return {revision:2,po:'PO-BEWAARD',customerReference:'Referentie 44',description:'Nieuwe titel'};}},
  async loadCustomer(){return {customer:{number:25},billing:[address]};}
 },async(endpoint,request)=>{
  assert.equal(request.headers.Authorization,'Bearer verified');
  const args=JSON.parse(request.body);
  if(endpoint.pathname.endsWith('portal_read_issued_work_invoice'))return Response.json(stored||null);
  if(endpoint.pathname.endsWith('portal_access_invoice_candidates'))return Response.json([candidate]);
  assert.deepEqual(args.p_items,[{id:planId,revision:3,sourceKey,editRevision:2}]);
  assert.equal(args.p_document.total,275880);
  assert.equal(args.p_document.lines[0].deliveryDate,date);
  assert.equal(args.p_document.lines[0].po,'PO-BEWAARD');
  assert.equal(args.p_document.lines[0].customerReference,'Referentie 44');
  stored={...args.p_document,number:'WP-2026-000001',date};
  return Response.json(stored);
 });
 const post=input=>new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
 assert.equal((await api(post(payload),{})).status,403);
 assert.equal((await api(post({...payload,items:[{...payload.items[0],amount:1}]}),session)).status,409);
 assert.equal((await api(post({...payload,address:{...address,paymentDays:14}}),session)).status,409);
 assert.equal((await api(post({...payload,items:[{...payload.items[0],deliveryDate:''}]}),session)).status,422);
 const response=await api(post(payload),session);
 assert.equal(response.status,200);
 assert.equal((await response.json()).number,'WP-2026-000001');
 const retry=await api(post(payload),session);
 assert.equal((await retry.json()).number,'WP-2026-000001');
 assert.equal(calls,3);
});

test('yearly invoice numbers retain direct lookup and searchable route and year',async()=>{
 const number='Cfac-27-0001';
 const api=createWorkInvoiceApi({supabase:'https://db.test.invalid',publicKey:'public'},{},async(endpoint,request)=>{
  assert.equal(request.headers.Authorization,'Bearer verified');
  const args=JSON.parse(request.body);
  if(endpoint.pathname.endsWith('portal_read_issued_work_invoice')){
   assert.equal(args.p_number,number);
   return Response.json({number});
  }
  assert.equal(endpoint.pathname,'/rest/v1/rpc/portal_list_work_invoice_documents');
  assert.deepEqual(args,{p_year:2027,p_route:'Combi',p_offset:100});
  return Response.json({records:[{number}],more:false});
 });
 assert.equal((await (await api(new Request(url+'?number='+number),session)).json()).number,number);
 assert.deepEqual(await (await api(new Request(url+'?list=1&year=2027&route=Combi&offset=100'),session)).json(),
  {records:[{number}],more:false});
 assert.equal((await api(new Request(url+'?list=1&year=27'),session)).status,400);
});

test('a saved Access VAT rule precedes the new Dutch debtor default',async()=>{
 const defaultBilling={...address,vatId:6,vatCode:'O21',vatPercentage:21,vatPolicyDefault:'nl-debtor'};
 const api=createWorkInvoiceApi({supabase:'https://db.test.invalid',publicKey:'public'},{
  async lookup(){return {state:'linked',source:{...source,vatCode:'O9',vatPercentage:9}};},
  orderEdits:{async find(){return {revision:2,po:'PO-BEWAARD',customerReference:'Referentie 44'};}},
  async loadCustomer(){return {customer:{number:25},billing:[defaultBilling]};}
 },async(endpoint,request)=>{
  if(endpoint.pathname.endsWith('portal_read_issued_work_invoice'))return Response.json(null);
  if(endpoint.pathname.endsWith('portal_access_invoice_candidates'))return Response.json([candidate]);
  const {p_document}=JSON.parse(request.body);
  assert.equal(p_document.lines[0].vat.code,'O9');
  assert.equal(p_document.total,248520);
  return Response.json({number:'WP-2026-000001'});
 });
 const input={...payload,items:[{...payload.items[0],vatRate:9}],total:248520};
 const result=await api(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),session);
 assert.equal(result.status,200);
});
