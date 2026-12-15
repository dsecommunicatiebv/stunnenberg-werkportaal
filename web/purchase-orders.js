const PurchaseOrders=(()=>{
 const views=['Bestellen','Nieuwe bestelling','Oude bestelling zoeken','Materialen','Prijzen updaten'];
 const storageKey='st-purchase-orders-v1',pageSize=20;
 const prices={each:'Eenheidsprijs',roll:'Stuks-/rolprijs',meter:'Meterprijs',fixed:'Vaste prijs per stuk'};
 const units={'stuk':'each','rol':'roll','m':'meter','m²':'each','plaat':'each','doos':'each','verpakking':'each','cartridge':'fixed'};
 const types=['Snijfolie','Glasfolie','Printfolie','Laminaat','Applicatiefolie','Spuitfolie','Maskeerpapier','Plaatmateriaal','Accessoires','Onderdelen','Anders'];
 const typeNames={snijfolie:'Snijfolie',glasfolie:'Glasfolie',printfolie:'Printfolie',laminaat:'Laminaat',applicatie:'Applicatiefolie',spuitfolie:'Spuitfolie',maskeerpapier:'Maskeerpapier',accessoire:'Accessoires'};
 const strings=['description','type','mainGroup','group','format','article','brand','color','code','supplier','supplierAccount','supplierEmail','advice','orderNumber','customer','work'];
 const fmt=value=>DateFields.timestamp(value,{time:true});
 const str=v=>String(v??'').trim();
 const key=v=>str(v).toLocaleLowerCase('nl-NL');
 const alphabetical=new Intl.Collator('nl',{sensitivity:'base'}).compare;
 const amount=v=>str(v)===''||!/^\d+(?:[.,]\d+)?$/.test(str(v))?null:Number(str(v).replace(',','.'));
 const display=v=>v===null||v===undefined?'—':money(Number(v));
 const toInput=v=>v===null||v===undefined?'':String(v).replace('.',',');
 const preferred=(...options)=>options.map(amount).find(v=>v>0)??null;
 const pending=record=>record.status==='open';
 const validEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
 let draft,sourceStamp,autoOrderFields={},articleQuery='',articleType='',articlePage=0,historyQuery='',historyPage=0;

 function nextWorkday(now=new Date()){
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const d=new Date(today+'T12:00:00Z');
  do{d.setUTCDate(d.getUTCDate()+1);}while([0,6].includes(d.getUTCDay()));
  return d.toISOString().slice(0,10);
 }
 const dispatchClock=new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
 });
 const dispatchDay=new Intl.DateTimeFormat('nl-NL',{
  timeZone:'UTC',weekday:'long'
 });
 function nextDispatch(now=new Date()){
  const parts=Object.fromEntries(dispatchClock.formatToParts(now).map(({type,value})=>[type,value]));
  const day=new Date(Date.UTC(+parts.year,+parts.month-1,+parts.day,12));
  const weekday=day.getUTCDay(),minutes=+parts.hour*60 + +parts.minute;
  const cutoff=weekday===5?14*60+30:15*60+30;
  if(weekday===0||weekday===6||minutes>=cutoff){
   do{day.setUTCDate(day.getUTCDate()+1);}while([0,6].includes(day.getUTCDay()));
  }
  return dispatchDay.format(day)+' '+DateFields.show(day.toISOString().slice(0,10))+' om '+(day.getUTCDay()===5?'14.30':'15.30')+' uur';
 }
 function fresh(){
  return {type:'Anders',quantity:'1',unit:'stuk',priceType:'each',deliveryDate:DateFields.show(nextWorkday())};
 }
 function records(){
  const saved=JSON.parse(localStorage.getItem(storageKey)||'[]');
  if(!Array.isArray(saved))throw Error('De bestellijst kon niet worden gelezen.');
  return saved;
 }
 function write(rows){localStorage.setItem(storageKey,JSON.stringify(rows));}
 function total(row){
  const q=amount(row.quantity),p=amount(row[row.priceType]);
  return q===null||q<=0||p===null||!Number.isSafeInteger(Math.round(q*p*100))?null:Math.round(q*p*100)/100;
 }
 function clean(values){
  const row=Object.fromEntries(strings.map(k=>[k,str(values[k])]));
  if(!row.description||!row.supplier)throw Error('Vul de omschrijving en leverancier in.');
  if(!/^\d+$/.test(row.orderNumber)||!Number.isSafeInteger(Number(row.orderNumber))||Number(row.orderNumber)<=0)throw Error('Vul een geldig ordernummer in.');
  if(row.supplierEmail&&!validEmail(row.supplierEmail))throw Error('Controleer het bestelmailadres.');
  if(!types.includes(row.type)||!Object.hasOwn(units,values.unit)||!Object.hasOwn(prices,values.priceType))throw Error('Kies een artikelsoort, eenheid en prijssoort.');
  if(values.unit==='m'&&values.priceType!=='meter'||values.unit==='rol'&&values.priceType!=='roll')throw Error('Gebruik bij meters de meterprijs en bij rollen de rolprijs.');
  row.deliveryDate=DateFields.iso(values.deliveryDate);
  if(!row.deliveryDate)throw Error('Vul een geldige gewenste leverdatum in.');
  for(const name of ['quantity','width',...Object.keys(prices)]){
   row[name]=amount(values[name]);
   if(str(values[name])&&(row[name]===null||!Number.isFinite(row[name])))throw Error('Controleer de aantallen, rolbreedte en prijzen.');
  }
  row.unit=values.unit;
  row.priceType=values.priceType;
  row.pickup=values.pickup===true;
  row.beforeTen=values.beforeTen===true;
  row.materialRef=str(values.materialRef);
  if(values.orderLineId)row.orderLineId=str(values.orderLineId);
  row.total=total(row);
  if(row.total===null)throw Error('Vul een hoeveelheid boven nul en een prijs voor de gekozen prijssoort in.');
  return row;
 }

 function foilOrderData(article){
  if(article.centralRevision)return {
   length:article.rollLength,advice:article.orderAdvice,each:article.unitPrice,roll:article.supplierRollPrice,
   brand:article.brand,supplierEmail:article.supplierEmail
  };
  const cut=article.kind==='snijfolie';
  const group=cut&&typeof FoilPrices!=='undefined'?FoilPrices.match(article).record:null;
  const groupRequired=cut&&['147','186'].includes(String(article.supplierId));
  const priceId=group?.id??(!cut||!groupRequired&&article.linked?article.priceId:null);
  const imported=typeof PurchaseRollLengths==='undefined'||!priceId?null:PurchaseRollLengths[priceId];
  const direct=priceId&&String(priceId)===String(article.priceId);
  const length=cut?preferred(group?.rollLength,imported,direct?article.rollLength:null,article.supplierRollMeters):
   preferred(article.supplierRollMeters,article.rollLength,imported);
  const importedAdvice=typeof PurchaseFoilOrderAdvice==='undefined'||!priceId?'':PurchaseFoilOrderAdvice[priceId];
  const raw=article.sourceRecord||{};
  const advice=group?.orderAdvice||importedAdvice||(direct||!cut?article.orderAdvice||raw.besteladvies||raw.bestelAdvies:'');
  const [unitPrice,agreementPrice]=typeof PurchaseFoilOrderPrices==='undefined'||!priceId?[]:PurchaseFoilOrderPrices[priceId]||[];
  const each=preferred(group?.unitPrice,unitPrice,direct||!cut?article.unitPrice??raw.eenheidsprijs:null);
  const roll=preferred(article.supplierRollPrice,group?.rollPriceAgreement,agreementPrice,
   direct||!cut?article.rollPriceAgreement??raw.rolprijs_afspraak:null);
  const importedBrand=typeof PurchaseFoilBrands==='undefined'||!priceId?'':PurchaseFoilBrands[priceId];
  const brand=group?.brand||importedBrand||(direct||!cut||article.supplierVariant?article.brand||raw.merk:'');
  const supplierEmail=direct||!cut?raw.bestelemail||raw.bestelEmail:'';
  return {length,advice,each,roll,brand,supplierEmail,priceId};
 }
 async function fillSupplierDetails(article,current){
  if(article.central&&typeof MaterialCatalog!=='undefined'&&!str(current.supplierEmail)){
   const email=MaterialCatalog.defaultSupplierEmail(article.supplierId);
   const field=document.querySelector('#purchase-form [name=supplierEmail]');
   if(email&&field)field.value=current.supplierEmail=email;
  }
  const params=new URLSearchParams();
  if(/^\d+$/.test(str(article.supplierId)))params.set('id',article.supplierId);
  if(/^\d+$/.test(str(article.priceId)))params.set('priceId',article.priceId);
  if(!params.size)return;
  try{
   const response=await fetch('/api/purchase/supplier-account?'+params,{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)return;
   const result=await response.json();
   const form=document.querySelector('#purchase-form');
   if(draft!==current||clientMode||!form||str(draft.supplier)!==str(article.supplier))return;
   for(const [field,value] of [['supplierAccount',result.account],['supplierEmail',result.supplierEmail]]){
    if(!str(draft[field])&&typeof value==='string')form.elements[field].value=draft[field]=value;
   }
  }catch{
   // Keep manual entry available when ordering details cannot be looked up.
  }
 }
 function catalog(){
  const foil=MasterData.records('foils',AccessCatalog.materials,null,'ref').map(a=>{
   const width=amount(a.width),{length,advice,each,roll,brand,supplierEmail,priceId}=foilOrderData(a);
   const wholeRoll=(a.supplierVariant||String(a.supplierId)==='147'&&['printfolie','laminaat'].includes(a.kind))&&a.supplierRollMeters&&a.supplierRollPrice;
   const unit=a.centralRevision?(a.purchaseUnit==='m2'?'m²':a.purchaseUnit):wholeRoll?'rol':'m';
   const priceType=units[unit]||'each';
   const centralEach=a.centralRevision&&priceType==='each'&&a.purchaseUnit===a.unit?amount(a.purchasePrice):each;
   const type=a.hoofdgroep==='Folie'&&a.materiaalgroep==='Glasfolie'?'Glasfolie':typeNames[a.kind]||'Anders';
   return {materialRef:'foil:'+a.ref,catalogRef:a.ref,central:!!a.centralRevision,type,
    mainGroup:type==='Glasfolie'?'Folie':typeNames[a.kind],group:type==='Glasfolie'?'Glasfolie':a.group,
    article:a.orderNumber,description:a.name,supplier:a.supplier,supplierId:a.supplierId,supplierEmail,priceId,advice,
    color:a.color,code:a.code,width,brand,format:length?(width?width.toLocaleString('nl-NL')+' cm × ':'')+length.toLocaleString('nl-NL')+' m':'',
    unit,priceType,meter:amount(a.price),each:centralEach,roll};
  });
  const panel=MasterData.records('panels',PanelCatalog.materials,null,'ref').map(a=>({
   materialRef:'panel:'+a.ref,catalogRef:a.ref,central:!!a.centralRevision,type:'Plaatmateriaal',mainGroup:'Plaatmateriaal',group:a.group,description:a.name,
   article:a.orderNumber||'',supplier:a.supplier,supplierId:a.supplierId,supplierEmail:a.supplierEmail,color:a.color,code:a.code,
   format:a.width&&a.plateLength?[a.width,a.plateLength].join(' × ')+' cm':a.format,
   unit:a.centralRevision?(a.purchaseUnit==='m2'?'m²':a.purchaseUnit):a.unit==='m2'?'m²':'plaat',
   priceType:'each',each:amount(a.centralRevision&&a.purchaseUnit===a.unit?a.purchasePrice:a.purchaseUnit==='plaat'?a.unitPrice:a.price)
  }));
  return [...foil,...panel];
 }
 function matches(values,query){
  const haystack=values.map(key).join(' ');
  return key(query).split(/\s+/).every(word=>haystack.includes(word));
 }
 const findArticles=(rows,q,type)=>rows.filter(a=>(!type||a.type===type)&&matches(
  [a.article,a.type,a.description,a.supplier,a.group,a.brand,a.color,a.code],q
 )).sort((a,b)=>alphabetical(str(a.supplier),str(b.supplier))||alphabetical(a.description,b.description));
 function selectArticle(current,a){
  const base={...fresh(),id:current.id,orderNumber:current.orderNumber,...(current.orderLineId?{orderLineId:current.orderLineId}:{}),customer:current.customer,work:current.work,
   quantity:current.quantity,deliveryDate:current.deliveryDate,pickup:current.pickup,beforeTen:current.beforeTen};
  for(const field of [...strings,'width','unit','priceType','materialRef'])if(field in a)base[field]=a[field]??'';
  for(const field of Object.keys(prices))base[field]=toInput(a[field]);
  return base;
 }

 function openSpokenDraft(ref,meters){
  if(clientMode)return;
  const article=catalog().find(item=>item.materialRef===ref);
  if(!article)throw Error('Dit artikel is niet meer beschikbaar. Zoek het opnieuw.');
  draft=selectArticle({...fresh(),quantity:article.unit==='m'?String(meters).replace('.',','):''},article);
  sourceStamp='';
  autoOrderFields={};
  closeModal();
  view='Nieuwe bestelling';
  render();
  void fillSupplierDetails(article,draft);
  document.querySelector('#purchase-form [name=quantity]')?.focus();
  if(article.unit!=='m')toast('Gevraagd: '+meters+' m. Controleer het besteladvies en vul de hoeveelheid in '+article.unit+' in.');
 }

 function selectOptions(options,value){
  return options.map(([id,label])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(label)}</option>`).join('');
 }
 function pager(index,count,attr){
  if(count<=pageSize)return '';
  return `<div class="purchase-tools"><button type="button" class="btn small" ${attr}="${index-1}" ${index===0?'disabled':''}>Vorige</button>
   <span>Pagina ${index+1} van ${Math.ceil(count/pageSize)}</span>
   <button type="button" class="btn small" ${attr}="${index+1}" ${(index+1)*pageSize>=count?'disabled':''}>Volgende</button></div>`;
 }
 function articleAction(article,{edit=false}={}){
  const name=[article.description,article.supplier,article.article].filter(Boolean).join(' · ');
  if(edit)return `<button type="button" class="btn primary small purchase-edit-button" data-purchase-edit-material="${esc(article.catalogRef)}"
    aria-label="Bewerken ${esc(name)}" ${typeof MaterialCatalog!=='undefined'&&!MaterialCatalog.ready()?'disabled':''}>Bewerken</button>`;
  return `<button type="button" class="btn primary small" data-purchase-article="${esc(article.materialRef)}"
    aria-label="${esc(name)} gebruiken voor bestelling">Bestellen</button>`;
 }
 function articleResults(){
  if(!str(articleQuery)&&!articleType&&view!=='Materialen')return '<p class="empty">Vul een zoekterm in of kies een materiaalsoort.</p>';
  const all=findArticles(catalog(),articleQuery,articleType);
  const index=Math.max(0,Math.min(articlePage,Math.ceil(all.length/pageSize)-1));
  const rows=all.slice(index*pageSize,(index+1)*pageSize);
  if(!rows.length)return '<p class="empty">Geen artikelen gevonden.</p>';
  const materials=view==='Materialen';
  return `<p class="purchase-count">${all.length} ${all.length===1?'artikel':'artikelen'}</p>
   <div class="table-scroll"><table><thead><tr><th scope="col" class="purchase-edit-cell" aria-label="Actie"></th><th>Artikel</th><th>Soort</th><th>Omschrijving</th><th>Leverancier</th>
   <th>Eenheid</th><th>Inkoopprijs</th><th>Kleur</th><th>Breedte</th>${materials?'':'<th></th>'}</tr></thead><tbody>
   ${rows.map(a=>`<tr><td class="purchase-edit-cell">${articleAction(a,{edit:true})}</td><td>${esc(a.article||'—')}</td><td>${esc(a.type)}</td><td><strong>${esc(a.description)}</strong></td>
    <td>${esc(a.supplier||'—')}</td><td>${esc(a.unit)}</td><td>${display(a[a.priceType])}</td><td>${esc(a.color||'—')}</td>
    <td>${a.width?esc(a.width)+' cm':'—'}</td>${materials?'':`<td>${articleAction(a)}</td>`}</tr>`).join('')}
   </tbody></table></div>${pager(index,all.length,'data-purchase-article-page')}`;
 }
 function articleSearch(){
  return `<section class="panel purchase-panel"><h2>${view==='Materialen'?'Materialencatalogus':'Zoek artikel'}</h2>
   ${view==='Materialen'&&typeof MaterialCatalog!=='undefined'?'<p class="subtext">'+esc(MaterialCatalog.status())+'</p>':''}
   <form id="purchase-article-search" class="purchase-search" role="search">
    <label><span class="label">Zoekterm</span><input class="field" name="query" value="${esc(articleQuery)}" placeholder="Artikel, omschrijving, leverancier of kleur"></label>
    <label><span class="label">Materiaalsoort</span><select class="field" name="type">${selectOptions([['','Alle soorten'],...types.toSorted(alphabetical).map(t=>[t,t])],articleType)}</select></label>
    <button type="submit" class="btn primary">Zoeken</button>
   </form>
   <div id="purchase-article-results" aria-live="polite">${articleResults()}</div>
  </section>`;
 }

 function input(name,label,options=''){
  return `<label><span class="label">${label}</span><input class="field" name="${name}" value="${esc(draft[name]??'')}" ${options}></label>`;
 }
 function select(name,label,options){
  return `<label><span class="label">${label}</span><select class="field" name="${name}">${selectOptions(options,draft[name])}</select></label>`;
 }
 function check(name,label){
  return `<label class="calc-check"><input name="${name}" type="checkbox" ${draft[name]?'checked':''}> ${label}</label>`;
 }
 function editor(){
  return `<section class="panel purchase-panel" id="purchase-editor">
   <div class="purchase-heading"><h2>${draft.id?'Bestelling bewerken':'De bestelling'}</h2>
    <button type="button" class="btn small" data-purchase-new>Leeg formulier</button></div>
   <form id="purchase-form">
    <div class="purchase-editor">
     <fieldset><legend>Artikel en leverancier</legend>
      <label class="wide"><span class="label">Omschrijving *</span><textarea class="field" name="description" maxlength="300" rows="2" required>${esc(draft.description||'')}</textarea></label>
      ${select('type','Artikelsoort',types.map(t=>[t,t]))}
      ${input('article','Bestelcode leverancier','maxlength="80"')}
      ${input('mainGroup','Hoofdgroep','maxlength="80"')}${input('group','Groep','maxlength="80"')}
      ${input('format','(Rol)formaat','maxlength="80"')}${input('width','Rolbreedte (cm)','inputmode="decimal"')}
      ${input('brand','Merk','maxlength="80"')}${input('color','Kleur','maxlength="80"')}${input('code','Kleur- / artikelcode','maxlength="80"')}
      ${input('supplier','Leverancier *','required maxlength="120"')}${input('supplierAccount','Ons klantnummer','maxlength="80"')}
      ${input('supplierEmail','Bestelmail','type="email" maxlength="200"')}
     </fieldset>
     <fieldset><legend>Hoeveelheid en levering</legend>
      ${select('unit','Besteleenheid *',Object.keys(units).map(u=>[u,u]))}
      ${input('advice','Besteladvies','maxlength="250"')}
      ${input('quantity','Hoeveelheid *','required inputmode="decimal"')}
      ${select('priceType','Prijssoort *',Object.entries(prices))}
      ${Object.entries(prices).map(([name,label])=>input(name,label+' (€ excl. btw)','inputmode="decimal"')).join('')}
      <div class="purchase-total wide"><span>Totaal inkoop excl. btw</span><output data-purchase-total>${display(total(draft))}</output></div>
      ${input('orderNumber','Ordernummer *','required inputmode="numeric" maxlength="18"'+(draft.orderLineId?' readonly':''))}
      ${draft.orderLineId?`<p class="subtext">Herstelregel ${esc(draft.orderLineId)}</p>`:''}
      ${input('customer','Klant','maxlength="120"')}${input('work','Werk','maxlength="250"')}
      ${input('deliveryDate','Gewenste leverdatum *','required data-date')}
      ${check('pickup','Afhalen')}${check('beforeTen','Gewenst vóór 10.00 uur')}
     </fieldset>
    </div>
    <p class="op-save-error" data-purchase-error hidden role="alert"></p>
    <div class="actions"><button type="submit" class="btn primary" data-save-action>Bestelling opslaan</button>
     ${draft.id?'<button type="button" class="btn" data-purchase-delete>Verwijderen</button>':''}</div>
   </form>
  </section>`;
 }

 function supplierGroups(rows){
  const suppliers=new Map();
  for(const row of rows){
   const id=key(row.supplier);
   if(!id)continue;
   const group=suppliers.get(id)||{id,name:row.supplier,open:[],lastSent:''};
   if(pending(row))group.open.push(row);
   if(row.sentAt>group.lastSent)group.lastSent=row.sentAt;
   suppliers.set(id,group);
  }
  return [...suppliers.values()].sort((a,b)=>a.name.localeCompare(b.name,'nl'));
 }
 function dispatch(rows){
  const groups=supplierGroups(rows);
  return `<section class="panel purchase-panel"><h2>Verzending per leverancier</h2>
   <p class="purchase-note">Gewenst schema (Nederlandse tijd) · maandag t/m donderdag 15.30 uur · vrijdag 14.30 uur. <strong>Eerstvolgend volgens schema: ${esc(nextDispatch())}</strong></p>
   <p class="purchase-note">Concept · automatische verzending vereist centrale bestellijsten en een gekoppelde bedrijfsmailbox.</p>
   ${groups.map(g=>`<div class="purchase-supplier"><strong>${esc(g.name)}</strong>
    <span>${g.open.length} open</span><span>Laatste verzending ${g.lastSent?esc(fmt(new Date(g.lastSent))):'nog niet geregistreerd'}</span>
    ${g.open.length?`<button type="button" class="btn small" data-purchase-mail="${esc(g.id)}">Bestelmail voorbereiden</button>`:''}</div>`).join('')||
   '<p class="empty">Nog geen bestellingen per leverancier.</p>'}
   <div class="actions"><button type="button" class="btn primary" data-purchase-batch
    ${groups.some(g=>g.open.length)?'':'disabled'}>Alle bestellingen direct doen</button></div></section>`;
 }
 function ordersTable(rows,open=false,showAction=true){
  if(!rows.length)return `<p class="empty">${open?'Geen openstaande bestellingen.':'Geen bestellingen gevonden.'}</p>`;
  return `<div class="table-scroll"><table><thead><tr><th>Order</th><th>Artikel / omschrijving</th><th>Leverancier</th>
   <th>Aantal</th><th>Gewenste levering</th><th>Inkoop excl. btw</th><th>Status</th>${showAction?'<th></th>':''}</tr></thead><tbody>
  ${rows.map(r=>`<tr><td><strong>${esc(r.orderNumber)}</strong><br>${esc(r.customer)}</td>
   <td>${esc(r.article||'—')}<br>${esc(r.description)}</td><td>${esc(r.supplier)}</td><td>${esc(r.quantity)} ${esc(r.unit)}</td>
   <td>${esc(DateFields.show(r.deliveryDate))}</td><td>${display(r.total)}</td><td>${pending(r)?'Open':'Verzonden'}${r.sentAt?'<br>'+esc(fmt(new Date(r.sentAt))):''}</td>
   ${showAction?`<td><button type="button" class="btn small" data-purchase-open="${esc(r.id)}" aria-label="${pending(r)?'Bewerk':'Bekijk'} ${esc(r.description)} voor order ${esc(r.orderNumber)}">${pending(r)?'Bewerken':'Bekijken'}</button></td>`:''}</tr>`).join('')}
  </tbody></table></div>`;
 }
 function historyResults(rows){
  const all=rows.filter(r=>matches([r.orderNumber,r.customer,r.article,r.description,r.supplier,pending(r)?'open':'verzonden',DateFields.show(r.deliveryDate)],historyQuery))
   .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  const index=Math.max(0,Math.min(historyPage,Math.ceil(all.length/pageSize)-1));
  return ordersTable(all.slice(index*pageSize,(index+1)*pageSize))+pager(index,all.length,'data-purchase-history-page');
 }
 function page(){
  if(clientMode)return '';
  if(view==='Prijzen updaten')return `<section class="panel purchase-panel"><div class="purchase-heading"><h2>Prijzen updaten</h2>
   <button type="button" class="btn" data-purchase-manage-materials>Materiaalprijzen beheren</button></div>${SupplierPriceUpdates.page()}</section>`;
  if(view==='Materialen')return '<div class="purchase-page">'+articleSearch()+
   '<div class="actions"><button type="button" class="btn" data-purchase-manage-materials>Materiaalstamgegevens openen</button></div></div>';
  try{
   const rows=records();
   if(view==='Oude bestelling zoeken')return `<section class="panel purchase-panel"><h2>Oude bestelling zoeken</h2>
    <p class="purchase-note">Zoekt in de bestellingen in deze browser. Access-bestelhistorie is nog niet aangesloten.</p>
    <form id="purchase-history-search" class="purchase-search" role="search"><label><span class="label">Zoekterm</span>
     <input class="field" name="query" placeholder="Order, klant, artikel of leverancier" value="${esc(historyQuery)}"></label>
     <button type="submit" class="btn primary">Zoeken</button></form>
    <div id="purchase-history-results" aria-live="polite">${historyResults(rows)}</div></section>`;
   const open=rows.filter(pending).sort((a,b)=>a.deliveryDate.localeCompare(b.deliveryDate)||b.updatedAt.localeCompare(a.updatedAt));
   const current=`<section class="panel purchase-panel"><h2>Openstaande bestellingen <small>${open.length}</small></h2>${ordersTable(open,true)}</section>`;
   draft??=fresh();
   return `<div class="purchase-page"><p class="purchase-note">Bestellingen worden in deze browser opgeslagen.</p>
    ${articleSearch()}${editor()}${current}${dispatch(rows)}</div>`;
  }catch(error){return '<p class="op-save-error" role="alert">'+esc(error.message)+'</p>';}
 }

 function useOrderNumber(form){
  const number=str(draft.orderNumber);
  const row=(db.orderHeaders||[]).find(r=>String(r.orderNumber)===number)||
   (db.orders||[]).find(r=>String(r.orderNumber||String(r.id||'').split('-')[0])===number);
  for(const [name,value] of [['customer',row?.client],['work',row?.title||row?.orderTitle||row?.subject]]){
   if(!str(draft[name])||draft[name]===autoOrderFields[name]){
    form.elements[name].value=draft[name]=autoOrderFields[name]=value||'';
   }
  }
 }
 function commit(){
  const row=clean(draft),rows=records(),existing=rows.find(r=>r.id===draft.id);
  if(draft.id&&(!existing||!pending(existing)||sourceStamp!==existing.updatedAt))throw Error('Deze bestelling is intussen gewijzigd. Open de bestelling opnieuw.');
  const now=new Date().toISOString();
  const saved={...row,id:existing?.id||crypto.randomUUID(),status:'open',createdAt:existing?.createdAt||now,updatedAt:now};
  write([saved,...rows.filter(r=>r.id!==saved.id)]);
  draft=fresh();
  sourceStamp='';
  autoOrderFields={};
  render();
  toast('Bestelling opgeslagen in deze browser.');
 }
 function supplierMail(g){
  const recipients=[...new Set(g.open.map(r=>key(r.supplierEmail)))];
  const address=recipients.length===1&&validEmail(recipients[0])?recipients[0]:'';
  const accounts=[...new Set(g.open.map(r=>r.supplierAccount).filter(Boolean))];
  const subject='Bestelling Stunnenberg';
  const body=['Beste '+g.name+',','','Graag bestellen wij de volgende artikelen.',...(accounts.length===1?['Ons klantnummer '+accounts[0]]:[]),'',
   ...g.open.map(r=>[r.article,r.description,r.color,r.format,r.quantity+' '+r.unit,'Order '+r.orderNumber,
    accounts.length>1&&r.supplierAccount?'Ons klantnummer '+r.supplierAccount:'',
    (r.pickup?'Afhalen':'Gewenste levering')+' '+DateFields.show(r.deliveryDate)+(r.beforeTen?' vóór 10.00 uur':'')].filter(Boolean).join(' · ')),
   '','Met vriendelijke groet,','Stunnenberg'].join('\n');
  return {address,subject,body};
 }
 function mailControls(group,mail,batch=false){
  if(!mail.address)return '<p class="subtext">Vul voor de open bestellingen bij deze leverancier hetzelfde geldige bestelmailadres in.</p>';
  const href=MailRouting.mailto({to:mail.address,subject:mail.subject,body:mail.body});
  if(MailRouting.testRecipient)return `<p class="note">${MailRouting.notice}</p><a class="btn primary" href="${esc(href)}">Open in je mailprogramma</a>`;
  const stamp=JSON.stringify(group.open.map(r=>[r.id,r.updatedAt]));
  return `<div class="actions"><a class="btn primary" href="${esc(href)}">Open in je mailprogramma</a>
   <button type="button" class="btn" data-purchase-sent="${esc(group.id)}" data-stamp="${esc(stamp)}"
    ${batch?'data-purchase-in-batch':''}>Verzending bevestigen</button></div>`;
 }
 function openMail(group){
  const mail=supplierMail(group);
  showModal('Bestelmail voorbereiden',`<section class="box"><h3>${esc(group.name)}</h3>
   ${mail.address?`<p>${esc(mail.address)}</p>`:''}
   <label><span class="label">Bestelmail</span><textarea class="field" rows="12" readonly>${esc(mail.body)}</textarea></label>
   ${mailControls(group,mail)}
   <div class="actions"><button type="button" class="btn" data-action="close">Sluiten</button></div>
   <p class="subtext">Bevestig nadat je de mail daadwerkelijk hebt verstuurd. De bevestiging bewaart het tijdstip in deze browser.</p></section>`);
 }
 function openBatch(rows){
  const groups=supplierGroups(rows).filter(g=>g.open.length);
  if(!groups.length)return;
  showModal('Alle bestellingen direct doen',`<p>Open per leverancier de bestelmail en bevestig de verzending zodra je die hebt verstuurd.</p>
   ${groups.map(group=>{
    const mail=supplierMail(group);
    return `<details class="box"><summary><strong>${esc(group.name)}</strong> · ${group.open.length} open${mail.address?'':' · Bestelmailadres controleren'}</summary>
     ${mail.address?`<p>${esc(mail.address)}</p>`:''}
     <label><span class="label">Bestelmail</span><textarea class="field" rows="8" readonly>${esc(mail.body)}</textarea></label>
     ${mailControls(group,mail,true)}
    </details>`;
   }).join('')}
   <div class="actions"><button type="button" class="btn" data-action="close">Sluiten</button></div>`);
 }
 function confirmSent(button){
  if(MailRouting.testRecipient)throw Error(MailRouting.notice);
  const rows=records(),group=supplierGroups(rows).find(g=>g.id===button.dataset.purchaseSent);
  if(!group||JSON.stringify(group.open.map(r=>[r.id,r.updatedAt]))!==button.dataset.stamp||!supplierMail(group).address)
   throw Error('De open bestellingen zijn gewijzigd. Open de bestelmail opnieuw.');
  if(!window.confirm('Heb je deze bestelmail naar '+group.name+' verstuurd?'))return;
  const ids=new Set(group.open.map(r=>r.id)),at=new Date().toISOString();
  const remaining=rows.map(r=>ids.has(r.id)?{...r,status:'sent',sentAt:at,updatedAt:at}:r);
  write(remaining);
  closeModal();
  render();
  if(button.dataset.purchaseInBatch!==undefined)openBatch(remaining);
  toast('Verzending vastgelegd.');
 }
 function showOrder(row){
  if(!pending(row)){
   showModal('Verzonden bestelling',ordersTable([row],false,false),
    'Order '+row.orderNumber);
   return;
  }
  draft=Object.fromEntries(Object.entries(row).map(([name,value])=>
   [name,typeof value==='number'||value===null?toInput(value):value]));
  draft.deliveryDate=DateFields.show(row.deliveryDate);
  sourceStamp=row.updatedAt;
  autoOrderFields={};
  view='Nieuwe bestelling';
  render();
  document.querySelector('#purchase-editor')?.scrollIntoView({block:'start'});
 }
 function formError(form,error){
  const box=form.querySelector('[data-purchase-error]');
  box.textContent=error.message;
  box.hidden=false;
 }
 document.addEventListener('input',e=>{
  const field=e.target;
  if(clientMode||field.form?.id!=='purchase-form')return;
  if(field.name==='supplier'&&key(field.value)!==key(draft.supplier)){
   field.form.elements.supplierAccount.value=draft.supplierAccount='';
   field.form.elements.supplierEmail.value=draft.supplierEmail='';
  }
  draft[field.name]=field.type==='checkbox'?field.checked:field.value;
  if(field.name in prices||['quantity','priceType'].includes(field.name))
   field.form.querySelector('[data-purchase-total]').textContent=display(total(draft));
 });
 document.addEventListener('change',e=>{
  const field=e.target,form=field.form;
  if(clientMode||form?.id!=='purchase-form')return;
  if(field.name==='orderNumber')useOrderNumber(form);
  if(field.name==='advice'&&typeof MaterialCatalog!=='undefined'){
   const suggested=MaterialCatalog.advisedUnit(field.value);
   if(suggested)form.elements.unit.value=draft.unit=suggested==='m2'?'m²':suggested;
   else return;
  }
  if(field.name==='unit'||field.name==='advice'&&typeof MaterialCatalog!=='undefined'){
   if(field.name==='unit'&&typeof MaterialCatalog!=='undefined')
    form.elements.advice.value=draft.advice=MaterialCatalog.orderAdviceForUnit(form.elements.advice.value,field.value);
   form.elements.priceType.value=draft.priceType=units[form.elements.unit.value];
   form.querySelector('[data-purchase-total]').textContent=display(total(draft));
  }
 });
 document.addEventListener('submit',e=>{
  const form=e.target;
  if(clientMode||!['purchase-article-search','purchase-history-search','purchase-form'].includes(form.id))return;
  e.preventDefault();
  try{
   if(form.id==='purchase-form'){
    for(const field of form.elements)if(field.name)draft[field.name]=field.type==='checkbox'?field.checked:field.value;
    useOrderNumber(form);
    return commit();
   }
   const term=form.elements.query.value;
   if(form.id==='purchase-article-search'){
    articleQuery=term;
    articleType=form.elements.type.value;
    articlePage=0;
    document.querySelector('#purchase-article-results').innerHTML=articleResults();
   }else{
    historyQuery=term;
    historyPage=0;
    document.querySelector('#purchase-history-results').innerHTML=historyResults(records());
   }
  }catch(error){if(form.id==='purchase-form')formError(form,error);else toast(error.message);}
 });
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-purchase-article],[data-purchase-edit-material],[data-purchase-open],[data-purchase-new],[data-purchase-delete],'+
   '[data-purchase-article-page],[data-purchase-history-page],[data-purchase-manage-materials],[data-purchase-mail],[data-purchase-sent],[data-purchase-batch]');
  if(!b||clientMode)return;
  try{
   const d=b.dataset;
   if(d.purchaseEditMaterial){
    if(['Materialen','Bestellen','Nieuwe bestelling'].includes(view))MasterData.editMaterial(d.purchaseEditMaterial);
   }else if(d.purchaseArticle){
    const a=catalog().find(x=>x.materialRef===d.purchaseArticle);
    if(!a)throw Error('Dit artikel is niet meer beschikbaar.');
    draft=selectArticle(draft||fresh(),a);
    view='Nieuwe bestelling';
    render();
    fillSupplierDetails(a,draft);
    document.querySelector('#purchase-form [name=quantity]')?.focus();
   }else if(d.purchaseOpen){
    const row=records().find(x=>x.id===d.purchaseOpen);
    if(row)showOrder(row);
   }else if(d.purchaseNew!==undefined){
    draft=fresh();
    sourceStamp='';
    autoOrderFields={};
    render();
    document.querySelector('#purchase-form [name=description]')?.focus();
   }else if(d.purchaseDelete!==undefined){
    const rows=records(),current=rows.find(x=>x.id===draft.id);
    if(!current||!pending(current)||sourceStamp!==current.updatedAt)throw Error('De bestelling is intussen gewijzigd.');
    if(!window.confirm('Deze open bestelling verwijderen?'))return;
    write(rows.filter(x=>x.id!==current.id));
    draft=fresh();
    sourceStamp='';
    autoOrderFields={};
    render();
   }else if(d.purchaseArticlePage!==undefined){
    articlePage=Number(d.purchaseArticlePage);
    document.querySelector('#purchase-article-results').innerHTML=articleResults();
   }else if(d.purchaseHistoryPage!==undefined){
    historyPage=Number(d.purchaseHistoryPage);
    document.querySelector('#purchase-history-results').innerHTML=historyResults(records());
   }else if(d.purchaseManageMaterials!==undefined){
    view='Stamgegevens';
    MasterData.openSection('materials');
   }else if(d.purchaseBatch!==undefined){
    openBatch(records());
   }else if(d.purchaseMail){
    const group=supplierGroups(records()).find(g=>g.id===d.purchaseMail&&g.open.length);
    if(group)openMail(group);
   }else if(d.purchaseSent)confirmSent(b);
  }catch(error){toast(error.message);}
 });

 function forOrderLine(line){
  if(clientMode||!line?.repair)return;
  const h=(db.orderHeaders||[]).find(header=>String(header.orderNumber)===String(line.orderNumber));
  draft={...fresh(),orderNumber:line.orderNumber,orderLineId:line.id,customer:line.client||h?.client||'',work:line.subject||''};
  sourceStamp='';autoOrderFields={};
  closeModal();
  view='Nieuwe bestelling';
  render();
  document.querySelector('#purchase-editor')?.scrollIntoView({block:'start'});
 }
 return {views,page,forOrderLine,openSpokenDraft,nextWorkday,nextDispatch,clean,catalog,selectArticle,findArticles,supplierGroups,supplierMail};
})();
