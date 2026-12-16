// One action list per next step. Transport/booking confirmations are explicit records, never simulated API success.
const ActionLists=(()=>{
 const stages=[['request','Te calculeren aanvragen','aanvraag / calculatie'],['quote','Te versturen offertes','calculatie klaar · nog niet verzonden'],['waiting','Offertes · wacht op fiat','wacht op fiat klant'],['order','Orders maken','offerte gefiatteerd'],['proof','Proef wacht op fiat','Opmaak wacht op fiat'],['schedule','Productie plannen','Productie plannen'],['planned','In productie','ingepland / in uitvoering'],['invoice','Gereedgemeld / te factureren','gereed - verzonden/afgeleverd - te factureren'],['fiat','Gefactureerd / naar Yuki','factuur · verzending / Yuki afhandelen']];
 const productionDepartments=['Alles','Studio','Logistiek','Montage'];
 let selected='',highlighted='new',productionDepartment='Alles',query='',last='',busy=false,showInactive=false,showTestOrders=true;
 let progressSelection=null,drawerTracking=false;
 const progressSteps=['Aanvraag','Calculatie','Offerte','Fiat','Order','Planning','Productie','Gereed','Factuur','Yuki'];
 const number=o=>String(o.orderNumber||String(o.order||o.id||'').split('-')[0]);
 const statusOf=row=>String(row?.status||'').trim().toLowerCase();
 const zeroInvoice=line=>['zeroinvoice','0-factuur','nulfactuur'].includes(statusOf(line));
 const removed=row=>!!(row?.deleted===true||row?.deletedAt||['deleted','verwijderd'].includes(statusOf(row)));
 const cancelled=row=>removed(row)||['cancelled','canceled','vervallen','verloren','geannuleerd','declined','lost'].includes(statusOf(row));
 const validNumber=v=>/^(?:[A-Za-z]{0,12}[-/ ]*)?\d[\w/-]*$/.test(String(v||'').trim())&&!/^0+$/.test(String(v));
 const invoiceNumber=(h,lines)=>h?.billingWorkflow?.invoice?.number||h?.invoiceNumber||lines.map(l=>l.invoiceNumber||l.factuurnummer||(validNumber(l.invoice)?l.invoice:'')).find(Boolean)||'';
 const confirmed=i=>!!i?.number&&!!i.sentAt&&!!i.yukiBookedAt&&!!i.yukiReference;
 function isInvoiced(line){return !!invoiceNumber(null,[line])||(typeof OrderPlanning!=='undefined'&&OrderPlanning.invoiced(line));}
 function isMontageWork(task){
  return task.dept==='Montage'&&!cancelled(task)&&task.workCode!=='delivery'&&!/aflever|verzend/i.test(task.action||'');
 }
 // One queued row per order line. Montage is the final production check
 // when scheduled. Otherwise all linked work must be finished.
 function billingWork(tasks){
  const montage=tasks.filter(isMontageWork);
  return montage.length?montage:tasks.filter(task=>!cancelled(task));
 }
 function planningInvoiceRows(data,ordersByNumber,heads){
  const groups=new Map(),requests=new Set((data.requests||[]).map(r=>String(r.id)));
  for(const task of data.plan||[]){
   if(cancelled(task))continue;
   const id=number(task),reference=String(task.order||task.sourceLineId||'');
   if(!id||!reference||requests.has(String(task.sourceLineId||reference)))continue;
   const key='planning-invoice:'+id+':'+reference;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(task);
  }
  const rows=[];
  for(const [key,tasks] of groups){
   const state=typeof OrderPlanning==='undefined'?null:OrderPlanning.proofState?.(tasks).state;
   if(state==='in proef'||state==='opmaak loopt')continue;
   const required=billingWork(tasks);
   const task=required.find(item=>item.accessInvoiceDraft&&item.accessInvoiceSource)||
    required.find(item=>item.accessArchiveKey)||required.find(isMontageWork)||required.find(item=>item.dept==='Studio');
   if(!task||!required.every(item=>item.done)||tasks.some(isInvoiced))continue;
   const id=number(task),reference=String(task.order||task.sourceLineId);
   const head=heads.find(h=>String(h.orderNumber)===id)||null;
   if(cancelled(head)||invoiceNumber(head,[])||head?.status==='invoiced')continue;
   const linkedIds=new Set(tasks.flatMap(p=>[p.order,p.sourceLineId,p.orderregelid].filter(Boolean).map(String)));
   if((ordersByNumber.get(id)||[]).some(line=>[line.id,line.sourceOrderregelId].filter(Boolean).some(value=>linkedIds.has(String(value)))))continue;
   if(['invoiced','cancelled'].includes(task.accessInvoiceStatus?.state))continue;
   const access=task.accessInvoiceSource;
   if(!head&&access&&String(access.planId)===String(task.id)&&access.archiveKey===task.accessArchiveKey&&
      access.orderNumber===id&&Number(access.customerNumber)===Number(task.customerNumber)&&
      String(access.sourceLineId)===String(task.orderregelid)){
    const draft=task.accessInvoiceDraft;
    const standardRate=typeof Calculation==='undefined'?null:Calculation.tariffs.find(tariff=>tariff[0]===1)?.[2];
    const standardRateCents=Number.isFinite(standardRate)&&standardRate>0?Math.round(standardRate*100):null;
    const specificRate=draft?.hourlyRateCents??access.hourlyRateCents;
    const hourlyRateCents=Number.isSafeInteger(specificRate)&&specificRate>0?specificRate:standardRateCents;
    const calculatedHours=access.calculatedLayoutHours;
    const useCalculation=!draft&&access.billingUnit==='DTP-opdracht'&&Number.isFinite(calculatedHours)&&calculatedHours>0&&
     hourlyRateCents!==null;
    const calculatedPrice=useCalculation?Math.round(Math.round(calculatedHours*100)*hourlyRateCents/100)/100:access.price;
    const price=Number.isSafeInteger(draft?.amountCents)&&draft.amountCents>0?draft.amountCents/100:calculatedPrice;
    const snapshot={id:access.archiveKey,orderNumber:id,customerNumber:access.customerNumber,client:access.client,
     title:access.title,po:access.po,poRequired:access.poRequired===true,invoiceId:access.invoiceId,accessInvoiceSource:access};
    const line={id:reference,subject:draft?.subject||access.subject,customerNumber:access.customerNumber,client:access.client,
     route:access.route,qty:draft?.quantity??access.quantity??(access.billingUnit==='DTP-opdracht'?1:null),price,
     invoiceLayoutHours:draft?.hours??(useCalculation?calculatedHours:null),
     invoicePricingMode:draft?.pricingMode??(useCalculation?'hourly':null),
     invoiceHourlyRateCents:hourlyRateCents,
     invoiceUsesStandardHourlyRate:hourlyRateCents!==null&&hourlyRateCents!==specificRate,
     invoiceBillingUnit:access.billingUnit,
     productionCompletedAt:task.doneDate};
    rows.push({key,id,reference,stage:'invoice',kind:'order',head:snapshot,lines:[line],tasks:required,invoice:{},
     title:access.title,client:access.client,route:access.route,due:'',total:price,invoiceLine:true,accessBilling:true,accessPlanId:task.id});
    continue;
   }
   const line={id:reference,subject:task.subject,customerNumber:task.customerNumber,client:task.client,route:task.route,
    productionCompletedAt:required.map(p=>p.doneDate||p.planCompletion?.at).filter(Boolean).sort().at(-1)};
   rows.push({key,id,reference,stage:'invoice',kind:'order',head,lines:[line],tasks:required,invoice:{},
    title:task.subject||task.action,client:head?.client||task.client||'Klant nog niet gekoppeld',
    route:task.route,due:head?.dueISO||'',total:null,invoiceLine:true,planningOnly:true,accessInvoiceStatus:task.accessInvoiceStatus});
  }
  return rows;
 }
 function quoteLineReady(line){
  if(line.status!=='ready')return false;
  const amount=price(line);
  return Number.isFinite(amount)&&amount>0;
 }
 function derive(data,{groupReady=false}={}){const result=[],heads=data.orderHeaders||[],orders=data.orders||[],converted=new Set([...heads.flatMap(h=>h.sourceRequestIds||[]),...orders.map(o=>o.sourceRequestId).filter(Boolean)]),buckets=new Map();for(const r of data.requests||[]){if(r.standalonePurpose||r.orderNumber||converted.has(r.id)||cancelled(r)||['ordered','productionDone','invoiced'].includes(r.status))continue;const key=r.dossierId||r.id;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(r);}for(const [id,lines] of buckets){const head=(data.dossiers||[]).find(d=>d.id===id)||lines[0];if(head.standalonePurpose)continue;const approved=lines.every(r=>r.status==='approved'),waiting=!lines.some(r=>['new','calc','ready','question'].includes(r.status))&&lines.some(r=>r.status==='sent'),stage=approved?'order':waiting?'waiting':lines.every(quoteLineReady)?'quote':'request',quoted=!!head.quoteCreatedAt||lines.some(r=>r.quoteCreatedAt);result.push({key:'request:'+id,id,kind:'request',stage,head,lines,title:head.title||head.subject,client:head.client||lines[0].client,reference:head.quoteNumber||head.intakeNumber||head.reference||id,route:[...new Set(lines.map(l=>l.route))].join(' / '),due:head.dueISO||lines.map(l=>l.dueISO).filter(Boolean).sort()[0]||'',quoted,total:lines.reduce((n,l)=>n+(Number(price(l))||0),0)});}
 const byOrder=new Map();for(const o of orders){const n=number(o);if(!byOrder.has(n))byOrder.set(n,[]);byOrder.get(n).push(o);}for(const h of heads)if(!byOrder.has(String(h.orderNumber)))byOrder.set(String(h.orderNumber),[]);
 for(const [n,allLines] of byOrder){
  const h=heads.find(h=>String(h.orderNumber)===n)||null;
  const lines=allLines.filter(l=>!cancelled(l));
  if(cancelled(h)||!lines.length)continue;
  const tasks=(data.plan||[]).filter(p=>number(p)===n),meta=h?.billingWorkflow||{};
  if(!groupReady&&typeof BillingSetup!=='undefined')for(const entry of meta.commissions||[]){
   if(entry.invoiceNumber)continue;
   const subject=InvoicePreparation.commissionText(entry.baseNumber,entry.baseAmountCents,entry.rate);
   result.push({key:'invoice-commission:'+entry.id,id:n,kind:'order',stage:'invoice',head:h,
    lines:[{id:entry.id,subject,qty:1,price:entry.amountCents/100,deliveredAt:entry.readyAt,commissionPayer:entry.payer}],
    tasks:[],title:subject,client:entry.payer.name,reference:entry.baseNumber,route:'Provisie',total:entry.amountCents/100,
    invoiceLine:true,commission:true});
  }
  const hasRepairs=lines.some(line=>line.repair),legacyNumber=invoiceNumber(h,[]);
  const openRepairs=lines.filter(line=>line.repair&&!isInvoiced(line)&&!zeroInvoice(line));
  const unbilled=lines.filter(l=>!isInvoiced(l)&&(!hasRepairs&&!h?.billingWorkflow?.registeredInvoices?.length||!zeroInvoice(l))&&
   (!hasRepairs||!legacyNumber||l.repair));
  const inv={...meta.invoice,number:invoiceNumber(h,unbilled.length?[]:lines)};
  const invoiced=!openRepairs.length&&(!!inv.number||h?.status==='invoiced'||!unbilled.length);
  const byLine=new Map();
  for(const task of tasks){
   for(const id of new Set([task.sourceLineId,task.order,task.orderregelid].filter(Boolean).map(String))){
    if(!byLine.has(id))byLine.set(id,[]);
    byLine.get(id).push(task);
   }
  }
  const workFor=line=>[...new Set([line.id,line.sourceOrderregelId].filter(Boolean).flatMap(id=>byLine.get(String(id))||[]))];
  const progress=new Map(unbilled.map(line=>[line.id,!invoiced&&typeof OrderPlanning!=='undefined'&&typeof OrderPlanning.planningProgress==='function'?
   OrderPlanning.planningProgress(line,workFor(line)):{proof:{},missing:[]}]));
  const proofLines=unbilled.filter(line=>progress.get(line.id).proof.state==='in proef');
  const studioLines=unbilled.filter(line=>progress.get(line.id).proof.state==='opmaak loopt'&&progress.get(line.id).proof.task);
  const proofSentAt=proofLines.map(line=>progress.get(line.id).proof.sentAt).filter(Boolean).sort()[0]||'';
  const proofExpected=proofLines.map(line=>{
   const route=/^(drukwerk|drij)$/i.test(line.route||'')?'Drukwerk':'Belettering';
   const task=progress.get(line.id).proof.task;
   const settings=data.orderPlanningSettings?.[task?.planningGroup||route+':'+n];
   return settings?.proofExpected||settings?.designReady||'';
  }).filter(Boolean).sort()[0]||'';
  const missing=[...new Set(unbilled.filter(line=>!studioLines.includes(line)).flatMap(line=>progress.get(line.id).missing))];
  const montageReady=new Set();
  const ready=unbilled.filter(line=>{
   if(zeroInvoice(line)||line.repair&&!line.repair.billable)return false;
   const lineProgress=progress.get(line.id);
   if(proofLines.includes(line)||studioLines.includes(line)||lineProgress.missing.length&&!line.productionDone&&!h?.productionDone)return false;
   const work=billingWork(workFor(line));
   if(work.some(isMontageWork)){
    if(!work.every(task=>task.done))return false;
    montageReady.add(line.id);
    return true;
   }
   if(work.some(task=>task.dept==='Studio'))return work.every(task=>task.done);
   return line.productionDone||line.status==='productionDone'||h?.productionDone||(work.length&&work.every(task=>task.done));
  });
  const done=ready.length===unbilled.length;
  const inProduction=!!h?.productionStartedAt||lines.some(l=>l.productionStartedAt||['production','inProduction','planned'].includes(l.status));
  const hasCurrentTasks=!openRepairs.length?tasks.some(task=>!cancelled(task)):openRepairs.some(line=>workFor(line).some(task=>!cancelled(task)));
  const stage=!openRepairs.length&&!meta.registeredInvoices?.length&&confirmed(inv)&&meta.yukiFiat?.at?'archive':invoiced?'fiat':done?'invoice':proofLines.length?'proof':missing.length?'schedule':hasCurrentTasks||(!openRepairs.length&&inProduction)||ready.length?'planned':'schedule';
  const order={key:'order:'+n,id:n,kind:'order',stage,head:h,lines,tasks,invoice:inv,title:h?.title||lines[0].orderTitle||lines[0].subject,client:h?.client||lines[0].client||'Klant nog niet gekoppeld',reference:h?.documentNumber||(stage==='invoice'&&lines.length===1?lines[0].id:n),route:[...new Set(lines.map(l=>l.route||'Belettering'))].join(' / '),due:h?.dueISO||lines.map(l=>l.dueISO).filter(Boolean).sort()[0]||'',total:h?.total??lines.reduce((n,l)=>n+(Number(l.price)||0),0),done,proofLines,studioLines,progress,missing,proofSentAt,proofExpected,
   productionState:studioLines.length?'Opmaak':h?.productionStartedAt||lines.some(line=>line.productionStartedAt)||
    tasks.some(task=>!cancelled(task)&&(task.done||task.startedAt||task.timerStartedAt||Number(task.worked)>0))?'Gestart':'Ingepland'};
  if(stage==='invoice'&&lines.length===1&&montageReady.has(lines[0].id)){
   order.tasks=workFor(lines[0]).filter(isMontageWork);
   order.invoiceLine=true;
   order.wholeOrderReady=!!h;
   if(!h)order.planningOnly=true;
  }
  if(groupReady||stage!=='invoice'||lines.length===1)result.push(order);
  if(groupReady||invoiced||lines.length===1)continue;
  for(const line of ready){
   result.push({...order,key:'invoice-line:'+line.id,stage:'invoice',lines:[line],tasks:montageReady.has(line.id)?workFor(line).filter(isMontageWork):workFor(line),
    title:line.subject||order.title,reference:line.id,route:line.route||order.route,due:line.dueISO||order.due,
    total:Number(line.price)||0,invoiceLine:true,wholeOrderReady:done&&unbilled.length===lines.length});
  }
 }
 if(!groupReady)result.push(...planningInvoiceRows(data,byOrder,heads));
 return result;}
 const label=s=>stages.find(([k])=>k===s)?.[2]||'afgerond';
 function find(key){return derive(db).find(r=>r.key===key)||(key?.startsWith('order:')?derive(db,{groupReady:true}).find(r=>r.key===key):undefined);}
 function poState(r){return typeof OrderPO==='undefined'?{missing:false,orderAllowed:true,deliveryAllowed:true,released:false}:OrderPO.state(r.head||r.lines[0],r.lines);}
 function isTestQuoteWaiting(row){
  return row?.stage==='waiting'&&row.lines.every(line=>line.quoteTestWaitingAt&&!line.emailSentAt);
 }
 function mailState(r){const po=poState(r);if(isTestQuoteWaiting(r))return 'Testofferte · wacht op fiat';if(r.kind==='request'&&r.head.deliveryHandoff&&!r.head.deliveryHandoff.confirmedAt&&(!r.head.emailSentAt||r.head.deliveryHandoff.revision))return po.missing?'PO ontbreekt · Outlook-concept klaargezet':'Outlook-concept klaargezet';if(po.missing&&r.kind==='request')return 'PO ontbreekt';if(po.missing)return 'PO ontbreekt'+(po.orderAllowed?' · order geforceerd door Arnoud':' · order nog niet vrijgegeven')+(po.released?' · aflevering vrijgegeven, factureren geblokkeerd':' · opnieuw vrijgeven bij afleveren/ophalen');if(r.planningOnly)return r.total===null?'Orderregel gereed · ordergegevens aanvullen':'Orderregel gereed · centrale orderkop ontbreekt';if(r.invoiceLine&&!r.wholeOrderReady)return 'Orderregel gereed';if(r.kind==='request')return r.head.emailSentAt?'Offertemail bevestigd':r.head.deliveryPreview?'Verzendvoorbeeld · geen verzendbevestiging':r.stage==='waiting'?'Verzendstatus controleren':'';const m=r.head?.billingWorkflow;return ['invoice','fiat'].includes(r.stage)?[r.invoice.number?'Factuur '+r.invoice.number:'Factuur nog opmaken',r.invoice.sentAt?'Klantmail bevestigd':'Klantmail nog bevestigen',r.invoice.yukiBookedAt?'Yuki geboekt'+(r.invoice.yukiReference?' · '+r.invoice.yukiReference:''):'Yuki nog boeken'].join(' · '):m?.confirmation?.sentAt?'Opdrachtbevestiging verzonden':'Opdrachtbevestiging nog verzorgen';}
 function progressRecord(all=derive(db)){
  if(!progressSelection)return null;
  const {key,requestIds,fallback}=progressSelection;
  const exact=all.find(row=>row.key===key);
  if(exact&&exact.kind==='request')return exact;
  if(exact?.invoiceLine&&exact.key!=='order:'+exact.id)return exact;
  const id=key.slice(key.indexOf(':')+1);
  const number=exact?.id||(key.startsWith('order:')?id:fallback?.id);
  if(exact)return exact;
  if(number)return find('order:'+number)||fallback;
  if(!key.startsWith('request:'))return null;
  const converted=derive(db,{groupReady:true}).find(row=>row.kind==='order'&&(
   [`dossier:${id}`,key].includes(row.head?.sourceKey)||
   row.head?.sourceRequestIds?.some(source=>requestIds.includes(source))||
   row.lines.some(line=>line.sourceDossierId===id||requestIds.includes(line.sourceRequestId))
  ));
  return converted||null;
 }
 function track(key,{drawer=true,fallback=null}={}){
  if(clientMode||!key)return;
  const row=find(key);
  progressSelection={key,requestIds:row?.kind==='request'?row.lines.map(line=>line.id):[],fallback};
  if(drawer)drawerTracking=true;
  refreshProgress();
 }
 function trackRequest(id){
  if(clientMode)return;
  const line=(db.requests||[]).find(line=>line.id===id);
  if(line?.standalonePurpose)return;
  const requestId=line?.dossierId||id;
  if(!find('request:'+requestId)&&!line&&!db.dossiers?.some(dossier=>dossier.id===requestId))return;
  track('request:'+requestId);
  if(line?.orderNumber)trackOrder(line.orderNumber);
 }
 function trackOrder(number,details){
  if(clientMode||!number)return;
  const id=String(number);
  const fallback=details?{...details,id,key:'order:'+id,kind:'order',lines:[],reference:details.reference||id}:null;
  const current=progressSelection?.key!=='order:'+id?progressRecord():null;
  if(current?.kind==='order'&&current.id===id){
   drawerTracking=true;
   refreshProgress();
   return;
  }
  track('order:'+id,{fallback});
 }
 function trackPlanning(task){
  if(clientMode||!task)return;
  const order=number(task);
  const related=derive(db).find(row=>row.kind==='order'&&row.stage==='invoice'&&
   row.tasks.some(item=>String(item.id)===String(task.id)));
  if(related)return track(related.key);
  trackOrder(order,{client:task.client,title:task.subject});
 }
 function progressIndex(row){
  if(row.stage==='request')return row.lines.every(line=>line.status==='new')?0:1;
  return {calculation:1,quote:2,waiting:3,order:4,schedule:5,planned:6,proof:6,invoice:8,fiat:9,archive:10}[row.stage];
 }
 function invoiceProgressRows(row){
  return derive(db).filter(candidate=>candidate.stage==='invoice'&&candidate.id===row.id&&
   (row.invoiceLine&&row.key!=='order:'+row.id?candidate.key===row.key:!candidate.commission));
 }
 function progressActions(row){
  const action=(id,label,primary=true)=>`<button type="button" class="btn small ${primary?'primary':''}" data-al-action="${id}" data-al-key="${esc(row.key)}">${label}</button>`;
  if(row.stage==='request'||row.stage==='calculation')return action('calculation','Calculatie openen');
  if(row.stage==='quote')return action('quoteMail','Offerte mailen')+action('quote','Offerte bekijken',false);
  if(row.stage==='waiting')return action('quoteAcceptance',isTestQuoteWaiting(row)?'Testakkoord vastleggen':'Akkoord ontvangen');
  if(row.stage==='order')return action('convert','Order maken mét mappen')+action('convertWithoutProjects','Order maken zonder mappen',false);
  if(row.stage==='schedule')return poState(row).orderAllowed?action('scheduleProduction','Planning openen'):action('po','PO / order vrijgeven');
  if(row.stage==='proof')return action('proofOk','Proef OK vastleggen');
  if(row.stage==='planned')return row.studioLines.length?action('proofSent','Proef verstuurd'):
   action('complete','Productie afmelden')+action('plan','Planning bewerken',false);
  if(row.stage==='invoice'){
   if(typeof InvoicePreparation!=='undefined'&&invoiceProgressRows(row).some(InvoicePreparation.previewable)){
    return action('prepareInvoice','Factuur voorbereiden');
   }
   if(row.planningOnly)return action('invoiceIssue','Ordergegevens controleren');
   return poState(row).missing?action('po','PO-nummer aanvullen'):action('details','Orderdetails');
  }
  if(row.stage==='fiat'){
   if(row.head?.billingWorkflow?.registeredInvoices?.length)return action('registeredInvoices','Geregistreerde facturen');
   return confirmed(row.invoice)?action('fiat','Yuki fiat'):action('invoice','Factuur / Yuki verwerken');
  }
  return '';
 }
 function progressHtml(all){
  const row=progressRecord(all);
  if(!row)return '';
  const index=progressIndex(row);
  const first=row.kind==='order'&&!/^(request|dossier):/.test(row.head?.sourceKey||'')&&!row.lines.some(line=>line.sourceRequestId)?4:0;
  const detail=row.stage==='proof'?'Proef wacht op fiat':row.stage==='invoice'&&row.invoiceLine&&!row.wholeOrderReady?
   'Gereedgemelde orderregel':row.stage==='archive'?'Afgerond na Yuki fiat':index===undefined?'Voortgang niet geregistreerd':'';
  return `<section class="al-progress" aria-label="Voortgang dossier">
   <div class="al-progress-top"><div class="al-progress-dossier"><strong>${esc([row.head?.documentNumber||row.reference,row.client,row.title].filter(Boolean).join(' · '))}</strong>
    ${detail?`<small>${esc(detail)}</small>`:''}</div><div class="al-progress-actions">${progressActions(row)}</div></div>
   <ol class="al-progress-steps">${progressSteps.map((label,step)=>{
    const done=index>step&&step>=first;
    const active=index===step;
    const linked=done||active;
    const state=done?'done':active?'current':'';
    const name=`${label}, ${done?'afgerond':'huidige stap'}`;
    return `<li class="${state}" ${active?'aria-current="step"':''}>${linked?
     `<button type="button" data-al-progress-step="${step}" aria-label="${esc(name)}">${done?'<span aria-hidden="true">✓ </span>':''}${label}</button>`:`<span>${label}</span>`}</li>`;
   }).join('')}</ol><small class="al-progress-step-detail" aria-live="polite" hidden></small></section>`;
 }
 function drawerProgress(){
  return drawerTracking&&!clientMode?progressHtml():'';
 }
 function refreshProgress(){
  const nodes=[['#al-progress',true],['[data-al-drawer-progress]',drawerTracking]];
  for(const [selector,visible] of nodes){
   const container=document.querySelector(selector);
   if(!container)continue;
   const html=visible?progressHtml():'';
   if(container.dataset.progressHtml!==html&&container.innerHTML!==html){
    container.innerHTML=html;
    container.dataset.progressHtml=html;
   }
  }
 }
 function closeProgress(){
  drawerTracking=false;
  refreshProgress();
 }
 function actions(r){if(r.testOrder)return '<button type="button" class="btn small" data-al-test-order="'+esc(r.id)+'">Order inplannen</button>';const b=(text,action,extra='')=>`<button class="btn small" data-al-action="${action}" data-al-key="${esc(r.key)}" ${extra}>${text}</button>`;if(r.stage==='request')return b('Aanvraag bekijken','request')+b('Aanvraag verwijderen','archiveRequest');if(r.stage==='calculation')return b('Calculatie openen','calculation')+b('Dossier openen','request');if(['quote','waiting'].includes(r.stage)){
  const clipboard=typeof CalculationClipboard==='undefined'?'':r.lines.length===1
   ?CalculationClipboard.buttons(r.lines[0].id,{disabledHint:true}):b('Regel kiezen voor klembord','quoteClipboard');
  const preview=b('Offerte bekijken','quote')+clipboard;
  return r.stage==='quote'?preview+b('Offerte mailen','quoteMail')+b('Direct order / plannen','directOrder')
   :b(isTestQuoteWaiting(r)?'Testakkoord vastleggen':'Akkoord ontvangen','quoteAcceptance')+preview+b('Opvolgen op','quoteFollowUp')+b('Verloren / vervallen','quoteOutcome');
 }if(r.stage==='order')return '<div class="al-order-create-actions">'+
  b('Order maken mét mappen','convert')+b('Order maken zonder mappen','convertWithoutProjects')+'</div>';
 const confirmation=r.head?.central&&!r.head.billingWorkflow?.confirmation?.sentAt?b('Opdrachtbevestiging','confirmation'):'';
 if(r.stage==='proof')return b('Proef OK vastleggen','proofOk')+b('Orderdetails','details')+confirmation;
 if(r.stage==='schedule')return b(poState(r).orderAllowed?'Planning openen':'PO / order forceren',poState(r).orderAllowed?'scheduleProduction':'po')+
  (r.studioLines.length?b('Proef verstuurd','proofSent'):'')+b('Orderdetails','details')+confirmation;
 if(r.stage==='planned'&&r.studioLines.length)return b('Proef verstuurd','proofSent')+b('Planning bewerken','plan')+b('Orderdetails','details')+confirmation;
 if(r.stage==='planned')return (poState(r).missing?b('PO / vrijgave','po'):'')+b('Planning bewerken','plan')+b('Productie afmelden','complete')+b('Details tonen','details')+confirmation;if(r.planningOnly)return b('Wat ontbreekt?','invoiceIssue')+b('Orderdetails aanvullen','planningDetails');if(r.invoiceLine&&!r.wholeOrderReady){
 const missing=poState(r).missing;
 if(missing&&r.tasks.some(isMontageWork))return b('Orderdetails aanvullen','planningDetails');
 return (missing?b('PO / vrijgave','po'):'')+b('Orderdetails','details');
}if(r.stage==='invoice'){
 const po=poState(r),montage=r.tasks.some(isMontageWork);
 return b(r.invoice.number?'Factuur afhandelen':'Facturatie voorbereiden','invoice',po.missing?'disabled title="Factureren geblokkeerd: PO ontbreekt"':'')+b('PO / vrijgave','po')+
  (po.missing&&montage?b('Orderdetails aanvullen','planningDetails'):b('Orderdetails','details'));
}if(r.stage==='fiat'&&r.head?.billingWorkflow?.registeredInvoices?.length)return b('Geregistreerde facturen','registeredInvoices');if(r.stage==='fiat')return b('Factuur / Yuki verwerken','invoice',poState(r).missing?'disabled title="Factureren geblokkeerd: PO ontbreekt"':'')+(confirmed(r.invoice)?b('Yuki fiat','fiat'):'')+b('Orderdetails','details');return b('Gegevens bekijken','invoice');}
 function invoiceQueueActions(r){
  if(r.planningOnly)return actions(r);
  if(r.accessBilling)return `<button class="btn small" type="button" data-invoice-edit-access="${esc(r.key)}">Factuurregel aanpassen</button>
   <button class="btn small" type="button" data-al-action="planningDetails" data-al-key="${esc(r.key)}">Orderdetails</button>`;
  const action=!r.head?.central&&r.tasks.length?'planningDetails':'details';
  const productionLink=r.head?.central&&/^\d{1,15}$/.test(r.id)?
   `<a class="btn small" href="#productie-${esc(r.id)}">Actuele orderstatus ophalen</a>`:'';
  return `<button class="btn small" data-al-action="${action}" data-al-key="${esc(r.key)}">${r.head?.central?'Orderdetails':'Ordergegevens aanvullen'}</button>`+productionLink;
 }
 function invoiceOrderActions(r){
  if(!r.head?.central)return '';
  if(typeof BillingSetup!=='undefined')return BillingSetup.button('order',r.head.id);
  const b=(text,action)=>`<button class="btn small" data-al-action="${action}" data-al-key="${esc(r.key)}">${text}</button>`;
  const po=poState(r);
  return '<div class="al-row-actions">'+(po.missing?b('PO-nummer aanvullen','po'):r.wholeOrderReady||!r.invoiceLine?b('Bestaande factuur registreren','invoice'):'')+'</div>';
 }
 function deliveryRow(n){
  const r=find('order:'+n);
  return r?.head?.central&&r.stage==='invoice'&&!poState(r).released?r:null;
 }
 function openRelease(n){
  const r=deliveryRow(n);
  if(r)poForm(r,'release');
 }
 function releaseButton(n){
  return deliveryRow(n)?`<button type="button" class="btn" data-completion-invoice="release" data-completion-order="${esc(n)}">Afleveren / ophalen vrijgeven</button>`:'';
 }
 function since(r){const dates=items=>items.filter(Boolean).sort(),first=items=>dates(items)[0]||'',last=items=>dates(items).at(-1)||'';if(r.kind==='request'){if(r.stage==='waiting')return last([r.head.sentAt,...r.lines.map(l=>l.sentAt||l.statusStartedAt)]);if(r.stage==='order')return last([r.head.approvedAt,r.head.acceptance?.at,...r.lines.map(l=>l.approvedAt||l.deliveryResponse?.at||l.statusStartedAt)]);return last([r.head.statusStartedAt,...r.lines.map(l=>l.statusStartedAt)])||(r.lines.every(l=>l.status==='new')?first([r.head.createdAt,...r.lines.map(l=>l.createdAt||(/^\d{4}-\d{2}-\d{2}$/.test(l.date||'')?l.date:''))]):'');}if(r.stage==='archive')return r.head?.billingWorkflow?.yukiFiat?.at||'';if(r.stage==='fiat')return last([r.invoice.sentAt,r.invoice.yukiBookedAt]);if(r.invoiceLine)return r.lines[0].productionCompletedAt||last(r.tasks.map(p=>p.doneDate));if(r.stage==='invoice')return r.invoice.createdAt||r.head?.productionCompletedAt||first(r.lines.map(l=>l.productionCompletedAt));if(r.stage==='proof')return r.proofSentAt;
 if(r.stage==='schedule')return last([...r.progress.values()].map(item=>item.proof.okAt))||r.head?.createdAt||first(r.lines.map(l=>l.createdAt));
 if(r.stage==='planned')return first((r.tasks||[]).map(p=>p.plannedAt||p.createdAt));return r.head?.createdAt||first(r.lines.map(l=>l.createdAt));}
 function sinceText(r){const value=since(r);if(!value)return '—';if(/^\d{4}-\d{2}-\d{2}T/.test(value)){const date=new Date(value);if(Number.isNaN(date.getTime()))return '—';return DateFields.timestamp(date);}return DateFields.show(value);}
 function sortDate(r){
 const fallback=[r.head?.createdAt,...r.lines.flatMap(l=>[l.createdAt,l.date])].filter(Boolean).sort()[0]||'';
 const value=since(r)||(r.stage==='planned'?(r.tasks||[]).map(p=>p.date).filter(Boolean).sort()[0]:'')||fallback;
 if(/^\d{4}-\d{2}-\d{2}/.test(value))return value;
 if(typeof DateFields.iso==='function'){const normalized=DateFields.iso(DateFields.show(value));if(normalized)return normalized;}
 const m=String(value).match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):'';
 }
 const officeClock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const officeTime=(now=new Date())=>officeClock.format(now).replace(' ','T');
 const intakeDeadline=row=>row.head?.quickIntake?.responseAt||'';
 const followUpDate=row=>row.head?.quoteFollowUpOn||'';
 function duePriority(row,stage,now){
  if(stage==='request'){
   const deadline=intakeDeadline(row);
   if(deadline&&deadline<=now)return deadline;
  }
  if(stage==='waiting'||stage==='proof'){
   const followUp=stage==='proof'?row.proofExpected:followUpDate(row);
   if(followUp&&followUp<=now.slice(0,10))return followUp;
  }
  return '9999';
 }
 function matchingRows(all,stage,search){
  return all.filter(r=>r.stage===stage&&(!search||[r.client,r.title,r.reference,r.head?.intakeNumber,...r.lines.map(l=>l.subject)].join(' ').toLowerCase().includes(search)));
 }
 function orderedRows(rows,stage,now){
  return rows.sort((a,b)=>duePriority(a,stage,now).localeCompare(duePriority(b,stage,now))||
    (sortDate(a)||'9999').localeCompare(sortDate(b)||'9999')||a.key.localeCompare(b.key));
 }
 function followUpLabel(row,now=officeTime()){
  const date=row.stage==='proof'?row.proofExpected:followUpDate(row);
  if(!date)return '';
  const today=now.slice(0,10),due=date<=today;
  const label=date<today?'Opvolging verlopen':date===today?'Vandaag opvolgen':row.stage==='proof'?'Verwacht proef OK':'Opvolgen op';
  return `<small${due?' class="al-due"':''}>${label} · ${esc(DateFields.show(date))}</small>`;
 }
 const followUpHelp='Kies de datum waarop je zelf contact wilt opnemen. Op die dag verschijnt Vandaag opvolgen en komt de offerte bovenaan bij de te volgen offertes. Na die datum blijft ze gemarkeerd tot je een nieuwe datum kiest, de datum wist of de offerte afhandelt. Er wordt geen bericht verstuurd.';
 function quoteList(rows){
  if(!rows.length)return '<p class="empty">Geen dossiers in deze selectie.</p>';
  const forRequest=selected==='request',now=officeTime();
  const lineLabels={new:'Nog te calculeren',sent:'Offerte verzonden',approved:'Offerte akkoord'};
  return `<div class="table-scroll"><table class="al-production-table al-quote-table">
   <thead><tr><th scope="col">Regel</th><th scope="col">Omschrijving</th><th scope="col">Status</th><th class="al-sale-amount" scope="col">${forRequest?'Verkoop':'Bedrag excl. btw'}</th><th scope="col">Actie</th></tr></thead>
   ${rows.map(row=>{
    const customer=typeof CustomerNames==='undefined'?row.client:CustomerNames.name(row.head||row.lines[0]);
    const intake=row.head.quickIntake;
    const details=(forRequest?[row.route||'Werksoort nog te kiezen',DateFields.show(row.due)||'In overleg',money(row.total),mailState(row)]:
     [DateFields.iso?.(row.due)?DateFields.show(row.due):'',mailState(row)]).filter(Boolean).join(' · ');
    const current=last===row.key;
    return `<tbody${forRequest?'':` data-al-quote-key="${esc(row.key)}"`}${!forRequest&&current?' class="al-current-quote" aria-current="true"':''}>
     <tr class="al-order-group${forRequest&&current?' al-selected':''}"><th colspan="4" scope="rowgroup">
     ${esc([row.reference,customer,row.title].filter(Boolean).join(' · '))}
     <small>${row.lines.filter(quoteLineReady).length} van ${row.lines.length} calculatieregels compleet</small>
     ${details?`<small>${esc(details)}</small>`:''}
     ${forRequest&&duePriority(row,'request',now)!=='9999'?'<small class="al-due">Reactietijd verstreken</small>':''}
     ${forRequest&&(intake?.measure||intake?.advice)?`<small class="al-intake-actions">${[intake.measure?'Inmeten':'',intake.advice?'Advies':''].filter(Boolean).join(' · ')}</small>`:''}
     ${row.head.quickIntake?`<small>Verzoek: ${esc(typeof PhoneIntake==='undefined'?row.head.quickIntake.purpose:PhoneIntake.purposeLabel(row.head.quickIntake.purpose))} · ${esc(row.head.quickIntake.enteredBy)}</small>`:''}${row.head.quickIntake&&typeof PhoneIntake!=='undefined'?PhoneIntake.details(row.head.quickIntake,{flags:!forRequest}):''}
     </th><td><div class="al-row-actions">${actions(row)}</div></td></tr>
     ${row.lines.map((line,index)=>{
      const amount=price(line);
      const complete=quoteLineReady(line);
      const pending=forRequest&&!complete&&['new','calc','question','ready'].includes(line.status);
      const needsRevision=line.status==='question';
      const changeMessage=needsRevision&&(line.deliveryResponse?.message||line.missing);
      const started=Boolean(line.calculationSavedAt||line.printResult||line.vehicleResult||line.clothResult||
       line.displayResult||line.calculationResult||(line.status!=='new'&&amount>0));
      const lineStatus=needsRevision?'Te wijzigen offerte':pending?(started?'Calculatie vervolgen':'Calculatie starten'):
       complete?'Calculatie compleet':lineLabels[line.status]||'Calculatie niet compleet';
      const calculationAction=pending?(started?'Vervolg calculatie':'Calculeren order'):'Calculatie openen';
      return `<tr><td>${esc(line.lineNumber||index+1)}</td><td>${esc(line.subject||line.description||'—')}
      ${changeMessage?`<small class="al-quote-change"><strong>Wijzigingsverzoek</strong><br><span>${esc(changeMessage)}</span></small>`:''}</td>
      <td><span class="badge">${esc(lineStatus)}</span></td>
      <td class="al-sale-amount">${Number.isFinite(amount)&&amount>0?esc(money(amount)):'—'}</td>
      <td><button type="button" class="btn small" data-calculation-open="${esc(line.id)}">${calculationAction}</button>${!forRequest&&line.interiorIntake&&['new','calc'].includes(line.status)?` <button type="button" class="btn small" data-wrap-open-intake="${esc(line.id)}">Opname openen</button>`:''}</td></tr>`;
     }).join('')}
    </tbody>`;
   }).join('')}</table></div>`;
 }
 const testOrdersAvailable=()=>!(typeof LegacyExamples!=='undefined'&&LegacyExamples.enabled)&&typeof OrderPlanning!=='undefined'&&typeof OrderPlanning.testOrders==='function';
 function listSelection(all,stage,production){
  const activeStage=productionView()?'planned':selected;
  const search=stage===activeStage?query.toLowerCase():'';
  if(stage==='planned')return {rows:productionRows(production,productionDepartment,search)};
  const rows=matchingRows(all,stage,search);
  const testRows=stage==='schedule'&&showTestOrders&&testOrdersAvailable()?
   matchingRows(derive({orders:OrderPlanning.testOrders()}),stage,search).map(row=>({...row,testOrder:true})):null;
  return {rows,testRows};
 }
 function invoiceCount(rows){
  return typeof InvoicePreparation==='undefined'?rows.length:InvoicePreparation.queueOrderCount(rows);
 }
 function listCount(stage,{rows,testRows}){
  return stage==='invoice'?invoiceCount(rows):rows.length+(testRows?.length||0);
 }
 function list(all,stage,{rows,testRows}){
  if(stage==='planned')return productionList(rows,all);
  const now=officeTime();
  orderedRows(rows,stage,now);
  if(['request','quote'].includes(stage))return quoteList(rows);
  if(stage==='invoice'&&typeof InvoicePreparation!=='undefined')return InvoicePreparation.queue(rows,all,invoiceQueueActions,invoiceOrderActions);
  if(!testRows)return workTable(rows,now);
  return '<section class="al-test-orders" aria-labelledby="al-test-orders-title"><h3 id="al-test-orders-title">Testorders</h3>'+
   workTable(orderedRows(testRows,stage,now),now)+'</section><h3 class="al-real-orders-title">Echte orders</h3>'+workTable(rows,now);
 }
 function workTable(rows,now){
 return `<div class="table-scroll"><table class="al-table"><thead><tr><th class="row-number" scope="col">#</th><th>Klant / nummer</th><th>Omschrijving</th><th>Status / nog te doen</th><th>Levering / bedrag</th><th>Actie</th></tr></thead><tbody>${rows.map((r,index)=>`<tr class="${last===r.key?'al-selected':''}"><td class="row-number" data-label="#">${index+1}</td><td><strong>${esc(typeof CustomerNames==='undefined'?r.client:CustomerNames.name(r.head||r.lines[0]))}</strong><small>${esc(r.reference)}</small></td><td><strong>${esc(r.title)}</strong><small>${r.lines.length} regel${r.lines.length===1?'':'s'} · ${esc(r.route||'Werksoort nog te kiezen')}</small>${r.head?.quickIntake?`<small>Verzoek: ${esc(typeof PhoneIntake==='undefined'?r.head.quickIntake.purpose:PhoneIntake.purposeLabel(r.head.quickIntake.purpose))} · ${esc(r.head.quickIntake.enteredBy)}</small>`:''}</td><td><span class="al-status-date"><span class="badge">${esc(r.testOrder?'Testorder · te plannen':label(r.stage))}</span><span class="al-status-start" title="Startdatum van de huidige status">${esc(sinceText(r))}</span></span><small>${esc(r.stage==='proof'?(r.proofSentAt?'Proef verstuurd · '+sinceText(r):'Verzenddatum proef onbekend'):mailState(r))}</small>${['waiting','proof'].includes(r.stage)?followUpLabel(r,now):''}${r.stage==='schedule'&&r.missing.length?`<small class="al-due">Nog te plannen · ${esc(r.missing.join(', '))}</small>`:''}</td><td>${esc(DateFields.show(r.due)||'In overleg')}<small>${r.total===null?'Bedrag onbekend':money(r.total)}</small></td><td><div class="al-row-actions">${actions(r)}</div></td></tr>`).join('')}</tbody></table>${rows.length?'':'<p class="empty">Geen open acties in deze lijst.</p>'}</div>`;}
 function combinedOrders(data,archive=[]){
  const groups=new Map((data.orderHeaders||[]).filter(head=>!cancelled(head)&&['order','ordered','partialinvoice'].includes(statusOf(head)))
   .map(head=>[String(head.orderNumber),{head,rows:[]}]));
  const orders=data.orders||[],requests=data.requests||[];
  const converted=new Set([...orders,...archive.filter(record=>record.kind==='orders').map(record=>record.data)]
   .map(row=>row.sourceRequestId).filter(Boolean).map(String));
  const tasks=new Map();
  for(const task of data.plan||[]){
   if(cancelled(task))continue;
   for(const id of new Set([task.sourceLineId,task.order,task.orderregelid].filter(Boolean).map(String))){
    if(!tasks.has(id))tasks.set(id,[]);
    tasks.get(id).push(task);
   }
  }
  const add=(line,kind)=>{
   const group=groups.get(number(line));
   if(!group||kind==='requests'&&(!line.orderNumber||converted.has(String(line.id))))return;
   const phase=statusOf(line);
   const activities=[...new Set([line.id,line.sourceOrderregelId].filter(Boolean).flatMap(id=>tasks.get(String(id))||[]))];
   const hidden=cancelled(line);
   let status;
   if(removed(line))status='Verwijderd';
   else if(hidden)status=line.quoteOutcome||({declined:'Verloren',lost:'Verloren',verloren:'Verloren',vervallen:'Vervallen'}[phase]||'Geannuleerd');
   else if(zeroInvoice(line))status='0-factuur';
   else if(isInvoiced(line)||['invoice','factuur','invoiced','invoicepending','gefactureerd'].includes(phase))status='Factuur';
   else if(['calc','calculation','calculatie','question'].includes(phase))status='Calculatie';
   else if(['ready','sent','approved','quote','offerte'].includes(phase))status='Offerte';
   else if(kind==='orders'||['order','ordered','production','inproduction','planned','productiondone'].includes(phase)){
    const work=billingWork(activities);
    status=line.productionDone||phase==='productiondone'||work.length&&work.every(task=>task.done)?'Te factureren':
     line.productionStartedAt||activities.length||['production','inproduction','planned'].includes(phase)?'In productie':'Order';
   }
   if(status)group.rows.push({line,kind,status,hidden,activities});
  };
  for(const line of orders)add(line,'orders');
  for(const line of requests)add(line,'requests');
  for(const record of archive){
   const live=record.kind==='orders'?orders:requests;
   if(!live.some(row=>String(row.id)===String(record.data.id)))add({...record.data,deleted:true},record.kind);
  }
  return [...groups.values()].filter(group=>group.rows.length);
 }
 const productionView=()=>selected==='planned'||view==='Orders & planning';
 function productionGroups(data,all){
  const groups=combinedOrders(data,workArchive());
  if(view==='Orders & planning')return groups;
  const planned=all.filter(row=>row.kind==='order'&&row.stage==='planned');
  const byId=new Map(groups.map(group=>[String(group.head.orderNumber),group]));
  return planned.map(order=>{
   const group=byId.get(order.id);
   if(group)return group;
   const head=order.head||{orderNumber:order.id,client:order.client,title:order.title};
   return {head,rows:order.lines.map(line=>({line,kind:'orders',status:'In productie',hidden:false,
    activities:order.tasks.filter(task=>[task.sourceLineId,task.order,task.orderregelid].some(id=>String(id)===String(line.id)))}))};
  });
 }
 const workArchive=()=>typeof CloudStorage==='undefined'?[]:CloudStorage.archivedWork?.()||[];
 function productionRows(groups,department=productionDepartment,search=query){
  return groups.flatMap(({head,rows})=>{
   const matchesGroup=[head.documentNumber||head.orderNumber,head.client,head.title].join(' ').toLowerCase().includes(search);
   const visible=rows.filter(({line,hidden,activities})=>(showInactive||!hidden)&&
    (department==='Alles'||activities.some(task=>task.dept===department&&!task.done))&&
    (matchesGroup||[line.id,line.subject,line.description].join(' ').toLowerCase().includes(search)));
   return visible.length?[{head,rows:visible}]:[];
  });
 }
 function productionList(visible,all){
  if(!visible.length)return '<p class="empty">Geen orderregels in deze selectie.</p>';
  const current=new Map(all.filter(row=>row.kind==='order'&&!row.invoiceLine).map(row=>[row.id,row]));
  return `<div class="table-scroll"><table class="al-production-table al-order-lines-table">
   <thead><tr><th scope="col">Orderregel</th><th scope="col">Omschrijving</th><th scope="col">Status</th><th scope="col">Actie</th></tr></thead>
   ${visible.map(({head,rows})=>{
    const order=current.get(String(head.orderNumber));
    return `<tbody><tr class="al-order-group"><th colspan="2" scope="rowgroup">
     ${esc([head.documentNumber||head.orderNumber,head.client].filter(Boolean).join(' · '))}
     ${head.title?`<span class="al-production-title">${esc(head.title)}</span>`:''}</th>
     <td>${order?.stage==='planned'?`<span class="badge al-production-state">${esc(order.productionState)}</span>`:''}</td>
     <td><div class="al-row-actions">${order&&rows.some(row=>!row.hidden)?actions(order):''}</div></td></tr>
     ${rows.map(({line,kind,status,hidden})=>`<tr class="${hidden?'al-inactive-line':''}">
      <td>${esc(line.id)}</td><td>${esc(line.subject||line.description||'—')}</td>
      <td><span class="badge">${esc(status)}</span></td>
      <td>${hidden?'':kind==='orders'?`<button class="btn small" type="button" data-order="${esc(line.id)}">Openen</button>`:
       `<button class="btn small" type="button" ${status==='Offerte'?'data-offer':'data-calculation-open'}="${esc(line.id)}">Openen</button>`}</td>
     </tr>`).join('')}</tbody>`;
   }).join('')}</table></div>`;
 }
 const departmentCount=(groups,department)=>productionRows(groups,department,query.toLowerCase()).length;
 function productionButtons(groups){
  return `<div class="al-production-buttons" role="group" aria-label="Orders per afdeling">${productionDepartments.map(department=>{
   const count=departmentCount(groups,department);
   return `<button type="button" data-al-stage="planned" data-al-department="${department}" aria-pressed="${productionDepartment===department}">${department} <strong>${count}</strong></button>`;
  }).join('')}</div>`;
 }
 const dismissedConceptsKey='stunnenberg-hidden-concepts-v1';
 let lastDismissedConcept='';
 function dismissedConcepts(){
  try{const value=JSON.parse(localStorage.getItem(dismissedConceptsKey)||'[]');return new Set(Array.isArray(value)?value:[]);}
  catch{return new Set();}
 }
 const calculationConceptKey=line=>line.standalonePurpose?'temporary:'+line.id:'request:'+(line.dossierId||line.id);
 const changeConceptKey=({kind,r,c})=>JSON.stringify(['change',kind,r.id,c.id]);
 function dismissConceptButton(key){
  return `<button type="button" class="btn small" data-al-dismiss-concept="${esc(key)}" title="Uit dit overzicht verwijderen">× Verwijderen</button>`;
 }
 function setConceptVisibility(key,hidden){
  if(!key||selected!=='concepts')return;
  const items=dismissedConcepts();
  if(hidden)items.add(key);else items.delete(key);
  try{localStorage.setItem(dismissedConceptsKey,JSON.stringify([...items]));}
  catch{toast('Deze wijziging kon niet worden bewaard.');return;}
  lastDismissedConcept=hidden?key:'';
  render();
  document.querySelector?.(hidden?'[data-al-undo-concept]':'#al-worklist-title')?.focus?.();
 }
 function concepts(data,all,hidden){
  const temporary=typeof QuickCalculations==='undefined'?[]:(data.requests||[]).filter(line=>
   QuickCalculations.isTemporary(line,data)&&!QuickCalculations.expired(line,Date.now(),data)&&!hidden.has(calculationConceptKey(line)));
  const calculations=all.flatMap(row=>{
   if(row.stage!=='request'||row.head.calculationHeaderSaved||hidden.has(row.key))return [];
   const line=row.lines.filter(line=>['calc','question'].includes(line.status)&&line.calculationSavedAt)
    .sort((a,b)=>b.calculationSavedAt.localeCompare(a.calculationSavedAt))[0];
   return line?[{row,line}]:[];
  });
  const offers=all.filter(row=>row.stage==='quote'&&row.head.emailDraft?.savedAt&&!row.head.calculationHeaderSaved&&!hidden.has(row.key));
  const customerCalculations=all.filter(row=>row.head?.calculationHeaderSaved&&!cancelled(row.head)&&['request','quote'].includes(row.stage)&&!hidden.has(row.key));
  const orders=all.filter(row=>row.stage==='schedule'&&row.kind==='order'&&!row.tasks.some(task=>!cancelled(task))&&row.head?.central&&!hidden.has(row.key));
  const usedDossiers=new Set((data.requests||[]).map(line=>line.dossierId));
  const emptyDossiers=(data.dossiers||[]).filter(d=>d.calculationHeaderSaved&&!d.standalonePurpose&&!cancelled(d)&&!usedDossiers.has(d.id)&&!hidden.has('request:'+d.id));
  return {temporary,calculations,offers,orders,emptyDossiers,customerCalculations};
 }
 function visibleRecentCalculation(hidden,drafts){
  const latest=(db.requests||[]).find(line=>line.id===db.lastCalculatedRequestId);
  if(!latest||!['calc','question','ready'].includes(latest.status)||typeof recentCalculation!=='function')return '';
  const key=calculationConceptKey(latest);
  if(hidden.has(key)||drafts.temporary.some(line=>calculationConceptKey(line)===key)||
   drafts.calculations.some(({row})=>row.key===key)||
   [...drafts.offers,...drafts.customerCalculations].some(row=>row.key===key))return '';
  return recentCalculation(dismissConceptButton(key));
 }
 function conceptContent(drafts,recent){
  const item=(title,client,button,key)=>`<li><strong>${esc(title)}</strong>${client?` <span class="subtext">· ${esc(client)}</span>`:''}
   <span class="al-concept-actions">${button}${dismissConceptButton(key)}</span></li>`;
  const section=(title,rows)=>rows.length?`<h3>${title}</h3><ul class="al-concepts">${rows.join('')}</ul>`:'';
  const action=(row,key,text)=>`<button type="button" class="btn small" data-al-key="${esc(row.key)}" data-al-action="${key}">${text}</button>`;
  const calculations=drafts.temporary.map(line=>item(line.subject||'Korte calculatie','',
   `<button type="button" class="btn small" data-quick-resume="${esc(line.id)}">Hervatten</button>`,calculationConceptKey(line)));
  for(const {row,line} of drafts.calculations)calculations.push(item(row.title,row.client,
   `<button type="button" class="btn small" data-calculation-open="${esc(line.id)}">Hervatten</button>`,row.key));
  return `<div class="al-search">
   ${lastDismissedConcept?'<p role="status">Item uit dit overzicht verwijderd. <button type="button" class="btn small" data-al-undo-concept>Ongedaan maken</button></p>':''}
   ${recent}${section('Telefoon Calculaties',calculations)}
   ${section('Klantcalculaties',[
    ...drafts.emptyDossiers.map(d=>item(d.title,d.client,`<button type="button" class="btn small" data-dossier-open="${esc(d.id)}" data-add-action>Orderregel toevoegen</button>`,'request:'+d.id)),
    ...drafts.customerCalculations.map(row=>item(row.title,row.client,`<button type="button" class="btn small" data-dossier-open="${esc(row.id)}">Hervatten</button>`,row.key))
   ])}
   ${section('Offerteconcepten',drafts.offers.map(row=>item(row.title,row.client,action(row,'quoteMail','Offerte hervatten'),row.key)))}
   ${section('Opgeslagen orders die nog ingepland moeten worden',drafts.orders.map(row=>item(row.reference+' · '+row.title,row.client,action(row,'plan','Order inplannen'),row.key)))}
   ${!recent&&Object.values(drafts).every(rows=>!rows.length)?'<p class="empty">Geen opgeslagen concepten om te hervatten.</p>':''}</div>`;
 }
 let centralLoading=false,centralError='',centralConflicts=0;
 let productionLinkPending=typeof window!=='undefined'&&/^#productie-\d{1,15}$/.test(window.location?.hash||'');
 async function refreshCentral(){
  if(clientMode||centralLoading||productionLinkPending||typeof CloudStorage==='undefined'||typeof CloudStorage.refreshForActions!=='function')return;
  centralLoading=true;
  centralError='';
  try{
   const result=await CloudStorage.refreshForActions();
   if(result?.conflicts)centralConflicts=result.conflicts;
  }catch(error){
   centralError=error.message||'Verbinding met de centrale opslag mislukt.';
  }finally{
   centralLoading=false;
   if(!clientMode&&view==='Overzicht')render();
  }
 }
 function page(){
  if(clientMode)return '';
  if(centralLoading)return '<section class="al-overview" data-al-overview aria-label="Actielijsten"><p role="status">Centrale dossiers ophalen…</p></section>';
  const activeStage=productionView()?'planned':selected;
  const all=derive(db),production=productionGroups(db,all);
  const selections=new Map([...stages.map(([key])=>key),'archive'].map(key=>[key,listSelection(all,key,production)]));
  const count=key=>listCount(key,selections.get(key));
  const hidden=dismissedConcepts();
  const changes=typeof CustomerProjects==='undefined'?[]:CustomerProjects.pendingChanges().filter(item=>!hidden.has(changeConceptKey(item)));
  const showConcepts=selected==='concepts';
  const drafts=concepts(db,all,hidden),recent=visibleRecentCalculation(hidden,drafts);
  const heading=showConcepts?'Concepten en wijzigingsverzoeken':stages.find(([key])=>key===activeStage)?.[1]||'Afgerond na Yuki fiat';
  const department=activeStage==='planned'&&productionDepartment!=='Alles'?' · '+productionDepartment:'';
  const tiles=new Map([...stages.map(([key,name])=>[key,[name,count(key)]]),
   ['concepts',['Concepten hervatten',Object.values(drafts).reduce((total,rows)=>total+rows.length,Number(Boolean(recent)))]]]);
  const stageTile=(key,label)=>`<button type="button" class="al-tile" data-al-stage="${key}" data-al-current="${highlighted===key}" aria-expanded="${activeStage===key}" ${activeStage===key?'aria-controls="al-worklist"':''}>
   <span>${label||tiles.get(key)[0]}</span><strong data-al-count="${key}">${tiles.get(key)[1]}</strong>
  </button>`;
  const linkTile=(label,destination,count)=>`<button type="button" class="al-tile" data-nav="${destination}">
   <span>${label}</span>${count===undefined?'':`<strong>${count}</strong>`}
  </button>`;
  return `<section class="al-overview" data-al-overview aria-label="Actielijsten">
   ${centralError?`<div class="note"><p role="alert">Centrale dossiers konden niet worden opgehaald. Je ziet de laatst beschikbare gegevens. ${esc(centralError)}</p>
    <button type="button" class="btn small" data-al-refresh>Opnieuw ophalen</button></div>`:''}
   ${centralConflicts?`<p class="note" role="status">Bij ${centralConflicts} ${centralConflicts===1?'record':'records'} week de lokale versie af. Je ziet de centrale versie. De lokale gegevens staan in de veiligheidskopie bij Centrale opslag.</p>`:''}
   <div class="al-tiles al-stage-tiles">
    <div class="al-stage-column" role="group" aria-label="Aanvragen en zoeken">
     <button type="button" class="al-tile al-tile-new" data-action="new" data-al-new aria-haspopup="dialog" data-al-current="${highlighted==='new'}">Aanvraag invoeren</button>
     ${stageTile('request','Aanvraag oppakken')}
     ${linkTile('Orders/offertes zoeken/bewerken','Orders zoeken')}
    </div>
    <div class="al-stage-column" role="group" aria-label="Offertes">
     ${stageTile('concepts',changes.length?`Concepten hervatten · ${changes.length} ${changes.length===1?'wijzigingsverzoek':'wijzigingsverzoeken'}`:undefined)}
     ${stageTile('quote')}
     ${stageTile('waiting','Offertes wachten op fiat')}
    </div>
    <div class="al-stage-column" role="group" aria-label="Werkvoorbereiding">
     ${stageTile('order')}
     ${stageTile('proof')}
     ${stageTile('schedule')}
    </div>
    <div class="al-stage-column" role="group" aria-label="Productie en facturatie">
     ${stageTile('planned')}
     ${stageTile('invoice')}
    </div>
   </div>
   <div class="al-tiles al-tiles-shortcuts al-calculation-shortcuts" role="group" aria-label="Snelkoppelingen naar calculaties">
    <button type="button" class="al-tile" data-action="new-complete-calculation" aria-haspopup="dialog">Nieuwe klant calculatie</button>
    ${linkTile('Nieuwe telefoon calculatie','Korte calculaties')}
    ${linkTile('Standaardcalculaties','Standaardcalculaties',typeof StandardCalculations==='undefined'?0:StandardCalculations.sources().length)}
   </div>
   <button class="textlink al-archive" type="button" data-al-stage="archive" aria-expanded="${selected==='archive'}" ${selected==='archive'?'aria-controls="al-worklist"':''}>Afgerond (<span data-al-count="archive">${count('archive')}</span>)</button>
  </section>
  ${activeStage?`<section id="al-worklist" class="panel${showConcepts?' al-concept-worklist':''}${activeStage==='request'?' al-request-worklist':activeStage==='quote'?' al-quote-worklist':['waiting','order','proof','schedule','invoice','planned'].includes(activeStage)?' al-compact-worklist':''}" aria-labelledby="al-worklist-title">
   <div class="panel-head"><h2 id="al-worklist-title" tabindex="-1">${esc(heading+department)}</h2><div class="al-row-actions">${activeStage==='schedule'&&testOrdersAvailable()?`<button class="btn small" type="button" data-al-test-orders aria-pressed="${showTestOrders}">${showTestOrders?'Testorders verbergen':'Testorders tonen'}</button>`:''}${activeStage==='fiat'?'<button class="btn small" type="button" data-open-invoice-payment-mail>Mail voor bestaande factuur met betaallink</button>':''}<button class="btn small" type="button" data-al-stage="overview">Lijst sluiten</button></div></div>
   ${showConcepts?`
    ${conceptContent(drafts,recent)}
    ${typeof CustomerProjects==='undefined'?'':`<section class="al-search" aria-labelledby="al-change-requests-title">
     <h3 id="al-change-requests-title">Wijzigingsverzoeken van klanten</h3>
     ${CustomerProjects.changeRequests(changes,item=>dismissConceptButton(changeConceptKey(item)))}
    </section>`}`:`<div class="al-search">
    ${activeStage==='planned'?`${productionButtons(production)}
     <label class="calc-check"><input type="checkbox" data-al-show-inactive ${showInactive?'checked':''}> Toon verloren en verwijderde regels</label>`:''}
    ${activeStage==='waiting'?'<p class="subtext">Gebruik Opvolgen op om een datum te kiezen. Offertes die vandaag of eerder opgevolgd moesten worden, staan bovenaan.</p>':''}
    <label class="search"><input id="al-search" value="${esc(query)}" placeholder="Zoek op klant, omschrijving of nummer" aria-label="Zoek in actielijst"></label>
   </div><div id="al-progress">${progressHtml(all)}</div><div id="al-results">${list(all,activeStage,selections.get(activeStage))}</div>`}
  </section>`:''}`;
 }
 function openStage(s,department='Alles'){
  s=({approved:'order',new:'request',calc:'request',calculation:'request',ready:'quote',sent:'waiting',changes:'concepts'})[s]||s;
  selected=s==='overview'?'':stages.some(([key])=>key===s)||['archive','concepts'].includes(s)?s:'request';
  if(selected)highlighted=selected;
  productionDepartment=productionDepartments.includes(department)?department:'Alles';
  query='';view='Overzicht';render();
  if(selected==='invoice'&&!centralLoading&&typeof CloudStorage!=='undefined'&&typeof CloudStorage.refreshAccessPlanning==='function'){
   void CloudStorage.refreshAccessPlanning().then(()=>{if(view==='Overzicht'&&selected==='invoice')render();})
    .catch(error=>toast(error.message||'Gereedgemelde planning ophalen mislukt.'));
  }
 }
 function openHome(){
  highlighted='new';
  openStage('overview');
 }
 function openRequest(line){
  const row=derive(db).find(row=>row.kind==='request'&&row.id===(line.dossierId||line.id));
  if(!row)return openHome();
  last=row.key;
  track(row.key,{drawer:false});
  openStage(row.stage);
 }
 function groupKey(r){return typeof OrderPlanning==='undefined'?'':OrderPlanning.groups(db).find(g=>String(g.number)===r.id)?.key;}
 function showOrder(r,mode){const groups=typeof OrderPlanning==='undefined'?[]:OrderPlanning.groups(db).filter(g=>String(g.number)===r.id);if(!groups.length){if(typeof OrderConversion!=='undefined'&&r.head)return OrderConversion.show(r.id);throw Error('Open de bestaande ordergegevens om de factuurstatus te controleren.');}if(groups.length>1){showModal('Kies werkroute',`<p>${esc(r.title)}</p><div class="actions">${groups.map(g=>`<button class="btn" data-al-group="${esc(g.key)}" data-al-mode="${mode}">${esc(g.route)}</button>`).join('')}</div>`,r.client);return;}runGroup(groups[0].key,mode);}
 function runGroup(key,mode){if(mode==='complete')return OrderPlanning.completionForm(key,selected==='planned'&&productionDepartment!=='Alles'?productionDepartment:'');if(mode==='details')return OrderPlanning.details(key);return OrderPlanning.open(key,{completeSchedule:mode==='scheduleProduction'});}
 function header(data,n){const h=(data.orderHeaders||[]).find(h=>String(h.orderNumber)===String(n));if(!h)throw Error('Deze oudere order heeft nog geen centrale orderkop. Neem de order eerst centraal over.');return h;}
 function applyInvoice(data,n,v,at=new Date().toISOString()){const h=header(data,n);if(h.billingWorkflow?.registeredInvoices?.length||(data.orders||[]).some(line=>numberOf(line)===String(n)&&line.repair))throw Error('Gebruik Gereedgemeld / te factureren om afzonderlijke regels te registreren.');const lines=(data.orders||[]).filter(l=>numberOf(l)===String(n)&&!cancelled(l)&&!zeroInvoice(l));if(!lines.length&&(data.orders||[]).some(l=>numberOf(l)===String(n)))throw Error('Geen regels voor de gewone factuur.');if(typeof OrderPO!=='undefined'&&OrderPO.state(h,(data.orders||[]).filter(l=>numberOf(l)===String(n)),data).missing)throw Error('Factureren geblokkeerd: het verplichte PO-nummer ontbreekt. Ook een geforceerde aflevering heft deze blokkade niet op.');const number=String(v.number||'').trim(),reference=String(v.yukiReference||'').trim();if(!validNumber(number))throw Error('Vul het werkelijke factuurnummer in.');if(v.booked&&!reference)throw Error('Vul de bevestigde Yuki-boekingsreferentie in.');h.billingWorkflow??={};const old=h.billingWorkflow.invoice||{};h.workflowHistory??=[];h.workflowHistory.push({action:'invoiceProcessingRecorded',number,sent:!!v.sent,booked:!!v.booked,yukiReference:v.booked?reference:'',at});h.billingWorkflow.invoice={...(typeof PrintPricing!=='undefined'?{pricingLines:old.number===number&&old.pricingLines?structuredClone(old.pricingLines):PrintPricing.linesSnapshot(lines)}:{}),number,createdAt:old.number===number?old.createdAt||old.recordedAt||at:at,sentAt:v.sent?(old.number===number&&old.sentAt||at):'',yukiBookedAt:v.booked?(old.number===number&&old.yukiReference===reference&&old.yukiBookedAt||at):'',yukiReference:v.booked?reference:'',note:String(v.note||'').trim(),recordedAt:at,source:'manual-confirmation'};if(old.number!==number||!v.sent||!v.booked||old.yukiReference!==reference)delete h.billingWorkflow.yukiFiat;h.invoiceNumber=number;h.status=confirmed(h.billingWorkflow.invoice)?'invoiced':'invoicePending';for(const l of lines){l.invoice=number;l.invoiceNumber=number;l.status=h.status;}return data;}
 const numberOf=number;
 function applyFiat(data,n,who,at=new Date().toISOString()){const h=header(data,n);if(typeof OrderPO!=='undefined'&&OrderPO.state(h,[],data).missing)throw Error('PO ontbreekt: factuurverwerking geblokkeerd.');if(!confirmed(h.billingWorkflow?.invoice))throw Error('Bevestig eerst de factuurmail en de Yuki-boeking met referentie.');if(!String(who||'').trim())throw Error('Vul de naam van de fiatteur in.');if(!h.billingWorkflow.yukiFiat){h.billingWorkflow.yukiFiat={at,by:String(who).trim()};h.workflowHistory??=[];h.workflowHistory.push({action:'yukiFiat',at,by:String(who).trim(),invoiceNumber:h.billingWorkflow.invoice.number,yukiReference:h.billingWorkflow.invoice.yukiReference});}return data;}
 function confirmationLines(row){
  return (row?.lines||[]).filter(line=>!line.commissionPayer&&!line.commission);
 }
 function confirmationWork(row){
  return confirmationLines(row).map(line=>(line.qty||1)+' × '+(line.subject||'')).join('\n');
 }
 function confirmationVat(row){
  const saved=row?.head?.billingWorkflow?.confirmation;
  if(saved?.sentAt)return saved.vatLabels||[];
  if(!row?.head||typeof CustomerVAT==='undefined')return [];
  const head=row.head;
  const current=CustomerVAT.resolve({...head,status:'calc'});
  const labels=confirmationLines(row).map(line=>{
   const snapshot=line.vatSnapshot||head.vatSnapshot;
   const snapshotRate=CustomerVAT.rate(snapshot?.rate),rate=snapshotRate??current.rate;
   if(rate===null)return '';
   const description=snapshotRate===null?current.rule?.description:
    snapshot.rule?.description||snapshot.vatText;
   return CustomerVAT.displayLabel(rate,description);
  });
  return [...new Set(labels.filter(Boolean))];
 }
 function applyConfirmation(data,n,v,at=new Date().toISOString()){const h=header(data,n);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v.to||'').trim())||!String(v.body||'').trim())throw Error('Vul ontvanger en tekst in.');if(v.sent&&!String(v.reference||'').trim())throw Error('Vul bij verzonden de verzendbevestiging of berichtreferentie in.');h.workflowHistory??=[];h.workflowHistory.push({action:'orderConfirmationRecorded',sent:!!v.sent,reference:v.sent?String(v.reference).trim():'',at});h.billingWorkflow??={};const row=derive(data,{groupReady:true}).find(r=>r.key==='order:'+n),delivery=fulfilment(row),vatLabels=confirmationVat(row);if(v.sent&&!delivery.complete)throw Error('Vul de verwachte leverdatum en het afleveradres eerst volledig in.');h.billingWorkflow.confirmation={to:String(v.to).trim(),subject:String(v.subject||'Opdrachtbevestiging '+(h.documentNumber||n)+' · Stunnenberg').trim(),baseBody:String(v.body).trim(),body:String(v.body).trim()+'\n\n'+delivery.text+'\n\n'+confirmationWork(row)+(typeof PrintPricing!=='undefined'?'\n\n'+PrintPricing.linesText(confirmationLines(row)):'')+(vatLabels.length?'\n\n'+vatLabels.join('\n'):''),vatLabels,pricingLines:typeof PrintPricing!=='undefined'?PrintPricing.linesSnapshot(confirmationLines(row)):[],fulfilment:delivery,sentAt:v.sent?h.billingWorkflow.confirmation?.sentAt||at:'',reference:v.sent?String(v.reference).trim():'',source:'manual-confirmation',updatedAt:at};return data;}
 function fulfilment(r){const dates=(r.tasks||[]).flatMap(p=>[p.date,p.purchaseExpectedDate]).filter(Boolean).sort(),date=r.head?.expectedDeliveryDate||dates.at(-1)||r.due||'',destinations=[];for(const p of r.tasks||[]){if(!p.purchaseDeliveryMode)continue;let text;if(p.purchaseDeliveryMode==='stunnenberg')text='Op te halen in Elst bij Stunnenberg, Einsteinweg 8, 6662 PW Elst (gld).';else if(p.purchaseDeliveryMode==='other')text='Aflevering: '+(p.purchaseOtherAddress||'adres nog invullen');else{text='Bij u afgeleverd: '+(p.purchaseDeliveryAddress?[p.purchaseDeliveryAddress.name,p.purchaseDeliveryAddress.street,[p.purchaseDeliveryAddress.postalCode,p.purchaseDeliveryAddress.city].filter(Boolean).join(' '),p.purchaseDeliveryAddress.country].filter(Boolean).join(', '):'afleveradres nog invullen');}if(!destinations.some(x=>x.text===text))destinations.push({text,item:p.purchaseItem||p.subject||''});}if(!destinations.length)destinations.push({text:'Op te halen in Elst bij Stunnenberg, Einsteinweg 8, 6662 PW Elst (gld).'});return {date,text:'Verwachte leverdatum: '+(DateFields.show(date)||'nog te bevestigen')+'\n'+destinations.map(x=>(destinations.length>1&&x.item?x.item+': ':'')+x.text).join('\n'),complete:!!date&&!destinations.some(x=>x.text.includes('nog invullen'))};}
 function poForm(r,action='order'){if(r.kind!=='order')throw Error('Vul de PO in bij de betreffende order.');const st=poState(r);showModal(action==='release'?'Afleveren / ophalen vrijgeven':'PO bewaken / order vrijgeven',`<form id="al-po-form" data-order="${esc(r.id)}" data-next="${esc(r.stage)}"><section class="box"><h3>${esc(r.title)}</h3><p>${esc(typeof CustomerNames==='undefined'?r.client:CustomerNames.name(r.head||r.lines[0]))} · order ${esc(r.head?.documentNumber||r.id)}</p><p>${st.missing?'PO vereist, nog niet ontvangen. Factureren blijft geblokkeerd.':'PO aanwezig of niet vereist.'}</p><label><span class="label">Ontvangen PO-nummer</span><input class="field" name="po" value="${esc(st.po||'')}" placeholder="Vul het ontvangen PO-nummer in"></label><label><span class="label">Reden voor forceren / vrijgave zonder PO</span><textarea class="field" name="reason" rows="2"></textarea></label><p class="subtext">Alleen Arnoud kan zonder PO forceren. Ordervrijgave en vrijgave voor aflevering zijn aparte beslissingen.</p></section><p class="op-save-error" data-al-error hidden role="alert"></p><div class="actions"><button class="btn primary" type="submit" name="operation" value="record" data-save-action>PO opslaan</button>${st.missing&&action!=='release'?'<button class="btn" type="submit" name="operation" value="forceOrder">Arnoud: order forceren</button>':''}${action==='release'?`<button class="btn" type="submit" name="operation" value="release">${st.missing?'Arnoud: aflevering forceren':'Aflevering vrijgeven'}</button>`:''}<button class="btn" type="button" data-action="close">Sluiten</button></div></form>`,r.client);}
 function invoiceForm(r){if(r.invoiceLine){
  if(!r.wholeOrderReady)return;
  if(r.key!=='order:'+r.id)r=find('order:'+r.id);
 }
 const i=r.invoice||{};showModal('Factuur afhandelen',`<form id="al-invoice-form" data-order="${esc(r.id)}"><section class="box"><h3>${esc(r.title)}</h3><p>${esc(typeof CustomerNames==='undefined'?r.client:CustomerNames.name(r.head||r.lines[0]))} · order ${esc(r.head?.documentNumber||r.id)} · ${money(r.total)}</p><section class="box"><h3>Orderregels bij deze bevestiging</h3><ul>${confirmationLines(r).map(line=>'<li>'+esc(line.qty||1)+' × '+esc(line.subject||'')+'</li>').join('')}</ul><h3>Artikelprijzen en kortingen</h3><p style="white-space:pre-line">${typeof PrintPricing!=='undefined'?esc(i.pricingLines?PrintPricing.snapshotText(i.pricingLines):PrintPricing.linesText(confirmationLines(r))):''}</p></section><p>Maak de factuur op met de juiste factuurgegevens, btw en nummering. Leg hieronder het werkelijke factuurnummer en de bevestigde verwerking vast.</p><p class="note">Dit formulier verstuurt geen factuur en boekt niets in Yuki. Automatische verwerking moet nog worden aangesloten.</p><div class="form-grid"><label><span class="label">Factuurnummer</span><input class="field" name="number" required value="${esc(i.number||'')}"></label><label><span class="label">Yuki-boekingsreferentie</span><input class="field" name="yukiReference" value="${esc(i.yukiReference||'')}"></label><label class="calc-check"><input type="checkbox" name="sent" ${i.sentAt?'checked':''}> Factuur naar klant verzonden — bevestigd</label><label class="calc-check"><input type="checkbox" name="booked" ${i.yukiBookedAt?'checked':''}> In Yuki geboekt — bevestigd</label><label class="wide"><span class="label">Notitie</span><textarea class="field" name="note">${esc(i.note||'')}</textarea></label></div></section><p class="op-save-error" data-al-error hidden role="alert"></p><div class="actions"><button class="btn primary" type="submit" data-save-action>Verwerking opslaan</button><button class="btn" type="button" data-action="close">Sluiten</button></div></form>`,r.client);}
 function confirmationForm(r){const vatLabels=confirmationVat(r),contact=typeof OrderAddresses==='undefined'?{name:r.head?.contactName,email:r.head?.contactEmail}:r.head?OrderAddresses.contact(r.head):{};const configured=typeof BillingSetup!=='undefined'?BillingSetup.latest(r.head).confirmation:null,recipient=configured||contact;const delivery=fulfilment(r),v=r.head?.billingWorkflow?.confirmation||{},to=v.sentAt?v.to:(configured?.email||v.to||recipient.email||''),body=(v.sentAt||!configured||v.to===to?v.baseBody||v.body:'')||'Beste '+(recipient.name||'klant')+',\n\nHierbij bevestigen wij uw opdracht voor: '+r.title+'.\n\nMet vriendelijke groet,\nStunnenberg';showModal('Opdrachtbevestiging',`<form id="al-confirmation-form" data-order="${esc(r.id)}" data-next="${esc(r.stage)}"><section class="box"><h3>Order ${esc(r.head?.documentNumber||r.id)} · ${esc(r.title)}</h3><p class="note">${MailRouting.notice||'Maak het Outlook-concept, verstuur het in Outlook en bevestig daarna de verzending.'}</p><label><span class="label">Aan</span><input class="field" type="email" required name="to" value="${esc(to)}"></label><label><span class="label">Onderwerp</span><input class="field" name="subject" required maxlength="300" value="${esc(v.subject||'Opdrachtbevestiging '+(r.head?.documentNumber||r.id)+' · Stunnenberg')}"></label><label><span class="label">E-mailtekst / toelichting</span><textarea class="field" name="body" rows="8" required>${esc(body)}</textarea></label><section class="box"><h3>Orderregels bij deze bevestiging</h3><ul>${confirmationLines(r).map(line=>'<li>'+esc(line.qty||1)+' × '+esc(line.subject||'')+'</li>').join('')}</ul><h3>Artikelprijzen en kortingen</h3><p style="white-space:pre-line">${typeof PrintPricing!=='undefined'?esc(v.sentAt&&v.pricingLines?PrintPricing.snapshotText(v.pricingLines):PrintPricing.linesText(confirmationLines(r))):''}</p>${vatLabels.map(label=>'<p>'+esc(label)+'</p>').join('')}<h3>Leverdatum en aflevering in de bevestiging</h3><p style="white-space:pre-line">${esc(delivery.text)}</p><footer><small>Stunnenberg<br>is een activiteit van<br><strong>DSE Communicatie bv</strong><br>Einsteinweg 8 · 6662 PW Elst (gld)</small></footer></section><label class="calc-check"><input type="checkbox" name="sent" ${v.sentAt?'checked':''}> Verzending bevestigd</label><label><span class="label">Verzendbevestiging / berichtreferentie</span><input class="field" name="reference" value="${esc(v.reference||'')}"></label></section><p class="op-save-error" data-al-error hidden role="alert"></p><p data-confirmation-status role="status"></p><div class="actions"><button class="btn primary" type="submit" value="mail">Outlook-concept maken</button><button class="btn" type="submit" value="save" data-save-action>Bewaren</button>${MailRouting.testRecipient?'':'<button class="btn" type="submit" value="sent">Verzending bevestigen</button>'}<button class="btn" type="button" data-action="close">Sluiten</button></div></form>`,r.client);}
 function confirmationDocument(row,confirmation){
  const number=esc(row.head.documentNumber||row.id);
  const lines=confirmationLines(row).map((line,index)=>{
   const amount=Number(line.price);
   return `<tr><td class="quote-line-number">${index+1}</td><td class="quote-description"><strong class="quote-line-title">${esc(line.subject||'')}</strong>
    <p>Aantal ${esc(line.qty||1)}</p></td><td class="quote-line-price">${Number.isFinite(amount)?money(amount):'—'}</td></tr>`;
  }).join('');
  return `<article><div class="quote-recipient"><strong>${esc(row.head.client||row.client)}</strong><br>${esc(confirmation.to)}</div>
   <p class="quote-date">${DateFields.show(new Date().toISOString().slice(0,10))}</p><h1 class="quote-number">Opdrachtbevestiging ${number}</h1>
   ${row.head.po?`<p class="quote-state">PO-nummer ${esc(row.head.po)}</p>`:''}
   <p class="quote-intro">${esc(confirmation.baseBody).replace(/\n/g,'<br>')}</p><h2 class="quote-project">${esc(row.title)}</h2>
   <table class="quote-items"><tbody>${lines}</tbody></table><section class="quote-amount-summary"><div><span>Totaal excl. btw</span><strong>${money(row.total)}</strong></div></section>
   <section class="quote-conditions"><p>${esc(confirmation.fulfilment.text).replace(/\n/g,'<br>')}</p>${confirmation.vatLabels.map(label=>`<p>${esc(label)}</p>`).join('')}</section>
   ${QuoteLetter.documentFooter()}</article>`;
 }
 async function saveConfirmation(form,operation){
  if(busy)return;
  busy=true;
  const buttons=[...form.querySelectorAll('button[type="submit"]')],error=form.querySelector('[data-al-error]'),status=form.querySelector('[data-confirmation-status]');
  for(const button of buttons)button.disabled=true;
  error.hidden=true;
  status.textContent='';
  try{
   const number=form.dataset.order,values=new FormData(form),row=find('order:'+number),draft=structuredClone(db);
   if(!row?.head?.central)throw Error('Neem de order eerst centraal over.');
   const sent=operation==='sent'||values.has('sent');
   const subject=String(values.get('subject')||'').trim();
   if(!subject||subject.length>300)throw Error('Controleer het onderwerp van de opdrachtbevestiging.');
   applyConfirmation(draft,number,{to:values.get('to'),body:values.get('body'),subject,sent,reference:values.get('reference')});
   const confirmation=header(draft,number).billingWorkflow.confirmation;
   if(MailRouting.testRecipient&&operation!=='mail'&&sent&&!row.head.billingWorkflow?.confirmation?.sentAt)throw Error(MailRouting.notice);
   let file;
   if(operation==='mail'){
    const html=`<!doctype html><html lang="nl"><body><p>${esc(confirmation.body).replace(/\n/g,'<br>')}</p></body></html>`;
    const fileName='Opdrachtbevestiging-'+String(row.head.documentNumber||number).replace(/[^a-zA-Z0-9-]/g,'-');
    file=await QuoteMailFile.prepareOrderConfirmation({to:confirmation.to,subject,html,documentHtml:confirmationDocument(row,confirmation),fileName});
    if(!form.isConnected)return;
   }
   if(!file||!MailRouting.testRecipient)await CloudStorage.saveOrderConfirmation(row.head.id,{...confirmation,sent});
   if(!form.isConnected)return;
   if(file){
    QuoteMailFile.download(file);
    status.textContent=MailRouting.notice||'Open het concept in Outlook. Klik hier na het versturen op Verzending bevestigen.';
   }else{
    closeModal();render();toast(sent?'Verzending van de opdrachtbevestiging bevestigd.':'Opdrachtbevestiging opgeslagen.');
   }
  }catch(reason){error.textContent=reason.message;error.hidden=false;}
  finally{for(const button of buttons)button.disabled=false;busy=false;}
 }
 function fiatForm(r){showModal('Yuki fiat',`<form id="al-fiat-form" data-order="${esc(r.id)}"><section class="box"><h3>Factuur ${esc(r.invoice.number)}</h3><p>${esc(typeof CustomerNames==='undefined'?r.client:CustomerNames.name(r.head||r.lines[0]))} · ${esc(r.title)}</p><p>Factuurmail bevestigd · Yuki-referentie ${esc(r.invoice.yukiReference)}</p><label><span class="label">Naam fiatteur</span><input class="field" name="who" required placeholder="Naam administratie / fiatteur"></label><p>Na fiat verdwijnt deze factuur uit de open actielijst. De registratie blijft onder Afgerond beschikbaar.</p></section><p class="op-save-error" data-al-error hidden role="alert"></p><div class="actions"><button class="btn primary" type="submit">Yuki fiat</button><button class="btn" type="button" data-action="close">Annuleren</button></div></form>`,r.client);}
 function applyQuoteAcceptance(data,key,acceptedBy,note,at=new Date().toISOString()){
  const quote=derive(data).find(row=>row.key===key);
  if(quote?.stage!=='waiting'&&quote?.stage!=='order')throw Error('Deze offerte wacht niet meer op fiat.');
  const name=String(acceptedBy||'').trim();
  if(!name||name.length>120||String(note||'').length>1000)throw Error('Vul de naam in van degene die akkoord heeft gegeven.');
  if(quote.stage==='waiting'){
   const acceptance={method:'email',name,note:String(note||'').trim(),at,source:'mail-return'};
   if(quote.head)quote.head.acceptance=acceptance;
   for(const line of quote.lines){
    line.status='approved';
    line.approvedAt=at;
    line.statusStartedAt=at;
    line.acceptance={...acceptance,version:line.version};
    (line.history??=[]).push('Akkoord per e-mail ontvangen van '+name+' · '+at);
   }
  }
  return quote.lines.map(line=>line.id);
 }
 function quoteAcceptanceForm(row){
  const test=isTestQuoteWaiting(row);
  showModal(test?'Testakkoord vastleggen':'Akkoord ontvangen',`<form id="al-quote-acceptance" data-key="${esc(row.key)}">
   <p><strong>${esc(row.reference)} · ${esc(row.title)}</strong></p>
   <p>${test?'Leg het testakkoord vast om de offerte naar Orders maken te verplaatsen.':'Leg het ontvangen akkoord per e-mail vast. De offerte gaat daarna naar Orders maken.'}</p>
   <label><span class="label">Akkoord gegeven door</span><input class="field" name="acceptedBy" required maxlength="120" value="${esc(row.head.contactName||'')}"></label>
   <label><span class="label">Opmerking of e-mailreferentie</span><textarea class="field" name="note" rows="2" maxlength="1000"></textarea></label>
   <p class="op-save-error" data-al-error hidden role="alert"></p>
   <div class="actions"><button type="submit" class="btn primary" data-save-action>${test?'Testakkoord opslaan':'Akkoord vastleggen'}</button>
    <button type="button" class="btn" data-action="close">Annuleren</button></div>
  </form>`,row.client);
 }
 async function saveQuoteAcceptance(form,name,note){
  const row=find(form.dataset.key);
  if(busy)return;
  busy=true;
  const button=form.querySelector('[type="submit"]'),box=form.querySelector('[data-al-error]');
  button.disabled=true;
  box.hidden=true;
  try{
   if(row?.stage!=='waiting')throw Error('De offerte wacht niet meer op fiat. Open Actielijsten opnieuw.');
   const test=isTestQuoteWaiting(row),expected=JSON.stringify({head:row.head,lines:row.lines});
   const verify=()=>{
    const active=find(form.dataset.key);
    if(!form.isConnected||active?.stage!=='waiting'||JSON.stringify({head:active.head,lines:active.lines})!==expected)
     throw Error('Open de actuele offerte opnieuw.');
   };
   await CloudStorage.acceptQuote(row.id,verify,{name:String(name||'').trim(),note:String(note||'').trim()});
   if(form.isConnected){
    closeModal();
    openStage('order');
    toast((test?'Testakkoord':'Akkoord')+' centraal opgeslagen. De offerte staat bij Orders maken.');
   }
  }catch(reason){
   box.textContent=reason.message;
   box.hidden=false;
  }finally{button.disabled=false;busy=false;}
 }
 function applyQuoteOutcome(data,key,outcome,at=new Date().toISOString()){
  if(!['Verloren','Vervallen'].includes(outcome))throw Error('Kies Verloren of Vervallen.');
  const quote=derive(data).find(row=>row.key===key);
  if(quote?.stage!=='waiting'){
   const stored=(data.requests||[]).filter(row=>'request:'+(row.dossierId||row.id)===key&&row.status==='declined'&&row.quoteOutcome===outcome);
   if(!quote&&stored.length)return stored.map(row=>row.id);
   throw Error('Deze offerte wacht niet meer op fiat.');
  }
  for(const line of quote.lines){
   line.status='declined';
   line.statusStartedAt=at;
   line.quoteOutcome=outcome;
   line.quoteOutcomeAt=at;
   (line.history??=[]).push('Offerte '+outcome.toLowerCase()+' gemeld');
  }
  return quote.lines.map(line=>line.id);
 }
 function archiveRequestForm(row){
  if(row.stage!=='request'||row.kind!=='request')return;
  showModal('Aanvraag verwijderen',`<form id="al-archive-request" data-key="${esc(row.key)}">
   <p><strong>${esc(row.reference)} · ${esc(row.title)}</strong></p>
   <p>Deze aanvraag met ${row.lines.length===1?'de calculatieregel':'alle '+row.lines.length+' calculatieregels'} verdwijnt uit de actielijst. Er blijft een centrale of lokale veiligheidskopie beschikbaar.</p>
   <p class="op-save-error" data-al-error hidden role="alert"></p>
   <div class="actions"><button class="btn" type="button" data-action="close">Annuleren</button>
    <button class="btn primary" type="submit">Aanvraag verwijderen</button></div>
  </form>`,row.client);
 }
 async function archiveRequest(form){
  if(busy)return;
  busy=true;
  const button=form.querySelector('[type="submit"]');
  const error=form.querySelector('[data-al-error]');
  button.disabled=true;
  error.hidden=true;
  try{
   const row=find(form.dataset.key);
   await CloudStorage.archiveRequest(row?.id,()=>{
    const current=find(form.dataset.key);
    if(!row||current?.kind!=='request'||current.stage!=='request')
     throw Error('Deze aanvraag staat niet meer bij Te calculeren aanvragen.');
    const lineIds=current.lines.map(line=>line.id);
    if(lineIds.length!==row.lines.length||row.lines.some(line=>!lineIds.includes(line.id)))
     throw Error('De aanvraag is intussen gewijzigd. Open de actuele aanvraag opnieuw.');
    return {group:db.dossiers?.includes(current.head)===true,lineIds};
   });
   if(form.isConnected)closeModal();
   render();
   toast('Aanvraag verwijderd uit de actielijst.');
  }catch(e){error.hidden=false;error.textContent=e.message;}
  finally{busy=false;button.disabled=false;}
 }
 function quoteOutcomeForm(row){
  showModal('Offerte afsluiten',`<form id="al-quote-outcome" data-key="${esc(row.key)}">
   <p>${esc(row.title)}</p>
   <label><span class="label">Uitkomst</span><select class="field" name="outcome" required>
    <option value="">Kies een uitkomst</option><option>Verloren</option><option>Vervallen</option>
   </select></label>
   <p class="op-save-error" data-al-error hidden role="alert"></p>
   <div class="actions"><button class="btn primary" type="submit" data-save-action>Opslaan</button>
    <button class="btn" type="button" data-action="close">Annuleren</button></div>
  </form>`,row.client);
 }
 function applyQuoteFollowUp(data,key,date){
  const quote=derive(data).find(row=>row.key===key&&row.stage==='waiting');
  if(!quote)throw Error('Deze offerte wacht niet meer op fiat.');
  if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||DateFields.iso(date)!==date))throw Error('Vul een geldige opvolgdatum in.');
  const dossier=(data.dossiers||[]).find(row=>row===quote.head);
  if(date)quote.head.quoteFollowUpOn=date;
  else delete quote.head.quoteFollowUpOn;
  return (dossier?'dossiers':'requests')+'|'+quote.head.id;
 }
 function quoteFollowUpForm(row){
  showModal('Offerte opvolgen',`<form id="al-quote-follow-up" data-key="${esc(row.key)}">
   <p>${esc(row.title)}</p><p>${followUpHelp}</p>
   <label><span class="label">Opvolgen op</span><input class="field" name="date" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj" value="${esc(DateFields.show(followUpDate(row)))}"></label>
   <p class="op-save-error" data-al-error hidden role="alert"></p>
   <div class="actions"><button class="btn primary" type="submit" value="save" data-save-action>Opvolgdatum opslaan</button>
    ${followUpDate(row)?'<button class="btn" type="submit" value="clear">Opvolgdatum wissen</button>':''}
    <button class="btn" type="button" data-action="close">Annuleren</button></div>
  </form>`,row.client);
 }
 function proofForm(row,value,lineId=''){
  const approved=value==='proef OK';
  const lines=approved?row.proofLines:row.studioLines;
  const choices=lineId?lines.filter(line=>line.id===lineId):lines;
  if(!choices.length)throw Error(approved?'Deze order heeft geen proef die op fiat wacht.':'Er is geen opmaakactiviteit om als verstuurd te registreren.');
  showModal(approved?'Proef OK vastleggen':'Proef verstuurd vastleggen',`<form id="al-proof-form" data-proof-order="${esc(row.id)}" data-proof-value="${value}">
   <p><strong>${esc(row.reference)} · ${esc(row.client)}</strong> · ${esc(row.title)}</p>
   <label><span class="label">Orderregel</span><select name="line" class="field" required>
    ${choices.length>1?'<option value="">Kies de bijbehorende orderregel</option>':''}
    ${choices.map(line=>`<option value="${esc(line.id)}">${esc(line.id)} · ${esc(line.subject||row.title)}</option>`).join('')}
   </select></label>
   <p class="op-save-error" data-al-error hidden role="alert"></p>
   <div class="actions"><button type="submit" class="btn primary" data-save-action>${approved?'Proef OK bevestigen':'Proef verstuurd bevestigen'}</button>
    <button type="button" class="btn" data-action="close">Annuleren</button></div>
  </form>`);
 }
 function applyProof(data,number,lineId,value){
  const row=derive(data).find(item=>item.key==='order:'+number);
  const lines=value==='proef OK'?row?.proofLines:row?.studioLines;
  if(!lines?.some(line=>line.id===lineId))throw Error('De proefstatus is inmiddels gewijzigd. Open de order opnieuw.');
  return OrderPlanning.recordProof(data,row.progress.get(lineId).proof.task,value);
 }
 async function persist(change,next,form){if(busy)return;busy=true;const f=form||document.querySelector('#al-invoice-form,#al-confirmation-form,#al-fiat-form,#al-po-form'),button=f?.querySelector('[type="submit"]');if(button)button.disabled=true;let local=false;try{const draft=structuredClone(db);const affected=change(draft);
 if(f?.id==='al-proof-form'&&typeof CloudStorage!=='undefined'&&typeof CloudStorage.snapshot==='function'){
  const managed=CloudStorage.snapshot(draft);
  if(!affected.every(id=>managed.has('plan|'+id)))throw Error('Neem de planning van deze order eerst centraal over.');
 }
 localStorage.setItem('dse-prototype-v1',JSON.stringify(typeof QuickCalculations==='undefined'?draft:QuickCalculations.persistentSnapshot(draft)));db=draft;local=true;if(typeof CloudStorage==='undefined')throw Error('Centrale opslag is niet aangesloten.');await CloudStorage.sync();if(typeof CloudStorage.snapshot==='function'&&f?.id==='al-quote-outcome'&&
 !affected.every(id=>CloudStorage.snapshot().has('requests|'+id)))throw Error('De offerte is nog niet centraal opgeslagen.');
 if(typeof CloudStorage.snapshot==='function'&&f?.id==='al-quote-follow-up'&&!CloudStorage.snapshot().has(affected))throw Error('De opvolgdatum is nog niet centraal opgeslagen.');
 if(typeof CloudStorage.snapshot==='function'&&f?.id==='al-proof-form'&&
  !affected.every(id=>CloudStorage.snapshot().has('plan|'+id)))throw Error('De proefstatus is nog niet centraal opgeslagen.');
 if(typeof CloudStorage.snapshot==='function'&&f?.dataset.order){const id='order:'+f.dataset.order;if(!CloudStorage.snapshot().has('orderHeaders|'+id))throw Error('Deze order is nog niet centraal overgenomen.');}const actual=next==='invoice'&&f?.dataset.order?derive(db).find(r=>r.key==='order:'+f.dataset.order)?.stage:next;closeModal();if(f?.id==='al-quote-follow-up')render();else if(f?.id==='al-proof-form')resumeOrder(f.dataset.proofOrder);else openStage(actual||next);toast('Verwerking centraal opgeslagen.');return true;}catch(e){const box=f?.querySelector('[data-al-error]');if(box){box.hidden=false;box.textContent=(local?'Lokaal bewaard; centrale opslag niet bevestigd. ':'')+e.message;}return false;}finally{busy=false;if(button)button.disabled=false;}}
 document.addEventListener('click',event=>{
  if(clientMode)return;
  const group=event.target.closest?.('tbody[data-al-quote-key]');
  if(!group?.dataset.alQuoteKey)return;
  last=group.dataset.alQuoteKey;
  track(last,{drawer:false});
  const previous=group.closest('table').querySelector('tbody.al-current-quote');
  if(previous===group)return;
  previous?.classList.remove('al-current-quote');
  previous?.removeAttribute('aria-current');
  group.classList.add('al-current-quote');
  group.setAttribute('aria-current','true');
 },true);
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-al-progress-step]');
  if(clientMode||!button)return;
  const row=progressRecord();
  if(!row)return;
  const panel=button.closest('.al-progress');
  const message=panel.querySelector('.al-progress-step-detail');
  const step=Number(button.dataset.alProgressStep);
  const active=progressIndex(row);
  const name=progressSteps[step];
  if(step===2&&row.kind==='request')return DossierWorkflow.viewQuote(row.id);

  if(step===4&&row.kind==='order'&&row.head&&typeof OrderConversion!=='undefined')return OrderConversion.show(row.id,{editable:true});
  if(step===5&&row.kind==='order'&&step<active&&!cancelled(row.head))return showOrder(row,'plan');
  message.textContent=name+(step===active?' · huidige stap':' · afgerond');
  message.hidden=false;
 });
 document.addEventListener('click',async e=>{const b=e.target.closest?.('[data-al-stage],[data-al-action],[data-al-group],[data-al-new],[data-al-dismiss-concept],[data-al-undo-concept],[data-al-test-orders],[data-al-test-order],[data-al-refresh]');if(!b||clientMode)return;
 if(b.hasAttribute?.('data-al-refresh')){
  void refreshCentral();
  render();
  return;
 }
 if(b.hasAttribute?.('data-al-test-orders')&&selected==='schedule'){
  showTestOrders=!showTestOrders;
  render();
  document.querySelector('[data-al-test-orders]')?.focus?.();
  return;
 }
 if(b.dataset.alTestOrder&&selected==='schedule'&&showTestOrders&&testOrdersAvailable()){
  last='order:'+b.dataset.alTestOrder;
  return OrderPlanning.openTest(b.dataset.alTestOrder);
 }
 if(b.dataset.alDismissConcept)return setConceptVisibility(b.dataset.alDismissConcept,true);
 if(b.hasAttribute?.('data-al-undo-concept'))return setConceptVisibility(lastDismissedConcept,false);
 if(b.hasAttribute?.('data-al-new')){
  highlighted='new';
  for(const tile of document.querySelectorAll?.('.al-tiles [data-al-current]')||[])tile.dataset.alCurrent=String(tile===b);
  return;
 }
 e.preventDefault();if(b.dataset.alStage){
 const previous=selected;
 if(b.dataset.alDepartment&&productionDepartments.includes(b.dataset.alDepartment)){
  productionDepartment=b.dataset.alDepartment;
  render();
  document.querySelector(`[data-al-department="${productionDepartment}"]`)?.focus?.();
  return;
 }
 if(b.dataset.alStage!==selected||view!=='Overzicht'||b.classList?.contains('al-invoice-flag'))openStage(b.dataset.alStage);
 const target=selected?'#al-worklist-title':`.al-overview [data-al-stage="${previous}"]`;
 const destination=document.querySelector?.(target);
 destination?.focus?.({preventScroll:!!selected});
 if(selected)destination?.scrollIntoView?.({block:'nearest'});
 return;
}if(b.dataset.alGroup)return runGroup(b.dataset.alGroup,b.dataset.alMode);const r=find(b.dataset.alKey);if(!r)return;last=r.key;if(b.closest('.al-progress'))drawerTracking=true;else track(r.key);try{const action=b.dataset.alAction;if(action==='prepareInvoice')return await InvoicePreparation.openForDossier(()=>invoiceProgressRows(r),b);if(action==='archiveRequest')return archiveRequestForm(r);if(action==='request')return r.head.id&&typeof Dossiers!=='undefined'&&Dossiers.get(r.id)?Dossiers.open(r.id):openDetail(r.lines[0].id);if(action==='calculation'&&r.head.quickIntake)return Dossiers.open(r.id);if(action==='calculation'){
 const line=r.lines.find(line=>['new','calc','question'].includes(line.status)||line.status==='ready'&&!quoteLineReady(line))||r.lines[0];
 return openDetail(line.id,'calculatie',true);
 }if(action==='quote')return DossierWorkflow.viewQuote(r.id);if(action==='quoteClipboard')return showModal('Regel naar klembord',CalculationClipboard.quoteActions(r.lines),esc(r.title));if(action==='quoteAcceptance')return quoteAcceptanceForm(r);if(action==='quoteOutcome')return quoteOutcomeForm(r);if(action==='quoteFollowUp')return quoteFollowUpForm(r);if(action==='quoteMail')return await QuoteDelivery.open(r.id);if(action==='directOrder')return OrderConversion.preview(r.id,{direct:true});if(action==='convert'||action==='convertWithoutProjects')return OrderConversion.preview(r.id,{projects:action==='convert'});if(action==='registeredInvoices')return OrderConversion.show(r.id,{editable:true});if(action==='proofOk'||action==='proofSent')return proofForm(r,action==='proofOk'?'proef OK':'in proef');if(['plan','scheduleProduction','complete','details'].includes(action))return showOrder(r,action);if(action==='po')return poForm(r);if(action==='release')return poForm(r,'release');if(action==='confirmation')return confirmationForm(r);if(action==='invoiceIssue'&&typeof PlanCompletion!=='undefined')return PlanCompletion.openInvoiceNotice(r.tasks[0].id);if(action==='planningDetails')return typeof OrderOverview==='undefined'?showOrder(r,'details'):OrderOverview.open((r.tasks.find(isMontageWork)||r.tasks[0]).id);if(action==='invoice'&&r.head?.billingWorkflow?.registeredInvoices?.length)return OrderConversion.show(r.id,{editable:true});if(action==='invoice')return invoiceForm(r);if(action==='fiat')return fiatForm(r);}catch(err){toast(err.message);}});
 document.addEventListener('input',e=>{
  if(e.target.id!=='al-search'||clientMode)return;
  query=e.target.value;
  const box=document.querySelector('#al-results');
  if(!box)return;
  const all=derive(db),stage=productionView()?'planned':selected;
  const production=stage==='planned'?productionGroups(db,all):[];
  const selection=listSelection(all,stage,production);
  const count=document.querySelector(`[data-al-count="${stage}"]`);
  if(count)count.textContent=listCount(stage,selection);
  if(stage==='planned')for(const department of productionDepartments){
   const counter=document.querySelector(`[data-al-department="${department}"] strong`);
   if(counter)counter.textContent=departmentCount(production,department);
  }
  box.innerHTML=list(all,stage,selection);
 });
 document.addEventListener('change',e=>{
  if(clientMode||!e.target.hasAttribute?.('data-al-show-inactive'))return;
  showInactive=e.target.checked;
  render();
  document.querySelector('[data-al-show-inactive]')?.focus?.();
 });
 document.addEventListener('submit',e=>{const f=e.target;if(f.id==='al-archive-request'){e.preventDefault();if(!clientMode)return archiveRequest(f);return;}if(!['al-invoice-form','al-confirmation-form','al-fiat-form','al-po-form','al-quote-outcome','al-quote-follow-up','al-quote-acceptance','al-proof-form'].includes(f.id))return;e.preventDefault();if(clientMode)return;const v=new FormData(f),n=f.dataset.order;if(f.id==='al-proof-form')return persist(d=>applyProof(d,f.dataset.proofOrder,v.get('line'),f.dataset.proofValue),'proof',f);if(f.id==='al-quote-follow-up')return persist(d=>applyQuoteFollowUp(d,f.dataset.key,e.submitter?.value==='clear'?'':DateFields.iso(v.get('date'))||''),'waiting',f);if(f.id==='al-quote-acceptance')return saveQuoteAcceptance(f,v.get('acceptedBy'),v.get('note'));if(f.id==='al-quote-outcome')return persist(d=>applyQuoteOutcome(d,f.dataset.key,v.get('outcome')),'waiting',f);if(f.id==='al-po-form')return persist(d=>{const op=e.submitter?.value||'record';if(op==='record'&&!OrderPO.present(v.get('po')))throw Error('Vul het ontvangen PO-nummer in.');return OrderPO.apply(d,n,{po:v.get('po'),reason:v.get('reason'),action:op});},f.dataset.next||'order');if(f.id==='al-invoice-form')return persist(d=>applyInvoice(d,n,{number:v.get('number'),sent:v.has('sent'),booked:v.has('booked'),yukiReference:v.get('yukiReference'),note:v.get('note')}),'invoice');if(f.id==='al-confirmation-form')return saveConfirmation(f,e.submitter?.value);return persist(d=>applyFiat(d,n,v.get('who')),'fiat');});
 function invoiceQueueReason(data,task){
  const {number:id,line,header,tasks}=OrderPlanning.planLine(data,task);
  const queued=derive(data).some(row=>row.stage==='invoice'&&row.id===id&&
   (row.tasks.some(item=>String(item.id)===String(task.id))||(line&&row.lines.some(item=>item.id===line.id))));
  if(queued)return '';
  if(line?.repair&&zeroInvoice(line))return 'De herstelregel is afgemeld als 0-factuur.';
  if(cancelled(header)||cancelled(line))return 'De order of orderregel is geannuleerd.';
  if(isInvoiced(task)||(line&&isInvoiced(line))||!line?.repair&&(invoiceNumber(header,[])||header?.status==='invoiced'))return 'Er is al een factuur geregistreerd.';
  if(!isMontageWork(task))return 'Deze activiteit is geen factureerbare montagewerkzaamheid.';
  const open=tasks.filter(item=>isMontageWork(item)&&!item.done);
  if(open.some(item=>item.continuedFrom))return 'Er staan nog ingeplande resturen voor deze orderregel open.';
  if(open.length)return 'Er staan nog montagewerkzaamheden voor deze orderregel open.';
  if(!line&&(data.requests||[]).some(request=>String(request.id)===String(task.sourceLineId||task.order)))return 'De regel is nog een aanvraag. Zet die eerst om naar een order.';
  if(!task.order&&!task.sourceLineId)return 'Er ontbreekt een orderregelnummer in de planning.';
  return 'De afgemelde regel kon niet worden teruggevonden in de facturatiewachtrij. Controleer de koppeling met de orderregel.';
 }
 function invoicePreparationIssue(data,task){
  const reason=invoiceQueueReason(data,task);
  if(reason)return {reason,inQueue:false};
  const {line,header}=OrderPlanning.planLine(data,task);
  if(!header?.central)return {
   reason:'De centrale orderkop ontbreekt. Neem de bestaande order eerst centraal over voordat je de factuur voorbereidt.',
   inQueue:true,action:'details'
  };
  if(typeof OrderPO!=='undefined'&&OrderPO.state(header,line?[line]:[],data).missing)return {
   reason:'Het verplichte PO-nummer ontbreekt. Vul het ontvangen PO-nummer in om verder te kunnen met factureren.',
   inQueue:true,action:'po'
  };
  return null;
 }
 function invoiceFlag(){
  if(clientMode||view==='Overzicht'&&centralLoading)return '';
  const count=invoiceCount(matchingRows(derive(db),'invoice',''));
  const label=count+' '+(count===1?'order':'orders')+' te factureren';
  return `<button type="button" class="al-invoice-flag${count?'':' is-empty'}" data-al-stage="invoice" aria-label="${label}">
   <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 21V4m0 1c5-4 9 4 15 0v10c-6 4-10-4-15 0"/></svg>
   <span>Te factureren</span><strong>${count}</strong>
  </button>`;
 }
 function resume(stage,key,department){last=key;track(key,{drawer:false});openStage(stage,department);}
 function resumeOrder(number){
  const key='order:'+number;
  resume(find(key)?.stage||'schedule',key);
 }
 async function openProductionOrderFromLink(){
  const match=typeof window==='undefined'?null:(window.location?.hash||'').match(/^#productie-(\d{1,15})$/);
  if(clientMode||!match||typeof CloudStorage==='undefined')return;
  productionLinkPending=true;
  try{
   await CloudStorage.refreshOrderProduction(match[1]);
   const order=find('order:'+match[1]);
   if(!order)throw Error('De productie van deze order staat niet meer open.');
   resumeOrder(match[1]);
   if(order.stage==='planned'){
    query=match[1];
    render();
   }
   document.querySelector('#al-worklist-title')?.scrollIntoView?.({block:'nearest'});
   if(['planned','schedule','proof'].includes(order.stage)&&order.tasks.some(task=>!task.done&&!cancelled(task))){
    showOrder(order,'complete');
   }
  }catch(error){toast(error.message);}
  finally{productionLinkPending=false;}
 }
 if(typeof window!=='undefined'){
  window.addEventListener?.('hashchange',openProductionOrderFromLink);
  if(window.location?.hash?.startsWith('#productie-'))queueMicrotask(openProductionOrderFromLink);
 }
 function spokenProof({number,customer='',lineId=''}){
  const row=find('order:'+number);
  if(!row)throw Error('Order '+number+' staat niet tussen de actieve orders.');
  if(customer){
   const normalize=value=>String(value||'').normalize('NFD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^a-z0-9]/g,'');
   const name=normalize(customer);
   const names=[row.client,typeof CustomerNames==='undefined'?'':CustomerNames.name(row.head||row.lines[0])].map(normalize);
   if(!name||!names.some(value=>value.startsWith(name)))throw Error('De genoemde klant hoort niet bij order '+number+'.');
  }
  if(!row.proofLines?.some(line=>!lineId||line.id===lineId))throw Error('Bij deze orderregel staat geen proef open voor fiat.');
  return row;
 }
 return {trackRequest,trackOrder,trackPlanning,drawerProgress,refreshProgress,closeProgress,releaseButton,openRelease,invoicePreparationIssue,invoiceQueueReason,invoiceFlag,orderedRows,applyQuoteFollowUp,sortDate,stages,since,sinceText,poState,fulfilment,openPO:n=>{const r=find('order:'+n);if(r)poForm(r);},resume,resumeOrder,spokenProof,openSpokenProof:intent=>proofForm(spokenProof(intent),'proef OK',intent.lineId),applyProof,openConfirmation:n=>{const r=find('order:'+n);if(r)confirmationForm(r);},derive,combinedOrders,page,refreshCentral,openStage,openHome,openRequest,applyQuoteAcceptance,applyQuoteOutcome,applyInvoice,applyFiat,applyConfirmation,confirmed,find,persist};
})();
if(typeof clientMode!=='undefined'&&!clientMode)render();
