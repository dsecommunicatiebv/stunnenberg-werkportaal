// Browser-local order/work planning. Calculation input is read, never edited here.
const OrderPlanning=(()=>{
 const works=[
  ['design','Opmaak / ontwerp','Studio',''],['prepress','Prepress','Logistiek',''],
  ['preprint','Preprint','Logistiek',''],['external','Werk derden','Logistiek',''],
  ['print','Printen Colorado','Logistiek','Colorado'],['laminate','Lamineren','Logistiek','Laminator'],
  ['flat','Snijden / contouren vlakbed','Logistiek','Summa F1612'],['cut','Snijden Summa rol','Logistiek','Summa rol'],
  ['pel','Pellen','Logistiek',''],['saw','Zagen','Logistiek','Frees / zaag'],['mill','Frezen','Logistiek','Frees / zaag'],
  ['bend','Buigen','Logistiek',''],['apply','Appliceren','Logistiek',''],['complete','Completeren / afwerken','Logistiek',''],
  ['spray','Spuiten','Montage',''],['tint','Ramen tinten','Montage',''],['pack','Verpakken','Logistiek',''],
  ['workshop','Werkplaats / montage','Montage',''],['travel','Reizen','Montage',''],
  ['location','Montage op locatie','Montage',''],['delivery','Afleveren / verzenden','Logistiek',''],
  ['other','Andere werkzaamheden','Logistiek','']
 ];
 const isExternal=row=>row.code==='external'||row.code==='prepress'&&Boolean(row.purchaseSupplier||row.purchaseExternal);
 function workOrder(row){
  const code=isExternal(row)?'external':row.code==='cut'?'flat':row.code;
  return works.findIndex(work=>work[0]===code)+1;
 }
 const canDivide=row=>['design','workshop','location'].includes(row.code);
 const montageCrew=row=>row.dept==='Montage'&&['workshop','location'].includes(row.code);
 const people={Studio:['Jennifer','Luc'],Logistiek:['Luc','Jennifer'],Montage:['Berry','Jeffrey','John','Thom']};
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const preferredDepartment=dept=>dept==='Studio'||dept==='Logistiek'?people[dept].slice(0,1):[];
 const preferred=code=>preferredDepartment(works.find(w=>w[0]===code)?.[2]);
 function candidateCrew(r,date,capacity){if(r.dept!=='Logistiek'||r.people?.length!==1||r.people[0]!=='Luc')return r.people||[];const luc=capacity.person('Luc',date),jennifer=capacity.person('Jennifer',date);return luc&&luc.available<=0&&jennifer?.available>0?['Jennifer']:r.people;}
 const uid=()=>crypto.randomUUID(),num=v=>v===''||v==null?NaN:Calculation.decimal(v),round=v=>Math.round(v*10000)/10000,rank=r=>Number(r.priorityRank)>0?Number(r.priorityRank):1000000;
 const orderNo=p=>p.orderNumber?String(p.orderNumber):String(p.order||p.id||'').split('-')[0];
 const route=p=>['drukwerk','drij'].includes(String(p.route||'').toLowerCase())?'Drukwerk':'Belettering';
 const same=(p,g)=>p.planningGroup===g.key||(!p.planningGroup&&orderNo(p)===g.number&&route(p)===g.route);
 function invoiced(r){return !!r&&(r.invoiced===true||!!r.invoicedAt||['invoiced','factuur','gefactureerd','billed'].includes(String(r.status||'').toLowerCase())||[r.invoiceNumber,r.factuurnummer,r.invoice].some(v=>/^(?:[A-Za-z]{0,12}[-/ ]*)?\d[\w/-]*$/.test(String(v||'').trim())&&!['0','—','-'].includes(String(v).trim())));}
 function cancelled(r){return ['cancelled','canceled','vervallen','geannuleerd','verloren'].includes(String(r?.status||'').toLowerCase());}
 const openRepair=line=>!!line?.repair&&!invoiced(line)&&!cancelled(line)&&line.status!=='zeroInvoice';
 const availableLine=line=>!invoiced(line)&&!cancelled(line)&&!(line.repair&&line.productionDone);
 function running(data,g){const header=(data.orderHeaders||[]).find(h=>String(h.orderNumber)===String(g.number)),lines=(data.orders||[]).filter(l=>orderNo(l)===g.number&&route(l)===g.route);return !cancelled(header)&&(lines.some(l=>openRepair(l)&&!l.productionDone)||!invoiced(header)&&!(lines.length&&lines.every(l=>!availableLine(l))));}
 function groups(data){const out=new Map();const add=(number,r,source,kind)=>{const key=r+':'+number;let g=out.get(key);if(!g){g={key,number,route:r,client:source.client||'',title:source.orderTitle||source.subject||source.title||'',due:source.dueISO||'',lines:[],kind};out.set(key,g);}if(source.client)g.client=source.client;if(source.orderTitle)g.title=source.orderTitle;if(source.dueISO&&(!g.due||source.dueISO<g.due))g.due=source.dueISO;return g;};for(const o of data.orders||[]){const g=add(orderNo(o),route(o),o,'order');g.lines.push(o);}for(const p of data.plan||[]){const g=add(orderNo(p),route(p),p,'order');if(p.planningGroup)g.key=p.planningGroup;if(!g.lines.some(l=>l.id===(p.sourceLineId||p.order)))g.lines.push({id:p.sourceLineId||p.order,subject:p.subject,executionAddress:p.executionAddress,executionMode:p.executionMode});}for(const r of (data.requests||[]).filter(r=>r.status==='approved'&&!r.orderNumber&&!(data.orders||[]).some(o=>o.sourceRequestId===r.id))){const d=(data.dossiers||[]).find(d=>d.id===r.dossierId),ref=d?.id||r.reference||r.id,g=add(ref,r.route,{...r,subject:d?.title||r.subject},'approved');const existing=g.lines.find(l=>l.id===r.id);if(existing)Object.assign(existing,r);else g.lines.push(r);}for(const g of out.values())for(const l of g.lines){const linked=(data.requests||[]).find(r=>r.id===l.id);if(linked)Object.assign(l,linked);}return [...out.values()].filter(g=>running(data,g)).map(g=>({...g,productionDone:(data.plan||[]).filter(p=>same(p,g)).length>0&&(data.plan||[]).filter(p=>same(p,g)).every(p=>p.done),due:data.orderPlanningSettings?.[g.key]?.due||g.due,planned:(data.plan||[]).filter(p=>same(p,g)&&(!g.lines.some(line=>openRepair(line)&&!line.productionDone)||g.lines.some(line=>availableLine(line)&&String(line.id)===String(p.sourceLineId||p.order)))).length}));}
 function proposals(line,{withKeys=true}={}){if(!availableLine(line))return [];const out=[];const add=(code,h,note='')=>{h=num(h);
  if(line.vehicleSplitCount>1&&Number.isFinite(h)){
   const hundredths=Math.round(h*100),units=line.vehicleSplitCount;
   h=(Math.floor(hundredths/units)+(line.vehicleSplitIndex<=hundredths%units?1:0))/100;
  }if(!Number.isFinite(h)||h<=0)return;const w=works.find(w=>w[0]===code);if(!w)return;out.push({key:withKeys?uid():undefined,lineId:line.id,label:line.subject||'',code,action:w[1],dept:w[2],machine:w[3],budgetHours:round(h),hours:round(h),sequence:works.findIndex(w=>w[0]===code)+1,note});};
 const print=(p,result)=>{add('print',result?.printHours);if(p.laminate)add('laminate',result?.lamHours);add('flat',p.flatTime);add('pel',p.pelAuto?num(p.flatTime):p.pelTime);if(p.application)add('apply',result?.appHours);add('complete',p.completeTime);add('workshop',p.workshopTime);add('location',p.locationTime);};
 const foils=d=>{for(const f of d||[]){add('cut',f.rollTime,f.name||f.code||'');add('flat',f.flatTime,f.name||f.code||'');add('pel',f.pelAuto?(num(f.rollTime)||0)+(num(f.flatTime)||0):f.pelTime,f.name||f.code||'');}};
 const vehicleTasks=(d,result)=>{if(d.workflow){const selected=k=>d.workflow.parts.includes(k),v=d.services||{};if(selected('design'))add('design',(num(v.design?.hours)||0)+(num(v.design?.extra)||0),v.design?.instruction||'');if(selected('tint'))add('tint',v.tint?.hours,v.tint?.instruction||'');if(selected('mount'))add(v.mount?.mode==='location'?'location':'workshop',(num(v.mount?.hours)||0)*(num(v.mount?.people)||1),[v.mount?.instruction,v.mount?.address].filter(Boolean).join(' · '));}if(d.compactCut){if(d.design?.enabled)add('design',(num(d.design.hours)||0)+(num(d.design.extra)||0),d.design.instruction);for(const block of d.cutBlocks||[d]){const w=block.cutWork;if(w.application)add('apply',w.appTime,w.appCode||'Applicatiefolie');if(w.mountMode!=='none')add(w.mountMode==='location'?'location':'workshop',(num(w.mountTime)||0)*(num(w.mountPeople)||1),w.mountAddress||'');}}add('prepress',d.prepressTime);add('preprint',d.preprintTime);foils(d.foils);(d.prints||[]).forEach((p,i)=>print(p,result?.prints?.[i]));if(d.travel?.enabled)add('travel',(num(d.travel.hours)||0)*(num(d.travel.trips)||0),'Reisduur per persoon; calculatie: '+d.travel.people+' personen.');};
 const sprayTasks=(d,article='')=>{
  const note=(...parts)=>[article,...parts].filter(Boolean).join(' · ');
  add('design',num(d.design.time)+num(d.design.extra),note(d.design.instruction));
  add('prepress',d.prepress.time,note());
  if(d.version===2){
   for(const step of SprayCalculation.productionWork(d))add(step.plan,step.time,note(step.label,d.instruction));
   return;
  }
  for(const [i,c] of d.colors.slice(0,SprayCalculation.colorCount(d)).entries()){
   add('workshop',c.stretchTime,note('Opspannen kleur '+(i+1)+' '+c.ral));
   add('spray',c.sprayTime,note('Kleur '+(i+1)+' '+c.ral));
   add('complete',c.finishTime,note('Afwerken kleur '+(i+1)+' '+c.ral));
  }
 };
 if(line.vehicleCalculation)vehicleTasks(line.vehicleCalculation,line.vehicleResult);
 else if(line.clothCalculation){const d=line.clothCalculation;if(d.design?.enabled)add('design',(num(d.design.hours)||0)+(num(d.design.extra)||0),d.design.instruction);const vendor=String(d.supplier).toLowerCase()==='anders'?d.supplierOther:d.supplier;add('prepress',d.prepressTime,'Bestellen · '+(vendor||''));if(vendor&&out.at(-1)?.code==='prepress'&&typeof PrintOrderPlanning!=='undefined')Object.assign(out.at(-1),PrintOrderPlanning.defaults({...d,description:line.subject||d.subject},line));}
 else if(line.displayCalculation?.compactPanels){const d=line.displayCalculation;if(d.design?.enabled)add('design',(num(d.design.hours)||0)+(num(d.design.extra)||0),d.design.instruction);add('prepress',d.prepressTime);if(d.items.some(b=>b.withPrint))add('preprint',d.preprintTime);for(const [i,b] of d.items.entries()){if(b.withPrint)print(b.print,line.displayResult?.items?.[i]?.printing);if(b.withCutText)foils(b.foils);for(const [k,v] of Object.entries(b.stages||{}))add(({saw:'saw',mill:'mill',cut:'flat',pel:'pel',mount:'workshop',bend:'bend',complete:'complete',workshop:'workshop'})[k],v.time,k);}}
 else if(line.displayCalculation){const d=line.displayCalculation;if(d.mode==='external'){const vendor=String(d.supplier).toLowerCase()==='anders'?d.supplierOther:d.supplier;add('prepress',d.prepressTime,'Bestellen · '+(vendor||''));if(vendor&&out.at(-1)?.code==='prepress'&&typeof PrintOrderPlanning!=='undefined')Object.assign(out.at(-1),PrintOrderPlanning.defaults({...d,description:line.subject||d.subject},line));}else if(d.mode==='internal'){add('prepress',d.prepressTime);if(d.withPrint){add('preprint',d.preprintTime);print(d.print,line.displayResult?.printing);}if(d.withCutText)foils(d.foils);for(const [k,v] of Object.entries(d.stages||{}))add(({saw:'saw',mill:'mill',cut:'flat',pel:'pel',mount:'workshop',bend:'bend',complete:'complete',workshop:'workshop'})[k],v.time,k);}}
 else if(line.printCalculation){for(const c of line.printCalculation.components||[]){if(c.kind==='design')add('design',(num(c.hours)||0)+(num(c.extraHours)||0),c.description);if(c.kind==='print'&&c.prepressAuto!==false){const before=out.length;add('prepress',c.prepressHours,c.description);if(out.length>before&&typeof PrintOrderPlanning!=='undefined')Object.assign(out.at(-1),PrintOrderPlanning.defaults(c,line));}}}
 else if(line.calculation?.compactSpray)sprayTasks(line.calculation);
 else if(line.calculation?.interiorWrap){
  const model=line.calculation;
  add('location',(model.items||[]).reduce((sum,item)=>sum+(num(item.quantity)||0)*(num(item.hoursEach)||0),0));
  if(model.travel?.enabled)add('travel',(num(model.travel.hours)||0)*(num(model.travel.trips)||0),'Reisduur per persoon');
 }
 else if(line.calculation?.articleBased){
  const codes={1:'design',2:'prepress',3:'laminate',4:'pel',7:'travel',8:'spray',9:'workshop',10:'location',
   11:'complete',12:'other',13:'design',18:'cut',19:'flat',20:'flat',21:'complete',23:'delivery',24:'print',25:'apply',26:'pel',27:'design',28:'design',29:'preprint',30:'workshop',32:'mill'};
  const grouped=new Map();
  for(const article of line.calculation.articles||[]){
   if(['18','24'].includes(article.workType)&&article.calculation.compactCut){
    const start=out.length;
    vehicleTasks(article.calculation,CutFoils.calculate(article.calculation));
    for(const task of out.slice(start))task.note=[article.description,task.note].filter(Boolean).join(' · ');
    continue;
   }
   if(article.workType==='8'&&article.calculation.compactSpray){
    sprayTasks(article.calculation,article.description);
    continue;
   }
   const kind=article.workType.startsWith('druk:')?article.workType.slice(5):article.workType;
   const prepress=article.workType==='werk-derden'||article.workType==='druk:print';
   const code=prepress?'prepress':(typeof MasterData!=='undefined'?MasterData.planningCode(kind):'')||codes[kind];
   const hours=num(prepress?article.calculation.prepressHours:article.calculation.hours);
   if(!code||!(hours>0))continue;
   const task=grouped.get(code)||{hours:0,notes:[],purchases:[],internal:false};
   task.hours+=hours;
   const vendor=article.calculation.supplierName||article.calculation.supplier;
   task.notes.push([article.description,prepress?vendor:''].filter(Boolean).join(' · '));
   if(prepress)task.purchases.push({name:String(vendor||'').trim(),description:article.description});
   else task.internal=true;
   grouped.set(code,task);
  }
  for(const [code,task] of grouped){
   add(code,task.hours,task.notes.join(' / '));
   if(!task.purchases.length||task.internal)continue;
   const vendors=[...new Set(task.purchases.map(purchase=>purchase.name).filter(Boolean))];
   Object.assign(out.at(-1),{purchaseExternal:true,
    purchaseItem:task.purchases.map(purchase=>purchase.description).filter(Boolean).join(' / '),
    purchaseSupplier:vendors.length===1?vendors[0]:''});
  }
 }
 else if(line.calculation?.workThirdParty){
  const parts=(line.calculation.parts||[]).filter(part=>num(part.prepressHours)>0);
  add('prepress',parts.reduce((sum,part)=>sum+num(part.prepressHours),0),parts.map(part=>[part.subject,part.supplierName].filter(Boolean).join(' · ')).join(' / '));
  if(parts.length){
   const vendors=[...new Set(parts.map(part=>String(part.supplierName||'').trim()).filter(Boolean))];
   Object.assign(out.at(-1),{purchaseExternal:true,purchaseItem:parts.map(part=>part.subject).filter(Boolean).join(' / '),
    purchaseSupplier:vendors.length===1?vendors[0]:''});
  }
 }
 else if(line.calculation){for(const l of line.calculation.lines||[]){if(l.planningExtraId)continue;const code=(typeof MasterData!=='undefined'?MasterData.planningCode(l.tariff):'')||({1:'design',2:'prepress',3:'laminate',4:'pel',7:'travel',8:'workshop',9:'workshop',10:'location',11:'complete',12:'other',13:'design',18:'cut',19:'flat',20:'flat',21:'complete',23:'delivery',24:'print',25:'apply',26:'pel',27:'design',28:'design',29:'preprint',30:'workshop',32:'mill'})[Number(l.tariff)];if(code)add(code,l.qty,l.description);}}
 const savedCalc=line.vehicleCalculation||line.displayCalculation||line.printCalculation||line.clothCalculation||line.calculation;for(const x of savedCalc?.planningExtras||[]){if(!out.some(r=>r.extraId===x.id))add(x.code,x.duration??x.hours,'Extra uit planning');}return out.map(r=>({...r,sequence:workOrder(r),customerNumber:line.customerNumber||0,date:'',start:'',people:preferred(r.code),overtimeHours:0,priorityRank:'',priorityNote:'',fixed:false,enabled:true,instructions:(line.calculation?.articleBased?line.memo||line.regelmemo:'')||line.description||'',sourceAddress:structuredClone(line.executionAddress||null),executionMode:line.executionMode||''}));}
 const workCode=p=>p.workCode||works.find(w=>w[1]===p.action)?.[0]||(/DTP|opmaak|ontwerp|vormgeving/i.test(p.action||'')?'design':/prepress/i.test(p.action||'')?'prepress':'');
 const eligibleTasks=g=>(g.lines||[]).flatMap(line=>proposals(line));
 const inactiveTask=task=>cancelled(task)||task.deleted||task.deletedAt||['deleted','verwijderd','lost','declined'].includes(String(task.status||'').toLowerCase());
 const proofValue=task=>String(task?.proof||'').trim().toLowerCase();
 const designTask=task=>workCode(task)==='design'||task.dept==='Studio';
 function proofState(tasks){
  const active=tasks.filter(task=>!inactiveTask(task));
  const latest=active.filter(task=>task.proofChangedAt).sort((a,b)=>b.proofChangedAt.localeCompare(a.proofChangedAt))[0];
  const waiting=active.find(task=>proofValue(task)==='in proef');
  const approved=active.find(task=>proofValue(task)==='proef ok');
  const design=active.find(designTask);
  const proof=latest||waiting||approved||design;
  return {state:proofValue(proof),sentAt:proof?.proofSentAt||'',okAt:proof?.proofOkAt||'',task:design||proof};
 }
 function recordProof(data,task,value,at=new Date().toISOString()){
  if(!['geen proef','opmaak loopt','in proef','proef ok'].includes(String(value).toLowerCase()))throw Error('Kies een geldige proefstatus.');
  const id=String(task.sourceLineId||task.order||task.orderregelid||'');
  const siblings=(data.plan||[]).filter(item=>!inactiveTask(item)&&orderNo(item)===orderNo(task)&&route(item)===route(task)&&
   String(item.sourceLineId||item.order||item.orderregelid||'')===id);
  if(!siblings.length)throw Error('Deze opmaakactiviteit is niet meer beschikbaar.');
  const proof=proofState(siblings);
  if(proof.state===String(value).toLowerCase())return [];
  const sentAt=value==='in proef'?at:String(value).toLowerCase()==='proef ok'?proof.sentAt:'';
  for(const item of siblings)Object.assign(item,{proof:value,proofChangedAt:at,proofSentAt:sentAt,
   proofOkAt:String(value).toLowerCase()==='proef ok'?at:''});
  return siblings.map(item=>item.id);
 }
 function planningProgress(line,activities){
  const tasks=activities.filter(task=>!inactiveTask(task));
  const proof=proofState(tasks);
  if(line.productionDone||line.status==='productionDone')return {proof,missing:[]};
  const dated=task=>task.done||!task.parked&&!!DateFields.iso(DateFields.show(task.date));
  const missing=new Set(tasks.filter(task=>!dated(task)).map(task=>task.action||'Werkzaamheid'));
  try{
   for(const work of proposals(line,{withKeys:false})){
    if(!tasks.some(task=>(workCode(task)===work.code||work.code==='design'&&designTask(task))&&dated(task)))missing.add(work.action);
   }
  }catch{missing.add('Calculatie controleren');}
  return {proof,missing:[...missing]};
 }
 function sharedVehicleKey(row,lines){
  if(row.dept==='Montage'||['workshop','location','travel'].includes(row.code)||row.manualExtra)return '';
  const line=lines.find(item=>String(item.id)===String(row.lineId));
  return line?.vehicleSplitCount>1&&line.sourceRequestId?line.sourceRequestId+'|'+row.code:'';
 }
 function shareVehicleDates(rows,lines,changed){
  const changedKey=changed&&sharedVehicleKey(changed,lines);
  if(changed&&!changedKey)return rows;
  const dates=new Map();
  if(!changed){
   for(const row of rows){
    const key=sharedVehicleKey(row,lines);
    if(key&&row.date&&!row.done&&!dates.has(key))dates.set(key,row.date);
   }
  }
  for(const row of rows){
   if(row.done||row.fixed||row.parked)continue;
   const key=sharedVehicleKey(row,lines);
   if(changedKey&&key===changedKey)row.date=changed.date;
   else if(!changed&&!row.date&&dates.has(key))row.date=dates.get(key);
  }
  return rows;
 }
 function draft(data,g){const tasks=eligibleTasks(g),ids=new Set(g.lines.filter(availableLine).map(line=>String(line.id))),existing=(data.plan||[]).filter(p=>same(p,g)&&ids.has(String(p.sourceLineId||p.order))&&(p.manualExtra||tasks.some(t=>String(t.lineId)===String(p.sourceLineId||p.order)&&t.code===workCode(p))));if(existing.length){const mapped=existing.map(p=>({...Object.fromEntries(Object.entries(tasks.find(t=>String(t.lineId)===String(p.sourceLineId||p.order)&&t.code===workCode(p))||{}).filter(([k])=>k.startsWith('purchase'))),...structuredClone(p),key:uid(),planId:p.id,originalDate:p.date,lineId:p.sourceLineId||p.order,label:p.subject,code:workCode(p),sequence:p.workSequence||tasks.find(t=>String(t.lineId)===String(p.sourceLineId||p.order)&&t.code===workCode(p))?.sequence||1,budgetHours:p.budgetHours??tasks.find(t=>String(t.lineId)===String(p.sourceLineId||p.order)&&t.code===workCode(p))?.budgetHours??null,priorityRank:p.priorityRank||'',priorityNote:p.priorityNote||'',overtimeHours:p.overtimeHours||0,fixed:!!p.hard,enabled:true,endTime:p.planningTimeBasis==='end'?endFromStart(p):''}));return shareVehicleDates([...mapped.map(row=>({...row,sequence:workOrder(row)})),...tasks.filter(t=>!mapped.some(r=>String(r.lineId)===String(t.lineId)&&r.code===t.code))],g.lines);}return tasks;}
 function outside(data,g,editable=[]){const ids=new Set(editable.map(r=>r.planId).filter(Boolean));return (data.plan||[]).filter(p=>!ids.has(p.id)&&!p.done&&!p.parked);}
 function compare(a,b){return String(a.date).localeCompare(String(b.date))||rank(a)-rank(b)||(a.sort||0)-(b.sort||0);}
 function validations(rows,data,g,options={}){const errors=[],enabled=rows.filter(r=>r.enabled),eligible=eligibleTasks(g);const datesByWork=new Map();for(const row of enabled){
  const key=sharedVehicleKey(row,g.lines||[]);
  if(!key||!row.date||row.done||row.parked)continue;
  if(datesByWork.has(key)&&datesByWork.get(key)!==row.date){
   errors.push('Plan '+row.action+' op dezelfde datum voor de auto’s uit één calculatie.');
   break;
  }
  datesByWork.set(key,row.date);
 }if(typeof OrderPO!=='undefined'&&!OrderPO.forGroup(data,g).orderAllowed)errors.push('PO vereist: vul de PO in of laat Arnoud deze order forceren.');if(enabled.some(r=>!r.manualExtra&&!eligible.some(t=>String(t.lineId)===String(r.lineId)&&t.code===r.code)))errors.push('Alleen werksoorten met uren uit de opgeslagen calculatie mogen worden ingepland.');for(const [i,r] of enabled.entries()){const label=(r.action||'Werksoort '+(i+1))+(r.label?' — '+r.label:'');if(supplierTask(r,g)){const previous=(data.plan||[]).find(p=>p.id===r.planId);errors.push(...PrintOrderPlanning.errors({...r,route:g.route},previous).map(message=>label+': '+message));}const day=options.today||today(),rescheduled=!r.planId||r.date!==r.originalDate;if(rescheduled&&r.date&&r.date<day)errors.push(label+': nieuw werk kan niet in het verleden worden ingepland.');if(rescheduled&&r.date===day&&(!options.forceToday||!String(options.forceReason||'').trim()))errors.push(label+': vandaag plannen vereist expliciet forceren met een reden.');if(!works.some(w=>w[0]===r.code)||!r.action?.trim()||!Object.hasOwn(people,r.dept))errors.push(label+': kies een geldige werksoort en afdeling.');if(!DateFields.iso(DateFields.show(r.date)))errors.push(label+': kies een dag.');const h=num(r.hours),o=num(r.overtimeHours||0);if(!Number.isFinite(h)||h<=0||h>24)errors.push(label+': vul meer dan 0 en maximaal 24 uur in.');if(!Number.isFinite(o)||o<0||o>h)errors.push(label+': overwerk moet tussen 0 en de geplande duur liggen.');if(r.planningTimeBasis==='end'&&r.endTime&&!startFromEnd(r))errors.push(label+': de eindtijd en duur moeten op dezelfde dag passen.');if(r.start&&!clockPattern.test(r.start))errors.push(label+': ongeldige starttijd.');if(r.start&&minutes(r.start)+h*60>1440)errors.push(label+': splits werk dat over middernacht loopt over twee dagen.');if(r.priorityRank!==''&&(!Number.isInteger(Number(r.priorityRank))||Number(r.priorityRank)<1||Number(r.priorityRank)>999))errors.push(label+': vaste dagprioriteit is een geheel getal van 1 t/m 999.');if(r.priorityRank!==''&&!String(r.priorityNote||'').trim())errors.push(label+': licht de vaste klantafspraak toe.');if(!Number.isFinite(Number(r.sequence))||Number(r.sequence)<1)errors.push(label+': ongeldige werkvolgorde.');if((r.people||[]).some(n=>!allPeople(data,r.dept,r.date).includes(n)))errors.push(label+': onbekende medewerker voor deze afdeling.');}
 for(const row of enabled){
  if(row.dept!=='Montage'||!row.date||Number(row.overtimeHours)>0||typeof PlanningCapacity==='undefined')continue;
  const previous=(data.plan||[]).find(task=>task.id===row.planId);
  if(previous&&previous.date===row.date&&previous.start===row.start&&Number(previous.hours)===Number(row.hours)&&
   (previous.people||[]).join('|')===(row.people||[]).join('|'))continue;
  for(const name of row.people||[]){
   const person=PlanningCapacity.person?.(name,row.date);
   if(!person||!Object.hasOwn(person,'workWindow'))continue;
   const roster=person.workWindow;
   if(!roster||person.available<=0){errors.push(name+' is op deze werkdag niet beschikbaar voor montage.');continue;}
   if(row.start){
    const from=minutes(row.start),to=from+num(row.hours)*60;
    if(from<minutes(roster.start)||to>minutes(roster.end)||roster.breaks.some(([start,end])=>from<minutes(end)&&minutes(start)<to))
     errors.push(name+': het montageblok valt buiten de werktijd of over een pauze. Kies een passend tijdvak of splits het blok.');
   }
  }
 }
 const combined=[...outside(data,g,rows),...enabled];for(let i=0;i<combined.length;i++)for(let j=i+1;j<combined.length;j++){const a=combined[i],b=combined[j];if(a.date!==b.date||(!a.key&&!b.key))continue;if(a.dept===b.dept&&Number(a.priorityRank)>0&&Number(a.priorityRank)===Number(b.priorityRank))errors.push('Dagprioriteit '+a.priorityRank+' is dubbel gebruikt op '+DateFields.show(a.date)+' bij '+a.dept+'.');if(a.start&&b.start&&((a.machine&&a.machine===b.machine)||(a.people||[]).some(n=>(b.people||[]).includes(n)))&&minutes(a.start)<minutes(b.start)+Number(b.hours)*60&&minutes(b.start)<minutes(a.start)+Number(a.hours)*60)errors.push('Overlappende tijdvakken voor medewerker of machine op '+DateFields.show(a.date)+'.');if(a.dept===b.dept&&a.start&&b.start&&rank(a)!==rank(b)&&rank(a)<1000000&&rank(b)<1000000&&((rank(a)<rank(b)&&a.start>b.start)||(rank(b)<rank(a)&&b.start>a.start)))errors.push('Vaste dagprioriteiten botsen met de starttijden op '+DateFields.show(a.date)+'.');}
 for(const r of enabled)for(const prev of enabled.filter(p=>p.lineId===r.lineId&&Number(p.sequence)<Number(r.sequence))){if(prev.date>r.date||(prev.date===r.date&&prev.start&&r.start&&minutes(prev.start)+Number(prev.hours)*60>minutes(r.start)))errors.push(r.action+': ligt vóór een eerdere werkstap. Controleer de werkvolgorde.');}return [...new Set(errors)];}
 function phaseWindow(row,g,rows){
  if(preparation(row,g,rows))return [g.designStart,g.proofExpected];
  return [g.proofExpected,g.due];
 }
 function supplierTask(row,g){return typeof PrintOrderPlanning!=='undefined'&&PrintOrderPlanning.is(row,g.route);}
 const hasOpmaak=tasks=>tasks.some(task=>task.code==='design');
 function preparation(row,g,rows){
  if(row.dept==='Studio')return true;
  if(row.code!=='prepress'&&row.code!=='external')return false;
  return isExternal(row)?!hasOpmaak(rows):!rows.some(task=>task.lineId===row.lineId&&task.dept==='Studio');
 }
 const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
 function allPeople(data,dept,date){const dynamic=typeof PlanningCapacity!=='undefined'?PlanningCapacity.names(dept,date?[date]:[]):null;return [...new Set([...(dynamic||people[dept]||[]),...(preferredDepartment(dept).length||dept==='Montage'?people[dept]:[]),...(data.plan||[]).filter(p=>p.dept===dept).flatMap(p=>p.people||[])])].filter(n=>!['degan','niels','medewerker productie'].includes(n.toLowerCase()));}
 function load(data,g,rows,r,date,capacity){const all=[...outside(data,g,rows),...rows.filter(p=>p.enabled&&p.key!==r.key&&!p.done&&!p.parked)],who=r.people||[];const duration=num(r.hours)||0;const metrics=who.length?who.map(name=>{const source=capacity.person(name,date),available=source?.available;const planned=all.filter(p=>p.date===date&&(p.people||[]).includes(name)).reduce((n,p)=>n+Number(p.hours||0),0);return {name,available,planned,extra:duration,source};}):[{name:r.dept+' (nog niet toegewezen)',available:capacity.day(r.dept,date)?.available,planned:all.filter(p=>p.date===date&&p.dept===r.dept).reduce((n,p)=>n+Number(p.hours||0)*Math.max(1,p.people?.length||0),0),extra:duration,source:null}];return metrics;}
 function suggest(rows,data,g,r,dates,capacity,target=(typeof MasterData!=='undefined'?MasterData.get('planningTarget',80)/100:.8),options={}){
  const day=options.today||today(),later=rows.filter(p=>p.enabled&&p.lineId===r.lineId&&Number(p.sequence)>Number(r.sequence)&&p.date);
  const earlier=rows.filter(p=>p.enabled&&p.lineId===r.lineId&&Number(p.sequence)<Number(r.sequence)&&p.date);
  const milestones=supplierTask(r,g)?
   [PrintOrderPlanning.productionOverride(r,g.route),r.purchaseExpectedDate].map(DateFields.iso):[];
  const prep=options.phaseDates&&preparation(r,g,rows);
  const [firstDay,lastDay]=options.phaseDates?phaseWindow(r,g,rows):['',''];
  const before=[g.due,lastDay,...later.map(p=>p.date),...milestones].filter(Boolean).sort()[0];
  const after=[firstDay,...earlier.map(p=>p.date)].filter(Boolean).sort().at(-1)||'';
  if(!before)return [];
  const sorted=[...new Set(dates)].sort();
  if(!prep)sorted.reverse();
  return sorted.filter(date=>date<=before&&date>=after&&(date>day||(options.forceToday&&String(options.forceReason||'').trim()&&date===day)))
   .filter(date=>{
    const metrics=load(data,g,rows,{...r,people:candidateCrew(r,date,capacity)},date,capacity),weekday=new Date(date+'T12:00:00Z').getUTCDay();
    return (weekday%6!==0||metrics.some(v=>(v.source?.overtime||0)>0||(v.source?.adjustment||0)>0))&&
     metrics.every(v=>Number.isFinite(v.available)&&v.planned+v.extra<=v.available*target+1e-8);
   }).slice(0,3);
 }
 function backwards(input,data,g,dates,capacity,target=(typeof MasterData!=='undefined'?MasterData.get('planningTarget',80)/100:.8),options={}){const result=structuredClone(input),pending=result.filter(r=>r.enabled&&!r.fixed&&!r.date).sort((a,b)=>{
  const aFirst=options.phaseDates&&preparation(a,g,result),bFirst=options.phaseDates&&preparation(b,g,result);
  return Number(bFirst||0)-Number(aFirst||0)||(aFirst?Number(a.sequence)-Number(b.sequence):Number(b.sequence)-Number(a.sequence));
 }),unplanned=[];for(const r of pending){if(!(num(r.hours)>0)){unplanned.push(r.key);continue;}const choices=suggest(result,data,g,r,dates,capacity,target,options);if(!choices.length){unplanned.push(r.key);continue;}r.date=choices[0];r.start='';r.people=candidateCrew(r,r.date,capacity);}return {rows:result,unplanned};}
 function dateRange(due){return Array.from({length:28},(_,i)=>{const d=new Date(due+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-i);return d.toISOString().slice(0,10);});}
 function datesFrom(start){
  const horizon=new Date(start+'T12:00:00Z');
  horizon.setUTCDate(horizon.getUTCDate()+27);
  return dateRange(horizon.toISOString().slice(0,10)).reverse();
 }
 function earliestEndDate(input,data,g,designDays,endDays,capacity,target,options){
  const activeRows=input.filter(row=>!row.done&&!row.parked);
  const external=activeRows.filter(row=>row.enabled&&supplierTask(row,g));
  if(external.some(row=>!DateFields.iso(row.purchaseExpectedDate)))return '';
  const supplies=external.map(row=>DateFields.iso(row.purchaseExpectedDate)).sort().at(-1)||'';
  const production=activeRows.filter(row=>row.dept==='Logistiek'&&row.code!=='delivery'&&
   !preparation(row,g,input)&&!supplierTask(row,g));
  const ownConfirmed=(data.plan||[]).filter(row=>row.confirmedProduction&&same(row,g));
  const scheduled=production.filter(row=>row.planId&&row.date);
  const productionHours=new Map();
  const workKey=(line,code)=>String(line)+'|'+code;
  for(const row of production.filter(row=>!scheduled.includes(row))){
   const key=workKey(row.lineId,row.code);
   productionHours.set(key,(productionHours.get(key)||0)+(num(row.hours)||0));
  }
  for(const row of ownConfirmed){
   const key=workKey(row.sourceLineId,row.workCode);
   productionHours.set(key,Math.max(0,(productionHours.get(key)||0)-(num(row.hours)||0)));
  }
  let remaining=[...productionHours.values()].reduce((sum,hours)=>sum+hours,0);
  let ready=remaining>0?'':g.proofExpected,spareOnReadyDay=Infinity;
  const booked=[...outside(data,g,input),...scheduled];
  for(const date of endDays){
   if(ready||date<=g.proofExpected||date<=options.today)continue;
   const available=capacity.person('Luc',date)?.available;
   if(!Number.isFinite(available))continue;
   const assigned=booked.filter(row=>row.date===date&&(row.people||[]).includes('Luc'))
    .reduce((hours,row)=>hours+(num(row.hours)||0),0);
   remaining-=Math.max(0,available*target-assigned);
   if(remaining<=1e-8){ready=date;spareOnReadyDay=Math.max(0,-remaining);}
  }
  if(!ready)return '';
  const productionReady=[ready,supplies,...scheduled.map(row=>row.date),...ownConfirmed.map(row=>row.date)].sort().at(-1);
  const mountingTasks=activeRows.filter(row=>row.enabled&&['workshop','location'].includes(row.code));
  const mountingReady=production.length||supplies?LogisticsDayProposal.workday(productionReady,2):productionReady;
  const minEnd=mountingTasks.length?mountingReady:productionReady;
  const shippingHours=activeRows.filter(row=>row.enabled&&row.code==='delivery').reduce((hours,row)=>hours+(num(row.hours)||0),0);
  const fixedEnd=activeRows.filter(row=>row.enabled&&row.date).map(row=>row.date).sort().at(-1)||'';
  const dates=[...new Set([...designDays,...endDays])];
  for(const date of endDays){
   if(date<minEnd||date<fixedEnd||date<options.today||dayOfWeek(date)%6===0)continue;
   const plan=backwards(input,data,{...g,due:date},dates,capacity,target,{...options,phaseDates:true});
   if(plan.unplanned.length)continue;
   if(plan.rows.some(row=>row.enabled&&!row.done&&!row.parked&&(
    ['workshop','location'].includes(row.code)&&row.date<mountingReady||
    row.code==='delivery'&&(row.date<productionReady||row.date===ready&&shippingHours>spareOnReadyDay)
   )))continue;
   return date;
  }
  return '';
 }
 const dayOfWeek=date=>new Date(date+'T12:00:00Z').getUTCDay();
 function commit(data,g,rows,options={}){const issues=validations(rows,data,g,options);if(issues.length)throw Error(issues.join('\n'));let next=Math.max(9999,...(data.plan||[]).map(p=>Number(p.id)||0))+1;const eligible=(g.lines||[]).flatMap(line=>proposals(line,{withKeys:false}));for(const r of rows.filter(r=>r.enabled)){let p=r.planId?(data.plan||[]).find(p=>p.id===r.planId):null;if(r.planId&&!p)throw Error('Een bestaand planitem is verwijderd. Open het scherm opnieuw.');if(p&&JSON.stringify(p)!==r.originalSnapshot&&r.originalSnapshot)throw Error('Een planitem is intussen gewijzigd. Open de orderplanning opnieuw.');if((!r.planId||r.date!==r.originalDate)&&r.date===(options.today||today())){r.forcedToday=true;r.forcedTodayOn=options.today||today();r.forcedTodayReason=String(options.forceReason||'').trim();}const currentDestination=typeof OrderAddresses==='undefined'?undefined:OrderAddresses.activityDestination?.(
 {orderNumber:g.number,sourceLineId:r.lineId,workCode:r.code,action:r.action},{
  header:(data.orderHeaders||[]).find(header=>String(header.orderNumber)===String(g.number)),
  line:(g.lines||[]).find(line=>String(line.id)===String(r.lineId))
 });if(!p){const nextId=next++,related=(data.plan||[]).filter(task=>same(task,g)&&String(task.sourceLineId||task.order)===String(r.lineId));
 const proof=proofState(related),existing=proof.task;
 const hasDesign=eligible.some(task=>String(task.lineId)===String(r.lineId)&&task.code==='design');
 p={createdAt:new Date().toISOString(),plannedAt:new Date().toISOString(),id:typeof CloudStorage!=='undefined'?CloudStorage.nextPlanId():nextId,done:false,worked:0,parked:false,logs:[],proof:proof.state==='proef ok'?'proef OK':proof.state||(hasDesign?'opmaak loopt':'geen proef'),
 proofChangedAt:existing?.proofChangedAt||'',proofSentAt:proof.sentAt,proofOkAt:proof.okAt,sort:next,orderregelid:r.lineId};data.plan??=[];data.plan.push(p);}if(typeof PrintOrderPlanning!=='undefined'){if(PrintOrderPlanning.is(r,g.route))Object.assign(p,PrintOrderPlanning.values({...r,route:g.route}));else if(!PrintOrderPlanning.isPrepress(r)&&(PrintOrderPlanning.isPrepress(p)||PrintOrderPlanning.is(p)))clearOrdering(p);}Object.assign(p,{planningGroup:g.key,orderNumber:g.number,order:r.order||((data.orders||[]).some(o=>String(o.id)===String(r.lineId))?r.lineId:g.number+' / '+r.lineId),sourceLineId:r.lineId,route:g.route.toLowerCase(),client:g.client,subject:r.label||g.title,dept:r.dept,action:r.action,workCode:r.code,workSequence:Number(r.sequence),budgetHours:r.budgetHours,date:r.date,start:r.start||'',planningTimeBasis:r.planningTimeBasis==='end'?'end':'start',hours:num(r.hours),people:[...r.people],machine:r.machine||'',hard:!!r.fixed,instructions:r.instructions||'',priorityRank:r.priorityRank===''?null:Number(r.priorityRank),priorityNote:r.priorityNote||'',overtimeHours:num(r.overtimeHours||0),manualExtra:!!r.manualExtra,extraId:r.extraId||'',extraRate:r.extraRate??'',extraInCalculation:!!r.extraInCalculation,extraDecisionFingerprint:r.extraDecisionFingerprint||'',forcedToday:r.forcedToday||false,forcedTodayOn:r.forcedTodayOn||'',forcedTodayReason:r.forcedTodayReason||'',executionAddress:r.executionAddress||r.sourceAddress||p.executionAddress||null,executionMode:r.executionMode||p.executionMode||'',address:r.address||p.address||(r.code==='workshop'?'Werkplaats Stunnenberg, Elst':'')});
 if(currentDestination!==undefined){
  const fields=OrderAddresses.lineDestination(currentDestination);
  p.executionAddress=typeof currentDestination?.address==='object'?fields.executionAddress:null;
  p.executionMode=fields.executionMode;
  p.address=typeof currentDestination?.address==='string'?currentDestination.address:'';
 }
 }return data;}
 let active=null,rows=[],productionForecast=null,proposedDates=new Map(),target=(typeof MasterData!=='undefined'?MasterData.get('planningTarget',80)/100:.8),search='',queueFilter='new',seq=0,forceToday=false,forceReason='',saving=false,originView='Orders inplannen';const disclosure=new Set();
 const testDrafts=new Map();
 function testOrders(){
  if(typeof LegacyExamples!=='undefined'&&LegacyExamples.enabled)return [];
  const date=today();
  const workday=offset=>LogisticsDayProposal.workday(date,offset);
  const line=(orderNumber,lineNumber,client,orderTitle,dueISO,price,details)=>({
   id:orderNumber+'-'+lineNumber,orderNumber,lineNumber,client,orderTitle,dueISO,price,
   route:'Belettering',subject:orderTitle,status:'ordered',createdAt:date,...details
  });
  const work=(...items)=>({lines:items.map(([tariff,qty,description])=>({tariff,qty,description}))});
  return [
   line('TEST01',1,'Voorbeeldwinkel De Hoek','Spoed · snijtekst voor de entree',workday(1),215,{
    executionMode:'verzenden',calculation:work([2,.25,'Bestand controleren'],[18,.25,'Snijden op de Summa'],[26,.5,'Snijtekst pellen'],[23,.25,'Klaarzetten voor verzending'])
   }),
   line('TEST02',1,'Voorbeeldbedrijf Parkzicht','Gevelbelettering voor nieuwe vestiging',workday(5),960,{
    subject:'Gevelpanelen met contourgesneden print',executionMode:'locatie',
    calculation:work([1,1,'Opmaak en proef'],[2,.25,'Printbestand gereedmaken'],
     [24,2.5,'Gevelprint op de Colorado'],[3,.75,'Gevelprint lamineren'],
     [19,.75,'Contouren snijden op de Summa F1612'],[26,1,'Contourgesneden folie pellen'],[10,2,'Montage op locatie'])
   }),
   line('TEST02',2,'Voorbeeldbedrijf Parkzicht','Gevelbelettering voor nieuwe vestiging',workday(5),310,{
    subject:'Raamfolie bij de ingang',executionMode:'locatie',
    calculation:work([2,.25,'Opmaak voor snijwerk voorbereiden'],[18,.5,'Snijden op de Summa'],[26,.75,'Folie pellen'],[10,.75,'Raamfolie aanbrengen'])
   }),
   line('TEST03',1,'Voorbeeldstudio Rivier','Brochures via drukwerkleverancier',workday(7),485,{
    route:'Drukwerk',printCalculation:{product:'Brochures',components:[
     {kind:'design',description:'Omslag en binnenwerk controleren',hours:.75},
     {kind:'print',description:'250 brochures, 36 pagina’s met omslag',prepressHours:.5,supplier:'print.com',expectedDate:workday(6)}
    ]}
   }),
   line('TEST04',1,'Voorbeeldatelier West','Werkplaats · gefreesde letters', '',350,{
    executionMode:'werkplaats',calculation:work([1,.5,'Opmaak'],[32,1,'Letters frezen'],[9,1.5,'Monteren in de werkplaats'])
   })
  ];
 }
 function openTest(number){
  const examples=testOrders();
  const key=groups({orders:examples}).find(group=>group.number===number)?.key;
  if(key)open(key,{testOrders:examples});
 }
 function saveTestPlanning(){
  testDrafts.set(active.key,{due:active.due,designStart:active.designStart,proofExpected:active.proofExpected,
   flexProduction:active.flexProduction,productionForecast,target,rows:structuredClone(rows)});
  closeModal();
  toast('Testplanning bewaard tot je de pagina herlaadt.');
  return true;
 }
 function showList(kind='new'){queueFilter=kind==='planned'?'planned':'new';search='';}
 function page(){Planning.ensure();const gs=groups(db);return `<section class="heading op-page-heading"><div><span class="eyebrow">Werkvoorbereiding</span><h1>${queueFilter==='planned'?'Ingeplande orders.':'Orders inplannen.'}</h1><p>${queueFilter==='planned'?'Bekijk de planning of wijzig een ingeplande order.':'Orders die nog ingepland moeten worden.'}</p></div><div class="actions">${typeof ActionLists==='undefined'?'':'<button type="button" class="btn" data-al-stage="schedule">Testorders bekijken</button>'}<button class="btn" data-nav="Afdelingsplanning">Planning bekijken →</button></div></section><section class="panel op-order-panel"><div class="op-list-toolbar"><label class="search"><input id="op-search" aria-label="Zoek orders om in te plannen" placeholder="Order, klant of omschrijving…" value="${esc(search)}"></label><div class="op-list-tabs" aria-label="Planningstatus">${[['new','Nog in te plannen',gs.filter(g=>!g.planned).length],['planned','Ingeplande orders',gs.filter(g=>g.planned).length]].map(([k,l,n])=>`<button type="button" data-op-filter="${k}" class="${queueFilter===k?'active':''}">${l} <span>${n}</span></button>`).join('')}</div></div><div id="op-results">${groupList(gs)}</div></section>`;}
 function groupList(gs){const filtered=gs.filter(g=>(queueFilter==='planned'?!!g.planned:!g.planned)&&(g.number+' '+g.client+' '+g.title).toLowerCase().includes(search.toLowerCase())).sort((a,b)=>Number(!!a.planned)-Number(!!b.planned)||a.client.localeCompare(b.client));return `<div class="table-scroll"><table class="op-order-table"><thead><tr><th class="row-number" scope="col">#</th><th>Order / klant</th><th>Omschrijving</th><th>Afdelingen</th><th>Periode</th><th>Werk</th><th></th></tr></thead><tbody>${filtered.map((g,index)=>{const items=(db.plan||[]).filter(p=>same(p,g)),dates=items.map(p=>p.date).filter(Boolean).sort(),depts=[...new Set(items.map(p=>p.dept))],duration=items.reduce((n,p)=>n+Number(p.hours||0),0),pending=typeof CloudStorage!=='undefined'&&CloudStorage.productionPending?.(g.number);return `<tr data-op-order-key="${esc(g.key)}" class="${active?.key===g.key?'op-last-selected':''}" ${active?.key===g.key?'aria-current="true"':''}><td class="row-number" data-label="#">${index+1}</td><td><strong>${esc(g.number)}</strong><small>${esc(g.client)}</small></td><td><strong>${esc(g.title||'Geen omschrijving')}</strong><small>${esc(g.route)}${g.kind==='approved'?' · Klantakkoord':''}</small></td><td>${depts.map(d=>`<span class="op-dept-tag">${esc(d)}</span>`).join('')||'<span class="op-unplanned">Nog in te plannen</span>'}</td><td class="op-nowrap">${dates.length?DateFields.show(dates[0])+(dates.at(-1)!==dates[0]?'<small>t/m '+DateFields.show(dates.at(-1))+'</small>':''):'—'}</td><td class="op-nowrap">${items.length?items.length+' taken<small>'+Calculation.decimalText(duration)+' taakuren</small>':'Geen planning'}</td><td>${g.kind==='order'&&/^6\d{5}$/.test(g.number)&&typeof LogisticsOrderProposal!=='undefined'?`<button type="button" class="btn small" data-order-proposal-number="${esc(g.number)}">Productievoorstel</button>`:''}${g.planned?`<button type="button" class="btn small" data-op-complete="${esc(g.key)}" ${g.productionDone&&!pending?'disabled':''}>${pending?'Afmelding opnieuw opslaan':g.productionDone?'Productie afgemeld':'Productie afmelden'}</button>`:''}${g.planned?`<button class="btn small" data-op-details="${esc(g.key)}">Details tonen</button>`:''}<button class="btn small ${g.planned?'':'primary'}" data-op-open="${esc(g.key)}">${g.planned?'Planning bewerken':'Inplannen'} →</button></td></tr>`;}).join('')}</tbody></table>${filtered.length?'':'<p class="empty">Geen orders binnen deze selectie.</p>'}</div>`;}
 function details(key){if(clientMode)return;const g=groups(db).find(g=>g.key===key);if(!g)return;if(typeof ActionLists!=='undefined')ActionLists.trackOrder(g.number);active=g;markSelection();const tasks=(db.plan||[]).filter(p=>same(p,g)).sort(compare),table=items=>items.length?`<div class="table-scroll"><table class="op-detail-table"><thead><tr><th class="row-number" scope="col">#</th><th>Werksoort</th><th>Medewerker</th><th>Plandatum / start</th><th>Duur</th><th>Uitvoering / verwachte levering</th><th>Bestelling / instructies</th></tr></thead><tbody>${items.map((p,index)=>`<tr><td class="row-number" data-label="#">${index+1}</td><td><strong>${esc(p.action||p.workCode||'Werksoort')}</strong></td><td>${esc((p.people||[]).join(', ')||'Nog niet toegewezen')}</td><td>${esc(DateFields.show(p.date)||'Nog niet ingepland')}${p.start?`<small>${esc(p.start)}</small>`:''}</td><td>${Calculation.decimalText(p.hours||0)} u</td><td>${p.productionStartDate?`<div>Uitvoering: ${esc(DateFields.show(p.productionStartDate))}</div>`:''}${p.purchaseExpectedDate?`<div>Levering: ${esc(DateFields.show(p.purchaseExpectedDate))}</div>`:p.productionStartDate?'':'—'}</td><td>${p.instructions?`<small>${esc(p.instructions)}</small>`:''}${p.purchaseSupplier?`<small>Leverancier: ${esc(p.purchaseSupplier)}</small>`:''}${p.purchaseItem?`<small>Bestelling: ${esc(p.purchaseItem)}</small>`:''}${p.purchaseDeliveryMode?`<small>Afleveren: ${esc(p.purchaseDeliveryMode==='other'?p.purchaseOtherAddress:p.purchaseDeliveryAddress?[p.purchaseDeliveryAddress.name,p.purchaseDeliveryAddress.street,[p.purchaseDeliveryAddress.postalCode,p.purchaseDeliveryAddress.city].filter(Boolean).join(' ')].filter(Boolean).join(' · '):p.purchaseDeliveryMode==='stunnenberg'?'Stunnenberg':'Klant')}</small>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="subtext">Nog geen werksoorten ingepland voor deze regel.</p>',linked=new Set(g.lines.map(l=>String(l.id))),other=tasks.filter(p=>!linked.has(String(p.sourceLineId||p.order)));showModal('Planningdetails · '+g.number,`<div id="op-planning-details"><section class="box"><h3>${esc(g.title||'Order '+g.number)}</h3><div class="kv"><div><span>Klant</span><strong>${esc(g.client)}</strong></div><div><span>Ordernummer</span><strong>${esc(g.number)}</strong></div><div><span>Gewenste levering klant</span><strong>${esc(DateFields.show(g.due)||'Nog niet ingevuld')}</strong></div><div><span>Werkroute</span><strong>${esc(g.route)}</strong></div></div></section>${g.lines.map((l,i)=>`<section class="box op-plan-details"><h3>Regel ${l.lineNumber||i+1} · ${esc(l.subject||l.label||'Zonder omschrijving')}</h3>${l.description?`<p class="op-line-description">${esc(l.description)}</p>`:''}${table(tasks.filter(p=>String(p.sourceLineId||p.order)===String(l.id)))}</section>`).join('')}${other.length?`<section class="box op-plan-details"><h3>Overige planactiviteiten</h3>${table(other)}</section>`:''}<div class="actions"><button type="button" class="btn primary" data-op-open="${esc(g.key)}">Planning wijzigen</button><button type="button" class="btn" data-action="close">Sluiten</button></div></div>`,g.client);}
 const productionTask=p=>p.workCode!=='delivery'&&!/aflever|verzend/i.test(p.action||'');
 function finishProductionLines(data,number,lines,at){
  for(const line of lines){
   if(line.productionDone||invoiced(line)||cancelled(line))continue;
   line.productionDone=true;
   line.productionCompletedAt=at;
   line.status=line.repair&&!line.repair.billable?'zeroInvoice':'productionDone';
   line.history??=[];
   line.history.push('Productie afgemeld · '+at);
  }
  const orderLines=(data.orders||[]).filter(line=>orderNo(line)===number);
  const header=(data.orderHeaders||[]).find(h=>String(h.orderNumber)===number);
  if(header&&orderLines.length&&orderLines.every(line=>line.productionDone||invoiced(line)||cancelled(line))){
   header.productionDone=true;
   header.productionCompletedAt ||= at;
   const repairs=orderLines.filter(line=>line.repair);
   if(!repairs.length||repairs.some(openRepair))header.status='productionDone';
   else if(header.status==='partialInvoice')header.status='invoiced';
  }
 }
 function activeWork(data,task){
  const {line,header}=planLine(data,task);
  return !!line&&availableLine(line)&&(!invoiced(header)||!!line.repair);
 }
 function productionSelection(data,g,department){
  const hasOpenRepair=g.lines.some(line=>openRepair(line)&&!line.productionDone);
  return (data.plan||[]).filter(task=>same(task,g)&&productionTask(task)&&
   (!department||task.dept===department)&&(!hasOpenRepair||activeWork(data,task)));
 }
 function completeProduction(data,key,at=new Date().toISOString(),department=''){
  const g=groups(data).find(g=>g.key===key);
  if(!g)throw Error('Deze order is niet meer lopend. Vernieuw het overzicht.');
  const scoped=productionSelection(data,g,department);
  if(!scoped.length)throw Error('Er zijn geen productieactiviteiten voor deze selectie.');
  for(const task of scoped){
   if(!task.done){task.done=true;task.doneDate=at;}
   task.parked=false;
  }
  const lines=(data.orders||[]).filter(line=>orderNo(line)===g.number&&route(line)===g.route);
  const candidates=lines.filter(line=>!line.repair||scoped.some(task=>planLine(data,task).line?.id===line.id));
  const ready=department?candidates.filter(line=>scoped.some(task=>String(planLine(data,task).line?.id)===String(line.id)&&
   planLine(data,task).tasks.filter(item=>productionTask(item)&&!cancelled(item)).every(item=>item.done))):candidates;
  finishProductionLines(data,g.number,ready,at);
  return data;
 }
 function scheduleRemainingMontage(data,task,remaining,at){
  if(!remaining)return task.planCompletion?.followUpId;
  const {date,hours}=remaining;
  const previousId=task.planCompletion?.followUpId;
  if(previousId){
   const next=data.plan.find(p=>p.id===previousId);
   if(next&&next.date===date&&next.hours===hours)return previousId;
   throw Error('De resturen zijn al ingepland. Open de vervolgklus om de planning te wijzigen.');
  }
  if(!date||DateFields.iso(date)!==date||date===task.date||date<=today())throw Error('Kies voor de resturen een andere, toekomstige werkdag.');
  if(!Number.isFinite(hours)||hours<=0||hours>24)throw Error('Vul voor de resturen maximaal 24 uur per monteur in.');
  const id=typeof CloudStorage==='undefined'?Math.max(9999,...data.plan.map(p=>Number(p.id)||0))+1:CloudStorage.nextPlanId();
  const followUp=structuredClone(task);
  for(const key of ['planCompletion','montageReports','mobileStatus','mobileRest','doneDate'])delete followUp[key];
  Object.assign(followUp,{
   id,date,hours,start:'',worked:0,logs:[],done:false,parked:false,
   sort:Math.max(0,...data.plan.map(p=>Number(p.sort)||0))+1,
   createdAt:at,plannedAt:at,hard:false,deadline:date,priorityRank:null,priorityNote:'',
   overtimeHours:0,forcedToday:false,forcedTodayOn:'',forcedTodayReason:'',
   customerTime:'',customerTimeType:'',continuedFrom:task.id
  });
  data.plan.push(followUp);
  return id;
 }
 function planLine(data,task){
  const number=orderNo(task);
  const ids=record=>[record.sourceLineId,record.order,record.orderregelid].filter(Boolean).map(String);
  const taskIds=ids(task),orderLines=(data.orders||[]).filter(line=>orderNo(line)===number&&route(line)===route(task));
  const line=taskIds.map(id=>orderLines.find(line=>String(line.id)===id||String(line.sourceOrderregelId)===id)).find(Boolean);
  const lineIds=new Set([...taskIds,...[line?.id,line?.sourceOrderregelId].filter(Boolean).map(String)]);
  const tasks=(data.plan||[]).filter(item=>orderNo(item)===number&&route(item)===route(task)&&ids(item).some(id=>lineIds.has(id)));
  const header=(data.orderHeaders||[]).find(h=>String(h.orderNumber)===number);
  return {number,line,header,tasks};
 }
 function precedesMontage(item,task){
  if(item.id===task.id||item.done||cancelled(item)||!productionTask(item))return false;
  if(item.dept==='Montage'&&(item.continuedFrom||workCode(item)===workCode(task)))return false;
  const before=Number(item.workSequence),after=Number(task.workSequence);
  if(before>0&&after>0)return before<after;
  return (item.dept==='Studio'||item.dept==='Logistiek')&&workCode(item)!=='pack'&&!/verpak/i.test(item.action||'');
 }
 function completePlanItem(data,id,method,workedHours,{remaining,at=new Date().toISOString()}={}){
  const task=(data.plan||[]).find(p=>String(p.id)===String(id)&&p.dept==='Montage');
  if(!task)throw Error('Deze montageregel bestaat niet meer.');
  if(!['email','call','only'].includes(method)||!Number.isFinite(workedHours)||workedHours<0||workedHours>10000)throw Error('Controleer de afmeldkeuze en de gewerkte uren.');
  const {number,line,header,tasks}=planLine(data,task);
  if(invoiced(line)||cancelled(line)||cancelled(header)||!line?.repair&&invoiced(header))throw Error('Deze orderregel is al afgesloten.');
  if(remaining&&!task.planCompletion?.followUpId&&(line?.productionDone||header?.productionDone))throw Error('Deze order is productiegereed. Plan het aanvullende werk vanuit de orderplanning.');
  const followUpId=scheduleRemainingMontage(data,task,remaining,at);
  task.done=true;
  task.doneDate ||= at;
  task.parked=false;
  task.worked=workedHours;
  task.planCompletion={...(task.planCompletion||{at,method}),workedHours,...(followUpId?{followUpId}:{})};
  if(productionTask(task)){
   for(const item of tasks.filter(item=>precedesMontage(item,task))){
    item.done=true;
    item.doneDate ||= at;
    item.parked=false;
   }
   const work=planLine(data,task).tasks.filter(item=>productionTask(item)&&!cancelled(item));
   if(line&&work.every(item=>item.done))finishProductionLines(data,number,[line],at);
  }
  return task;
 }
 let completing=false,completionOrigin='Orders inplannen';
 function completionForm(key,department=''){if(clientMode)return;if(!Object.hasOwn(people,department))department='';completionOrigin=typeof view==='string'?view:'Orders inplannen';const g=groups(db).find(g=>g.key===key);if(!g)return;if(typeof ActionLists!=='undefined')ActionLists.trackOrder(g.number);active=g;markSelection();const tasks=(db.plan||[]).filter(p=>same(p,g)&&productionTask(p)&&(!department||p.dept===department));if(!tasks.length)return toast('Geen productieactiviteiten in deze selectie.');const release=typeof ActionLists==='undefined'?'':ActionLists.releaseButton(g.number);showModal(department?department+' afmelden':'Productie afmelden',`<form id="op-complete-form" data-key="${esc(key)}" data-department="${esc(department)}"><section class="box"><h3>${esc(g.title||g.number)}</h3><p><strong class="op-completion-customer">${esc(g.client)}</strong> · ${esc(g.number)} · ${esc(g.route)}</p><p>Alle ${tasks.length} ingeplande werkzaamheden ${department?'van '+esc(department):'van deze orderroute'} als gereed markeren?</p><ul>${tasks.map(p=>`<li>${esc(p.action)} · ${esc((p.people||[]).join(', '))} · ${esc(DateFields.show(p.date))}</li>`).join('')}</ul><p class="subtext">Geregistreerde uren blijven behouden. De order blijft zichtbaar tot facturering.</p></section><p class="op-save-error" data-op-complete-error role="alert" hidden></p><div class="actions"><button class="btn primary" type="submit" data-op-complete-save>Productie afmelden</button>${release}<button class="btn" type="button" data-action="close">Annuleren</button></div></form>`,g.client);}
 async function saveCompletion(key,department=''){if(clientMode||completing)return false;completing=true;const button=document.querySelector('[data-op-complete-save]');if(button){button.disabled=true;button.textContent='Productie afmelden…';}let local=false;const orderNumber=groups(db).find(g=>g.key===key)?.number;try{const proposed=structuredClone(db),group=groups(proposed).find(item=>item.key===key);
 if(!group)throw Error('Deze order is niet meer lopend. Vernieuw het overzicht.');
 const tasks=productionSelection(proposed,group,department);
 completeProduction(proposed,key,undefined,department);
 const lineIds=(proposed.orders||[]).filter(line=>orderNo(line)===group.number&&route(line)===group.route&&line.productionDone)
  .map(line=>line.id);
 const header=(proposed.orderHeaders||[]).find(item=>String(item.orderNumber)===group.number&&item.productionDone);localStorage.setItem('dse-prototype-v1',JSON.stringify(typeof QuickCalculations==='undefined'?proposed:QuickCalculations.persistentSnapshot(proposed)));db=proposed;local=true;if(typeof CloudStorage==='undefined')throw Error('Centrale opslag is niet aangesloten.');await CloudStorage.syncOrderProduction({planIds:tasks.map(task=>task.id),lineIds,headerId:header?.id});closeModal();if(completionOrigin==='Overzicht'&&typeof ActionLists!=='undefined')ActionLists.resume(department?'planned':'invoice','order:'+orderNumber,department||'Alles');else{view='Orders inplannen';queueFilter='planned';render();markSelection(true);}if(header&&typeof PlanCompletion!=='undefined'&&PlanCompletion.promptOrder(orderNumber))return true;
 const release=typeof ActionLists==='undefined'?'':ActionLists.releaseButton(orderNumber);if(release)showModal('Afmelding opgeslagen',`<div class="actions">${release}<button type="button" class="btn" data-action="close">Sluiten</button></div>`,'Order '+esc(orderNumber));else toast(header?'Productie afgemeld. De order blijft zichtbaar tot facturering.':'Afmelding opgeslagen. Er staan nog andere werkstappen open.');return true;}catch(e){const box=document.querySelector('[data-op-complete-error]');if(box){box.hidden=false;box.textContent=(local?'De lokale afmelding is bewaard; centraal opslaan is niet bevestigd. ':'')+e.message;}return false;}finally{completing=false;if(button){button.disabled=false;button.textContent='Productie afmelden';}}}
 document.addEventListener('submit',e=>{if(e.target.id!=='op-complete-form')return;e.preventDefault();saveCompletion(e.target.dataset.key,e.target.dataset.department);});
 function clearOrdering(row){for(const key of Object.keys(row))if(key.startsWith('purchase')||key==='productionStartDate')delete row[key];}
 function applyOrdering(r,line,reset=false){if(reset)clearOrdering(r);if(!['prepress','external'].includes(r.code)||typeof PrintOrderPlanning==='undefined')return r;const derived=PrintOrderPlanning.fromLine(line);if(!derived)return r;const saved=Object.fromEntries(Object.entries(r).filter(([k])=>k.startsWith('purchase')));Object.assign(r,derived,saved,{purchaseExternal:r.code==='external'||derived.purchaseExternal,customerNumber:line.customerNumber||r.customerNumber||0});return r;}
 function markSelection(scroll=false){let selected=null;for(const el of document.querySelectorAll?.('[data-op-order-key]')||[]){const yes=el.dataset.opOrderKey===active?.key;el.classList.toggle('op-last-selected',yes);if(yes){el.setAttribute('aria-current','true');selected=el;}else el.removeAttribute('aria-current');}if(scroll)selected?.scrollIntoView?.({block:'nearest'});}
 function open(key,{lineId,testOrders:examples,completeSchedule=false}={}){if(clientMode)return;Planning.ensure();
  active=groups(examples?{orders:examples}:db).find(g=>g.key===key);if(!active)return;
  active.testOrder=!!examples;
  if(!examples&&typeof ActionLists!=='undefined')ActionLists.trackOrder(active.number);
 if(lineId){
  const line=active.lines.find(line=>line.id===lineId&&availableLine(line));
  if(!line)return;
  const dates=(db.plan||[]).filter(task=>String(task.sourceLineId||task.order)===lineId).map(task=>task.date).filter(Boolean).sort();
  active={...active,lines:[line],repairLineId:lineId,due:line.dueISO||dates.at(-1)||''};
 }
 else if(active.lines.some(line=>openRepair(line)&&!line.productionDone))active={...active,lines:active.lines.filter(availableLine)};if(typeof OrderPO!=='undefined'&&!OrderPO.forGroup(db,active).orderAllowed){if(typeof ActionLists!=='undefined')return ActionLists.openPO(active.number);return toast('PO vereist: laat Arnoud deze order vrijgeven.');}markSelection();originView=typeof view==='string'?view:'Orders inplannen';forceToday=false;forceReason='';disclosure.clear();rows=draft(db,active).map(r=>{if(r.manualExtra)applyOrdering(r,active.lines.find(l=>String(l.id)===String(r.lineId)));return {...r,originalSnapshot:r.planId?JSON.stringify(db.plan.find(p=>p.id===r.planId)):null};});
 const testDraft=active.testOrder?testDrafts.get(active.key):null;
 const settings=active.testOrder?testDraft:db.orderPlanningSettings?.[active.key];
 if(testDraft){active.due=testDraft.due;rows=structuredClone(testDraft.rows);}
 active.designStart=settings?.designStart||'';
 const savedProof=settings?.proofExpected||settings?.designReady||'';
 active.proofExpected=hasOpmaak(rows)?savedProof:active.designStart;
 productionForecast=savedProof===active.proofExpected?settings?.productionForecast||null:null;
 const hasPlan=!!testDraft||rows.some(row=>row.planId);
 proposedDates=new Map();
 active.flexProduction=!completeSchedule&&!active.repairLineId&&(settings?.flexProduction??(!hasPlan&&rows.some(row=>
  row.dept==='Studio'||row.dept==='Montage'||row.code==='delivery'||supplierTask(row,active)||preparation(row,active,rows))));
 applyFlexProduction();
 target=testDraft?.target||Number(db.planningTarget)||(typeof MasterData!=='undefined'?MasterData.get('planningTarget',80)/100:.8);draw();}
 function machineOptions(current){
  return [['','Geen'],...(typeof MasterData!=='undefined'&&typeof MasterData.planningMachines==='function'
   ?MasterData.planningMachines(current):current?[[current,current]]:[])];
 }
 function opt(items,value){return items.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(l)}</option>`).join('');}
 const input=(r,key,label,type='text')=>`<label><span>${label}</span><input class="field" data-op="${key}" type="${type}" value="${esc(key==='date'?DateFields.show(r[key]):r[key]??'')}" ${['hours','overtimeHours'].includes(key)?'inputmode="decimal"':''} ${key==='date'?'data-date data-calendar-open-on-click placeholder="dd-mm-jjjj" inputmode="numeric"':''}></label>`;
 const clockPattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
 function formatClock(value){
  if(!Number.isInteger(value)||value<0||value>=1440)return '';
  return String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');
 }
 function endFromStart(row){
  const duration=num(row.hours);
  return clockPattern.test(row.start)&&duration>0?formatClock(minutes(row.start)+Math.round(duration*60)):'';
 }
 function startFromEnd(row){
  const duration=num(row.hours);
  return clockPattern.test(row.endTime)&&duration>0?formatClock(minutes(row.endTime)-Math.round(duration*60)):'';
 }
 function timeFields(row){
  const end=row.planningTimeBasis==='end';
  return `<div class="op-time-column"><label><span>Tijdsoort</span>
   <select class="field" data-op-time-basis aria-label="Tijd vastleggen als"><option value="start" ${end?'':'selected'}>Starttijd</option>
   <option value="end" ${end?'selected':''}>Eindtijd</option></select></label>
   ${end?input(row,'endTime','Eindtijd','time'):input(row,'start','Starttijd','time')}</div>`;
 }
 const badges=r=>`${r.manualExtra?'<span class="op-mark">Extra · '+(r.extraInCalculation?'ook calculatie':'planning')+'</span>':''}${r.done?'<span class="op-mark">Gereed</span>':''}${r.forcedToday?'<span class="op-mark op-warning">'+(r.date===today()?'Vandaag geforceerd':'Eerder geforceerd')+'</span>':''}${r.fixed?'<span class="op-mark">Vaste afspraak</span>':''}${Number(r.priorityRank)>0?'<span class="op-mark">Prio '+esc(r.priorityRank)+'</span>':''}${num(r.overtimeHours)>0?'<span class="op-mark op-overtime">Overwerk '+Calculation.decimalText(r.overtimeHours)+' u</span>':''}`;
 function rowHtml(r,i){const crewKey=r.key+':crew',detailsKey=r.key+':details';const purchase={...r,route:active.route};const atSupplier=typeof PrintOrderPlanning!=='undefined'&&PrintOrderPlanning.is(purchase);if(atSupplier)purchase.customerNumber=PrintOrderPlanning.customerNumber(r)||active.lines.find(l=>String(l.id)===String(r.lineId))?.customerNumber;return `<section class="op-row" data-work-code="${esc(r.code)}" data-op-key="${r.key}"><div class="op-main-row"><label class="op-work"><span>Werksoort${r.manualExtra?' (extra)':''}</span>${r.manualExtra?`<select class="field" data-op="code">${opt(works.map(w=>[w[0],w[1]]),r.code)}</select>`:`<input class="field" value="${esc(isExternal(r)?'Werk derden':r.action)}" readonly aria-label="Werksoort uit calculatie">`}</label>${input(r,'hours','Duur (u)')}<div class="op-date-column">${input(r,'date','Plandag')}<label class="op-hard-date" title="Harde datum"><input type="checkbox" data-op="fixed" aria-label="Harde datum" ${r.fixed?'checked':''}> Hard</label></div>${timeFields(r)}${montageCrew(r)?`<fieldset class="op-crew op-montage-crew"><legend>Montageteam</legend>
     ${allPeople(db,r.dept,r.date).map(n=>`<label><input type="checkbox" data-op-person="${esc(n)}" ${r.people.includes(n)?'checked':''}> ${esc(n)}</label>`).join('')}</fieldset>`:`<div class="op-crew"><label><span>${typeof PrintOrderPlanning!=='undefined'&&PrintOrderPlanning.is(r,active.route)?'Wie bestelt':'Medewerker'}</span><select class="field" data-op-person-select ${r.people.length>1?'hidden':''}><option value="">Nog toewijzen</option>${opt(allPeople(db,r.dept,r.date).map(n=>[n,n]),r.people[0]||'')}</select><input class="field" data-op-crew-summary readonly aria-label="Gekozen medewerkers" value="${esc(r.people.join(', '))}" ${r.people.length>1?'':'hidden'}></label></div>` }</div><div class="op-row-footer"><div class="op-row-badges">${badges(r)}${canDivide(r)&&!r.done?`<button class="textlink" type="button" data-op-split="${r.key}">Verdelen over dagen</button>`:''}</div><details class="op-details" data-op-disclosure="${detailsKey}" ${disclosure.has(detailsKey)?'open':''}><summary>${atSupplier&&r.purchaseSupplier?'Werk derden · '+esc(r.purchaseSupplier):'Details / afspraken'}</summary><div class="op-details-body">
 <div class="op-detail-work-meta"><span class="op-work-meta"><span>${r.budgetHours==null?'Begrote uren onbekend':Calculation.decimalText(r.budgetHours)+' u begroot'}</span><span>${esc(r.dept)}</span></span></div>
 ${montageCrew(r)?'':`<div class="op-crew op-extra-crew"><details data-op-disclosure="${crewKey}" ${disclosure.has(crewKey)?'open':''}><summary>Meerdere ${r.dept==='Montage'?'monteurs':'medewerkers'}</summary><label class="op-multiple"><input type="checkbox" data-op-multiple ${r.people.length>1?'checked':''}> Meerdere toewijzen</label><div class="op-crew-options" ${r.people.length>1?'':'hidden'}>${allPeople(db,r.dept,r.date).map(n=>`<label><input type="checkbox" data-op-person="${esc(n)}" ${r.people.includes(n)?'checked':''}> ${esc(n)}</label>`).join('')}</div></details></div>`}
 ${atSupplier?`<div class="op-row-purchase">${PrintOrderPlanning.fields(purchase)}</div>`:''}
 <div class="op-detail-grid"><label class="op-machine"><span>Machine</span><select class="field" data-op="machine">${opt(machineOptions(r.machine),r.machine)}</select></label>${!r.planId&&r.budgetHours==null?`<label><span>Orderregel</span><select class="field" data-op="lineId">${opt(active.lines.map(l=>[l.id,l.subject||l.id]),r.lineId)}</select></label>`:''}<label><span>Afdeling</span><select class="field" data-op="dept">${opt(Object.keys(people).map(n=>[n,n]),r.dept)}</select></label>${r.manualExtra?input(r,'extraRate','Uurtarief extra (€)'):''}${input(r,'overtimeHours','Waarvan overwerk (u)')}${input(r,'priorityRank','Vaste dagprioriteit','number')}${input(r,'priorityNote','Afspraak / reden prioriteit')}</div><label><span class="label">Uitvoeringsinstructies</span><textarea class="field" data-op="instructions" rows="2">${esc(r.instructions||r.note||'')}</textarea></label><div class="op-detail-actions"><button class="btn small" type="button" data-op-suggest="${r.key}" ${r.fixed?'disabled':''}>3 dagen voorstellen</button>${!canDivide(r)?`<button class="btn small" type="button" data-op-split="${r.key}">Splitsen over dagen</button>`:''}${!r.planId?`<button class="textlink" type="button" data-op-remove="${r.key}">Werksoort wegnemen</button>`:''}</div><div class="op-suggestions" id="op-suggest-${i}" aria-live="polite"></div><div class="op-row-capacity" data-op-capacity="${r.key}"></div></div></details></div></section>`;}
 function deferredRow(row){
  const blocks=(productionForecast?.blocks||[]).filter(block=>block.line===String(row.lineId)&&block.code===row.code);
  const dates=[...new Set(blocks.map(block=>block.date))].sort().map(DateFields.show);
  return `<div class="op-row op-deferred-row" data-work-code="${esc(row.code)}"><strong>${esc(row.action)}</strong>
   <span>${dates.length?esc(dates.join(', ')):'Nog te plannen'}</span><small>${dates.length?'Voorlopig · ':''}Via Dagvoorstel</small></div>`;
 }
 function groupedRows(){
  const visible=rows.filter(row=>row.enabled!==false||(active.flexProduction&&row.dept==='Logistiek'&&!row.parked));
  const ids=[...new Set(visible.map(row=>row.lineId))];
  return ids.map((id,i)=>{
   const items=visible.filter(row=>row.lineId===id).sort((a,b)=>workOrder(a)-workOrder(b)||
    String(a.date||'9999').localeCompare(String(b.date||'9999')));
   const duration=items.reduce((hours,row)=>hours+(num(row.hours)||0),0);
   return `<section class="op-line-group"><header class="op-line-header"><div><span>REGEL ${i+1}</span>
    <strong>${esc(items[0].label||active.title)}</strong></div><small>${items.length} werksoorten · ${Calculation.decimalText(duration)} taakuren</small></header>
    ${items.map(row=>row.enabled===false?deferredRow(row):rowHtml(row,rows.indexOf(row))).join('')}</section>`;
  }).join('')||'<p class="empty">Geen werksoorten met uren in een opgeslagen calculatie gevonden.</p>';
 }
 function deferredProduction(){
  const deferred=rows.filter(row=>row.dept==='Logistiek'&&row.enabled===false&&!row.done&&!row.parked);
  if(!deferred.length)return '';
  const duration=deferred.reduce((hours,row)=>hours+(num(row.hours)||0),0);
  const notices=[];
  if(productionForecast){
   if(productionForecast.pending.length||productionForecast.blocks.some(block=>block.date>block.deadline))notices.push('Een deel van de productie past nog niet vóór de uiterste klaar-datum. Controleer de capaciteit of pas de afspraak aan.');
   else if(productionForecast.blocks.some(block=>block.date>block.target))notices.push('De productie past vóór de uiterste klaar-datum. De voorkeursbuffer van twee werkdagen wordt kleiner.');
   if(productionForecast.untimed)notices.push('Bij bestaande afspraken zonder starttijd is er rekening gehouden met de gereserveerde uren. Controleer de tijdvakken bij het dagvoorstel.');
  }
  return '<details class="op-deferred-production" data-op-disclosure="forecast"'+(disclosure.has('forecast')?' open':'')+'>'+
   '<summary>Productie via Dagvoorstel · '+esc(Calculation.decimalText(duration))+' u begroot</summary><p class="subtext">'+
   (productionForecast?'Voorlopige datums. Het dagvoorstel kan ze na Proef OK bijstellen.':
    'Het dagvoorstel verdeelt het werk na Proef OK.')+'</p>'+
   notices.map(note=>'<p class="note">'+esc(note)+'</p>').join('')+'</details>';
 }
 function clearProductionForecast(){
  if(!productionForecast)return;
  productionForecast=null;
  const panel=document.querySelector('#op-production-forecast');
  if(panel)panel.innerHTML=deferredProduction();
  for(const entry of document.querySelectorAll('.op-deferred-row')){
   entry.querySelector('span').textContent='Nog te plannen';
   entry.querySelector('small').textContent='Via Dagvoorstel';
  }
 }
 function totals(){const enabled=rows.filter(r=>r.enabled!==false),duration=enabled.reduce((n,r)=>n+(num(r.hours)||0),0),personHours=enabled.reduce((n,r)=>n+(num(r.hours)||0)*Math.max(1,r.people.length),0),missing=enabled.filter(r=>!r.date||!r.people.length).length;return `<span><b>${enabled.length}</b> werksoorten in dit voorstel</span><span><b>${Calculation.decimalText(duration)}</b> taakuren</span><span><b>${Calculation.decimalText(personHours)}</b> personeelsuren*</span><span class="${missing?'op-needs-input':''}"><b>${missing}</b> nog aanvullen</span>`;}
 function applyFlexProduction(){
  for(const row of rows)if(row.dept==='Logistiek'&&row.code!=='delivery'&&!supplierTask(row,active)&&!preparation(row,active,rows)&&!row.planId&&!row.manualExtra)
   row.enabled=!active.flexProduction;
 }
 function designNotice(){
  if(!active.proofExpected||typeof LogisticsDayProposal==='undefined')return '';
  const mountingDate=rows.filter(row=>row.enabled&&['workshop','location'].includes(row.code)&&!row.parked)
   .map(row=>DateFields.iso(row.date)).filter(Boolean).sort()[0];
  const deliveryDate=mountingDate||(rows.some(row=>row.enabled&&['workshop','location'].includes(row.code))?active.due:'');
  const targetDate=deliveryDate?LogisticsDayProposal.workday(deliveryDate,-2):active.due;
  const lastDate=deliveryDate?LogisticsDayProposal.workday(deliveryDate,-1):active.due;
  const workload=rows.filter(row=>row.dept==='Logistiek'&&!row.done&&!row.parked&&!preparation(row,active,rows)).reduce((sum,row)=>sum+Math.max(0,num(row.hours)||0)*60,0);
  return workload?LogisticsDayProposal.designRisk(active.proofExpected,targetDate,lastDate,workload):'';
 }
 function milestoneFields(){
  const field=(name,label,value,css='')=>`<label class="${css}"><span>${label}</span><input class="field" name="${name}"
   type="text" data-date data-calendar-open-on-click inputmode="numeric"
   placeholder="dd-mm-jjjj" value="${esc(DateFields.show(value))}"></label>`;
  const opmaak=hasOpmaak(rows);
  return '<div class="op-milestones">'+field('designStart',opmaak?'Start order / opmaak':'Start order / prepress',active.designStart)+
   (opmaak?field('proofExpected','Verwachte datum proef OK',active.proofExpected):'')+
   '<div class="op-delivery-milestone">'+field('planningDue','Gewenste leverdatum',active.due,'op-order-due')+
   '<button class="btn" type="button" data-op-end-date>Stel einddatum voor</button>'+
   '<button class="btn primary" type="button" data-op-backwards>Planning voorstellen</button></div></div>';
 }
 function milestoneError(required,needsDue=true){
  const opmaak=hasOpmaak(rows),startStage=opmaak?'opmaak':'prepress';
  if(required&&!active.designStart)return 'Vul de startdatum voor '+startStage+' in.';
  if(required&&opmaak&&!active.proofExpected)return 'Vul de verwachte datum proef OK in.';
  if(required&&!opmaak&&rows.length&&!rows.some(row=>row.code==='prepress'))return 'Vul prepressuren in de calculatie in om de start te plannen.';
  if(active.designStart&&active.proofExpected&&active.proofExpected<active.designStart)return 'De verwachte datum proef OK kan niet vóór de start van de opmaak liggen.';
  if(!needsDue)return '';
  if(!active.due)return 'Vul een geldige gewenste leverdatum in.';
  if(active.proofExpected>active.due||active.designStart>active.due)return 'De gewenste leverdatum kan niet vóór de start van de order of het verwachte proefakkoord liggen.';
  return '';
 }
 function draw(){
  if(!hasOpmaak(rows))active.proofExpected=active.designStart;
  const warning=designNotice();showModal(active.testOrder?'Testorder inplannen':'Order inplannen',`<form id="order-plan-form" novalidate>
 <div class="op-order-summary"><h3>${esc(active.title)}</h3><p>${esc(active.client)} · ${esc(active.number)} · ${esc(active.route)}</p></div>
 ${milestoneFields()}
 <p class="note" data-op-design-risk ${warning?'':'hidden'}>${esc(warning)}</p>
 <div id="op-errors" class="note" role="alert" hidden></div>
 <div class="op-proposal">
 <div id="op-rows">${groupedRows()}</div>
 <div id="op-production-forecast">${deferredProduction()}</div>
 <div class="op-editor-tools"><button type="button" class="btn small" data-op-add>Werksoort toevoegen</button>
 <details class="op-help op-settings" data-op-disclosure="settings" ${disclosure.has('settings')?'open':''}><summary>Planinstellingen</summary>
 <label class="op-target"><span>Plandoel</span><input class="field" name="planningTarget" type="number" min="1" max="100" value="${Math.round(target*100)}">%</label><div class="op-force-today"><label><input type="checkbox" name="forceToday" ${forceToday?'checked':''}> Vandaag geforceerd toestaan</label><input class="field" name="forceReason" placeholder="Reden voor spoedplanning" value="${esc(forceReason)}" ${forceToday?'':'hidden'}><small>Standaard vanaf morgen</small></div></details><div class="op-totals" id="op-totals">${totals()}</div><button type="button" class="btn small" data-op-flex-production>${active.flexProduction?'Logistiek handmatig plannen':'Productie via dagvoorstel'}</button>${active.flexProduction?'<span class="subtext">Productie voor Luc volgt na Proef OK in het logistieke dagvoorstel.</span>':''}${active.lines.filter(l=>(db.requests||[]).some(r=>r.id===l.id)).map(l=>`<button type="button" class="btn small" data-open="${esc(l.id)}">Calculatie / dossier openen</button>`).join('')}<details class="op-resources" data-op-disclosure="resources" ${disclosure.has('resources')?'open':''}><summary>Beschikbaarheid medewerkers</summary><div id="op-day-resources">Kies een dag bij een werksoort.</div></details><details class="op-help"><summary>Planregels en vervanging</summary><p>Jennifer is standaard voor Studio en Luc voor Logistiek. Beiden zijn in beide afdelingen te kiezen. Bij afwezigheid van Luc kan de suggestie Jennifer voorstellen, rekening houdend met haar ingeplande uren.</p><p>Uren gelden per medewerker; reistijd is een eigen taak. * Bij nog niet toegewezen werk telt de samenvatting voorlopig één persoon. De werkvolgorde staat onder Details. De dagvolgorde zonder starttijden moet nog worden gecontroleerd. Overwerk kleurt de dag paars. Exacte vrije tijdvakken en machinecapaciteit zijn nog niet aangesloten.</p></details></div><div class="op-save-bar"><small data-op-save-status role="status">${active.testOrder?'Testplanning tot herladen':'Opslag in de centrale planning'}</small><p class="op-save-error" data-op-save-error role="alert" hidden></p><button type="button" class="btn" data-action="close">Annuleren</button><button type="submit" class="btn primary" data-op-save data-save-action>${active.testOrder?'Testplanning bewaren':'Planning opslaan'}</button></div></div></form>`,active.client);if(typeof PrintOrderPlanning!=='undefined')PrintOrderPlanning.hydrate();updateCapacity();}
 function crewSelection(row,changed){const select=row.querySelector('[data-op-person-select]'),multiple=row.querySelector('[data-op-multiple]'),checks=[...row.querySelectorAll('[data-op-person]')];if(!select||!multiple)return checks.filter(x=>x.checked).map(x=>x.dataset.opPerson);if(!multiple.checked){if(changed===multiple)select.value=checks.find(x=>x.checked)?.dataset.opPerson||'';for(const x of checks)x.checked=x.dataset.opPerson===select.value;}const names=multiple.checked?checks.filter(x=>x.checked).map(x=>x.dataset.opPerson):select.value?[select.value]:[];select.hidden=multiple.checked;const summary=row.querySelector('[data-op-crew-summary]');if(summary){summary.hidden=!multiple.checked;summary.value=names.join(', ');}const options=row.querySelector('.op-crew-options');if(options)options.hidden=!multiple.checked;return names;}
 function capture(){const f=document.querySelector('#order-plan-form');if(!f)return;for(const el of f.querySelectorAll('[data-op-key]')){const r=rows.find(r=>r.key===el.dataset.opKey);if(typeof PrintOrderPlanning!=='undefined')PrintOrderPlanning.syncExecutionDate(el.querySelector('[data-op="date"]'));for(const x of el.querySelectorAll('[data-op]'))r[x.dataset.op]=['date','purchaseExpectedDate','productionStartDate'].includes(x.dataset.op)?(DateFields.iso(x.value)||(x.value.trim()?x.value:'')):x.dataset.op==='fixed'?x.checked:x.value;if(r.planningTimeBasis==='end')r.start=startFromEnd(r);r.people=crewSelection(el);if(typeof PrintOrderPlanning!=='undefined')Object.assign(r,PrintOrderPlanning.readDelivery(el,r));r.sequence=workOrder(r);}target=Number(f.elements.planningTarget.value)/100;active.due=DateFields.iso(f.elements.planningDue.value);active.designStart=DateFields.iso(f.elements.designStart?.value||'');active.proofExpected=hasOpmaak(rows)?DateFields.iso(f.elements.proofExpected?.value||''):active.designStart;forceToday=f.elements.forceToday.checked;forceReason=f.elements.forceReason.value.trim();
  const notice=f.querySelector?.('[data-op-design-risk]');
  if(notice){const warning=designNotice();notice.textContent=warning;notice.hidden=!warning;}
 }
 async function updateCapacity(){
  const totalsEl=document.querySelector('#op-totals');if(totalsEl)totalsEl.innerHTML=totals();const token=++seq;const dates=[...new Set(rows.map(r=>r.date).filter(Boolean))];if(typeof PlanningCapacity==='undefined')return;await Promise.all(dates.map(date=>PlanningCapacity.ensure([date])));if(token!==seq||!document.querySelector('#order-plan-form'))return;const resourceBox=document.querySelector('#op-day-resources');if(resourceBox)resourceBox.innerHTML=dates.map(date=>`<h4>${DateFields.show(date)}</h4><div class="table-scroll"><table><thead><tr><th>Naam / afdeling</th><th>Rooster</th><th>Afwezig / correctie</th><th>Netto</th><th>Ingepland</th><th>Ruimte tot doel</th></tr></thead><tbody>${Object.keys(people).flatMap(dept=>{const source=PlanningCapacity.day(dept,date);return source&&source.people.length?source.people.map(p=>{const tasks=[...outside(db,active,rows),...rows.filter(r=>r.enabled&&!r.done&&!r.parked)].filter(r=>r.date===date&&(r.people||[]).includes(p.name)),planned=tasks.reduce((n,r)=>n+(num(r.hours)||0),0),overtime=tasks.reduce((n,r)=>n+(num(r.overtimeHours)||0),0);return `<tr><td>${esc(p.name)} · ${dept}</td><td>${Calculation.decimalText(p.base)} u</td><td>${[['Vrij',p.free],['Ziek',p.sick],['Cursus',p.course],['Overurencorrectie',p.overtime]].filter(([,h])=>h).map(([l,h])=>l+' '+Calculation.decimalText(Math.abs(h))+' u').join(' · ')||'Geen geregistreerde afwijking'}</td><td>${Calculation.decimalText(p.available)} u</td><td>${Calculation.decimalText(planned)} u${overtime?' · overwerk '+Calculation.decimalText(overtime)+' u':''}</td><td>${Calculation.decimalText(p.available*target-planned)} u</td></tr>`;}):[`<tr><td colspan="6">${dept}: beschikbaarheid niet bekend</td></tr>`];}).join('')}</tbody></table></div>`).join('')+'<p class="subtext">Beschikbaarheid komt uit het rooster en de ingelezen dagregistraties. Expliciete cursusuren worden eenmaal als afwezigheid afgetrokken. Ontbrekende registraties kunnen hier niet worden getoond.</p>';for(const r of rows){const el=document.querySelector('[data-op-capacity="'+r.key+'"]');if(!el||!r.date)continue;const metrics=load(db,active,rows,r,r.date,PlanningCapacity);el.innerHTML=metrics.map(m=>{const known=Number.isFinite(m.available),over=known&&m.planned+m.extra>m.available*target;return `<span class="${over?'op-warning':''}" title="${known?esc('Netto '+Calculation.decimalText(m.available)+' u; '+Calculation.decimalText(m.planned)+' u ander werk; '+Calculation.decimalText(m.extra)+' u deze taak.'):''}">${esc(m.name)} · ${known?Calculation.decimalText(m.planned+m.extra)+' / '+Calculation.decimalText(m.available*target)+' u ('+Math.round(target*100)+'%)'+(over?' · boven doel':''):'beschikbaarheid onbekend'}</span>`;}).join('');const badgeBox=document.querySelector('[data-op-key="'+r.key+'"] .op-row-badges');if(badgeBox)badgeBox.innerHTML=badges(r);}}
 async function offer(key){capture();const r=rows.find(r=>r.key===key),box=document.querySelector('#op-suggest-'+rows.indexOf(r));if(!r||!box||r.fixed)return;if(!(num(r.hours)>0)){box.textContent='Vul eerst de geplande duur in.';return;}if(!active.due){box.textContent='Vul eerst bovenaan de gewenste leverdatum in.';return;}box.textContent='Terugrekenen vanaf leverdatum…';const token=++seq,dates=dateRange(active.due);await PlanningCapacity.ensure(dates);if(token!==seq||!document.querySelector('#order-plan-form'))return;const result=suggest(rows,db,active,r,dates,PlanningCapacity,target,{forceToday,forceReason,phaseDates:!!active.designStart&&!!active.proofExpected});box.innerHTML=result.length?result.map(d=>{const crew=candidateCrew(r,d,PlanningCapacity),replacement=crew.join(',')!==r.people.join(',');return `<button type="button" class="btn small" data-op-use="${r.key}" data-op-day="${d}" data-op-crew="${esc(crew.join('|'))}">${DateFields.show(d)}${replacement?' · Jennifer vervangt Luc':''}</button>`;}).join('')+'<small>Laatste passende dagen vóór levering. Meerdere werksoorten op dezelfde dag zijn mogelijk; starttijd nog kiezen.</small>':'Geen passende dag gevonden in de 28 dagen vóór de leverdatum. Vandaag is standaard uitgesloten. Controleer capaciteit of leverdatum.';}
 async function proposalContext(ranges,box){
  const token=++seq,form=document.querySelector('#order-plan-form');
  const confirmed=typeof LogisticsOrderProposal==='undefined'?null:LogisticsOrderProposal;
  box.hidden=false;
  box.textContent='Beschikbaarheid en vaste afspraken ophalen…';
  const results=await Promise.allSettled([...ranges.map(days=>PlanningCapacity.ensure(days)),
   ...(confirmed?[confirmed.refreshConfirmed()]:[])]);
  if(token!==seq||form!==document.querySelector('#order-plan-form'))return null;
  const failure=results.find(result=>result.status==='rejected');
  const error=failure?.reason?.message||ranges.map(days=>PlanningCapacity.error?.(days)).find(Boolean);
  if(error){box.textContent=error;return null;}
  return {form,data:confirmed?confirmed.withConfirmed(db):db};
 }
 async function proposeEndDate(){
  capture();
  const box=document.querySelector('#op-errors'),error=milestoneError(true,false);
  box.hidden=false;
  if(error){box.textContent=error;return;}
  if(!(target>0&&target<=1)){box.textContent='Vul een plandoel van 1 t/m 100% in.';return;}
  if(!rows.length){box.hidden=false;box.textContent='Vul eerst de werkuren in de calculatie aan.';return;}
  const designDays=datesFrom(active.designStart).filter(date=>date<=active.proofExpected);
  const endDays=datesFrom(active.proofExpected);
  const context=await proposalContext([designDays,endDays],box);
  if(!context)return;
  const {form,data}=context;
  const input=rows.map(row=>!row.fixed&&!row.planId&&proposedDates.get(row.key)===row.date?{...row,date:''}:row);
  const end=earliestEndDate(input,data,active,designDays,endDays,PlanningCapacity,target,{today:today(),forceToday,forceReason});
  if(!end){box.textContent='Geen haalbare einddatum gevonden. Controleer de uren, capaciteit en eventuele leverdatum van de leverancier.';return;}
  clearProductionForecast();
  active.due=end;
  form.elements.planningDue.value=DateFields.show(end);
  form.elements.planningDue.setCustomValidity?.('');
  box.textContent='Voorgestelde einddatum: '+DateFields.show(end)+'. Kies Planning voorstellen om het voorstel te bekijken.';
  form.elements.planningDue.focus?.();
 }
 async function proposeBackwards(){
  capture();
  const box=document.querySelector('#op-errors'),error=milestoneError(true);
  if(error||forceToday&&!forceReason){box.hidden=false;box.textContent=error||'Vul een reden in om vandaag te forceren.';return;}
  if(!(target>0&&target<=1)){box.hidden=false;box.textContent='Vul een plandoel van 1 t/m 100% in.';return;}
  if(!rows.length){box.hidden=false;box.textContent='Vul eerst de werkuren in de calculatie aan.';return;}
  const designDays=datesFrom(active.designStart).filter(date=>date<=active.proofExpected);
  const deliveryDays=dateRange(active.due).filter(date=>date>=active.proofExpected);
  const ranges=[designDays,deliveryDays].filter(days=>days.length);
  const dates=[...new Set(ranges.flat())];
  const context=await proposalContext(ranges,box);
  if(!context)return;
  for(const row of rows)if(!row.fixed&&!row.planId&&proposedDates.get(row.key)===row.date)row.date='';
  const pending=new Set(rows.filter(row=>row.enabled&&!row.date).map(row=>row.key));
  const result=backwards(rows,context.data,active,dates,PlanningCapacity,target,{forceToday,forceReason,phaseDates:true});
  rows=result.rows;
  proposedDates=new Map(rows.filter(row=>pending.has(row.key)&&row.date).map(row=>[row.key,row.date]));
 const shared=new Map();
 for(const row of rows){
  const key=sharedVehicleKey(row,active.lines);
  if(key&&row.date&&!row.done&&!shared.has(key))shared.set(key,row);
 }
 for(const row of shared.values())shareVehicleDates(rows,active.lines,row);
 productionForecast=rows.some(row=>row.dept==='Logistiek'&&row.enabled===false&&!row.done&&!row.parked)?
  LogisticsDayProposal.forecast(context.data,active,rows,deliveryDays,OrderPlanning,PlanningCapacity,target):null;
 draw();if(result.unplanned.length){const el=document.querySelector('#op-errors');el.hidden=false;el.textContent=result.unplanned.length+' werksoort(en) passen nog niet. Vul ontbrekende uren in of pas capaciteit of leverdatum aan. Bestaande dagen zijn behouden.';}}
 document.addEventListener('toggle',e=>{const k=e.target.dataset?.opDisclosure;if(k){if(e.target.open)disclosure.add(k);else disclosure.delete(k);}},true);
 document.addEventListener('input',e=>{if(e.target.id==='op-search'){search=e.target.value;document.querySelector('#op-results').innerHTML=groupList(groups(db));}});
 document.addEventListener('change',e=>{const row=e.target.closest?.('[data-op-key]');if(!row&&!e.target.closest?.('#order-plan-form'))return;
 if(row||['designStart','proofExpected','planningDue','planningTarget'].includes(e.target.name))clearProductionForecast();
 if(row&&e.target.matches?.('[data-op-person-select],[data-op-multiple],[data-op-person]'))crewSelection(row,e.target);capture();if(e.target.name==='forceToday'){draw();return;}const r=rows.find(r=>r.key===row?.dataset.opKey);
 if(r&&e.target.hasAttribute?.('data-op-time-basis')){
  r.planningTimeBasis=e.target.value==='end'?'end':'start';
  r.endTime=r.planningTimeBasis==='end'?endFromStart(r):'';
  draw();
  document.querySelector('[data-op-key="'+r.key+'"] [data-op-time-basis]')?.focus();
  return;
 }
 if(r&&e.target.dataset.op==='fixed'){
  const suggestion=row.querySelector('[data-op-suggest]');
  if(suggestion)suggestion.disabled=r.fixed;
 }
 if(r&&e.target.dataset.op==='date'&&sharedVehicleKey(r,active.lines)){
 shareVehicleDates(rows,active.lines,r);draw();
 }else if(r&&e.target.dataset.op==='lineId'){const l=active.lines.find(l=>String(l.id)===String(r.lineId));r.label=l?.subject||'';r.sourceAddress=l?.executionAddress||null;r.executionMode=l?.executionMode||'';applyOrdering(r,l,true);draw();}else if(r&&e.target.dataset.op==='code'){const w=works.find(w=>w[0]===r.code);r.action=w[1];r.dept=w[2];r.machine=w[3];r.sequence=works.indexOf(w)+1;r.people=preferred(r.code);if(r.manualExtra)r.extraRate=extraRate(r.code);applyOrdering(r,active.lines.find(l=>String(l.id)===String(r.lineId)),true);r.sequence=workOrder(r);draw();}else if(r&&e.target.dataset.op==='purchaseSupplier'){draw();}else if(r&&e.target.dataset.op==='dept'){r.people=preferredDepartment(r.dept);draw();}else updateCapacity();});
 document.addEventListener('click',e=>{if(clientMode)return;const b=e.target.closest?.('[data-op-complete],[data-op-details],[data-op-open],[data-op-add],[data-op-remove],[data-op-split],[data-op-suggest],[data-op-use],[data-op-filter],[data-op-backwards],[data-op-end-date],[data-op-flex-production]');if(!b)return;if(b.dataset.opComplete)return completionForm(b.dataset.opComplete);if(b.dataset.opDetails)return details(b.dataset.opDetails);if(b.hasAttribute('data-op-backwards'))return proposeBackwards();if(b.hasAttribute('data-op-end-date'))return proposeEndDate();if(b.dataset.opOpen)return open(b.dataset.opOpen);if(b.dataset.opFilter){queueFilter=b.dataset.opFilter==='planned'?'planned':'new';render();return;}capture();
 if(b.hasAttribute('data-op-flex-production')){
 clearProductionForecast();active.flexProduction=!active.flexProduction;applyFlexProduction();
 draw();return;
 }if(b.hasAttribute('data-op-add')||b.dataset.opRemove||b.dataset.opSplit||b.dataset.opUse)clearProductionForecast();
 if(b.hasAttribute('data-op-add')){
  const line=active.lines[0]||{id:active.number,subject:active.title};
  const key=uid();
  rows.push({key,manualExtra:true,extraId:uid(),extraRate:'',lineId:line.id,label:line.subject||active.title,
   code:'other',action:'Andere werkzaamheden',dept:'Logistiek',machine:'',budgetHours:null,hours:'',sequence:15,
   date:'',start:'',people:preferredDepartment('Logistiek'),overtimeHours:0,priorityRank:'',priorityNote:'',fixed:false,
   enabled:true,instructions:line.repair?line.memo||'':'',sourceAddress:line.executionAddress||null,executionMode:line.executionMode||''});
  if(active.lines.length>1)disclosure.add(key+':details');
  draw();
  document.querySelector('[data-op-key="'+key+'"] [data-op="code"]')?.focus();
  return;
 }if(b.dataset.opRemove){rows=rows.filter(r=>r.key!==b.dataset.opRemove);draw();}if(b.dataset.opSplit){
  const row=rows.find(item=>item.key===b.dataset.opSplit);
  if(!row||row.done)return;
  const copy={...structuredClone(row),key:uid(),planId:null,extraId:row.manualExtra?uid():null,
   extraDecisionFingerprint:'',originalSnapshot:null,date:'',start:'',endTime:'',fixed:false,hours:'',
   priorityRank:'',priorityNote:'',overtimeHours:0,done:false,worked:0,logs:[],
   productionStartDate:typeof PrintOrderPlanning!=='undefined'?PrintOrderPlanning.productionOverride(row,active.route):row.productionStartDate};
  if(canDivide(row)){
   const total=num(row.hours);
   const elapsed=Math.max(0,Number(row.worked)||0,Number(row.overtimeHours)||0);
   const share=round((total-elapsed)/2);
   if(!(share>0)){toast('Vul de nog te verdelen uren in.');return;}
   copy.hours=share;
   row.hours=round(total-share);
   if(row.budgetHours!=null){
    copy.budgetHours=round(row.budgetHours*share/total);
    row.budgetHours=round(row.budgetHours-copy.budgetHours);
   }
  }
  rows.splice(rows.indexOf(row)+1,0,copy);
  draw();
  document.querySelector('[data-op-key="'+copy.key+'"] [data-op="date"]')?.focus();
  return;
 }if(b.dataset.opSuggest)offer(b.dataset.opSuggest);if(b.dataset.opUse){const r=rows.find(r=>r.key===b.dataset.opUse);if(!r||r.fixed)return;if(typeof PrintOrderPlanning!=='undefined')r.productionStartDate=PrintOrderPlanning.productionOverride(r,active.route);r.date=b.dataset.opDay;r.start='';r.endTime='';shareVehicleDates(rows,active.lines,r);if(b.dataset.opCrew)r.people=b.dataset.opCrew.split('|');draw();}});
 const extraTariff=code=>(typeof MasterData!=='undefined'?MasterData.planningTariff(code)?.[0]:undefined)??({design:1,prepress:2,preprint:29,external:2,print:24,cut:18,laminate:3,flat:19,pel:26,apply:25,complete:11,pack:21,workshop:9,travel:7,location:10,delivery:23,mill:32,spray:8})[code];
 function extraRate(code){const configured=typeof MasterData!=='undefined'?MasterData.planningRate(code):undefined;if(configured!==undefined)return configured;return Calculation.tariffs?.find(t=>t[0]===extraTariff(code))?.[2]??'';}
 const fingerprint=r=>[r.code,num(r.hours),Math.max(1,r.people.length),r.extraRate].join('|');
 const extraChoices=()=>rows.filter(r=>r.manualExtra&&r.extraDecisionFingerprint!==fingerprint(r));
 function syncExtraCalculation(data,g,extras){const changed=new Set();for(const row of extras){const line=(data.requests||[]).find(r=>String(r.id)===String(row.lineId))||(data.orders||[]).find(r=>String(r.id)===String(row.lineId));if(!line)throw Error('Geen gekoppelde calculatie gevonden voor '+row.label+'. Kies Nee of koppel eerst een calculatie.');const hours=num(row.hours)*Math.max(1,row.people.length),rate=num(row.extraRate);if(!Number.isFinite(rate)||rate<0)throw Error('Vul onder Details het uurtarief voor '+row.action+' in, of kies Nee.');const meta={id:row.extraId,code:row.code,description:row.action,hours,duration:num(row.hours),people:Math.max(1,row.people.length),rate,source:'planning',date:row.date},fields=[['vehicleCalculation','vehicleResult',typeof Vehicle!=='undefined'?Vehicle:null,'additionalAmount'],['displayCalculation','displayResult',typeof Displays!=='undefined'?Displays:null,'extra'],['clothCalculation','clothResult',typeof Cloths!=='undefined'?Cloths:null,'extra'],['printCalculation','printResult',typeof PrintWork!=='undefined'?PrintWork:null,'components'],['calculation','calculationResult',Calculation,'lines']],entry=fields.find(([key])=>line[key]);if(!entry)throw Error('Deze orderregel heeft nog geen opgeslagen calculatie. Kies Nee of vul eerst de calculatie in.');const [key,resultKey,engine,amountField]=entry,calc=line[key],old=(calc.planningExtras||[]).find(x=>x.id===meta.id),oldAmount=old?old.hours*old.rate:0;calc.planningExtras=(calc.planningExtras||[]).filter(x=>x.id!==meta.id);calc.planningExtras.push(meta);if(amountField==='lines'){const tariff=extraTariff(row.code),standard=Calculation.tariffs.find(t=>t[0]===tariff);calc.lines=(calc.lines||[]).filter(l=>l.planningExtraId!==meta.id);calc.lines.push({description:'Extra '+row.action,tariff:standard&&standard[2]===rate?String(tariff):'amount',qty:hours,rate,planningExtraId:meta.id});}else if(amountField==='components'){calc.components=calc.components.filter(c=>c.planningExtraId!==meta.id);calc.components.push({id:meta.id,kind:'other',description:'Extra '+row.action+' · '+hours+' u × € '+rate,sale:Math.round(hours*rate*100)/100,memo:'Toegevoegd vanuit planning',planningExtraId:meta.id});}else{if(amountField==='additionalAmount'&&!String(calc.additionalDescription||'').trim())calc.additionalDescription='Extra uren vanuit planning';calc[amountField]=Math.round(((num(calc[amountField])||0)-oldAmount+hours*rate)*100)/100;}calc.reviewed=false;try{line[resultKey]=engine.calculate(calc,line.route||g.route);}catch{line[resultKey]=null;}line.missing='Extra uren vanuit planning toegevoegd. Controleer calculatie en definitieve verkoopprijs.';if((data.requests||[]).includes(line))line.status='calc';row.extraInCalculation=true;changed.add(line);}
 for(const line of changed){line.version=(Number(line.version)||1)+1;line.history??=[];line.history.push('Extra werkuren vanuit planning in calculatie opgenomen · '+DateFields.show(today())+' · prijs opnieuw controleren.');}return data;}
 function reportError(message){if(!document.querySelector('#order-plan-form'))draw();for(const selector of ['#op-errors','[data-op-save-error]']){const el=document.querySelector(selector);if(el){el.hidden=false;el.textContent='Planning niet opgeslagen — '+message;}}const el=document.querySelector('[data-op-save-error]')||document.querySelector('#op-errors');el?.scrollIntoView?.({block:'nearest'});}
 function savingState(value){saving=value;if(value)for(const selector of ['#op-errors','[data-op-save-error]']){const el=document.querySelector(selector);if(el)el.hidden=true;}const button=document.querySelector('[data-op-save]');if(button){button.disabled=value;button.textContent=value?'Planning opslaan…':'Planning opslaan';}const status=document.querySelector('[data-op-save-status]');if(status)status.textContent=value?'Bezig met centraal opslaan…':'Opslag in de centrale planning';}
 async function savePlanning(includeExtras=false){if(saving)return;if(active?.testOrder)return saveTestPlanning();savingState(true);let localSaved=false;try{const stored=JSON.parse(localStorage.getItem('dse-prototype-v1')||'null'),proposed=structuredClone(stored?.requests?stored:db);if(!proposed.plan)proposed.plan=structuredClone(db.plan||[]);const staged=structuredClone(rows),choices=staged.filter(r=>r.manualExtra&&r.extraDecisionFingerprint!==fingerprint(r));if(includeExtras)syncExtraCalculation(proposed,active,choices);for(const r of choices){r.extraDecisionFingerprint=fingerprint(r);if(!includeExtras)r.extraInCalculation=false;}const existingIds=new Set((proposed.plan||[]).map(p=>p.id));commit(proposed,active,staged,{forceToday,forceReason});const created=proposed.plan.filter(p=>!existingIds.has(p.id));for(const r of staged.filter(r=>r.enabled&&!r.planId)){const p=created.shift();if(p){r.planId=p.id;r.originalDate=p.date;}}if(!active.repairLineId){proposed.orderPlanningSettings??={};proposed.orderPlanningSettings[active.key]={...proposed.orderPlanningSettings[active.key],due:active.due,
 designStart:active.designStart||'',proofExpected:active.proofExpected||'',flexProduction:active.flexProduction===true,productionForecast};}proposed.planningTarget=target;localStorage.setItem('dse-prototype-v1',JSON.stringify(proposed));rows=staged;for(const r of rows.filter(r=>r.enabled)){const p=proposed.plan.find(p=>p.id===r.planId);if(p)r.originalSnapshot=JSON.stringify(p);}if(typeof QuickCalculations!=='undefined')QuickCalculations.retainTransient(proposed,db);db=proposed;localSaved=true;if(typeof CloudStorage==='undefined')throw Error('Centrale opslag is niet aangesloten.');const planIds=rows.filter(row=>row.enabled).map(row=>row.planId);
 const settingsId=active.repairLineId||active.kind==='approved'?null:active.key;
 const calculationIds=includeExtras?[...new Set(choices.map(row=>{
  const kind=(db.requests||[]).some(line=>String(line.id)===String(row.lineId))?'requests':'orders';
  return kind+'|'+row.lineId;
 }))]:[];
 await CloudStorage.syncOrderPlanning({planIds,settingsId,calculationIds});closeModal();if(originView==='Overzicht'&&typeof ActionLists!=='undefined')ActionLists.resumeOrder(active.number);else{view=originView;if(originView==='Orders inplannen'){queueFilter='planned';search='';}render();markSelection(true);}toast(includeExtras?'Planning centraal opgeslagen; extra uren in de calculatie opgenomen voor controle.':'Planning centraal opgeslagen.');return true;}catch(err){reportError((localSaved?'De lokale kopie is bewaard, maar centraal opslaan is niet bevestigd. ':'')+(err.message||'Probeer opnieuw.'));return false;}finally{savingState(false);}}
 document.addEventListener('click',e=>{if(clientMode)return;const b=e.target.closest?.('[data-op-extra-choice]');if(!b)return;if(b.dataset.opExtraChoice==='back')return draw();savePlanning(b.dataset.opExtraChoice==='yes');});
 document.addEventListener('submit',e=>{if(e.target.id!=='order-plan-form')return;e.preventDefault();if(clientMode||saving)return;const box=document.querySelector('#op-errors');try{capture();if(e.target.checkValidity&&!e.target.checkValidity()){if(typeof FormValidation!=='undefined')FormValidation.show(e.target,true);throw Error('Controleer de gemarkeerde invoervelden.');}const error=milestoneError(!rows.some(row=>row.planId));if(error)throw Error(error);
 if(active.designStart&&active.proofExpected){
  const outsideWindow=rows.find(row=>row.enabled&&row.date&&(!row.planId||row.date!==row.originalDate)&&
   phaseWindow(row,active,rows).some((bound,index)=>index?row.date>bound:row.date<bound));
  if(outsideWindow)throw Error(outsideWindow.action+': kies een plandag binnen de ingevulde datums.');
 }
if(!(target>0&&target<=1))throw Error('Vul een plandoel van 1 t/m 100% in.');if(!rows.length)throw Error('Vul eerst de calculatie aan of voeg bewust extra werk toe.');const issues=validations(rows,db,active,{forceToday,forceReason});if(issues.length)throw Error(issues.join('\n'));if(active.testOrder){saveTestPlanning();return;}const extras=extraChoices().filter(row=>!active.lines.find(line=>line.id===row.lineId)?.repair);if(extras.length){showModal('Extra uren',`<p>Moeten deze extra uren ook in de calculatie worden opgenomen?</p><ul>${extras.map(r=>`<li>${esc(r.action)} · ${Calculation.decimalText(num(r.hours)*Math.max(1,r.people.length))} personeelsuren${Number.isFinite(num(r.extraRate))?' · € '+Calculation.decimalText(num(r.extraRate))+'/u':''}</li>`).join('')}</ul><p class="subtext">Ja: calculatie aanvullen en voor controle markeren. Een bestaande definitieve verkoopprijs blijft staan totdat die wordt aangepast. Nee: alleen de planning aanvullen.</p><div class="actions"><button class="btn primary" data-op-extra-choice="yes">Ja — ook calculatie</button><button class="btn" data-op-extra-choice="no">Nee — alleen planning</button><button class="textlink" data-op-extra-choice="back">Terug</button></div>`,'Extra werk buiten de oorspronkelijke calculatie');return;}savePlanning(false);}catch(err){reportError(err.message);}});
 function extraOverview(r,key){const extras=r[key]?.planningExtras||[];return extras.length?`<section class="box op-calc-extras"><h3>Extra uren uit planning</h3>${extras.map(x=>`<p>${esc(x.description)} · ${Calculation.decimalText(x.hours)} personeelsuren × € ${Calculation.decimalText(x.rate)}</p>`).join('')}<p class="subtext">Opgenomen in de calculatie. Controleer de definitieve verkoopprijs.</p></section>`:'';}
 for(const [engine,key] of [[Calculation,'calculation'],[typeof Vehicle!=='undefined'?Vehicle:null,'vehicleCalculation'],[typeof PrintWork!=='undefined'?PrintWork:null,'printCalculation'],[typeof Displays!=='undefined'?Displays:null,'displayCalculation'],[typeof Cloths!=='undefined'?Cloths:null,'clothCalculation']])if(engine?.editor){const original=engine.editor;engine.editor=function(r,...rest){return original.call(this,r,...rest)+extraOverview(r,key)+(key==='calculation'?`<input type="hidden" name="planningExtras" value="${esc(JSON.stringify(r.calculation?.planningExtras||[]))}">`:'');};}
 function fromLink(){if(!clientMode&&window.location?.hash==='#inplannen'){showList();view='Orders inplannen';render();}}if(typeof window!=='undefined'){window.addEventListener?.('hashchange',fromLink);fromLink();}
 return {invoiced,running,completeProduction,completePlanItem,planLine,completionForm,saveCompletion,showList,details,markSelection,applyOrdering,savePlanning,reportError,rowHtml,crewSelection,syncExtraCalculation,extraRate,eligibleTasks,proofState,recordProof,planningProgress,today,backwards,dateRange,preferred,candidateCrew,groupList,works,groups,proposals,draft,validations,commit,load,suggest,compare,page,open,testOrders,openTest};
})();
