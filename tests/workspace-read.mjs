import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWorkspaceAccess} from '../server/workspace-read.mjs';

const config = {supabase: 'https://supabase.example', publicKey: 'publishable-key'};
const owner = {user: {email: 'Arnoud@stunnenberg.nl'}, accessToken: 'authenticated-token'};
const read = (query, init) => new Request('https://app.stunnenberg.nl/api/cloud/read?' + query, init);

test('workspace reads forward the owner token and preserve revision, deletion and pagination', async () => {
  const page = {records: [{id: 'R1', data: {id: 'R1'}, revision: 3, deleted: true}], more: true};
  const reader = createWorkspaceAccess(config, async (url, init) => {
    assert.equal(String(url), 'https://supabase.example/rest/v1/rpc/portal_read_workspace_records');
    assert.equal(init.headers.Authorization, 'Bearer authenticated-token');
    assert.equal(init.headers.apikey, 'publishable-key');
    assert.deepEqual(JSON.parse(init.body), {p_kind: 'requests', p_offset: 50});
    return Response.json(page);
  });
  assert.deepEqual(await (await reader(read('kind=requests&offset=50'), owner)).json(), page);
});

test('workspace reader denies other accounts and leaves planning and writes on their existing routes', async () => {
  const reader = createWorkspaceAccess(config, async () => { throw Error('unexpected upstream call'); });
  assert.equal((await reader(read('kind=requests'), {user: {email: 'other@example.test'}, accessToken: 'token'})).status, 403);
  assert.equal((await reader(read('kind=requests'), {user: owner.user})).status, 403);
  assert.equal((await reader(read('kind=requests', {headers: {origin: 'https://other.example'}}), owner)).status, 403);
  assert.equal((await reader(read('kind=requests&offset=-1'), owner)).status, 400);
  assert.equal(await reader(read('kind=plan'), owner), null);
  assert.equal(await reader(new Request('https://app.stunnenberg.nl/api/cloud/write', {method: 'POST'}), owner), null);
  const denied = createWorkspaceAccess(config, async () => Response.json({code: '42501'}, {status: 400}));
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

test('removing a request uses the signed-in owner token and propagates revision conflicts', async () => {
  const payload = {id: 'D1', groupRevision: 3, lines: {R1: 2}};
  const archive = () => new Request('https://app.stunnenberg.nl/api/cloud/archive-request', {
    method: 'POST', headers: {origin: 'https://app.stunnenberg.nl', 'Content-Type': 'application/json'},
    body: JSON.stringify(payload)
  });
  let conflict = false;
  const reader = createWorkspaceAccess(config, async (url, init) => {
    assert.equal(url.pathname, '/rest/v1/rpc/portal_archive_workspace_request');
    assert.equal(init.headers.Authorization, 'Bearer authenticated-token');
    assert.deepEqual(JSON.parse(init.body), {p_payload: payload});
    if (conflict) return Response.json({code: '40001', message: 'De aanvraag is intussen gewijzigd.'}, {status: 409});
    return Response.json({ok: true, records: [{id: 'R1', deleted: true, revision: 3}]});
  });
  assert.equal((await reader(archive(), {user: {email: 'other@example.test'}, accessToken: 'token'})).status, 403);
  assert.equal((await (await reader(archive(), owner)).json()).records[0].deleted, true);
  conflict = true;
  assert.equal((await reader(archive(), owner)).status, 409);
});

test('draft writes forward only the authenticated owner and keep the calculated total', async () => {
  const write={kind:'requests',id:'R1',revision:2,deleted:false,data:{id:'R1',calculationResult:{final:105}}};
  const request=body=>new Request('https://app.stunnenberg.nl/api/cloud/write',{
    method:'POST',headers:{origin:'https://app.stunnenberg.nl','Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const endpoint='https://supabase.example/functions/v1/workspace';
  let calls=0;
  const reader=createWorkspaceAccess({...config,workerEnv:{WORKSPACE_FUNCTION_URL:endpoint}},async (url,init)=>{
    calls++;
    assert.equal(url,endpoint);
    assert.equal(init.headers.Authorization,'Bearer authenticated-token');
    const envelope=JSON.parse(init.body);
    assert.equal(envelope.siteUser,'owner');
    assert.deepEqual(envelope.payload,{...write,actorEmail:'arnoud@stunnenberg.nl'});
    return Response.json({ok:true,id:'R1',revision:3,data:envelope.payload.data});
  });
  assert.equal((await reader(request(write),{user:{email:'other@example.test'},accessToken:'token'})).status,403);
  assert.equal(await reader(request({...write,deleted:true}),owner),null);
  assert.equal(await reader(request({...write,kind:'orders'}),owner),null);
  assert.equal(calls,0);
  const saved=await reader(request({...write,actorEmail:'other@example.test'}),{...owner,user:{...owner.user,id:'owner'}});
  assert.equal((await saved.json()).data.calculationResult.final,105);
});

test('quote links use the signed-in owner and send only a hash to the database', async () => {
  const {createHash}=await import('node:crypto');
  const token='ab'.repeat(32);
  const payload={token,sourceKey:'request:R1',expected:{lines:{R1:2}},offer:{number:'Doff-27-0001',title:'Proefofferte',version:1,pdf:'JVBERi0xLjQ='}};
  const request = body => new Request('https://app.stunnenberg.nl/api/cloud/issue-quote-link', {
    method:'POST',headers:{origin:'https://app.stunnenberg.nl','Content-Type':'application/json'},body:JSON.stringify(body)
  });
  let conflict=false,calls=0;
  const reader=createWorkspaceAccess(config,async (url,init)=>{
    calls++;
    assert.equal(url.pathname,'/rest/v1/rpc/portal_issue_owner_quote_link');
    assert.equal(init.headers.Authorization,'Bearer authenticated-token');
    const {token,...document}=payload;
    assert.deepEqual(JSON.parse(init.body),{p_payload:document,p_hash:createHash('sha256').update(token).digest('hex')});
    return Response.json(!conflict);
  });
  assert.equal((await reader(request(payload),{user:{email:'other@example.test'},accessToken:'token'})).status,403);
  assert.equal((await reader(request({...payload,token:'invalid'}),owner)).status,422);
  assert.equal(calls,0);
  assert.deepEqual(await (await reader(request(payload),owner)).json(),{token});
  conflict=true;
  assert.equal((await reader(request(payload),owner)).status,409);
});

test('the signed-in Werkportaal receives customer acceptances via the owner RPC', async (t) => {
  const {createApp}=await import('../server/app.mjs');
  const updates={records:[{kind:'requests',id:'R1',revision:3,deleted:false,data:{id:'R1',status:'approved',acceptance:{source:'personal-link'}}}]};
  const upstream=t.mock.method(globalThis,'fetch',async (url,init)=>{
    assert.equal(new URL(url).pathname,'/rest/v1/rpc/portal_read_owner_quote_updates');
    assert.equal(init.headers.Authorization,'Bearer authenticated-token');
    return Response.json(updates);
  });
  const app=createApp({...config,origin:'https://app.stunnenberg.nl',workerEnv:{}},{
    auth:{async handle(){return null;},async authenticate(request){return {...(request.headers.has('cookie')?owner:{}),setCookies:[]};}},
    worker:{async fetch(){assert.fail('quote acceptance used the legacy gateway');}}
  });
  const url='https://app.stunnenberg.nl/api/cloud/quote-link-updates';
  assert.equal((await app(new Request(url))).status,401);
  assert.equal(upstream.mock.callCount(),0);
  assert.deepEqual(await (await app(new Request(url,{headers:{cookie:'test-session=owner'}}))).json(),updates);
  assert.equal(upstream.mock.callCount(),1);
});

test('order confirmation stores the mail details on the expected central order revision', async () => {
  const payload = {
    id: 'order:600001', revision: 3,
    confirmation: {to: 'operator@example.test', subject: 'Opdrachtbevestiging', body: 'Test', sent: false}
  };
  const request = () => new Request('https://app.stunnenberg.nl/api/cloud/order-confirmation', {
    method: 'POST', headers: {origin: 'https://app.stunnenberg.nl', 'Content-Type': 'application/json'},
    body: JSON.stringify(payload)
  });
  const saved = {kind: 'orderHeaders', id: payload.id, revision: 4, data: {billingWorkflow: {confirmation: payload.confirmation}}};
  let conflict = false;
  const reader = createWorkspaceAccess(config, async (url, init) => {
    assert.equal(url.pathname, '/rest/v1/rpc/portal_save_order_confirmation');
    assert.equal(init.headers.Authorization, 'Bearer authenticated-token');
    assert.deepEqual(JSON.parse(init.body), {p_id: payload.id, p_revision: 3, p_confirmation: payload.confirmation});
    return conflict ? Response.json({code: '40001', message: 'Gewijzigd'}, {status: 409}) : Response.json(saved);
  });
  assert.equal((await reader(request(), {user: {email: 'other@example.test'}, accessToken: 'token'})).status, 403);
  assert.deepEqual(await (await reader(request(), owner)).json(), saved);
  conflict = true;
  assert.equal((await reader(request(), owner)).status, 409);
});

test('test quotes advance centrally with the signed-in owner and return revision conflicts', async () => {
  const request = () => new Request('https://app.stunnenberg.nl/api/cloud/quote-workflow-test', {
    method: 'POST', headers: {origin: 'https://app.stunnenberg.nl', 'Content-Type': 'application/json'},
    body: JSON.stringify({sourceKey:'request:R1',expected:{lines:{R1:2}},acceptance:{name:'Interne proef'}})
  });
  let calls=0,stale=false;
  const reader=createWorkspaceAccess(config,async (url,init)=>{
    calls++;
    assert.equal(url.pathname,'/rest/v1/rpc/portal_owner_quote_workflow_test');
    assert.equal(init.headers.Authorization,'Bearer authenticated-token');
    assert.deepEqual(JSON.parse(init.body),{p_source:'request:R1',p_expected:{lines:{R1:2}},p_acceptance:{name:'Interne proef'}});
    return Response.json(stale?null:{records:[{id:'R1',kind:'requests',revision:3,data:{status:'approved'}}]});
  });
  assert.equal((await reader(request(),{user:{email:'other@example.test'},accessToken:'token'})).status,403);
  assert.equal(calls,0);
  assert.equal((await (await reader(request(),owner)).json()).records[0].data.status,'approved');
  stale=true;
  assert.equal((await reader(request(),owner)).status,409);
});

test('quote acceptance and order conversion use the signed-in owner instead of the legacy gateway', async () => {
  const cases=[
    ['quote-acceptance','portal_record_owner_quote_acceptance',{acceptance:{name:'Interne proef'}},'p_acceptance',
      {records:[{kind:'requests',id:'R1',revision:4,data:{status:'approved'}}]}],
    ['create-order','portal_create_owner_order',{values:{due:'2026-12-17',numberFloor:600000}},'p_values',
      {ok:true,header:{orderNumber:'600001'},records:[]}]
  ];
  for(const [path,rpc,changes,param,response] of cases){
    const reader=createWorkspaceAccess(config,async (url,init)=>{
      assert.equal(url.pathname,'/rest/v1/rpc/'+rpc);
      assert.equal(init.headers.Authorization,'Bearer authenticated-token');
      assert.deepEqual(JSON.parse(init.body),{p_source:'request:R1',p_expected:{lines:{R1:3}},[param]:Object.values(changes)[0]});
      return Response.json(response);
    });
    const request=new Request('https://app.stunnenberg.nl/api/cloud/'+path,{
      method:'POST',headers:{origin:'https://app.stunnenberg.nl','Content-Type':'application/json'},
      body:JSON.stringify({sourceKey:'request:R1',expected:{lines:{R1:3}},...changes})
    });
    assert.deepEqual(await (await reader(request,owner)).json(),response);
  }
});

test('order project paths save only against the expected central order revision', async () => {
  const root='P:\\Projects\\• 2026\\Proefklant\\• 600\\600007_Order';
  const locations={supplied:root+'\\aangeleverd',photos:root+"\\foto's",design:root+'\\ontwerp',proofs:root+'\\proeven'};
  const request=()=>new Request('https://app.stunnenberg.nl/api/cloud/order-projects',{
    method:'POST',headers:{origin:'https://app.stunnenberg.nl','Content-Type':'application/json'},
    body:JSON.stringify({id:'order:600007',revision:1,locations,root})
  });
  const record={kind:'orderHeaders',id:'order:600007',revision:2,data:{workflowHistory:[{root,locations}]}};
  let stale=false,calls=0;
  const reader=createWorkspaceAccess(config,async (url,init)=>{
    calls++;
    assert.equal(url.pathname,'/rest/v1/rpc/portal_save_owner_order_projects');
    assert.equal(init.headers.Authorization,'Bearer authenticated-token');
    assert.deepEqual(JSON.parse(init.body),{p_id:record.id,p_revision:1,p_locations:locations,p_root:root});
    return stale?Response.json({code:'40001',message:'Gewijzigd'},{status:409}):Response.json(record);
  });
  assert.equal((await reader(request(),{user:{email:'other@example.test'},accessToken:'token'})).status,403);
  assert.equal(calls,0);
  assert.deepEqual(await (await reader(request(),owner)).json(),record);
  stale=true;
  assert.equal((await reader(request(),owner)).status,409);
});

test('numbered invoice registration uses the verified owner RPC and leaves numbering to it', async () => {
  const requestId='cc76a59a-b2c9-4c0a-b502-ce72079722e0';
  const access=createWorkspaceAccess(config,async (url,init)=>{
    assert.equal(url.pathname,'/rest/v1/rpc/portal_register_owner_invoice');
    assert.equal(init.headers.Authorization,'Bearer authenticated-token');
    assert.equal(JSON.parse(init.body).p_payload.requestId,requestId);
    assert.equal(JSON.parse(init.body).p_payload.number,'');
    return Response.json({ok:true,number:'Bfac-27-0002',records:[]});
  });
  const result=await access(new Request('https://app.stunnenberg.nl/api/cloud/register-invoice',{
    method:'POST',headers:{origin:'https://app.stunnenberg.nl','Content-Type':'application/json'},
    body:JSON.stringify({number:'',requestId})
  }),owner);
  assert.equal((await result.json()).number,'Bfac-27-0002');
});

test('vehicle order details use the owner RPC and preserve revision checks',async()=>{
  const values={vehicleData:{kenteken:'TEST-600008',chassisnummer:'TESTVIN600008ORONA'}};
  const record={kind:'orders',id:'600008-1',revision:6,data:values};
  const request=()=>new Request('https://app.stunnenberg.nl/api/cloud/order-details',{
    method:'POST',headers:{origin:'https://app.stunnenberg.nl','Content-Type':'application/json'},
    body:JSON.stringify({kind:'orders',id:record.id,revision:5,values})
  });
  let calls=0;
  const access=createWorkspaceAccess(config,async (url,init)=>{
    assert.equal(url.pathname,'/rest/v1/rpc/portal_save_owner_order_details');
    assert.equal(init.headers.Authorization,'Bearer authenticated-token');
    assert.deepEqual(JSON.parse(init.body),{p_kind:'orders',p_id:record.id,p_revision:5,p_values:values});
    return ++calls===1?Response.json(record):Response.json({code:'40001',message:'Gewijzigd'},{status:409});
  });
  assert.equal((await access(request(),{user:{email:'other@example.test'},accessToken:'token'})).status,403);
  assert.equal(calls,0);
  assert.deepEqual(await (await access(request(),owner)).json(),record);
  assert.equal((await access(request(),owner)).status,409);
});
