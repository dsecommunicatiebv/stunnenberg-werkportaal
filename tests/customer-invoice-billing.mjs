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
