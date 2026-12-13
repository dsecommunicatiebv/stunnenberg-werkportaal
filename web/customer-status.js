// Customer-facing business phases derived from saved work and fulfilment records.
const CustomerStatus=(()=>{
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 function label(record,data={},day=today()){
  const r=record||{},orders=data.orders||[],heads=data.orderHeaders||[];
  const order=orders.find(o=>o.sourceRequestId===r.id)||r;
  const number=String(order.orderNumber||r.orderNumber||'');
  const head=heads.find(h=>String(h.orderNumber)===number);
  const isOrder=!!number||['ordered','planned','inProduction','production','shipped','invoiced'].includes(order.status)||!!order.convertedAt||orders.includes(r);
  if(!isOrder)return r.status==='approved'?'Offerte gefiatteerd':r.status==='sent'?'Offerte wacht op fiat':r.status==='ready'?'Offerte':'Aanvraag';
  if(order.invoiceNumber||order.factuurnummer||head?.invoiceNumber||head?.billingWorkflow?.invoice?.number||order.status==='invoiced'||head?.status==='invoiced')return 'Gefactureerd';
  if(order.shippedAt||order.dispatchedAt||head?.shippedAt||order.shipping?.sentAt||order.status==='shipped'||head?.status==='shipped')return 'Verzonden';
  if(order.productionDone||head?.productionDone||['productionDone','readyToShip','completed'].includes(order.status))return 'Gereed / verzendklaar';
  const tasks=(data.plan||[]).filter(p=>!p.parked&&(p.sourceLineId===order.id||p.sourceRequestId===r.id||number&&String(p.orderNumber||'')===number));
  const production=tasks.filter(p=>p.workCode!=='design'&&!/^opmaak|^ontwerp/i.test(p.action||''));
  if(order.productionStartedAt||head?.productionStartedAt||['inProduction','production'].includes(order.status)||production.some(p=>p.startedAt||Number(p.worked)>0))return 'In productie';
  const dates=[order.productionDate,...production.map(p=>p.date)].filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')).sort();
  if(dates.length)return dates[0]<day?'In productie':'Order gepland';
  return tasks.some(p=>p.date)?'Order gepland':'Order wacht op planning';
 }
 return {label};
})();
