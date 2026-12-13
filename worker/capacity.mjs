export function roundEven(value,digits=1){const f=10**digits,n=value*f,low=Math.floor(n),fraction=n-low;return (Math.abs(fraction-.5)<1e-9?(low%2===0?low:low+1):Math.round(n))/f;}
export function validDay(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;}
export function active(p,date){if(p.removed||p.percentage<=0)return false;if(p.start&&date<p.start)return false;if(!p.inService&&!p.start)return false;if(p.outOfService&&(!p.end||date>=p.end))return false;return true;}
// Production planning uses these work windows from 1 December 2026.
const montageWorkWindows={
 Jeffrey:{days:[2,3,4,5],start:'07:00',end:'16:30'},
 Berry:{days:[1,2,3,4],start:'07:00',end:'16:30'},
 John:{days:[1,2,3,4,5],start:'08:15',end:'17:00'},
 Thom:{days:[1,2,3,4,5],start:'08:15',end:'16:30'}
};
const montageBreaks=[['10:00','10:15'],['12:30','13:00'],['15:00','15:15']];
const rosterMinutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
function montageWorkWindow(person,date){
 if(date<'2026-12-01'||person.department!=='Montage')return null;
 const roster=montageWorkWindows[String(person.name||'').trim().split(/\\s+/)[0]];
 return roster?{...roster,breaks:montageBreaks}:null;
}
function montagePerson(person,date,weekday){
 const workWindow=montageWorkWindow(person,date);
 const contractBase=roundEven((person.roster[weekday]||0)*person.percentage/100);
 if(!workWindow)return {percentage:person.percentage,base:contractBase,contractBase};
 const scheduled=workWindow.days.includes(weekday);
 const raw=scheduled?(rosterMinutes(workWindow.end)-rosterMinutes(workWindow.start)-60)/60:0;
 return {percentage:person.percentage,base:raw*person.percentage/100,contractBase,
  workWindow:scheduled?{start:workWindow.start,end:workWindow.end,breaks:workWindow.breaks}:null};
}
export function capacityRange(source,start,end){if(!validDay(start)||!validDay(end)||end<start||(Date.parse(end)-Date.parse(start))/86400000>30)throw Error('Kies een geldige periode van maximaal 31 dagen.');const departments=['Studio','Logistiek','Montage','Kantoor'],days={};
 const adjustments=Array.isArray(source.adjustments)?source.adjustments:[];
 for(let ts=Date.parse(start);ts<=Date.parse(end);ts+=86400000){const date=new Date(ts).toISOString().slice(0,10),weekday=new Date(ts).getUTCDay();days[date]={};for(const department of departments){const rows=source.people.filter(p=>p.department===department&&active(p,date));const people=rows.map(p=>({id:p.id,name:p.name,...montagePerson(p,date,weekday),free:0,sick:0,course:0,overtime:0,adjustment:0,available:0}));const acc={base:Math.round(people.reduce((n,p)=>n+p.base,0)*10000)/10000,free:0,sick:0,course:0,overtime:0,available:0,ignoredCount:0,unmatchedCount:0,people};for(const a of adjustments.filter(a=>a.date===date&&a.department===department)){if(!a.hours)continue;const key={vrij:'free',ziek:'sick',cursus:'course',overuren:'overtime'}[a.kind];if(!key){acc.ignoredCount++;continue;}const correction=key==='course'?-Math.abs(a.hours):a.hours;acc[key]+=correction;const person=people.find(p=>p.id===a.personId);if(person){person.adjustment+=correction;person[key]+=correction;}else acc.unmatchedCount++;}for(const k of ['free','sick','course','overtime'])acc[k]=Math.round(acc[k]*10000)/10000;acc.available=Math.round((acc.base+acc.free+acc.sick+acc.course+acc.overtime)*10000)/10000;people.forEach(p=>{p.adjustment=Math.round(p.adjustment*10000)/10000;p.available=Math.round((p.base+p.adjustment)*10000)/10000;});days[date][department]=acc;}}
 const profiles=source.people.filter(p=>Object.values(days).some(day=>day[p.department]?.people.some(person=>person.id===p.id))).map(p=>{
 const workWindow=montageWorkWindow(p,end);
 return {id:p.id,name:p.name,department:p.department,contractRoster:[...p.roster],roster:workWindow?p.roster.map((_,weekday)=>workWindow.days.includes(weekday)?
  (rosterMinutes(workWindow.end)-rosterMinutes(workWindow.start)-60)/60:0):[...p.roster],percentage:p.percentage};
 }),registrations=adjustments.filter(a=>a.date>=start&&a.date<=end).map(a=>({id:String(a.id||''),department:a.department,personId:a.personId,date:a.date,hours:a.hours,kind:a.kind}));return {source:'Access-export',externalCapacity:0,days,profiles,registrations};}
