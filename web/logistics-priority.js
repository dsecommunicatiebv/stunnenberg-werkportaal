const LogisticsPriority=(()=>{
 let selectedDay='', ordering=null, loading=false, moving=false, message='', switchEmployee=false, dayStep=0;
 const dayCompletions=new Map();
 const dayCompletionTime=new Intl.DateTimeFormat('nl-NL',{
  timeZone:'Europe/Amsterdam',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'
 });
 const endpoint='/api/logistics/priority';
 const id=item=>String(item.id);
 const clock=value=>/^([01]\d|2[0-3]):[0-5]\d$/.test(value||'')?Number(value.slice(0,2))*60+Number(value.slice(3)):null;
 const time=minutes=>String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
 const duration=value=>value!==null&&value!==''&&Number.isFinite(Number(value))?Number(value).toLocaleString('nl-NL',{maximumFractionDigits:2})+' u':'—';
 const machineName=value=>typeof MasterData!=='undefined'?
  MasterData.planningMachines(value).find(([key])=>key===value)?.[1]||value:value;
 const activity=item=>item.action||(typeof OrderPlanning!=='undefined'?
  OrderPlanning.works.find(([code])=>code===item.workCode)?.[1]:'')||'—';
 const cancelled=item=>item.deleted||item.deletedAt||/^(cancelled|canceled|geannuleerd|vervallen|verloren|deleted|verwijderd)$/i.test(String(item.status||'').trim());
 const dayTasks=[
  ['08:15','08:35','600911-1','Winkel De Hoek','Prepress raamfolie','Montage donderdag. Inpakken vandaag uiterlijk 15:30.'],
  ['08:35','08:45','600911-1','Winkel De Hoek','Colorado instellen en starten','Printcyclus ingepland tot 09:35.'],
  ['08:45','09:05','600912-1','Fietscentrum Elst','Prepress snijtekst','Verzending vandaag om 15:30. De Colorado loopt.'],
  ['09:05','09:15','600912-1','Fietscentrum Elst','Summa S2 140 instellen en starten','Plotcyclus ingepland tot 09:30.'],
  ['09:15','09:30','600913-1','Studio Rijn','Onderdelen pellen','Montage vrijdag. Dit blok past vóór het leeghalen van de Summa.'],
  ['09:30','09:35','600912-1','Fietscentrum Elst','Summa S2 140 leeghalen','Hierna is de snijtekst gereed om te pellen.'],
  ['09:35','09:45','600911-1','Winkel De Hoek','Colorado leeghalen','Hierna kan de folie worden gelamineerd.'],
  ['09:45','10:00','600911-1','Winkel De Hoek','Folie en laminator klaarzetten','Het lamineerblok begint na de pauze.'],
  ['10:00','10:15','','','Pauze','Vast pauzeblok.'],
  ['10:15','10:45','600911-1','Winkel De Hoek','Folie lamineren','Luc blijft het hele blok bij de laminator.'],
  ['10:45','10:55','600911-1','Winkel De Hoek','Contouren snijden: Summa F1612 starten','Snijcyclus ingepland tot 11:20.'],
  ['10:55','11:20','600912-1','Fietscentrum Elst','Snijtekst pellen','De Summa F1612 loopt.'],
  ['11:20','11:30','600911-1','Winkel De Hoek','Summa F1612 leeghalen','Hierna kan Luc de raamfolie pellen.'],
  ['11:30','11:55','600911-1','Winkel De Hoek','Raamfolie pellen','Na het pellen volgt de montagecontrole.'],
  ['11:55','12:10','600911-1','Winkel De Hoek','Onderdelen controleren','Controleer de aantallen en afwerking vóór het inpakken.'],
  ['12:10','12:30','600911-1','Winkel De Hoek','Inpakken voor montage','De onderdelen liggen klaar voor donderdag.'],
  ['12:30','13:00','','','Pauze','Vast pauzeblok.'],
  ['13:00','13:15','600912-1','Fietscentrum Elst','Inpakken voor verzending','Klaarzetten voor de zending van 15:30.'],
  ['13:15','14:00','600913-1','Studio Rijn','Onderdelen verder pellen','Voorbereiding voor de montage van vrijdag.'],
  ['14:00','14:30','600913-1','Studio Rijn','Onderdelen controleren','Controle vóór het inpakken.'],
  ['14:30','15:00','600913-1','Studio Rijn','Inpakken voor montage','Laatste handeling vóór de pauze.'],
  ['15:00','15:15','','','Pauze','Vast pauzeblok.'],
  ['15:15','15:30','600912-1','Fietscentrum Elst','Verzending afhandelen','Zending gaat om 15:30 mee.'],
  ['15:30','16:30','600913-1','Studio Rijn','Montagedossier klaarzetten','Volgende werkdag kan Berry de order overnemen.']
 ];
 const dayCycles=[
  ['08:45','09:35','Colorado','600911-1'],
  ['09:15','09:30','Summa S2 140','600912-1'],
  ['10:55','11:20','Summa F1612','600911-1']
 ];
 const dayOrders={
  '600911-1':'Raamfolie voor montage donderdag',
  '600912-1':'Snijtekst voor de entree · verzending vandaag',
  '600913-1':'Beletteringsonderdelen voor montage vrijdag'
 };
 function orderAndPriorities(entries,table,tableFirst=false){
  const first=new Map();
  for(const entry of entries){
   if(!first.has(entry.key))first.set(entry.key,entry);
  }
  const sidebar='<aside class="logistics-orders" aria-label="Orders in de prioriteitenlijst"><h3>Orders</h3><ol>'+
   [...first.values()].map(({row,order,client,title},index)=>{
    const shortClient=client.replace(/(?:[,\s]+)(?:(?:b\.?v|n\.?v)\.?|v\.?o\.?f\.?)$/i,'');
    return '<li><button type="button" data-logistics-jump="'+esc(row)+'"><span class="logistics-order-position">'+(index+1)+'</span>'+
     '<span class="logistics-order-summary"><strong>'+esc(order)+'</strong><span title="'+esc(client)+'">'+esc(shortClient)+'</span>'+
     '<small title="'+esc(title)+'">'+esc(title)+'</small></span></button></li>';
   }).join('')+'</ol></aside>';
  return '<div class="logistics-lists'+(tableFirst?' logistics-lists--table-first':'')+'">'+
   (tableFirst?table+sidebar:sidebar+table)+'</div>';
 }
 function dayExample(){
  const current=dayTasks[dayStep],next=dayTasks[dayStep+1];
  const peelStep=dayTasks.findIndex(row=>row[4]==='Raamfolie pellen');
  const checkStep=dayTasks.findIndex(row=>row[2]==='600911-1'&&row[4]==='Onderdelen controleren');
  const stepText=(row,index)=>'#'+(index+1)+' · '+(row[2]?row[2]+' · ':'')+row[4];
  const running=current?dayCycles.filter(([start,end])=>start<=current[0]&&current[0]<end):[];
  return '<p class="logistics-status">Fictieve dag · dinsdag 1 december 2026 · Werkdag 08:15–16:30 · 7 uur en 15 minuten werktijd</p>'+
   '<div class="logistics-day-guide">'+
   '<div class="logistics-day-current"><h3>Nu doen</h3><p><strong>'+
   esc(current?stepText(current,dayStep):'Alle voorbeeldstappen zijn gereed.')+'</strong></p>'+
   (next?'<p>Hierna · '+esc(stepText(next,dayStep+1))+'</p>':'')+
   '<div class="logistics-actions">'+(current?'<button type="button" class="btn primary" data-logistics-demo-next>'+(current[2]?'Fase klaar':'Verder na pauze')+'</button>':'')+
   '<button type="button" class="btn" data-logistics-demo-reset>Opnieuw beginnen</button></div></div>'+
   '<div><h3>Loopt</h3>'+(running.length?'<ul>'+running.map(([,end,machine,order])=>
    '<li>'+esc(machine+' · '+order+' · gepland tot '+end)+'</li>').join('')+'</ul>':'<p>Geen machinecyclus ingepland op dit moment.</p>')+
   (dayStep<=checkStep?'<p><strong>Wacht op</strong> · '+(dayStep<=peelStep?'Inpakken wacht op pellen en de montagecontrole.':'Inpakken wacht op de montagecontrole.')+'</p>':'')+
   '</div><div class="logistics-day-help"><h3>Hulp nodig in de middag</h3><p>Luc heeft 3 uur en 15 minuten beschikbaar. Er staat 4 uur actief werk. Voorstel voor Berry: draag 30 minuten pellen en 15 minuten inpakken over.</p></div></div>'+
   orderAndPriorities(dayTasks.map(([, ,order,client],index)=>({key:order,row:'dag-'+index,order,client,title:dayOrders[order]})).filter(entry=>entry.order),
   '<div class="table-scroll logistics-day-scroll" data-logistics-day-scroll tabindex="0" role="region" aria-label="Handelingen van de voorbeelddag"><table class="logistics-queue logistics-day-table"><thead><tr><th scope="col">Prioriteit</th><th scope="col">Werktijd</th>'+
   '<th scope="col">Klant</th><th scope="col">Order–volgnr.</th><th scope="col">Handeling</th></tr></thead><tbody>'+
   dayTasks.map(([start,end,order,client,task,reason],index)=>{
    const completed=dayCompletions.get(index);
    return '<tr tabindex="-1" data-logistics-row="dag-'+index+'"'+(index===dayStep?' aria-current="step"':'')+'><th scope="row"><span class="logistics-rank">'+(index+1)+'</span></th>'+
    '<td class="logistics-time">'+start+'–'+end+'</td><td>'+client+'</td><td class="logistics-order">'+order+'</td><td><strong>'+task+'</strong>'+
    '<div class="logistics-day-status">'+(completed?'<span class="logistics-phase-done"><strong>Klaar</strong> <time datetime="'+esc(completed.toISOString())+'">'+
    esc(dayCompletionTime.format(completed))+'</time></span>':reason)+'</div></td></tr>';
   }).join('')+'</tbody></table><div data-logistics-day-space aria-hidden="true"></div></div>');
 }

 function ordered(items,ids=[]){
  const rank=new Map(ids.map((key,index)=>[key,index]));
  return items.filter(item=>item.dept==='Logistiek'&&item.date&&!item.done&&!item.parked&&!cancelled(item))
   .sort((a,b)=>(rank.get(id(a))??Infinity)-(rank.get(id(b))??Infinity)||
    a.date.localeCompare(b.date)||(Number(a.priorityRank)||Infinity)-(Number(b.priorityRank)||Infinity)||
    (clock(a.start)??Infinity)-(clock(b.start)??Infinity)||(Number(a.sort)||0)-(Number(b.sort)||0)||
    id(a).localeCompare(id(b),'nl',{numeric:true}));
 }
 const rows=()=>ordered(db.plan||[],ordering?.ids);
 const dayRows=items=>selectedDay?items.filter(item=>item.date===selectedDay):items;

 function overlaps(items){
  const days=new Map(),notes=new Map();
  items.forEach((item,index)=>{
   const start=clock(item.start),machine=String(item.machine||'').trim(),minutes=Math.round(Number(item.hours)*60);
   if(!machine||start===null||!(minutes>0)||!Number.isFinite(minutes))return;
   if(!days.has(item.date))days.set(item.date,[]);
   days.get(item.date).push({item,machine,start,end:Math.min(1440,start+minutes),number:index+1});
  });
  const add=(a,b,start,end,kind,shared)=>{
   const key=id(a.item);
   if(!notes.has(key))notes.set(key,[]);
   notes.get(key).push({number:b.number,machine:b.machine,range:time(start)+'–'+time(end),kind,shared});
  };
  for(const tasks of days.values()){
   tasks.sort((a,b)=>a.start-b.start);
   tasks.forEach((a,i)=>{
    for(let j=i+1;j<tasks.length&&tasks[j].start<a.end;j++){
     const b=tasks[j],start=b.start,end=Math.min(a.end,b.end);
     const shared=(a.item.people||[]).filter(person=>(b.item.people||[]).includes(person));
     const kind=a.machine.toLocaleLowerCase('nl')===b.machine.toLocaleLowerCase('nl')?'machine':shared.length?'person':'parallel';
     add(a,b,start,end,kind,shared);
     add(b,a,start,end,kind,shared);
    }
   });
  }
  return notes;
 }

 function orderLine(item,orders){
  const line=orders.get(String(item.sourceLineId||item.order));
  const orderNumber=item.orderNumber||line?.orderNumber;
  const lineNumber=item.lineNumber||line?.lineNumber;
  return orderNumber&&lineNumber?orderNumber+'-'+lineNumber:item.order||orderNumber||'—';
 }
 function machineNotes(item,notes,first){
  if(!item.machine)return '';
  const badges=(notes.get(id(item))||[]).map(({number,machine,range,kind,shared})=>{
   const label=kind==='machine'?'Dubbel geboekt':kind==='person'?'Medewerker dubbel geboekt ('+shared.join(', ')+')':'Tegelijk ingepland';
   return '<span class="logistics-overlap '+(kind==='parallel'?'':'logistics-conflict')+'">'+
    esc(label+' · #'+number+' '+machineName(machine)+' · '+range)+'</span>';
  });
  if(clock(item.start)===null)badges.push('<span class="subtext">Starttijd ontbreekt</span>');
  return '<span class="logistics-machine">'+esc(machineName(item.machine))+'</span>'+
   (first?'<span class="subtext">Hoogste prioriteit op deze machine</span>':'')+badges.join('');
 }
 function moveButtons(item,index,count){
  return [[-index,'⇈','Helemaal bovenaan'],[-1,'↑','Omhoog'],[1,'↓','Omlaag']].map(([delta,label,title])=>
   '<button type="button" class="btn small" data-logistics-move="'+delta+'" data-logistics-id="'+esc(id(item))+
   '" title="'+title+'" aria-label="'+esc(title+': '+item.subject)+'" '+
   (moving||index+delta<0||index+delta>=count||delta===0?'disabled':'')+'>'+label+'</button>').join('');
 }
 function contents(){
  const items=dayRows(rows());
  const notes=overlaps(items),canMove=ordering?.canMove===true;
  const orders=new Map((db.orders||[]).map(order=>[id(order),order]));
  const headers=new Map((db.orderHeaders||[]).map(header=>[String(header.orderNumber),header]));
  const orderEntries=items.map(item=>{
   const line=orders.get(String(item.sourceLineId||item.order));
   const order=orderLine(item,orders);
   const header=headers.get(String(item.orderNumber||line?.orderNumber||order.split('-')[0]));
   return {key:(item.route||'')+':'+(item.sourceLineId||order),row:id(item),order,client:item.client||'—',
    title:header?.title||line?.orderTitle||line?.subject||item.subject||'—'};
  });
  const firstOnMachine=new Set();
  const status=loading?'Gedeelde volgorde ophalen…':moving?'Volgorde opslaan…':message||
   (ordering&&!canMove?'Je kunt de prioriteiten bekijken.':'');
  return '<p class="logistics-status" role="status">'+esc(status)+'</p>'+
   (items.length?orderAndPriorities(orderEntries,'<div class="table-scroll"><table class="logistics-queue"><thead><tr>'+
   '<th scope="col">Prioriteit</th><th scope="col">Klant</th><th scope="col">Order–volgnr.</th><th scope="col">Regelomschrijving</th>'+
   '<th scope="col">Werksoort</th><th scope="col">Werktijd</th><th scope="col">Werkdatum</th><th scope="col">Acties</th>'+
   (canMove?'<th scope="col">Volgorde</th>':'')+'</tr></thead><tbody>'+
   items.map((item,index)=>{
    const machine=String(item.machine||'').trim().toLowerCase();
    const first=machine&&!firstOnMachine.has(machine);
    if(first)firstOnMachine.add(machine);
    return '<tr tabindex="-1" data-logistics-row="'+esc(id(item))+'"><th scope="row"><span class="logistics-rank">'+(index+1)+'</span></th>'+
    '<td>'+esc(item.client||'—')+'</td><td class="logistics-order">'+esc(orderLine(item,orders))+'</td><td><strong>'+esc(item.subject||'—')+'</strong></td>'+
    '<td>'+esc(activity(item))+machineNotes(item,notes,first)+'</td><td class="logistics-time">'+esc(duration(item.hours))+
    (clock(item.start)!==null?'<span class="subtext">Start '+esc(item.start)+'</span>':'')+'</td><td class="logistics-date">'+
    esc(DateFields.show(item.date))+'</td><td><div class="logistics-actions">'+
    '<button type="button" class="btn small" data-logistics-pdf="'+esc(id(item))+'">PDF</button>'+
    '<button type="button" class="btn small primary" data-pcomplete="'+esc(id(item))+'">Afmelden</button></div></td>'+
    (canMove?'<td><div class="logistics-actions">'+moveButtons(item,index,items.length)+'</div></td>':'')+'</tr>';
   }).join('')+
   '</tbody></table></div>',true):'<p class="empty">Geen openstaande logistieke planregels voor de geselecteerde dag.</p>');
 }
 function page(date){
  selectedDay=date||'';
  return '<section class="heading plan-department-heading logistics-priority-heading"><div>'+
   '<h2>Daglijst overzicht</h2><p>Begin bij nummer 1. Machinewerk met overlappende start- en eindtijden is gemarkeerd.</p></div>'+
   '<button type="button" class="btn" data-logistics-refresh>Volgorde vernieuwen</button></section>'+
   '<section class="panel"><div data-logistics-login-area>'+loginArea()+'</div><div data-logistics-priority-view>'+contents()+'</div></section>';
 }
 function detailPage(){
  return '<section class="heading plan-department-heading logistics-priority-heading"><h2>Daglijst details</h2></section>'+
   '<section class="panel" data-logistics-detail-view>'+dayExample()+'</section>';
 }
 function scrollToCurrentStep(){
  const viewport=document.querySelector('[data-logistics-day-scroll]');
  showDayRow(viewport,viewport?.querySelector?.('[aria-current="step"]'));
 }
 function repaint(){
  const panel=document.querySelector('[data-logistics-priority-view]');
  if(panel)panel.innerHTML=contents();
  const login=document.querySelector('[data-logistics-login-area]');
  if(login)login.innerHTML=loginArea();
 }
 function showDayRow(viewport,row){
  if(!viewport?.querySelector||!row)return;
  const heading=viewport.querySelector('thead'),last=viewport.querySelector('tbody tr:last-child');
  const space=viewport.querySelector('[data-logistics-day-space]');
  const top=row.getBoundingClientRect().top;
  space.style.blockSize=Math.max(0,viewport.clientHeight-heading.offsetHeight-(last.getBoundingClientRect().bottom-top))+'px';
  viewport.scrollTop+=top-viewport.getBoundingClientRect().top-viewport.clientTop-heading.offsetHeight;
 }
 function loginArea(){
  if(!ordering)return '';
  if(ordering.loginUnavailable)return '<p class="logistics-status">De personeelslogin is tijdelijk niet beschikbaar.</p>';
  if(!ordering.needsLogin&&!switchEmployee)return '<div class="logistics-login"><button type="button" class="btn small" data-logistics-switch>Medewerker wisselen</button></div>';
  return '<form class="logistics-login" id="logistics-login-form">'+
   '<label><span class="label">Voornaam</span><input class="field" name="username" autocomplete="username" required></label>'+
   '<label><span class="label">Persoonlijke code</span><input class="field" type="password" name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="current-password" required></label>'+
   '<button type="submit" class="btn primary">Aanmelden</button><p role="alert" data-logistics-login-error hidden></p></form>';
 }
 async function request(values){
  const response=await fetch(endpoint,{credentials:'same-origin',cache:'no-store',...(values?{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}:{})});
  const data=await response.json();
  if(!response.ok)throw Object.assign(Error(data.error||'De gedeelde volgorde is niet beschikbaar.'),{status:response.status});
  return data;
 }
 async function refresh(){
  if(loading||moving)return;
  loading=true;
  message='';
  repaint();
  try{ordering=await request();}
  catch(error){
   if(ordering)ordering={...ordering,canMove:false};
   message=error.message+(ordering?' Je ziet de laatst opgehaalde volgorde.':' Je ziet de basisvolgorde.');
  }
  finally{loading=false;repaint();}
 }
 async function move(key,delta){
  if(!ordering?.canMove||loading||moving)return;
  const all=rows(), dayIds=dayRows(all).map(id),index=dayIds.indexOf(key),target=index+delta;
  if(index<0||target<0||target>=dayIds.length||target===index)return;
  dayIds.splice(index,1);
  dayIds.splice(target,0,key);
  let position=0;
  const ids=all.map(item=>!selectedDay||item.date===selectedDay?dayIds[position++]:id(item));
  moving=true;
  message='';
  repaint();
  try{
   ordering=await request({ids,revision:ordering.revision});
   message='Volgorde opgeslagen.';
  }catch(error){
   message=error.message;
   if([401,403,409].includes(error.status)){
    try{
     ordering=await request();
     if(error.status===409)message='De volgorde is elders gewijzigd. De actuele volgorde staat nu in beeld.';
    }catch{ordering={...ordering,canMove:false};message+=' Vernieuw de lijst om verder te gaan.';}
   }
  }finally{
   moving=false;
   repaint();
   document.querySelectorAll('[data-logistics-move]:not([disabled])').forEach(button=>{
    if(button.dataset.logisticsId===key&&Number(button.dataset.logisticsMove)===Math.sign(delta))button.focus();
   });
  }
 }
 document.addEventListener('click',event=>{
  if(clientMode)return;
  const button=event.target.closest?.('[data-logistics-move],[data-logistics-pdf],[data-logistics-refresh],[data-logistics-switch],[data-logistics-demo-next],[data-logistics-demo-reset],[data-logistics-jump]');
  if(!button)return;
  if(button.hasAttribute('data-logistics-jump')){
   const target=Array.from(document.querySelectorAll('[data-logistics-row]'))
    .find(row=>row.dataset.logisticsRow===button.dataset.logisticsJump);
   target?.focus({preventScroll:true});
   const viewport=document.querySelector('[data-logistics-day-scroll]');
   if(viewport)showDayRow(viewport,target);
   else target?.scrollIntoView({block:'nearest'});
  }
  else if(button.hasAttribute('data-logistics-demo-next')||button.hasAttribute('data-logistics-demo-reset')){
   const panel=document.querySelector('[data-logistics-detail-view]');
   if(!panel)return;
   const scrollLeft=document.querySelector('[data-logistics-day-scroll]')?.scrollLeft||0;
   if(button.hasAttribute('data-logistics-demo-reset')){
    dayStep=0;
    dayCompletions.clear();
   }else if(dayStep<dayTasks.length){
    dayCompletions.set(dayStep,new Date());
    dayStep++;
   }
   panel.innerHTML=dayExample();
   const viewport=document.querySelector('[data-logistics-day-scroll]');
   if(viewport)viewport.scrollLeft=scrollLeft;
   scrollToCurrentStep();
   const selector=dayStep<dayTasks.length?'[data-logistics-demo-next]':'[data-logistics-demo-reset]';
   document.querySelector(selector)?.focus?.({preventScroll:true});
  }
  else if(button.dataset.logisticsPdf)void OrderOverview.openPdf(button.dataset.logisticsPdf);
  else if(button.dataset.logisticsId)void move(button.dataset.logisticsId,Number(button.dataset.logisticsMove));
  else if(button.hasAttribute('data-logistics-refresh'))void refresh();
  else if(button.hasAttribute('data-logistics-switch')){
   switchEmployee=true;
   repaint();
   document.querySelector('#logistics-login-form [name=username]')?.focus?.();
  }
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(clientMode||form.id!=='logistics-login-form')return;
  event.preventDefault();
  const button=form.querySelector('[type=submit]'),error=form.querySelector('[data-logistics-login-error]');
  if(button.disabled)return;
  button.disabled=true;
  error.hidden=true;
  const values=Object.fromEntries(new FormData(form));
  form.querySelector('[name=pin]').value='';
  try{
   const response=await fetch('/api/personnel/login',{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'Aanmelden is niet gelukt.');
   switchEmployee=false;
   await refresh();
  }catch(failure){
   error.textContent=failure.message;
   error.hidden=false;
  }finally{button.disabled=false;}
 });
 return {page,detailPage,scrollToCurrentStep,refresh,ordered,overlaps,next:task=>dayRows(rows()).find(item=>id(item)!==id(task))};
})();
