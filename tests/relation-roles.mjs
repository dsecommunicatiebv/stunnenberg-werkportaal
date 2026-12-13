import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWorker} from '../worker/index.mjs';

test('relation search prioritizes exact role numbers in the internal directory', async () => {
  const name = 'Testrelatie';
  const directory = {
    customers: [
      ...Array.from({length: 35}, (_, i) => ({number: i + 100, name: 'Nummer 204780 ' + i})),
      {number: 850, name},
      {number: 204780, name: 'Andere relatie'},
      {number: 851, name: 'Geblokkeerde relatie', blocked: true},
      {number: 8, name: 'Kort nummer'}
    ],
    contacts: [],
    addresses: [],
    colors: [],
    billing: [
      {customerNumber: 850, debtorNumber: '010123'},
      {customerNumber: 850, debtorNumber: '306711'},
      {customerNumber: 850, debtorNumber: '940400', blocked: true}
    ]
  };
  const roles = {850: [306711, 204780], 851: [306711, 0]};
  const worker = createWorker({}, {directory, relationNumbers: roles});
  const headers = {'oai-authenticated-user-id': 'test', 'oai-authenticated-user-email': 'arnoud@stunnenberg.nl'};
  const get = (path, authorized = true) => worker.fetch(new Request('https://portal.example/api/directory/' + path, {headers: authorized ? headers : {}}));
  const search = async (q, roleSearch = true) =>
    (await (await get('search?' + new URLSearchParams({q, ...(roleSearch && {roles: '1'})}))).json()).customers;

  assert.equal((await get('search?q=306711&roles=1', false)).status, 403);
  const creditors = await search('204780');
  assert.deepEqual(creditors.slice(0, 2).map(row => row.number), [850, 204780]);
  assert.equal(creditors.length, 30);
  assert.deepEqual((await search('306711')).map(row => row.number), [850]);
  assert.deepEqual((await search('010123')).map(row => row.number), [850]);
  assert.deepEqual((await search('850')).map(row => row.number), [850]);
  assert.deepEqual(await search('940400'), []);
  assert.deepEqual((await search('8')).map(row => row.number), [8]);
  assert.deepEqual(await search('8', false), []);
  assert.deepEqual(await search('306711', false), []);
  const details = await (await get('customer?number=850')).json();
  assert.equal(details.customer.name, name);
  assert.deepEqual(details.roles, {customerNumber: '850', debtorNumbers: ['306711', '010123'], creditorNumber: '204780'});
});
