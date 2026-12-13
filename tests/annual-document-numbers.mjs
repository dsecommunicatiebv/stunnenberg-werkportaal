import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

class NewYear extends Date{
 constructor(...args){super(...(args.length?args:['2026-12-31T23:00:00Z']));}
}

test('the first Amsterdam day of 2027 uses the central quote allocator and preserves earlier quotes',async()=>{
 const record={id:'dossier-1'},legacy={id:'dossier-2',quoteNumber:'230123'};
 let syncs=0,saves=0;
 const ctx=vm.createContext({Date:NewYear,clientMode:false,db:{dossiers:[record,legacy],requests:[]},
  localStorage:{getItem(){return null;}},
  CloudStorage:{async sync(){syncs++;}},
  save(){saves++;},
  async fetch(path,init){
   assert.equal(path,'/api/quote-document-number');
   assert.deepEqual(JSON.parse(init.body),{id:'dossier-1'});
   return Response.json({documentNumber:'Coff-27-0001',documentYear:2027,documentRoute:'Combi'});
  }
 });
 vm.runInContext(readFileSync('web/quote-numbers.js','utf8'),ctx);
 const quotes=vm.runInContext('QuoteNumbers',ctx);
 assert.equal(quotes.number(record),'');
 assert.equal(await quotes.ensure(record),'Coff-27-0001');
 assert.equal(record.quoteDocumentRoute,'Combi');
 assert.equal(record.quoteDocumentYear,2027);
 assert.equal(await quotes.ensure(record),'Coff-27-0001');
 assert.equal(await quotes.ensure(legacy),'230123');
 assert.equal(syncs,1);
 assert.equal(saves,1);
});
