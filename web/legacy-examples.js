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

 function clean(data){
  if(!enabled)return data;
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
