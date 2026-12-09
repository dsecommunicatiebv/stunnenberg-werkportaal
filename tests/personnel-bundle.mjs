import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const built=await readFile('dist/server/index.js','utf8'),worker=(await import('data:text/javascript;base64,'+Buffer.from(built).toString('base64'))).default;
for(const path of ['personeel.html','personeel.js','personeel.css']){const r=await worker.fetch(new Request('https://example.test/'+path));assert.equal(r.status,200);assert.equal(await r.text(),await readFile('web/'+path,'utf8'));}
const html=await(await worker.fetch(new Request('https://example.test/personeel.html'))).text();assert.ok(!html.includes('app.js'));assert.ok(html.includes('type="module" src="personeel.js'));
assert.equal((await worker.fetch(new Request('https://example.test/api/personnel/me'))).status,401);
assert.equal((await worker.fetch(new Request('https://example.test/private-data/personnel.json'))).status,404);
console.log('PASS: personnel HTML/module/CSS served intact, isolated from demo dossiers, anonymous API rejected, no public personnel source file.');

const vacationAsset=await worker.fetch(new Request('https://example.test/vacation-card.mjs'));assert.equal(vacationAsset.status,200);assert.ok(vacationAsset.headers.get('Content-Type').startsWith('application/javascript'));assert.equal((await worker.fetch(new Request('https://example.test/api/personnel/year?id=LH&year=2026'))).status,401);console.log('PASS: holiday print module MIME and unauthenticated holiday API blocked.');
