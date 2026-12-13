const LogisticsOrderProposal=(()=>{
 const endpoint='/api/logistics/proposals';
 const periods=[['08:15','10:00'],['10:15','12:30'],['13:00','15:00'],['15:15','16:30']];
 const asMinutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3,5));
 const format=n=>Number.isFinite(n)?String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'):'';
 const clock=value=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value||'')?asMinutes(value):NaN;
 const staffIsLuc=p=>(p.people||[]).some(name=>/^luc$|^luuk$/i.test(name.trim()));
 const overlap=(a,b)=>a.date===b.date&&a.start<b.end&&b.start<a.end;
 const status=p=>String(p.status||'').trim().toLowerCase();
 const activePlan=p=>!p.done&&!p.parked&&!p.deleted&&!p.deletedAt&&!['geannuleerd','cancelled','canceled','vervallen','verwijderd','verloren'].includes(status(p));
 const key=row=>row.line+'|'+row.code;
 const nextDate=(date,n)=>LogisticsDayProposal.workday(date,n);
 let confirmed=[],revision=0,canConfirm=false,needsLogin=true,loaded=false,inFlight=null,active=null;

 async function request(values){
  const response=await fetch(endpoint,{credentials:'same-origin',cache:'no-store',...(values?{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}:{})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Afspraken konden niet worden opgehaald.');
  ({proposals:confirmed,revision,canConfirm,needsLogin}=result);
  loaded=true;
 }
 async function access(){
  await request();
  return {canConfirm,needsLogin};
 }
 function loadOnce(reload=false){
  if(loaded&&!reload)return Promise.resolve();
  if(inFlight)return inFlight;
  inFlight=request().then(()=>{
   if(document.querySelector('[data-logistics-proposal-date]'))render();
  }).catch(()=>{}).finally(()=>{inFlight=null;});
  return inFlight;
 }
 function withConfirmed(data,ignoreNumber=''){
  const orders=new Map((data.orders||[]).map(row=>[String(row.id),row]));
  const plan=data.plan||[],actual=new Set(plan.filter(p=>!p.deleted&&!p.deletedAt).map(p=>key({
   line:String(p.sourceLineId||p.order),code:p.workCode||OrderPlanning.works.find(([,label])=>label===p.action)?.[0]
  })));
  const today=OrderPlanning.today();
  const added=confirmed.filter(proposal=>proposal.number!==ignoreNumber).flatMap(proposal=>proposal.blocks.flatMap(block=>{
   const line=orders.get(block.line);
   if(!line||line.productionDone||OrderPlanning.invoiced(line)||block.date<today||actual.has(key(block)))return [];
   const type=OrderPlanning.works.find(([code])=>code===block.code);
   return [{id:'productievoorstel:'+key(block),sourceLineId:block.line,order:block.line,orderNumber:proposal.number,
    route:line.route,dept:'Logistiek',workCode:block.code,action:type?.[1]||(block.code==='control'?'Onderdelen controleren':'Productie'),
    machine:type?.[3]||'',date:block.date,start:format(block.start),hours:(block.end-block.start)/60,people:['Luc'],
    confirmedProduction:true}];
  }));
  return {...data,plan:[...plan,...added]};
 }
 function panel(){return document.querySelector('#logistics-order-proposal-form');}
 function open(number){
  if(clientMode||!/^6\d{5}$/.test(number))return;
  const order=(db.orderHeaders||[]).find(row=>String(row.orderNumber)===number)||(db.orders||[]).find(row=>String(row.orderNumber)===number);
  if(!order)return;
  const session=active={number,title:order.title||order.orderTitle||order.subject||'',customerDue:'',from:nextDate(OrderPlanning.today(),1),
   draft:[],pending:[],notice:'',busy:false,estimates:{control:'',pack:''},initial:true};
  showModal('Productievoorstel', '<form id="logistics-order-proposal-form"><div data-order-proposal-content></div></form>',esc(number+' · '+session.title));
  if(typeof drawerBack!=='undefined')drawerBack=()=>closeModal();
  draw(session);
  void refresh(session);
 }
 function draw(session){
  const form=panel(),target=form?.querySelector('[data-order-proposal-content]');
  if(!target||active!==session)return;
  const stored=confirmed.find(proposal=>proposal.number===session.number);
  target.innerHTML='<div class="logistics-proposal-inputs"><label>Plannen vanaf <input class="field" name="from" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" data-date-min="'+esc(OrderPlanning.today())+
   '" value="'+esc(DateFields.show(session.from))+'" required></label><label>Gewenste uiterste opleverdatum <input class="field" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" name="customerDue" value="'+esc(DateFields.show(session.customerDue))+'"></label>'+
   '<button class="btn primary" type="submit" value="generate" '+(session.busy?'disabled':'')+'>Maak voorstel</button>'+
   '<button class="btn" type="button" data-order-proposal-refresh '+(session.busy?'disabled':'')+'>Haal afspraken op</button></div>'+
   '<details '+(session.estimates.control||session.estimates.pack?'open':'')+'><summary>Ontbrekende tijden voor montage aanvullen</summary>'+
    '<div class="logistics-proposal-inputs"><label>Controle per orderregel (min) <input class="field" type="number" min="1" max="120" name="control" value="'+esc(session.estimates.control)+'"></label>'+
    '<label>Inpakken per orderregel (min) <input class="field" type="number" min="1" max="120" name="pack" value="'+esc(session.estimates.pack)+'"></label></div></details>'+
   (stored?'<p class="note">Bevestigd door '+esc(stored.confirmedBy)+' · '+stored.blocks.length+' blok(ken). Een nieuw voorstel vervangt de toekomstige blokken van deze order.</p>':'')+
   (session.notice?'<p role="status" class="note">'+esc(session.notice)+'</p>':'')+
   (session.draft.length||session.pending.length?'<p>Stappen vóór Proef OK zijn voorlopig. De daglijst geeft ze pas vrij na het proefakkoord.</p>':'')+
   (session.draft.length?'<div class="table-scroll"><table class="logistics-queue"><thead><tr><th>Orderregel</th><th>Handeling</th><th>Werkdag</th><th>Start</th><th>Duur</th><th>Uiterlijk klaar</th></tr></thead><tbody>'+
    session.draft.map((row,index)=>'<tr><td>'+esc(row.line)+'</td><td>'+esc(row.label)+(row.requiresProof?'<span class="subtext">Voorlopig · wacht op Proef OK</span>':'')+
     '</td><td><input class="field" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" data-proposal-block-day="'+index+'" aria-label="Werkdag voor '+esc(row.label)+'" value="'+esc(DateFields.show(row.date))+'" required></td>'+
     '<td><input class="field" type="time" data-proposal-block-time="'+index+'" aria-label="Starttijd voor '+esc(row.label)+'" value="'+format(row.start)+'" required></td>'+
     '<td>'+(row.end-row.start)+' min</td><td>'+esc(DateFields.show(row.deadline))+'</td></tr>').join('')+'</tbody></table></div>':'')+
   (session.pending.length?'<p><strong>Open punten</strong></p><ul>'+session.pending.map(value=>'<li>'+esc(value)+'</li>').join('')+'</ul>':'')+
   (session.draft.length&&!session.pending.length?(canConfirm?
    '<button class="btn primary" type="submit" value="confirm" '+(session.busy?'disabled':'')+'>Productievoorstel bevestigen</button>':
    '<p>Berry en Arnoud kunnen dit voorstel bevestigen. '+(needsLogin?'<a href="/personeel.html" target="_blank" rel="noopener">Aanmelden bij Personeel</a> en daarna <strong>Haal afspraken op</strong>.':'')+'</p>'):'');
 }
 function capture(session,form){
  session.from=DateFields.iso(form.elements.from.value);
  session.customerDue=DateFields.iso(form.elements.customerDue.value);
  session.estimates={control:form.elements.control.value,pack:form.elements.pack.value};
  session.draft=session.draft.map((row,index)=>{
   const date=DateFields.iso(form.querySelector('[data-proposal-block-day="'+index+'"]')?.value??row.date);
   const start=clock(form.querySelector('[data-proposal-block-time="'+index+'"]')?.value??format(row.start));
   return {...row,date,start,end:start+(row.end-row.start)};
  });
 }
 async function refresh(session){
  session.busy=true;
  draw(session);
  try{
   if(inFlight)await inFlight;
   await request();
   if(session.initial){
    session.customerDue=confirmed.find(proposal=>proposal.number===session.number)?.customerDue||'';
    session.initial=false;
   }
  }catch(error){session.notice=error.message;}
  finally{session.busy=false;draw(session);}
 }
 async function generate(session){
  if(!session.from||session.from<OrderPlanning.today()||session.customerDue&&session.customerDue<session.from)
   throw Error('Kies een geldige startdag en een opleverdatum op of na die dag.');
  await request();
  const dates=[session.from,...Array.from({length:9},(_,index)=>nextDate(session.from,index+1))];
  if(typeof PlanningCapacity!=='undefined')await PlanningCapacity.ensure(dates);
  const plan=await CloudStorage.currentPlanning();
  const model=withConfirmed({...db,plan},session.number),simulated=[...model.plan];
  const draft=[];
  let pending=[];
  for(const date of dates){
   const capacity=typeof PlanningCapacity==='undefined'?null:PlanningCapacity.person('Luc',date);
   const result=LogisticsDayProposal.build({...model,plan:simulated},date,OrderPlanning,capacity,
    {forecastNumber:session.number,customerDue:session.customerDue,estimates:session.estimates});
   for(const row of result.proposed){
    if(row.number===session.number&&!row.plan)draft.push({line:row.id,code:row.code,date,start:row.start,end:row.end,
     label:row.label,deadline:row.deadline,machine:row.machine,requiresProof:row.requiresProof,release:row.release});
    if(!row.plan||row.plan.date===date)simulated.push({id:'sim-'+simulated.length,sourceLineId:row.id,order:row.orderLine,
     route:row.route,dept:'Logistiek',workCode:row.code,action:row.label,proof:row.plan?.proof,done:true,hours:(row.end-row.start)/60});
    if(row.plan){
     const idx=simulated.indexOf(row.plan);
     if(idx>=0)simulated.splice(idx,1);
    }
   }
   pending=[...result.waiting,...result.blocked].filter(row=>row.number===session.number||row.orderLine?.startsWith(session.number+'-'));
  }
  session.draft=draft;
  session.generatedDue=session.customerDue;
  session.generatedFrom=session.from;
  session.generatedRevision=revision;
  session.generatedEstimates=JSON.stringify(session.estimates);
  session.pending=pending.map(row=>[row.orderLine,row.label,row.reason].filter(Boolean).join(' · '));
  session.notice=draft.length?'Voorstel opgebouwd voor maximaal tien werkdagen.':'Er zijn geen losse productieblokken gevonden voor deze order.';
 }
 function checkDraft(session,plan){
  if(session.pending.length||!session.draft.length)throw Error('Los de open punten op en bouw het voorstel opnieuw op.');
  if(session.generatedDue!==session.customerDue)throw Error('De gewenste opleverdatum is gewijzigd. Maak het voorstel opnieuw.');
  if(session.generatedFrom!==session.from||session.generatedRevision!==revision)throw Error('De startdatum of afspraken zijn gewijzigd. Maak het voorstel opnieuw.');
  if(session.generatedEstimates!==JSON.stringify(session.estimates))throw Error('Een geschatte tijd is gewijzigd. Maak het voorstel opnieuw.');
  const fixed=plan.filter(activePlan);
  const previous=new Map();
  for(const block of session.draft){
   if(!block.date||block.date<OrderPlanning.today()||block.date>block.deadline||block.date<block.release||
    typeof PlanningCapacity!=='undefined'&&PlanningCapacity.person('Luc',block.date)?.available<=0||
    !periods.some(([from,to])=>block.start>=asMinutes(from)&&block.end<=asMinutes(to)))
    throw Error(block.line+' · '+block.label+': kies een passend tijdvak vóór de uiterste klaar-datum.');
   const prior=previous.get(block.line);
   if(prior&&(block.date<prior.date||block.date===prior.date&&block.start<prior.end))
    throw Error(block.line+': een stap staat vóór een eerdere handeling.');
   previous.set(block.line,block);
   if(fixed.some(p=>p.date===block.date&&(staffIsLuc(p)||block.machine&&p.machine===block.machine)&&
    (!Number.isFinite(clock(p.start))||overlap(block,{date:p.date,start:clock(p.start),end:clock(p.start)+Number(p.hours)*60}))))
    throw Error(block.line+': dit blok overlapt met een bestaande afspraak of bezette machine.');
  }
  for(const date of new Set(session.draft.map(block=>block.date))){
   const available=typeof PlanningCapacity==='undefined'?null:PlanningCapacity.person('Luc',date);
   const limit=available?Math.max(0,Math.min(435,435+Math.min(0,Math.round((available.adjustment||0)*60)))):435;
   const booked=fixed.filter(row=>row.date===date&&staffIsLuc(row)).reduce((sum,row)=>sum+Math.ceil((Number(row.hours)||0)*60),0);
   const extra=session.draft.filter(row=>row.date===date).reduce((sum,row)=>sum+row.end-row.start,0);
   if(booked+extra>limit)throw Error(DateFields.show(date)+': de beschikbare werktijd van Luc wordt overschreden.');
  }
 }
 document.addEventListener('click',event=>{
  if(clientMode)return;
  const button=event.target.closest?.('[data-order-proposal-number],[data-order-proposal-refresh]');
  if(!button)return;
  if(button.dataset.orderProposalNumber)open(button.dataset.orderProposalNumber);
  else if(active&&!active.busy){capture(active,panel());void refresh(active);}
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(clientMode||form.id!=='logistics-order-proposal-form')return;
  event.preventDefault();
  const session=active;
  if(!session||session.busy)return;
  capture(session,form);
  session.busy=true;
  session.notice='';
  draw(session);
  try{
   if(event.submitter?.value==='confirm'){
    const dates=[...new Set(session.draft.map(block=>block.date).filter(Boolean))].sort();
    if(typeof PlanningCapacity!=='undefined'&&dates.length)await Promise.all(dates.map(date=>PlanningCapacity.ensure([date])));
    checkDraft(session,await CloudStorage.currentPlanning());
    await request({number:session.number,customerDue:session.customerDue,revision,
     blocks:session.draft.map(({line,code,date,start,end})=>({line,code,date,start,end}))});
    session.notice='Productievoorstel bevestigd en opgenomen in het logistieke dagvoorstel.';
   }else await generate(session);
  }catch(error){session.notice=error.message;}
  finally{session.busy=false;draw(session);}
 });
 return {access,loadOnce,refreshConfirmed:()=>request(),withConfirmed};
})();
