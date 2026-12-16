const archiveUrl='https://archive.invalid/';
const statuses=new Set(['factuur','invoiced','gefactureerd','0-factuur','nulfactuur','zeroinvoice']);
const cancelled=new Set(['vervallen','geannuleerd','verwijderd','cancelled','canceled','deleted','verloren']);
const text=value=>String(value??'').trim();
const orderText=value=>text(value).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const status=value=>text(value).toLowerCase();
const hasInvoice=value=>/^[1-9]\d*$/.test(text(value));

function purchaseOrder(header){
 const own=text(header.po);
 if(own&&!/^(?:0|—|-)$/u.test(own))return own;
 const matches=[...text(header.reference).matchAll(/\bPO\s*(?:[- ]?(?:nummer|nr\.?)\s*)?[:#=]?\s*(\d{4,})\b/gi)];
 const unique=[...new Set(matches.map(match=>match[1]))];
 return unique.length===1?unique[0]:'';
}

export function resolveAccessInvoiceSource(task,groups,billing,layoutRates={},layoutHours={},orderContacts={}){
 const id=text(task.orderregelid);
 const key=text(task.accessArchiveKey);
 const group=groups.get(key);
 if(!id||task.sourceLineId!==key+':orderregel:'+id||!group||group.missingHead
    ||group.number!==text(task.orderNumber)||group.customerNumber!==Number(task.customerNumber)){
  return {state:'unmatched',message:'Controleer de koppeling met de orderkop en orderregel in MDB 102.'};
 }
 const line=group.lines.find(entry=>String(entry.order?.sourceOrderregelId)===id)?.order;
 const header=group.sources[0];
 if(!line||!header||line.sourceOrderId!==group.orderId||
    line.sourceOrderNumber!=='0'&&line.sourceOrderNumber!==group.number){
  return {state:'unmatched',message:'Controleer de koppeling met de orderkop en orderregel in MDB 102.'};
 }
 if(hasInvoice(line.invoice)||statuses.has(status(line.status))||statuses.has(status(header.status))){
  return {state:'invoiced'};
 }
 if(cancelled.has(status(line.status))||cancelled.has(status(header.status)))return {state:'cancelled'};
 if(hasInvoice(header.invoice)&&!group.lines.some(entry=>String(entry.order?.invoice)===String(header.invoice))){
  return {state:'unmatched',message:'Controleer aan welke regel het bestaande Access-factuurnummer is gekoppeld.'};
 }

 const [invoiceId,vatCode,vatPercentage,waitingForPO]=billing[key]||[];
 const subject=orderText(line.subject);
 const fixedService=Number(line.qty)===0&&/^(opmaak|dtp)\b/i.test(subject)&&/\bprijs\s+dtp\b/i.test(subject);
 const quantity=Number(line.qty)>0?Number(line.qty):fixedService?1:null;
 const override=task.accessInvoiceHourlyRateCents;
 const hourlyRateCents=Number.isSafeInteger(override)&&override>0&&override<=100000?
  override:layoutRates[task.sourceLineId]??null;
 const hoursHundredths=layoutHours[task.sourceLineId];
 const calculatedLayoutHours=Number.isSafeInteger(hoursHundredths)&&hoursHundredths>0&&hoursHundredths<=100000?
  hoursHundredths/100:null;
 return {state:'linked',source:{
  planId:task.id,archiveKey:key,sourceOrderId:group.orderId,sourceLineId:line.sourceOrderregelId,
  orderNumber:group.number,customerNumber:group.customerNumber,client:group.client,title:orderText(group.description),
  subject,route:group.route,price:Number.isFinite(line.price)&&line.price>0?line.price:null,quantity,
  billingUnit:fixedService?'DTP-opdracht':'',hourlyRateCents,calculatedLayoutHours,
  sourceOplage:line.qty,po:purchaseOrder(header),customerReference:text(header.reference),orderContact:text(orderContacts[key]),poRequired:waitingForPO===true,
  invoiceId:invoiceId||'',vatCode:vatCode||'',vatPercentage:vatPercentage??null,
  previousInvoices:[...new Set(group.lines.map(entry=>entry.order?.invoice).filter(hasInvoice).map(String))]
 }};
}

export function createAccessInvoiceLookup(orderArchive,findOrders){
 let billingIndex;
 async function loadBilling(token){
  const response=await orderArchive('billing',new Request(archiveUrl),token);
  if(!response.ok)throw Error('Access-factuurgegevens ophalen mislukt.');
  const result=await response.json();
  if(result.source!=='MDB 102'||!result.records)throw Error('Ongeldige Access-factuurgegevens.');
  return result;
 }
 function billing(token){
  if(!billingIndex){
   billingIndex=loadBilling(token).catch(error=>{billingIndex=null;throw error;});
  }
  return billingIndex;
 }
 async function forTasks(tasks,token){
  if(!tasks.length)return [];
  const [orders,metadata]=await Promise.all([findOrders(tasks.map(task=>task.accessArchiveKey),token),billing(token)]);
  return tasks.map(task=>{
   const result=resolveAccessInvoiceSource(task,orders,metadata.records,metadata.layoutRates,metadata.layoutHours,metadata.orderContacts);
   const edit=orders.get(task.accessArchiveKey)?.accessEdit;
   if(result.source&&edit)Object.assign(result.source,{po:edit.po,title:edit.description,customerReference:edit.customerReference});
   return result;
  });
 }
 async function lookupAccessInvoice(task,token){
  return (await forTasks([task],token))[0];
 }
 lookupAccessInvoice.forTasks=forTasks;
 return lookupAccessInvoice;
}
