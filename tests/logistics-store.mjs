import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import test from 'node:test';
import {createLogisticsStore} from '../server/logistics-store.mjs';
import {createLogisticsHandler} from '../supabase/functions/logistics-portal/index.ts';
import {logisticsOrderProposalRoute} from '../worker/logistics-order-proposal.mjs';

test('Render can read and confirm proposals through its dedicated Supabase credential', async () => {
  const key=randomBytes(32).toString('hex');
  const hash=createHash('sha256').update(key).digest('hex');
  const config={
    supabase:'https://supabase.example',publicKey:'publishable',
    logisticsGatewayKey:key,workerEnv:{PERSONNEL_GATEWAY_KEY:'different-personnel-key'}
  };
  let saved=null;
  const edge=createLogisticsHandler({
    env:name=>name==='SUPABASE_URL'?config.supabase:'fixture',
    expectedHash:hash,
    async fetcher(url, options){
      assert.equal(url.pathname,'/rest/v1/logistics_portal_state');
      if(!options.method)return Response.json(saved?[saved]:[]);
      saved=JSON.parse(options.body);
      return Response.json([saved]);
    }
  });
  const invokeEdge=(url,options)=>edge(new Request(url,options));
  const service=createLogisticsStore(config,invokeEdge);
  const oldStore=createLogisticsStore({...config,logisticsGatewayKey:''},invokeEdge);
  await assert.rejects(oldStore.read('order_proposals'),{status:403});

  const origin='https://portal.example';
  const route=({user='arnoud',values}={})=>logisticsOrderProposalRoute(
    new Request(origin+'/api/logistics/proposals',{
      method:values?'POST':'GET',
      headers:{'oai-authenticated-user-id':'fixture',origin,'content-type':'application/json'},
      body:values?JSON.stringify(values):undefined
    }),
    {LOGISTICS_STORE:service},
    (body,status=200)=>Response.json(body,{status}),
    async()=>({status:200,data:{user:{username:user}}}),
    ()=>'session'
  );
  const initial=await route();
  assert.equal(initial.status,200);
  assert.deepEqual(await initial.json(),{revision:0,proposals:[],canConfirm:true,needsLogin:false});

  const values={number:'600007',revision:0,blocks:[{line:'600007-1',code:'print',date:'2090-01-02',start:495,end:525}]};
  assert.equal((await route({user:'other',values})).status,403);
  const confirmation=await route({values});
  assert.equal(confirmation.status,200);
  assert.equal(saved.revision,1);
  assert.equal(saved.entries[0].number,values.number);
  assert.deepEqual(saved.entries[0].blocks,values.blocks);
  assert.deepEqual((await (await route()).json()).proposals,saved.entries);
});
