// Internal order lookup and detached quote drafts. No Access identifiers are allocated or changed.
const OrderSearch=(()=>{
 let query='',customerTerm='',descriptionTerm='',routeFilter='all',yearFilter='';
 let exactLookup=null;
 const exactNumber=()=>/^[1-9][0-9]{5,14}$/.test(query.trim())?query.trim():'';
 const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const hiddenRecord=row=>(typeof Dossiers!=='undefined'&&Dossiers.inactive?.(row))||norm(row?.status).trim()==='verwijderen';
 function hiddenOrder(group){
  const header=group.header||(!group.missingHead&&group.key.startsWith('access:102:')?group.sources[0]:null);
  if(header)return hiddenRecord(header);
  const orders=group.lines.filter(line=>line.order);
  return orders.length>0&&orders.every(line=>hiddenRecord(line.order));
 }
 const words=value=>norm(value).split(/\s+/).filter(Boolean);
 function includesWords(text,terms){
  const normalized=norm(text);
  return terms.every(word=>normalized.includes(word));
 }
 const route=r=>['drij','drukwerk'].includes(norm(r))?'Drukwerk':'Belettering';
 const orderNumber=r=>String(r.orderNumber||r.ordernummer||r.order||r.id||'').split('-')[0];
 const compareOrderNumbers=new Intl.Collator('nl',{numeric:true}).compare;
 const hasPrice=v=>v!==undefined&&v!==null&&v!==''&&Number.isFinite(Number(v));
 const generalTexts=s=>[s.generalDescription,s.algemene_omschrijving,s.algemene_orderomschrijving,s.algemeneOrderOmschrijving].filter(Boolean);
 const lineTexts=s=>[s.subject,s.orderregelOmschrijving,s.orderregelomschrijving,s.OrderregelOmschrijving,s.description].filter(Boolean);
 const identifierKeys=['po','POnummer','PONummer','ponummer','reference','referentieklant','REFERENTIEKLANT','klantreferentie','kenteken','contractnummer','chassisnummer','meldcode'];
 const numberKeys=['offertenummer','quoteNumber','invoice','invoiceNumber','factuurnummer','documentNumber'];
 const vehicleKeys={
  kenteken:['kenteken','plate','vehiclePlate'],
  contractnummer:['contractnummer','contractNumber'],
  chassisnummer:['chassisnummer','chassinummer','vin'],
  meldcode:['meldcode']
 };
 function vehicleValues(row,key){
  const aliases=vehicleKeys[key],nested=row.vehicleData;
  if(!aliases)return [];
  const sources=nested&&Object.hasOwn(nested,key)?[nested]:[nested,row,row.vehicleSpecs,row.customerInput?.vehicleSpecs];
  return [...new Set(sources.filter(Boolean).flatMap(source=>aliases.map(alias=>source[alias]))
   .filter(value=>value!==undefined&&value!==null&&String(value).trim()&&!['0','—','-'].includes(String(value).trim())))];
 }
 const identifiers=s=>[...identifierKeys.filter(key=>!Object.hasOwn(vehicleKeys,key)).map(k=>s[k]),
  ...Object.keys(vehicleKeys).flatMap(key=>vehicleValues(s,key))].filter(v=>v!==undefined&&v!==null&&v!==''&&String(v)!=='0');
 const compact=s=>norm(s).replace(/[^a-z0-9]/g,'');
 function queryRank(group,terms,identifier){
  if(!terms.length)return 1;
  const number=group.number==='0'?'':compact(group.number);
  if(identifier&&(number===identifier||compact(group.documentNumber)===identifier))return 3;
  const values=[group.accessEdit?.po,group.accessEdit?.customerReference,...group.sources.flatMap(row=>[...identifiers(row),...numberKeys.map(key=>row[key])])]
   .filter(value=>value&&value!=='0').flatMap(value=>{
    const text=String(value);
    const parts=text.split(/[,;|]|\s+\/\s+/);
    return (parts.length>1?[text,...parts]:parts).map(compact);
   }).filter(Boolean);
  if(identifier&&values.includes(identifier))return 2;
  const text=norm(group.text);
  return terms.every(word=>{
   const token=compact(word);
   return text.includes(word)||token&&(number.includes(token)||values.some(value=>value.includes(token)));
  })?1:0;
 }
 function vehicleText(row){
  if(!row)return '';
  const labels={kenteken:'Kenteken',contractnummer:'Contract',chassisnummer:'Chassis',meldcode:'Meldcode'};
  return Object.entries(labels).map(([key,label])=>{
   const values=vehicleValues(row,key);
   return values.length?`<span class="subtext">${label}: ${esc(values.join(' / '))}</span>`:'';
  }).join('');
 }
 const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
 function clean(value){
  return String(value??'')
   .replace(/<\/?(?:div|p|li|tr|td|th|br)\b[^>]*>/gi,' ')
   .replace(/<\/?[a-z][\w:-]*(?:\s[^>]*|\/)?>/gi,'')
   .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(entity,name)=>{
    if(name[0]!=='#')return entities[name.toLowerCase()];
    const hex=name[1].toLowerCase()==='x';
    const point=Number.parseInt(name.slice(hex?2:1),hex?16:10);
    return point>0&&point<=0x10ffff&&!(point>=0xd800&&point<=0xdfff)?String.fromCodePoint(point):entity;
   })
   .replace(/\s+/g,' ').trim();
 }
 function index(){
  if(clientMode)return [];
  if(typeof Planning!=='undefined')Planning.ensure();
  const imported=archiveGroups();
  const importedReady=typeof AccessOrders==='undefined'||AccessOrders.ready?.()!==false;
  const importedKeys=new Set(imported.map(group=>group.key));
  const groups=new Map(),headers=new Map((db.orderHeaders||[]).map(row=>[String(row.orderNumber),row]));
  function add(row,isOrder){
   const number=orderNumber(row),work=headers.get(number)?.documentRoute||route(row.route);
   if(!number)return;
   // A planning entry linked to an imported order is not the order's header.
   if(!isOrder&&row.accessArchiveKey&&(!importedReady||importedKeys.has(row.accessArchiveKey)))return;
   const key=work+':'+number;
   if(!groups.has(key))groups.set(key,{key,number,route:work,client:'',customerNumber:0,description:'',lines:[],sources:[]});
   const group=groups.get(key),customer=CustomerBrands.number(row);
   group.client=group.client||row.client||CustomerBrands.known.find(c=>c.id===customer)?.name||'';
   group.customerNumber=group.customerNumber||customer;
   if(isOrder)group.description=group.description||clean(generalTexts(row)[0]);
   group.sources.push(row);
   const id=String(isOrder?row.id:row.order);
   let line=group.lines.find(entry=>entry.id===id);
   if(!line){line={id,order:null,activities:[]};group.lines.push(line);}
   if(isOrder)line.order=row;
   else line.activities.push(row);
  }
  for(const order of db.orders||[])add(order,true);
  for(const task of db.plan||[])add(task,false);
  for(const group of groups.values()){
   const header=headers.get(group.number);
   if(header){
    group.header=header;
    group.documentNumber=header.documentNumber;
    group.documentYear=header.documentYear;
    const title=clean(generalTexts(header)[0]||header.title);
    group.sources.unshift({...header,generalDescription:title});
    group.description=title||group.description;
   }
   group.client=header?.client||group.client||'Klant nog niet gekoppeld';
   group.relatedNames=typeof BillingSetup==='undefined'||!header?[]:[...new Set(group.lines.flatMap(({order})=>order?
    [BillingSetup.endCustomer(header,order)?.name,BillingSetup.payer(header,order)?.name]:[]).filter(Boolean))];
   group.text=[group.number,group.documentNumber,group.client,group.description,...group.relatedNames,...group.sources.flatMap(row=>[
    ...generalTexts(row),...lineTexts(row),...identifiers(row),row.offertenummer,row.quoteNumber,row.invoice,row.factuurnummer,
    row.po,row.POnummer,row.reference,row.referentieklant,row.vehicle,row.kenteken
   ])].filter(Boolean).join(' ');
   group.referenceTotal=group.lines.every(line=>line.order&&hasPrice(line.order.price))?
    group.lines.reduce((sum,line)=>sum+Number(line.order.price),0):null;
  }
  const realNumbers=new Set(imported.filter(group=>group.number!=='0').map(group=>group.route+':'+group.number));
  const centralGroups=new Set([...groups.values()].filter(group=>group.lines.some(line=>line.order?.central)).map(group=>group.key));
  return [...imported.filter(group=>group.key.startsWith('access:102:')||!centralGroups.has(group.route+':'+group.number)),
   ...[...groups.values()].filter(group=>centralGroups.has(group.key)||!realNumbers.has(group.key))]
   .sort((a,b)=>compareOrderNumbers(b.number,a.number)||a.route.localeCompare(b.route));
 }
 let indexedArchive=null,archiveByKey=new Map(),visibleLimit=100;
 function archiveGroups(){
  const groups=typeof AccessOrders==='undefined'?[]:AccessOrders.groups();
  if(groups!==indexedArchive){
   for(const group of groups){
    group.text=[group.number,group.client,group.description,group.accessEdit?.po,group.accessEdit?.customerReference,...group.sources.flatMap(row=>[
     ...generalTexts(row),...lineTexts(row),...identifiers(row),row.invoice,row.quoteNumber,row.po,row.reference
    ])].filter(Boolean).join(' ');
   }
   archiveByKey=new Map(groups.map(group=>[group.key,group]));
   indexedArchive=groups;
  }
  return groups;
 }
 function find(key){
  if(key?.startsWith('access:102:')){archiveGroups();return archiveByKey.get(key);}
  return index().find(g=>g.key===key);
 }
 function hasTerms(terms={}){return [terms.query??query,terms.customer??customerTerm,terms.description??descriptionTerm,terms.year??yearFilter].some(value=>String(value).trim().length>0);}
 function search(terms={}){
  if(!hasTerms(terms))return [];
  const queryText=terms.query??query,identifier=compact(queryText),queryWords=words(queryText);
  const customerWords=words(terms.customer??customerTerm),descriptionWords=words(terms.description??descriptionTerm);
  const work=terms.route??routeFilter,year=String(terms.year??yearFilter).trim(),ranked=[[],[],[]];
  for(const group of index()){
   if(hiddenOrder(group))continue;
   if(work!=='all'&&group.route!==work)continue;
   if(year&&!orderYears(group).has(year))continue;
   if(customerWords.length&&![group.client,...(group.relatedNames||[]),...group.sources.map(row=>row.client)].some(name=>includesWords(name,customerWords)))continue;
   if(descriptionWords.length&&!group.sources.some(row=>[...generalTexts(row),...lineTexts(row)].some(text=>includesWords(clean(text),descriptionWords))))continue;
   const rank=queryRank(group,queryWords,identifier);
   if(rank)ranked[rank-1].push(group);
  }
  return ranked[2].concat(ranked[1],ranked[0]);
 }
 function orderYears(group){
  const parsed=typeof DocumentNumbers==='undefined'?null:DocumentNumbers.parse(group.documentNumber||group.number);
  const known=group.documentYear||parsed?.year;
  if(known)return new Set([String(known)]);
  return new Set(group.sources.map(row=>String(row.orderDate||row.createdAt||row.date||'')).map(value=>
   /^\d{4}-/.test(value)?value.slice(0,4):DateFields.show(value).match(/\b\d{2}-\d{2}-(\d{4})\b/)?.[1]).filter(Boolean));
 }
 function sourceValue(g,keys){return [...new Set(g.sources.flatMap(s=>keys.map(k=>s[k])).filter(v=>v!==undefined&&v!==null&&v!==''&&v!==0&&v!=='0'&&v!=='—'))].join(', ');}
 function statusText(value){
  return ({ordered:'Order',order:'Order',vervallen:'Vervallen',zeroinvoice:'0-factuur',invoiced:'Gefactureerd',invoicepending:'Te factureren',partialinvoice:'Deelfactuur',productiondone:'Gereedgemeld',ready:'Offerte',sent:'Wacht op fiat',approved:'Goedgekeurd',new:'Aanvraag',calc:'Te calculeren'})[norm(value).trim()]||value;
 }
 function sourceDate(group){
  const date=group.sources.map(row=>row.orderDate||row.createdAt).find(Boolean);
  return String(date||'').replace(/^(\d{4}-\d{2}-\d{2})T.*$/,'$1');
 }
 function results(){
  if(!hasTerms())return '<p class="empty">Vul een klantnaam, omschrijving, nummer of voertuigkenmerk in om orders te zoeken.</p>';
  const exact=exactLookup?.number===exactNumber()?exactLookup:null;
  const rows=search();
  if(exact?.pending&&!rows.some(row=>row.number===exact.number))return '<p class="empty" role="status">Order ophalen uit Supabase…</p>';
  if(exact?.error&&!rows.some(row=>row.number===exact.number))return `<p class="empty" role="alert">${esc(exact.error)}</p>`;
  const exactLoaded=typeof AccessOrders!=='undefined'&&exactNumber()&&AccessOrders.groups().some(group=>group.number===exactNumber());
  const notice=typeof AccessOrders==='undefined'||exactLoaded?
   '':AccessOrders.loadError?.()||'';
  if(!rows.length&&!exactLoaded&&typeof AccessOrders!=='undefined'&&AccessOrders.ready?.()===false)return notice;
  if(!rows.length)return '<p class="empty">Geen order gevonden met deze combinatie. Controleer de zoekwoorden en het filter op werksoort.</p>';
  return `${notice}<div class="table-scroll"><table class="order-search-table"><thead><tr>
   <th class="row-number" scope="col">#</th><th class="order-search-action" scope="col">Actie</th>
   <th scope="col">Klant / nummers</th><th scope="col">Omschrijving</th>
   <th scope="col">Status / orderdatum</th><th class="money" scope="col">Orderbedrag excl. btw</th>
  </tr></thead><tbody>${rows.slice(0,visibleLimit).map((group,index)=>{
   const quote=sourceValue(group,['offertenummer','quoteNumber']);
   const invoice=sourceValue(group,['invoice','factuurnummer']);
   const reference=group.accessEdit?[group.accessEdit.po,group.accessEdit.customerReference].filter(Boolean).join(' · '):
    sourceValue(group,['po','POnummer','PONummer','ponummer','reference','referentieklant','REFERENTIEKLANT','klantreferentie']);
   const vehicleQuery=compact(query);
   const matching=vehicleQuery?group.lines.filter(({order})=>order&&['kenteken','chassisnummer'].some(key=>
    vehicleValues(order,key).some(value=>compact(value).includes(vehicleQuery)))):[];
   const plates=[...new Set(group.sources.flatMap(row=>vehicleValues(row,'kenteken')))];
   const statuses=[...new Set(group.sources.filter(row=>!hiddenRecord(row)).map(row=>statusText(row.status)).filter(Boolean))].join(', ');
   const orderDate=sourceDate(group),count=group.lines.filter(entry=>entry.order&&!hiddenRecord(entry.order)).length;
   const records=count+(count===1?' regel':' regels');
   return `<tr><td class="row-number" data-label="#">${index+1}</td>
    <td class="order-search-action"><button type="button" class="btn primary small" data-order-preview="${esc(group.key)}">Openen</button></td>
    <td><strong>${esc(group.client)}</strong><small>Order ${esc(group.documentNumber||group.number)}</small>
     ${quote?`<small>Offerte ${esc(quote)}</small>`:''}${invoice?`<small>Factuur ${esc(invoice)}</small>`:''}</td>
    <td><strong>${esc(group.description||'Orderomschrijving ontbreekt')}</strong>
     <small>${esc(records+' · '+group.route)}</small>
     ${matching.length?matching.map(({id,order})=>`<small>Regel ${esc(order.lineNumber||id)} · ${esc([...vehicleValues(order,'kenteken'),...vehicleValues(order,'chassisnummer')].join(' · '))}</small>`).join(''):
      plates.length?`<small>Kenteken ${esc(plates.join(' / '))}</small>`:''}
     ${reference?`<small>PO / referentie ${esc(reference)}</small>`:''}</td>
    <td>${esc(statuses||'—')}${orderDate?`<small>${esc(DateFields.show(orderDate))}</small>`:''}
     ${group.partial?'<small>Access-deelexport</small>':group.lines.some(line=>line.order)?'':'<small>Alleen planning</small>'}</td>
    <td class="money">${group.referenceTotal==null?'—':money(group.referenceTotal)}</td></tr>`;
  }).join('')}</tbody></table></div>
  <p class="table-foot">${rows.length} ${rows.length===1?'order':'orders'}</p>${rows.length>visibleLimit?'<button type="button" class="btn small" data-order-search-more>Meer resultaten tonen</button>':''}`;
 }
 function fetchSearchOrders({submit=false}={}){
  if(typeof AccessOrders==='undefined'||!hasTerms())return;
  const number=exactNumber();
  if(!number){
   exactLookup=null;
   if(submit||!/^[0-9]{1,5}$/.test(query.trim())||customerTerm||descriptionTerm||yearFilter)void AccessOrders.ensure();
   return;
  }
  if(AccessOrders.groups().some(group=>group.number===number))return;
  if(exactLookup?.number===number&&(!submit||exactLookup.pending))return;
  const lookup={number,pending:true,error:''};
  exactLookup=lookup;
  void AccessOrders.lookup(number).then(async groups=>{
   if(!groups.length)await AccessOrders.ensure();
  }).catch(reason=>{
   lookup.error=reason.message||'Order ophalen mislukt.';
  }).finally(()=>{
   lookup.pending=false;
   if(lookup!==exactLookup||view!=='Orders zoeken')return;
   const output=document.querySelector('#order-search-results');
   if(output)output.innerHTML=results();
  });
 }
 function page(){
  if(clientMode)return '<p class="empty">Alleen voor intern gebruik.</p>';
  fetchSearchOrders();
  return `<section class="heading order-search-heading"><div><h1>Orders zoeken en kopiëren</h1></div></section>
   <p class="subtext">Een kopie wordt een nieuw concept. Controleer prijzen en onderdelen opnieuw.</p>
   <section class="panel order-search-page">
    <form id="order-search-form" class="order-search-controls">
     <label><span class="label">Deel klantnaam</span><input class="field" name="customer" data-order-search value="${esc(customerTerm)}" placeholder="Bijvoorbeeld DSE"></label>
     <label><span class="label">Deel order- of orderregelomschrijving</span><input class="field" name="description" data-order-search value="${esc(descriptionTerm)}" placeholder="Bijvoorbeeld Caddy"></label>
     <label><span class="label">Nummer, PO, klantreferentie of voertuigkenmerk</span><input class="field" name="query" data-order-search value="${esc(query)}" placeholder="Bijvoorbeeld Dord-27-0001 of V-89-PXG"><span class="subtext">Zoek ook op kenteken of chassisnummer.</span></label>
     <div class="actions search-actions"><button class="btn primary" type="submit">Zoeken</button><button class="btn" type="button" data-order-search-reset>Wissen</button></div>
     <details class="wide"><summary>Filter op werksoort en jaar</summary><div class="form-grid"><label><span class="label">Werksoort</span><select class="field" name="route" data-order-search>
      <option value="all">Alle werksoorten</option>${['Belettering','Drukwerk','Combi'].map(r=>`<option ${routeFilter===r?'selected':''}>${r}</option>`).join('')}
     </select></label><label><span class="label">Orderjaar</span><input class="field" name="year" type="number" min="1900" max="2099" data-order-search value="${esc(yearFilter)}" placeholder="Bijvoorbeeld 2027"></label></div></details>
    </form>
    <div id="order-search-results">${results()}</div>
   </section>`;
 }
 let tableScroll=0,openedResult=null;
 const resultTable=()=>document.querySelector('#order-search-results .table-scroll');
 function rememberTable(){
  const table=resultTable();
  if(table) tableScroll=table.scrollLeft||0;
 }
 function restoreTable(){
  if(clientMode||view!=='Orders zoeken')return;
  const table=resultTable();
  if(table) table.scrollLeft=tableScroll;
 }
 function restoreOpenedOrder(){
  const point=openedResult;
  openedResult=null;
  if(!point||view!=='Orders zoeken'||clientMode)return;
  restoreTable();
  const button=Array.from(resultTable()?.querySelectorAll?.('[data-order-preview]')||[]).find(row=>row.dataset.orderPreview===point.key);
  button?.focus({preventScroll:true});
  window.scrollTo(point.x,point.y);
 }
 function open(key){
  const g=find(key);
  if(!g)return;
  if(view==='Orders zoeken'){
   rememberTable();
   openedResult={key,x:window.scrollX||0,y:window.scrollY||0};
  }
  const header=(db.orderHeaders||[]).find(h=>String(h.orderNumber)===g.number);
  if(header&&g.lines.some(l=>l.order&&(db.orders||[]).includes(l.order))&&typeof OrderConversion!=='undefined'){
   return OrderConversion.show(g.number,{editable:true});
  }
  return preview(key);
 }
 function previewSequence(line,index){
  const row=line.order||{},sequence=Number(row.lineNumber||row.volgnr||row.volgnummer);
  return Number.isSafeInteger(sequence)&&sequence>0?sequence:index+1;
 }
 function lineToolbar(total,hidden){
  return `<div class="order-line-visibility">
   <h3>Orderregels <span class="subtext" data-visible-order-line-count>(${total-hidden})</span></h3>
   ${hidden?`<button type="button" class="btn small" data-order-line-toggle data-total="${total}" data-hidden="${hidden}"
    aria-controls="order-lines-list" aria-expanded="false">Onzichtbare regels zichtbaar</button>`:''}
  </div>`;
 }
 function setLineVisibility(button,visible){
  const list=document.getElementById(button.getAttribute('aria-controls'));
  if(!list)return;
  for(const row of list.querySelectorAll('[data-inactive-order-line]'))row.hidden=!visible;
  const empty=list.querySelector('[data-visible-order-lines-empty]');
  if(empty)empty.hidden=visible;
  const {total,hidden}=button.dataset;
  button.closest('.order-line-visibility').querySelector('[data-visible-order-line-count]').textContent=
   '('+(Number(total)-(visible?0:Number(hidden)))+')';
  button.setAttribute('aria-expanded',String(visible));
  button.textContent=visible?'Onzichtbare regels verbergen':'Onzichtbare regels zichtbaar';
 }
 function previewLines(lines,groupKey){
  const allHidden=lines.length&&lines.every(line=>hiddenRecord(line.order));
  return `<div id="order-lines-list" class="table-scroll"><table class="order-preview-lines">
   <colgroup><col class="order-preview-number"><col><col class="order-preview-status"><col class="order-preview-total"><col class="order-preview-invoice"></colgroup>
   <thead><tr><th scope="col">Volgnr.</th><th scope="col">Omschrijving</th><th scope="col">Status</th><th scope="col" class="money">Regeltotaal</th><th scope="col">Factuurnummer</th></tr></thead>
   <tbody>${lines.map((line,index)=>{
    const row=line.order||{};
    const number=previewSequence(line,index);
    const description=lineTexts(row).map(clean).find(Boolean)||clean(line.activities?.[0]?.subject)||'Nog invullen';
    const status=norm(row.status)==='factuur'?'Gefactureerd':statusText(row.status)||'—';
    const amount=[row.price,row.orderregelBedrag,row.regeltotaal].find(value=>value!==null&&value!==undefined&&
     String(value).trim()!==''&&Number.isFinite(Number(value)));
    const invoice=[row.invoiceNumber,row.factuurnummer,row.invoice].map(value=>String(value??'').trim())
     .find(value=>/^(?:[a-z]{0,12}[-/ ]*)?\d[\w/-]*$/i.test(value)&&!/^0+(?:-factuur)?$/i.test(value));
    const articles=(row.accessDetails||[]).map(entry=>entry.data).filter(data=>data?.artikel_omschrijving);
    const articleList=articles.length?`<ul aria-label="Artikelen">${articles.map(article=>
     `<li>${esc(clean(article.artikel_omschrijving))}${article.werksoort?' · '+esc(clean(article.werksoort)):''}</li>`).join('')}</ul>`:'';
    const label=typeof OrderLabels==='undefined'?'':OrderLabels.button(line.order,groupKey);
    const clipboard=typeof CalculationClipboard==='undefined'?'':CalculationClipboard.lookupButton(groupKey,line.id);
    const dimensions=[Number(row.qty)>0?'Aantal '+esc(row.qty):'',row.format?esc(row.format):''].filter(Boolean).join(' · ');
    const details=(dimensions?`<p>${dimensions}</p>`:'')+vehicleText(row)+articleList+label+clipboard;
    return `<tr id="order-preview-line-${index}"${hiddenRecord(row)?' data-inactive-order-line hidden':''}><th scope="row">${number}</th><td><strong class="order-preview-description">${esc(description)}</strong>
     ${details?`<details class="order-preview-details"><summary>Regeldetails</summary>${details}</details>`:''}</td><td>${esc(status)}</td>
     <td class="money">${amount===undefined?'—':money(Number(amount))}</td><td>${esc(invoice||'')}</td></tr>`;
   }).join('')}</tbody></table>${allHidden?'<p class="empty" data-visible-order-lines-empty>Geen zichtbare orderregels.</p>':''}</div>`;
 }
 function orderContactText({name,mobile}={}){
  const person=String(name??'').trim(),gsm=String(mobile??'').trim();
  return [person&&person!=='0'?person:'',/\d/.test(gsm)&&!/^0+$/.test(gsm)?'GSM '+gsm:''].filter(Boolean).join(' · ');
 }
 function orderIdentity(number,client,contact){
  const details=orderContactText(contact);
  return `<div class="order-identity">
   <h2>Order <span class="order-heading-number">${esc(number)}</span>${client?` <strong class="order-identity-client">${esc(client)}</strong>`:''}</h2>
   <p class="order-identity-contact" data-order-preview-contact${details?'':' hidden'}>${esc(details)}</p>
  </div>`;
 }
 function preview(key){
  if(clientMode)return;
  const g=find(key);
  if(!g)return;
  const heading='Order '+(g.documentNumber||g.number),archiveKey=key.startsWith('access:102:')?key:'';
  const header=g.missingHead?null:g.sources[0];
  const contact={name:header?.orderContact,mobile:header?.orderMobile};
  const projects=archiveKey&&typeof OrderProjects!=='undefined'?
   {orderNumber:g.number,archiveKey,projectFolders:g.projectFolders}:null;
  if(typeof ActionLists!=='undefined')ActionLists.trackOrder(g.number,{client:g.client,title:g.description,reference:g.documentNumber});
  const invoices=g.partial?g.sources.filter(row=>row.sourceTable==='t_facturen'):[];
  const label=typeof OrderLabels==='undefined'?'':OrderLabels.orderButton(g.number,g.key);
  const copy=g.lines.length?`<button class="btn small" data-order-copy="${esc(g.key)}">Kopiëren naar nieuwe offerte</button>`:'';
  showModal(heading,`<div class="order-preview-screen">
   ${g.partial?'<p class="note">De orderkop ontbreekt. De beschikbare regels en facturen staan hieronder.</p>':''}
   ${projects?OrderProjects.panel(projects,'',false):''}
   <div class="order-preview-toolbar">
    ${lineToolbar(g.lines.length,g.lines.filter(line=>hiddenRecord(line.order)).length)}
    ${g.referenceTotal!=null?`<span>Orderbedrag <strong>${money(g.referenceTotal)}</strong></span>`:''}
    ${label||copy?`<div class="actions">${label}${copy}</div>`:''}
   </div>
   ${previewLines(g.lines,g.key)}
   ${typeof Planning==='undefined'?'':Planning.orderPanel()}
   ${invoices.length?`<section class="box"><h3>Facturen bij deze order</h3>${invoices.map(row=>
    `<p>Factuur ${esc(row.invoice)} · ${DateFields.show(row.invoiceDate)} · ${money(row.invoiceAmount)} excl. btw</p>`).join('')}</section>`:''}
   ${typeof AccessOrders==='undefined'?'':AccessOrders.editOrder?.(g)||''}
  </div>`,'','',`${orderIdentity(g.documentNumber||g.number,g.client,contact)}
   <p class="order-preview-title" data-order-preview-title>${esc(g.description||'Orderomschrijving ontbreekt')}</p><p>${esc(g.route)}</p>`);
  if(archiveKey&&header&&header.orderMobile===undefined&&typeof AccessOrders.lookup==='function'){
   const node=document.querySelector?.('[data-order-preview-contact]');
   if(node)void AccessOrders.lookup(g.number).then(rows=>{
    const data=rows.find(row=>row.key===archiveKey)?.sources[0];
    if(!node.isConnected||!data)return;
    node.textContent=orderContactText({name:data.orderContact,mobile:data.orderMobile});
    node.hidden=!node.textContent;
   }).catch(()=>{});
  }
  if(projects)void OrderProjects.hydrate(projects,document.querySelector('[data-order-projects]'));
  if(typeof Planning!=='undefined'){
   const lines=new Map(g.lines.map((line,index)=>[String(line.order?.sourceOrderregelId??line.id),{index,number:previewSequence(line,index)}]));
   void Planning.hydrateOrderPanel(g.number,archiveKey,lines);
  }
 }
 function calculationSource(l){if(l.order?.zonweringDetails||['calculation','vehicleCalculation','displayCalculation','clothCalculation','printCalculation'].some(k=>l.order?.[k]))return l.order;const id=l.order?.requestId||l.order?.sourceRequestId;return id?db.requests.find(r=>r.id===id):null;}
 function clipboardSource(key,id){
  const group=find(key),line=group?.lines.find(row=>row.id===id);
  const calculation=line&&calculationSource(line);
  if(!calculation)return null;
  return {...calculation,...line.order,subject:line.order?.subject||calculation.subject,route:line.order?.route||calculation.route||group.route};
 }
 function headerForm(g,existing=null,repeat=null){const d=existing||{},title=repeat?'Voertuigregel herhalen':existing?'Hoofdgegevens aanpassen':'Nieuwe offerte op basis van order '+g.number;const client=d.client||g.client,number=d.customerNumber||g.customerNumber;showModal(title,`<form id="order-copy-form" data-source="${esc(g?.key||'')}" data-dossier="${esc(d.id||'')}" data-repeat-line="${esc(repeat?.id||'')}">
 ${repeat?`<p><strong>${esc(repeat.subject)}</strong> · regel ${esc(repeat.id)}</p>${vehicleText(repeat)}
 ${typeof BillingSetup==='undefined'?'':BillingSetup.endCustomerSummary(g.header,repeat)}
 ${repeat.vehicleFolderPath?`<p class="subtext">${esc(repeat.vehicleFolderPath)}</p>`:''}`:''}<div class="form-grid">${typeof Directory!=='undefined'?Directory.customerFields():`<label><span class="label">Klantnaam *</span><input class="field" name="client" required></label><label><span class="label">Klantnummer</span><input class="field" name="customerNumber" type="number"></label>`}<label class="wide"><span class="label">Algemene offerteomschrijving *</span><input class="field" name="title" required value="${esc(d.title||repeat?.subject||g.description)}"></label><label><span class="label">Nieuw PO- / inkoopnummer (optioneel)</span><input class="field" name="po" value="${esc(d.po||'')}"></label>${typeof Directory!=='undefined'?Directory.contactFields():['Name','Phone','Mobile','Email'].map((k,i)=>`<label><span class="label">${['Contactpersoon','Telefoon','Mobiel','E-mail'][i]}</span><input class="field" name="contact${k}"></label>`).join('')}</div><p class="subtext">Een nieuw concept in de app; er wordt nog geen officieel Access-offertenummer uitgegeven.</p><div class="actions"><button class="btn primary" type="submit" ${existing?'data-save-action':'data-add-action'}>${existing?'Wijzigingen opslaan':'Nieuw offerteconcept maken'}</button><button class="btn" data-action="close" type="button">Annuleren</button></div></form>`);const f=document.querySelector('#order-copy-form');for(const [k,v] of Object.entries({client,customerNumber:number||'',contactName:d.contactName||'',contactPhone:d.contactPhone||'',contactMobile:d.contactMobile||'',contactEmail:d.contactEmail||''})){const el=f?.querySelector?.('[name='+k+']');if(el)el.value=v;}if(!existing&&number&&typeof Directory!=='undefined')Directory.prefill(f,number);}
 function resetCalculations(r){for(const k of ['calculation','vehicleCalculation','displayCalculation','clothCalculation','printCalculation'])if(r[k]){r[k].reviewed=false;r[k].final='';if('description' in r[k])r[k].description=r.description;if('dynamic' in r[k])r[k].dynamic=false;if(r[k].planned)for(const name of Object.keys(r[k].planned))r[k].planned[name]=0;if(r[k].travel?.route)r[k].travel.route=null;}for(const k of ['calculationResult','vehicleResult','displayResult','clothResult','printResult'])delete r[k];r.status='calc';r.version=1;r.missing='Gekopieerd concept: controleer materialen, prijzen, aantallen en werkzaamheden opnieuw.';}
 function copy(key,values,{repeatLineId}={}){if(clientMode)throw Error('Alleen intern beschikbaar.');const g=find(key);if(!g)throw Error('Bronorder niet gevonden.');const lines=repeatLineId?g.lines.filter(entry=>entry.id===repeatLineId&&entry.order&&!hiddenRecord(entry.order)&&typeof BillingSetup!=='undefined'&&BillingSetup.vehicle(entry.order)):g.lines;
 if(!lines.length)throw Error('Deze orderkop heeft geen orderregels in de bron.');const no=Number(values.customerNumber||0)||CustomerBrands.number({client:values.client});if(lines.some(l=>l.order?.type==='zonwering')&&!Zonwering.allowed(no))throw Error('Deze klant heeft geen toestemming voor zonwering.');const d=Dossiers.create({...values,client:values.client||g.client,title:values.title||g.description,customerNumber:no});d.copySource={orderNumber:g.number,route:g.route,partial:!!g.partial,copiedAt:new Date().toISOString()};
 for(const l of lines){const o=l.order||{},source=calculationSource(l),first=l.activities[0],lineRoute=route(o.route||source?.route||first?.route||g.route),sourceType=MaterialWishes.article(o.type||source?.type||'');const type=source?.calculation?.workThirdParty||source?.calculation?.interiorWrap||MaterialWishes.types(lineRoute).includes(sourceType)||sourceType==='zonwering'&&Zonwering.allowed(d.customerNumber)?sourceType:'';const r={id:repeatLineId?'A-R'+crypto.randomUUID():'A-'+(Math.max(1048,...db.requests.map(r=>Number(String(r.id).split('-')[1])).filter(Number.isFinite))+1),client:d.client,customerNumber:d.customerNumber,brand:d.customerNumber===3932?(o.brand||'Algemeen'):'',subject:clean(o.subject||source?.subject||first?.subject||'Nieuwe regel'),route:lineRoute,type,qty:o.qty??source?.qty??'',format:o.format||source?.format||'',material:o.material||source?.material||'Nog te bepalen',description:clean(o.description||source?.description||first?.subject||o.subject||''),date:new Date().toISOString().slice(0,10),due:'In overleg',dueISO:'',po:d.po,files:[],materialCost:0,production:0,hours:0,rate:75,margin:30,version:1,status:'calc',history:['Nieuw offerteconcept gekopieerd uit order '+g.number+' · '+DateFields.timestamp(new Date())],copySource:{orderNumber:g.number,route:lineRoute,lineId:l.id,partial:!!g.partial,sourceOrderId:g.orderId||null},copiedReferencePrice:hasPrice(o.price)?Number(o.price):null};for(const k of ['materialRef','laminateRef','panelRef','panelWithPrint','panelWithCutText','materialWish','executionMode','executionAddressId','executionAddress'])if((source||o)[k]!==undefined)r[k]=structuredClone((source||o)[k]);if(d.customerNumber!==g.customerNumber){r.executionMode='';delete r.executionAddress;delete r.executionAddressId;}for(const k of ['calculation','vehicleCalculation','displayCalculation','clothCalculation','printCalculation'])if(source?.[k])r[k]=structuredClone(source[k]);if(source?.zonweringDetails)r.zonweringDetails=source.zonweringDetails.map(x=>({...structuredClone(x),localId:crypto.randomUUID(),zonweringDetailId:null}));if(o.accessDetails?.length)r.accessSourceDetails=structuredClone(o.accessDetails);
 if(repeatLineId){
  const end=BillingSetup.endCustomer(g.header,o);
  if(end)d.billingSetup={endCustomer:structuredClone(end)};
  r.vehicleData={...structuredClone(o.vehicleData||{})};
  for(const field of Object.keys(vehicleKeys)){
   const value=vehicleValues(o,field)[0];
   if(value!==undefined)r.vehicleData[field]=value;
  }
  const lease=BillingSetup.leaseName(o);
  if(lease)r.vehicleData.leasemaatschappij=lease;
  if(o.vehicleFolderPath&&d.customerNumber===g.customerNumber)r.repeatVehicleFolderPath=o.vehicleFolderPath;
 }
 resetCalculations(r);if(g.partial)r.missing='Access-deelexport: controleer ontbrekende orderregels en bouw de calculatie opnieuw op. Oude bedragen dienen alleen als referentie.';Dossiers.attach(r,d.id);db.requests.unshift(r);}
 return d;}
 function repeat(number,id){
  const group=index().find(group=>group.number===String(number)&&group.lines.some(entry=>entry.id===id));
  const line=group?.lines.find(entry=>entry.id===id)?.order;
  if(!line||hiddenRecord(line)||typeof BillingSetup==='undefined'||!BillingSetup.vehicle(line))throw Error('Open een actieve voertuigregel.');
  headerForm(group,null,line);
 }
 function needsInfo(r){return !!r?.copySource&&!r.calculation?.workThirdParty&&!r.calculation?.interiorWrap&&(!r.type||!Number.isFinite(Number(r.qty))||Number(r.qty)<=0||!String(r.format||'').trim());}
 function editLine(id,calculate=false){if(clientMode)return;const r=db.requests.find(r=>r.id===id);if(!r?.copySource)return;const types=[...MaterialWishes.types(r.route),...(Zonwering.allowed(r.customerNumber)?['zonwering']:[])];showModal('Offertegegevens van de regel',`<form id="copied-line-form" data-id="${id}" data-calculate="${calculate?'yes':'no'}"><p class="note">Vul de productgegevens aan. Controleer daarna ook de aantallen, formaten en kosten in de calculatie.</p><div class="form-grid"><label class="wide"><span class="label">Regelomschrijving *</span><input class="field" name="subject" required value="${esc(r.subject)}"></label><label><span class="label">Artikelsoort *</span><select class="field" name="type" required><option value="">Selecteer een artikelsoort</option>${types.map(t=>`<option value="${t}" ${r.type===t?'selected':''}>${esc(MaterialWishes.label(t))}</option>`).join('')}</select></label><label><span class="label">Aantal *</span><input class="field" name="qty" type="number" min="1" step="1" required value="${esc(r.qty)}"></label><label><span class="label">Formaat (breedte × hoogte) *</span><input class="field" name="format" required value="${esc(r.format)}"></label><label><span class="label">Materiaal / uitvoering</span><input class="field" name="material" value="${esc(r.material)}"></label><label><span class="label">Gewenste leverdatum (optioneel)</span><input class="field" name="due" data-date placeholder="dd-mm-jjjj" value="${esc(DateFields.show(r.dueISO))}"></label><label class="wide"><span class="label">Toelichting</span><textarea class="field" name="description">${esc(r.description)}</textarea></label></div><div class="actions"><button class="btn primary" type="submit" data-save-action>${calculate?'Opslaan en calculeren':'Wijzigingen opslaan'}</button><button class="btn" type="button" data-dossier-open="${r.dossierId}">Terug naar regels</button></div></form>`);}
 function updateLine(r,v){if(!String(v.subject||'').trim()||!String(v.format||'').trim()||!Number.isInteger(Number(v.qty))||Number(v.qty)<=0)throw Error('Vul omschrijving, aantal en formaat in.');if(!MaterialWishes.types(r.route).includes(v.type)&&!(v.type==='zonwering'&&Zonwering.allowed(r.customerNumber)))throw Error('Kies een geldige artikelsoort.');if(r.type!==v.type)for(const k of ['calculation','vehicleCalculation','displayCalculation','clothCalculation','printCalculation'])delete r[k];Object.assign(r,{subject:v.subject.trim(),type:v.type,qty:Number(v.qty),format:v.format.trim(),material:String(v.material||'').trim()||'Nog te bepalen',description:String(v.description||'').trim(),dueISO:DateFields.iso(v.due),due:DateFields.show(v.due)||'In overleg'});const dims=r.format.match(/^\s*(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)\s*$/i);for(const k of ['displayCalculation','clothCalculation','printCalculation'])if(r[k]){r[k].qty=r.qty;if(dims){r[k].unit='cm';r[k].width=Calculation.decimal(dims[1])*Calculation.unitScale(dims[3].toLowerCase());r[k].height=Calculation.decimal(dims[2])*Calculation.unitScale(dims[3].toLowerCase());}else {r[k].width='';r[k].height='';}}if(r.type==='stickers'&&r.vehicleCalculation?.prints?.length===1){const p=r.vehicleCalculation.prints[0];p.qty=r.qty;p.unit='cm';p.itemWidth=dims?Calculation.decimal(dims[1])*Calculation.unitScale(dims[3].toLowerCase()):'';p.length=dims?Calculation.decimal(dims[2])*Calculation.unitScale(dims[3].toLowerCase()):'';}resetCalculations(r);r.missing='Productgegevens aangepast. Controleer aantallen en formaat ook in de overgenomen calculatieonderdelen.';}
 function headerEdit(id){if(clientMode)return;const d=Dossiers.get(id);if(!d?.copySource)return;headerForm({key:'',number:d.copySource.orderNumber,description:d.title,client:d.client,customerNumber:d.customerNumber},d);}
 function updateHeader(d,v){const n=Number(v.customerNumber||0)||CustomerBrands.number({client:v.client});if(!String(v.client||'').trim()||!String(v.title||'').trim()||!Number.isSafeInteger(n)||n<0)throw Error('Vul klant en algemene omschrijving in.');if(Dossiers.lines(d.id).some(r=>r.type==='zonwering')&&!Zonwering.allowed(n))throw Error('Deze klant heeft geen toestemming voor zonwering.');const customerChanged=n!==d.customerNumber;if(customerChanged){d.customerAddress=null;d.customerVat=null;d.invoiceAddress=null;d.invoiceId='';d.contactId='';}for(const k of ['client','title','po','contactName','contactPhone','contactMobile','contactEmail'])d[k]=String(v[k]||'').trim();d.customerNumber=n;for(const k of ['customerAddress','customerVat','invoiceAddress','invoiceId','contactId'])if(v[k]!==undefined)d[k]=v[k];for(const r of Dossiers.lines(d.id)){r.client=d.client;r.customerNumber=n;r.po=d.po;if(customerChanged){r.executionMode='';delete r.executionAddress;delete r.executionAddressId;}if(n!==3932)r.brand='';}}
 function removeLine(id,confirm=false){if(clientMode)return;const r=db.requests.find(r=>r.id===id);if(!r?.copySource)return;if(!confirm)return showModal('Regel uit concept verwijderen',`<p>${esc(r.subject)}</p><button class="btn primary" data-order-remove-confirm="${id}">Regel verwijderen</button><button class="btn" data-dossier-open="${r.dossierId}">Annuleren</button>`);const dossier=r.dossierId;db.requests=db.requests.filter(x=>x.id!==id);Dossiers.lines(dossier).forEach((x,i)=>x.lineNumber=i+1);save();render();Dossiers.open(dossier);}
 document.addEventListener('input',e=>{if(clientMode||!e.target.matches?.('[data-order-search]'))return;visibleLimit=100;const f=e.target.closest('form');query=f.querySelector('[name=query]').value;customerTerm=f.querySelector('[name=customer]').value;descriptionTerm=f.querySelector('[name=description]').value;routeFilter=f.querySelector('[name=route]').value;yearFilter=f.querySelector('[name=year]')?.value||'';fetchSearchOrders();document.querySelector('#order-search-results').innerHTML=results();});
 document.addEventListener('change',e=>{if(clientMode||!e.target.matches?.('select[data-order-search]'))return;visibleLimit=100;routeFilter=e.target.value;document.querySelector('#order-search-results').innerHTML=results();});
 document.addEventListener('click',e=>{if(clientMode)return;if(e.target.closest?.('[data-order-search-more]')){visibleLimit+=100;document.querySelector('#order-search-results').innerHTML=results();return;}const b=e.target.closest?.('[data-order-preview],[data-order-copy],[data-order-edit-line],[data-order-edit-header],[data-order-remove-line],[data-order-remove-confirm],[data-order-search-reset]');if(!b)return;if(b.dataset.orderPreview){try{open(b.dataset.orderPreview);}catch(error){toast(error.message||'Order openen mislukt.');}}if(b.dataset.orderCopy){const g=find(b.dataset.orderCopy);if(g)headerForm(g);}if(b.dataset.orderEditLine)editLine(b.dataset.orderEditLine);if(b.dataset.orderEditHeader)headerEdit(b.dataset.orderEditHeader);if(b.dataset.orderRemoveLine)removeLine(b.dataset.orderRemoveLine);if(b.dataset.orderRemoveConfirm)removeLine(b.dataset.orderRemoveConfirm,true);if(b.hasAttribute('data-order-search-reset')){query=customerTerm=descriptionTerm=yearFilter='';exactLookup=null;routeFilter='all';render();}});
 const repeats=new WeakMap();
 async function storeRepeat(form,values){
  const button=form.querySelector('button[type="submit"]');
  if(button.disabled)return;
  button.disabled=true;
  try{
   let pending=repeats.get(form);
   if(!pending){
    const draft=copy(form.dataset.source,values,{repeatLineId:form.dataset.repeatLine});
    const line=db.requests.find(row=>row.dossierId===draft.id);
    db.dossiers=db.dossiers.filter(row=>row.id!==draft.id);
    db.requests=db.requests.filter(row=>row.id!==line.id);
    pending={draft,line};
    repeats.set(form,pending);
   }
   await CloudStorage.saveRepeatedVehicle(pending.draft,pending.line,form.dataset.repeatLine);
   form.dataset.created=pending.draft.id;
   openCopiedDossier(Dossiers.get(pending.draft.id));
   toast('Herhaalconcept centraal opgeslagen.');
  }catch(error){
   if([400,409,422].includes(error.status))repeats.delete(form);
   throw error;
  }finally{button.disabled=false;}
 }
 document.addEventListener('submit',async e=>{if(!['order-search-form','order-copy-form','copied-line-form'].includes(e.target.id))return;e.preventDefault();if(clientMode)return;const f=e.target;try{if(f.id==='order-search-form'){yearFilter=String(new FormData(f).get('year')||'');fetchSearchOrders({submit:true});document.querySelector('#order-search-results').innerHTML=results();return;}if(f.id==='order-copy-form'){if(f.dataset.created){Dossiers.open(f.dataset.created);return;}let v=Object.fromEntries(new FormData(f));if(typeof Directory!=='undefined')v=Directory.enrich(v,f);if(f.dataset.repeatLine){await storeRepeat(f,v);return;}let d;if(f.dataset.dossier){d=Dossiers.get(f.dataset.dossier);if(!d?.copySource)throw Error('Concept niet gevonden.');updateHeader(d,v);}else{d=copy(f.dataset.source,v);f.dataset.created=d.id;}
 if(save()===false)throw Error('Het concept kon niet worden opgeslagen.');openCopiedDossier(d);toast('Offerteconcept opgeslagen. Controleer de regels en calculaties.');return;}const r=db.requests.find(r=>r.id===f.dataset.id);if(!r?.copySource)throw Error('Regel niet gevonden.');const raw=new FormData(f);if(raw.get('due')&&!DateFields.iso(raw.get('due')))throw Error('Gebruik dd-mm-jjjj voor de leverdatum.');updateLine(r,Object.fromEntries(raw));save();render();if(f.dataset.calculate==='yes')openDetail(r.id,'calculatie',true);else Dossiers.open(r.dossierId);}catch(err){toast(err.message);}});
 document.addEventListener('click',event=>{
  if(clientMode)return;
  const button=event.target.closest?.('[data-order-line-toggle]');
  if(button)return setLineVisibility(button,button.getAttribute('aria-expanded')!=='true');
  const link=event.target.closest?.('a[href^="#order-preview-line-"]');
  if(!link||!document.getElementById(link.hash.slice(1))?.hidden)return;
  const toggle=link.closest('.order-preview-screen')?.querySelector('[data-order-line-toggle]');
  if(toggle)setLineVisibility(toggle,true);
 });
 return {index,search,find,repeat,vehicleText,vehicleValues,page,preview,rememberTable,restoreTable,restoreOpenedOrder,statusText,hiddenRecord,lineToolbar,orderIdentity,copy,clipboardSource,needsInfo,editLine,updateLine,headerEdit,updateHeader};
})();
function openCopiedDossier(d){view='Aanvragen';filter='all';route='all';search='';render();Dossiers.open(d.id);}
function openOrderSearchFromLink(){if(clientMode||window.location?.hash!=='#orders-zoeken')return;view='Orders zoeken';render();}
window.addEventListener?.('hashchange',openOrderSearchFromLink);openOrderSearchFromLink();
