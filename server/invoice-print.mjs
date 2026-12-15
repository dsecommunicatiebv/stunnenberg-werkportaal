import {execFile} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {createContext, runInContext} from 'node:vm';

const run=promisify(execFile);
const web=new URL('../web/',import.meta.url);
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export async function loadInvoicePrint(){
 const context=createContext({esc,document:{addEventListener(){}}});
 for(const name of ['date-fields.js','vat-catalog.js','invoice-preparation.js']){
  const source=await readFile(new URL(name,web),'utf8');
  runInContext(source,context,{filename:name});
 }
 const {issuedDocument,attachments}=runInContext('InvoicePreparation',context);
 const styles=['style.css','quote-letter.css','action-lists.css'].map(name=>'<link rel="stylesheet" href="'+name+'">').join('');
 const documents=await Promise.all(attachments.map(async ({path})=>({
  name:path.split('/').at(-1),contentType:'application/pdf',bytes:await readFile(new URL(path,web))
 })));
 return {
  documents,
  async pdf(invoice,chromium){
   const directory=await mkdtemp(join(tmpdir(),'werkportaal-invoice-'));
   try{
    const html=join(directory,'invoice.html'),pdf=join(directory,'invoice.pdf');
    const page='<!doctype html><html lang="nl"><meta charset="utf-8"><base href="'+esc(web.href)+'">'+styles+'<body>'+issuedDocument(invoice)+'</body></html>';
    await writeFile(html,page,{mode:0o600});
    await run(chromium,[
     '--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking',
     '--no-pdf-header-footer','--user-data-dir='+join(directory,'chromium'),'--print-to-pdf='+pdf,
     pathToFileURL(html).href
    ],{timeout:45000,maxBuffer:1024*1024});
    const bytes=await readFile(pdf);
    if(bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Factuur-pdf kon niet worden gemaakt.');
    return bytes;
   }finally{
    await rm(directory,{force:true,recursive:true});
   }
  }
 };
}
