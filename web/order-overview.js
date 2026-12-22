// Operational order sheet, grouped by work route and order number, using only available app records.
const OrderOverview=(()=>{
 const route=r=>['drij','drukwerk'].includes(String(r||'belettering').trim().toLowerCase())?'drukwerk':'belettering';
 const number=p=>p.orderNumber?String(p.orderNumber):String(p.order||p.id||'').split('-')[0];
 function location(p){
  const current=typeof OrderAddresses==='undefined'?undefined:OrderAddresses.activityDestination?.(p);
  if(current!==undefined){
   const address=current?.address;
   return typeof address==='string'?{title:current.use==='shipping'?'Verzendadres':'Op locatie',street:address,address}:
    {...address,title:current?.use==='shipping'?'Verzendadres':current?.source==='workshop'?'Bij Stunnenberg — werkplaats':'Op locatie',
     company:address?.name,address:current?OrderAddresses.destinationText(current):''};
  }
  const a=p.executionAddress||{},text=v=>String(v??'').trim();const legacy=text(p.address);const mode=p.executionMode||p.locationType||(text(p.action).toLowerCase().includes('locatie')?'locatie':/stunnenberg/i.test(legacy)||text(p.action).toLowerCase().includes('werkplaats')?'werkplaats':legacy||a.street?'locatie':'');const company=text(p.executionCompany||p.uitvoeringsnaam||a.name)||(mode==='werkplaats'?'Stunnenberg':'');let street=text(p.executionStreet||p.uitvoeringsadres||a.street)||legacy;if(mode==='locatie'&&/^werkplaats stunnenberg/i.test(street))street='';const postalCode=text(p.executionPostalCode||p.uitvoeringspcd||a.postalCode),city=text(p.executionCity||p.uitvoeringsplaats||a.city),contact=text(p.executionContact||p.uitvoeringscontact||a.contact),phone=text(p.executionPhone||p.uitvoeringstelefoon||a.phone),mobile=text(p.executionMobile||p.uitvoeringsgsm||a.mobile),email=text(p.executionEmail||p.uitvoeringsemail||a.email);const address=[company,street,[postalCode,city].filter(Boolean).join(' '),a.country].filter(Boolean).join('\n');return {mode,title:mode==='werkplaats'?'Bij Stunnenberg — werkplaats':mode==='locatie'?'Op locatie':mode==='verzenden'?'Verzendadres':'Uitvoeringslocatie',company,street,postalCode,city,contact,phone,mobile,email,address:address||'Adres nog niet ingevuld'};}
 function locationText(l){return [l.company,l.contact,l.street,[l.postalCode,l.city].filter(Boolean).join(' '),l.phone,l.mobile,l.email].filter(Boolean).join('\n')||'Uitvoeringsadres nog niet ingevuld';}
 function customerTiming(p){
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.customerTime||''))return '';
  if(p.customerTimeType==='start')return 'Start bij klant om '+p.customerTime;
  if(p.customerTimeType==='end')return 'Klaar bij klant om '+p.customerTime;
  return '';
 }
 function locationBlock(p){const l=location(p);return `<section class="box execution-summary"><span class="eyebrow">Uitvoeringsadres</span><h3>${esc(l.title)}</h3><p class="execution-address">${esc(locationText(l))}</p>${p.vehicle?`<p>${esc(p.vehicle)}</p>`:''}${customerTiming(p)?`<p><strong>${esc(customerTiming(p))}</strong></p>`:''}</section>`;}
 function data(id){if(clientMode)return null;const selected=db.plan?.find(p=>String(p.id)===String(id));if(!selected)return null;const n=number(selected),r=route(selected.route);const activities=db.plan.filter(p=>number(p)===n&&route(p.route)===r).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))||(a.sort||0)-(b.sort||0));const orders=(db.orders||[]).filter(o=>number({order:o.orderNumber||o.id})===n&&route(o.route)===r);const lineIds=[...new Set([...orders.map(o=>o.id),...activities.map(p=>p.order)])];const lines=lineIds.map(id=>({id,order:orders.find(o=>o.id===id)||null,activities:activities.filter(p=>p.order===id)}));return {selected,number:n,route:r,activities,lines};}
 function kv(items){return '<div class="kv">'+items.map(([k,v])=>`<div><span>${k}</span><strong>${esc(v||'Niet beschikbaar')}</strong></div>`).join('')+'</div>';}
 function body(d,{interactive=false}={}){const p=d.selected;return `<div class="order-work-sheet"><div class="document-top"><div class="document-brand"><img src="${window.location.origin}/assets/logo-stunnenberg.png" alt="Stunnenberg"></div><div><h2>Orderoverzicht ${esc(d.number)}</h2><p>${esc(p.client)} · ${esc(d.route)}</p></div></div><p class="note">Overzicht van alle beschikbare regels en planactiviteiten van deze order in de app. De activiteiten zijn demonstratiegegevens; een volledig Access-orderdossier is nog niet gekoppeld.</p><section class="box"><h3>Geselecteerd planitem ${esc(p.id)}</h3>${kv([['Orderregel',p.order],['Werkzaamheden',p.subject],['Werkdag',DateFields.show(p.date)],['Starttijd',p.start],['Monteurs / medewerker',p.people?.join(', ')],['Geplande uren',hour(p.hours)],['PO-nummer',d.lines.map(l=>l.order?.po).filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(', ')],['Instructies',p.instructions]])}</section>${interactive&&['Studio','Logistiek'].includes(p.dept)?'':locationBlock(p)}<h3>Orderregels (${d.lines.length})</h3>${interactive&&d.lines.some(l=>l.order)&&typeof OrderLabels!=='undefined'?`<div class="actions">${OrderLabels.orderButton(d.number,'',d.route)}</div>`: ''}${d.lines.map(l=>{const o=l.order,pr=l.activities[0];return `<section class="box"><h3>${esc(l.id)} · ${esc(o?.subject||pr?.subject||'Omschrijving ontbreekt')}</h3>${o?kv([['Aantal',o.qty],['Formaat',o.format],['Materiaal',o.material],['Gewenste levering',DateFields.show(o.due)],['PO-nummer',o.po]]):'<p class="subtext">Aantallen, materialen en overige orderregelgegevens zijn nog niet afzonderlijk ingelezen.</p>'}${pr?.description?`<p>${esc(pr.description)}</p>`:''}${interactive&&o&&typeof OrderLabels!=='undefined'?`<div class="actions">${OrderLabels.button(o)}</div>`:''}</section>`}).join('')}<h3>Alle beschikbare planactiviteiten (${d.activities.length})</h3><div class="table-scroll"><table class="order-print-table"><thead><tr><th>Dag / tijd</th><th>Regel / activiteit</th><th>Medewerker(s)</th><th>Uren</th><th>Uitvoering / instructie</th></tr></thead><tbody>${d.activities.map(a=>{const loc=location(a);return `<tr class="${a.id===p.id?'selected-plan-item':''}"><td>${esc(DateFields.show(a.date))}${a.start?'<br>'+esc(a.start):''}</td><td>${esc(a.order)}<br>${esc(a.dept)} · ${esc(a.action)}<small>${a.done?'Gereed':a.parked?'Geparkeerd':'Gepland'}${a.hard?' · Harde datum':''}</small></td><td>${esc(a.people?.join(', ')||'Niet ingedeeld')}</td><td>${hour(a.hours)}<small>${hour(a.worked||0)} gewerkt</small></td><td><strong>${esc(loc.title)}</strong><p class="execution-address">${esc(locationText(loc))}</p>${customerTiming(a)?`<p><strong>${esc(customerTiming(a))}</strong></p>`:''}${a.instructions?`<p>${esc(a.instructions)}</p>`:''}</td></tr>`}).join('')}</tbody></table></div><p class="subtext">Geselecteerd: planitem ${esc(p.id)}. Orderkoppeling gebruikt werkroute + ordernummer. Alleen operationele gegevens; interne tarieven en bankgegevens staan niet op dit werkoverzicht.</p></div>`;}
 function hour(n){return Number(n||0).toLocaleString('nl-NL',{minimumFractionDigits:2,maximumFractionDigits:2})+' u';}
 function invoiceDetails(planItem,orderNumber){
  if(typeof ActionLists==='undefined'||planItem.dept!=='Montage'||!planItem.done)return '';
  const issue=ActionLists.invoicePreparationIssue(db,planItem);
  if(!issue?.inQueue)return '';
  const form=issue.action==='po'?`<form id="al-po-form" data-order="${esc(orderNumber)}" data-next="invoice">
   <label for="order-overview-po"><span class="label">Ontvangen PO-nummer</span></label>
   <input class="field" id="order-overview-po" name="po" required maxlength="4000" aria-describedby="order-overview-invoice-issue">
   <p class="op-save-error" data-al-error hidden role="alert"></p>
   <div class="actions"><button type="submit" class="btn primary" name="operation" value="record" data-save-action>PO-nummer opslaan</button></div>
  </form>`:'';
  return `<section class="box"><h3>Orderdetails aanvullen</h3><p id="order-overview-invoice-issue">${esc(issue.reason)}</p>${form}</section>`;
 }
 function open(id){const d=data(id);if(!d)return;if(typeof ActionLists!=='undefined')ActionLists.trackOrder(d.number);showModal('Orderoverzicht '+(typeof DocumentNumbers==='undefined'?d.number:DocumentNumbers.order(d.number)),invoiceDetails(d.selected,d.number)+
 (typeof Planning!=='undefined'&&Planning.canComplete(d.selected)?'<div class="actions">'+Planning.completionButton(d.selected)+'</div>':'')+body(d,{interactive:true})+(typeof MontageReport==='undefined'?'':MontageReport.orderReports(d.activities))+(typeof FoilPlanning==='undefined'?'':FoilPlanning.orderLinks(d.activities))+`<div class="actions"><button class="btn primary" data-pprint="${d.selected.id}">Orderoverzicht afdrukken</button><button class="btn" data-popen="${d.selected.id}">Terug naar planitem</button></div>`,'Alle beschikbare orderregels en planning bij dit planitem.');}
 function print(id){const d=data(id);if(!d)return;const w=window.open('','_blank');if(!w){toast('Sta het openen van het afdrukvenster toe.');return;}w.opener=null;const html=`<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Orderoverzicht ${esc(d.number)}</title><style>body{font:12px Arial;color:#111;max-width:1000px;margin:25px auto;padding:20px;line-height:1.5}h2{font-size:23px}h3{font-size:15px}.document-top{display:flex;justify-content:space-between;align-items:center;gap:25px}.document-brand{background:#000;padding:15px;width:190px}.document-brand img{width:170px}.box{border:1px solid #ccc;padding:15px;margin:18px 0;break-inside:avoid}.kv{display:grid;grid-template-columns:1fr 1fr;gap:10px}.kv span{display:block;color:#555;font-size:11px}.kv strong{white-space:pre-wrap;overflow-wrap:anywhere}.execution-summary{border-left:5px solid #fac400}.execution-address{white-space:pre-wrap}.note{background:#fff5ce;padding:12px}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #bbb;padding:8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#eee}thead{display:table-header-group}tr{break-inside:avoid}td p{white-space:pre-wrap;margin:5px 0}small{display:block;color:#555}.selected-plan-item{background:#fff8da}.subtext{font-size:10px;color:#555}.print-controls{margin:20px 0}button{padding:12px 18px;border:0;background:#fac400;cursor:pointer}@media print{.print-controls{display:none}body{max-width:none;margin:0;padding:0}@page{size:A4;margin:12mm}.note,.selected-plan-item{background:none}}</style></head><body><div class="print-controls"><button onclick="window.print()">Afdrukken / opslaan als PDF</button></div>${body(d)}</body></html>`;w.document.write(html);w.document.close();}
 async function makeWorkPdf(d,library){
  const pdf=await library.PDFDocument.create();
  const bold=await pdf.embedFont(library.StandardFonts.HelveticaBold);
  const regular=await pdf.embedFont(library.StandardFonts.Helvetica);
  const selected=d.selected;
  let page,y;
  const newPage=()=>{page=pdf.addPage(library.PageSizes.A4);y=790;};
  const safe=(value,font)=>Array.from(String(value??'').normalize('NFC'),character=>{
   if(character==='\n')return character;
   try{font.encodeText(character);return character;}catch{return '?';}
  }).join('');
  function draw(value,{font=regular,size=11}={}){
   const lines=library.breakTextIntoLines(safe(value,font),[' ','-','/'],510,line=>font.widthOfTextAtSize(line,size));
   for(const line of lines){
    if(y<55)newPage();
    page.drawText(line,{x:42,y,size,font});
    y-=size+5;
   }
  }
  newPage();
  pdf.setTitle('Logistiek werkblad '+d.number);
  draw('Stunnenberg | Logistiek werkblad',{font:bold,size:16});
  draw('Order '+d.number+' · '+(selected.client||''),{font:bold,size:13});
  y-=8;
  const line=d.lines.find(entry=>String(entry.id)===String(selected.sourceLineId||selected.order))?.order;
  const orderLine=line?.lineNumber?d.number+'-'+line.lineNumber:selected.order;
  for(const [label,value] of [
   ['Orderregel',orderLine],['Regelomschrijving',selected.subject],['Werksoort',selected.action],['Machine',selected.machine],
   ['Werkdatum',DateFields.show(selected.date)],['Starttijd',selected.start],['Werktijd',hour(selected.hours)],
   ['Medewerker(s)',selected.people?.join(', ')],['Aantal',line?.qty],['Formaat',line?.format],['Materiaal',line?.material],
   ['Instructies',selected.instructions]
  ])if(value)draw(label+': '+value);
  return pdf.save();
 }
 async function openPdf(id){
  const order=data(id);
  if(!order)return;
  const popup=window.open('','_blank');
  if(!popup){toast('Sta het openen van de PDF toe.');return;}
  popup.opener=null;
  try{
   const bytes=await makeWorkPdf(order,await QuoteMailFile.loadPdf());
   const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
   if(popup.closed){URL.revokeObjectURL(url);return;}
   popup.location.replace(url);
   setTimeout(()=>URL.revokeObjectURL(url),600000);
  }catch{
   popup.close();
   toast('Het logistieke werkblad kon niet als PDF worden geopend.');
  }
 }
 return {location,locationText,locationBlock,customerTiming,data,body,open,print,openPdf,makeWorkPdf};
})();
