import assert from 'node:assert/strict';
import test from 'node:test';
import {createAccessInvoiceLookup,resolveAccessInvoiceSource} from '../server/access-invoice-source.mjs';
import {createPlanningAccess} from '../server/planning-access.mjs';

const key='access:102:drij:100';
const task={id:123,done:true,hours:5,orderNumber:'726001',orderregelid:4,customerNumber:25,
 accessArchiveKey:key,sourceLineId:key+':orderregel:4'};
const group={key,orderId:100,number:'726001',customerNumber:25,route:'Drukwerk',client:'Voorbeeldbedrijf',
 description:'Magazines',sources:[{status:'deelfactuur',invoice:901,reference:'PO nr 987654 (Q3 en Q4)'}],
 lines:[
  {order:{sourceOrderId:100,sourceOrderregelId:3,sourceOrderNumber:'726001',invoice:901,subject:'Q3',status:'factuur'}},
  {order:{sourceOrderId:100,sourceOrderregelId:4,sourceOrderNumber:'726001',invoice:0,subject:'Opmaak Q4; prijs DTP',status:'order',price:1920,qty:0}}
 ]};
const billing={[key]:['','O21',21,false]};
const groups=new Map([[key,group]]);
const rates={[task.sourceLineId]:6500};
const hours={[task.sourceLineId]:2800};

test('completed work links by source identity, exact line price and stated PO',()=>{
 const found=resolveAccessInvoiceSource(task,groups,billing,rates,hours);
 assert.equal(found.state,'linked');
 assert.equal(found.source.price,1920);
 assert.equal(found.source.hourlyRateCents,6500);
 assert.equal(found.source.calculatedLayoutHours,28);
 assert.equal(resolveAccessInvoiceSource({...task,accessInvoiceHourlyRateCents:9500},groups,billing,rates).source.hourlyRateCents,9500);
 assert.equal(found.source.quantity,1);
 assert.equal(found.source.po,'987654');
 assert.deepEqual(found.source.previousInvoices,['901']);
 assert.equal(resolveAccessInvoiceSource({...task,customerNumber:26},groups,billing).state,'unmatched');
 assert.equal(resolveAccessInvoiceSource({...task,orderregelid:3,sourceLineId:key+':orderregel:3'},groups,billing).state,'invoiced');
 const copy=structuredClone(group);
 copy.lines[1].order.subject='Product';
 copy.lines[1].order.price=null;
 const incomplete=resolveAccessInvoiceSource(task,new Map([[key,copy]]),billing).source;
 assert.equal(incomplete.quantity,null);
 assert.equal(incomplete.price,null);
});

test('planning returns the authoritative source after a completion or draft save',async()=>{
 const seen=[];
 const access=createPlanningAccess({supabase:'https://db.test.invalid',publicKey:'publishable'},async(url,request)=>{
  assert.equal(request.headers.Authorization,'Bearer verified');
  const args=JSON.parse(request.body);
  seen.push(args);
  if(url.pathname.endsWith('portal_read_workspace_planning')){
   return Response.json({records:[{id:'123',data:task},{id:'124',data:{...task,id:124,done:false}}]});
  }
  return Response.json({ok:true,id:'123',data:args.p_data,revision:2});
 },async data=>resolveAccessInvoiceSource(data,groups,billing,rates));
 const session={user:{email:'arnoud@stunnenberg.nl'},accessToken:'verified'};
 const remote=await access(new Request('https://app.test.invalid/api/cloud/read?kind=plan'),session);
 const rows=(await remote.json()).records;
 assert.equal(rows[0].data.accessInvoiceSource.price,1920);
 assert.equal(rows[1].data.accessInvoiceSource,undefined);
 const data={...task,accessInvoiceHourlyRateCents:9500,accessInvoiceSource:{price:1},accessInvoiceDraft:{subject:'Nieuwe omschrijving',hours:3.5,quantity:null,amountCents:1,pricingMode:'hourly',hourlyRateCents:9500}};
 const saved=await access(new Request('https://app.test.invalid/api/cloud/write',{method:'POST',
  headers:{'content-type':'application/json'},body:JSON.stringify({kind:'plan',id:'123',revision:1,data})}),session);
 assert.equal(saved.status,200);
 assert.equal(seen[1].p_data.accessInvoiceSource,undefined);
 const returned=(await saved.json()).data;
 assert.equal(returned.accessInvoiceSource.price,1920);
 assert.equal(returned.accessInvoiceDraft.hours,3.5);
 assert.equal(returned.accessInvoiceDraft.amountCents,33250);
 assert.equal(returned.accessInvoiceSource.hourlyRateCents,9500);
});

test('planning enriches a page with one bounded order lookup and never expands the full order archive',async()=>{
 const requests=[];
 const lookup=createAccessInvoiceLookup(async(kind)=>{
  assert.equal(kind,'billing');
  return Response.json({source:'MDB 102',records:billing,layoutRates:rates});
 },async(keys,token)=>{
  requests.push(keys);
  assert.equal(token,'verified');
  return groups;
 });
 const second={...task,id:124,orderregelid:3,sourceLineId:key+':orderregel:3'};
 const records=[{data:task},{data:second},{data:{...task,done:false}},{data:task,deleted:true}];
 const access=createPlanningAccess({supabase:'https://db.test.invalid',publicKey:'publishable'},
  async()=>Response.json({records}),lookup);
 const response=await access(new Request('https://app.test.invalid/api/cloud/read?kind=plan'),
  {user:{email:'arnoud@stunnenberg.nl'},accessToken:'verified'});
 const rows=(await response.json()).records;
 assert.deepEqual(requests,[[key,key]]);
 assert.equal(rows[0].data.accessInvoiceSource.price,1920);
 assert.equal(rows[1].data.accessInvoiceStatus.state,'invoiced');
 assert.equal(rows[2].data.accessInvoiceSource,undefined);
 assert.deepEqual(rows[3],records[3]);
});
