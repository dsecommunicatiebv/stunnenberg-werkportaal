import assert from 'node:assert/strict';
import test from 'node:test';
import {withCentralInvoiceBilling} from '../server/customer-directory.mjs';

test('invoice preview gets centrally stored details for the selected billing address',async()=>{
 const base={customer:{number:3932},billing:[{id:'701',name:'Voorbeeld',street:'Straat 1',paymentDays:''}]};
 const result=await withCentralInvoiceBilling({supabase:'https://test.invalid',publicKey:'public'},
  Response.json(base),'verified',async(url,request)=>{
   assert.equal(url.pathname,'/rest/v1/rpc/portal_read_customer_billing_for_invoice');
   assert.equal(request.headers.Authorization,'Bearer verified');
   assert.deepEqual(JSON.parse(request.body),{p_customer_number:3932});
   return Response.json([{id:'701',values:{paymentDays:30},created:false,deleted:false}]);
  });
 const data=await result.json();
 assert.equal(data.billing[0].paymentDays,30);
 assert.equal(data.billing[0].street,'Straat 1');
 assert.equal(data.billing[0].customerNumber,3932);
});

test('21% defaults only to unconfigured Dutch debtor addresses',async()=>{
 const base={customer:{number:3932,country:'Nederland'},roles:{debtorNumbers:['0012']},billing:[
  {id:'1',country:'NL'},{id:'2',country:'Nederland',vatId:2,vatPercentage:9},
  {id:'3',country:'België'},{id:'4',country:'Nederland',blocked:true},{id:'5',country:'Nederland',vatId:0},
  {id:'6',country:'Nederland',vatPercentage:0}
 ]};
 async function load(data,overrides=[]){
  const result=await withCentralInvoiceBilling({supabase:'https://test.invalid',publicKey:'public'},
   Response.json(data),'verified',async()=>Response.json(overrides));
  return result.json();
 }
 const dutch=await load(base,[{kind:'vat',id:'5',values:{rate:0,vatId:5,vatCode:'OIBI'}}]);
 assert.equal(dutch.billing[0].vatPercentage,21);
 assert.equal(dutch.billing[0].vatPolicyDefault,'nl-debtor');
 assert.equal(dutch.billing[1].vatPercentage,9);
 assert.equal(dutch.billing[2].vatPercentage,undefined);
 assert.equal(dutch.billing[3].vatPercentage,undefined);
 assert.equal(dutch.billing[4].vatCode,'OIBI');
 assert.equal(dutch.billing[5].vatPercentage,0);
 assert.equal((await load(base)).billing[4].vatPercentage,21);
 const creditor=await load(base,[{kind:'company',values:{relationDebtorEnabled:false}}]);
 assert.equal(creditor.billing[0].vatPercentage,undefined);
 const foreign=await load(base,[{kind:'company',values:{country:'Duitsland'}}]);
 assert.equal(foreign.billing[0].vatPercentage,undefined);
 const privateCustomer=await load({...base,customer:{...base.customer,number:6859}});
 assert.equal(privateCustomer.billing[0].vatPercentage,undefined);
 const fallback=await load({...base,billing:[]});
 assert.equal(fallback.customer.invoiceAddress.vatCode,'O21');
});
