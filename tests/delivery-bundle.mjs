import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const built=await readFile('dist/server/index.js','utf8'),worker=(await import('data:text/javascript;base64,'+Buffer.from(built).toString('base64'))).default;
const html=await (await worker.fetch(new Request('https://example.test/'))).text();assert.ok(html.indexOf('quote-delivery.js')<html.indexOf('app.js'));
for(const name of ['Stunnenberg_leveringsvoorwaarden.pdf','TT_Stunnenberg_beletteringen.pdf','Aanleverspecificaties_DSE_2026.pdf']){const path='assets/documents/'+name,res=await worker.fetch(new Request('https://example.test/'+path));assert.equal(res.status,200);assert.equal(res.headers.get('Content-Type'),'application/pdf');const binary=Buffer.from(await res.arrayBuffer());assert.equal(binary.subarray(0,5).toString(),'%PDF-');assert.deepEqual(binary,await readFile('web/'+path));}
const image=await worker.fetch(new Request('https://example.test/assets/email-signature-arnoud.png'));assert.equal(image.status,200);assert.equal(image.headers.get('Content-Type'),'image/png');assert.deepEqual(Buffer.from(await image.arrayBuffer()),await readFile('web/assets/email-signature-arnoud.png'));
assert.equal((await worker.fetch(new Request('https://example.test/quote-delivery.js'))).status,200);
console.log('PASS: published bundle includes delivery preview before app, all three original PDFs with PDF MIME and intact bytes, and original signature image.');
