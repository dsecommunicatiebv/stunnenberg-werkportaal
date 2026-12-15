import {randomUUID,timingSafeEqual} from 'node:crypto';
import {projectFolderParts} from '../worker/index.mjs';

const prefix='/api/internal/project-connector/';
const headers={'Cache-Control':'no-store'};
const validId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createProjectConnector(token,{pollMs=8000,requestMs=18000}={}){
 if(!token)return null;
 const secret=Buffer.from(token);
 const jobs=new Map(),polls=new Set();
 let lastSeen=0;
 const reply=(value,status=200)=>Response.json(value,{status,headers});
 const noJob=()=>new Response(null,{status:204,headers});
 const offline=()=>Object.assign(Error('De Windows-koppeling voor de P:-schijf is niet actief.'),{code:'PROJECTS_OFFLINE'});

 function authenticate(request){
  const supplied=Buffer.from(request.headers.get('authorization')?.replace(/^Bearer /,'')||'');
  return request.headers.get('authorization')?.startsWith('Bearer ')&&supplied.length===secret.length&&timingSafeEqual(supplied,secret);
 }

 function next(){
  const job=[...jobs.values()].find(item=>!item.claimed);
  if(!job)return null;
  job.claimed=true;
  return reply(job.task);
 }

 function run(action,parts,countOnly=false){
  if(Date.now()-lastSeen>pollMs*3)return Promise.reject(offline());
  if(jobs.size>=20)return Promise.reject(offline());
  const id=randomUUID();
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{jobs.delete(id);reject(offline());},requestMs);
   jobs.set(id,{task:{id,action,parts,countOnly},resolve,reject,timer,claimed:false});
   const waiter=polls.values().next().value;
   if(waiter)waiter(next());
  });
 }

 function waitForJob(signal){
  const available=next();
  if(available||signal.aborted||polls.size>=1)return available||noJob();
  return new Promise(resolve=>{
   const stopped=()=>finish(noJob());
   const timer=setTimeout(stopped,pollMs);
   const finish=response=>{
    clearTimeout(timer);
    signal.removeEventListener('abort',stopped);
    polls.delete(finish);
    resolve(response);
   };
   polls.add(finish);
   signal.addEventListener('abort',stopped,{once:true});
  });
 }

 function validatedResult(task,result){
  if(result?.ok!==true){
   const code=result?.code==='ENOENT'?'ENOENT':'PROJECTS_UNAVAILABLE';
   throw Object.assign(Error('De Windows-koppeling kon de map niet verwerken.'),{code});
  }
  if(task.action==='setup')return;
  const {entries,truncated,fileCount}=result;
  if(!Number.isSafeInteger(fileCount)||fileCount<0)throw offline();
  if(task.countOnly)return {fileCount,fileCountExact:true};
  if(typeof truncated!=='boolean'||!Array.isArray(entries)||entries.length>500||
   entries.some(entry=>typeof entry?.name!=='string'||typeof entry.directory!=='boolean'||
    !projectFolderParts('P:\\Projects\\'+entry.name)||/[\\/]/.test(entry.name)))throw offline();
  entries.sort((a,b)=>Number(b.directory)-Number(a.directory)||a.name.localeCompare(b.name,'nl'));
  return {entries,truncated,fileCount,fileCountExact:true};
 }

 async function handle(request){
  if(!authenticate(request))return reply({error:'Geen toegang tot de Windows-koppeling.'},403);
  const route=new URL(request.url).pathname.slice(prefix.length);
  if(route==='next'&&request.method==='GET'){
   lastSeen=Date.now();
   return waitForJob(request.signal);
  }
  if(route==='result'&&request.method==='POST'){
   lastSeen=Date.now();
   const payload=await request.json().catch(()=>null);
   if(!validId.test(payload?.id||''))return reply({error:'Ongeldig taaknummer.'},400);
   const job=jobs.get(payload.id);
   if(!job?.claimed)return reply({error:'De taak is verlopen.'},404);
   clearTimeout(job.timer);
   jobs.delete(payload.id);
   try{job.resolve(validatedResult(job.task,payload.result));}
   catch(reason){job.reject(reason);}
   return noJob();
  }
  return reply({error:'Onbekende koppeling.'},404);
 }

 return {handle,read:(parts,{countOnly=false}={})=>run('list',parts,countOnly),create:parts=>run('setup',parts)};
}
