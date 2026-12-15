import assert from 'node:assert/strict';
import {test} from 'node:test';
import {messageFor,processQueue,scheduledHour} from '../scripts/invoice-test-mail.mjs';

const invoice={
 number:'Dfac-27-0001',date:'2027-01-05',customerNumber:4500,
 issuer:{name:'DSE Communicatie bv'},
 address:{name:'Interne proef',invoiceEmail:'client@example.test',country:'Nederland'},
 lines:[{subject:'Drukwerk',quantity:1,amount:10000,vat:{rate:21}}],
 vat:[{rate:21,subtotal:10000,value:2100}],subtotal:10000,total:12100
};
const pdf=Buffer.from('%PDF-1.7');
const documents=['Stunnenberg_leveringsvoorwaarden.pdf','TT_Stunnenberg_beletteringen.pdf']
 .map(name=>({name,contentType:'application/pdf',bytes:pdf}));

test('night schedule follows Dutch time without repeating the autumn hour',()=>{
 for(const value of ['2027-01-05T01:00Z','2027-07-05T00:00Z','2027-03-28T01:00Z','2027-10-31T00:00Z'])
  assert.equal(scheduledHour(new Date(value)),true,value);
 for(const value of ['2027-01-05T00:00Z','2027-07-05T01:00Z','2027-03-28T00:00Z','2027-10-31T01:00Z'])
  assert.equal(scheduledHour(new Date(value)),false,value);
});

test('night mail has exactly four attachments and only the internal test address',()=>{
 const {message}=messageFor(invoice,pdf,documents);
 assert.deepEqual(message.toRecipients,[{emailAddress:{address:'info@stunnenberg.nl'}}]);
 assert.equal(message.ccRecipients,undefined);
 assert.equal(message.bccRecipients,undefined);
 assert.match(message.subject,/^\[TEST\]/);
 const files=message.attachments;
 assert.deepEqual(files.map(file=>file.name),['Factuur-Dfac-27-0001.pdf','Factuur-Dfac-27-0001.xml',...documents.map(document=>document.name)]);
 assert.match(Buffer.from(files[1].contentBytes,'base64').toString(),/<cbc:ID>Dfac-27-0001<\/cbc:ID>/);
});

test('successful handoff, ambiguous timeout and throttling have distinct persisted states',async()=>{
 for(const [response,state,expected] of [
  [async()=>new Response(null,{status:202}),'accepted',{accepted:1,failed:0}],
  [async()=>{throw Error('timeout');},'review',{accepted:0,failed:1}],
  [async()=>new Response(null,{status:429}),'queued',{accepted:0,failed:1}]
 ]){
  const messages=[],states=[];
  let claimed=false;
  const rpc=async(name,input)=>{
   if(name==='portal_claim_invoice_test_mail'){
    if(claimed)return null;
    claimed=true;
    return {invoice,claim:'lease'};
   }
   assert.equal(input.p_number,invoice.number);
   assert.equal(input.p_claim,'lease');
   states.push(input.p_state);
   return true;
  };
  const send=async body=>{
   assert.deepEqual(states,['submitting']);
   messages.push(JSON.parse(body));
   return response();
  };
  const result=await processQueue({rpc,print:{pdf:async()=>pdf,documents},send,report(){}});
  assert.deepEqual(result,expected);
  assert.deepEqual(states,['submitting',state]);
  assert.equal(messages.length,1);
 }
});
