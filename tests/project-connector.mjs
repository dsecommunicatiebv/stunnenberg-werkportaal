import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,mkdtemp,readFile,readdir,rm,symlink,truncate,writeFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProjectConnector} from '../server/project-connector.mjs';
import {createApp,projectCreator,projectReader} from '../server/app.mjs';
import {createImportedProjectList,createProjectPreview,previewBytesLimit} from '../server/project-preview.mjs';
import {createWorkspaceAccess} from '../server/workspace-read.mjs';
import {createFleetCustomerSettings} from '../server/fleet-customer-settings.mjs';

const origin='https://app.stunnenberg.nl';
const prefix='/api/internal/project-connector/';
const token='9'.repeat(64);
const request=(path,{secret=token,body,preview=false,fleet=false,signal}={})=>new Request(origin+prefix+path,{
 signal,
 method:body?'POST':'GET',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json',...(preview?{'X-Projects-Preview':'1'}:{}),...(fleet?{'X-Projects-Fleet':'1'}:{})},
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

test('vehicle project folders use the selected fleet customer and require an updated connector',async()=>{
 const root=await mkdtemp(join(tmpdir(),'werkportaal-fleet-'));
 const parts=['• Wagenparken','Bliq Mobility','Orona','600007_Proef'];
 const path='P:\\Projects\\'+parts.join('\\');
 const config={origin,supabase:'https://example.supabase.co',secure:true,publicKey:'test',workerEnv:{},projectsConnectorToken:token};
 const session={user:{id:'owner',email:'arnoud@stunnenberg.nl'},setCookies:[]};
 const app=createApp(config,{auth:{async handle(){return null;},async authenticate(){return session;}}});
 const setup=location=>app(new Request(origin+'/api/orders/projects/setup',{
  method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({path:location})
 }));
 try{
  assert.equal((await setup(path.replace('Orona','Hommerson'))).status,400);
  assert.equal((await setup(path.replace('Orona','..'))).status,400);
  const oldConnector=new AbortController();
  const oldPoll=app(request('next',{signal:oldConnector.signal}));
  const unavailable=await setup(path);
  assert.equal(unavailable.status,503);
  assert.match((await unavailable.json()).error,/Werk de Windows-koppeling/);
  oldConnector.abort();
  assert.equal((await oldPoll).status,204);
  const orderDir=join(root,...parts);
  await mkdir(join(orderDir,'ontwerp'),{recursive:true});
  const original=join(orderDir,'ontwerp','bestaand.pdf');
  await writeFile(original,'bestaande inhoud');
  const poll=app(request('next',{fleet:true}));
  const pending=setup(path);
  const job=await (await poll).json();
  assert.deepEqual(job.parts,parts);
  await projectCreator(root)(job.parts);
  await app(request('result',{body:{id:job.id,result:{ok:true}}}));
  assert.deepEqual(await (await pending).json(),{ready:true});
  assert.deepEqual((await readdir(orderDir)).sort(),['aangeleverd',"foto's",'ontwerp','proeven'].sort());
  assert.equal(await readFile(original,'utf8'),'bestaande inhoud');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('the project form offers only the selected fleet customers and generates both order routes',async()=>{
 const events={};
 const context=createContext({document:{addEventListener:(name,handler)=>{events[name]=handler;}},db:{}});
 for(const name of ['project-fleets','montage-vehicle','order-projects']){
  runInContext(await readFile(new URL('../web/'+name+'.js',import.meta.url),'utf8'),context);
 }
 runInContext(`const esc=String;
  const header={orderNumber:600007,client:'Factuurklant',createdAt:'2026-12-17'};
  db.orders=[{orderNumber:'600007',type:'voertuigbelettering'}];`,context);
 const evaluate=expression=>runInContext(expression,context);
 assert.equal(evaluate('OrderProjects.vehicleOrder(header)'),false);
 assert.equal(evaluate("OrderProjects.vehicleOrder({...header,client:'Bliq Mobility'})"),true);
 assert.equal(evaluate("ProjectFleets.allowsOrder('Orona B.V.','Bliq Mobility','Orona')"),true);
 assert.equal(evaluate("ProjectFleets.allowsOrder('Orona B.V.','Bliq Mobility','Belfor')"),false);
 assert.equal(evaluate("ProjectFleets.allowsOrder('Bliq Mobility','van Leer Mobility','Hommerson')"),false);
 assert.equal(evaluate("ProjectFleets.allowsOrder('ICT Concept','Bliq Mobility','ICT Conceet')"),true);
 assert.equal(evaluate("OrderProjects.vehicleOrder(header,[{type:'anders'}])"),false);
 assert.match(evaluate('OrderProjects.fleetFields(header)'),/Wagenparkbeheerder/);
 const customer={disabled:true};
 const manager={name:'fleetManager',value:'Bliq Mobility',form:{id:'order-projects-form',elements:{namedItem:()=>customer}}};
 events.change({target:manager});
 assert.equal(customer.disabled,false);
 assert.match(customer.innerHTML,/Orona/);
 assert.doesNotMatch(customer.innerHTML,/Hommerson/);
 manager.value='van Leer Mobility';
 events.change({target:manager});
 assert.match(customer.innerHTML,/Hommerson/);
 assert.doesNotMatch(customer.innerHTML,/Orona/);
 assert.throws(()=>evaluate("OrderProjects.fleetSelection({fleetManager:'van Leer Mobility',fleetCustomer:'Orona'})"),/klant van die beheerder/);
 const saved=evaluate("OrderProjects.generated(header,'Proef order',{manager:'van Leer Mobility',customer:'Impact Personeel'})");
 assert.equal(saved.locations.design,'P:\\Projects\\• Wagenparken\\van Leer Mobility\\Impact Personeel\\600007_Proef_order\\ontwerp');
 context.saved=saved;
 assert.match(evaluate("OrderProjects.fleetFields({...header,client:'van Leer Mobility',workflowHistory:[saved]})"),/value="Impact Personeel" selected/);
 assert.equal(evaluate("OrderProjects.generated(header,'Proef order').root"),'P:\\Projects\\• 2026\\Factuurklant\\• 600\\600007_Proef_order');
});

test('Relatiegegevens can create and link a single make-and-model folder',async t=>{
 const root=await mkdtemp(join(tmpdir(),'werkportaal-relation-vehicles-'));
 const config={origin,supabase:'https://example.supabase.co',secure:true,publicKey:'test',workerEnv:{},projectsDir:root};
 const session={user:{id:'owner',email:'arnoud@stunnenberg.nl'},accessToken:'owner-token',setCookies:[]};
 const app=createApp(config,{auth:{async handle(){return null;},async authenticate(){return session;}}});
 const url=origin+'/api/directory/vehicles?relation=123';
 const send=(body,target=url)=>app(new Request(target,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}));
 const selection={manager:'Bliq Mobility',customer:'Orona',make:'Peuget',model:'Expert'};
 const expected=['• Wagenparken','Bliq Mobility','Orona','Peuget Expert'];
 const path='P:\\Projects\\'+expected.join('\\');
 const id='81f683ad-26c2-4972-abe1-2aae17dffc3a';
 let stored;
 t.mock.method(globalThis,'fetch',async(address,options)=>{
  assert.equal(options.headers.Authorization,'Bearer owner-token');
  const body=JSON.parse(options.body);
  assert.equal(body.p_relation,123);
  if(address.pathname.endsWith('/portal_read_fleet_vehicles'))return Response.json(stored?[stored]:[]);
  assert.equal(address.pathname,'/rest/v1/rpc/portal_save_fleet_vehicle');
  stored={...body.p_vehicle,id,revision:1};
  return Response.json(stored);
 });
 try{
  assert.deepEqual(await (await app(new Request(url))).json(),[]);
  const withoutRelation=url.split('?')[0];
  assert.equal((await app(new Request(withoutRelation))).status,400);
  assert.equal((await send({...selection,action:'save',plate:'AB-12-CD'},withoutRelation)).status,400);
  const initial=await send({...selection,action:'create-folder'},withoutRelation);
  assert.deepEqual(await initial.json(),{path});
  assert.deepEqual(await readdir(join(root,...expected)),[]);
  const document=join(root,...expected,'bestaand.txt');
  await writeFile(document,'bestaande inhoud');
  assert.equal((await send({...selection,action:'create-folder'})).status,200);
  assert.equal(await readFile(document,'utf8'),'bestaande inhoud');
  assert.equal((await send({...selection,action:'create-folder',customer:'Hommerson'})).status,422);
  assert.equal((await send({...selection,action:'save',plate:'AB-12-CD',path:path.replace('Expert','onbekend')})).status,404);
  assert.equal((await send({...selection,action:'save',plate:'AB-12-CD',path:path.replace('Orona','..')})).status,422);
  const result=await send({...selection,action:'save',plate:'AB-12-CD',year:'2025',path});
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{...selection,plate:'AB12CD',year:'2025',path,id,revision:1});
  assert.deepEqual(await (await app(new Request(url))).json(),[stored]);
  session.user.email='ander@example.test';
  assert.equal((await app(new Request(url))).status,403);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('order-line folders are verified on P: before atomic conversion and before changing a line',async()=>{
 const session={user:{email:'arnoud@stunnenberg.nl'},accessToken:'owner-token'};
 const first='P:\\Projects\\• Wagenparken\\Bliq Mobility\\Orona\\Peugeot Expert';
 const second=first.replace('Peugeot Expert','Ford Transit');
 const selection=[{sourceId:'R1',unit:1,path:first},{sourceId:'R1',unit:2,path:second}];
 const pending={sourceKey:'request:R1',expected:{lines:{R1:1}},values:{vehicleFolders:selection,splitVehicles:true}};
 const read=[],calls=[];
 const handler=createWorkspaceAccess({supabase:'https://example.supabase.co',publicKey:'test'},async(url,request)=>{
  const body=JSON.parse(request.body);
  calls.push({path:url.pathname,body});
  if(url.pathname.endsWith('/portal_save_order_line_vehicle_folder'))return Response.json({kind:'orders',id:body.p_id,revision:3,data:{vehicleFolderPath:body.p_path}});
  return Response.json({ok:true,header:{orderNumber:'600007'},records:[]});
 },{async readFolder(parts,options){
  assert.equal(options.countOnly,true);
  read.push(parts.at(-1));
  if(parts.at(-1)==='Onbekend')throw Object.assign(Error(),{code:'ENOENT'});
  return {fileCount:0};
 }});
 const send=(route,body,actor=session)=>handler(new Request(origin+'/api/cloud/'+route,{
  method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)
 }),actor);
 assert.equal((await send('create-order',pending)).status,200);
 assert.equal(calls.at(-1).path,'/rest/v1/rpc/portal_create_order_with_vehicle_folders');
 assert.deepEqual(calls.at(-1).body.p_folders,selection);
 assert.deepEqual(calls.at(-1).body.p_values,{splitVehicles:true});
 assert.deepEqual(read,['Peugeot Expert','Ford Transit']);
 assert.equal((await send('create-order',{...pending,values:{vehicleFolders:[selection[0],selection[0]]}})).status,422);
 assert.equal((await send('order-line-vehicle-folder',{id:'600007-1',revision:2,path:second.replace('Ford Transit','Onbekend')})).status,422);
 assert.equal((await send('order-line-vehicle-folder',{id:'600007-1',revision:2,path:second+'\\Extra'})).status,422);
 assert.equal(calls.length,1);
 assert.equal((await send('order-line-vehicle-folder',{id:'600007-1',revision:2,path:second})).status,200);
 assert.deepEqual(calls.at(-1).body,{p_id:'600007-1',p_revision:2,p_path:second});
 assert.equal((await send('create-order',{...pending,values:{splitVehicles:true}})).status,200);
 assert.equal(calls.at(-1).path,'/rest/v1/rpc/portal_create_owner_order');
 assert.equal((await send('order-line-vehicle-folder',{id:'600007-1',revision:2,path:second},{...session,user:{email:'other@example.com'}})).status,403);
});

test('fleet settings use the verified relationship and an existing P: customer folder',async()=>{
 const session={user:{email:'arnoud@stunnenberg.nl'},accessToken:'owner-token'};
 const calls=[],checks=[];
 const handler=createFleetCustomerSettings({origin,supabase:'https://example.supabase.co',publicKey:'test'},{
  async loadRelation(number){return number===123?{name:'Orona B.V.'}:null;},
  async readFolder(parts,options){
   assert.equal(options.countOnly,true);checks.push(parts);
   if(parts.at(-1)!=='Orona')throw Object.assign(Error(),{code:'ENOENT'});
  },
  async fetcher(url,options){calls.push([url.pathname,JSON.parse(options.body)]);return Response.json({number:123,revision:calls.length});}
 });
 const send=(data,user=session)=>handler(new Request(origin+'/api/directory/fleet-settings',{
  method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)
 }),user);
 const setting={number:123,enabled:true,manager:'Bliq Mobility',folder:'Orona',revision:0,relationName:'Forged name'};
 assert.equal((await send(setting)).status,200);
 assert.deepEqual(checks,[['• Wagenparken','Bliq Mobility','Orona']]);
 assert.deepEqual(calls[0],['/rest/v1/rpc/portal_save_fleet_customer_settings',{
  p_number:123,p_name:'Orona B.V.',p_enabled:true,p_manager:'Bliq Mobility',p_folder:'Orona',p_revision:0
 }]);
 assert.equal((await send({...setting,folder:'Onbekend'})).status,422);
 assert.equal((await send({...setting,folder:'..\\Orona'})).status,422);
 assert.equal((await send({...setting,number:456})).status,422);
 assert.equal((await send(setting,{...session,user:{email:'other@example.com'}})).status,403);
 assert.equal(calls.length,1);
 assert.equal((await send({...setting,enabled:false,revision:1})).status,200);
 assert.equal(calls.at(-1)[1].p_enabled,false);
 assert.equal(checks.length,2);
});

test('a saved fleet relationship controls both the selected customer and the manager portfolio',async()=>{
 const {default:fleets}=await import('../web/project-fleets.js');
 try{
  fleets.setSettings([{number:777,relationName:'Nieuwe relatie',enabled:true,manager:'Bliq Mobility',folder:'Nieuwe klantmap'}]);
  assert.equal(fleets.allowsOrder('Nieuwe relatie','Bliq Mobility','Nieuwe klantmap',777),true);
  assert.equal(fleets.allowsOrder('Nieuwe relatie','Bliq Mobility','Nieuwe klantmap',778),false);
  assert.equal(fleets.allowsOrder('Bliq Mobility','Bliq Mobility','Nieuwe klantmap',6965),true);
  assert.equal(fleets.allowsOrder('van Leer Mobility','Bliq Mobility','Nieuwe klantmap',6966),false);
  fleets.setSettings([{number:888,relationName:'Orona B.V.',enabled:false,manager:'Bliq Mobility',folder:'Orona'}]);
  assert.equal(fleets.allowsOrder('Orona B.V.','Bliq Mobility','Orona',888),false);
  assert.equal(fleets.allowsOrder('Bliq Mobility','Bliq Mobility','Orona',6965),false);
 }finally{fleets.setSettings([]);}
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
