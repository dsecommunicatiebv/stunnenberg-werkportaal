import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWorkspaceReader} from '../server/workspace-read.mjs';

const config = {supabase: 'https://supabase.example', publicKey: 'publishable-key'};
const owner = {user: {email: 'Arnoud@stunnenberg.nl'}, accessToken: 'authenticated-token'};
const read = (query, init) => new Request('https://app.stunnenberg.nl/api/cloud/read?' + query, init);

test('workspace reads forward the owner token and preserve revision, deletion and pagination', async () => {
  const page = {records: [{id: 'R1', data: {id: 'R1'}, revision: 3, deleted: true}], more: true};
  const reader = createWorkspaceReader(config, async (url, init) => {
    assert.equal(String(url), 'https://supabase.example/rest/v1/rpc/portal_read_workspace_records');
    assert.equal(init.headers.Authorization, 'Bearer authenticated-token');
    assert.equal(init.headers.apikey, 'publishable-key');
    assert.deepEqual(JSON.parse(init.body), {p_kind: 'requests', p_offset: 50});
    return Response.json(page);
  });
  assert.deepEqual(await (await reader(read('kind=requests&offset=50'), owner)).json(), page);
});

test('workspace reader denies other accounts and leaves planning and writes on their existing routes', async () => {
  const reader = createWorkspaceReader(config, async () => { throw Error('unexpected upstream call'); });
  assert.equal((await reader(read('kind=requests'), {user: {email: 'other@example.test'}, accessToken: 'token'})).status, 403);
  assert.equal((await reader(read('kind=requests'), {user: owner.user})).status, 403);
  assert.equal((await reader(read('kind=requests', {headers: {origin: 'https://other.example'}}), owner)).status, 403);
  assert.equal((await reader(read('kind=requests&offset=-1'), owner)).status, 400);
  assert.equal(await reader(read('kind=plan'), owner), null);
  assert.equal(await reader(new Request('https://app.stunnenberg.nl/api/cloud/write', {method: 'POST'}), owner), null);
  const denied = createWorkspaceReader(config, async () => Response.json({code: '42501'}, {status: 400}));
  assert.equal((await denied(read('kind=requests'), owner)).status, 403);
});

test('the Render app serves owner reads without using the legacy gateway', async (t) => {
  const {createApp} = await import('../server/app.mjs');
  const fetcher = t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(new URL(url).pathname, '/rest/v1/rpc/portal_read_workspace_records');
    return Response.json({records: [], more: false});
  });
  const app = createApp({...config, origin: 'https://app.stunnenberg.nl', workerEnv: {}}, {
    auth: {
      async handle() { return null; },
      async authenticate(request) { return {...(request.headers.has('cookie') ? owner : {}), setCookies: []}; }
    },
    worker: {async fetch() { assert.fail('owner workspace read used the legacy gateway'); }}
  });
  assert.equal((await app(read('kind=dossiers'))).status, 401);
  assert.equal(fetcher.mock.callCount(), 0);
  const response = await app(read('kind=dossiers', {headers: {cookie: 'test-session=owner'}}));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(fetcher.mock.callCount(), 1);
});
