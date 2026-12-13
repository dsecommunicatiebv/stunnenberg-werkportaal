// Owner-private prototype. Demo identity is never an authentication or server permission.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clientMode=false;
const MontageMobile=(()=>{
 const key='dse-prototype-v1',crew=['Berry','Jeffrey','John','Thom'];
 const roles={montage:'Montage',studio:'Studio',logistiek:'Logistiek',kantoor:'Kantoor',beheer:'Beheer'};
 const profiles=[...crew.map(name=>({id:name,name,roles:['montage'],start:'montage'})),{id:'Jennifer',name:'Jennifer',roles:['studio','logistiek'],start:'studio'},{id:'Luc',name:'Luc',roles:['studio','logistiek'],start:'logistiek'},{id:'kantoor',name:'Kantoor (demoprofiel)',roles:['kantoor'],start:'kantoor'},{id:'beheer',name:'Beheer (demoprofiel)',roles:Object.keys(roles),start:'beheer'}];
 function read(){const raw=localStorage.getItem(key);if(!raw)return {requests:[],orders:[]};let data;try{data=JSON.parse(raw);}catch{throw Error('De opgeslagen appgegevens zijn niet leesbaar. Er is niets overschreven.');}if(!data||typeof data!=='object'||!Array.isArray(data.requests))throw Error('De opgeslagen appgegevens zijn ongeldig.');return typeof LegacyExamples==='undefined'?data:LegacyExamples.clean(data);}
 const write=data=>localStorage.setItem(key,JSON.stringify(data));
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const time=()=>new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
 const number=p=>p.orderNumber?String(p.orderNumber):String(p.order||p.id||'').split('-')[0];
 const route=p=>['drukwerk','drij'].includes(String(p.route||'').toLowerCase())?'drukwerk':'belettering';
 const jobs=(data,date,person='')=>(data.plan||[]).filter(p=>p.dept==='Montage'&&p.date===date&&(!person||(p.people||[]).includes(person))).sort((a,b)=>(a.start||'99:99').localeCompare(b.start||'99:99')||(a.sort||0)-(b.sort||0));
 function localOrders(data,n){
  const all=(data.plan||[]).filter(p=>number(p)===n);
  const orders=(data.orders||[]).filter(o=>number(o)===n);
  const routes=new Set([...all,...orders].map(route));
  return [...routes].map(r=>{
   const activities=all.filter(p=>route(p)===r);
   const orderLines=orders.filter(o=>route(o)===r);
   const task=activities[0],line=orderLines[0];
   const taskLine=p=>String(p.sourceLineId||p.order||'');
   const ids=new Set([...orderLines.map(o=>String(o.id)),...activities.map(taskLine)]);
   return {
    key:'demo:'+r+':'+n,number:n,route:r,demo:true,activities,
    client:task?.client||line?.client||'Voorbeeldorder',
    description:line?.orderTitle||line?.generalDescription||task?.orderTitle||task?.generalDescription||task?.orderDescription||task?.subject||line?.subject||'',
    lines:[...ids].sort((a,b)=>a.localeCompare(b,'nl',{numeric:true})).map(id=>{
     const o=orderLines.find(o=>String(o.id)===id),p=activities.find(p=>taskLine(p)===id);
     return {id,subject:o?.subject||p?.subject||'',qty:o?.qty??'',format:o?.format||'',material:o?.material||''};
    })
   };
  });
 }
 const testKey=date=>'dse-montage-testklussen-v1:'+date;
 function testData(date){
  const stored=localStorage.getItem(testKey(date));
  const state=stored?JSON.parse(stored):{orders:[],plan:[]};
  const examples=[
   ['TESTM01','Gevelletters monteren','08:30',2,['Berry','Thom'],'Controleer de uitlijning van de gevelletters.'],
   ['TESTM02','Raamfolie aanbrengen','10:30',1.5,['Jeffrey'],'Controleer de aansluiting bij de deur.'],
   ['TESTM03','Borden monteren in de werkplaats','13:15',1,['John'],'Controleer de montagepunten vóór afmelding.'],
   ['TESTM04','Voertuigbelettering · bestelbus','14:15',1.5,['Berry','Jeffrey','John','Thom'],'Vul de ontbrekende voertuiggegevens aan bij de afmelding.'],
   ['TESTM04','Voertuigbelettering · tweede bestelbus','15:30',1,['Berry','Thom'],'Vul de voertuiggegevens voor deze bestelbus in.',2]
  ];
  const existing=new Set(state.plan.map(task=>task.id));
  state.plan.push(...examples.map(([number,subject,start,hours,people,instructions,line=1])=>({
   id:number+(line===1?'':'-'+line)+':'+date,orderNumber:number,order:number+'-'+line,subject,start,hours,people,instructions,
   executionMode:number==='TESTM03'?'werkplaats':'locatie',workCode:number==='TESTM03'?'workshop':'location',
   route:'Belettering',dept:'Montage',client:'Voorbeeldklant',action:subject,date,testOrder:true,worked:0,done:false,logs:[],
   ...(number==='TESTM04'?{type:'voertuigbelettering',vehicleData:{merk:'Ford',type:'Transit Custom'}}:{})
  })).filter(task=>!existing.has(task.id)));
  for(const task of state.plan){
   if(task.orderNumber==='TESTM04'){
    task.client='Jansen Recycling BV en Zoon';
    task.orderDescription='Wagenpark beletteren';
   }
  }
  return state;
 }
 const saveTestData=(date,data)=>localStorage.setItem(testKey(date),JSON.stringify(data));
 function hours(value){const s=String(value??'').trim();if(!/^\d+(?:[.,]\d{1,2})?$/.test(s))throw Error('Vul de gewerkte uren in, bijvoorbeeld 1,5.');const n=Number(s.replace(',','.'));if(!Number.isFinite(n)||n<0||n>24)throw Error('Vul 0 tot en met 24 gewerkte uren in.');return n;}
 const reportKey=(p,person)=>String(p.id)+':'+p.date+':'+person;
 function linkedLine(task,orders){
  const id=String(task.sourceLineId||task.order||'');
  return (orders||[]).find(line=>String(line.id)===id&&number(line)===number(task)&&route(line)===route(task));
 }
 function vehicleFields(task,line){
  return MontageVehicle.vehicleDetails([task,line].filter(Boolean));
 }
 function vehicleReport(task,line,values,status){
  const fields=vehicleFields(task,line);
  if(!fields)return null;
  const {vehicleKeys,vehicleValue}=MontageVehicle;
  const vehicle=Object.fromEntries(vehicleKeys.map((key,index)=>[
   key,vehicleValue(values?.[key]??fields[index+1])
  ]));
  vehicle.kenteken=vehicle.kenteken.toUpperCase();
  vehicle.chassisnummer=vehicle.chassisnummer.toUpperCase();
  if(Object.values(vehicle).some(value=>value.length>120))throw Error('Voertuigvelden mogen maximaal 120 tekens bevatten.');
  if(status==='ready'&&(!vehicle.merk||!vehicle.type||!(vehicle.kenteken||vehicle.chassisnummer)))
   throw Error('Vul merk, type en kenteken of chassisnummer in om de montage af te melden.');
  if(fields[0])vehicle.voertuigid=fields[0];
  return vehicle;
 }
 function applyReport(data,id,person,values,vehicleLine){
  const task=data.plan?.find(p=>String(p.id)===String(id)&&p.dept==='Montage');
  if(!task)throw Error('De montageklus bestaat niet meer. Open de planning opnieuw.');
  if(!crew.includes(person))throw Error('Kies de monteur die deze registratie doet.');
  const worked=hours(values.hours),{status}=values;
  if(!['open','ready','rest'].includes(status))throw Error('Kies de status van de montage.');
  const rest=String(values.rest||'').trim(),note=String(values.note||'').trim();
  if(rest.length>5000||note.length>5000)throw Error('De toelichting is te lang.');
  if(status==='rest'&&!rest)throw Error('Vul de restpunten in.');
  if(status==='ready'&&rest)throw Error('Er staan nog restpunten. Kies ‘Met restpunten’.');
  const line=linkedLine(task,data.orders),vehicle=vehicleReport(task,vehicleLine||line,values.vehicleData,status);
  const reportDate=DateFields.iso(values.reportDate??today()),reportTime=String(values.reportTime??time());
  if(!reportDate||!/^([01]\d|2[0-3]):[0-5]\d$/.test(reportTime))throw Error('Vul de afmelddatum en afmeldtijd in.');
  const key=reportKey(task,person);
  data.mobileReports??={};
  const previous=data.mobileReports[key];
  const report={id:key,planId:task.id,person,date:task.date,reportDate,reportTime,hours:worked,note,rest,status,
   photoIds:values.photoIds||previous?.photoIds||[],updatedAt:new Date().toISOString()};
  if(vehicle){
   report.vehicleData=vehicle;
   for(const record of [task,line].filter(Boolean)){
    record.vehicleData={...record.vehicleData,...vehicle};
    record.vehicleUpdatedAt=report.updatedAt;
   }
  }
  data.mobileReports[key]=report;
  task.logs=(task.logs||[]).filter(log=>log.mobileReportId!==key);
  task.logs.push({mobileReportId:key,name:person,date:reportDate,hours:worked,note:[note,rest&&'Restpunten: '+rest].filter(Boolean).join('\n')});
  task.worked=Math.max(0,Math.round((Number(task.worked||0)-Number(previous?.hours||0)+worked)*100)/100);
  task.done=status==='ready';
  task.doneDate=task.done?report.updatedAt:null;
  task.mobileStatus=status;
  task.mobileRest=rest;
  return report;
 }
 const api=async path=>{const r=await fetch('/api/montage/'+path,{credentials:'same-origin',cache:'no-store'});const v=await r.json();if(!r.ok)throw Error(v.error||'Gegevens ophalen mislukt.');return typeof CustomerRecords!=='undefined'&&v.customer?CustomerRecords.apply(v):v;};
 let imageDb;
 async function images(){if(!imageDb)imageDb=new Promise((resolve,reject)=>{const req=indexedDB.open('stunnenberg-montage-fotos',1);req.onupgradeneeded=()=>req.result.createObjectStore('photos',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('Foto-opslag is niet beschikbaar in deze browser.'));});return imageDb;}
 async function photoAction(mode,values){const d=await images();return new Promise((resolve,reject)=>{const tx=d.transaction('photos',mode==='get'?'readonly':'readwrite'),store=tx.objectStore('photos');let found;for(const value of values){const r=mode==='get'?store.get(value):mode==='put'?store.put(value):store.delete(value);r.onsuccess=()=>{if(mode==='get')found=r.result;};}tx.oncomplete=()=>resolve(found);tx.onerror=tx.onabort=()=>reject(Error('Foto’s konden niet worden bewaard.'));});}
 async function cloud(action,payload){
  const path=action==='read'?'read?'+new URLSearchParams(payload):'write';
  const response=await fetch('/api/cloud/'+path,{credentials:'same-origin',cache:'no-store',...(action==='write'?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});
  if(action==='read'&&response.status===403)return null;
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Centrale opslag is niet bereikbaar.');
  return result;
 }
 async function centralRecords(kind){
  const records=[];
  for(let offset=0;;offset+=50){
   const result=await cloud('read',{kind,offset});
   if(!result)return null;
   if(!Array.isArray(result.records))throw Error('De centrale gegevens konden niet worden gelezen.');
   records.push(...result.records.filter(row=>!row.deleted));
   if(!result.more)return records;
  }
 }
 async function storeCentral(row,person,values,line){
  const task=structuredClone(row.data);
  if(task.done&&values.status!=='ready')throw Error('Een centraal afgemelde klus kan hier alleen als gereed worden bijgewerkt.');
  const data={plan:[task],mobileReports:{...task.montageReports}};
  const report=applyReport(data,task.id,person,values,line);
  report.photos=values.photos;
  task.montageReports=data.mobileReports;
  if(task.done&&row.data.doneDate)task.doneDate=row.data.doneDate;
  if(JSON.stringify(task).length>230000)throw Error('Deze montageregel is te groot. Kies minder foto’s.');
  const result=await cloud('write',{kind:'plan',id:row.id,revision:row.revision,deleted:false,data:task});
  if(!result.ok||!result.data||!Number.isInteger(result.revision))throw Error('De centrale afmelding is nog niet bevestigd.');
  return {...row,revision:result.revision,data:result.data};
 }
 return {key,crew,roles,profiles,read,write,today,time,number,route,jobs,testData,saveTestData,localOrders,hours,reportKey,linkedLine,vehicleFields,applyReport,api,photoAction,centralRecords,storeCentral};
})();
let db;let mobileStorageError='';try{db=MontageMobile.read();}catch(e){mobileStorageError=e.message;db={requests:[],orders:[]};}
const save=()=>{try{MontageMobile.write(db);return true;}catch{return false;}};
