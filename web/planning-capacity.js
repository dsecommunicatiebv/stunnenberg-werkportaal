// Imported capacity plus the shared employee-calendar corrections. Source API remains read-only.
const PlanningCapacity=(()=>{
 const ranges=new Map();
 const key=days=>[...days].sort().filter((d,i,a)=>!i||d!==a[i-1]).join('|');
 function ensure(days){const id=key(days);if(!id||clientMode)return Promise.resolve();if(ranges.has(id))return ranges.get(id).promise;const sorted=[...days].sort(),entry={pending:true,data:null,error:''};ranges.set(id,entry);entry.promise=(async()=>{try{const r=await fetch('/api/planning/capacity?start='+encodeURIComponent(sorted[0])+'&end='+encodeURIComponent(sorted.at(-1)),{credentials:'same-origin',cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error||'Capaciteit ophalen mislukt.');entry.data=data;}catch(e){entry.error=e.message||'Capaciteit ophalen mislukt.';}finally{entry.pending=false;if(view==='Afdelingsplanning'&&!clientMode)render();}})();return entry.promise;}
 const state=()=>typeof db==='undefined'?{}:db;
 const round=n=>Math.round(n*10000)/10000;
 function correction(a){const key={vrij:'free',ziek:'sick',cursus:'course',overuren:'overtime'}[a.kind],hours=Number(a.hours);return key&&Number.isFinite(hours)&&hours?{key,hours:key==='course'?-Math.abs(hours):hours}:null;}
 function overlay(base,dept,date,sourceRows){const d=structuredClone(base),local=state();function apply(a,sign){const c=correction(a);if(!c){if(Number(a.hours))d.ignoredCount=Math.max(0,d.ignoredCount+sign);return;}d[c.key]+=sign*c.hours;const p=d.people.find(p=>String(p.id)===String(a.personId));if(p){p[c.key]=(p[c.key]||0)+sign*c.hours;p.adjustment=(p.adjustment||0)+sign*c.hours;}else d.unmatchedCount=Math.max(0,d.unmatchedCount+sign);}
 for(const a of sourceRows.filter(a=>a.date===date&&a.department===dept)){const change=local.capacityOverrides?.[a.id];if(!change)continue;apply(a,-1);if(!change.deleted)apply(change.record,1);}for(const a of local.capacityAdjustments||[])if(!a.deleted&&a.date===date&&a.department===dept)apply(a,1);
 for(const k of ['free','sick','course','overtime'])d[k]=round(d[k]||0);d.available=round(d.base+d.free+d.sick+d.course+d.overtime);for(const p of d.people){for(const k of ['free','sick','course','overtime','adjustment'])p[k]=round(p[k]||0);p.available=round(p.base+p.adjustment);}return d;}
 function day(dept,date){for(const e of [...ranges.values()].reverse())if(e.data?.days?.[date]?.[dept])return overlay(e.data.days[date][dept],dept,date,e.data.registrations||[]);return null;}
 function source(days){return ranges.get(key(days))?.data||null;}
 function entries(personId,start,end,{deleted=false}={}){const rows=new Map();for(const e of ranges.values())for(const a of e.data?.registrations||[])if(a.id&&a.date>=start&&a.date<=end&&(!personId||String(a.personId)===String(personId)))rows.set(a.id,{...a,origin:'access'});const local=state();for(const [id,a] of rows){const change=local.capacityOverrides?.[id];if(change)rows.set(id,{...a,...change.record,id,origin:'access',overridden:true,deleted:!!change.deleted});}for(const a of local.capacityAdjustments||[])if(a.date>=start&&a.date<=end&&(!personId||String(a.personId)===String(personId)))rows.set(a.id,{...a,origin:'app'});return [...rows.values()].filter(a=>deleted||!a.deleted).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));}
 function registrationsFor(name,date){const p=person(name,date);return p?entries(p.id,date,date).filter(a=>correction(a)).map(a=>({kind:a.type||({vrij:'Vrij',ziek:'Ziek',cursus:'Cursus',overuren:'Extra uren'}[a.kind]),hours:Math.abs(correction(a).hours)})):[];}
 function reset(){ranges.clear();if(typeof Availability!=='undefined')Availability.invalidate?.();}

 function person(name,date){for(const dept of ['Studio','Logistiek','Montage','Kantoor']){const p=day(dept,date)?.people.find(p=>p.name.toLowerCase()===name.toLowerCase());if(p)return p;}return null;}
 function names(dept,days){if(!days.every(d=>day(dept,d)))return null;return [...new Set(days.flatMap(d=>day(dept,d).people.map(p=>p.name)))];}
 function error(days){return ranges.get(key(days))?.error||'';}
 if(typeof window!=='undefined'&&window.addEventListener){const refresh=()=>{reset();if(!clientMode&&['Beschikbaarheid','Afdelingsplanning'].includes(view))render();};window.addEventListener('storage',e=>{if(e.key==='st-personnel-changed')refresh();});window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});window.addEventListener('focus',refresh);}
 document.addEventListener('click',e=>{if(clientMode||!e.target.closest?.('[data-capacity-reload]'))return;ranges.clear();render();});
 return {ensure,day,person,names,error,source,entries,correction,reset,registrationsFor};
})();
