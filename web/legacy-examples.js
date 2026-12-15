// Retire the original prototype fixtures in the live workspace.
const LegacyExamples=(()=>{
 const enabled=document.documentElement?.dataset?.workspace==='live';
 const requestTitles=new Map([
  ['A-1042','Gevelbeeld nieuwe vestiging'],
  ['A-1044','Uitnodigingskaarten winterevent'],
  ['A-1045','Noviteitenbordjes winkelpresentatie'],
  ['A-1046','Productbrochures voorjaar'],
  ['A-1047','Belettering Volkswagen Transporter'],
  ['A-1048','Showroomstickers najaarscollectie'],
  ['A-1049','Bedrukking zonweringdoek — demonstratie'],
  ['A-1050','Volants met transfers — demonstratie']
 ]);
 const orderTitles=new Map([
  ['526738-2','Stickers showroommeubels'],
  ['526731-2','Winkelpresentatie panelen'],
  ['526705-1','Folders productintroductie']
 ]);
 const archivedRequest=record=>requestTitles.has(record.id)&&requestTitles.get(record.id)===record.subject&&
  !record.dossierId&&!record.orderNumber&&!record.calculationSavedAt&&!record.emailSentAt&&
  !record.quickIntake&&!record.acceptance&&!record.customerChanges?.length;
 const demoPlanOrders=new Set(['526738-2','526705-1','526731-2','526749-1','526750-1','526751-1','526752-1','526753-1','526754-1','526755-1','526756-1','526757-1','526758-1','526759-1','526760-1']);
 const knownPlanMemo='Voorbeeldgegevens voor de planning. Geen echte opdracht.';

 const accessBaselineBackup='st-before-access-baseline-v1';
 const baselineApplied='st-access-baseline-applied-v1';
 const cutover=Date.parse('2026-12-13T20:08:00.864803Z');
 const fromAccess=record=>Boolean(record.accessArchiveKey||record.accessSourceLineId||record.accessImportRunId||
  String(record.sourceLineId||record.id||'').startsWith('access:'));
 const startedAfterImport=record=>[record.createdAt,record.quickCreatedAt,record.quickIntake?.enteredAt]
  .some(date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(date)&&Date.parse(date)>=cutover);
 const keepWork=record=>!record.retiredBeforeAccess&&!record.retiredDemo&&(fromAccess(record)||startedAfterImport(record));
 function beginAccessWorkspace(data){
  try{
   if(localStorage.getItem(baselineApplied))return data;
   let tracked={};
   try{tracked=JSON.parse(localStorage.getItem('st-central-storage-v1')||'null')?.entries||{};}catch{}
   const keep=(kind,row)=>keepWork(row)||!row.retiredBeforeAccess&&!row.retiredDemo&&Boolean(tracked[kind+'|'+row.id]||row.central);
   const dossiersById=new Map((data.dossiers||[]).map(dossier=>[dossier.id,dossier]));
   const requests=(data.requests||[]).filter(row=>keep('requests',row)||dossiersById.has(row.dossierId)&&keep('dossiers',dossiersById.get(row.dossierId)));
   const usedDossiers=new Set(requests.map(row=>row.dossierId));
   const dossiers=(data.dossiers||[]).filter(row=>keep('dossiers',row)||usedDossiers.has(row.id));
   const orderHeaders=(data.orderHeaders||[]).filter(row=>keep('orderHeaders',row));
   const numbers=new Set(orderHeaders.map(row=>String(row.orderNumber)));
   const orders=(data.orders||[]).filter(row=>keep('orders',row)||numbers.has(String(row.orderNumber)));
   for(const order of orders)numbers.add(String(order.orderNumber||String(order.id).split('-')[0]));
   const linkedLines=new Set([...requests,...orders].map(row=>String(row.id)));
   const plan=(data.plan||[]).filter(row=>keep('plan',row)||linkedLines.has(String(row.sourceLineId||row.order)));
   const orderPlanningSettings=Object.fromEntries(Object.entries(data.orderPlanningSettings||{})
    .filter(([id])=>tracked['orderPlanningSettings|'+id]||numbers.has(id.slice(id.indexOf(':')+1))));
   const next={...data,dossiers,requests,orderHeaders,orders,plan,orderPlanningSettings};
   if(['dossiers','requests','orderHeaders','orders','plan'].some(kind=>(data[kind]||[]).length!==next[kind].length)||
     Object.keys(data.orderPlanningSettings||{}).length!==Object.keys(orderPlanningSettings).length){
    if(!localStorage.getItem(accessBaselineBackup))localStorage.setItem(accessBaselineBackup,JSON.stringify(data));
    const retainedPlan=new Set(plan.map(row=>String(row.id)));
    if(data.planTimer&&!retainedPlan.has(String(data.planTimer.id)))next.planTimer=null;
    if(data.mobileReports)next.mobileReports=Object.fromEntries(Object.entries(data.mobileReports)
     .filter(([,report])=>retainedPlan.has(String(report.planId))));
    localStorage.setItem('dse-prototype-v1',JSON.stringify(next));
   }
   localStorage.setItem(baselineApplied,'1');
   return next;
  }catch{return data;}
 }
 function clean(data){
  if(!enabled)return data;
  data=beginAccessWorkspace(data);
  const linked=new Set([...(data.orders||[]).map(order=>order.sourceRequestId),...(data.orderHeaders||[]).flatMap(header=>header.sourceRequestIds||[]),...(data.plan||[]).filter(item=>item.central).map(item=>item.sourceLineId)]);
  const requests=(data.requests||[]).filter(record=>!archivedRequest(record)||linked.has(record.id));
  const centralOrderNumbers=new Set((data.orderHeaders||[]).map(header=>String(header.orderNumber)));
  const orders=(data.orders||[]).filter(order=>order.central||order.sourceRequestId||centralOrderNumbers.has(String(order.orderNumber||order.id).split('-')[0])||orderTitles.get(order.id)!==order.subject);
  const plan=(data.plan||[]).filter(item=>item.central||centralOrderNumbers.has(String(item.orderNumber||item.orderId||item.order).split('-')[0])||item.memo!==knownPlanMemo||!demoPlanOrders.has(String(item.order)));
  if(requests.length===(data.requests||[]).length&&orders.length===(data.orders||[]).length&&plan.length===(data.plan||[]).length)return data;
  const keptPlanIds=new Set(plan.map(item=>String(item.id)));
  const removedPlanIds=new Set((data.plan||[]).filter(item=>!keptPlanIds.has(String(item.id))).map(item=>String(item.id)));
  const cleaned={...data,requests,orders,plan};
  if(removedPlanIds.has(String(data.planTimer?.id)))cleaned.planTimer=null;
  if(data.mobileReports)cleaned.mobileReports=Object.fromEntries(Object.entries(data.mobileReports).filter(([,report])=>!removedPlanIds.has(String(report.planId))));
  try{
   const backupKey='dse-retired-examples-backup-v1';
   if(!localStorage.getItem(backupKey))localStorage.setItem(backupKey,JSON.stringify(data));
   localStorage.setItem('dse-prototype-v1',JSON.stringify(cleaned));
  }catch{return data;}
  return cleaned;
 }

 return {enabled,clean,archivedRequest,requestFloor:1050};
})();
