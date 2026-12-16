import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,mkdtemp,readdir,rm,symlink,truncate,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProjectConnector} from '../server/project-connector.mjs';
import {createApp,projectCreator,projectReader} from '../server/app.mjs';
import {createImportedProjectList,createProjectPreview,previewBytesLimit} from '../server/project-preview.mjs';

const origin='https://app.stunnenberg.nl';
const prefix='/api/internal/project-connector/';
const token='9'.repeat(64);
const request=(path,{secret=token,body,preview=false}={})=>new Request(origin+prefix+path,{
 method:body?'POST':'GET',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json',...(preview?{'X-Projects-Preview':'1'}:{})},
 ...(body?{body:JSON.stringify(body)}:{})
});

test('imported order and planning use the same read-only folder and preview',async()=>{
 const archiveKey='access:102:belettering:24032',orderNumber='526882',name='proef.pdf';
 const parts=['• 2026','Proefklant','• 526','526882_project','• aangeleverd'];
 const owner={user:{email:'arnoud@stunnenberg.nl'},accessToken:'owner-token'};
 const document=Buffer.from('%PDF-1.7\n');
 let supplied='\\\\stun-dcfs01\\projects$\\projects\\'+parts.join('\\');
 const findOrder=async (key,token)=>{
  assert.equal(token,owner.accessToken);
  if(key===archiveKey)return {number:orderNumber,projectFolders:{supplied}};
 };
 let lists=0,previews=0;
 const list=createImportedProjectList({findOrder,async readFolder(path){
  lists++;
  assert.deepEqual(path,parts);
  return {entries:[{name,directory:false}],fileCount:1};
 }});
 const preview=createProjectPreview({findOrder,async readFile(path){
  previews++;
  assert.deepEqual(path,[...parts,name]);
  return document;
 }});
 const get=()=>new Request(origin+'/api/orders/projects/imported?'+new URLSearchParams({archiveKey,folder:'supplied'}));
 const post=(number=orderNumber)=>new Request(origin+'/api/orders/projects/preview',{
  method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({orderNumber:number,archiveKey,name})
 });
 for(const screen of ['order','planning']){
  const found=await list(get(),owner);
  assert.equal((await found.json()).entries[0].name,name,screen);
  assert.deepEqual(Buffer.from(await (await preview(post(),owner)).arrayBuffer()),document,screen);
 }
 assert.equal((await list(get(),{...owner,user:{email:'other@example.com'}})).status,403);
 assert.equal((await preview(post('526917'),owner)).status,404);
 supplied='\\\\another-server\\projects$\\projects\\'+parts.join('\\');
 assert.equal((await list(get(),owner)).status,404);
 assert.equal((await preview(post(),owner)).status,404);
 supplied='P:\\Projects\\..\\buiten';
 assert.equal((await list(get(),owner)).status,404);
 assert.equal(lists,2);
 assert.equal(previews,2);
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

test('JPG and JPEG previews use the photos folder and PDFs use the design or proofs folder',async()=>{
 const prefix=['• 2026','Proefklant','• 526','526882_project'];
 const folders={photos:'• fotos',design:'• ontwerp',proofs:'• proef'};
 const projectFolders=Object.fromEntries(Object.entries(folders).map(([key,name])=>[
  key,'P:\\Projects\\'+[...prefix,name].join('\\')
 ]));
 const image=Buffer.from('ffd8ffe00000','hex'),pdf=Buffer.from('%PDF-1.7\n'),reads=[];
 const owner={user:{email:'arnoud@stunnenberg.nl'},accessToken:'owner-token'};
 const handler=createProjectPreview({
  findOrder:async()=>({number:'526882',projectFolders}),
  async readFile(parts){
   reads.push(parts);
   return parts.at(-1).toLowerCase().endsWith('.pdf')?pdf:image;
  }
 });
 const preview=(folder,name)=>handler(new Request(origin+'/api/orders/projects/preview',{
  method:'POST',headers:{origin,'Content-Type':'application/json'},
  body:JSON.stringify({orderNumber:'526882',archiveKey:'access:102:belettering:24032',folder,name})
 }),owner);
 const files=[['photos','Voorzijde.JPG'],['photos','Achterzijde.jpeg'],['design','Ontwerp.pdf'],['proofs','Proef.PDF']];
 for(const [folder,name] of files){
  const result=await preview(folder,name);
  assert.equal(result.status,200);
  assert.equal(result.headers.get('Content-Type'),folder==='photos'?'image/jpeg':'application/pdf');
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),folder==='photos'?image:pdf);
 }
 assert.equal((await preview('photos','Proef.pdf')).status,415);
 assert.equal((await preview('proofs','Voorzijde.jpg')).status,415);
 assert.equal((await preview('..','Proef.pdf')).status,400);
 assert.deepEqual(reads,files.map(([folder,name])=>[...prefix,folders[folder],name]));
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

test('preview reads only the order’s linked supplied folder, with the owner session and supported types',async t=>{
 const root=await mkdtemp(join(tmpdir(),'werkportaal-project-preview-'));
 const supplied=['Order 600007','in AE'];
 const pdf=Buffer.from('%PDF-1.7\n% test');
 const png=Buffer.from('89504e470d0a1a0a','hex');
 const suppliedPath='P:\\Projects\\'+supplied.join('\\');
 const config={origin,supabase:'https://example.supabase.co',secure:true,publicKey:'test',
  workerEnv:{WORKSPACE_FUNCTION_URL:'https://example.supabase.co/functions/v1/workspace'},projectsDir:root};
 let email='arnoud@stunnenberg.nl';
 const upstream=t.mock.method(globalThis,'fetch',async(url,options)=>{
  const {action,payload}=JSON.parse(options.body);
  assert.equal(action,'production-state');
  assert.equal(payload.number,'600007');
  return Response.json({records:[{kind:'orderHeaders',data:{orderNumber:'600007',
   workflowHistory:[{action:'orderProjectsChanged',locations:{supplied:suppliedPath}}]
  }}]});
 });
 const app=createApp(config,{auth:{async handle(){return null;},async authenticate(){
  return {user:{id:'owner',email},accessToken:'fixture-token',setCookies:[]};
 }}});
 const preview=(name,from=origin)=>app(new Request(origin+'/api/orders/projects/preview',{
  method:'POST',headers:{origin:from,'Content-Type':'application/json'},
  body:JSON.stringify({orderNumber:'600007',name,path:'P:\\Projects\\unrelated'})
 }));
 try{
  await mkdir(join(root,...supplied),{recursive:true});
  await writeFile(join(root,...supplied,'drukbeeld.pdf'),pdf);
  await writeFile(join(root,...supplied,'afbeelding.png'),png);
  await writeFile(join(root,...supplied,'geen-pdf.pdf'),'<html>');
  await writeFile(join(root,'buiten-map.pdf'),pdf);
  await symlink(join(root,'buiten-map.pdf'),join(root,...supplied,'doorverwijzing.pdf'));
  await writeFile(join(root,...supplied,'groot.pdf'),pdf);
  await truncate(join(root,...supplied,'groot.pdf'),previewBytesLimit+1);
  assert.equal((await preview('drukbeeld.pdf','https://elsewhere.test')).status,403);
  email='andere-medewerker@example.test';
  assert.equal((await preview('drukbeeld.pdf')).status,403);
  email='arnoud@stunnenberg.nl';
  assert.equal((await preview('..\\buiten-map.pdf')).status,400);
  assert.equal((await preview('layout.ai')).status,415);
  assert.equal(upstream.mock.callCount(),0);
  const result=await preview('drukbeeld.pdf');
  assert.equal(result.status,200);
  assert.equal(result.headers.get('content-type'),'application/pdf');
  assert.match(result.headers.get('cache-control'),/no-store/);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),pdf);
  assert.equal((await preview('afbeelding.png')).headers.get('content-type'),'image/png');
  assert.equal((await preview('geen-pdf.pdf')).status,415);
  assert.equal((await preview('buiten-map.pdf')).status,404);
  assert.equal((await preview('doorverwijzing.pdf')).status,404);
  assert.equal((await preview('groot.pdf')).status,413);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('the Windows bridge supports preview only after the updated connector advertises it',async()=>{
 const connector=createProjectConnector(token,{pollMs:50,requestMs:1000});
 const parts=['order','aangeleverd','logo.png'];
 const pdf=Buffer.from('file contents');
 assert.equal((await connector.handle(request('next'))).status,204);
 await assert.rejects(connector.preview(parts),{code:'PROJECTS_PREVIEW_UPDATE'});
 const poll=connector.handle(request('next',{preview:true}));
 const file=connector.preview(parts);
 const job=await (await poll).json();
 assert.equal(job.action,'preview');
 assert.deepEqual(job.parts,parts);
 const result=request('result',{body:{id:job.id,result:{ok:true,content:pdf.toString('base64')}}});
 assert.equal((await connector.handle(result)).status,204);
 assert.deepEqual(await file,pdf);
});
