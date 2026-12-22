import ProjectFleets from '../web/project-fleets.js';
import {projectFolderParts} from '../worker/index.mjs';

const root=['P:\\Projects',ProjectFleets.root].join('\\');
const managers=new Set(Object.keys(ProjectFleets.customers).map(ProjectFleets.managerKey));
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});

export function createFleetCustomerSettings(config,{readFolder,loadRelation,fetcher=(...args)=>fetch(...args)}){
 return async (request,session)=>{
  if(session.user?.email?.toLowerCase()!=='arnoud@stunnenberg.nl'||!session.accessToken)return reply({error:'Alleen de interne beheerder kan wagenparkklanten beheren.'},403);
  if(!['GET','POST'].includes(request.method))return reply({error:'Ongeldige aanvraag.'},405);
  try{
   let name='portal_read_fleet_customer_settings',args={};
   if(request.method==='POST'){
    if(request.headers.get('origin')!==config.origin||!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Ongeldige aanvraag.'},403);
    const raw=await request.text();
    if(raw.length>4096)return reply({error:'De aanvraag is te groot.'},413);
    let data;try{data=JSON.parse(raw);}catch{return reply({error:'Ongeldige wagenparkgegevens.'},400);}
    const {number,enabled,manager,folder,revision}=data??{};
    if(!Number.isSafeInteger(number)||number<1||typeof enabled!=='boolean'||typeof manager!=='string'||typeof folder!=='string'||
     !Number.isInteger(revision)||revision<0)return reply({error:'Controleer de wagenparkgegevens.'},422);
    const relation=await loadRelation(number,session);
    if(!relation?.name||managers.has(ProjectFleets.managerKey(relation.name)))return reply({error:'Kies een geldige klantrelatie.'},422);
    const parts=projectFolderParts([root,manager,folder].join('\\'));
    if((enabled||manager||folder)&&(!parts||parts.length!==3||!managers.has(ProjectFleets.managerKey(manager)))){
     return reply({error:'Kies een bestaande klantmap bij de wagenparkbeheerder.'},422);
    }
    if(enabled){
     if(!readFolder)return reply({error:'De verbinding met P: is niet beschikbaar.'},503);
     try{await readFolder(parts,{countOnly:true});}
     catch(error){return error.code==='ENOENT'?reply({error:'De gekozen klantmap bestaat niet op P:.'},422):reply({error:'De klantmap op P: kon niet worden gecontroleerd.'},503);}
    }
    name='portal_save_fleet_customer_settings';
    args={p_number:number,p_name:relation.name,p_enabled:enabled,p_manager:manager,p_folder:folder,p_revision:revision};
   }
   const response=await fetcher(new URL('/rest/v1/rpc/'+name,config.supabase),{
    method:'POST',headers:{apikey:config.publicKey,Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},
    body:JSON.stringify(args),signal:AbortSignal.timeout(12000)
   });
   const result=await response.json();
   if(result?.code==='40001')return reply({error:'De wagenparkinstelling is gewijzigd. Open de relatie opnieuw.'},409);
   if(result?.code==='23505')return reply({error:'Deze klantmap is al bij een andere wagenparkklant ingesteld.'},409);
   if(result?.code==='22023')return reply({error:'Controleer de wagenparkgegevens.'},422);
   if(response.status===401||response.status===403||result?.code==='42501')return reply({error:'Geen toegang tot de wagenparkinstellingen.'},403);
   if(response.ok)return reply(result);
  }catch{/* Give the same response for connectivity and provider errors. */}
  return reply({error:'De wagenparkinstellingen konden niet worden verwerkt.'},503);
 };
}
