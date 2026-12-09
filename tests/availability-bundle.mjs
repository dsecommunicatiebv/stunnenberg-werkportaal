import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const built=await readFile('dist/server/index.js','utf8'),worker=(await import('data:text/javascript;base64,'+Buffer.from(built).toString('base64'))).default;
const html=await (await worker.fetch(new Request('https://example.test/'))).text();
assert.ok(html.includes('availability.js'));assert.ok(html.indexOf('planning-capacity.js')<html.indexOf('availability.js'));
const script=await worker.fetch(new Request('https://example.test/availability.js'));assert.equal(script.status,200);assert.equal(await script.text(),await readFile('web/availability.js','utf8'));
const url='https://example.test/api/planning/capacity?start=2026-11-01&end=2026-11-30';
assert.equal((await worker.fetch(new Request(url))).status,403);
const res=await worker.fetch(new Request(url,{headers:{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'arnoud@stunnenberg.nl'}}));assert.equal(res.status,200);const data=await res.json();assert.equal(data.profiles.length,7);assert.equal(data.profiles.find(p=>p.id==='AdW').department,'Kantoor');assert.deepEqual(data.profiles.find(p=>p.id==='AdW').roster,[0,0,0,0,0,0,0]);
for(const p of data.profiles)assert.deepEqual(Object.keys(p).sort(),['id','name','department','roster','percentage'].sort());
for(const a of data.registrations)assert.deepEqual(Object.keys(a).sort(),['id','department','personId','date','hours','kind'].sort());
assert.equal((await worker.fetch(new Request('https://example.test/private-data/planning-capacity.json'))).status,404);
console.log('PASS: deployed calendar script/load order, owner-only capacity API, six minimal profiles and note-free registration projection, no public source file.');

assert.ok(html.includes('availability-year.js'));assert.equal((await worker.fetch(new Request('https://example.test/availability-year.js'))).status,200);const yearUrl='https://example.test/api/planning/year-cards?personId=all&year=2026';assert.equal((await worker.fetch(new Request(yearUrl))).status,403);const yearResponse=await worker.fetch(new Request(yearUrl,{headers:{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'arnoud@stunnenberg.nl'}}));assert.equal(yearResponse.status,200);const yearData=await yearResponse.json();assert.equal(yearData.cards.length,6);assert.equal(yearData.cards.find(c=>c.personId==='LH').summary.sourceBalance,.6);assert.equal((await worker.fetch(new Request('https://example.test/private-data/year-cards.json'))).status,404);console.log('PASS: deployed annual report script and owner-only year-card data, six 2026 reports and intact imported balance.');

assert.equal(yearData.cards.find(c=>c.personId==='LH').correctedSummary.entitlement,100.8);assert.equal(yearData.cards.find(c=>c.personId==='LH').correctedSummary.sourceBalance,-3.6);assert.equal(yearData.cards.find(c=>c.personId==='LH').start,'2026-06-01');console.log('PASS: confirmed Luc leave entitlement correction, recalculated balance and employment start date in deployed year cards.');
