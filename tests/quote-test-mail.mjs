import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createQuoteTestMail} from '../server/quote-test-mail.mjs';

const owner={user:{email:'arnoud@stunnenberg.nl'},accessToken:'owner'};
const settings={tenant:'example',sender:'administratie@stunnenberg.nl',clientId:'client',clientSecret:'secret'};
const url='https://app.stunnenberg.nl/api/quote-test-mail';
const payload={
 subject:'Offerte 230019',html:'<p>Voorbeeld</p>',pdfName:'Offerte-230019.pdf',pdf:Buffer.from('%PDF-1.4').toString('base64'),
 documents:['terms','terms'],signature:true,to:'client@example.test',cc:'other@example.test'
};
const post=value=>new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});

test('direct test mail requires the owner and a configured mailbox',async()=>{
 const handle=createQuoteTestMail(null,{fetcher:()=>assert.fail('provider called')});
 assert.equal((await handle(post(payload),{})).status,403);
 assert.deepEqual(await (await handle(new Request(url),owner)).json(),{available:false});
 assert.equal((await handle(post(payload),owner)).status,503);
});

test('the server sets the only test recipient and attaches the quote, approved PDFs and signature',async()=>{
 let calls=0;
 const handle=createQuoteTestMail(settings,{
  async read(url){return Buffer.from(url.pathname);},
  async fetcher(url,init){
   calls++;
   if(calls===1){
    assert.match(url,/^https:\/\/login\.microsoftonline\.com\//);
    return Response.json({access_token:'graph-test'});
   }
   assert.match(url,/^https:\/\/graph\.microsoft\.com\/v1\.0\/users\//);
   const {message}=JSON.parse(init.body);
   assert.deepEqual(message.toRecipients,[{emailAddress:{address:'info@stunnenberg.nl'}}]);
   assert.equal(message.ccRecipients,undefined);
   assert.equal(message.bccRecipients,undefined);
   assert.equal(message.subject,'[TEST] Offerte 230019');
   assert.deepEqual(message.attachments.map(item=>item.name),[
    'Offerte-230019.pdf','Stunnenberg_leveringsvoorwaarden.pdf','email-signature-arnoud-bedrijfswagenplus.png'
   ]);
   assert.equal(message.attachments[2].contentId,'stunnenberg-signature');
   return new Response(null,{status:202});
  }
 });
 assert.equal((await handle(post({...payload,documents:['../../secret']}),owner)).status,422);
 assert.equal(calls,0);
 assert.deepEqual(await (await handle(post(payload),owner)).json(),{accepted:true});
 assert.equal(calls,2);
});
