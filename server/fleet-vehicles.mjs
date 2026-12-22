import ProjectFleets from '../web/project-fleets.js';
import {projectFolderParts} from '../worker/index.mjs';

const root='P:\\Projects';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const text=value=>typeof value==='string'?value.trim().normalize('NFC'):'';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const invalid=message=>Object.assign(Error(message),{status:422});

function folderDetails(input){
 const manager=text(input?.manager),customer=text(input?.customer);
 const make=text(input?.make),model=text(input?.model);
 if(!ProjectFleets.includes(manager,customer))throw invalid('Kies een wagenparkbeheerder en een klant van die beheerder.');
 if(!make||!model||make.length>80||model.length>80||/[\x00-\x1f]/.test(make+model))throw invalid('Vul merk en type in.');
 return {manager,customer,make,model};
}
function vehicleDetails(input){
 const plate=text(input?.plate).toUpperCase().replace(/[- ]/g,''),year=text(input?.year);
 if(!/^[A-Z0-9]{2,12}$/.test(plate))throw invalid('Vul een geldig kenteken in.');
 if(year&&!/^(19|20)[0-9]{2}$/.test(year))throw invalid('Gebruik vier cijfers als je een bouwjaar invult.');
 return {...folderDetails(input),plate,year};
}
function folderParts(value,{manager,customer}){
 const path=text(value).replaceAll('/','\\').replace(/\\+$/,'')
  .replace(/^\\\\stun-dcfs01\\projects\$\\projects(?=\\)/i,root);
 const parts=projectFolderParts(path);
 if(!parts||parts.length<4||parts[0]?.toLowerCase()!==ProjectFleets.root.toLowerCase()||
  parts[1]?.toLowerCase()!==manager.toLowerCase()||parts[2]?.toLowerCase()!==customer.toLowerCase()){
  throw invalid('Kies een voertuigmap onder de geselecteerde wagenparkbeheerder en klant.');
 }
 return [ProjectFleets.root,manager,customer,...parts.slice(3)];
}
function folderPart(value){
 return value.replace(/[<>:"/\\|?*]+/g,'_').replace(/[. ]+$/,'');
}

export function createFleetVehicles(config,{readFolder,createFolder,fetcher=(...args)=>fetch(...args)}={}){
 const unavailable=()=>reply({error:'De centrale voertuiggegevens konden niet worden verwerkt.'},503);
 function rpc(name,args,session){
  return fetcher(new URL('/rest/v1/rpc/'+name,config.supabase),{
   method:'POST',headers:{apikey:config.publicKey,Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},
   body:JSON.stringify(args),signal:AbortSignal.timeout(12000)
  });
 }
 return async (request,session)=>{
  if(session.user?.email?.toLowerCase()!=='arnoud@stunnenberg.nl'||!session.accessToken)return reply({error:'Alleen de interne beheerder kan voertuigen beheren.'},403);
  const url=new URL(request.url),relation=Number(url.searchParams.get('relation'));
  const validRelation=Number.isSafeInteger(relation)&&relation>0;
  if(!['GET','POST'].includes(request.method))return reply({error:'Ongeldige aanvraag.'},405);
  if(request.method==='POST'&&(request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json'))){
   return reply({error:'Ongeldige aanvraag.'},403);
  }
  try{
   if(request.method==='GET'&&!validRelation)return reply({error:'Kies eerst een relatie.'},400);
   let name='portal_read_fleet_vehicles',args={p_relation:relation};
   if(request.method==='POST'){
    const raw=await request.text();
    if(raw.length>4096)return reply({error:'De aanvraag is te groot.'},413);
    let input;try{input=JSON.parse(raw);}catch{return reply({error:'Ongeldige voertuiggegevens.'},400);}
    if(input?.action==='create-folder'){
     const folder=folderDetails(input);
     const parts=folderParts([root,ProjectFleets.root,folder.manager,folder.customer,
      folderPart(folder.make+' '+folder.model)].join('\\'),folder);
     if(!createFolder)return reply({error:'De P:-schijf is niet aangesloten.'},503);
     await createFolder(parts);
     return reply({path:[root,...parts].join('\\')});
    }
    if(!validRelation)return reply({error:'Kies eerst een relatie.'},400);
    if(input?.action!=='save'||input.id!=null&&(!uuid.test(input.id)||!Number.isSafeInteger(input.revision)||input.revision<1)){
     return reply({error:'Ongeldige voertuiggegevens.'},400);
    }
    const vehicle=vehicleDetails(input);
    vehicle.path='';
    if(text(input.path)){
     const parts=folderParts(input.path,vehicle);
     if(!readFolder)return reply({error:'De P:-schijf is niet aangesloten.'},503);
     await readFolder(parts,{countOnly:true});
     vehicle.path=[root,...parts].join('\\');
    }
    name='portal_save_fleet_vehicle';
    args={...args,p_id:input.id??null,p_revision:input.revision??null,p_vehicle:vehicle};
   }
   const response=await rpc(name,args,session),data=await response.json();
   if(response.status===401||response.status===403||data?.code==='42501')return reply({error:'Geen toegang tot de voertuiggegevens.'},403);
   if(data?.code==='40001')return reply({error:'Het voertuig is intussen gewijzigd. Open de actuele gegevens opnieuw.'},409);
   if(data?.code==='23505')return reply({error:'Dit kenteken staat al bij deze relatie.'},409);
   if(data?.code==='22023')return reply({error:'Controleer de voertuiggegevens en de maplocatie.'},422);
   return response.ok?reply(data):unavailable();
  }catch(error){
   if(error.status===422)return reply({error:error.message},422);
   if(error.code==='ENOENT')return reply({error:'De opgegeven map op P: bestaat niet.'},404);
   if(['PROJECTS_OFFLINE','PROJECTS_FLEET_UPDATE'].includes(error.code))return reply({error:error.message},503);
   if(error.code==='PROJECTS_UNAVAILABLE')return reply({error:'De Windows-koppeling kon de voertuigmap niet verwerken.'},503);
   return unavailable();
  }
 };
}
