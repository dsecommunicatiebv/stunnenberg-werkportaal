/* Department planning prototype. No Access requests, customer data or email. */
const Planning=(()=>{
const sharedStaff={Studio:['Jennifer','Luc'],Logistiek:['Luc','Jennifer']};
const staff={...sharedStaff,Montage:['Berry','Jeffrey','John','Thom']};
const selectableStaff=department=>[...new Set([...(sharedStaff[department]||[]),...(staff[department]||[])])];
const defaultCapacity={Jennifer:6.4,Luc:6.4,'Medewerker productie':6.4,Berry:7.2,Jeffrey:7.2,John:7.2,Thom:7.2};
const demo=(id,dept,order,subject,action,people,date,hours,extra={})=>({id,dept,order,orderId:order.split('-')[0],orderregelid:id+10000,route:'belettering',client:'ATAG Nederland',subject,action,people,date,hours,worked:0,sort:id,done:false,parked:false,hard:false,proof:'geen proef',instructions:'Controleer de orderinstructies voordat je begint.',machine:'',start:'',address:'Werkplaats Stunnenberg, Elst',memo:'Voorbeeldgegevens voor de planning. Geen echte opdracht.',logs:[],...extra});
const initial=[demo(9001,'Studio','526738-2','Showroomstickers najaarscollectie','DTP',['Jennifer'],'2026-11-16',1.25,{hard:true,deadline:'2026-11-16',instructions:'Bestaand ontwerp controleren. Let op de nieuwe artikelnummers.'}),demo(9002,'Studio','526705-1','Folders productintroductie','Ontwerp',['Jennifer'],'2026-11-16',2,{route:'drukwerk',proof:'in proef',instructions:'Wachten op de tekstcorrecties van de klant.'}),demo(9003,'Studio','526731-2','Winkelpresentatie panelen','DTP',['Luc'],'2026-11-16',1.5),demo(9004,'Studio','526749-1','Voertuigbelettering bestelbus','Ontwerp',['Jennifer'],'2026-11-17',3,{client:'Demo Wagenpark'}),demo(9005,'Studio','526750-1','Brochure productlijn','DTP',['Luc'],'2026-11-18',2.5,{route:'drukwerk'}),demo(9006,'Studio','526751-1','Typeplaatjes nieuwe serie','DTP',['Jennifer'],'2026-11-19',1,{done:true,worked:1.1}),demo(9101,'Logistiek','526738-2','Showroomstickers najaarscollectie','Prepress',['Luc'],'2026-11-16',.65,{hard:true}),demo(9102,'Logistiek','526738-2','Showroomstickers najaarscollectie','Plotten',['Medewerker productie'],'2026-11-16',1.25,{machine:'Printer 1'}),demo(9103,'Logistiek','526738-2','Showroomstickers najaarscollectie','Lamineren',['Medewerker productie'],'2026-11-16',.5,{machine:'Laminator'}),demo(9104,'Logistiek','526738-2','Showroomstickers najaarscollectie','Snijden',['Luc'],'2026-11-16',.75,{machine:'Snijplotter'}),demo(9105,'Logistiek','526731-2','Winkelpresentatie panelen','Frezen / zagen',['Medewerker productie'],'2026-11-17',2,{machine:'Frees 1'}),demo(9106,'Logistiek','526731-2','Winkelpresentatie panelen','Pellen / appliceren',['Luc'],'2026-11-17',1.5),demo(9107,'Logistiek','526752-1','Gevelpaneel nieuwe vestiging','Prepress',['Luc'],'2026-11-18',.8,{parked:true,client:'Demo Retail',instructions:'Bestand ontbreekt. Eerst contact met orderbegeleider.'}),demo(9108,'Logistiek','526705-1','Folders productintroductie','Verpakken',['Medewerker productie'],'2026-11-19',.75,{route:'drukwerk'}),demo(9201,'Montage','526749-1','Voertuigbelettering bestelbus','Werkplaats',['John','Thom'],'2026-11-16',3,{client:'Demo Wagenpark',start:'08:30',workType:'voertuig',vehicle:'Volkswagen Transporter · DEMO-01',vehicleData:{merk:'Volkswagen',type:'Transporter',kenteken:'DEMO-01'},instructions:'Voertuig schoon en droog aanleveren. Ontwerp vooraf controleren.'}),demo(9202,'Montage','526731-2','Winkelpresentatie panelen','Locatie',['Berry','Jeffrey'],'2026-11-16',2,{start:'09:00',address:'Demolocatie showroom, Arnhem',hard:true,instructions:'Melden bij de receptie. Twee monteurs nodig.'}),demo(9203,'Montage','526753-1','Logo op bedrijfswagen','Werkplaats',[],'2026-11-16',1.5,{client:'Demo Service',instructions:'Nog aan monteurs toewijzen.'}),demo(9204,'Montage','526754-1','Raamfolie kantoor','Locatie',['Thom'],'2026-11-17',3,{start:'09:00',address:'Demolocatie kantoor, Nijmegen'}),demo(9205,'Montage','526755-1','Gevelletters monteren','Locatie',['Berry','John'],'2026-11-18',4,{address:'Demolocatie bedrijfspand, Elst',hard:true}),demo(9206,'Montage','526756-1','Montage peesdoekframe','Werkplaats',['Jeffrey'],'2026-11-19',2.5),demo(9207,'Montage','526757-1','Belettering wagenpark','Werkplaats',[],'2026-11-20',5),demo(9208,'Montage','526758-1','Bord terreinbewegwijzering','Locatie',['Berry','Jeffrey'],'2026-11-23',3,{address:'Demolocatie terrein, Arnhem'}),demo(9209,'Montage','526759-1','Striping servicewagen','Werkplaats',['John'],'2026-11-24',2),demo(9210,'Montage','526760-1','Showroombeeld vervangen','Locatie',['Thom'],'2026-11-25',3,{address:'Demolocatie showroom, Ede'})];
let dept='Studio',date=typeof LegacyExamples!=='undefined'&&LegacyExamples.enabled
 ?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
 :'2026-11-16',mode='dag',person='allen',activity='alles',machine='alles',term='',onlyOpen=false,onlyHard=false,onlyPark=false,sort='volgorde',editId=null,copy=false;
const hour=n=>!Number.isFinite(Number(n))?'—':Number(n).toLocaleString('nl-NL',{minimumFractionDigits:2,maximumFractionDigits:2})+' u';
const day=d=>new Date(d+'T12:00:00');
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const pretty=d=>day(d).toLocaleDateString('nl-NL',{weekday:'short'})+' '+DateFields.show(d);
function ensure(){if(!db.plan){const live=typeof LegacyExamples!=='undefined'&&LegacyExamples.enabled;db.plan=live?[]:structuredClone(initial);db.absences??=live?[]:[{person:'Berry',date:'2026-11-16',hours:2,kind:'Vrij'},{person:'Jennifer',date:'2026-11-17',hours:1.5,kind:'Vrij'}];db.planTimer=null;}if(!db.absences)db.absences=[];let changed=false;for(const p of db.plan){if(!Array.isArray(p.people))continue;const people=[...new Set(p.people.filter(n=>String(n).trim().toLowerCase()!=='medewerker productie').map(n=>['degan','niels'].includes(String(n).trim().toLowerCase())?'Thom':n))];if(JSON.stringify(people)!==JSON.stringify(p.people)){p.people=people;changed=true;}}if(changed)save();}
function days(){if(mode==='dag')return [date];let d=day(date),arr=[];if(mode==='week'){d.setDate(d.getDate()-((d.getDay()+6)%7));for(let i=0;i<5;i++){arr.push(iso(d));d.setDate(d.getDate()+1);}return arr;}while(arr.length<(mode==='10 werkdagen'?10:8)){if(d.getDay()!==0&&d.getDay()!==6)arr.push(iso(d));d.setDate(d.getDate()+1);}return arr;}
function periodRows(ds){return db.plan.filter(p=>p.dept===dept&&ds.includes(p.date));}
function selectedPerson(period){
 if(dept==='Montage'&&person!=='niet ingedeeld'&&!period.some(p=>p.people.includes(person)))return 'allen';
 return person;
}
function allowed(p,selection){return (selection==='allen'||p.people.includes(selection)||(selection==='niet ingedeeld'&&!p.people.length))&&(activity==='alles'||p.action===activity)&&(machine==='alles'||p.machine===machine)&&(!onlyOpen||!p.done)&&(!onlyHard||p.hard)&&(!onlyPark||p.parked)&&`${p.order} ${p.subject} ${p.client} ${p.instructions}`.toLowerCase().includes(term.toLowerCase());}
function rows(ds=days()){ensure();const period=periodRows(ds),selection=selectedPerson(period);return period.filter(p=>allowed(p,selection)).sort((a,b)=>a.date.localeCompare(b.date)||((Number(a.priorityRank)||1000000)-(Number(b.priorityRank)||1000000))||(sort==='machine'?a.machine.localeCompare(b.machine)||a.sort-b.sort:sort==='activiteit'?a.action.localeCompare(b.action)||a.sort-b.sort:sort==='deadline'?Number(b.hard)-Number(a.hard)||a.sort-b.sort:sort==='tijd'?a.hours-b.hours:a.date.localeCompare(b.date)||a.sort-b.sort));}
function used(name,d){return db.plan.filter(p=>p.date===d&&!p.done&&!p.parked&&p.people.includes(name)).reduce((n,p)=>n+p.hours,0);}
function available(name,d){if(typeof PlanningCapacity!=='undefined')return PlanningCapacity.person(name,d)?.available??NaN;if([0,6].includes(day(d).getDay()))return 0;return Math.max(0,(defaultCapacity[name]||0)-db.absences.filter(a=>a.person===name&&a.date===d).reduce((n,a)=>n+a.hours,0));}
function selectOptions(values,current){
 return values.map(entry=>{
  if(!Array.isArray(entry))return `<option ${entry===current?'selected':''}>${esc(entry)}</option>`;
  const [value,label]=entry;
  return `<option value="${esc(value)}" ${value===current?'selected':''}>${esc(label)}</option>`;
 }).join('');
}
function machineChoices(current=''){
 return typeof MasterData!=='undefined'&&typeof MasterData.planningMachines==='function'
  ?MasterData.planningMachines(current):current?[[current,current]]:[];
}
function machineFilterOptions(){
 const choices=machineChoices(machine==='alles'?'':machine);
 const scheduled=new Set(db.plan.filter(p=>p.dept===dept&&p.machine).map(p=>p.machine));
 for(const value of scheduled)if(!choices.some(([id])=>id===value))choices.push([value,value]);
 return ['alles',...choices];
}
function overtimeDay(d){return (db.plan||[]).some(p=>p.dept===dept&&p.date===d&&!p.parked&&Number(p.overtimeHours)>0);}
function departmentLoad(d){return db.plan.filter(p=>p.dept===dept&&p.date===d&&!p.done&&!p.parked).reduce((sum,p)=>sum+p.hours,0);}
const studioDay=()=>dept==='Studio'&&mode==='dag';
const logisticsViews=[['priority','Daglijst overzicht'],['detail','Daglijst details'],['own','Eigen overzicht'],['proposal','Dagvoorstel']];
let logisticsView='priority',proposalAccess=null,logisticsRequest=0;
const hasLogisticsViews=()=>dept==='Logistiek'&&typeof LogisticsPriority!=='undefined';
const priorityPage=()=>hasLogisticsViews()&&logisticsView==='priority';
const proposalPage=()=>hasLogisticsViews()&&logisticsView==='proposal'&&proposalAccess?.canConfirm===true;
function logisticsMenu(){
 return '<nav class="logistics-view-menu" aria-label="Logistiekoverzichten">'+logisticsViews.map(([id,label])=>
  '<button type="button" class="btn'+(id===logisticsView?' primary':'')+'" data-logistics-view="'+id+'" aria-pressed="'+(id===logisticsView)+'">'+label+'</button>').join('')+'</nav>';
}
function restrictedProposal(){
 if(proposalPage())return LogisticsDayProposal.page();
 return '<section class="panel logistics-view-access"><h2>Dagvoorstel</h2><p role="status">'+
  esc(proposalAccess?.message||'Toegang controleren…')+'</p>'+
  (proposalAccess?'<div class="logistics-actions">'+(proposalAccess.needsLogin?
  '<a class="btn" href="/personeel.html" target="_blank" rel="noopener">Aanmelden bij Personeel</a>':'')+
  '<button class="btn" type="button" data-logistics-view="proposal">Toegang opnieuw controleren</button></div>':'')+'</section>';
}
async function selectLogisticsView(next){
 if(!hasLogisticsViews()||!logisticsViews.some(([id])=>id===next))return;
 const token=++logisticsRequest;
 logisticsView=next;
 proposalAccess=null;
 render();
 document.querySelector('.logistics-view-menu [aria-pressed="true"]')?.focus?.({preventScroll:true});
 if(priorityPage()){void LogisticsPriority.refresh();return;}
 if(next==='detail'){LogisticsPriority.scrollToCurrentStep();return;}
 if(next!=='proposal')return;
 try{
  const permission=await LogisticsOrderProposal.access();
  if(token!==logisticsRequest||dept!=='Logistiek')return;
  proposalAccess={...permission,message:permission.needsLogin?
   'Meld je aan met je eigen voornaam en code. Dagvoorstel is beschikbaar voor Berry en Arnoud.':
   'Dagvoorstel is beschikbaar voor Berry en Arnoud.'};
  if(proposalPage())LogisticsDayProposal.selectDay(date);
 }catch(error){
  if(token!==logisticsRequest||dept!=='Logistiek')return;
  proposalAccess={message:error.message};
 }
 render();
}
document.addEventListener('click',event=>{
 if(clientMode)return;
 const button=event.target.closest?.('[data-logistics-view]');
 if(button?.dataset?.logisticsView)void selectLogisticsView(button.dataset.logisticsView);
});
function headerDate(){
 if(dept==='Logistiek')return {iso:date,label:DateFields.show(date),selectable:true};
 return studioDay()?{iso:date,label:pretty(date),overtime:overtimeDay(date)}:null;
}
function selectLogisticsDate(value,focusSelector){
 const selected=DateFields.iso(value);
 if(!selected||dept!=='Logistiek')return;
 date=selected;
 mode='dag';
 if(proposalPage())LogisticsDayProposal.selectDay(date);
 render();
 if(logisticsView==='detail')LogisticsPriority.scrollToCurrentStep();
 document.querySelector(focusSelector)?.focus?.({preventScroll:true});
}
document.addEventListener('change',event=>{
 if(!clientMode&&event.target.id==='logistics-header-date'){
  if(!DateFields.iso(event.target.value)){
   event.target.value=DateFields.show(date);
   event.target.setCustomValidity?.('');
   return;
  }
  selectLogisticsDate(event.target.value,'#logistics-header-date');
 }
});
function page(){ensure();const menu=hasLogisticsViews()?logisticsMenu():'';
 if(priorityPage())return menu+LogisticsPriority.page(date);
 if(hasLogisticsViews()&&logisticsView==='proposal')return menu+restrictedProposal();
 if(hasLogisticsViews()&&logisticsView==='detail')return menu+LogisticsPriority.detailPage();
 if(typeof PlanningCapacity!=='undefined'){PlanningCapacity.ensure(days());for(const name of Object.keys(staff)){const names=PlanningCapacity.names(name,days());if(names)staff[name]=names;}}const allDays=days(),rs=rows(allDays),selection=dept==='Montage'?selectedPerson(periodRows(allDays)):'';return menu+`${accessPlanningLoad?'<p class="note" role="status">Centrale planning wordt opgehaald…</p>':''}${accessPlanningError?`<p role="alert" class="note">${esc(accessPlanningError)} <button type="button" class="textlink" data-access-planning-reload>Opnieuw ophalen</button></p>`:''}<section class="heading plan-department-heading"><div><span class="eyebrow">Interne afdelingsplanning</span>
<h2>${dept==='Studio'?'Ontwerp & DTP.':dept==='Logistiek'?'Prepress & productie.':'Montage. Mensen. Overzicht.'}</h2>
<p>${dept==='Studio'?'Van ontwerp tot proefakkoord. Eén overzicht voor je Studio.':dept==='Logistiek'?'Prepress, machinewerk en afwerking als afzonderlijke activiteiten.':'Werkplaats en locatie, met de juiste monteurs op de juiste klus.'}</p>
<span class="badge">${typeof PlanningCapacity!=='undefined'?'Roosters ingelezen':'Fictieve planning · geen Access-koppeling'}</span>
${dept==='Montage'?'<div class="actions"><a class="btn primary" href="medewerkers.html#testklussen">Testklussen</a></div>':''}
</div><div class="plan-heading-controls">
<section id="plan-metrics" class="plan-metrics" aria-label="Planningtotalen">${metrics(rs)}</section>
<div class="plan-department-switch" role="group" aria-label="Afdeling">
${[['Studio','file'],['Logistiek','box'],['Montage','people']].map(([name,symbol])=>`<button type="button" data-pdept="${name}" aria-pressed="${dept===name}">${icon(symbol)}${name}</button>`).join('')}
</div></div></section>${typeof PlanningCapacity!=='undefined'&&PlanningCapacity.error(days())?`<p class="note">${esc(PlanningCapacity.error(days()))} <button class="textlink" data-capacity-reload>Opnieuw ophalen</button></p>`:''}<div class="plan-toolbar"><div class="plan-segments" aria-label="Planningweergave">${['dag','week',...(dept==='Montage'?['8 werkdagen','10 werkdagen']:[])].map(n=>`<button data-pmode="${n}" class="${mode===n?'active':''}">${n[0].toUpperCase()+n.slice(1)}</button>`).join('')}</div></div><div class="plan-controls"><div class="date-controls"><button class="btn small" data-pshift="-1" aria-label="Vorige periode">‹</button><label><span class="label">${['8 werkdagen','10 werkdagen'].includes(mode)?'Eerste dag':'Plandatum'}</span><input class="field" id="plan-date" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" value="${DateFields.show(date)}" aria-label="Plandatum"></label><button class="btn small" data-pshift="1" aria-label="Volgende periode">›</button></div><label><span class="label">${dept==='Montage'?'Monteur':'Medewerker'}</span><select class="field" id="plan-person">${selectOptions(['allen',...selectableStaff(dept),...(dept==='Montage'?['niet ingedeeld']:[])],person)}</select></label><label><span class="label">Activiteit</span><select class="field" id="plan-activity">${selectOptions(['alles',...new Set(db.plan.filter(p=>p.dept===dept).map(p=>p.action))],activity)}</select></label>${dept==='Logistiek'?`<label><span class="label">Machine</span><select class="field" id="plan-machine">${selectOptions(machineFilterOptions(),machine)}</select></label>`:''}<label class="plan-search"><span class="label">Zoeken</span><input class="field" id="plan-search" placeholder="Order, klant of instructie…" value="${esc(term)}"></label><button class="textlink" data-preset="1">Filters wissen</button></div>${studioDay()?'':filterBar(selection)}<div id="plan-live">${body(rs,allDays)}</div><p class="calc-info">Uren zijn decimale uren (0,50 u = 30 minuten). ${typeof PlanningCapacity!=='undefined'?'Roosters en dagafwijkingen komen uit de Access-export; machines en werkzaamheden zijn voorbeelden.':'Roosters, afwezigheid en machines zijn voorbeelden.'} ${dept==='Montage'?'De inzet per monteur is een indicatie; voor het afdelingstotaal telt de geplande werktijd eenmaal per planitem.':''}</p>`;}
function filterBar(selection='',count=null){
 return `<div class="plan-filterbar${count===null?'':' plan-studio-filters'}">
${count===null?'':`<span class="plan-activity-count">${count} ${count===1?'activiteit':'activiteiten'}</span>`}
<strong>Selecteeropties</strong>
${[['open','Niet afgemeld',onlyOpen],['hard','Harde datum',onlyHard],['park','Geparkeerd',onlyPark]].map(([k,n,on])=>`<label><input type="checkbox" data-pfilter="${k}" ${on?'checked':''}> ${n}</label>`).join('')}
<span class="plan-filter-divider" aria-hidden="true">|</span>
<label>Sorteer op <select id="plan-sort" class="select">${selectOptions(['volgorde','activiteit',...(dept==='Logistiek'?['machine']:[]),'deadline','tijd'],sort)}</select></label>
${selection?`<span class="badge" data-montage-selection>Selectie: ${esc(selection==='allen'?'alles':selection)}</span>`:''}</div>`;
}
function metrics(rs){
 const total=rs.reduce((n,p)=>n+p.hours,0);
 const done=rs.filter(p=>p.done).reduce((n,p)=>n+p.hours,0);
 const worked=rs.reduce((n,p)=>n+p.worked,0);
 return `${[['Planactiviteiten',rs.length],['Geplande '+(dept==='Montage'?'klusuren':'uren'),hour(total)],['Afgemelde planuren',hour(done)],['Geregistreerde uren',hour(worked)]].map(([n,v])=>`<div><span>${n}</span><strong>${v}</strong></div>`).join('')}`;
}
function dayCapacity(date){
 const capacity=typeof PlanningCapacity!=='undefined'?PlanningCapacity.day(dept,date):null;
 const availableHours=typeof PlanningCapacity!=='undefined'?(capacity?.available??NaN):
  staff[dept].reduce((sum,name)=>sum+available(name,date),0);
 const planned=departmentLoad(date),remaining=availableHours-planned;
 return `<div class="plan-day-cap" role="group" aria-label="Dagcapaciteit">
  <span title="Rooster × capaciteitspercentage vóór dagcorrecties">Beschikbaar <b>${hour(capacity?.base)}</b></span>
  <span>Vrij <b>${hour(capacity?.free)}</b></span>
  <span>Ziek <b>${hour(capacity?.sick)}</b></span>
  <span>Gepland <b>${hour(planned)}</b></span>
  <span${remaining<0?' class="overbook"':''}>Resterend <b>${hour(remaining)}</b></span>
 </div>`;
}
function body(rs,ds){return `${mode==='dag'?`<div class="plan-day-layout"><section class="panel"${studioDay()?' aria-label="Studioactiviteiten"':''}>${studioDay()?'':`<div class="panel-head ${overtimeDay(date)?'op-overtime-day':''}"><div><h2>${pretty(date)} · ${dept}${overtimeDay(date)?' · Overwerk':''}</h2><p>${rs.length} activiteiten · klik voor opdracht, instructies en tijdregistratie.</p></div>${dept==='Montage'?'<span class="badge calc">'+rs.filter(p=>!p.people.length).length+' niet ingedeeld</span>':''}</div>`}${dayCapacity(date)}${studioDay()?filterBar('',rs.length):''}${dept==='Logistiek'?hoursOverview('Luc',date):''}${table(rs)}</section><aside class="panel"><div class="panel-head"><h2>${dept==='Montage'?'Monteurs & inzet':'Capaciteit per medewerker'}</h2></div><div class="capacity-list">${staff[dept].map(n=>capacity(n,date)).join('')}</div><p class="calc-info" style="padding:0 20px 15px">Rooster × capaciteitspercentage, met getekende dagafwijkingen. Inzet telt open, niet-geparkeerde activiteiten uit alle afdelingen mee.</p></aside></div>`:`<div class="plan-calendar ${mode==='8 werkdagen'?'eight':''} ${dept==='Montage'&&['8 werkdagen','10 werkdagen'].includes(mode)?'montage-multi':''}">${ds.map(d=>{const pr=rs.filter(p=>p.date===d);return `<section class="panel plan-day ${overtimeDay(d)?'op-overtime-day':''}"><div class="plan-day-head"><button data-pday="${d}">${pretty(d)}${overtimeDay(d)?' · Overwerk':''} ${icon('arrow')}</button>${dept==='Montage'?`<span>${pr.filter(p=>!p.people.length).length} niet ingedeeld</span>`:''}</div>${dayCapacity(d)}${dept==='Logistiek'?hoursOverview('Luc',d):''}${dept==='Montage'&&['8 werkdagen','10 werkdagen'].includes(mode)?montageDayTable(pr):`<div class="plan-day-cards">${pr.map(p=>card(p)).join('')||'<p class="empty">Geen activiteiten binnen deze selectie.</p>'}</div>`}</section>`;}).join('')}</div>`}${dept==='Montage'&&mode==='dag'?`<section class="panel" style="margin-top:20px"><div class="panel-head"><h2>Dagindeling per monteur</h2><span class="subtext">Dezelfde klus staat bij alle toegewezen monteurs.</span></div><div class="crew-board">${staff.Montage.map(n=>`<div class="crew-row"><div><b>${n}</b><span class="subtext">${hour(used(n,date))} / ${hour(available(n,date))}</span></div><div class="crew-jobs">${db.plan.filter(p=>p.dept==='Montage'&&p.date===date&&p.people.includes(n)).map(p=>`<div class="crew-job" data-popen="${p.id}"><b>${p.start||'Tijd nog bepalen'} · ${p.order}</b><span>${esc(p.subject)}</span><small>${hour(p.hours)} · ${p.action}</small>${customerTimingLine(p)}${planItemActions(p)}</div>`).join('')||'<span class="subtext">Nog geen klussen toegewezen</span>'}</div></div>`).join('')}</div></section>`:''}`;}
function hoursOverview(n,d){const work=available(n,d),planned=used(n,d),free=work-planned,target=Number(db.planningTarget)||(typeof MasterData!=='undefined'?MasterData.get('planningTarget',80)/100:.8);return `<div class="plan-hours-strip ${n==='Luc'?'plan-hours-luc':''}"><strong>${esc(n)}</strong><span>Werkuren <b>${hour(work)}</b></span><span>Ingepland <b>${hour(planned)}</b></span><span class="${Number.isFinite(free)&&free<0?'overbook':''}">Beschikbaar <b>${hour(free)}</b></span><small>Plandoel ${Math.round(target*100)}%: ${hour(Number.isFinite(work)?work*target-planned:NaN)} ruimte</small></div>`;}
function capacity(n,d){const usedH=used(n,d),cap=available(n,d),free=cap-usedH,abs=typeof PlanningCapacity!=='undefined'?PlanningCapacity.registrationsFor?.(n,d)||[]:db.absences.filter(a=>a.person===n&&a.date===d);if(!Number.isFinite(cap))return `<div class="capacity"><b>${esc(n)}</b><small>Werkuren / beschikbaarheid nog niet bekend · ingepland ${hour(usedH)}</small></div>`;return `<div class="capacity">${hoursOverview(n,d)}<div class="capacity-track"><i style="width:${Math.max(0,Math.min(100,cap>0?usedH/cap*100:usedH?100:0))}%;background:${free<0?'#b44f37':'#fac400'}"></i></div>${abs.length?'<small>'+abs.map(a=>`${a.kind} ${hour(a.hours)}`).join(', ')+'</small>':''}</div>`;}
function state(p){const extra=(Number(p.overtimeHours)>0?'<span class="badge op-overtime">Overwerk '+hour(p.overtimeHours)+'</span>':'')+(Number(p.priorityRank)>0?'<span class="badge" title="'+esc(p.priorityNote||'')+'">Vaste dagprioriteit '+p.priorityRank+'</span>':'');return extra+(p.done?'<span class="badge approved">Gereed</span>':p.parked?'<span class="badge expired">Geparkeerd</span>':`<span class="badge ${p.proof==='in proef'?'sent':'calc'}">${p.proof==='in proef'?'In proef':p.proof==='proef OK'?'Proef OK':'Gepland'}</span>`);}
function orderPanel(){
 return '<section class="box" data-current-order-planning><h3>Actuele planning</h3><div aria-live="polite">Planregels ophalen…</div></section>';
}
async function hydrateOrderPanel(orderNumber,archiveKey='',lines=new Map()){
 const section=document.querySelector('[data-current-order-planning]');
 const content=section?.querySelector('[aria-live]');
 if(!content)return;
 try{
  const records=await CloudStorage.currentPlanning({centralOnly:true});
  if(!section.isConnected)return;
  const number=String(orderNumber);
  const items=records.filter(task=>task&&
   String(task.orderNumber||String(task.order||'').split('-')[0])===number&&
   (task.accessArchiveKey||'')===archiveKey)
   .sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||
    String(a.start||'').localeCompare(String(b.start||''))||(Number(a.sort)||0)-(Number(b.sort)||0));
  if(!items.length){content.textContent='Geen actuele planregels voor deze order.';return;}
  const header=(db.orderHeaders||[]).find(order=>String(order.orderNumber)===number);
  const vehicles=new Map((db.orders||[]).filter(line=>String(line.orderNumber)===number).map(line=>[String(line.id),line]));
  content.innerHTML=`<div class="table-scroll"><table class="order-current-plan"><thead><tr>
   <th scope="col">Werkdag</th><th scope="col">Afdeling</th><th scope="col">Activiteit</th>
   <th scope="col">Medewerker(s)</th><th scope="col">Gepland</th><th scope="col">Status</th>
   </tr></thead><tbody>${items.map(task=>{
    const line=lines.get(String(task.orderregelid));
    const orderLine=vehicles.get(String(task.sourceLineId||task.orderregelid||task.order));
    const vehicle=orderLine&&typeof BillingSetup!=='undefined'&&BillingSetup.vehicle?.(orderLine);
    const vehicleInfo=vehicle?[BillingSetup.endCustomer?.(header,orderLine)?.name,orderLine.vehicleData?.kenteken||
     orderLine.kenteken||orderLine.vehicleData?.chassisnummer||orderLine.chassisnummer].filter(Boolean).join(' · '):'';
    const activity=task.action&&(line||!task.subject)?task.action:task.subject||'—';
    const detail=!line&&task.action&&task.subject&&task.action!==task.subject?task.action:'';
    return `<tr>
    <td>${esc(DateFields.show(task.date)||'—')}${task.start?` · ${esc(task.start)}`:''}</td><td>${esc(task.dept||'—')}</td>
    <td>${esc(activity)}${line?` <a href="#order-preview-line-${line.index}">Regel ${line.number}</a>`:detail?`<small> ${esc(detail)}</small>`:''}${vehicleInfo?`<small class="subtext">${esc(vehicleInfo)}</small>`:''}</td>
    <td>${esc(task.people?.join(', ')||'—')}</td><td>${hour(task.hours)}</td><td>${state(task)}</td>
   </tr>`;
   }).join('')}</tbody></table></div>`;
 }catch{
  if(section.isConnected)content.textContent='De actuele planning kon niet worden opgehaald uit Supabase.';
 }
}
function canComplete(task){
 return !!task&&!task.done&&!task.parked&&!task.deleted&&!task.deletedAt&&
  !/^(cancelled|canceled|geannuleerd|vervallen|verloren|deleted|verwijderd)$/i.test(String(task.status||'').trim())&&
  (task.dept==='Logistiek'||task.dept==='Montage'&&typeof PlanCompletion!=='undefined');
}
function completionButton(task,label='Afmelden'){
 if(!canComplete(task))return '';
 return `<button type="button" class="btn primary small plan-complete-button" data-pcomplete="${esc(task.id)}"
  aria-label="${esc(label+' '+task.subject)}">${esc(label)}</button>`;
}
function planItemActions(p,extra=''){
 return `<div class="plan-item-actions">
  <button type="button" class="btn primary small plan-info-button" data-popen="${p.id}" aria-label="Info over ${esc(p.subject)}">Info</button>
  ${completionButton(p)}
  ${extra}
 </div>`;
}
function table(rs){
 const studio=dept==='Studio';
 return `<div class="table-scroll"><table${studio?' class="plan-studio-table"':''}><thead><tr><th class="row-number" scope="col">#</th><th>Opdracht</th><th>Activiteit${dept==='Logistiek'?' / machine':''}</th><th>${dept==='Montage'?'Monteurs':'Medewerker'}</th><th>Gepland / gewerkt</th><th>Status</th><th scope="col">Actie</th></tr></thead><tbody>${rs.map((p,index)=>`<tr${studio?'':` data-popen="${p.id}"${p.dept==='Montage'?' data-plan-completion-row':''}`}><td class="row-number" data-label="#">${index+1}</td><td><div class="subject">${esc(p.subject)}</div><span class="subtext">${p.order} · ${esc(p.client)}</span><span class="plan-instruction" title="${esc(p.instructions)}">${esc(p.instructions)}</span>${typeof PrintOrderPlanning!=='undefined'&&PrintOrderPlanning.isPrepress(p)?`<span class="subtext">${esc(PrintOrderPlanning.summary(p))}</span>`:''}${p.hard?'<span class="hard-dot">● Harde datum</span>':''}</td><td>${esc(p.action)}<span class="subtext">${esc(p.machine||p.start||'—')}</span>${customerTimingLine(p)}</td><td>${esc(p.people.join(', ')||'Niet ingedeeld')}</td><td>${hour(p.hours)}<span class="subtext">${hour(p.worked)} gewerkt</span></td><td>${state(p)}</td><td class="plan-info-actions">${planItemActions(p,typeof FoilPlanning!=='undefined'?FoilPlanning.button(p):'')}</td></tr>`).join('')}</tbody></table>${!rs.length?'<div class="empty">Geen planactiviteiten op deze dag met deze filters.</div>':''}</div>`;}
function customerTimingLine(planItem){
 const timing=typeof OrderOverview==='undefined'?'':OrderOverview.customerTiming(planItem);
 return timing?`<strong class="montage-customer-time">${esc(timing)}</strong>`:'';
}
function montageDayTable(rows){return `<div class="table-scroll montage-day-list"><table class="montage-day-table"><thead><tr><th class="row-number" scope="col">#</th><th>Order / werkzaamheden</th><th>Actie</th><th>Monteurs</th><th class="money">Uren / start</th><th scope="col">Actie</th></tr></thead><tbody>${rows.map((p,index)=>`<tr data-popen="${p.id}" data-plan-completion-row title="${esc(p.instructions||p.subject)}"><td class="row-number" data-label="#">${index+1}</td><td><strong class="montage-task-name">${esc(p.subject)}</strong><span class="subtext">${esc(p.order)}${p.hard?' · Harde datum':''}</span>${typeof OrderOverview!=='undefined'?`<span class="subtext">${esc(OrderOverview.location(p).title)}</span>`:''}${p.done||p.parked||p.overtimeHours||p.priorityRank?state(p):''}</td><td>${esc(p.action)}</td><td>${esc(p.people.join(', ')||'Niet ingedeeld')}</td><td class="money">${hour(p.hours)}${p.start?`<span class="subtext">${esc(p.start)}</span>`:''}${customerTimingLine(p)}</td><td class="plan-info-actions">${planItemActions(p)}</td></tr>`).join('')}</tbody></table>${rows.length?'':'<p class="empty">Geen activiteiten binnen deze selectie.</p>'}</div>`;}
function card(p){return `<div class="plan-card ${p.parked?'parked':''}" data-popen="${p.id}"><span>${p.order} ${p.hard?'<b class="hard-dot">●</b>':''}</span><strong>${esc(p.subject)}</strong><small>${p.action} · ${hour(p.hours)}</small><small>${esc(p.people.join(', ')||'Niet ingedeeld')}</small>${p.machine?'<small>'+esc(p.machine)+'</small>':''}${state(p)}${planItemActions(p)}</div>`;}
function find(id){ensure();return db.plan.find(p=>p.id===Number(id));}
function timeRegistration(p,timer,montage=false,isCopy=false){
 const controls=isCopy?'':`${timer?`<div class="note">Timer loopt voor planregel ${timer.id}${timer.id===p.id?' · '+new Date(timer.start).toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'}):'. Stop deze bij die activiteit.'}</div>`:''}<div class="actions"><button type="button" class="btn small" data-ptimer="${p.id}" ${timer&&timer.id!==p.id?'disabled':''}>${icon('clock')}${timer?.id===p.id?'Stop timer & controleer':'Start timer'}</button><button type="button" class="btn small" data-ptime="${p.id}" data-add-action>Uren toevoegen</button></div>`;
 if(!montage)return `<section class="box" style="margin-top:24px"><h3>Tijdregistratie</h3><p>Gepland ${hour(p.hours)} · geregistreerd ${hour(p.worked)}</p>${controls}<p class="calc-info">Timer en handmatige registratie worden na controle aan dit planitem toegevoegd. Geen automatische klantmail.</p></section>`;
 return `<section class="box montage-time-registration"><h3>${isCopy?'Klantafspraak':'Tijdregistratie'}</h3>
  <div class="montage-time-row">
   ${isCopy?'':`<p>Gepland ${hour(p.hours)} · <strong>Gewerkt ${hour(p.worked)}</strong></p>`}
   <label><span class="label">Tijd bij klant</span><input class="field" type="time" name="customerTime" value="${esc(p.customerTime||'')}"></label>
   <label><span class="label">Afspraak bij klant</span><select class="field" name="customerTimeType"><option value="">Kies Start of Eind</option><option value="start" ${p.customerTimeType==='start'?'selected':''}>Start</option><option value="end" ${p.customerTimeType==='end'?'selected':''}>Eind</option></select></label>
  </div>${controls}</section>`;
}
const officeDepartment=p=>['Studio','Logistiek'].includes(p.dept);
const officeToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const enteredHours=value=>Number(String(value??'').trim().replace(',','.'));

function officeOrderDetails(p,header,line,number,isCopy){
 const snapshot=line?.approvedSnapshot;
 const orderTitle=header?.title||header?.subject||line?.generalDescription||p.subject;
 const rowNumber=line?.lineNumber||line?.volgnummer||String(p.order||'').match(/-(\d+)$/)?.[1];
 const subject=line?.subject||line?.orderregelOmschrijving||snapshot?.subject||p.subject;
 const memo=line?.memo||line?.regelmemo||snapshot?.memo||line?.description||p.memo;
 const contacts=[
  ['Klant',header?.client||line?.client||p.client],
  ['Contactpersoon',header?.contactName||line?.contactName||p.contactName],
  ['Mail',header?.contactEmail||line?.contactEmail||p.contactEmail],
  ['Gsm',header?.contactMobile||line?.contactMobile||p.contactMobile]
 ];
 return `<section class="box office-plan-order">
  <div class="office-plan-order-header"><h3>Order ${esc((typeof DocumentNumbers==='undefined'?number:DocumentNumbers.order(number))||'—')} · ${esc(orderTitle||'')}</h3>
   <div class="actions">${planLinks(p,false,isCopy)}</div>
  </div>
  <dl class="office-plan-contacts">${contacts.map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value||'—')}</dd></div>`).join('')}</dl>
  <h4>${rowNumber?'Regel '+esc(rowNumber)+' · ':''}${esc(subject||'')}</h4>
  <p class="office-plan-memo"><span class="label">Regelmemo</span>${esc(memo||'—')}</p>
 </section>`;
}

function officePlanEditor(p,isCopy,workday,duration,peers,idx,markDone){
 const linked=typeof OrderPlanning!=='undefined'?OrderPlanning.planLine(db,p):null;
 const number=linked?.number||p.orderNumber||String(p.order||'').split('-')[0];
 const header=linked?.header||(db.orderHeaders||[]).find(h=>String(h.orderNumber)===String(number));
 const lineIds=[p.sourceLineId,p.order,p.orderregelid].filter(Boolean).map(String);
 const line=linked?.line||lineIds.map(id=>(db.orders||[]).find(o=>String(o.id)===id)).find(Boolean);
 const timer=db.planTimer,activeTimer=timer?.id===p.id;
 const staffOptions=[...new Set([...selectableStaff(p.dept),...p.people])];
 const selectedPerson=p.people[0]||(isCopy?sharedStaff[p.dept][0]:'');
 const proofs=['geen proef','opmaak loopt','in proef','proef OK'];
 const projects=p.accessArchiveKey?{orderNumber:number,archiveKey:p.accessArchiveKey}:header||{orderNumber:number};
 if(p.proof&&!proofs.includes(p.proof))proofs.push(p.proof);
 showModal(isCopy?'Planning kopiëren':markDone?'Planitem afmelden':p.subject,`<div class="office-plan-editor">
  ${officeOrderDetails(p,header,line,number,isCopy)}
  ${typeof OrderProjects==='undefined'?'':OrderProjects.panel(projects,'',false)}
  <form id="plan-edit" data-id="${p.id}" data-copy="${isCopy?'yes':'no'}" data-office-plan>
   <section class="box office-plan-options">
    <label class="office-plan-field"><span class="label">Proefstatus</span><select name="proof" class="field">${selectOptions(proofs,p.proof)}</select></label>
    <div class="office-plan-flags">
     <label><input name="hard" type="checkbox" ${p.hard?'checked':''}> Harde datum</label>
     <input class="field" name="deadline" type="text" data-date inputmode="numeric" aria-label="Harde datum" placeholder="dd-mm-jjjj" value="${esc(DateFields.show(p.deadline||''))}">
     <label><input name="parked" type="checkbox" ${p.parked?'checked':''}> Geparkeerd</label>
     <label><input name="done" type="checkbox" ${(p.done||markDone)&&!isCopy?'checked':''}> Item gereed</label>
    </div>
    <div class="office-plan-urgent">
     <label><input type="checkbox" name="forceToday" data-office-spoed> Spoedplanning op vandaag</label>
     <label data-office-spoed-reason hidden><span class="label">Reden voor spoedplanning</span><input class="field" name="forceReason"></label>
    </div>
    <div class="office-plan-hours">
     ${duration}
     ${isCopy?'':`<label><span class="label">Gewerkte uren</span><input class="field" name="workedHours" type="text" inputmode="decimal" placeholder="0,00"><small>Al geregistreerd ${hour(p.worked)}</small></label>
      <button type="button" class="btn small" data-ptimer="${p.id}" ${timer&&!activeTimer?'disabled':''}>${icon('clock')}${activeTimer?'Stop timer':'Start timer'}</button>
      <button type="submit" class="btn small" name="planTimeAction" value="add" data-add-action>Uren toevoegen</button>`}
    </div>
    ${isCopy?'':`<p class="subtext office-timer-note" data-office-timer-note aria-live="polite" ${timer?'':'hidden'}>${activeTimer?'Timer loopt.':timer?'Timer loopt bij een ander planitem.':''}</p>`}
    <div class="office-plan-work-fields">
     ${workday}
     <label><span class="label">${typeof PrintOrderPlanning!=='undefined'&&PrintOrderPlanning.is(p)?'Wie bestelt':'Medewerker'}</span>
      <select name="person" class="field">${selectOptions(['',...staffOptions],selectedPerson)}</select></label>
     <label><span class="label">Starttijd</span><input class="field" name="start" type="time" value="${esc(p.start||'')}"></label>
     ${p.dept==='Logistiek'?`<label><span class="label">Machine</span><select class="field" name="machine">${selectOptions([['','Geen'],...machineChoices(p.machine)],p.machine||'')}</select></label>`:''}
     <label class="office-plan-instructions"><span class="label">Instructies</span><textarea class="field" name="instructions" rows="2">${esc(p.instructions||'')}</textarea></label>
    </div>
   </section>
   ${typeof PrintOrderPlanning!=='undefined'?PrintOrderPlanning.fields(p,'name'):''}
   <p class="note" data-office-plan-error role="alert" hidden></p>
   <div class="actions office-plan-save">
    <button class="btn primary" type="submit" ${isCopy?'data-add-action':markDone?'':'data-save-action'}>${isCopy?'Kopie aanmaken':markDone?'Afmelden':'Wijzigingen opslaan'}</button>
    ${!isCopy&&!markDone?completionButton(p):''}
    ${!isCopy&&markDone&&nextOpenItem(p)?'<button class="btn" type="submit" value="next" data-save-action>Opslaan en volgende</button>':''}
    <button class="btn" type="button" data-action="close">Annuleren</button>
   </div>
  </form>
  ${isCopy?'':planMovement(p,idx,peers.length,'Planning kopiëren')}
 </div>`,p.dept);
 if(typeof OrderProjects!=='undefined')void OrderProjects.hydrate(projects,document.querySelector('[data-order-projects]'));
 if(typeof PrintOrderPlanning!=='undefined')PrintOrderPlanning.hydrate();
}

function open(id,isCopy=false,{markDone=false}={}){const p=find(id);if(!p)return;if(typeof ActionLists!=='undefined')ActionLists.trackPlanning(p);editId=p.id;copy=isCopy;
 const montage=p.dept==='Montage',timer=db.planTimer;
 const workday=`<label><span class="label">Werkdag</span><input class="field" name="date" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" required value="${DateFields.show(p.date)}"></label>`;
 const duration=`<label><span class="label">${montage?'Uren per monteur':'Geplande werkuren'}</span><input class="field" name="hours" type="number" min="${p.accessArchiveKey?0:0.01}" max="1000" step="0.01" required value="${p.hours}"></label>`;
 const peers=db.plan.filter(x=>x.dept===p.dept&&x.date===p.date&&x.people.join('|')===p.people.join('|')).sort((a,b)=>a.sort-b.sort),idx=peers.indexOf(p);
 if(officeDepartment(p))return officePlanEditor(p,isCopy,workday,duration,peers,idx,markDone);
 const linked=typeof OrderPlanning!=='undefined'?OrderPlanning.planLine(db,p):null;
 const projectOrder=linked?.number||p.orderNumber||String(p.order||'').split('-')[0];
 const projectHeader=linked?.header||(db.orderHeaders||[]).find(header=>String(header.orderNumber)===String(projectOrder));
 const projects=p.accessArchiveKey?{orderNumber:projectOrder,archiveKey:p.accessArchiveKey}:projectHeader||{orderNumber:projectOrder};
 const projectPanel=projectOrder&&typeof OrderProjects!=='undefined'?
  OrderProjects.panel(projects,'',false):'';
 showModal(isCopy?'Planactiviteit kopiëren':p.subject,`${montage?'<div class="montage-plan-editor">':''}<div class="plan-detail-links">${planLinks(p,montage,isCopy)}</div>${projectPanel}${typeof OrderOverview!=='undefined'?OrderOverview.locationBlock(p):`<section class="box execution-summary"><h3>Uitvoeringsadres</h3><p>${esc(p.address||'Adres nog niet ingevuld')}</p></section>`}<form id="plan-edit" data-id="${p.id}" data-copy="${isCopy?'yes':'no'}"><div class="box"><h3>Planregel ${isCopy?'nieuw':p.id}</h3><div class="form-grid${montage?' montage-plan-fields':''}">${montage?duration+workday:workday+duration}<label><span class="label">Activiteit</span><input class="field" name="action" readonly value="${esc(p.action)}"></label><label><span class="label">Starttijd (optioneel)</span><input class="field" name="start" type="time" value="${p.start}"></label>${p.dept==='Montage'?`<fieldset class="wide crew-select"><legend>Monteurs toewijzen</legend>${staff.Montage.map(n=>`<label><input type="checkbox" name="people" value="${n}" ${p.people.includes(n)?'checked':''}> ${n}</label>`).join('')}${!isCopy?p.people.filter(n=>!staff.Montage.includes(n)).map(n=>`<input type="hidden" name="people" value="${esc(n)}"><span class="subtext">Bestaande toewijzing: ${esc(n)} (niet meer in de keuzelijst).</span>`).join(''):''}<span class="subtext">Geen keuze = niet ingedeeld. Meerdere monteurs zijn mogelijk.</span></fieldset>`:`<label><span class="label">${typeof PrintOrderPlanning!=='undefined'&&PrintOrderPlanning.is(p)?'Wie bestelt':'Medewerker'}</span><select name="person" class="field">${selectOptions([...staff[p.dept],...(p.people[0]&&!staff[p.dept].includes(p.people[0])?[p.people[0]]:[])],p.people[0])}</select></label>${p.dept==='Logistiek'?`<label><span class="label">Machine</span><select name="machine" class="field">${selectOptions(['Geen','Printer 1','Laminator','Snijplotter','Frees 1'],p.machine||'Geen')}</select></label>`:''}` }<label class="${montage?'montage-plan-instructions':'wide'}"><span class="label">Instructies</span><textarea class="field" name="instructions">${esc(p.instructions)}</textarea></label><label><span class="label">Proefstatus</span><select name="proof" class="field">${selectOptions(['geen proef','in proef','proef OK'],p.proof)}</select></label><label><span class="label">Harde deadline</span><input name="deadline" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" class="field" value="${DateFields.show(p.deadline||p.date)}"></label></div><div class="plan-filterbar" style="padding-bottom:0;border:0"><label><input name="hard" type="checkbox" ${p.hard?'checked':''}> Harde datum</label><label><input name="parked" type="checkbox" ${p.parked?'checked':''}> Geparkeerd</label><label><input name="done" type="checkbox" ${p.done&&!isCopy?'checked':''}> Gereed</label></div></div>${typeof PrintOrderPlanning!=='undefined'?PrintOrderPlanning.fields(p,'name'):''}<details class="box"><summary>Spoedplanning op vandaag</summary><label><input type="checkbox" name="forceToday"> Vandaag geforceerd toestaan</label><input class="field" name="forceReason" placeholder="Reden voor spoedplanning"></details>${montage?timeRegistration(p,timer,true,isCopy):''}<div class="actions"><button class="btn primary" type="submit" ${isCopy?'data-add-action':'data-save-action'}>${icon('check')} ${isCopy?'Kopie aanmaken':'Wijzigingen opslaan'}</button><button class="btn" type="button" data-action="close">Annuleren</button></div></form>${!isCopy?`${montage?'':timeRegistration(p,timer)}${planMovement(p,idx,peers.length,'Planitem kopiëren')}`:''}${montage?'</div>':''}`,`${p.dept} · ${p.order} · ${p.route} · ${p.client}`);
 if(projectPanel)void OrderProjects.hydrate(projects,document.querySelector('[data-order-projects]'));
 if(typeof PrintOrderPlanning!=='undefined')PrintOrderPlanning.hydrate();
}
function planLinks(p,montage,isCopy){return `${p.accessArchiveKey&&p.lineItemsDone===true&&!p.done?
 '<span class="badge">Access: orderregel gereed, planitem open</span>':''}${p.accessArchiveKey&&p.sourcePlanCustomerNumber!==p.customerNumber?
 '<span class="badge">Relatienummer in Access-planning wijkt af</span>':''}${!isCopy&&typeof FoilPlanning!=='undefined'?FoilPlanning.button(p,'btn small primary'):''}<button class="btn small" data-porder="${p.id}">${icon('file')} Order ${p.order}</button><button class="btn small" data-pprint="${p.id}">${icon('download')} Orderoverzicht afdrukken</button><button class="btn small" data-ppdf="${p.id}">Regel-PDF (demo)</button>${!isCopy&&typeof OrderLabels!=='undefined'&&typeof OrderPlanning!=='undefined'?labelButtons(p):''}${state(p)}${montage&&!isCopy&&typeof PlanCompletion!=='undefined'?`<button type="button" class="btn small" data-pcomplete="${p.id}">Afmelden</button>`:''}`;}
function planMovement(p,idx,count,label){return `<div class="actions"><button class="btn small" data-pcopy="${p.id}">${label}</button><button class="btn small" data-pmove="-1" ${idx<=0?'disabled':''}>↑ Omhoog</button><button class="btn small" data-pmove="1" ${idx===count-1?'disabled':''}>↓ Omlaag</button></div><p class="calc-info">Volgorde wijzigen binnen dezelfde dag, afdeling en medewerker(s).</p>`;}
function labelButtons(plan){
 const {line,number}=OrderPlanning.planLine(db,plan);
 return line?OrderLabels.orderButton(number,'',line.route)+OrderLabels.button(line):'';
}
async function order(id,pdf=false){
 const p=find(id);
 if(!p)return;
 if(!pdf&&p.accessArchiveKey&&typeof AccessOrders!=='undefined'&&typeof OrderSearch!=='undefined'){
  if(!OrderSearch.find(p.accessArchiveKey)){
   const number=String(p.orderNumber||p.order||'').split('-')[0];
   await AccessOrders.lookup(number).catch(()=>[]);
  }
  if(!OrderSearch.find(p.accessArchiveKey))await AccessOrders.ensure();
  if(!OrderSearch.find(p.accessArchiveKey)){toast('Order ophalen mislukt.');return;}
  return OrderSearch.preview(p.accessArchiveKey);
 }
 if(!pdf&&typeof OrderOverview!=='undefined')return OrderOverview.open(id);const matching=db.orders.find(o=>o.id===p.order);if(matching&&!pdf){openOrder(matching.id);return;}showModal(pdf?'Regel-PDF · voorbeeld':'Ordergegevens',`<div class="document"><div class="document-top"><div class="document-brand"><img src="assets/logo-stunnenberg.png" alt="Stunnenberg"></div><span class="badge">Fictieve opdracht</span></div><h3>${esc(p.subject)}</h3><div class="kv">${[['Order / volgnummer',p.order],['Klant',p.client],['Werkroute',p.route],['Orderregel-ID',p.orderregelid],['Planitem-ID',p.id],['Activiteit',p.action],['Locatie',p.address],['Monteurs / medewerker',p.people.join(', ')||'Niet ingedeeld']].map(([n,v])=>`<div><span>${n}</span><strong>${esc(v)}</strong></div>`).join('')}</div><div class="line"></div><p>${esc(p.instructions)}</p><p>${esc(p.memo)}</p></div><div class="note">${pdf?'Dit is een PDF-voorbeeld in het portaal. Er is nog geen echt orderbestand gekoppeld.':'Dit is de orderweergave in de demo. Openen van de lokale Access-order vraagt later een aparte koppeling.'}</div><button class="btn" data-popen="${p.id}">Terug naar planitem</button>`,`${p.order} · ${p.route}`);}
function timeForm(id,timerHours){const p=find(id);showModal('Gewerkte tijd vastleggen',`<form id="plan-time" data-id="${p.id}" data-timer="${timerHours===undefined?'no':'yes'}"><div class="box"><h3>${esc(p.subject)}</h3><p>${p.order} · ${p.action}</p></div><label class="label" for="time-hours">Gewerkte uren (decimaal)</label><input class="field" id="time-hours" name="hours" type="number" step="0.01" min="0.01" max="1000" required value="${timerHours===undefined?'':Math.max(.01,timerHours).toFixed(2)}"><label class="label" style="margin-top:15px" for="time-name">Geregistreerd door</label><input class="field" id="time-name" name="name" required value="Demo medewerker"><label class="label" style="margin-top:15px" for="time-note">Toelichting</label><textarea class="field" id="time-note" name="note"></textarea><div class="actions"><button class="btn primary" type="submit" data-add-action>Registratie toevoegen</button><button class="btn" type="button" data-popen="${p.id}">Terug zonder registratie</button></div></form>`,'Controleer de gemeten tijd voordat je opslaat.');}
function move(delta){const p=find(editId);if(p.priorityRank){toast('Deze klus heeft een vaste dagprioriteit. Wijzig die via Orders inplannen.');return;}const peers=db.plan.filter(x=>x.dept===p.dept&&x.date===p.date&&x.people.join('|')===p.people.join('|')).sort((a,b)=>a.sort-b.sort),idx=peers.indexOf(p),q=peers[idx+Number(delta)];if(!q)return;if(q.priorityRank){toast('Deze plek is vastgezet met een dagprioriteit.');return;}[p.sort,q.sort]=[q.sort,p.sort];save();render();open(p.id);toast('Volgorde bijgewerkt.');}
function showSaved(tasks){const first=tasks.filter(r=>r.enabled!==false&&r.date).slice().sort((a,b)=>a.date.localeCompare(b.date)||(a.start||'').localeCompare(b.start||'')||Number(a.sequence||0)-Number(b.sequence||0))[0];if(!first)return;logisticsRequest++;logisticsView='own';dept=first.dept;date=first.date;mode='dag';person='allen';activity=machine='alles';term='';onlyOpen=onlyHard=onlyPark=false;view='Afdelingsplanning';render();window.scrollTo?.({top:0,behavior:'smooth'});}
let accessPlanningLoad=null,accessPlanningError='';
function refreshAccessPlanning(){
 if(clientMode||typeof CloudStorage==='undefined'||!CloudStorage.refreshAccessPlanning||accessPlanningLoad)return;
 accessPlanningError='';
 accessPlanningLoad=CloudStorage.refreshAccessPlanning().catch(error=>{accessPlanningError=error.message;})
  .finally(()=>{accessPlanningLoad=null;if(view==='Afdelingsplanning')render();});
}
function setDept(n){
 refreshAccessPlanning();
 logisticsRequest++;logisticsView=n==='Logistiek'?'own':'priority';proposalAccess=null;
 dept=n;person='allen';activity='alles';machine='alles';term='';onlyOpen=onlyHard=onlyPark=false;mode=n==='Montage'?'8 werkdagen':'dag';
 render();
 if(priorityPage())void LogisticsPriority.refresh();
}
function officePlanError(form,message=''){
 const note=form.querySelector?.('[data-office-plan-error]');
 if(note){note.hidden=!message;note.textContent=message;}
 else if(message)toast(message);
}

function officeTimer(button,form){
 const id=Number(button.dataset.ptimer),timer=db.planTimer;
 const note=form.querySelector('[data-office-timer-note]');
 if(timer){
  if(timer.id!==id||form.dataset.stoppedTimer==='yes')return;
  const input=form.elements.workedHours;
  const manual=enteredHours(input.value);
  if(!Number.isFinite(manual)||manual<0){officePlanError(form,'Controleer de ingevulde gewerkte uren.');return;}
  input.value=(manual+Math.max(.01,(Date.now()-timer.start)/3600000)).toFixed(2).replace('.',',');
  form.dataset.stoppedTimer='yes';
  button.disabled=true;
  button.textContent='Timer gemeten';
  note.textContent='Controleer de gemeten uren en klik op Uren toevoegen.';
  input.focus();
 }else{
  db.planTimer={id,start:Date.now()};
  if(save()===false){db.planTimer=timer;return;}
  button.innerHTML=icon('clock')+'Stop timer';
  note.textContent='Timer loopt.';
 }
 note.hidden=false;
 officePlanError(form);
}

function officeRush(input){
 const form=input.form,workday=form.elements.date;
 const reason=form.querySelector('[data-office-spoed-reason]');
 reason.hidden=!input.checked;
 form.elements.forceReason.required=input.checked;
 if(input.checked){
  form.dataset.previousWorkday=workday.value;
  workday.value=DateFields.show(officeToday());
 }else{
  workday.value=form.dataset.previousWorkday||workday.value;
 }
 workday.dispatchEvent(new Event('change',{bubbles:true}));
}

function nextOpenItem(task){
 if(priorityPage()&&task.dept==='Logistiek')return LogisticsPriority.next(task);
 const employee=task.dept===dept&&task.people?.includes(person)?person:task.people?.[0];
 if(!employee)return null;
 return (db.plan||[]).filter(item=>String(item.id)!==String(task.id)&&item.dept===task.dept&&item.date===task.date&&
  !item.done&&!item.parked&&!item.deleted&&!item.deletedAt&&!/^(cancelled|canceled|geannuleerd|vervallen|verloren|deleted|verwijderd)$/i.test(item.status||'')&&
  item.people?.includes(employee)).sort((a,b)=>(Number(a.priorityRank)||1000000)-(Number(b.priorityRank)||1000000)||a.sort-b.sort)[0]||null;
}

function finishPlanningItem(id){
 const task=find(id);
 if(task?.dept==='Montage'&&typeof PlanCompletion!=='undefined')return PlanCompletion.open(id);
 if(task?.dept==='Logistiek'&&!task.done)return open(id,false,{markDone:true});
}
let pendingRowClick;
function openPlanningRow(event,row){
 if(typeof PlanCompletion==='undefined'||!row.hasAttribute?.('data-plan-completion-row')||!event.detail){
  open(row.dataset.popen);
  return;
 }
 clearTimeout(pendingRowClick);
 if(event.detail===1)pendingRowClick=setTimeout(()=>{if(row.isConnected)open(row.dataset.popen);},520);
}
document.addEventListener('dblclick',event=>{
 if(event.target.closest?.('button, a'))return;
 const row=event.target.closest?.('[data-plan-completion-row]');
 if(!row||typeof PlanCompletion==='undefined')return;
 clearTimeout(pendingRowClick);
 event.preventDefault();
 PlanCompletion.open(row.dataset.popen);
});
document.addEventListener('click',e=>{if(e.target.closest?.('[data-access-planning-reload]')){refreshAccessPlanning();return;}if(e.target.closest?.('[data-foil-open]'))return;const b=e.target.closest('[data-pcomplete],[data-pprint],[data-pdept],[data-pmode],[data-popen],[data-porder],[data-ppdf],[data-pcopy],[data-pmove],[data-ptimer],[data-ptime],[data-pshift],[data-pday],[data-preset]');if(!b)return;if(b.dataset.pdept){setDept(b.dataset.pdept);document.querySelector('[data-pdept][aria-pressed="true"]')?.focus?.();}if(b.dataset.pmode){mode=b.dataset.pmode;render();}if(b.dataset.popen)openPlanningRow(e,b);if(b.dataset.pcomplete)finishPlanningItem(b.dataset.pcomplete);if(b.dataset.porder)order(b.dataset.porder);if(b.dataset.pprint&&typeof OrderOverview!=='undefined')OrderOverview.print(b.dataset.pprint);if(b.dataset.ppdf)order(b.dataset.ppdf,true);if(b.dataset.pcopy)open(b.dataset.pcopy,true);if(b.dataset.pmove)move(b.dataset.pmove);if(b.dataset.ptime)timeForm(b.dataset.ptime);if(b.dataset.ptimer){const form=b.closest?.('[data-office-plan]');if(form)return officeTimer(b,form);ensure();if(db.planTimer){timeForm(b.dataset.ptimer,(Date.now()-db.planTimer.start)/3600000);}else{db.planTimer={id:Number(b.dataset.ptimer),start:Date.now()};save();open(b.dataset.ptimer);toast('Timer gestart in de demo.');}}if(b.dataset.pshift){let d=day(date);if(['8 werkdagen','10 werkdagen'].includes(mode)){d=day(days()[0]);let i=0;while(i<(mode==='10 werkdagen'?10:8)){d.setDate(d.getDate()+Number(b.dataset.pshift));if(d.getDay()!==0&&d.getDay()!==6)i++;}}else d.setDate(d.getDate()+Number(b.dataset.pshift)*(mode==='week'?7:1));date=iso(d);render();}if(b.dataset.pday){date=b.dataset.pday;mode='dag';render();}if(b.dataset.preset)setDept(dept);});
document.addEventListener('change',e=>{const t=e.target;if(t.hasAttribute?.('data-office-spoed'))return officeRush(t);if(t.id==='plan-date'&&DateFields.iso(t.value)){date=DateFields.iso(t.value);render();}if(t.id==='plan-person'){person=t.value;render();}if(t.id==='plan-activity'){activity=t.value;render();}if(t.id==='plan-machine'){machine=t.value;render();}if(t.id==='plan-sort'){sort=t.value;render();}if(t.dataset.pfilter){if(t.dataset.pfilter==='open')onlyOpen=t.checked;if(t.dataset.pfilter==='hard')onlyHard=t.checked;if(t.dataset.pfilter==='park')onlyPark=t.checked;render();}});
document.addEventListener('input',e=>{if(e.target.id==='plan-search'){term=e.target.value;const rs=rows();$('#plan-metrics').innerHTML=metrics(rs);$('#plan-live').innerHTML=body(rs,days());}});
const savingOfficePlans=new WeakSet();

async function savePlanEdit(form,data,p,submitter){
 const isCopy=form.dataset.copy==='yes',office=officeDepartment(p);
 if(office&&savingOfficePlans.has(form))return;
 if(office)officePlanError(form);
 const fail=message=>office?officePlanError(form,message):toast(message);
 const advance=office&&!isCopy&&submitter?.value==='next';
 if(advance&&!data.has('done'))return fail('Vink Item gereed aan om naar de volgende activiteit te gaan.');
 const currentDay=officeToday(),forced=data.has('forceToday'),reason=String(data.get('forceReason')||'').trim();
 const workday=office&&forced?currentDay:data.get('date');
 const deadline=data.get('deadline'),hours=Number(data.get('hours'));
 const rescheduled=isCopy||workday!==p.date;

 if(!workday||(!deadline&&(!office||data.has('hard')))){
  return fail('Vul een geldige werkdag en bij een harde datum ook de deadline in.');
 }
 if(p.priorityRank&&db.plan.some(q=>q.id!==p.id&&q.dept===p.dept&&q.date===workday&&q.priorityRank===p.priorityRank)){
  return fail('Deze vaste dagprioriteit is op de gekozen dag al bezet.');
 }
 if(Number(p.overtimeHours||0)>hours)return fail('De duur is korter dan het ingeplande overwerk. Pas dit aan via Orders inplannen.');
 if(rescheduled&&workday<currentDay)return fail('Nieuw werk kan niet in het verleden worden ingepland.');
 if(workday===currentDay&&(rescheduled||office&&forced)&&(!forced||!reason)){
  return fail('Vandaag plannen vereist expliciet forceren met een reden.');
 }
 let prepress=null;
 if(typeof PrintOrderPlanning!=='undefined'&&PrintOrderPlanning.is(p)){
  prepress=PrintOrderPlanning.values({
   ...PrintOrderPlanning.readDelivery(form,p),date:workday,purchaseItem:data.get('purchaseItem'),purchaseSupplier:data.get('purchaseSupplier'),
   productionStartDate:data.get('productionStartDate'),purchaseExpectedDate:data.get('purchaseExpectedDate')
  },[data.get('person')].filter(Boolean));
  const errors=PrintOrderPlanning.errors({...p,...prepress,date:workday},isCopy?null:p);
  if(errors.length)return fail(errors.join(' '));
 }
 const customerTime=String(data.get('customerTime')||'').trim(),customerTimeType=String(data.get('customerTimeType')||'');
 if(p.dept==='Montage'&&(customerTime||customerTimeType)&&(!/^([01]\d|2[0-3]):[0-5]\d$/.test(customerTime)||!['start','end'].includes(customerTimeType))){
  return fail('Vul de tijd bij de klant in en kies Start of Eind.');
 }
 const rawHours=office&&!isCopy?String(data.get('workedHours')||'').trim():'';
 const workedHours=enteredHours(rawHours);
 const addHours=Boolean(rawHours||office&&submitter?.value==='add'||form.dataset.stoppedTimer==='yes');
 if(addHours&&(!/^\d+(?:[.,]\d{1,2})?$/.test(rawHours)||workedHours<=0||workedHours>1000)){
  return fail('Vul voor gewerkte uren een positief getal in, bijvoorbeeld 0,25.');
 }

 const backup=office||p.accessArchiveKey?{plan:structuredClone(db.plan),timer:db.planTimer,date}:null;
 let target=p;
 if(isCopy){
  target=structuredClone(p);
  for(const key of ['foilLayout','montageReports','mobileStatus','mobileRest','accessInvoiceDraft'])delete target[key];
  target.id=typeof CloudStorage!=='undefined'?CloudStorage.nextPlanId():Math.max(...db.plan.map(p=>p.id))+1;
  Object.assign(target,{sort:Math.max(...db.plan.map(p=>p.sort))+1,worked:0,logs:[],done:false,priorityRank:null,priorityNote:'',overtimeHours:0});
  db.plan.push(target);
 }
 if(workday===currentDay&&(rescheduled||office&&forced)){
  Object.assign(target,{forcedToday:true,forcedTodayOn:currentDay,forcedTodayReason:reason});
 }
 const done=data.has('done');
 const selectedPerson=data.get('person');
 const people=p.dept==='Montage'?data.getAll('people'):
  office&&selectedPerson&&selectedPerson===p.people[0]?[...p.people]:[selectedPerson].filter(Boolean);
 Object.assign(target,{date:workday,hours,people});
 if(prepress)Object.assign(target,prepress);
 if(p.dept==='Montage')Object.assign(target,{customerTime,customerTimeType});
 Object.assign(target,{
  start:data.get('start'),instructions:data.get('instructions'),hard:data.has('hard'),deadline,parked:data.has('parked'),
  done,doneDate:done?(office&&target.doneDate||new Date().toISOString()):null
 });
 if(p.dept==='Logistiek')target.machine=data.get('machine')==='Geen'?'':data.get('machine');
 if(addHours){
  target.logs=[...(target.logs||[]),{hours:workedHours,name:target.people[0]||'Medewerker',note:'',date:workday}];
  target.worked=Number(((Number(target.worked)||0)+workedHours).toFixed(2));
  if(form.dataset.stoppedTimer==='yes'&&db.planTimer?.id===target.id)db.planTimer=null;
 }
 const proof=data.get('proof');
 if(typeof OrderPlanning!=='undefined'&&typeof OrderPlanning.recordProof==='function'&&['geen proef','opmaak loopt','in proef','proef OK'].includes(proof)){
  OrderPlanning.recordProof(db,target,proof);
 }else if(proof!==null)db.plan.filter(x=>x.order===target.order&&x.route===target.route).forEach(x=>x.proof=proof);
 const targetId=target.id;
 date=workday;
 if(save()===false){
  if(backup){db.plan=backup.plan;db.planTimer=backup.timer;date=backup.date;}
  return;
 }
 let centralConfirmed=true;
 let message=isCopy?'Planitem gekopieerd.':addHours?'Gewerkte uren toegevoegd.':'Wijzigingen opgeslagen.';
 if(target.central&&typeof CloudStorage!=='undefined'&&typeof CloudStorage.sync==='function'){
  savingOfficePlans.add(form);
  for(const button of form.querySelectorAll?.('[type="submit"]')||[])button.disabled=true;
  try{
   if(target.accessArchiveKey&&CloudStorage.saveAccessPlanning)await CloudStorage.saveAccessPlanning(target);
   else await CloudStorage.sync();
  }
  catch(error){
   centralConfirmed=false;
   if(target.accessArchiveKey&&backup){
    db.plan=backup.plan;db.planTimer=backup.timer;date=backup.date;
    return fail(error.message||'Centraal opslaan mislukt.');
   }
   message='In deze browser opgeslagen. Centrale opslag is nog niet bevestigd.';
  }
  finally{savingOfficePlans.delete(form);}
 }
 render();
 if(form.isConnected!==false){
  const next=advance&&centralConfirmed?nextOpenItem(target):null;
  if(next)open(next.id,false,{markDone:true});
  else if((advance||priorityPage()&&target.dept==='Logistiek'&&done)&&centralConfirmed)closeModal();
  else open(targetId,false,{markDone:advance});
 }
 toast(office||target.central?message:isCopy?'Planitem gekopieerd.':'Planitem bijgewerkt. Er is niets naar Access of klanten verstuurd.');
}

document.addEventListener('submit',async e=>{
 const f=e.target;
 if(!['plan-edit','plan-time'].includes(f.id))return;
 e.preventDefault();ensure();
 if(f.id==='plan-edit'&&typeof PrintOrderPlanning!=='undefined')PrintOrderPlanning.syncExecutionDate(f.querySelector?.('[name="date"]'));
 const data=DateFields.form(f),p=find(f.dataset.id);
 if(!p)return;
 if(f.id==='plan-edit'){void savePlanEdit(f,data,p,e.submitter);return;}
 const hours=Number(data.get('hours'));
 if(!Number.isFinite(hours)||hours<=0)return;
 const previous=p.accessArchiveKey?structuredClone(p):null;
 p.logs.push({hours,name:data.get('name'),note:data.get('note'),date:p.date});
 p.worked=Number((p.worked+hours).toFixed(2));
 if(f.dataset.timer==='yes')db.planTimer=null;
 if(previous&&typeof CloudStorage!=='undefined'&&CloudStorage.saveAccessPlanning){
  try{await CloudStorage.saveAccessPlanning(p);}
  catch(error){Object.assign(p,previous);toast(error.message||'Gewerkte uren opslaan mislukt.');return;}
 }
 save();render();open(p.id);toast('Gewerkte uren toegevoegd.');
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-popen]:not(button)'))open(e.target.dataset.popen);});
function demoVehicleData(task){
 const sample=initial.find(p=>p.vehicleData&&p.order===task.order&&p.client===task.client&&p.vehicle===task.vehicle);
 return sample?.vehicleData;
}
return {showSaved,page,ensure,rows,open,orderPanel,hydrateOrderPanel,days,available,used,hoursOverview,setDept,headerDate,department:()=>dept,proposalPage,selectLogisticsDate,nextOpenItem,canComplete,completionButton,demoVehicleData,dayLoad:departmentLoad};
})();

// Direct link after the Planning module has been initialised.
function openMontageFromLink(){if(clientMode)return;const dept={'#montage':'Montage','#studio':'Studio','#logistiek':'Logistiek'}[window.location?.hash];if(!dept)return;view='Afdelingsplanning';Planning.setDept(dept);}
window.addEventListener?.('hashchange',openMontageFromLink);
openMontageFromLink();
