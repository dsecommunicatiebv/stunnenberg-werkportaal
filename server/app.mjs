import {realpath,opendir,mkdir,lstat} from 'node:fs/promises';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {createLogisticsStore} from './logistics-store.mjs';
import {createSupplierAccess} from './supplier-access.mjs';
import {createRosterStore} from './roster-store.mjs';
import {createPersonnelAccessStore} from './personnel-access-store.mjs';
import {createOrderArchive} from './order-archive.mjs';
import {createImportedOrderLookup} from './imported-order-lookup.mjs';
import {createPlanningAccess} from './planning-access.mjs';
import {createWorkspaceAccess} from './workspace-read.mjs';
import {createAccessInvoiceLookup} from './access-invoice-source.mjs';
import {createAccessOrderEdits} from './access-order-edits.mjs';
import {withCentralInvoiceBilling} from './customer-directory.mjs';
import {createWorkInvoiceApi} from './work-invoices.mjs';
import {createProjectConnector} from './project-connector.mjs';
import {createFleetVehicles} from './fleet-vehicles.mjs';
import {createFleetCustomerSettings} from './fleet-customer-settings.mjs';
import {createLeaseCompanies} from './lease-companies.mjs';
import {createImportedProjectList,createProjectPreview,projectPreviewReader} from './project-preview.mjs';
import {createProductionCompletionMail} from './production-completion-mail.mjs';
import {createQuoteTestMail} from './quote-test-mail.mjs';
import {createWorker,orderProjectSubfolders} from '../worker/index.mjs';
const proboRelationNumber=5475;
const json=(error,status)=>new Response(JSON.stringify({error}),{status,headers:{'Content-Type':'application/json'}});
const page=body=>new Response('<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Stunnenberg werkportaal</title><style>body{font:18px system-ui;margin:3rem auto;max-width:40rem;padding:1rem;background:#f6f6f3}a,button{display:inline-block;padding:1rem;background:#ffcc00;color:black;border:0;border-radius:8px;font:inherit}h1{font-size:2rem}</style><h1>Stunnenberg werkportaal</h1>'+body+'</html>',{headers:{'Content-Type':'text/html; charset=utf-8'}});
export function projectReader(directory){
 if(!directory)return undefined;
 return async (parts,{countOnly=false}={})=>{
  const root=await realpath(directory),path=await realpath(resolve(root,...parts)),rel=relative(root,path);
  if((!rel&&parts.length)||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Object.assign(Error('Map niet gevonden'),{code:'ENOENT'});
  const entries=[];
  let truncated=false,fileCount=0;
  for await(const row of await opendir(path)){
   if(!row.isDirectory()&&!row.isFile())continue;
   if(row.isFile())fileCount++;
   if(countOnly)continue;
   if(entries.length===500)truncated=true;
   else entries.push({name:row.name,directory:row.isDirectory()});
  }
  if(countOnly)return {fileCount,fileCountExact:true};
  entries.sort((a,b)=>Number(b.directory)-Number(a.directory)||a.name.localeCompare(b.name,'nl'));
  return {entries,truncated,fileCount,fileCountExact:true};
 };
}
export function projectCreator(directory){
 if(!directory)return undefined;
 return async (parts,{vehicleOnly=false}={})=>{
  const root=await realpath(directory);
  let current=root;
  async function directoryAt(parent,part){
   const path=resolve(parent,part),rel=relative(root,path);
   if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Error('Ongeldige projectlocatie');
   try{await mkdir(path);}catch(error){if(error.code!=='EEXIST')throw error;}
   if(!(await lstat(path)).isDirectory())throw Error('De projectlocatie is geen map.');
   return path;
  }
  for(const part of parts)current=await directoryAt(current,part);
  if(!vehicleOnly)for(const folder of orderProjectSubfolders)await directoryAt(current,folder);
 };
}
export function createApp(config,{auth,assets={},data={},worker}={}){
 const projects=createProjectConnector(config.projectsConnectorToken);
 const readProjectFolder=projectReader(config.projectsDir)??projects?.read;
 const createProjectFolder=projectCreator(config.projectsDir);
 worker??=createWorker(assets,{...data,
  projectFolders:readProjectFolder,
  createProjectFolders:createProjectFolder??projects?.create
 });
 const fleetVehicles=createFleetVehicles(config,{readFolder:readProjectFolder,
  createFolder:createProjectFolder?parts=>createProjectFolder(parts,{vehicleOnly:true}):projects?.createVehicle});
 async function loadRelation(number,session){
  const headers={'oai-authenticated-user-id':session.user.id,'oai-authenticated-user-email':session.user.email.toLowerCase()};
  const result=await worker.fetch(new Request(new URL('/api/directory/customer?number='+number,config.origin),{headers}),config.workerEnv);
  return result.ok?(await result.json()).customer:null;
 }
 const fleetSettings=createFleetCustomerSettings(config,{readFolder:readProjectFolder,loadRelation});
 const leaseCompanies=createLeaseCompanies(config,{loadRelation});
 const supplierAccess=createSupplierAccess(config,data);
 const rosterStore=config.rosterAccessGatewayKey?createRosterStore(config):null;
 const personnelAccess=config.personnelAccessGatewayKey?createPersonnelAccessStore(config):null;
 const orderArchive=createOrderArchive(config);
 const importedOrderLookup=createImportedOrderLookup(config);
 const invoiceLookup=createAccessInvoiceLookup(orderArchive,importedOrderLookup.findMany);
 const findImportedOrder=importedOrderLookup.find;
 const orderEdits=createAccessOrderEdits(config,findImportedOrder);
 const workInvoices=createWorkInvoiceApi(config,{lookup:invoiceLookup,orderEdits,async loadCustomer(number,session){
  const request=new Request(new URL('/api/directory/customer?number='+number,config.origin),{
   headers:{'oai-authenticated-user-id':session.user.id,'oai-authenticated-user-email':session.user.email.toLowerCase()}
  });
  const response=await worker.fetch(request,config.workerEnv);
  if(!response.ok)return null;
  return (await withCentralInvoiceBilling(config,response,session.accessToken)).json();
 }});
 const workspaceAccess=createWorkspaceAccess(config,undefined,{readFolder:readProjectFolder});
 const projectPreview=createProjectPreview({readFile:projectPreviewReader(config.projectsDir)??projects?.preview,
  workspaceAccess,findOrder:findImportedOrder});
 const importedProjectList=createImportedProjectList({readFolder:readProjectFolder,findOrder:findImportedOrder});
 const quoteTestMail=createQuoteTestMail(config.quoteTestMail);
 const productionCompletionMail=createProductionCompletionMail(config);
 const planningAccess=createPlanningAccess(config,fetch,invoiceLookup);
 const workerEnv={...config.workerEnv,LOGISTICS_STORE:createLogisticsStore(config)};
 return async request=>{
  let result,cookies=[];
  try{
   const url=new URL(request.url);
   if(url.pathname==='/healthz'){
    const release=process.env.RENDER_GIT_COMMIT;
    result=new Response('ok',{headers:{
     'X-Werkportaal-Orderbron':'supabase-import-v1',
     ...(/^[a-f0-9]{40}$/.test(release||'')?{'X-Werkportaal-Release':release}:{})
    }});
   }
   else if(url.origin!==config.origin)result=json('Ongeldige host.',400);
   else if(url.pathname.startsWith('/api/internal/project-connector/'))result=projects?
    await projects.handle(request):json('De Windows-koppeling is nog niet ingesteld.',503);
   else if(!['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'].includes(request.method))result=json('Verkeerde methode.',405);
   else if(!['GET','HEAD','OPTIONS'].includes(request.method)&&request.headers.get('origin')!==config.origin)result=json('Niet toegestaan.',403);
   else if(url.pathname==='/login'&&request.method==='GET'){
    const to=url.searchParams.get('returnTo')||'/';
    result=page('<p>Meld u aan met uw toegelaten Microsoft-account.</p><a href="/auth/login?returnTo='+encodeURIComponent(to)+'">Aanmelden met Microsoft</a>');
   }else{
    const handled=await auth.handle(request);
    if(handled){result=handled.response;cookies=handled.setCookies;}
    else{
     const session=await auth.authenticate(request);cookies=session.setCookies;
     if(!session.user)result=url.pathname.startsWith('/api/')?json('Aanmelding vereist.',401):new Response(null,{status:303,headers:{Location:'/login?returnTo='+encodeURIComponent(url.pathname+url.search)}});
     else if(url.pathname==='/api/orders/projects/preview')result=await projectPreview(request,session);
     else if(url.pathname==='/api/orders/projects/imported')result=await importedProjectList(request,session);
     else if(url.pathname==='/api/directory/vehicles')result=await fleetVehicles(request,session);
     else if(url.pathname==='/api/directory/fleet-settings')result=await fleetSettings(request,session);
     else if(url.pathname==='/api/directory/lease-companies')result=await leaseCompanies(request,session);
     else if(url.pathname==='/api/orders/archive/edits')result=await orderEdits.handle(request,session);
     else if(url.pathname==='/api/orders/lookup')result=await importedOrderLookup.handle(request,session);
     else if(url.pathname==='/api/production-completion-mail')result=await productionCompletionMail(request,session);
     else if(url.pathname==='/api/quote-test-mail')result=await quoteTestMail(request,session);
     else if(url.pathname==='/api/work-invoices')result=await workInvoices(request,session);
     else if(url.pathname==='/api/quote-document-number'&&request.method==='POST'){
      const input=await request.json().catch(()=>null);
      if(typeof input?.id!=='string'||input.id.length<1||input.id.length>150)result=json('Offerte ontbreekt.',400);
      else{
       const response=await fetch(config.supabase+'/rest/v1/rpc/portal_reserve_quote_document',{
        method:'POST',headers:{apikey:config.publicKey,Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},
        body:JSON.stringify({p_id:input.id}),signal:AbortSignal.timeout(12000)
       });
       const value=await response.json();
       result=response.ok?Response.json(value):json(value.code==='22023'?value.message:'Het centrale offertenummer kon niet worden toegekend.',response.status);
      }
     }
     else if(url.pathname==='/api/purchase/supplier-access')result=await supplierAccess.handle(request,session.user,session.accessToken);
     else if(url.pathname==='/account')result=page('<p>U bent aangemeld.</p><form action="/auth/logout" method="post"><button>Uitloggen</button></form><p><a href="/">Terug naar het portaal</a></p>');
     else{
      const headers=new Headers(request.headers);
      for(const key of [...headers.keys()])if(/^(oai-authenticated-|x-ms-client-|x-forwarded-|forwarded$|authorization$)/i.test(key))headers.delete(key);
      headers.set('oai-authenticated-user-id',session.user.id);headers.set('oai-authenticated-user-email',session.user.email.toLowerCase());
      const requestEnv={...workerEnv};
      if(url.pathname.startsWith('/api/probo/'))
       requestEnv.LOAD_PROBO_TOKEN=()=>supplierAccess.readApiToken(proboRelationNumber,session.user,session.accessToken);
      if(url.pathname==='/api/orders/archive')requestEnv.READ_ORDER_ARCHIVE=(kind,archiveRequest)=>orderArchive(kind,archiveRequest,session.accessToken);
      if(rosterStore)requestEnv.LOAD_CENTRAL_ROSTERS=()=>rosterStore(session.user,session.accessToken);
      if(personnelAccess&&(url.pathname.startsWith('/api/personnel/')||
        ['/api/logistics/proposals','/api/logistics/priority'].includes(url.pathname)))
       requestEnv.CALL_PERSONNEL_ACCESS=(...args)=>personnelAccess(session.user,session.accessToken,...args);
      result=await workspaceAccess(request,session)??await planningAccess(request,session)??await worker.fetch(new Request(request,{headers}),requestEnv);
      if(request.method==='GET'&&url.pathname==='/api/directory/customer'&&
        session.user.email.toLowerCase()==='arnoud@stunnenberg.nl'){
        result=await withCentralInvoiceBilling(config,result,session.accessToken);
      }
     }
    }
   }
  }catch{result=json('De server kan de aanvraag tijdelijk niet verwerken.',503);}
  const headers=new Headers(result.headers);headers.set('Cache-Control','private, no-store');headers.set('X-Content-Type-Options','nosniff');headers.set('X-Frame-Options','SAMEORIGIN');headers.set('Referrer-Policy','same-origin');if(config.secure)headers.set('Strict-Transport-Security','max-age=31536000');for(const cookie of cookies)headers.append('Set-Cookie',cookie);
  return new Response(result.body,{status:result.status,headers});
 };
}
