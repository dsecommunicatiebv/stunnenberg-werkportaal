import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProjectConnector} from '../server/project-connector.mjs';
import {createApp,projectCreator,projectReader} from '../server/app.mjs';

const origin='https://app.stunnenberg.nl';
const prefix='/api/internal/project-connector/';
const token='9'.repeat(64);
const request=(path,{secret=token,body}={})=>new Request(origin+prefix+path,{
 method:body?'POST':'GET',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
 ...(body?{body:JSON.stringify(body)}:{})
});

test('project jobs require the machine token and reject an offline connector',async()=>{
 const connector=createProjectConnector(token,{pollMs:100,requestMs:150});
 assert.equal((await connector.handle(request('next',{secret:'wrong'}))).status,403);
 await assert.rejects(connector.create(['folder']),{code:'PROJECTS_OFFLINE'});
 assert.equal((await connector.handle(request('next'))).status,204);
 const created=connector.create(['folder']);
 const job=await (await connector.handle(request('next'))).json();
 assert.equal(job.action,'setup');
 const completion=request('result',{body:{id:job.id,result:{ok:true}}});
 await assert.rejects(created,{code:'PROJECTS_OFFLINE'});
 assert.equal((await connector.handle(completion)).status,404);
});

test('Werkportaal and the outbound connector create and list the order folders without an inbound share',async()=>{
 const root=await mkdtemp(join(tmpdir(),'werkportaal-projects-'));
 const parts=['• 2026','Proefklant','• 600','600007_Proef'];
 const path='P:\\Projects\\'+parts.join('\\');
 const config={origin,supabase:'https://example.supabase.co',secure:true,publicKey:'test',workerEnv:{},projectsConnectorToken:token};
 const session={user:{id:'owner',email:'arnoud@stunnenberg.nl'},setCookies:[]};
 const app=createApp(config,{auth:{async handle(){return null;},async authenticate(){return session;}}});
 const headers={origin,'content-type':'application/json'};
 try{
  const poll=app(request('next'));
  const setup=app(new Request(origin+'/api/orders/projects/setup',{
   method:'POST',headers,body:JSON.stringify({path})
  }));
  const job=await (await poll).json();
  assert.deepEqual(job.parts,parts);
  await projectCreator(root)(job.parts);
  assert.equal((await app(request('result',{body:{id:job.id,result:{ok:true}}}))).status,204);
  assert.deepEqual(await (await setup).json(),{ready:true});
  assert.deepEqual((await readdir(join(root,...parts))).sort(),['aangeleverd',"foto's",'ontwerp','proeven'].sort());

  const listing=app(new Request(origin+'/api/orders/projects?path='+encodeURIComponent(path+'\\ontwerp')));
  const readJob=await (await app(request('next'))).json();
  await writeFile(join(root,...readJob.parts,'proef.pdf'),'test');
  const result=await projectReader(root)(readJob.parts);
  await app(request('result',{body:{id:readJob.id,result:{ok:true,...result}}}));
  const listed=await (await listing).json();
  assert.equal(listed.fileCount,1);
  assert.deepEqual(listed.entries,[{name:'proef.pdf',directory:false}]);
 }finally{await rm(root,{recursive:true,force:true});}
});
