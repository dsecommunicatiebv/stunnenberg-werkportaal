import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const built=await readFile('dist/server/index.js','utf8'),worker=(await import('data:text/javascript;base64,'+Buffer.from(built).toString('base64'))).default;
const html=await (await worker.fetch(new Request('https://example.test/'))).text();assert.match(html,/cloths.js\?v=clean-descriptions-1/);assert.doesNotMatch(html,/<script src="compact-cloths.js/);
const response=await worker.fetch(new Request('https://example.test/cloths.js?v=compact-cloths-bundle-2'));assert.equal(response.status,200);assert.match(response.headers.get('Content-Type'),/javascript/);const js=await response.text();const ctx=vm.createContext({document:{addEventListener(){}},structuredClone});vm.runInContext(js,ctx);assert.equal(vm.runInContext('typeof Cloths.start',ctx),'function');assert.equal(vm.runInContext('typeof CompactCloths.defaults',ctx),'function');
// Older pages can still request the compatibility URL without redefining globals.
const old=await (await worker.fetch(new Request('https://example.test/compact-cloths.js?v=compact-cloths-1'))).text();vm.runInContext(old,ctx);assert.equal(vm.runInContext('typeof CompactCloths.start',ctx),'function');
console.log('PASS: built deployment serves the compact calculator in cloths.js, including its public start action, without a separate module dependency.');
