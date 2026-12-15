(()=>{
const M=MontageMobile,root=document.querySelector('#mobile-app'),message=document.querySelector('#mobile-message');if(!root)return;let profileId=localStorage.getItem('dse-mobile-demo-profile')||'',profile=M.profiles.find(x=>x.id===profileId),page='home',date=M.today(),person='',selectedJob='',activeOrder=null,groups=[],customer=null,urls=[],loadId=0,busy=false;
let centralRows=null,centralLines=[],centralRequest=null,mailRecords=null;
async function loadMailRecords(){
 try{
  const records=await M.centralRecords('customerRecords');
  mailRecords=records&&{customerRecords:Object.fromEntries(records.filter(row=>row.data?.kind==='company').map(row=>[row.id,row.data]))};
 }catch{mailRecords=null;}
}
function connectCentral(){
 if(centralRequest)return centralRequest;
 centralRequest=Promise.all([M.centralRecords('plan'),M.centralRecords('orders')]).then(([plans,orders])=>{
  if(!plans||!orders){centralRows=null;centralLines=[];return false;}
  centralLines=orders.map(row=>row.data).filter(line=>line.central);
  const lines=new Map(orders.map(row=>[row.id,row.data]));
  centralRows=new Map(plans.filter(row=>{
   const task=row.data,line=lines.get(String(task.sourceLineId));
   return task.dept==='Montage'&&line?.central&&M.number(task)===M.number(line)&&M.route(task)===M.route(line);
  }).map(row=>[String(row.id),row]));
  return true;
 }).catch(error=>{notify(error.message);return false;}).finally(()=>{centralRequest=null;});
 return centralRequest;
}
function notify(s){message.textContent=s;setTimeout(()=>{if(message.textContent===s)message.textContent='';},6000);}
function refresh(){if(mobileStorageError)throw Error(mobileStorageError);db=M.read();const hadPlan=Array.isArray(db.plan);Planning.ensure();if(!hadPlan&&!save())throw Error('De demonstratieplanning kon niet worden bewaard.');
 db.plan=db.plan.filter(p=>!p.central&&!centralRows?.has(String(p.id)));
 if(centralRows)db.plan.push(...Array.from(centralRows.values(),row=>row.data));
}
function revoke(){for(const u of urls)URL.revokeObjectURL(u);urls=[];}
const field=(name,label,type='text',value='',attrs='')=>`<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const options=(items,value)=>items.map(([v,l])=>`<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(l)}</option>`).join('');
const pretty=d=>DateFields.show(d)||d;
function contactLinks(x,customerNumber=x?.number){
 const cc=typeof CustomerRecords==='undefined'||!x?.email?'':CustomerRecords.mailCc(customerNumber,x.email,mailRecords||undefined);
 const query=cc?'?cc='+encodeURIComponent(cc):'';
 return `<div class="row">${[['phone','Bellen','tel:'],['mobile','Mobiel','tel:'],['email','Mailen','mailto:']].filter(([k])=>x?.[k]).map(([k,l,p])=>`<a class="action" href="${p}${encodeURIComponent(x[k])}${k==='email'?query:''}">${l}</a>`).join('')}</div>`;
}
const address=x=>[x?.name,x?.contact,x?.street,[x?.postalCode,x?.city].filter(Boolean).join(' '),x?.country].filter(Boolean).join('\n');
const kv=items=>`<dl>${items.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v||'Niet opgegeven')}</dd>`).join('')}</dl>`;
const badge=p=>`<span class="badge ${p.done?'ready':p.mobileStatus==='rest'?'rest':''}">${p.done?'Gereed':p.mobileStatus==='rest'?'Met restpunten':p.parked?'Geparkeerd':'Gepland'}</span>`;
function allowed(){return profile?.roles.includes('montage');}
const examplesAllowed=!(typeof LegacyExamples!=='undefined'&&LegacyExamples.enabled);
const testRoute=()=>examplesAllowed&&/^#testklussen(?:\/(TESTM0[1-4]|TESTM04-2))?$/.exec(window.location?.hash||'');
const testPage=()=>!!testRoute();
const testLink=examplesAllowed?'<a class="action primary" href="#testklussen">Testklussen</a>':'';
function draw(html,title){++loadId;revoke();document.querySelector('.mobile-nav')?.querySelectorAll('[data-mp-page]').forEach(b=>b.hidden=b.dataset.mpPage!=='home'&&!allowed());root.innerHTML=`${page==='testklussen'?'<a class="back" href="medewerkers.html">← Werkplek</a>':
 page!=='home'?`<button class="back" data-mp-page="${testPage()?'testklussen':'home'}">← ${testPage()?'Testklussen':'Werkplek'}</button>`:''}<span class="eyebrow">${esc(profile?.name||'MEDEWERKERS')}</span><h1>${esc(title)}</h1>${html}`;for(const b of document.querySelectorAll('[data-mp-page]'))b.setAttribute('aria-current',b.dataset.mpPage===page?'page':'false');root.focus();}
function home(){page='home';const data=profile;draw(`<p>Kies je werkplek.</p><div class="row">${testLink}</div><label class="field"><span>Demoprofiel — geen echte login</span><select id="mp-profile"><option value="">Kies een demomedewerker</option>${options(M.profiles.map(p=>[p.id,p.name]),data?.id)}</select></label>${data?data.roles.map(role=>`<button class="menu-card" data-mp-role="${role}"><span>${M.roles[role]}<small>${{montage:'Klanten, orders en dagplanning',studio:'Ontwerp en DTP · wisselen naar logistiek',logistiek:'Productie · wisselen naar studio',kantoor:'Aanvragen, offertes en klantgegevens',beheer:'Werkportaal en inrichting'}[role]}</small></span><span>→</span></button>`).join(''):'<p class="card">Kies hierboven een demoprofiel om de beschikbare werkplekken te bekijken.</p>'}<p class="notice">Besloten prototype. Profielkeuze is geen login of toegangsbeveiliging. Microsoft 365 en echte medewerkersrechten worden met ICT aangesloten. Demoregistraties en -foto’s blijven in deze browser. Centrale montageklussen zijn beschikbaar via de bestaande beheerderssessie.</p><div class="row"><a class="action" href="mededelingen.html">Mededelingen</a><a href="/">Naar het werkportaal</a></div>`,'Jouw werkdag.');}
function montage(){page='montage';draw(`<p>Alle montageklussen van de gekozen dag zijn zichtbaar.</p><div class="row">${testLink}</div>${[['customers','1','Klantgegevens','Zoek een klant, contactpersoon of adres'],['orders','2','Orderinfo','Zoek op ordernummer'],['planning','3','Planning','Dagoverzicht en filter op monteur']].map(([p,n,t,s])=>`<button class="menu-card" data-mp-page="${p}"><span><span class="menu-number">${n}</span>${t}<small>${s}</small></span><span>→</span></button>`).join('')}`,'Montage');}
function department(role){page=role;const shared=['studio','logistiek'].includes(role);draw(`${shared?`<div class="row">${['studio','logistiek'].filter(r=>profile.roles.includes(r)).map(r=>`<button class="${role===r?'primary':''}" data-mp-role="${r}">${M.roles[r]}</button>`).join('')}</div>`:''}<section class="card"><h2>${M.roles[role]}</h2><p>${shared?'Open het bestaande afdelingsoverzicht op de pc. Via de wisselknoppen kun je naar de andere afdeling.':'Open de bestaande interne werkomgeving.'}</p><a class="action primary" href="/${role==='studio'?'#studio':role==='logistiek'?'#logistiek':''}">Open ${shared?'afdelingsplanning':'werkportaal'}</a></section><p class="notice">De profielrechten in deze demo zijn een voorbeeld. Echte toegangscontrole volgt bij het aansluiten van de medewerkerslogin.</p>`,M.roles[role]);}
function jobButton(p){
 const vehicleExample=p.testOrder&&M.number(p)==='TESTM04';
 return `<button class="job" data-mp-job="${esc(p.id)}"><span class="row"><b>${esc(p.start||'Tijd in overleg')}</b>${badge(p)}</span><strong>${esc(vehicleExample?p.orderDescription:p.subject)}</strong><small>${esc(vehicleExample?'123456':p.order)} · ${esc(p.client)}</small><small>${esc(p.action)} · ${esc((p.people||[]).join(', ')||'Nog niet ingedeeld')}</small>${!p.testOrder&&OrderOverview.customerTiming(p)?`<small><b>${esc(OrderOverview.customerTiming(p))}</b></small>`:''}<small>${p.testOrder?'Testklus':esc(OrderOverview.locationText(OrderOverview.location(p)))}</small></button>`;}
function findTestJob(id){
 if(!/^TESTM0[1-4](?:-2)?:/.test(String(id)))return null;
 return M.testData(date).plan.find(task=>String(task.id)===String(id));
}
function findJob(id){
 return findTestJob(id)||db.plan?.find(task=>String(task.id)===String(id)&&task.dept==='Montage');
}
function testOrderButtons(day,mechanic=''){
 if(!examplesAllowed)return '';
 const jobs=M.jobs(M.testData(day),day,mechanic);
 const byOrder=new Map();
 for(const task of jobs){
  const number=M.number(task);
  if(!byOrder.has(number))byOrder.set(number,task);
 }
 return [...byOrder.values()].map(jobButton).join('');
}
function testPlanning(){
 page='testklussen';
 date=M.today();
 draw(`<p>Open een testorder om een montageafmelding te oefenen. De registratie blijft in deze browser.</p>
  ${testOrderButtons(date)}`,'Testklussen');
}
function planning(){page='planning';refresh();const rows=M.jobs(db,date,person),testRows=testOrderButtons(date,person);draw(`<div class="row"><button data-mp-day="-1" aria-label="Vorige dag">←</button><label class="field"><span>Werkdag (dd-mm-jjjj)</span><input id="mp-date" data-calendar inputmode="numeric" value="${pretty(date)}" placeholder="dd-mm-jjjj"></label><button data-mp-day="1" aria-label="Volgende dag">→</button></div><div class="row"><button data-mp-today>Vandaag</button><label class="field"><span>Filter op voornaam</span><select id="mp-person">${options([['','Alle monteurs'],...M.crew.map(n=>[n,n])],person)}</select></label></div>${testRows.length?`<section class="card"><h2>Testklussen</h2><p class="muted">Oefenen met afmelden. Registraties blijven in deze browser.</p>${testRows}</section>`:''}
 <p class="muted">${pretty(date)} · ${rows.length} ${rows.length===1?'montageklus':'montageklussen'} · ${centralRows?'centrale planning':'lokale planning'}</p>${rows.map(jobButton).join('')||'<p class="card">Geen montageklussen op deze dag binnen dit filter. Kies een andere dag of alle monteurs.</p>'}
`,'Dagplanning');}
function customers(){page='customers';draw(`<form id="mp-customer-search">${field('q','Deel van de klantnaam','search','','minlength="2" required autocomplete="off"')}<button class="primary">Zoeken</button></form><div id="mp-customer-results" aria-live="polite"></div><div id="mp-customer-detail"></div>`,'Klantgegevens');}
async function searchCustomer(f){const target=document.querySelector('#mp-customer-results'),token=++loadId;target.textContent='Zoeken…';document.querySelector('#mp-customer-detail').innerHTML='';try{const data=await M.api('customers?q='+encodeURIComponent(f.elements.q.value));if(page!=='customers'||token!==loadId)return;target.innerHTML=data.customers.map(c=>`<button class="order-choice" data-mp-customer="${c.number}"><strong>${esc(c.name)}</strong><small>${esc(c.number)} · ${esc(c.city)}</small></button>`).join('')||'<p>Geen klant gevonden.</p>';}catch(e){if(token===loadId)target.textContent=e.message;}}
async function pickCustomer(n){const token=++loadId,target=document.querySelector('#mp-customer-detail');target.textContent='Klant ophalen…';try{const [data]=await Promise.all([M.api('customer?number='+encodeURIComponent(n)),loadMailRecords()]);if(page!=='customers'||token!==loadId)return;customer=data;const c=data.customer;target.innerHTML=`<section class="card"><h2>${esc(c.name)}</h2><p class="pre">${esc(address(c))}</p>${contactLinks(c)}</section><section class="card"><h2>Contactpersoon</h2><label class="field"><span>Kies een contactpersoon</span><select id="mp-contact">${options([['','Maak een keuze'],...[...data.contacts].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'nl',{sensitivity:'base',numeric:true})).map(x=>[x.id,x.name+(x.role?' · '+x.role:'')])],'')}</select></label><div id="mp-contact-detail">Geen contactpersoon gekozen.</div></section><section class="card"><h2>Adres</h2><label class="field"><span>Kies een adres</span><select id="mp-address">${options([['','Maak een keuze'],['customer','Hoofdadres klant'],...data.addresses.map(x=>[x.id,[x.name,x.street,x.city].filter(Boolean).join(' · ')])],'')}</select></label><div id="mp-address-detail">Geen adres gekozen.</div></section>`;}catch(e){if(token===loadId)target.textContent=e.message;}}
function showAddress(a,customerNumber){const text=address(a);return `<p class="pre">${esc(text)}</p>${contactLinks(a,customerNumber)}${a.street?`<a class="action primary" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([a.street,a.postalCode,a.city].filter(Boolean).join(' '))}">Navigeren</a>`:''}`;}
function orders(){page='orders';selectedJob='';draw(`<form id="mp-order-search">${field('number','Ordernummer','text','','required inputmode="numeric" pattern="[1-9][0-9]{0,9}" placeholder="Bijvoorbeeld 526731"')}<button class="primary">Order ophalen</button></form><div id="mp-order-results" aria-live="polite"></div>`,'Orderinfo');}
async function loadOrder(n,job=''){const token=++loadId;selectedJob=job;refresh();const local=[...M.localOrders({plan:Array.from(centralRows?.values()||[],row=>row.data),orders:centralLines},n)
 .filter(group=>group.activities.length).map(group=>({...group,central:true,demo:false})),
 ...M.localOrders({plan:db.plan.filter(task=>!centralRows?.has(String(task.id))),orders:(db.orders||[]).filter(line=>!line.central)},n)];const target=document.querySelector('#mp-order-results');if(target)target.textContent='Order ophalen…';try{const [response]=await Promise.all([M.api('order?number='+encodeURIComponent(n)),loadMailRecords()]);if(token!==loadId)return;groups=[...local,...response.groups];if(!groups.length){if(target)target.textContent='Geen order gevonden in de beschikbare gegevens.';return;}if(job){const g=local.find(g=>g.activities.some(task=>String(task.id)===String(job)));if(g){orderInfo(g,job);return;}}if(groups.length===1){orderInfo(groups[0]);return;}page='orders';const list=`<p>Kies de juiste order en gegevensbron.</p>${groups.map((g,i)=>`<button class="order-choice" data-mp-group="${i}"><strong>${esc(g.number)} · ${esc(g.client)}</strong><span>${esc(g.route)} · ${g.central?'Centrale planning':g.demo?'Demo-appgegevens':'Access-deelexport'}</span></button>`).join('')}`;if(target)target.innerHTML=list;else draw(list,'Order kiezen');}catch(e){if(token!==loadId)return;if(local.length===1){notify('De aanvullende ordergegevens zijn niet beschikbaar.');orderInfo(local[0],job);}else if(target)target.textContent=e.message;else draw(`<p class="error">${esc(e.message)}</p>`,'Order ophalen');}}
const lineId=task=>String(task.sourceLineId||task.order||'');
const readyTask=task=>task.done||task.parked;
function orderInfo(g,job='',mechanic=''){
 page='order';
 activeOrder=g;
 const lines=g.lines||[];
 const activities=(g.activities||[]).filter(task=>task.dept==='Montage').sort((a,b)=>
  lines.findIndex(line=>String(line.id)===lineId(a))-lines.findIndex(line=>String(line.id)===lineId(b)));
 const p=activities.find(task=>String(task.id)===String(job))||activities.find(task=>!readyTask(task))||activities[0];
 selectedJob=p?.id??'';
 if(p&&g.testOrder&&testPage()){
  const hash='#testklussen/'+String(p.id).split(':')[0];
  if(window.location.hash!==hash)window.history.replaceState(window.history.state,'',hash);
 }
 const header=`<dl class="completion-order"><dt>Klant</dt><dd>${esc(g.client)}</dd><dt>Omschrijving</dt><dd>${esc(g.description||p?.subject||'')}</dd></dl>`;
 if(!p){
  draw(`<section class="card montage-completion">${header}<p>Voor deze order is geen montageklus ingepland.</p>${lines.map(line=>`<p>${esc(line.id)} · ${esc(line.subject)}</p>`).join('')}</section>`,'Order '+(g.displayNumber||g.number));
  return;
 }
 const position=lines.findIndex(line=>String(line.id)===lineId(p));
 const line=(centralRows?.has(String(p.id))?M.linkedLine(p,centralLines):M.linkedLine(p,db.orders))||lines[position];
 const people=p.people||[];
 const name=mechanic||[profile?.name,person].find(n=>people.includes(n)&&M.crew.includes(n))||
  (people.length===1&&M.crew.includes(people[0])?people[0]:M.crew.includes(profile?.name)?profile.name:'');
 const vehicle=M.vehicleFields(p,line);
 const vehicleFields=vehicle?['merk','type','kenteken','chassisnummer','meldcode'].map((key,i)=>
  field('vehicle-'+key,['Merk','Type','Kenteken','Chassisnr','Meldcode'][i],'text',vehicle[i+1],'maxlength="120" autocomplete="off"')).join(''):'';
 activeOrder={...g,activities};
 const location=OrderOverview.location(p);
 const status=p.mobileStatus==='rest'?'Met restpunten':p.parked?'Geparkeerd':!p.done?'Gepland':
  activities.some(other=>lineId(other)===lineId(p)&&!other.done)?'Montageklus klaar':'Klaar';
 const day=DateFields.show(p.date)||'In overleg';
 const choices=activities.map(task=>[task.id,`Regel #${lines.findIndex(item=>String(item.id)===lineId(task))+1} · ${task.subject||task.action||lineId(task)}${task.done?' (klaar)':''}`]);
 draw(`<section class="card montage-completion">
  ${g.testOrder?'<p class="muted completion-test">Testorder · voorbeeldplanning</p>':''}${header}
  <div class="completion-line"><h2>Regel #${position+1} van ${lines.length}</h2><span class="badge ${p.done?'ready':p.mobileStatus==='rest'?'rest':''}">${status}</span></div>
  ${p.subject&&p.subject!==g.description?`<p class="completion-subject">${esc(p.subject)}</p>`:''}
  <div class="completion-day"><strong>Dag</strong> ${esc(day)}${p.start?' · '+esc(p.start):''}${people.length?`<small>Ingepland: ${esc(people.join(', '))}</small>`:''}</div>
  <form id="mp-report" data-id="${esc(p.id)}">
   ${vehicleFields?`<fieldset class="completion-vehicle"><legend>Voertuiggegevens</legend><div class="completion-grid">${vehicleFields}</div></fieldset>`:''}
   <label class="field"><span>Monteur</span><select name="person" id="mp-report-person" required>${options([['','Kies monteur'],...M.crew.map(n=>[n,n])],name)}</select></label>
   <div id="mp-report-fields"></div>
  </form>
  ${activities.length>1?`<label class="field"><span>Andere regel openen</span><select id="mp-order-line">${options(choices,p.id)}</select></label>`:''}
  ${!g.testOrder?`<details class="completion-extra"><summary>Uitvoeringsadres en instructies</summary><p class="pre">${esc(OrderOverview.locationText(location))}</p>${contactLinks(location,g.customerNumber||line?.customerNumber||p.customerNumber)}${location.street?`<a class="action" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location.address)}">Navigeren</a>`:''}
   ${kv([['Klantafspraak',OrderOverview.customerTiming(p)],['Instructies',p.instructions],['Bijzonderheden',p.memo]].filter(([,value])=>value))}</details>`:''}
 </section>`,'Order '+(g.displayNumber||g.number));
 void reportFields(p,name);
}
async function reportFields(p,name,rest=p.mobileRest){
 revoke();
 const token=++loadId,f=document.querySelector('#mp-report-fields');
 const central=centralRows?.has(String(p.id)),key=M.reportKey(p,name);
 const report=central?p.montageReports?.[key]:(p.testOrder?M.testData(p.date):db).mobileReports?.[key];
 f.innerHTML=`<label class="field"><span>Restpunten</span><textarea name="rest" rows="2" maxlength="5000"${p.done?' readonly':''}>${esc(p.done?'':rest||'')}</textarea></label>
  ${field('hours','Gewerkte uren','text',report?.hours??'','required inputmode="decimal" placeholder="Bijvoorbeeld 1,5"')}
  <details class="completion-extra"><summary>Opmerkingen en foto’s</summary>
   <label class="field"><span>Opmerkingen</span><textarea name="note" rows="2" maxlength="5000">${esc(report?.note||'')}</textarea></label>
   <label class="field"><span>Foto’s toevoegen</span><input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple></label>
   <p class="muted">${central?'Maximaal 3 JPG-, PNG- of WebP-foto’s per registratie, verkleind opgeslagen.':'Maximaal 5 JPG-, PNG- of WebP-foto’s van 5 MB per stuk.'}</p>
   <div class="photos" id="mp-saved-photos">${central?MontageReport.photoList(report?.photos||[]):''}</div>
  </details>
  <p class="error" id="mp-report-error" hidden role="alert"></p>
  <button class="primary completion-submit" type="submit">${p.done?'Afmelding bijwerken':'Nu afmelden'}</button>`;
 if(central)return;
 for(const id of report?.photoIds||[]){
  try{
   const photo=await M.photoAction('get',[id]);
   if(token!==loadId||page!=='order')return;
   if(!photo)continue;
   const url=URL.createObjectURL(photo.blob);urls.push(url);
   const img=document.createElement('img');img.src=url;img.alt=photo.name||'Montagefoto';
   document.querySelector('#mp-saved-photos').append(img);
  }catch(error){notify(error.message);}
 }
}
async function storeReport(f){
 if(busy)return;
 const feedback=f.querySelector('#mp-report-error'),button=f.querySelector('[type=submit]');
 feedback.hidden=true;busy=true;button.disabled=true;
 try{
  const values=new FormData(f),name=String(values.get('person')),id=f.dataset.id;
  const data=Object.fromEntries(['hours','note','rest'].map(key=>[key,values.get(key)]));
  data.status=String(data.rest||'').trim()?'rest':'ready';
  const testJob=findTestJob(id),row=testJob?null:centralRows?.get(String(id));
  data.vehicleData=Object.fromEntries(MontageVehicle.vehicleKeys.flatMap(key=>{
   const value=values.get('vehicle-'+key);
   return value===null?[]:[[key,value]];
  }));
  if(row){
   const old=row.data.montageReports?.[M.reportKey(row.data,name)];
   data.photos=await MontageReport.readPhotos(values,old?.photos||[]);
   const saved=await M.storeCentral(row,name,data,M.linkedLine(row.data,centralLines));
   centralRows.set(String(id),saved);
   notify(data.status==='ready'?'Montage centraal afgemeld. De orderregel gaat naar facturatie zodra alle montageklussen gereed zijn.':'Registratie centraal bewaard.');
  }else{
   const fresh=testJob?M.testData(testJob.date):M.read(),task=fresh.plan?.find(p=>String(p.id)===String(id));
   if(!task||task.central)throw Error('De klus is niet beschikbaar. Open de dagplanning opnieuw.');
   const old=fresh.mobileReports?.[M.reportKey(task,name)];
   const files=values.getAll('photos').filter(file=>file.size);
   if(files.length+(old?.photoIds?.length||0)>5)throw Error('Maximaal 5 foto’s per registratie.');
   if(files.some(file=>!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024))throw Error('Kies JPEG, PNG of WebP van maximaal 5 MB per foto.');
   const photos=files.map(file=>({id:crypto.randomUUID(),name:file.name,blob:file}));
   data.photoIds=[...(old?.photoIds||[]),...photos.map(p=>p.id)];
   M.applyReport(fresh,task.id,name,data);
   if(photos.length)await M.photoAction('put',photos);
   try{if(testJob)M.saveTestData(testJob.date,fresh);else M.write(fresh);}catch{
    if(photos.length)await M.photoAction('delete',photos.map(p=>p.id));
    throw Error('Opslag is vol of niet beschikbaar. Je invoer blijft staan.');
   }
   notify(testJob?'Testafmelding bewaard in deze browser.':'Registratie bewaard in deze browser.');
  }
  const g=activeOrder;
  if(!testJob)refresh();
  const activities=g.activities.map(task=>findJob(task.id)||task);
  const current=activities.findIndex(task=>String(task.id)===String(id));
  const completed=activities[current];
  const next=completed?.done&&(activities.find(task=>lineId(task)===lineId(completed)&&!readyTask(task))||
   activities.slice(current+1).find(task=>!readyTask(task)));
  if(data.status==='rest')notify('Restpunten opgeslagen. Deze regel blijft open.');
  orderInfo({...g,activities},next?.id||id,next?'':name);
 }catch(error){feedback.hidden=false;feedback.textContent=error.message;}
 finally{busy=false;button.disabled=false;}
}
function show(p){++loadId;if(p==='home')return home();if(p==='testklussen'&&testPage()){
 if(testRoute()[1])window.location.hash='#testklussen';
 return testPlanning();
}if(!allowed())return home();try{if(p==='montage')montage();if(p==='planning'){planning();void connectCentral().then(loaded=>{if(loaded&&page==='planning'){try{planning();}catch(error){notify(error.message);}}});}if(p==='customers')customers();if(p==='orders'){orders();void connectCentral();}}catch(e){draw(`<p class="error">${esc(e.message)}</p>`,'Gegevens niet beschikbaar');}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-mp-page],[data-mp-role],[data-mp-day],[data-mp-today],[data-mp-customer],[data-mp-job],[data-mp-group]');if(!b||busy)return;if(b.dataset.mpPage)return show(b.dataset.mpPage);if(b.dataset.mpRole){if(!profile?.roles.includes(b.dataset.mpRole))return home();return b.dataset.mpRole==='montage'?montage():department(b.dataset.mpRole);}if(allowed()||testPage()){
 const example=findTestJob(b.dataset.mpJob);
 if(example&&b.dataset.mpJob)return openTestOrder(findTestJob(M.number(example)+':'+example.date)||example);
}
if(!allowed())return home();if(b.hasAttribute('data-mp-today')){date=M.today();return planning();}if(b.dataset.mpDay){const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+Number(b.dataset.mpDay));date=d.toISOString().slice(0,10);return planning();}if(b.dataset.mpCustomer)return pickCustomer(b.dataset.mpCustomer);if(b.dataset.mpJob){
 const p=findJob(b.dataset.mpJob);
 if(p)return loadOrder(M.number(p),p.id);
}if(b.dataset.mpGroup)return orderInfo(groups[Number(b.dataset.mpGroup)]);});
document.addEventListener('change',e=>{if(busy)return;const el=e.target;if(el.id==='mp-profile'){profileId=el.value;profile=M.profiles.find(p=>p.id===profileId);localStorage.setItem('dse-mobile-demo-profile',profileId);return home();}
 if(el.id==='mp-order-line'&&page==='order'&&activeOrder&&(allowed()||testPage()&&findTestJob(el.value))){
  return orderInfo(activeOrder,el.value);
 }
 if(el.id==='mp-report-person'&&page==='order'&&(allowed()||testPage()&&findTestJob(selectedJob))){
  const p=findJob(selectedJob);
  if(p){
   const rest=document.querySelector('#mp-report [name=rest]')?.value;
   void reportFields(p,el.value,rest);
  }
  return;
 }
 if(!allowed())return;if(el.id==='mp-person'){person=el.value;planning();}if(el.id==='mp-date'){const value=DateFields.iso(el.value);if(!value){notify('Vul een datum in als dd-mm-jjjj.');el.value=pretty(date);return;}date=value;planning();}if(el.id==='mp-contact'){const c=customer?.contacts.find(c=>String(c.id)===el.value);document.querySelector('#mp-contact-detail').innerHTML=c?kv([['Naam',c.name],['Telefoon',c.phone],['Mobiel',c.mobile],['E-mail',c.email]])+contactLinks(c,customer.customer.number):'Geen contactpersoon gekozen.';}if(el.id==='mp-address'){const a=el.value==='customer'?customer?.customer:customer?.addresses.find(a=>String(a.id)===el.value);document.querySelector('#mp-address-detail').innerHTML=a?showAddress(a,customer.customer.number):'Geen adres gekozen.';}});
document.addEventListener('submit',e=>{if(!['mp-customer-search','mp-order-search','mp-report'].includes(e.target.id))return;e.preventDefault();const f=e.target;
 if(f.id==='mp-report'&&(page!=='order'||f.dataset.id!==String(selectedJob)))return;
 if(!allowed()&&!(testPage()&&f.id==='mp-report'&&findTestJob(selectedJob)))return;
 if(f.id==='mp-customer-search')searchCustomer(f);if(f.id==='mp-order-search'){const number=f.elements.number.value.trim();void connectCentral().then(()=>{if(page==='orders')loadOrder(number);});}if(f.id==='mp-report')storeReport(f);});
window.addEventListener('storage',e=>{if(e.key===M.key&&page==='planning')planning();});
function openTestOrder(example){
 return orderInfo({...M.localOrders(M.testData(example.date),M.number(example))[0],testOrder:true,displayNumber:M.number(example)==='TESTM04'?'123456':undefined},example.id);
}
function showEntry(){
 const route=testRoute();
 if(route){
  date=M.today();
  const example=route[1]&&findTestJob(route[1]+':'+date);
  return example?openTestOrder(example):testPlanning();
 }
 if(mobileStorageError)draw(`<p class="error">${esc(mobileStorageError)}</p>`,'Opslag niet beschikbaar');
 else home();
}
window.addEventListener('hashchange',showEntry);
showEntry();
})();
