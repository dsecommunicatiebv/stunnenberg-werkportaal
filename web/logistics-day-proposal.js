const LogisticsDayProposal=(()=>{
 const shift=[[495,600],[615,750],[780,900],[915,990]];
 const workOrder=['prepress','preprint','saw','mill','print','cut','laminate','flat','pel','apply','bend','complete','control','pack','delivery'];
 const batchWork=new Set(['print','cut','flat','pel']);
 const helperWork=new Set(['laminate','pel','pack','delivery']);
 const labels={control:'Onderdelen controleren',pack:'Inpakken voor montage'};
 const inactive=item=>item.deleted||item.deletedAt||item.parked||/^(cancelled|canceled|vervallen|geannuleerd|verloren|deleted|verwijderd)$/i.test(item.status||'');
 const mounting=item=>item.dept==='Montage'&&(['workshop','location'].includes(item.workCode)||/werkplaats|^(?:montage op )?locatie$/i.test(item.action||''));
 const route=value=>/^(drukwerk|drij)$/i.test(value||'')?'Drukwerk':'Belettering';
 const clock=value=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value||'')?Number(value.slice(0,2))*60+Number(value.slice(3)):null;
 const clockText=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 const dateAt=date=>new Date(date+'T12:00:00Z');
 const isoDate=value=>{
  if(!/^20\d\d-\d\d-\d\d$/.test(value||''))return '';
  const parsed=dateAt(value);
  return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===value?value:'';
 };
 const weekday=date=>dateAt(date).getUTCDay()%6!==0;
 const minutes=value=>Number.isFinite(Number(value))&&Number(value)>0?Math.ceil(Number(value)*60-1e-8):0;
 function workday(date,amount){
  const day=dateAt(date),direction=Math.sign(amount);
  for(let todo=Math.abs(amount);todo;){
   day.setUTCDate(day.getUTCDate()+direction);
   if(day.getUTCDay()%6!==0)todo--;
  }
  return day.toISOString().slice(0,10);
 }
 function workingDays(start,end){
  let count=0;
  for(let date=start;date<end&&count<366;date=workday(date,1))count++;
  return count;
 }
 const assignedToLuc=plan=>(plan.people||[]).some(name=>/^lu[ck]$|^luuk$/i.test(name.trim()));
 const rank=code=>workOrder.includes(code)?workOrder.indexOf(code):workOrder.indexOf('control')-.5;
 const planWorkCode=(plan,works)=>plan.workCode||works.find(([,label])=>label===plan.action)?.[0]||
  (/prepress/i.test(plan.action||'')?'prepress':/onderdelen controleren/i.test(plan.action||'')?'control':'');
 const rowFor=(line,plan)=>String(plan.sourceLineId||plan.order)===String(line.id);
 const earlier=(a,b)=>a.localeCompare(b);
 const openPlan=plan=>!inactive(plan)&&!plan.done;
 const dateLabel=date=>date?DateFields.show(date):'—';
 const amount=n=>Math.floor(n/60)+' u '+String(n%60).padStart(2,'0')+' min';
 function designRisk(ready,target,deadline,productionMinutes){
  if(!isoDate(ready)||!isoDate(deadline))return '';
  if(ready>=deadline||workingDays(ready,deadline)*435<productionMinutes)
   return 'Tussen het verwachte proefakkoord en de uiterste klaar-datum past het productiewerk naar verwachting niet. Versnel opmaak of proef, regel extra capaciteit of herbevestig de afspraak.';
  if(isoDate(target)&&(ready>=target||workingDays(ready,target)*435<productionMinutes))
   return 'De voorkeursdatum voor productiegereed is krap. Controleer wanneer de proef akkoord kan zijn.';
  return '';
 }

 function inputOrders(data,planning,{forecastNumber,forecastLineIds,customerDue,date,estimates}={}){
  const source=(data.plan||[]).filter(item=>!item.deleted&&!item.deletedAt);
  const fixed=source.filter(openPlan);
  const candidates=[],waiting=[],forecasts=[];
  for(const line of data.orders||[]){
   if(!line.orderNumber||inactive(line)||line.productionDone||planning.invoiced(line))continue;
   const number=String(line.orderNumber),orderLine=line.lineNumber?number+'-'+line.lineNumber:String(line.id);
   const header=(data.orderHeaders||[]).find(item=>String(item.orderNumber)===number);
   if(header&&(inactive(header)||planning.invoiced(header)))continue;
   const related=source.filter(item=>route(item.route)===route(line.route)&&rowFor(line,item));
   const logistics=related.filter(item=>item.dept==='Logistiek'&&!item.deleted&&!item.deletedAt);
   let calculated,allWork;
   try{allWork=planning.proposals(line);calculated=allWork.filter(task=>task.dept==='Logistiek');}
   catch{waiting.push({orderLine,client:line.client||header?.client,reason:'Controleer de calculatie: productie-uren konden niet worden gelezen.'});continue;}
   if(!calculated.length&&!logistics.length)continue;
   const entry={id:String(line.id),number,orderLine,route:line.route,client:line.client||header?.client||'—',subject:line.subject||header?.title||'—',tasks:[]};
   const appointments=related.filter(item=>mounting(item)&&openPlan(item)&&isoDate(item.date));
   const bookedInstallation=appointments.map(item=>item.date).sort()[0];
   const expectsMount=!!bookedInstallation||['locatie','werkplaats'].includes(line.executionMode);
   const forecastLine=forecastNumber===number&&(!forecastLineIds||forecastLineIds.has(String(line.id)));
   const requested=forecastLine?isoDate(customerDue):'';
   const installation=bookedInstallation||(expectsMount?requested:'');
   const settings=data.orderPlanningSettings?.[route(line.route)+':'+number];
   const scheduledShipping=logistics.filter(item=>openPlan(item)&&planWorkCode(item,planning.works)==='delivery')
    .map(item=>isoDate(item.date)).filter(Boolean).sort()[0];
   const shipping=scheduledShipping||requested||isoDate(settings?.due)||isoDate(line.dueISO)||isoDate(header?.dueISO);
   entry.target=installation?workday(installation,-2):expectsMount?'':shipping;
   entry.deadline=installation?workday(installation,-1):expectsMount?'':shipping;
   if(installation&&scheduledShipping){
    entry.target=[entry.target,scheduledShipping].sort()[0];
    entry.deadline=[entry.deadline,scheduledShipping].sort()[0];
   }
   if(requested&&entry.target){
    entry.target=[entry.target,requested].sort()[0];
    entry.deadline=[entry.deadline,requested].sort()[0];
   }
   const proof=planning.proofState?.(related);
   const proofOk=proof?proof.state==='proef ok'||proof.state==='geen proef'||!proof.state&&
    !allWork.some(task=>task.code==='design'||task.dept==='Studio')&&!related.some(task=>task.dept==='Studio'):
    related.some(item=>!inactive(item)&&/^proef\s*ok$/i.test(String(item.proof||'').trim()))&&
    !related.some(item=>!inactive(item)&&/^in proef$/i.test(String(item.proof||'').trim()));
   const expected=isoDate(settings?.proofExpected)||isoDate(settings?.designReady)||related.filter(item=>item.dept==='Studio')
    .map(item=>isoDate(item.date)).filter(Boolean).sort().at(-1);
   const release=expected?workday(expected,1):'';
   const canForecast=forecastLine&&release&&release<=date;
   if(!proofOk){
    const risk=designRisk(expected&&[expected,date].sort().at(-1),entry.target,entry.deadline,calculated.reduce((sum,task)=>sum+minutes(task.hours),0));
    if(risk)forecasts.push(orderLine+' · '+risk);
   }
   let reason='';
   if(typeof OrderPO!=='undefined'&&!OrderPO.forGroup(data,{number,lines:[line]}).orderAllowed)reason='Wacht op PO-vrijgave';
   else if(!proofOk&&!canForecast)reason='Wacht op proef OK'+(release?' · eerste productiedag in het voorstel '+dateLabel(release):'');
   else if(expectsMount&&!installation)reason='Montagedatum ontbreekt';
   else if(!installation&&!shipping)reason='Leverdatum ontbreekt';
   if(reason){waiting.push({...entry,reason});continue;}
   entry.requiresProof=!proofOk;
   entry.release=entry.requiresProof?release:'';
   const tasks=new Map();
   for(const action of calculated){
    const current=tasks.get(action.code);
    if(current)current.minutes+=minutes(action.hours);
    else tasks.set(action.code,{code:action.code,label:action.action,minutes:minutes(action.hours),machine:action.machine});
   }
   for(const plan of logistics){
    const code=planWorkCode(plan,planning.works)||'plan-'+plan.id;
    if(forecastLine&&plan.forecastMilestone)continue;
    const current=tasks.get(code)||{code,label:plan.action,minutes:0,machine:plan.machine};
    current.recorded??=[];
    current.recorded.push(plan);
    tasks.set(code,current);
   }
   if(expectsMount){
    for(const code of ['control','pack'])if(!tasks.has(code)){
     const estimate=forecastLine?Number(estimates?.[code])||0:0;
     tasks.set(code,{code,label:labels[code],minutes:estimate});
    }
   }
   if(typeof OrderPO!=='undefined'&&!OrderPO.forGroup(data,{number,lines:[line]}).deliveryAllowed)
    if(tasks.has('delivery'))tasks.get('delivery').blocked='Wacht op afzonderlijke aflevervrijgave';
   entry.tasks=[...tasks.values()].sort((a,b)=>rank(a.code)-rank(b.code)).flatMap(task=>{
    const recorded=task.recorded||[],done=recorded.filter(plan=>plan.done).reduce((sum,item)=>sum+minutes(item.hours),0);
    const open=recorded.filter(plan=>!plan.done);
    const output=open.map(item=>({...task,label:item.action||task.label,minutes:minutes(item.hours),plan:item,
     blocked:inactive(item)?'Werkstap staat geparkeerd':task.blocked}));
    const remainder=Math.max(0,task.minutes-done-open.reduce((sum,item)=>sum+minutes(item.hours),0));
    if(!recorded.length||remainder>0)output.push({...task,minutes:recorded.length?remainder:task.minutes});
    return output;
   });
   if(entry.tasks.length)candidates.push(entry);
  }
  return {candidates,waiting,fixed,forecasts};
 }

 function freeSlots(busy,earliest){
  const slots=[];
  for(const [from,until] of shift){
   let start=Math.max(from,earliest);
   for(const block of busy){
    if(block.end<=start||block.start>=until)continue;
    if(block.start>start)slots.push([start,block.start]);
    start=Math.max(start,block.end);
   }
   if(start<until)slots.push([start,until]);
  }
  return slots;
 }

 function build(data,date,planning,capacity,options){
  const {candidates,waiting,fixed,forecasts}=inputOrders(data,planning,{...options,date});
  const reservations=fixed.filter(task=>task.date===date);
  const lucReservations=reservations.filter(assignedToLuc);
  const unplaced=lucReservations.filter(task=>clock(task.start)===null||minutes(task.hours)===0);
  const proposed=[];
  const rosterMinutes=!weekday(date)?0:capacity?.available<=0?0:
   Math.max(0,Math.min(435,435+Math.min(0,Math.round((capacity?.adjustment||0)*60))));
  const maxMinutes=Math.min(rosterMinutes,options?.minuteBudget??435);
  let remaining=maxMinutes;
  const targetGaps=entry=>workingDays(date,entry.target)*435-entry.tasks.reduce((n,task)=>n+task.minutes,0);
  const compare=(a,b)=>earlier(a.deadline,b.deadline)||targetGaps(a)-targetGaps(b)||a.id.localeCompare(b.id,'nl',{numeric:true});
  const readyAt=new Map(candidates.map(entry=>[entry.id,shift[0][0]]));
  const pending=new Map(candidates.map(entry=>[entry.id,entry.tasks.map(task=>
   task.plan?.date<date?{...task,plan:null}:task)]));
  const planned=[],blocked=[];
  const fixedTimes=reservations.filter(task=>clock(task.start)!==null&&minutes(task.hours)>0)
   .map(task=>({start:clock(task.start),end:clock(task.start)+minutes(task.hours),machine:task.machine,luc:assignedToLuc(task)}));
  const existingLuc=lucReservations.reduce((sum,item)=>sum+minutes(item.hours),0);
  remaining=Math.max(0,remaining-existingLuc);
  let progress=true;
  while(progress&&(!unplaced.length||options?.tentative)){
   progress=false;
   for(const entry of [...candidates].sort(compare)){
    const queue=pending.get(entry.id),task=queue[0];
    if(!task||task.blocked)continue;
    if(task.plan){
     if(task.plan.date!==date||clock(task.plan.start)===null||!task.minutes)continue;
     const start=clock(task.plan.start),end=start+task.minutes;
     if(readyAt.get(entry.id)>start)continue;
     readyAt.set(entry.id,end);
     queue.shift();
     planned.push({...entry,...task,start,end});
     progress=true;
     continue;
    }
    if(!task.minutes||!remaining||options?.tentative&&options.forecastLineIds.has(entry.id)&&date>entry.deadline)continue;
    const overlaps=fixedTimes.filter(slot=>slot.luc||task.machine&&task.machine===slot.machine)
     .concat(proposed).sort((a,b)=>a.start-b.start);
    const slots=freeSlots(overlaps,readyAt.get(entry.id));
    const full=task.minutes<=remaining&&slots.find(([start,end])=>end-start>=task.minutes);
    const slot=full||(options?.tentative&&batchWork.has(task.code)&&slots[0]);
    if(!slot)continue;
    const [start,limit]=slot,used=Math.min(task.minutes,remaining,limit-start),end=start+used;
    proposed.push({...entry,...task,minutes:used,start,end});
    readyAt.set(entry.id,end);
    if(used===task.minutes)queue.shift();
    else queue[0]={...task,minutes:task.minutes-used};
    remaining-=used;
    progress=true;
   }
  }
  for(const entry of candidates){
   const queue=pending.get(entry.id);
   if(!queue.length)continue;
   const first=queue[0];
   const reason=first.blocked||(first.plan?
    first.plan.date>date?'Wacht op ingeplande stap op '+dateLabel(first.plan.date):'Controleer de bestaande tijd of werkvolgorde':
    !first.minutes?'Duur ontbreekt':'Geen passend tijdvak');
   blocked.push({...entry,label:first.label,reason,remaining:queue.reduce((sum,task)=>sum+task.minutes,0),
    flexibleMinutes:queue.filter(task=>!task.plan&&!task.blocked).reduce((sum,task)=>sum+task.minutes,0),
    help:entry.deadline<=date&&!first.blocked&&!first.plan&&helperWork.has(first.code)?first.minutes:0});
  }
  const tomorrow=workday(date,1);
  const bookedTomorrow=fixed.filter(task=>task.date===tomorrow&&assignedToLuc(task)).reduce((sum,task)=>sum+minutes(task.hours),0);
  const tomorrowShortage=Math.max(0,bookedTomorrow+blocked.filter(row=>row.deadline<=tomorrow)
   .reduce((sum,row)=>sum+row.flexibleMinutes,0)-remaining-435);
  return {proposed:[...planned,...proposed].sort((a,b)=>a.start-b.start||compare(a,b)),waiting,blocked:blocked.sort(compare),forecasts,
   remaining,maxMinutes,unplaced,tomorrow,tomorrowShortage};
 }

 function forecast(data,order,rows,dates,planning,capacity,target){
  const ids=new Set(order.lines.map(line=>String(line.id))),number=String(order.number);
  const model={
   ...data,
   orders:[...(data.orders||[]).filter(line=>!ids.has(String(line.id))),...order.lines.map(line=>({...line,orderNumber:number,dueISO:order.due}))],
   orderPlanningSettings:{...(data.orderPlanningSettings||{}),[order.key]:{proofExpected:order.proofExpected,due:order.due}}
  };
  const existing=new Set((data.plan||[]).map(row=>row.id));
  const pendingRows=rows.filter(row=>row.dept==='Logistiek'&&row.enabled===false&&!row.done&&!row.parked);
  const forecastPlanning={...planning,proposals:line=>ids.has(String(line.id))?
   pendingRows.filter(row=>String(row.lineId)===String(line.id)):planning.proposals(line)};
  let simulated=[...(data.plan||[]),...rows.filter(row=>row.enabled&&row.date&&!row.parked&&!existing.has(row.planId)&&
   (row.dept==='Montage'||row.code==='delivery')).map(row=>({
    sourceLineId:row.lineId,orderNumber:number,route:order.route,dept:row.dept,workCode:row.code,date:row.date,forecastMilestone:true
   }))];
  const blocks=[];
  let pending=[],untimed=false;
  const days=[...new Set(dates)].sort().filter(date=>date>=planning.today()&&date>=order.proofExpected&&date<=order.due);
  for(const date of days){
   const roster=capacity.person('Luc',date);
   const result=build({...model,plan:simulated},date,forecastPlanning,roster,{
    forecastNumber:number,forecastLineIds:ids,customerDue:order.due,estimates:{control:15,pack:15},tentative:true,
    minuteBudget:Number.isFinite(roster?.available)?Math.max(0,Math.floor(roster.available*60*target)):0
   });
   if(date>order.proofExpected&&result.unplaced.length)untimed=true;
   for(const row of result.proposed){
    if(ids.has(row.id))blocks.push({line:row.id,code:row.code,label:row.label,date,minutes:row.minutes,target:row.target,deadline:row.deadline});
    if(row.plan)simulated=simulated.filter(plan=>plan!==row.plan);
    simulated.push({sourceLineId:row.id,order:row.orderLine,route:row.route,dept:'Logistiek',
     workCode:row.code,action:row.label,proof:row.plan?.proof,done:true,hours:row.minutes/60});
   }
   pending=[...result.waiting,...result.blocked].filter(row=>ids.has(row.id))
    .map(row=>({line:row.id,label:row.label||'',reason:row.reason}));
  }
  return {blocks,pending,untimed};
 }

 let day='';
 function selectDay(value){
  day=isoDate(value)||OrderPlanning.today();
  if(day<OrderPlanning.today())return;
  if(typeof PlanningCapacity!=='undefined')void PlanningCapacity.ensure([day]);
  if(typeof LogisticsOrderProposal!=='undefined')void LogisticsOrderProposal.loadOnce(true);
 }
 function page(){
  if(!day)selectDay();
  if(day<OrderPlanning.today())return '<section class="panel logistics-view-access"><h2>Dagvoorstel logistiek</h2>'+
   '<p>Een dagvoorstel kan vanaf vandaag worden gemaakt.</p><button type="button" class="btn" data-logistics-proposal-today>Vandaag</button></section>';
  const capacity=typeof PlanningCapacity==='undefined'?null:PlanningCapacity.person('Luc',day);
  const data=typeof LogisticsOrderProposal==='undefined'?db:LogisticsOrderProposal.withConfirmed(db);
  const result=build(data,day,OrderPlanning,capacity);
  const help=result.blocked.filter(row=>row.help>0);
  const risks=[...result.blocked,...result.waiting].filter(row=>row.deadline&&row.deadline<=day);
  const warnings=[
   result.unplaced.length?'Bestaand werk voor Luc mist een starttijd of duur. Vul dit eerst aan om dubbele planning te voorkomen.':'',
   risks.length?risks.length+' orderregel(s) bereiken hun uiterste klaar-datum zonder compleet dagvoorstel.':'',
   result.tomorrowShortage?'Tot en met '+dateLabel(result.tomorrow)+' past naar schatting '+amount(result.tomorrowShortage)+' werk niet binnen de beschikbare tijd.':'',
   help.length?'Hulp vragen: '+help.map(row=>row.orderLine+' · '+row.label+' · '+amount(row.help)).join('; '):'',
   ...result.forecasts,
   !capacity?'Beschikbaarheid van Luc is nog niet opgehaald. Voorlopig is zijn standaardwerkdag gebruikt.':''
  ].filter(Boolean);
  return '<section class="heading plan-department-heading logistics-priority-heading"><div><h2>Dagvoorstel logistiek</h2>'+
   '<p>Gebaseerd op proefakkoord, calculatie en geplande montage of levering. Bekijk het voorstel voordat Luc ermee werkt.</p></div></section>'+
   '<section class="panel logistics-proposal"><div class="logistics-actions"><label>Werkdag <input class="field" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" data-logistics-proposal-date data-date-min="'+esc(OrderPlanning.today())+'" value="'+esc(DateFields.show(day))+'"></label>'+
   '<button type="button" class="btn" data-logistics-proposal-today>Vandaag</button>'+
   '<span>Luc · '+esc(amount(result.maxMinutes))+' beschikbaar · '+esc(amount(result.remaining))+' over</span></div>'+
   warnings.map(warning=>'<p class="note">'+esc(warning)+'</p>').join('')+
   '<div class="table-scroll"><table class="logistics-queue"><thead><tr><th>Volgorde</th><th>Tijd</th><th>Order–volgnr.</th><th>Klant</th><th>Handeling</th>'+
   '<th>Streefdatum klaar</th><th>Uiterlijk klaar</th></tr></thead><tbody>'+
   result.proposed.map((row,index)=>'<tr><th scope="row"><span class="logistics-rank">'+(index+1)+'</span></th><td>'+clockText(row.start)+'–'+clockText(row.end)+
    '</td><td>'+esc(row.orderLine)+'</td><td>'+esc(row.client)+'</td><td><strong>'+esc(row.label)+'</strong><span class="subtext">'+esc(row.subject)+
    '</span></td><td>'+esc(dateLabel(row.target))+'</td><td>'+esc(dateLabel(row.deadline))+'</td></tr>').join('')+'</tbody></table></div>'+
   (!result.proposed.length?'<p class="empty">Geen uitvoerbare stappen met een passend tijdvak voor deze dag.</p>':'')+
   '<details '+(risks.length?'open':'')+'><summary>Open werk en blokkades ('+(result.waiting.length+result.blocked.length)+')</summary>'+
   '<ul>'+[...result.blocked,...result.waiting].map(row=>'<li>'+esc([row.orderLine,row.client,row.label,row.reason,row.deadline&&'uiterlijk '+dateLabel(row.deadline)].filter(Boolean).join(' · '))+'</li>').join('')+'</ul></details></section>';
 }
 function changeWorkday(value,focusSelector){
  Planning.selectLogisticsDate(value||OrderPlanning.today(),focusSelector);
 }
 document.addEventListener('click',event=>{
  const selector='[data-logistics-proposal-today]';
  if(typeof Planning!=='undefined'&&Planning.proposalPage()&&event.target.closest?.(selector))changeWorkday(undefined,selector);
 });
 document.addEventListener('change',event=>{
  if(typeof Planning!=='undefined'&&Planning.proposalPage()&&event.target.hasAttribute?.('data-logistics-proposal-date')){
   if(event.target.validity.valid)changeWorkday(event.target.value,'[data-logistics-proposal-date]');
  }
 });
 return {page,build,forecast,selectDay,workday,designRisk};
})();
