const InvoicePreparation=(()=>{
 const selected=new Set();
 const bcc='administratie@stunnenberg.nl';
 const attachments=[
  {name:'Leveringsvoorwaarden',path:'assets/documents/Stunnenberg_leveringsvoorwaarden.pdf'},
  {name:'Tips & tricks',path:'assets/documents/TT_Stunnenberg_beletteringen.pdf'}
 ];
 const str=v=>String(v??'').trim();
 const completeAddress=address=>['name','street','postalCode','city','country'].every(key=>str(address[key]));
 const email=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
 const formatMoney=cents=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(cents/100);
 const euro=v=>str(v)===''||!Number.isFinite(Number(v))?null:Math.round(Number(v)*100);
 function group(rows){
  const orders=new Map();
  for(const row of rows){
   if(!orders.has(row.id))orders.set(row.id,[]);
   orders.get(row.id).push(row);
  }
  return orders;
 }
 const unique=values=>[...new Set(values)];
 const invoiceLabel='Nummerreeks nog te koppelen';

 const billable=line=>!['zeroinvoice','0-factuur','nulfactuur'].includes(str(line.status).toLowerCase());
 function lineAmount(line){
  return euro(line.price??line.printResult?.final);
 }

 function selectionFrom(rows){
  return rows.filter(r=>selected.has(r.key)&&selectable(r));
 }

 const payer=(row,line=row.lines[0])=>line.commissionPayer||(typeof BillingSetup==='undefined'?null:BillingSetup.payer(row.head,line));
 function payerGroup(row){
  const target=payer(row);
  return (row.commission?'provisie:':row.accessBilling?'access-factuur:':'factuur:')+(target?BillingSetup.payerKey(target):Number(row.head?.customerNumber));
 }
 function previewable(row){
  return !row.planningOnly&&(row.head?.central===true||row.accessBilling===true)&&row.lines.some(billable);
 }
 function selectable(row){
  return previewable(row)&&(payer(row)&&!payer(row).default||!ActionLists.poState(row).missing);
 }

 function selectionMessage(rows){
  const n=selectionFrom(rows).reduce((total,r)=>total+r.lines.length,0);
  return n?n+(n===1?' regel geselecteerd':' regels geselecteerd'):'Vink de regels aan die samen op één factuur komen.';
 }

 function payerSections(rows){
  const sections=new Map();
  for(const row of rows){
   const key=payerGroup(row);
   if(!sections.has(key))sections.set(key,[]);
   sections.get(key).push(row);
  }
  return [...sections.values()].sort((a,b)=>payerLabel(a[0]).localeCompare(payerLabel(b[0]),'nl'));
 }
 const queueSections=rows=>payerSections(rows).map(section=>({label:payerLabel(section[0]),orders:group(section)}));
 const queueOrderCount=rows=>queueSections(rows).reduce((count,{orders})=>count+orders.size,0);
 function payerLabel(row){
  const target=payer(row);
  return [target?.name||row.head?.client||row.client||'Onbekende factuurontvanger',target?.addressLabel,row.commission?'Provisie':''].filter(Boolean).join(' · ');
 }
 function queue(rows,all,actions,orderActions){
  const available=all.filter(r=>r.stage==='invoice');
  for(const key of selected)if(!available.some(r=>r.key===key&&selectable(r)))selected.delete(key);
  if(rows.length&&typeof Directory!=='undefined')void Promise.resolve().then(()=>checkVisible(rows));
  return `<div class="invoice-queue">
   <div class="invoice-queue-toolbar">
    <p data-invoice-selection role="status">${esc(selectionMessage(available))}</p>
    <button class="btn primary" type="button" data-invoice-prepare ${selectionFrom(available).length?'':'disabled'}>Factuur voorbereiden</button>
    <button class="btn" type="button" data-work-invoices>Werkportaalfacturen</button>
   </div>
   ${queueSections(rows).map(({label,orders})=>`<section class="invoice-queue-recipient">
    <h3>Factuur aan ${esc(label)}</h3>
    ${[...orders].map(([id,order])=>{
     const first=order[0],name=first.head?.client||first.client;
     const anchor=order.find(previewable);
     const prepare=anchor?`<button class="btn primary small" type="button" data-invoice-prepare-order="${esc(anchor.key)}" aria-label="Factuur voorbereiden voor order ${esc(id)}">Factuur voorbereiden</button>`:'';
     return `<section class="invoice-queue-order" aria-label="Order ${esc(id)}">
      <div class="invoice-queue-header"><div><strong>Order ${esc(id)} · ${esc(name)}</strong><small>${esc(first.head?.title||first.title)}</small></div><div class="al-row-actions">${prepare}${orderActions(first)}</div></div>
      ${order.map(row=>{
       const warnings=rowWarnings(row,null);
       return `<div class="invoice-queue-line">
        <input type="checkbox" data-invoice-line value="${esc(row.key)}" aria-label="Regel ${esc(row.reference)} selecteren" ${selected.has(row.key)?'checked':''} ${selectable(row)?'':'disabled'}>
        <div><strong>${esc(row.lines[0].subject||row.title)}</strong><small>${esc(row.reference)}${row.route?' · '+esc(row.route):''}${payer(row)?.name?' · Factuur aan '+esc(payer(row).name):''}</small>
         <small class="al-due" data-invoice-check="${esc(row.key)}" ${warnings.length?'':'hidden'}>${esc(warnings.join(' · '))}</small></div>
        <span class="invoice-line-amount">${amountText(row)}</span>
        <div class="al-row-actions">${actions(row)}</div>
       </div>`;
      }).join('')}
     </section>`;
    }).join('')}
   </section>`).join('')||'<p class="empty">Geen gereedgemelde orderregels in deze lijst.</p>'}
  </div>`;
 }

 function billingHeader(row){
  const original=row.head,target=payer(row);
  return !target||target.default?original:{...original,customerNumber:target.customerNumber,client:target.name,
   invoiceId:target.invoiceId,invoiceAddress:null,po:target.po,
   workflowHistory:(original?.workflowHistory||[]).filter(event=>event.action!=='orderInvoiceAddressChanged')};
 }
 function poMissing(row,head,customer){
  const target=payer(row);
  if(target&&!target.default){
   const sameCustomer=Number(row.head?.customerNumber)===Number(head?.customerNumber);
   return (customer?.poRequired===true||sameCustomer&&row.head?.poRequired===true)&&!filled(target.po||(sameCustomer?row.head.po:''));
  }
  return head&&customer&&typeof OrderAddresses!=='undefined'?
   OrderAddresses.poDetails(head,row.lines,customer).missing:ActionLists.poState(row).missing;
 }
 function rowWarnings(row,data){
  if(row.planningOnly||!row.head?.central&&!row.accessBilling)return [row.accessInvoiceStatus?.message||'Ordergegevens aanvullen'];
  const head=billingHeader(row),warnings=[];
  if(typeof BillingSetup!=='undefined'&&row.lines.some(line=>BillingSetup.payerNeedsReview(row.head,line)))warnings.push('Factuurontvanger bevestigen');
  if(poMissing(row,head,data?.customer))warnings.push('Verplicht PO-nummer ontbreekt');
  if(!Number(head.customerNumber))warnings.push('Klantnummer ontbreekt');
  if(row.lines.some(line=>lineAmount(line)===null))warnings.push('Regelbedrag ontbreekt');
  if(data){
   const address=billing(head,data);
   if(!address)warnings.push('Factuuradres ontbreekt of moet worden gekozen');
   else if(!completeAddress(address))warnings.push('Factuuradres is onvolledig');
   if(address&&!email(str(address.invoiceEmail||address.mailAddress)))warnings.push('Factuurmailadres ontbreekt of is ongeldig');
  }
  return warnings;
 }
 async function checkVisible(rows){
  if(clientMode)return;
  const byKey=new Map(rows.map(row=>[row.key,row]));
  const values=Array.from(document.querySelectorAll?.('[data-invoice-check]')||[]).flatMap(node=>{
   const row=byKey.get(node.dataset.invoiceCheck);
   return (row?.head?.central||row?.accessBilling)&&!row.planningOnly?[[node,row]]:[];
  });
  const customers=new Map();
  for(const [node,row] of values){
   const number=Number(billingHeader(row).customerNumber);
   if(!number)continue;
   if(!customers.has(number))customers.set(number,[]);
   customers.get(number).push([node,row]);
  }
  const grouped=[...customers];
  for(let i=0;i<grouped.length;i+=6){
   await Promise.all(grouped.slice(i,i+6).map(async([number,entries])=>{
    if(!entries.some(([node])=>node.isConnected))return;
    const data=await Directory.customer(number,{invoice:true}).catch(()=>null);
    for(const [node,row] of entries){
     if(!node.isConnected||clientMode)continue;
     const warnings=rowWarnings(row,data);
     if(!data)warnings.push('Factuurgegevens konden niet worden gecontroleerd');
     node.textContent=warnings.join(' · ');
     node.hidden=!warnings.length;
    }
   }));
  }
 }

 function amountText(row){
  const amount=row.planningOnly?null:lineAmount(row.lines[0]);
  return amount===null?'Bedrag onbekend':formatMoney(amount);
 }

 function billing(head,data){
  const number=Number(head.customerNumber);
  if(!data||Number(data.customer?.number)!==number)return null;
  if(typeof OrderAddresses!=='undefined')return OrderAddresses.billingDetails(head,data).address;
  const addresses=(data.billing||[]).filter(b=>!b.blocked&&Number(b.customerNumber)===number);
  const explicit=str(head.invoiceId||head.invoiceAddress?.id);
  if(explicit)return addresses.find(b=>str(b.id)===explicit)||null;
  const defaults=addresses.filter(b=>b.default);
  if(defaults.length===1)return defaults[0];
  if(addresses.length===1)return addresses[0];
  if(addresses.length)return null;
  const address=data.customer.invoiceAddress;
  return address&&!address.blocked?address:null;
 }

 const filled=value=>{
  const text=typeof value==='string'||typeof value==='number'?str(value):'';
  return /^(?:0|—|-)$/.test(text)?'':text;
 };
 function invoiceDetails(line){
  const metadata=[
   ['Kenteken',['kenteken','plate','vehiclePlate']],['Chassisnummer',['chassisnummer','chassinummer','vin']],
   ['Meldcode',['meldcode']],['Voertuignummer',['voertuignummer','vehicleNumber']],['Berijder',['berijder','driver','driverName']],
   ['Leasemaatschappij',['leasemaatschappij','leaseMaatschappij','leaseCompany']],['Contractnummer',['contractnummer','contractNumber']]
  ];
  const details=[],vehicleSources=[line.vehicleData,line,line.vehicleSpecs,line.customerInput?.vehicleSpecs].filter(Boolean);
  if(line.invoicePricingMode!=='hourly'&&Number.isFinite(line.invoiceLayoutHours)&&line.invoiceLayoutHours>0){
   details.push('Opmaakuren '+line.invoiceLayoutHours.toLocaleString('nl-NL',{maximumFractionDigits:2})+' uur');
  }
  const guarantee=filled(line.garantieperiode??line.guaranteeYears);
  if(guarantee&&(['-1','1','true'].includes(str(line.glasfolie_janee).toLowerCase())||line.type==='glasfolies'))details.push('Garantieperiode folie: '+guarantee+' jaar');
  for(const [label,keys] of metadata){
   const explicit=line.vehicleData&&Object.hasOwn(line.vehicleData,keys[0]);
   const value=explicit?filled(line.vehicleData[keys[0]]):vehicleSources.flatMap(source=>keys.map(key=>filled(source[key]))).find(Boolean);
   if(value)details.push(label+' '+value);
  }
  const execution=filled(line.uitvoeringsdatum??line.executionDate??line.executedAt);
  if(execution)details.push('Uitvoeringsdatum '+DateFields.show(execution.length>=10?execution.slice(0,10):execution));
  return details;
 }
 function invoiceAdjustments(line){
  const rows=Array.isArray(line.invoiceAdjustments)?line.invoiceAdjustments:null;
  if(rows)return rows.filter(a=>a&&['debit','credit'].includes(a.kind)&&str(a.description)&&Number.isSafeInteger(a.cents)&&a.cents>0);
  const legacy=euro(line.creditbedrag),description=str(line.creditomschrijving);
  return legacy&&description?[{kind:legacy<0?'credit':'debit',description,cents:Math.abs(legacy)}]:[];
 }
 async function prepare(rows,load,resolveTax){
  rows=rows.map(row=>({...row,lines:row.lines.filter(billable)})).filter(row=>row.lines.length);
  if(!rows.length)throw Error('Selecteer minstens één orderregel.');
  if(typeof BillingSetup!=='undefined'&&unique(rows.map(payerGroup)).length>1)throw Error('Kies één factuurontvanger per factuur.');
  const heads=[...group(rows)].map(([id,order])=>[id,billingHeader(order[0])]);
  const customers=unique(heads.map(([,head])=>Number(head.customerNumber)||0));
  if(customers.length>1)throw Error('Selecteer alleen orderregels van dezelfde klant voor één factuur.');
  const errors=new Set(),details=new Map();
  if(typeof BillingSetup!=='undefined')for(const row of rows)for(const line of row.lines){
   if(BillingSetup.payerNeedsReview(row.head,line))errors.add('Regel '+line.id+': bevestig eerst de factuurontvanger via Factuur- en bevestigingsgegevens.');
  }
  const number=customers[0];
  const data=number?await load(heads[0][1]).catch(()=>null):null;
  if(!data)errors.add(number?'Actuele klant- en factuurgegevens konden niet worden opgehaald.':'Koppel de order aan een klantnummer.');
  for(const [id,head] of heads){
   const orderRows=rows.filter(row=>row.id===id);
   if(orderRows.some(row=>poMissing(row,billingHeader(row),data?.customer)))errors.add('Order '+id+': GeenPO nummer bekend!!!');
   const address=billing(head,data);
   let tax=address?resolveTax({...head,invoiceId:str(address.id),invoiceAddress:address}):null;
   const source=head.accessInvoiceSource;
   if(address&&source&&(!tax||!CustomerVAT.isComplete(tax)||tax.policyDefault==='nl-debtor'&&(str(source.vatCode)||str(source.vatPercentage)!==''&&Number(source.vatPercentage)!==21))&&(!source.invoiceId||str(address.id)===str(source.invoiceId))){
    const rule=typeof VATCatalog==='undefined'?null:VATCatalog.find(source.vatCode);
    if(rule&&(str(source.vatPercentage)===''||rule.rate===Number(source.vatPercentage)))tax={rate:rule.rate,rule,source:'Vastgelegd op de order in MDB 102'};
    else if(tax?.policyDefault==='nl-debtor')tax=null;
   }
   if(data&&!address)errors.add('Order '+id+': kies een geldig factuuradres.');
   if(address){
    if(!completeAddress(address))errors.add('Order '+id+': vul de factuurnaam en het volledige adres in.');
    if(!email(str(address.invoiceEmail||address.mailAddress)))errors.add('Order '+id+': vul een geldig factuurmailadres in.');
    if(!tax||!CustomerVAT.isComplete(tax))errors.add('Order '+id+': vul het btw-tarief en de btw-regeling in.');
   }
   details.set(id,{address,tax});
  }

  const identities=unique([...details.values()].filter(d=>d.address).map(({address:a})=>JSON.stringify(
   [a.id,a.name,a.street,a.postalCode,a.city,a.country,a.invoiceEmail||a.mailAddress,a.paymentDays,a.vatNumber].map(str)
  )));
  if(identities.length>1)throw Error('De geselecteerde orders hebben verschillende factuurgegevens. Maak voor elk factuuradres een aparte factuur.');

  const lines=rows.flatMap(r=>r.lines.map(line=>{
   const {tax}=details.get(r.id);
   const amount=lineAmount(line);
   const deliveryDate=str(line.deliveredAt||line.fulfilledAt||r.head.deliveredAt||r.head.fulfilledAt);
   const completionDate=str(line.productionCompletedAt||r.head.productionCompletedAt||r.tasks?.map(task=>task.doneDate).filter(Boolean).sort().at(-1));
   const delivered=deliveryDate||completionDate;
   const quantity=Number(line.invoicePricingMode==='hourly'?line.invoiceLayoutHours:line.qty);
   if(amount===null)errors.add('Regel '+line.id+': de afgesproken verkoopprijs ontbreekt.');
   if(!str(line.subject))errors.add('Regel '+line.id+': de omschrijving ontbreekt.');
   if(!delivered&&!r.accessBilling)errors.add('Regel '+line.id+': controleer de leverdatum.');
   if(!(quantity>0))errors.add('Regel '+line.id+': controleer aantal of omvang.');
   const bullets=invoiceDetails(line),adjustments=invoiceAdjustments(line);
   const endCustomer=typeof BillingSetup==='undefined'||r.commission?null:BillingSetup.endCustomer?.(r.head,line);
   if(endCustomer?.name)bullets.unshift('Eindklant '+endCustomer.name);
   const recipient=payer(r,line);
   if(recipient&&!recipient.default&&filled(recipient.po))bullets.push('PO '+recipient.po);
   let delta=0;
   for(const entry of adjustments){
    const sign=entry.kind==='credit'?-1:1;
    delta+=sign*entry.cents;
    const operation=sign<0?'−':'+';
    bullets.push(amount===null?entry.description+': '+operation+' '+formatMoney(entry.cents):
     entry.description+': '+formatMoney(amount)+' '+operation+' '+formatMoney(entry.cents));
   }
   return {order:r.id,line,delivered,deliveryLabel:deliveryDate?'Geleverd':'Gereedgemeld',details:bullets,
    amount:amount===null?null:amount+delta,quantity:quantity>0?quantity:null,tax:tax&&CustomerVAT.isComplete(tax)?tax:null};
  }));

  const complete=lines.every(l=>l.amount!==null);
  const subtotal=lines.reduce((sum,l)=>sum+(l.amount??0),0);
  const buckets=new Map();
  for(const line of lines){
   if(!line.tax||line.amount===null)continue;
   const {rate,rule}=line.tax,key=JSON.stringify([rate,rule?.vatCode||rule?.code||rule?.id||'']);
   const bucket=buckets.get(key)||{rate,label:rule?.text||rule?.description,subtotal:0};
   bucket.subtotal+=line.amount;
   buckets.set(key,bucket);
  }
  const vat=[...buckets.values()].map(b=>({...b,value:Math.round(b.subtotal*b.rate/100)}));
  const total=complete&&lines.every(l=>l.tax)?subtotal+vat.reduce((sum,b)=>sum+b.value,0):null;
  return {lines,subtotal,vat,total,complete,address:details.get(rows[0].id).address,payer:payer(rows[0]),rows,errors:[...errors]};
 }

 function invoiceReference(reference,po){
  const value=str(reference);
  if(!po)return value;
  if(value.toUpperCase()===po.toUpperCase())return '';
  const number=po.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const label=`PO(?:[\\s-]*(?:nummer|nr\\.?))?\\s*[:#=]?\\s*${number}`;
  const duplicate=new RegExp(`(^|[\\s,;·])(?:\\(\\s*${label}\\s*\\)|${label})(?=$|[\\s,;·]|[.](?:\\s|$))`,'gi');
  const cleaned=value.replace(duplicate,'$1');
  return cleaned===value?value:cleaned
   .replace(/^\s*[,.;·:–—-]+\s*|\s*[,;·:–—-]+\s*$/g,'')
   .replace(/([,;·])\s*[,;·]+(?=\s|$)/g,'$1').replace(/ {2,}/g,' ').trim();
 }

 const layoutLine=line=>line.layoutWork||/^(?:opmaak(?:uren)?|dtp)\b/i.test(str(line.subject));

 function invoiceDocument({address={},issuer={},date,number,showExpectedNumber=false,customerNumber,orders,lines,subtotal,vat,total,complete=true,credit=false}){
  const money=new Intl.NumberFormat('nl-NL',{minimumFractionDigits:2,maximumFractionDigits:2});
  const amount=cents=>cents==null?'—':money.format(cents/100);
  const city=issuer.city||'Elst';
  const iban=issuer.iban||'NL62ABNA0565321846';
  const recipient=[address.name,address.contact,address.street,[address.postalCode,address.city].filter(Boolean).join('  '),address.country].filter(Boolean);
  const recipientEmail=address.invoiceEmail||address.mailAddress;
  const vatNumber=filled(address.vatNumber);
  const standardVatOnly=vat.length>0&&vat.every(entry=>Number(entry.rate)===21);
  const contacts=unique(orders.map(order=>str(order.contact)).filter(Boolean));
  const days=str(address.paymentDays);
  const due=new Date(date+'T00:00:00Z');
  const hasTerms=/^\d{1,3}$/.test(days)&&Number.isFinite(due.getTime());
  if(hasTerms)due.setUTCDate(due.getUTCDate()+Number(days));
  const notes=unique(vat.map(entry=>str(entry.code&&typeof VATCatalog!=='undefined'?VATCatalog.find(entry.code)?.text||entry.label:entry.label)).filter(Boolean));
  const reference=[number,customerNumber].filter(Boolean).map(esc).join(' / ');
  return `<article class="document quote-letter invoice-document" aria-label="Factuurvoorvertoning"${number?' data-issued-invoice':''}>
   <div class="invoice-paper">
    <img class="invoice-logo" src="assets/quote-logo-stunnenberg.png" alt="Stunnenberg">
    <address class="invoice-recipient">${recipient.length?recipient.map(esc).join('<br>'):'Factuuradres ontbreekt'}
     ${recipientEmail?`<p>${esc(recipientEmail)}</p>`:''}</address>
    <div class="invoice-heading">
     <div>${esc(city)}, ${esc(DateFields.show(date))}</div>
     <div><strong>${credit?'creditfactuur:':'factuur:'}${number?' '+esc(number):''}</strong>${showExpectedNumber?` <small data-expected-invoice-number>Nummer bij definitief maken</small>`:''}</div>
     ${contacts.length===1?`<div>ordercontact: ${esc(contacts[0])}</div>`:''}
    </div>
    ${orders.map(order=>{
     const po=filled(order.po),reference=invoiceReference(order.reference,po);
     return `<section class="invoice-order">
      <div class="invoice-order-intro">
       ${po?`<div>PO-nummer: ${esc(po)}</div>`:''}
       ${reference?`<div>uw referentie: ${esc(reference)}</div>`:''}
       ${contacts.length>1&&order.contact?`<div>ordercontact: ${esc(order.contact)}</div>`:''}
       <div>Onder ordernummer ${esc(order.number)} brengen wij u de volgende diensten en/of goederen in rekening:</div>
       ${order.title?`<h3>${esc(order.title)}</h3>`:''}
      </div>
      <table class="invoice-document-lines"><thead><tr>
       <th scope="col">oplage</th><th scope="col">omschrijving</th><th scope="col">bedrag in €</th>
      </tr></thead><tbody>${lines.filter(line=>line.order===order.number).map(line=>`<tr>
       <td>${layoutLine(line)?'':line.volume==null?'—':esc(Number(line.volume).toLocaleString('nl-NL'))}</td>
       <td>${esc(line.subject)}
        ${line.deliveryDate?`<small>Geleverd ${esc(DateFields.show(line.deliveryDate))}</small>`:''}
        ${line.details?.length?`<ul class="invoice-line-details">${line.details.map(detail=>`<li>${esc(detail)}</li>`).join('')}</ul>`:''}</td>
       <td>${amount(line.amount)}</td>
      </tr>`).join('')}</tbody></table>
     </section>`;
    }).join('')}
    <div class="invoice-settlement">
     <div class="invoice-payment">
      ${credit?'':`<p>Wij danken u voor uw order. Wilt u zo vriendelijk zijn<br>het factuurbedrag ${hasTerms?`vóór ${esc(DateFields.show(due.toISOString().slice(0,10)))} `:''}over te maken op:</p>
       <p><strong>IBAN ${esc(iban)}${reference?' ovv '+reference:''}</strong></p>`}
      ${vatNumber?`<p>Uw BTWnummer: ${esc(vatNumber)}</p>`:standardVatOnly?'':'<p>Uw BTWnummer is onbekend/unknown VATnr</p>'}
     </div>
     <div class="invoice-totals">
      <dl><dt>${complete?'subtotaal excl. BTW €':'bekend subtotaal excl. BTW €'}</dt><dd>${amount(subtotal)}</dd>
       ${vat.map(entry=>`<dt>${esc(entry.rate)} % BTW${entry.label?'*':''} €</dt><dd>${amount(entry.value)}</dd>`).join('')}
       <dt>totaal incl. BTW €</dt><dd><strong>${total==null?'Nog te bepalen':amount(total)}</strong></dd></dl>
      ${notes.length?`<p>* (BTW: ${esc(notes.join(', '))})</p>`:''}
     </div>
    </div>
   </div>
   <footer class="quote-footer invoice-footer">
    <div>${esc(issuer.name||'DSE Communicatie bv')}<br>${esc(issuer.street||'Einsteinweg 8')}<br>${esc(issuer.postalCode||'6662 PW')} ${esc(city)} (gld)<br>T. 0481 - 35 00 48<br>www.stunnenberg.nl<br>info@stunnenberg.nl</div>
    <div>administratie<br>${esc(issuer.email||bcc)}<br>T. 0481 - 35 00 48</div>
    <div>IBAN: ${esc(iban)}<br>BIC: ${esc(issuer.bic||'ABNANL2A')}<br>BTW: ${esc(issuer.vatNumber||'NL8516.35.283.B01')}<br>KvK: ${esc(issuer.chamberNumber||'55275990')}</div>
    <div>Op al onze leveringen en overeenkomsten zijn uitsluitend van toepassing onze leveringsvoorwaarden zoals toegevoegd aan al onze offertes, opdrachtbevestigingen en facturen. Een exemplaar is ook te downloaden van onze website.</div>
    <span class="invoice-screen-page">Pagina 1 van 1</span>
   </footer>
  </article>`;
 }

 function numberRoutes(proposal){
  const routes=new Set();
  for(const row of proposal.rows||[]){
   for(const line of row.lines){
    const value=String(line.route||row.head?.accessInvoiceSource?.route||row.route||'').toLowerCase();
    for(const route of value.split(' / ')){
     if(route==='belettering'||route==='combi')routes.add('Belettering');
     if(route==='drukwerk'||route==='drij'||route==='combi')routes.add('Drukwerk');
    }
   }
  }
  return [...routes];
 }
 async function showExpectedNumber(proposal,drawer){
  const routes=numberRoutes(proposal),number=drawer?.querySelector('[data-expected-invoice-number]');
  const field=drawer?.querySelector('[data-expected-invoice-field]');
  if(!number||!routes.length)return;
  try{
   const query=new URLSearchParams({'preview-number':'1'});
   for(const route of routes)query.append('route',route);
   const preview=await workInvoiceRequest('?'+query);
   if(!drawer.isConnected||!preview.number)return;
   number.textContent=preview.number+' (verwacht)';
   if(field)field.value=preview.number;
  }catch{
   if(drawer.isConnected)number.textContent='Verwacht nummer niet beschikbaar. Het nummer volgt bij definitief maken.';
  }
 }
 function preview(proposal,issuedNumber=''){
  const a=proposal.address||{},recipient=str(a.invoiceEmail||a.mailAddress);
  const customerNumber=proposal.payer?.customerNumber??proposal.rows?.[0]?.head?.customerNumber;
  const cc=typeof CustomerRecords==='undefined'?'':CustomerRecords.mailCc(customerNumber,recipient);
  const mail=MailRouting.route({to:recipient,cc,bcc});
  const body='Beste '+(str(a.contact)||str(a.name)||'klant')+',\n\nIn de bijlage vindt u onze factuur voor de uitgevoerde werkzaamheden. Ook ontvangt u onze leveringsvoorwaarden en tips & tricks. Heeft u vragen over de factuur? Neem dan gerust contact op met onze administratie.\n\nMet vriendelijke groet,\nStunnenberg';
  const accessPreview=proposal.rows?.some(row=>row.accessBilling);
  const live=typeof BillingSetup!=='undefined'&&!!proposal.rows&&!accessPreview;
  const isCredit=proposal.rows?.[0].commission;
  const orders=[...group(proposal.rows||[])].map(([number,[row]])=>{const head=row.head,target=billingHeader(row);return {
   number,title:head.title,po:target!==head?'':head.po,contact:head.accessInvoiceSource?.orderContact||head.contactName,
   reference:head.accessInvoiceSource?.customerReference??head.customerReference??head.referentieklant??head.reference
  };});
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const lines=proposal.lines.map(({order,line,quantity,amount,details,delivered,deliveryLabel})=>({
   order,subject:line.subject,layoutWork:line.invoicePricingMode==='hourly'||line.invoiceBillingUnit==='DTP-opdracht',volume:line.invoicePricingMode==='hourly'?line.qty:quantity,amount,details,
   deliveryDate:deliveryLabel==='Geleverd'?delivered.slice(0,10):''
  }));
  const commissions=live&&!isCredit?[...group(proposal.rows)].flatMap(([order,rows])=>{
   const target=BillingSetup.latest(rows[0].head).commission;
   const base=proposal.lines.filter(line=>line.order===order).reduce((sum,line)=>sum+(line.amount??0),0);
   const preset=Number(target?.endCustomerNumber)||0;
   return target&&base>0&&(!preset||Number(proposal.payer?.customerNumber)===preset)?
    [{order,target,base,preset,history:BillingSetup.commissionHistory(rows[0].head)}]:[];
  }):[];
  if(issuedNumber){
   showModal('Factuur '+issuedNumber,`<div class="invoice-preview">
    ${invoiceDocument({...proposal,address:a,date,number:issuedNumber,customerNumber,orders,lines,credit:isCredit})}
    <div class="actions"><button type="button" class="btn" data-work-invoice-print>Afdrukken / opslaan als pdf</button>
     <button type="button" class="btn" data-action="close">Sluiten</button></div></div>`);
   return;
  }
  showModal('Factuur voorbereiden',`<div class="invoice-preview">
   ${proposal.errors.length?`<section class="box" aria-label="Ontbrekende factuurgegevens"><h3>Nog te controleren</h3><ul>${proposal.errors.map(error=>'<li>'+esc(error)+'</li>').join('')}</ul></section>`:'<p>De factuurgegevens van de selectie zijn gecontroleerd.</p>'}
   ${invoiceDocument({...proposal,address:a,date,customerNumber,orders,lines,credit:isCredit,showExpectedNumber:!isCredit})}
   <details class="box"><summary>Voorbeeld factuurmail</summary>
    <dl><dt>Aan</dt><dd>${esc(mail.to||'Factuurmailadres ontbreekt')}</dd>${mail.cc?`<dt>CC</dt><dd>${esc(mail.cc)}</dd>`:''}${mail.bcc?`<dt>Bcc</dt><dd>${esc(mail.bcc)}</dd>`:''}
    <dt>Onderwerp</dt><dd>${MailRouting.testRecipient?'[TEST] ':''}Uw factuur van Stunnenberg · [factuurnummer]</dd>
    <dt>Bijlagen</dt><dd>Factuur-pdf${accessPreview?' · XML-factuur (UBL 2.1)':''}${attachments.map(d=>` · <a href="${d.path}" target="_blank" rel="noopener">${d.name}</a>`).join('')}</dd></dl>
    <p class="invoice-mail-body">${esc(body)}</p>

   </details>
   ${live?`<form id="portal-invoice-register" class="box">
    <h3>Factuur registreren</h3>
    ${isCredit?'':`<label><span class="label">Verwacht factuurnummer</span><input class="field" data-expected-invoice-field readonly></label>
    <p>Het Werkportaal bepaalt het nummer bij definitief maken.</p>
    <label class="calc-check"><input type="checkbox" data-use-external-invoice> Bestaande factuur registreren</label>`}
    <div data-external-invoice-fields ${isCredit?'':'hidden'}>
    <label><span class="label">Bestaand factuurnummer</span><input class="field" name="number" ${isCredit?'required':'disabled'} maxlength="40"></label>
    </div>
    ${commissions.map(({order,target,base,preset,history})=>`<fieldset><legend>Provisie · order ${esc(order)}</legend>
     <label class="calc-check"><input type="checkbox" name="commissionOrder" value="${esc(order)}" ${preset?'checked':''}> Maak provisie voor ${esc(target.name)} aan · ${esc(target.rate)}% over ${formatMoney(base)} excl. btw = ${formatMoney(Math.round(base*target.rate/100))}</label>
     ${history?`<p>Eerdere provisie voor deze order</p><ul>${history}</ul>`:''}</fieldset>`).join('')}
    <div data-external-invoice-fields ${isCredit?'':'hidden'}>
    <label class="calc-check"><input type="checkbox" name="sent" ${isCredit?'':'disabled'}> Factuur al verzonden</label>
    <label class="calc-check"><input type="checkbox" name="booked" ${isCredit?'':'disabled'}> Al doorgeboekt naar Yuki</label>
    <label><span class="label">Yuki-boekingsreferentie</span><input class="field" name="yukiReference" ${isCredit?'':'disabled'} maxlength="100"></label>
    </div>
    <p class="op-save-error" role="alert" data-invoice-registration-error hidden></p>
    <div class="actions"><button class="btn primary" type="submit" ${proposal.errors.length?'disabled':''}>Definitief maken</button><button class="btn" type="button" data-action="close">Sluiten</button></div>
   </form>`:accessPreview?`<form id="work-invoice-finalize" class="box">
    <h3>Factuur definitief maken</h3>
    <label><span class="label">Verwacht factuurnummer</span><input class="field" data-expected-invoice-field readonly></label>
    <p>Controleer de factuur en bevestig de leverdatum. Het Werkportaal bepaalt het nummer bij definitief maken.</p>
    <div class="form-grid">${proposal.lines.map(({order,line,quantity,delivered,deliveryLabel},index)=>`
     <label><span class="label">Leverdatum · order ${esc(order)} · regel ${esc(line.id)}</span>
     <input class="field" type="text" data-date data-calendar-open-on-click aria-haspopup="dialog" inputmode="numeric" placeholder="dd-mm-jjjj" name="delivery-${index}" required
      value="${deliveryLabel==='Geleverd'?esc(DateFields.show(delivered.slice(0,10))):''}">
     ${line.invoicePricingMode==='hourly'&&quantity!==null&&Number.isSafeInteger(line.invoiceHourlyRateCents)?
      `<span class="subtext">Opmaak: ${esc(quantity.toLocaleString('nl-NL'))} uur × ${formatMoney(line.invoiceHourlyRateCents)} per uur</span>`:''}</label>`).join('')}</div>
    <p role="alert" data-work-invoice-error hidden></p>
    <div class="actions"><button type="submit" class="btn primary" ${proposal.errors.length?'disabled':''}>Definitief maken</button>
     <button type="button" class="btn" data-action="close">Sluiten</button></div>
   </form>`:`<details class="box" data-invoice-commission data-total="${proposal.complete?esc(proposal.subtotal):''}"><summary>Provisie voor tussenpersoon</summary>
    <div class="form-grid"><label><span class="label">Factuurnummer voor deze preview</span><input class="field" type="text" maxlength="40" data-commission-invoice></label>
    <label><span class="label">Provisiepercentage</span><input class="field" type="number" min="0.01" max="100" step="0.01" inputmode="decimal" data-commission-percent></label>
    <label><span class="label">Order voor provisieregel</span><select class="field" data-commission-order>${unique(proposal.lines.map(l=>l.order)).map(order=>'<option>'+esc(order)+'</option>').join('')}</select></label></div>
    <p data-commission-description aria-live="polite">Creditfactuur behorend bij onze factuur [factuurnummer]</p>
    <p data-commission-amount></p>
    <p class="subtext">Interne orderregel voor het overzicht. De provisie telt niet mee op de factuur van de klant.</p>
   </details>
   <div class="actions"><button class="btn primary" type="button" disabled aria-describedby="invoice-action-status">Factuuractie starten</button><button class="btn" type="button" data-action="close">Sluiten</button></div>
   <p id="invoice-action-status" class="subtext">Nummering, factuurmail en doorboeken naar Yuki moeten worden gekoppeld voordat je de factuuractie kunt starten.</p>`}
  </div>`);
  if(!isCredit)void showExpectedNumber(proposal,document.querySelector?.('.drawer'));
 }

 function commissionText(invoiceNumber,subtotal,percent){
  const description='Creditfactuur behorend bij onze factuur '+(str(invoiceNumber)||'[factuurnummer]');
  const rate=Number(percent);
  if(!Number.isFinite(rate)||rate<=0||rate>100)return description;
  const amount=subtotal===''?'[factuurtotaal]':(Number(subtotal)/100).toLocaleString('nl-NL',{
   minimumFractionDigits:2,maximumFractionDigits:2
  }).replace(/,00$/,',=');
  return description+', '+rate.toLocaleString('nl-NL')+'% over '+amount+' (ex btw)';
 }

 let preparing=false;
 document.addEventListener('change',event=>{
  if(clientMode||!event.target.matches?.('[data-invoice-line]'))return;
  const box=event.target,rows=ActionLists.derive(db).filter(r=>r.stage==='invoice');
  const row=rows.find(r=>r.key===box.value);
  if(box.checked&&row&&selectable(row))selected.add(box.value);
  else selected.delete(box.value);
  document.querySelector('[data-invoice-selection]').textContent=selectionMessage(rows);
  document.querySelector('[data-invoice-prepare]').disabled=!selectionFrom(rows).length;
 });
 document.addEventListener('input',event=>{
  const panel=event.target.closest?.('[data-invoice-commission]');
  if(!panel)return;
  const percent=panel.querySelector('[data-commission-percent]');
  const rate=percent.validity.valid?percent.value:'';
  const subtotal=panel.dataset.total;
  panel.querySelector('[data-commission-description]').textContent=commissionText(
   panel.querySelector('[data-commission-invoice]').value,subtotal,rate
  );
  panel.querySelector('[data-commission-amount]').textContent=rate&&subtotal!==''?
   'Provisiebedrag '+formatMoney(Math.round(Number(subtotal)*Number(rate)/100)):'';

 });
 const snapshot=()=>selectionFrom(ActionLists.derive(db).filter(row=>row.stage==='invoice'));
 const accessRow=key=>ActionLists.derive(db).find(row=>row.stage==='invoice'&&row.accessBilling&&row.key===key);
 function editAccessLine(row){
  const line=row.lines[0];
  const amount=Number.isFinite(line.price)?line.price.toFixed(2).replace('.',','):'';
  const hours=Number.isFinite(line.invoiceLayoutHours)?String(line.invoiceLayoutHours).replace('.',','):'';
  const rateCents=line.invoiceHourlyRateCents;
  const rate=Number.isSafeInteger(rateCents)?(rateCents/100).toFixed(2).replace('.',','):'';
  const hourly=line.invoicePricingMode==='hourly';
  const sourcePrice=row.head.accessInvoiceSource.price;
  const calculatedHours=row.head.accessInvoiceSource.calculatedLayoutHours;
  const fixedAmount=hourly?(Number.isFinite(sourcePrice)?sourcePrice.toFixed(2).replace('.',','):''):amount;
  showModal('Factuurregel aanpassen',`<form id="access-invoice-line-edit" data-key="${esc(row.key)}" data-initial-hours="${esc(hours)}" data-hourly="${hourly?'yes':'no'}" data-fixed-amount="${esc(fixedAmount)}">
   <div class="form-grid">
    <label class="wide"><span class="label">Omschrijving op de factuur</span>
     <textarea class="field" name="subject" required maxlength="500" rows="3">${esc(line.subject)}</textarea></label>
    <label><span class="label">Totaal opmaakuren</span><input class="field" name="hours" inputmode="decimal" value="${esc(hours)}">
     ${Number.isFinite(calculatedHours)?`<small class="subtext">Calculatie MDB 102 · ${esc(calculatedHours.toLocaleString('nl-NL'))} uur</small>`:''}</label>
    <label><span class="label">Uurtarief excl. btw</span><input class="field" name="hourlyRate" inputmode="decimal" value="${esc(rate)}">
     ${line.invoiceUsesStandardHourlyRate?'<small class="subtext">Standaard opmaaktarief</small>':''}</label>
    ${line.invoiceBillingUnit==='DTP-opdracht'?'':`<label data-fixed-quantity ${hourly?'hidden':''}><span class="label">Aantal</span><input class="field" name="quantity" inputmode="decimal" value="${esc(Number(line.qty)>0?String(line.qty).replace('.',','):'')}"></label>`}
    <label><span class="label">Regelbedrag excl. btw</span><input class="field" name="amount" inputmode="decimal" value="${esc(amount)}" ${hourly?'readonly':''}></label>
   </div>
   <p class="subtext">Bij aangepaste opmaakuren berekent het portaal het regelbedrag met het uurtarief.</p>
   <p class="note" role="alert" data-access-invoice-error hidden></p>
   <div class="actions"><button type="submit" class="btn primary" data-save-action>Factuurregel opslaan</button>
    <button type="button" class="btn" data-action="close">Annuleren</button></div>
  </form>`,row.reference);
 }
 function draftNumber(value,label,max){
  const input=str(value);
  if(!input)return null;
  const result=Number(input.replace(',','.'));
  if(!/^\d+(?:[.,]\d{1,2})?$/.test(input)||!Number.isFinite(result)||result<=0||result>max){
   throw Error('Vul een geldig '+label+' in.');
  }
  return result;
 }
 const hourlyAmount=(hours,rateCents)=>Math.round(Math.round(hours*100)*rateCents/100);
 document.addEventListener('input',event=>{
  const field=event.target;
  const form=field.closest?.('#access-invoice-line-edit');
  if(!form||!['hours','hourlyRate','amount'].includes(field.name))return;
  if(field.name==='amount'){
   if(form.dataset.hourly!=='yes')form.dataset.fixedAmount=field.value;
   return;
  }
  const hourly=!!str(form.elements.hours.value);
  form.dataset.hourly=hourly?'yes':'no';
  form.elements.amount.readOnly=hourly;
  const quantity=form.querySelector('[data-fixed-quantity]');
  if(quantity)quantity.hidden=hourly;
  if(!hourly){form.elements.amount.value=form.dataset.fixedAmount;return;}
  let cents=null;
  try{
   const hours=draftNumber(form.elements.hours.value,'aantal opmaakuren',1000);
   const rate=draftNumber(form.elements.hourlyRate.value,'uurtarief',1000);
   if(hours&&rate)cents=hourlyAmount(hours,Math.round(rate*100));
  }catch{}
  form.elements.amount.value=cents===null?'':(cents/100).toFixed(2).replace('.',',');
 });
 document.addEventListener('change',event=>{
  const toggle=event.target;
  if(clientMode||!toggle.matches?.('[data-use-external-invoice]'))return;
  const form=toggle.closest('form');
  for(const section of form.querySelectorAll('[data-external-invoice-fields]')){
   section.hidden=!toggle.checked;
   for(const input of section.querySelectorAll('input'))input.disabled=!toggle.checked;
  }
  form.elements.number.required=toggle.checked;
  form.querySelector('[data-expected-invoice-field]').disabled=toggle.checked;
  form.querySelector('[type=submit]').textContent=toggle.checked?'Bestaande factuur registreren':'Definitief maken';
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id!=='access-invoice-line-edit'||clientMode)return;
  event.preventDefault();
  const error=form.querySelector('[data-access-invoice-error]'),button=form.querySelector('[type=submit]');
  if(button.disabled)return;
  button.disabled=true;
  error.hidden=true;
  try{
   const row=accessRow(form.dataset.key);
   const task=(db.plan||[]).find(item=>String(item.id)===String(row?.accessPlanId));
   if(!task||!task.done||!row)throw Error('De regel staat niet meer klaar om te factureren.');
   const values=new FormData(form),subject=str(values.get('subject'));
   if(!subject||subject.length>500)throw Error('Vul de factuuromschrijving in.');
   const hours=draftNumber(values.get('hours'),'aantal opmaakuren',1000);
   const hourly=hours!==null&&(form.dataset.hourly==='yes'||str(values.get('hours'))!==str(form.dataset.initialHours));
   const quantity=hourly?null:draftNumber(values.get('quantity'),'aantal',10000000);
   const rate=hourly?draftNumber(values.get('hourlyRate'),'uurtarief',1000):null;
   if(hourly&&rate===null)throw Error('Vul het afgesproken uurtarief in.');
   const hourlyRateCents=rate===null?null:Math.round(rate*100);
   const amount=hourly?null:draftNumber(values.get('amount'),'regelbedrag',1000000);
   const amountCents=hourly?hourlyAmount(hours,hourlyRateCents):
    amount===null||amount===task.accessInvoiceSource.price?null:Math.round(amount*100);
   await CloudStorage.saveAccessPlanning({...task,accessInvoiceDraft:{
    subject,hours,quantity,amountCents,pricingMode:hourly?'hourly':'fixed',hourlyRateCents
   }});
   closeModal();
   render();
   toast('Factuurregel opgeslagen.');
  }catch(reason){
   error.textContent=reason.message;
   error.hidden=false;
  }finally{button.disabled=false;}
 });
 let registration;
 async function workInvoiceRequest(path='',payload){
  const response=await fetch('/api/work-invoices'+path,{credentials:'same-origin',cache:'no-store',
   ...(payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Werkportaalfactuur ophalen of opslaan mislukt.');
  return data;
 }
 function issuedDocument(invoice){
  const orders=[...new Map(invoice.lines.map(line=>[line.order,{
   number:line.order,title:line.title,po:line.po,reference:line.customerReference,contact:line.orderContact
  }])).values()];
  const lines=invoice.lines.map(line=>({...line,layoutWork:['uur','opdracht'].includes(line.unit),volume:line.volume??line.quantity}));
  return invoiceDocument({...invoice,orders,lines});
 }
 function showIssuedInvoice(invoice){
  const canMail=WorkInvoiceMail.validRecipient(invoice);
  showModal('Factuur '+invoice.number,`${issuedDocument(invoice)}
   <div class="actions">${canMail?'<button type="button" class="btn primary" data-work-invoice-mail-open aria-expanded="false" aria-controls="work-invoice-mail">Factuur mailen</button>':''}
    <button type="button" class="btn" data-work-invoice-print>Afdrukken / opslaan als pdf</button>
    <button type="button" class="btn" data-work-invoices>Werkportaalfacturen</button>
    <button type="button" class="btn" data-action="close">Sluiten</button></div>
   ${WorkInvoiceMail.form(invoice,attachments)}`);
 }
 async function showWorkInvoiceList({year='',route='',offset=0}={}){
  const search=new URLSearchParams({list:'1',year,route,offset});
  const {records,more}=await workInvoiceRequest('?'+search);
  showModal('Werkportaalfacturen',`<form id="work-invoice-list-filter" class="box">
   <div class="form-grid">
    <label>Factuurjaar <input class="field" name="year" type="number" min="2000" max="2099" value="${esc(year)}"></label>
    <label>Werksoort <select class="field" name="route"><option value="">Alle werksoorten</option>
     ${['Belettering','Drukwerk','Combi'].map(value=>`<option value="${value}" ${value===route?'selected':''}>${value}</option>`).join('')}</select></label>
   </div>
   <div class="actions"><button type="submit" class="btn">Filteren</button>
    ${offset>0?`<button type="submit" class="btn" value="${offset-100}">Vorige pagina</button>`:''}
    ${more?`<button type="submit" class="btn" value="${offset+100}">Volgende pagina</button>`:''}</div>
  </form>${records.length?`<div class="table-scroll"><table class="al-table">
  <thead><tr><th>Factuurnummer</th><th>Datum</th><th>Werksoort</th><th>Klant</th><th>Totaal</th></tr></thead>
  <tbody>${records.map(invoice=>`<tr><td><button class="textlink" type="button" data-work-invoice-number="${esc(invoice.number)}">${esc(invoice.number)}</button></td>
   <td>${esc(DateFields.show(invoice.invoice_date))}</td><td>${esc(invoice.route||'—')}</td><td>${esc(invoice.customer)}</td><td>${formatMoney(Number(invoice.total))}</td></tr>`).join('')}</tbody></table></div>`:
  '<p>Geen Werkportaalfacturen gevonden.</p>'}`);
 }
 document.addEventListener('click',async event=>{
  const documentAction=event.target.closest?.('[data-work-invoices],[data-work-invoice-number],[data-work-invoice-print],[data-work-invoice-mail-open]');
  if(documentAction&&!clientMode){
   try{
    if(documentAction.hasAttribute('data-work-invoice-print'))window.print();
    else if(documentAction.hasAttribute('data-work-invoice-mail-open'))WorkInvoiceMail.open(documentAction);
    else if(documentAction.dataset.workInvoiceNumber)showIssuedInvoice(await workInvoiceRequest('?number='+encodeURIComponent(documentAction.dataset.workInvoiceNumber)));
    else await showWorkInvoiceList();
   }catch(error){toast(error.message);}
   return;
  }
  const edit=event.target.closest?.('[data-invoice-edit-access]');
  if(edit&&!clientMode){
   const row=accessRow(edit.dataset.invoiceEditAccess);
   if(row)editAccessLine(row);
   return;
  }
  const orderButton=event.target.closest?.('[data-invoice-prepare-order]');
  if(orderButton&&!clientMode&&!orderButton.disabled&&!preparing){
   const queue=()=>ActionLists.derive(db).filter(row=>row.stage==='invoice'&&previewable(row));
   const anchor=queue().find(row=>row.key===orderButton.dataset.invoicePrepareOrder);
   if(!anchor)return toast('Er staan geen factureerbare regels klaar voor deze order.');
   const customer=payerGroup(anchor);
   return prepareSelection(()=>queue().filter(row=>row.id===anchor.id&&payerGroup(row)===customer),orderButton);
  }
  const choose=event.target.closest?.('[data-invoice-payer-group]');
  const button=choose||event.target.closest?.('[data-invoice-prepare]');
  if(clientMode||!button||button.disabled||preparing)return;
  if(choose&&payerSelection)return prepareSelection(payerSelection,button,choose.dataset.invoicePayerGroup);
  if(!choose)return prepareSelection(snapshot,button);
 });

 let payerSelection=null;
 function openForDossier(rows,button){
  return prepareSelection(()=>rows().filter(previewable),button);
 }
 async function prepareSelection(source,button,payerKey){
  if(preparing)return;
  const groups=new Map();
  for(const row of source()){
   const key=payerGroup(row);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
  }
  if(!payerKey&&groups.size>1){
   payerSelection=source;
   showModal('Kies factuurontvanger', `<div class="actions">${[...groups].map(([key,rows])=>
    `<button type="button" class="btn" data-invoice-payer-group="${esc(key)}">${esc(payer(rows[0])?.name||rows[0].client)}${payer(rows[0])?.addressLabel?' · '+esc(payer(rows[0]).addressLabel):''} · ${rows[0].commission?'Provisie':'Factuur'} · ${rows.length} regels</button>`).join('')}</div>`);
   return;
  }
  const key=payerKey||groups.keys().next().value;
  const planned=groups.get(key)||[];
  if(!planned.length)return toast('Er staan geen factureerbare regels klaar.');
  const stamp=JSON.stringify(planned);
  const current=()=>source().filter(row=>payerGroup(row)===key);
  const label=button.textContent;
  preparing=true;
  button.disabled=true;
  button.textContent='Factuurgegevens controleren…';
  try{
   const proposal=await prepare(planned,async head=>{
    if(!await CustomerVAT.ensure(head,{fresh:true,invoice:true}))return null;
    return Directory.customer(Number(head.customerNumber),{invoice:true});
   },head=>CustomerVAT.resolve(head));
   if(stamp!==JSON.stringify(current()))throw Error('De orderregels of selectie zijn gewijzigd. Bereid de factuur opnieuw voor.');
   if(button.isConnected){registration={proposal,current,stamp,requestId:crypto.randomUUID()};preview(proposal);}
  }catch(error){toast(error.message);}
  finally{
   preparing=false;
   button.textContent=label;
   button.disabled=!source().length;
  }
 };

 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id==='work-invoice-list-filter'&&!clientMode){
   event.preventDefault();
   const data=new FormData(form);
   try{await showWorkInvoiceList({year:str(data.get('year')),route:str(data.get('route')),offset:Number(event.submitter?.value||0)});}
   catch(error){toast(error.message);}
   return;
  }
  if(form.id==='work-invoice-finalize'&&!clientMode){
   event.preventDefault();
   const current=registration;
   if(!current?.proposal?.rows.every(row=>row.accessBilling)||current.proposal.errors.length||preparing)return;
   const button=form.querySelector('[type=submit]'),error=form.querySelector('[data-work-invoice-error]');
   const values=new FormData(form),proposal=current.proposal;
   preparing=true;button.disabled=true;error.hidden=true;
   try{
    if(current.stamp!==JSON.stringify(current.current()))throw Error('De invoer is intussen gewijzigd. Bereid de factuur opnieuw voor.');
    const items=proposal.lines.map(({line,amount,tax,quantity},index)=>{
     const row=proposal.rows.find(entry=>entry.lines.some(item=>item.id===line.id));
     return {id:String(row.accessPlanId),subject:line.subject,quantity,amount,vatRate:tax.rate,
      po:row.head.po,customerReference:row.head.accessInvoiceSource.customerReference,
      deliveryDate:DateFields.iso(values.get('delivery-'+index))};
    });
    const address=Object.fromEntries(['name','contact','street','postalCode','city','country','paymentDays','vatNumber']
     .map(field=>[field,proposal.address[field]]));
    address.invoiceEmail=proposal.address.invoiceEmail||proposal.address.mailAddress;
    const invoice=await workInvoiceRequest('',{requestId:current.requestId,items,address,total:proposal.total});
    for(const row of proposal.rows)selected.delete(row.key);
    if(registration===current)registration=null;
    showIssuedInvoice(invoice);
    await CloudStorage.refreshAccessPlanning().catch(()=>{});
    if(view==='Overzicht')render();
   }catch(reason){error.textContent=reason.message;error.hidden=false;}
   finally{preparing=false;button.disabled=false;}
   return;
  }
  if(form.id!=='portal-invoice-register'||clientMode)return;
  event.preventDefault();
  const {proposal,current,stamp,requestId}=registration||{};
  if(!proposal||proposal.errors.length||proposal.rows.some(row=>row.accessBilling)||preparing)return;
  const button=form.querySelector('[type=submit]'),error=form.querySelector('[data-invoice-registration-error]');
  const fields=new FormData(form),address=proposal.address;
  const payload={requestId,number:str(fields.get('number')),recipient:{customerNumber:Number(proposal.payer.customerNumber),
   invoiceId:str(address.id),name:address.name,invoiceEmail:address.invoiceEmail||address.mailAddress},
   items:proposal.rows.flatMap(row=>row.lines.map(line=>({kind:row.commission?'commission':'line',order:row.id,id:line.id}))),
   taxLines:Object.fromEntries(proposal.lines.map(({line,tax})=>[line.id,{rate:tax.rate,code:tax.rule?.vatCode||tax.rule?.code||tax.rule?.id||''}])),
   commissionOrders:fields.getAll('commissionOrder'),sent:fields.has('sent'),booked:fields.has('booked'),
   yukiReference:fields.has('booked')?str(fields.get('yukiReference')):''};
  preparing=true;
  button.disabled=true;
  error.hidden=true;
  try{
   const number=await CloudStorage.registerInvoice(payload,()=>{
    if(stamp!==JSON.stringify(current()))throw Error('De selectie is gewijzigd. Bereid de factuur opnieuw voor.');
   });
   for(const row of proposal.rows)selected.delete(row.key);
   if(form.isConnected){ActionLists.openStage('invoice');preview(proposal,number);}
   registration=null;
   toast('Factuur '+number+' centraal geregistreerd.');
  }catch(reason){error.hidden=false;error.textContent=reason.message;}
  finally{preparing=false;button.disabled=false;}
 });

 return {previewable,openForDossier,issuedDocument,attachments,queue,queueOrderCount,prepare,selectable,commissionText,preview,rowWarnings};
})();
