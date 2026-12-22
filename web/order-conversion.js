// Convert checked customer calculations into independent browser-local app orders.
const OrderConversion=(()=>{
 let pending=null;
 const calcFields=[['printCalculation','printResult'],['clothCalculation','clothResult'],['displayCalculation','displayResult'],['vehicleCalculation','vehicleResult'],['calculation','calculationResult']];
 function target(id){const r=db.requests.find(r=>r.id===id),d=typeof Dossiers==='undefined'?null:Dossiers.get(r?.dossierId||id),rows=d?Dossiers.activeLines(d.id):r&&!Dossiers.inactive(r)?[r]:[];if(!rows.length)throw Error('Voeg eerst een calculatieregel toe.');return {id:d?.id||r.id,sourceKey:d?'dossier:'+d.id:'request:'+r.id,record:d||r,rows,dossier:d};}
 function existing(t,data=db){return (data.orderHeaders||[]).find(h=>h.sourceKey===t.sourceKey);}
 function issues(t,{forQuote=false}={}){const out=[];if(t.record.standalonePurpose||t.rows.some(r=>r.standalonePurpose))out.push('Koppel de korte calculatie eerst aan een klant.');if(!forQuote&&(!Number.isSafeInteger(Number(t.record.customerNumber))||Number(t.record.customerNumber)<1))out.push('Selecteer eerst een klant met een klantnummer.');if(!forQuote&&typeof ProspectFlow!=='undefined')out.push(...ProspectFlow.orderIssues(t.record));for(const [i,r] of t.rows.entries()){const entry=calcFields.find(([key])=>r[key]),calc=entry?r[entry[0]]:null,result=entry?r[entry[1]]:null;if(!['ready','approved','sent'].includes(r.status)||!calc?.reviewed||!result||!Number.isFinite(result.final)||result.final<=0||result.errors?.length)out.push('Regel '+(r.lineNumber||i+1)+': rond de calculatie eerst af en sla deze op.');if(Number(r.customerNumber)!==Number(t.record.customerNumber))out.push('De klantgegevens van de regels komen niet overeen.');}return out;}
 function stamp(t){return JSON.stringify({record:t.record,rows:t.rows});}
 function number(data,stored){const parse=v=>/^6\d{5}$/.test(String(v??'').split('-')[0])?Number(String(v).split('-')[0]):0,highest=d=>Math.max(600000,parse(d?.orderSequence6),...(d?.orders||[]).map(o=>parse(o.orderNumber||o.id)),...(d?.orderHeaders||[]).map(h=>parse(h.orderNumber)));const next=Math.max(highest(data),highest(stored))+1;if(next>699999)throw Error('De app-orderreeks 600001–699999 is vol.');return String(next);}
 function button(id){if(clientMode)return '';try{const t=target(id),old=existing(t);if(old)return `<button type="button" class="btn" data-created-order="${esc(old.orderNumber)}">Order ${esc(old.documentNumber||old.orderNumber)} bekijken</button>`;if(t.record.standalonePurpose||!t.rows.some(r=>['ready','approved','sent'].includes(r.status)))return '';const problems=issues(t,{forQuote:typeof ProspectFlow!=='undefined'&&ProspectFlow.is(t.record)});return `<button type="button" class="btn primary" data-order-convert="${esc(t.id)}" ${problems.length?'disabled':''} data-next-action>Omzetten naar order</button>${problems.length?`<span class="subtext">${esc(problems[0])}</span>`:''}`;}catch{return '';}}
 function banner(r){if(clientMode)return '';const action=button(r.id);if(!action)return '';return `<section class="note order-conversion-banner">${r.orderNumber?`<p>Omgezet naar order <strong>${esc(r.orderNumber)}</strong>. De bevestigde order bewaart de calculatie en prijs van dat moment.</p>`:''}<div class="actions">${action}</div></section>`;}
 function preview(id,{direct=false,projects=true}={}){if(clientMode)return;if(typeof FleetCustomerSettings!=='undefined'&&!FleetCustomerSettings.ready())return FleetCustomerSettings.whenReady(()=>{try{preview(id,{direct,projects});}catch(error){toast(error.message);}});const t=target(id),old=existing(t);if(old)return show(old.orderNumber);if(typeof ActionLists!=='undefined')ActionLists.trackRequest(t.id);if(typeof ProspectFlow!=='undefined'&&ProspectFlow.is(t.record)){const quoteIssues=issues(t,{forQuote:true});if(quoteIssues.length)throw Error(quoteIssues.join(' '));return ProspectFlow.open(t.id,'order',direct,null,projects);}const problems=issues(t);if(problems.length)throw Error(problems.join(' '));const fleet=projects&&typeof OrderProjects!=='undefined'&&OrderProjects.vehicleOrder(t.record,t.rows);pending={id:t.id,stamp:stamp(t),fromActionLists:typeof ActionLists!=='undefined'&&view==='Overzicht',direct,projects,fleet};const due=[t.record.dueISO,...t.rows.map(r=>r.dueISO)].filter(Boolean).sort()[0]||'',total=Math.round(t.rows.reduce((s,r)=>s+price(r),0)*100)/100;showModal('Omzetten naar order',`<form id="order-conversion-form" data-source="${esc(t.id)}"><section class="box"><h3>${esc(t.record.title||t.record.subject)}</h3><p>${esc(t.record.client)}${t.record.contactName?' · '+esc(t.record.contactName):''}</p><p class="subtext">${direct?'Interne order: geen offerte of klantfiat vereist.':t.rows.every(r=>r.status==='approved')?'Klantakkoord is vastgelegd.':t.record.quoteCreatedAt?'Leg het ontvangen akkoord vast om deze offerte om te zetten.':'Je maakt rechtstreeks een order vanuit de gecontroleerde calculatie.'} Het Werkportaal kent het ordernummer centraal toe.</p><div class="table-scroll"><table><thead><tr><th>#</th><th>Omschrijving</th><th>Werkroute</th><th class="money">Verkoop excl. btw</th></tr></thead><tbody>${t.rows.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.subject)}${vehicleUnits(r)>1?`<small>${vehicleUnits(r)} auto’s · elk een eigen orderregel</small>`:''}</td><td>${esc(r.route)}</td><td class="money">${money(price(r))}</td></tr>`).join('')}</tbody></table></div><div class="total"><span>Ordertotaal excl. btw</span><strong>${money(total)}</strong></div></section>${typeof OrderLineVehicleFolders==='undefined'?'':OrderLineVehicleFolders.conversionFields(t.rows,vehicleUnits,t.record.client,t.record.customerNumber)}${typeof BillingSetup==='undefined'?'':BillingSetup.summary(t.record,t.rows,{conversion:true})}${direct?'<input type="hidden" name="requireAcceptance" value="yes"><input type="hidden" name="acceptanceMethod" value="internal"><input type="hidden" name="acceptanceConfirmed" value="yes"><input type="hidden" name="acceptedBy" value="Interne opdracht"><input type="hidden" name="acceptanceNote" value="Rechtstreeks vanuit gecontroleerde aanvraag; geen offerte of klantfiat vereist.">':t.rows.every(r=>r.status==='approved')?'':`<fieldset class="workflow-acceptance"><legend>Akkoord vastleggen</legend><input type="hidden" name="requireAcceptance" value="yes"><div class="form-grid"><label><span class="label">Akkoord ontvangen via</span><select class="field" name="acceptanceMethod" required><option value="email">E-mail</option><option value="phone">Telefoon</option><option value="in_person">Persoonlijk overleg</option><option value="internal">Zelf vrijgeven / interne opdracht</option></select></label><label><span class="label">Naam / referentie</span><input class="field" name="acceptedBy" required value="${esc(t.record.contactName||'')}"></label><label class="wide"><span class="label">Toelichting (optioneel)</span><textarea class="field" name="acceptanceNote" rows="2"></textarea></label></div><label class="calc-check"><input type="checkbox" name="acceptanceConfirmed" value="yes" required> Ik bevestig het akkoord op deze specificaties en verkoopprijs.</label></fieldset>`}<div class="form-grid"><label><span class="label">Gewenste leverdatum (optioneel)</span><input class="field" name="due" data-date placeholder="dd-mm-jjjj" value="${esc(DateFields.show(due))}"></label><label><span class="label">${typeof OrderPO!=='undefined'&&OrderPO.required(t.record)?'PO-nummer vereist':'PO-nummer (indien bekend)'}</span><input class="field" name="po" value="${esc(t.record.po||'')}"></label>${typeof OrderPO!=='undefined'&&OrderPO.required(t.record)?`<fieldset class="wide"><legend>PO ontbreekt — uitzondering door Arnoud</legend><label class="calc-check"><input type="checkbox" name="forceOrder" value="yes"> Arnoud: order zonder PO forceren</label><label><span class="label">Reden voor forceren</span><textarea class="field" name="forceReason" rows="2"></textarea></label><p class="subtext">De PO blijft bewaakt. Afleveren vereist opnieuw vrijgave; factureren blijft zonder PO geblokkeerd.</p></fieldset>`:''}${projectFields(t.record,projects,fleet)}<label class="wide"><span class="label">Interne afspraak / referentie (optioneel)</span><textarea class="field" name="instruction" rows="3"></textarea></label></div><p class="subtext">Klant, contactpersoon, adressen, prijzen, materialen en werksoorten worden overgenomen. Bestaande planactiviteiten blijven behouden. De order en het ordernummer worden centraal vastgelegd; Access en e-mail worden niet bijgewerkt.</p><div class="note" data-order-conversion-error hidden role="alert"></div><div class="actions"><button type="submit" class="btn primary">${pending.fromActionLists&&!direct?'Order maken':'Order maken en inplannen'}</button><button type="button" class="btn" data-action="close">Annuleren</button></div></form>`,'Controleer de regels en prijs voordat je de order aanmaakt.');}
 function projectFields(record,projects,fleet){
  if(!projects)return '';
  const description=`<label class="wide"><span class="label">Omschrijving voor de projectmap</span>
   <input class="field" name="projectDescription" maxlength="100" required value="${esc(String(record.title||record.subject||'').slice(0,100))}"></label>`;
  if(!fleet)return description;
  return `<label class="wide calc-check"><input type="checkbox" name="orderLevelFolders" value="yes" checked>
    Ook projectmappen voor de hele order aanmaken</label>
   <fieldset class="wide" data-order-level-folders><div class="form-grid">${OrderProjects.fleetFields(record)}${description}</div></fieldset>`;
 }
 document.addEventListener('change',event=>{
  const field=event.target;
  if(field.name!=='orderLevelFolders'||field.form?.id!=='order-conversion-form')return;
  const group=field.form.querySelector('[data-order-level-folders]');
  group.disabled=group.hidden=!field.checked;
 });
 function stored(){try{return JSON.parse(localStorage.getItem('dse-prototype-v1')||'null');}catch{return null;}}
 const vehicleFields={kenteken:'Kenteken',chassisnummer:'Chassisnummer',meldcode:'Meldcode',voertuignummer:'Voertuignummer',berijder:'Berijder',leasemaatschappij:'Leasemaatschappij',contractnummer:'Contractnummer'};
 const individualVehicleFields=['kenteken','plate','vehiclePlate','chassisnummer','chassinummer','vin','meldcode','voertuignummer','vehicleNumber','berijder','driver','driverName','contractnummer','contractNumber','voertuigid','voertuigId','vehicleId'];
 function vehicleUnits(line){
  if(line.type!=='voertuigbelettering'||!line.vehicleCalculation||line.vehicleCalculation.compactCut)return 1;
  const units=Number(line.qty);
  if(!Number.isSafeInteger(units)||units<2)return 1;
  if(units>1000)throw Error('Er kunnen maximaal 1000 voertuigen per calculatieregel worden omgezet.');
  return units;
 }
 function splitAmount(total,units,index){
  const cents=Math.round(total*100);
  return (Math.floor(cents/units)+(index<cents%units?1:0))/100;
 }
 function create(id,values={},expected){if(clientMode)throw Error('Alleen medewerkers kunnen een order aanmaken.');const t=target(id),old=existing(t);if(old)return old;const problems=issues(t);if(problems.length)throw Error(problems.join(' '));if(expected&&expected!==stamp(t))throw Error('De aanvraag is gewijzigd. Open Omzetten naar order opnieuw.');const persisted=stored();if(existing(t,persisted||{}))throw Error('Deze aanvraag is al in een ander tabblad omgezet. Vernieuw de pagina om die order te openen.');if((persisted?.orders||[]).some(o=>!(db.orders||[]).some(x=>x.id===o.id)))throw Error('De orderlijst is in een ander tabblad gewijzigd. Vernieuw de pagina voordat je een order aanmaakt.');if(values.requireAcceptance==='yes'&&(values.acceptanceConfirmed!=='yes'||!String(values.acceptedBy||'').trim()||!['email','phone','in_person','internal'].includes(values.acceptanceMethod)))throw Error('Leg vast van wie en hoe het akkoord is ontvangen en bevestig het akkoord.');if(typeof OrderPO!=='undefined')OrderPO.assertCreate(t.record,values);const rawDate=String(values.due||'').trim(),due=rawDate?DateFields.iso(rawDate):'';if(rawDate&&!due)throw Error('Vul de leverdatum in als dd-mm-jjjj.');const orderNumber=number(db,persisted),now=new Date().toISOString(),po=String(values.po??t.record.po??'').trim(),header={id:'order:'+orderNumber,orderNumber,sourceKey:t.sourceKey,sourceDossierId:t.dossier?.id||'',sourceRequestIds:t.rows.map(r=>r.id),client:t.record.client,customerNumber:t.record.customerNumber,title:t.record.title||t.record.subject,po,poRequired:typeof CustomerRecords==='undefined'?t.record.poRequired===true:CustomerRecords.poRequired(t.record.customerNumber,t.record.poRequired),contactId:t.record.contactId||'',contactName:t.record.contactName||'',contactPhone:t.record.contactPhone||'',contactMobile:t.record.contactMobile||'',contactEmail:t.record.contactEmail||'',customerAddress:structuredClone(t.record.customerAddress||null),invoiceId:t.record.invoiceId||'',invoiceAddress:structuredClone(t.record.invoiceAddress||null),dueISO:due||t.record.dueISO||'',instruction:String(values.instruction||'').trim(),routes:[...new Set(t.rows.map(r=>r.route))],total:t.rows.reduce((s,r)=>s+Math.round(price(r)*100),0)/100,createdAt:now,origin:t.rows.every(r=>r.status==='approved')?'acceptedQuote':values.requireAcceptance==='yes'?'manualAcceptance':'checkedCalculation',acceptance:values.requireAcceptance==='yes'?{method:values.acceptanceMethod,name:String(values.acceptedBy).trim(),note:String(values.acceptanceNote||'').trim(),at:now,versions:t.rows.map(r=>({id:r.id,version:r.version,price:price(r)}))}:null,quoteNumber:t.record.quoteNumber||'',status:'ordered'};if(t.record.calculationDestination)header.calculationDestination=structuredClone(t.record.calculationDestination);
 if(typeof OrderPO!=='undefined'&&OrderPO.required(t.record)&&!OrderPO.present(po))header.poWorkflow={orderOverride:{at:now,by:'Arnoud',reason:String(values.forceReason||'').trim()}};const orders=[];for(const r of t.rows){const units=vehicleUnits(r);for(let index=0;index<units;index++){const i=orders.length;const o={...structuredClone(r),id:orderNumber+'-'+(i+1),orderNumber,lineNumber:i+1,sourceRequestId:r.id,sourceDossierId:t.dossier?.id||'',sourceVersion:r.version,sourceStatus:r.status,sourceHistory:structuredClone(r.history||[]),subject:r.subject,orderTitle:header.title,po,poRequired:header.poRequired,poPending:header.poRequired&&!po,price:splitAmount(price(r),units,index),phase:0,dates:['','','',''],dueISO:due||r.dueISO||t.record.dueISO||'',delivery:'Nog niet geleverd',invoice:'—',last:now.slice(0,10),createdAt:now,convertedAt:now,status:'ordered',history:['Order '+orderNumber+' aangemaakt vanuit gecontroleerde calculatie · '+DateFields.show(now.slice(0,10))]};o.due=o.dueISO||r.due||'In overleg';for(const key of ['emailDraft','deliveryPreview','deliveryResponse','standalonePurpose'])delete o[key];
  if(units>1){
   Object.assign(o,{qty:1,vehicleSplitCount:units,vehicleSplitIndex:index+1,subject:r.subject+' · Auto '+(index+1)+' van '+units});
   if(index)for(const key of individualVehicleFields){
    delete o[key];
    if(o.vehicleData)delete o.vehicleData[key];
    if(o.vehicleSpecs)delete o.vehicleSpecs[key];
    if(o.customerInput?.vehicleSpecs)delete o.customerInput.vehicleSpecs[key];
   }
  }
  orders.push(o);
 }}
 const before={orders:db.orders,headers:db.orderHeaders,sequence:db.orderSequence6,plan:db.plan,settings:db.orderPlanningSettings,rows:t.rows.map(r=>structuredClone(r)),record:t.dossier?structuredClone(t.record):null};try{db.orders=[...orders,...(db.orders||[])];db.orderHeaders=[header,...(db.orderHeaders||[])];db.orderSequence6=Number(orderNumber);const migrated=structuredClone(db.plan||[]),settings=structuredClone(db.orderPlanningSettings||{});for(const r of t.rows){const matching=orders.filter(line=>line.sourceRequestId===r.id),o=matching[0],oldKey=r.route+':'+(t.dossier?.id||r.reference||r.id),newKey=r.route+':'+orderNumber;for(const p of migrated)if(String(p.sourceLineId||p.orderregelid||p.order)===String(r.id)){p.orderNumber=orderNumber;p.order=o.id;p.sourceLineId=o.id;p.orderregelid=o.id;p.planningGroup=newKey;}if(settings[oldKey]){settings[newKey]={...settings[oldKey],...(due?{due}:{})};delete settings[oldKey];}if(header.acceptance){r.acceptance=structuredClone(header.acceptance);r.history??=[];r.history.push('Akkoord vastgelegd · '+header.acceptance.method+' · '+header.acceptance.name+' · '+now);}r.orderNumber=orderNumber;r.orderLineId=o.id;r.orderLineIds=matching.map(line=>line.id);r.convertedAt=now;r.status='ordered';r.history??=[];r.history.push('Omgezet naar order '+orderNumber+' · '+DateFields.show(now.slice(0,10)));}if(t.dossier){t.record.orderNumber=orderNumber;t.record.convertedAt=now;}if(db.plan)db.plan=migrated;if(db.orderPlanningSettings)db.orderPlanningSettings=settings;if(save()===false)throw Error('De order kon niet worden opgeslagen. De calculatie is behouden en er is geen order aangemaakt.');}catch(error){db.orders=before.orders;for(const [key,value] of [['orderHeaders',before.headers],['orderSequence6',before.sequence],['plan',before.plan],['orderPlanningSettings',before.settings]]){if(value===undefined)delete db[key];else db[key]=value;}for(const [i,r] of t.rows.entries()){Object.keys(r).forEach(k=>delete r[k]);Object.assign(r,before.rows[i]);}if(before.record){Object.keys(t.record).forEach(k=>delete t.record[k]);Object.assign(t.record,before.record);}throw error;}pending=null;return header;}
 async function convert(id,values={},expected){const t=target(id);if(typeof OrderPO!=='undefined'&&!existing(t))OrderPO.assertCreate(t.record,values);if(expected&&expected!==stamp(t)&&!existing(t)?.central)throw Error('De aanvraag is gewijzigd. Open de ordercontrole opnieuw.');if(!existing(t)?.central){const problems=issues(t);if(problems.length)throw Error(problems.join(' '));}if(typeof CloudStorage==='undefined')throw Error('Centrale orderopslag is niet aangesloten.');return CloudStorage.convertOrder(id,{...values,splitVehicles:true},expected);}
 const lineStatuses={ordered:'Order',vervallen:'Vervallen',zeroInvoice:'0-factuur'};
 function lineInvoice(line){
  return [line.invoiceNumber,line.factuurnummer,line.invoice].map(value=>String(value??'').trim())
   .find(value=>/^(?:[a-z]{0,12}[-/ ]*)?\d[\w/-]*$/i.test(value)&&!/^0+(?:-factuur)?$/i.test(value))||'';
 }
 function statusEditable(header,line){
  if(line.repair&&(!line.productionDone||line.status==='zeroInvoice'))return false;
  return (!header.invoiceNumber&&!header.billingWorkflow?.invoice?.number||line.repair)&&!lineInvoice(line)&&line.invoiced!==true&&!line.invoicedAt&&
   !['invoiced','invoice','invoicepending','factuur','gefactureerd','billed'].includes(String(line.status||'').toLowerCase())&&
   !line.deleted&&!line.deletedAt&&(!Dossiers.inactive(line)||line.status==='vervallen');
 }
 function lineStatus(line){
  return lineStatuses[line.status]||(typeof OrderSearch==='undefined'?line.status:OrderSearch.statusText(line.status))||'—';
 }
 function articlesButton(line,number){
  if(line.repair)return '';
  const source=(db.requests||[]).find(request=>request.id===line.sourceRequestId);
  if(source)return `<button type="button" class="btn small" data-calculation-open="${esc(source.id)}" data-calculation-return-order="${esc(number)}">Artikelen bewerken</button>`;
  if(line.printCalculation||line.calculation||line.vehicleCalculation||line.displayCalculation||line.clothCalculation){
   return '<button type="button" class="btn small" disabled title="Geen broncalculatie beschikbaar">Artikelen bewerken</button>';
  }
  return '';
 }
 function completionByLine(header,editable){
  const byLine=new Map();
  if(!editable||typeof Planning==='undefined'||typeof OrderPlanning==='undefined')return byLine;
  for(const task of db.plan||[]){
   if(!Planning.canComplete(task))continue;
   const number=String(task.orderNumber||String(task.order||'').split('-')[0]);
   if(number!==String(header.orderNumber))continue;
   const line=OrderPlanning.planLine(db,task).line;
   if(!line||Dossiers.inactive(line)||line.productionDone||lineInvoice(line)||line.invoiced||line.invoicedAt)continue;
   const id=String(line.id);
   if(!byLine.has(id))byLine.set(id,[]);
   byLine.get(id).push(task);
  }
  return byLine;
 }
 function lineCompletionButtons(tasks=[]){
  return tasks.map(task=>Planning.completionButton(task,tasks.length===1?'Afmelden':
   'Afmelden · '+task.action+(task.date?' · '+DateFields.show(task.date):''))).join('');
 }
 function orderLines(header,lines,editable){
  if(!lines.length)return '<p class="empty">Geen orderregels beschikbaar.</p>';
  const completion=completionByLine(header,editable);
  const hidden=lines.filter(line=>OrderSearch.hiddenRecord(line)).length;
  return `${OrderSearch.lineToolbar(lines.length,hidden)}
   <div id="order-lines-list" class="table-scroll"><table class="order-edit-lines">
   <colgroup><col class="order-line-number"><col class="order-line-qty"><col><col class="order-line-type"><col class="order-line-phase"><col class="order-line-amount"><col class="order-line-invoice"></colgroup>
   <thead><tr><th scope="col" class="order-line-number">#</th><th scope="col" class="order-line-qty">Aantal</th><th scope="col">Regelomschrijving</th><th scope="col">Werksoort</th><th scope="col">Status</th><th scope="col" class="order-line-amount">Ex BTW</th><th scope="col">Factuurnr.</th></tr>
   </thead>${lines.map((line,index)=>{
    const number=line.lineNumber||index+1,invoice=lineInvoice(line),state=lineStatus(line);
    const selected=line.status==='order'?'ordered':line.status;
    const subject=line.subject||line.orderregelOmschrijving||'—';
    const notes=[line.memo||line.regelmemo,line.description].filter(Boolean);
    const type=line.workType||line.werksoort||(typeof MaterialWishes!=='undefined'&&typeof MaterialWishes.label==='function'&&line.type?MaterialWishes.label(line.type):line.type);
    const amount=line.price;
    return `<tbody${OrderSearch.hiddenRecord(line)?' data-inactive-order-line hidden':''}><tr><th scope="row" class="order-line-number">${esc(number)}</th><td class="order-line-qty">${esc(line.qty??'—')}</td>
     <td><strong class="order-line-subject" title="${esc(subject)}">${esc(subject)}</strong>${line.repair?'<span class="order-repair-mark">Herstel</span>':''}${typeof BillingSetup==='undefined'?'':(BillingSetup.endCustomerSummary?.(header,line)||'')+(BillingSetup.lineSummary?.(header,line)||'')}${typeof OrderSearch.vehicleText==='function'?OrderSearch.vehicleText(line):''}</td>
     <td>${esc(type||line.route||'—')}</td><td>
      ${editable&&statusEditable(header,line)?`<select class="field order-line-status" data-order-line-status="${esc(line.id)}" data-open-order-number="${esc(header.orderNumber)}" aria-label="Status voor regel ${esc(number)}">
       ${Object.hasOwn(lineStatuses,selected)?'':`<option disabled selected value="">${esc(state)}</option>`}
       ${Object.entries(lineStatuses).map(([value,label])=>`<option value="${value}" ${value===selected?'selected':''}>${label}</option>`).join('')}
      </select>`:esc(state)}
     </td>
     <td class="order-line-amount">${amount!==undefined&&amount!==null&&amount!==''&&Number.isFinite(Number(amount))?money(Number(amount)):'—'}</td>
     <td>${esc(invoice||'—')}</td></tr>
     <tr class="order-line-memo"><td colspan="7">${esc([...new Set(notes)].join(' · ')||'—')}${typeof OrderRepair==='undefined'?'':OrderRepair.badges(line,db.plan||[])}</td></tr>
     <tr class="order-line-actions"><td colspan="7"><div class="actions">
      ${editable&&!Dossiers.inactive(line)?`<button type="button" class="btn small" data-open-order-line="${esc(line.id)}" data-open-order-number="${esc(header.orderNumber)}">Regel bewerken</button>`:''}
      ${editable&&typeof BillingSetup!=='undefined'&&BillingSetup.vehicle?.(line)&&!Dossiers.inactive(line)?
       `<button type="button" class="btn small" data-repeat-vehicle-line="${esc(line.id)}" data-order-number="${esc(header.orderNumber)}">Herhalen</button>`:''}
      ${lineCompletionButtons(completion.get(String(line.id)))}
      ${articlesButton(line,header.orderNumber)}
      ${typeof CalculationClipboard!=='undefined'?CalculationClipboard.buttons(line.id,{disabledHint:true}):''}
      ${typeof OrderLabels==='undefined'?'':OrderLabels.button(line)}
      ${editable&&header.central&&typeof OrderRepair!=='undefined'?line.repair&&!line.productionDone&&!lineInvoice(line)&&!Dossiers.inactive(line)&&line.status!=='zeroInvoice'?
       `<button type="button" class="btn small" data-repair-plan="${esc(line.id)}">Herstel inplannen</button>
       <button type="button" class="btn small" data-repair-buy="${esc(line.id)}">Materiaal bestellen</button>`:
       !line.repair&&line.central?`<button type="button" class="btn small" data-order-repair="${esc(header.orderNumber)}" data-repair-copy="${esc(line.id)}">Kopiëren als herstelregel</button>`:'':''}
     </div></td></tr></tbody>`;
   }).join('')}</table>${hidden===lines.length?'<p class="empty" data-visible-order-lines-empty>Geen zichtbare orderregels.</p>':''}</div>`;
 }
 function orderHeading(header,number,title,lines,editable){
  const repairTotal=lines.filter(line=>line.repair?.billable&&!Dossiers.inactive(line)&&line.status!=='zeroInvoice').reduce((sum,line)=>sum+(Number(line.price)||0),0);
  const po=typeof OrderAddresses==='undefined'?{po:header.po}:OrderAddresses.poDetails(header,lines);
  const contact=typeof OrderAddresses==='undefined'?{name:header.contactName,mobile:header.contactMobile}:OrderAddresses.contact(header);
  const details=[
   ...(header.quoteNumber||header.offertenummer?[['Offertenummer',header.quoteNumber||header.offertenummer]]:[]),
   ['PO-nummer',po.missing?OrderAddresses.missingPO:po.po||'—'],
   ['Gewenste levering',DateFields.show(header.dueISO)||'In overleg'],
   ['Verwachte levering',DateFields.show(header.expectedDeliveryDate)||'—']
  ];
  return `<div class="order-heading"><div class="order-heading-row">
   ${OrderSearch.orderIdentity(header.documentNumber||number,header.client,contact)}
   <div class="order-heading-title">
    <input class="field order-heading-description" aria-label="Algemene orderomschrijving" value="${esc(title)}" readonly>
    <dl class="order-heading-amount"><dt>Orderbedrag excl. BTW</dt><dd>${header.total==null?'—':money(Number(header.total)+repairTotal)}</dd></dl>
   </div><dl class="order-heading-details">${details.map(([key,value],index)=>`<div><dt>${key}</dt><dd><span>${esc(value)}</span>${key==='Verwachte levering'&&editable?
    `<button type="button" class="btn small order-date-edit" data-open-order-head="${esc(number)}" aria-label="Verwachte leverdatum bewerken">Bewerken</button>`:''}</dd></div>`).join('')}</dl>
  </div>
  ${header.status==='partialInvoice'?'<p class="order-heading-count"><strong>Deelfactuur</strong></p>':''}</div>`;
 }
 function show(orderNumber,{editable=false}={}){
  if(clientMode)return;
  const header=(db.orderHeaders||[]).find(h=>String(h.orderNumber)===String(orderNumber)||String(h.documentNumber||'').toLowerCase()===String(orderNumber).toLowerCase());
  if(!header)return;
  editable=editable&&!Dossiers.inactive(header);
  const number=String(header.orderNumber);
  if(typeof ActionLists!=='undefined')ActionLists.trackOrder(number,{client:header.client,title:header.title,reference:header.documentNumber});
  const lines=(db.orders||[]).filter(line=>String(line.orderNumber||line.id.split('-')[0])===number&&(!header.central||line.central))
   .sort((a,b)=>(a.lineNumber||0)-(b.lineNumber||0));
  const routes=[...new Set([...(header.routes||[]),...lines.map(line=>line.route)].filter(Boolean))];
  const title=header.title||header.generalDescription||'';
  const addresses=typeof OrderAddresses==='undefined'?'':OrderAddresses.info(header,lines,editable);
  const planning=routes.length===1
   ?`<button type="button" class="btn primary" data-op-open="${esc(routes[0]+':'+number)}">Planning</button>`
   :`<button type="button" class="btn primary" data-order-planning="${esc(number)}">Planning</button>`;
  const orderLabel=typeof OrderLabels==='undefined'?'':OrderLabels.orderButton(number);
  const repairAction=editable&&header.central&&lines.length&&typeof OrderRepair!=='undefined'
   ?`<button class="btn small" type="button" data-order-repair="${esc(number)}" data-add-action>Herstelregel toevoegen</button>`:'';
  const clipboardAction=header.central&&!Dossiers.inactive(header)&&typeof CalculationClipboard!=='undefined'
   ?CalculationClipboard.pasteButton('order',number):'';
  const billingActions=editable&&typeof BillingSetup!=='undefined'?`${BillingSetup.button('order',header.id)}
   <button class="btn small" type="button" data-billing-confirm-order="${esc(number)}">Orderbevestiging voorbereiden</button>`:'';
  showModal('Order '+(header.documentNumber||number)+(title?' · '+title:''),`<div class="order-edit-screen">${addresses}
   ${typeof OrderProjects==='undefined'?planning+orderLabel:OrderProjects.panel(header,planning,editable,orderLabel)}
   ${repairAction||clipboardAction||billingActions?`<div class="actions">${repairAction}${clipboardAction}${billingActions}</div>`:''}
   ${typeof BillingSetup==='undefined'?'':BillingSetup.summary?.(header,lines)||''}
   ${orderLines(header,lines,editable)}
   ${typeof Planning==='undefined'?'':Planning.orderPanel()}
   ${typeof CreditNotes==='undefined'?'':CreditNotes.panel(header,editable)}
   ${header.instruction?`<p class="subtext">Interne afspraak · ${esc(header.instruction)}</p>`:''}
   ${typeof FoilPlanning==='undefined'?'':FoilPlanning.orderLinks((db.plan||[]).filter(p=>String(p.foilLayout?.orderNumber)===number))}
   </div>`,'','',orderHeading(header,number,title,lines,editable));
  if(addresses)OrderAddresses.hydrate(header,document.querySelector('[data-order-address-summary]'),editable,lines);
  if(typeof OrderProjects!=='undefined')OrderProjects.hydrate(header,document.querySelector('[data-order-projects]'));
  if(typeof Planning!=='undefined')void Planning.hydrateOrderPanel(number);
 }
 document.addEventListener('click',event=>{
  const confirmation=event.target.closest?.('[data-billing-confirm-order]');
  const button=event.target.closest?.('[data-order-planning]');
  if(clientMode)return;
  if(confirmation?.dataset.billingConfirmOrder&&typeof ActionLists!=='undefined')return ActionLists.openConfirmation(confirmation.dataset.billingConfirmOrder);
  if(!button||typeof OrderPlanning==='undefined')return;
  const number=button.dataset.orderPlanning;
  const groups=OrderPlanning.groups(db).filter(group=>String(group.number)===number);
  if(groups.length===1)return OrderPlanning.open(groups[0].key);
  if(!groups.length)return toast('Deze order is niet beschikbaar om in te plannen.');
  showModal('Planning · order '+number,`<div class="actions">${groups.map(group=>
   `<button type="button" class="btn primary" data-op-open="${esc(group.key)}">${esc(group.route)}</button>`).join('')}
   <button type="button" class="btn" data-return-existing-order="${esc(number)}">Terug naar order</button></div>`);
 });
 function findOrderLine(number,id){
  const header=(db.orderHeaders||[]).find(h=>String(h.orderNumber)===number);
  const line=header&&(db.orders||[]).find(row=>String(row.id)===id&&String(row.orderNumber||row.id.split('-')[0])===number&&(!header.central||row.central));
  return {header,line};
 }
 document.addEventListener('change',async event=>{
  const field=event.target;
  if(clientMode||!field.matches?.('[data-order-line-status]')||field.disabled)return;
  const number=field.dataset.openOrderNumber,{header,line}=findOrderLine(number,field.dataset.orderLineStatus);
  const status=field.value;
  if(!line||Dossiers.inactive(header)||!statusEditable(header,line)||!Object.hasOwn(lineStatuses,status)||status===line.status)return;
  field.disabled=true;
  try{
   if(line.central)await CloudStorage.updateExistingOrder('orders',line.id,{status},{status:line.status});
   else{
    const previous=line.status;
    line.status=status;
    if(save()===false){
     if(previous===undefined)delete line.status;else line.status=previous;
     throw Error('De statuswijziging kon niet worden opgeslagen.');
    }
   }
   render();
   if(field.isConnected)show(number,{editable:true});
   toast('Status bijgewerkt naar '+lineStatuses[status]+'.');
  }catch(error){
   if(field.isConnected)show(number,{editable:true});
   toast(error.message);
  }finally{field.disabled=false;}
 });
 function readAdjustments(values){
  return ['debit','credit'].flatMap(kind=>{
   const description=String(values.get(kind+'Description')||'').trim(),amount=String(values.get(kind+'Amount')||'').trim();
   if(!amount&&!description)return [];
   if(amount&&!/^\d+(?:[.,]\d{1,2})?$/.test(amount))throw Error('Gebruik een positief debet- of creditbedrag met maximaal twee decimalen.');
   const [whole,decimal='']=amount.split(/[.,]/),cents=Number(whole)*100+Number(decimal.padEnd(2,'0'));
   if(!Number.isSafeInteger(cents))throw Error('Het ingevoerde bedrag is te groot.');
   if(!cents&&!description)return [];
   if(!description||description.length>200)throw Error('Vul bij ieder debet- of creditbedrag een omschrijving in.');
   return [{kind,description,cents}];
  });
 }
 let orderEdit=null;
 function editOrder(number,lineId){
  if(lineId&&typeof FleetCustomerSettings!=='undefined'&&!FleetCustomerSettings.ready())return FleetCustomerSettings.whenReady(()=>editOrder(number,lineId));
  if(clientMode)return;
  const header=(db.orderHeaders||[]).find(h=>String(h.orderNumber)===number);
  if(!header||Dossiers.inactive(header))return;
  const record=lineId?(db.orders||[]).find(line=>line.id===lineId&&String(line.orderNumber||line.id.split('-')[0])===number&&(!header.central||line.central)):header;
  if(!record||Dossiers.inactive(record))return;
  const kind=lineId?'orders':'orderHeaders',id=record.id;
  const expected=lineId?{subject:record.subject,description:record.description}:{expectedDeliveryDate:record.expectedDeliveryDate};
  const plateEditable=!!(lineId&&(typeof BillingSetup!=='undefined'&&BillingSetup.vehicle?.(record)||
   record.type==='voertuigbelettering'||record.vehicleData?.kenteken||record.kenteken));
  const adjustmentsEditable=!!(lineId&&statusEditable(header,record));
  const hasSpecification=!!lineId&&typeof QuoteLetter!=='undefined'&&
   (record.route==='Drukwerk'||typeof record.productSpecification==='string'||record.calculation?.articles?.some(article=>article.workType==='druk:print'));
  if(hasSpecification)expected.productSpecification=record.productSpecification;
  if(lineId&&typeof OrderAddresses!=='undefined'&&OrderAddresses.lineAddressFields)expected.lineDestinations=structuredClone(record.lineDestinations);
  if(plateEditable){expected.vehicleData=structuredClone(record.vehicleData);expected.kenteken=record.kenteken;}
  if(adjustmentsEditable)expected.invoiceAdjustments=structuredClone(record.invoiceAdjustments);
  orderEdit={number,kind,id,expected,plateEditable,adjustmentsEditable};
  const adjustments=adjustmentsEditable?`<fieldset class="wide"><legend>Aanvullende factuurregels</legend>
   ${['debit','credit'].map(kind=>{
    const label=kind==='debit'?'Debet':'Credit',saved=(record.invoiceAdjustments||[]).find(row=>row.kind===kind);
    return `<div class="form-grid"><label><span class="label">${label}omschrijving</span>
     <input class="field" name="${kind}Description" maxlength="200" value="${esc(saved?.description||'')}"></label>
     <label><span class="label">${label}bedrag excl. btw</span><input class="field" name="${kind}Amount" inputmode="decimal" value="${saved?(saved.cents/100).toFixed(2).replace('.',','):''}"></label></div>`;
   }).join('')}</fieldset>`:'';
  const fields=lineId
   ?`<label><span class="label">Regelomschrijving</span><textarea class="field" name="subject" rows="3" required>${esc(record.subject||'')}</textarea></label>
    ${hasSpecification?QuoteLetter.specificationEditor(record):''}
    <label><span class="label">Uitvoeringsdetails</span><textarea class="field" name="description" maxlength="4000" rows="5">${esc(record.description||'')}</textarea></label>
    ${typeof OrderAddresses==='undefined'?'':OrderAddresses.lineAddressFields?.(header,record)||''}
    ${plateEditable?`<fieldset class="wide"><legend>Voertuiggegevens voor de factuur</legend><div class="form-grid">
    ${Object.entries(vehicleFields).map(([key,label])=>key==='leasemaatschappij'&&typeof LeaseCompanies!=='undefined'?
     LeaseCompanies.vehicleField(record):`<label><span class="label">${label}</span>
     <input class="field" name="vehicle-${key}" maxlength="${key==='kenteken'?20:150}" value="${esc(record.vehicleData?.[key]??record[key]??OrderSearch.vehicleValues?.(record,key)[0]??
      (key==='leasemaatschappij'&&typeof BillingSetup!=='undefined'?BillingSetup.leaseName?.(record):'')??'')}"></label>`).join('')}
    </div>
    ${typeof BillingSetup!=='undefined'?`
     ${BillingSetup.endCustomerSummary?.(header,record)||''}${BillingSetup.lineSummary?.(header,record)||''}
     <div class="actions">
      <button type="button" class="btn small" data-billing-edit="lineEndCustomer" data-billing-kind="order" data-billing-id="${esc(header.id)}" data-billing-line="${esc(record.id)}">Eindklant kiezen</button>
      <button type="button" class="btn small" data-billing-edit="line" data-billing-kind="order" data-billing-id="${esc(header.id)}" data-billing-line="${esc(record.id)}">Factuurontvanger kiezen</button>
      ${BillingSetup.leaseName?.(record)?`<button type="button" class="btn small" data-billing-edit="lease" data-billing-kind="order" data-billing-id="${esc(header.id)}" data-billing-line="${esc(record.id)}">Leasemaatschappij gebruiken</button>`:''}
     </div>`:''}</fieldset>`:''}
    ${typeof OrderLineVehicleFolders==='undefined'?'':OrderLineVehicleFolders.lineFields(record,{editable:header.central&&record.central,client:header.client,number:header.customerNumber})}${adjustments}`
   :`<label><span class="label">Verwachte leverdatum</span><input class="field" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" name="expectedDeliveryDate" value="${esc(DateFields.show(record.expectedDeliveryDate))}"></label>`;
  showModal(lineId?'Orderregel '+id+' bewerken':'Verwachte leverdatum bewerken',
   `<form id="existing-order-edit" class="box">
    <div class="form-grid">${fields}</div>
    <p class="note" data-existing-order-error hidden role="alert"></p>
    <div class="actions"><button type="submit" class="btn primary" data-save-action>Opslaan</button>
    ${lineId?lineCompletionButtons(completionByLine(header,true).get(String(record.id))):''}
    <button type="button" class="btn" data-return-existing-order="${esc(number)}">Terug naar order</button></div>
   </form>`,'Order '+number);
  if(plateEditable&&typeof LeaseCompanies!=='undefined')void LeaseCompanies.mountVehicle(document.querySelector('#existing-order-edit'),record);
 }
 document.addEventListener('click',e=>{
  if(clientMode)return;
  const repeat=e.target.closest?.('[data-repeat-vehicle-line]');
  if(repeat){
   try{OrderSearch.repeat(repeat.dataset.orderNumber,repeat.dataset.repeatVehicleLine);}catch(error){toast(error.message);}
   return;
  }
  const button=e.target.closest?.('[data-open-order-head],[data-open-order-line],[data-return-existing-order]');
  if(!button)return;
  const {openOrderHead,openOrderLine,openOrderNumber,returnExistingOrder}=button.dataset;
  if(returnExistingOrder)return show(returnExistingOrder,{editable:true});
  editOrder(openOrderHead||openOrderNumber,openOrderLine);
 });
 document.addEventListener('submit',async e=>{
  const form=e.target;
  if(clientMode||form.id!=='existing-order-edit'||!orderEdit)return;
  e.preventDefault();
  const button=form.querySelector('[type="submit"]'),error=form.querySelector('[data-existing-order-error]');
  if(button.disabled)return;
  button.disabled=true;
  error.hidden=true;
  const edit=orderEdit;
  try{
   const {number,kind,id,expected,plateEditable,adjustmentsEditable}=edit,values=new FormData(form);
   let changes;
   if(kind==='orders'){
    const subject=String(values.get('subject')||'').trim(),description=String(values.get('description')||'').trim();
    if(!subject||description.length>4000)throw Error('Controleer de regelomschrijving en uitvoeringsdetails.');
    const record=(db.orders||[]).find(row=>row.id===id);
    changes={subject,description,...(typeof QuoteLetter==='undefined'||!record?{}:QuoteLetter.specificationChanges(record,values))};
    if(plateEditable){
     const vehicleData={...expected.vehicleData};
     for(const key of Object.keys(vehicleFields)){
      const entry=values.get('vehicle-'+key);
      if(entry===null||entry===undefined)continue;
      const value=String(entry).trim();
      if(value.length>(key==='kenteken'?20:150))throw Error('Controleer de ingevulde voertuiggegevens.');
      vehicleData[key]=key==='kenteken'?value.toUpperCase():value;
     }
     if(typeof LeaseCompanies!=='undefined')LeaseCompanies.readVehicle(form,vehicleData);
     changes.vehicleData=vehicleData;
     if(expected.kenteken!==undefined&&vehicleData.kenteken!==undefined)changes.kenteken=vehicleData.kenteken;
    }
    if(adjustmentsEditable)changes.invoiceAdjustments=readAdjustments(values);
    if(Object.hasOwn(expected,'lineDestinations')){
     const addresses=OrderAddresses.readLineAddresses(values,record);
     if(JSON.stringify(addresses)!==JSON.stringify(record.lineDestinations||{}))changes.lineDestinations=addresses;
    }
   }else{
    const raw=String(values.get('expectedDeliveryDate')||'').trim();
    const date=raw?DateFields.iso(raw):'';
    if(raw&&!date)throw Error('Vul een geldige leverdatum in.');
    changes={expectedDeliveryDate:date};
   }
   const record=(db[kind]||[]).find(r=>r.id===id);
   if(!record||Dossiers.inactive(record)||Object.keys(expected).some(key=>JSON.stringify(record[key])!==JSON.stringify(expected[key])))throw Error('De order is gewijzigd. Open de order opnieuw.');
   if(record.central){
    await CloudStorage.updateExistingOrder(kind,id,changes,expected);
   }else{
    const index=db[kind].indexOf(record);
    db[kind][index]={...record,...changes};
    if(save()===false){db[kind][index]=record;throw Error('De wijziging kon niet worden opgeslagen.');}
   }
   render();
   if(orderEdit===edit&&document.querySelector('#existing-order-edit')===form)show(number,{editable:true});
   toast('Orderwijziging opgeslagen.');
  }catch(err){error.textContent=err.message;error.hidden=false;}
  finally{button.disabled=false;}
 });
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-order-convert],[data-created-order],[data-created-order-list]');if(!b)return;e.preventDefault();try{if(b.dataset.orderConvert)preview(b.dataset.orderConvert);if(b.dataset.createdOrder)show(b.dataset.createdOrder);if(b.hasAttribute('data-created-order-list')){closeModal();view='Orders & planning';filter='all';search='';route='all';brand='all';render();}}catch(error){toast(error.message);}});
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id!=='order-conversion-form')return;
  event.preventDefault();
  const button=form.querySelector('button[type="submit"]'),box=form.querySelector('[data-order-conversion-error]');
  if(button?.disabled)return;
  const buttonLabel=button?.textContent;
  if(button){button.disabled=true;button.textContent='Order maken…';}
  if(box)box.hidden=true;
  try{
   if(!pending||pending.id!==form.dataset.source)throw Error('Open Omzetten naar order opnieuw.');
   const {fromActionLists,direct,projects,fleet}=pending;
   const {projectDescription,fleetManager,fleetCustomer,orderLevelFolders,...values}=Object.fromEntries(new FormData(form));
   const createOrderFolders=projects&&(!fleet||orderLevelFolders==='yes');
   const selectedFleet=fleet&&createOrderFolders?OrderProjects.fleetSelection({fleetManager,fleetCustomer}):undefined;
   const projectName=createOrderFolders&&typeof OrderProjects!=='undefined'?OrderProjects.description(projectDescription):'';
   const vehicleFolders=typeof OrderLineVehicleFolders==='undefined'?[]:OrderLineVehicleFolders.selections(form);
   if(vehicleFolders.length)values.vehicleFolders=vehicleFolders;
   const header=await convert(pending.id,values,pending.stamp);
   const projectMessage=projectName?' '+await OrderProjects.configure(header,projectName,{fleet:selectedFleet}):'';
   if(fromActionLists&&typeof ActionLists!=='undefined'){
    closeModal();
    ActionLists.resumeOrder(header.orderNumber);
    const group=direct&&OrderPlanning.groups(db).find(group=>String(group.number)===header.orderNumber);
    if(group)OrderPlanning.open(group.key);
    toast('Order '+header.orderNumber+' aangemaakt.'+projectMessage);
    return;
   }
   view='Orders & planning';filter='all';search='';route='all';brand='all';render();
   if(header.routes.length===1&&typeof OrderPlanning!=='undefined'){
    closeModal();
    OrderPlanning.showList?.();
    view='Orders inplannen';render();
    OrderPlanning.open(header.routes[0]+':'+header.orderNumber);
   }else show(header.orderNumber);
   toast('Order '+header.orderNumber+' aangemaakt. Plan nu de werksoorten in.'+projectMessage);
  }catch(error){box.textContent=error.message;box.hidden=false;}
  finally{if(button){button.disabled=false;button.textContent=buttonLabel;}}
 });
 return {target,existing,issues,number,button,banner,preview,create,convert,show,readAdjustments};
})();
