import ProjectFleets from '../web/project-fleets.js';
import {projectFolderParts} from '../worker/index.mjs';

const invalid=message=>Object.assign(Error(message),{status:422});

export async function verifyVehicleFolders(paths,readFolder){
 const folders=new Map();
 for(const path of paths){
  const parts=typeof path==='string'?projectFolderParts(path):null;
  if(!parts||parts.length!==4||parts[0]!==ProjectFleets.root||!path.startsWith('P:\\Projects\\')||/^\d{6}_/.test(parts[3])){
   throw invalid('Kies een bestaande merk-typemap binnen Wagenparken.');
  }
  folders.set(path.toLowerCase(),parts);
 }
 if(!folders.size)return;
 if(!readFolder)throw Object.assign(Error('De verbinding met P: is niet beschikbaar.'),{status:503});
 const entries=[...folders.values()];
 for(let index=0;index<entries.length;index+=4){
  await Promise.all(entries.slice(index,index+4).map(async parts=>{
   try{await readFolder(parts,{countOnly:true});}
   catch(error){
    if(error.code==='ENOENT')throw invalid('De voertuigmap '+parts.at(-1)+' bestaat niet meer op P:. Kies een andere map.');
    throw Object.assign(Error('De voertuigmap kon niet worden gecontroleerd. Controleer de P:-koppeling en probeer het opnieuw.'),{status:503});
   }
  }));
 }
}

export async function verifyOrderVehicleChoices(choices,readFolder){
 if(!Array.isArray(choices)||choices.length>1000)throw invalid('Controleer de gekozen voertuigprojectmappen.');
 const keys=new Set();
 for(const choice of choices){
  if(typeof choice?.sourceId!=='string'||!choice.sourceId||choice.sourceId.length>150||
   !Number.isInteger(choice.unit)||choice.unit<1||choice.unit>1000)throw invalid('Controleer de gekozen voertuigregels.');
  const key=JSON.stringify([choice.sourceId,choice.unit]);
  if(keys.has(key))throw invalid('Kies per voertuigregel één map.');
  keys.add(key);
 }
 await verifyVehicleFolders(choices.map(choice=>choice.path),readFolder);
}
