const WorkThirdParty=(()=>{
 const type='werk-derden',branch='Werk derden',maxParts=40;
 const purchasingRecords=()=>typeof db==='undefined'?{}:db.customerRecords;
 const types=()=>WorkThirdPartySuppliers.articleTypes(purchasingRecords());
 const suppliers=(id,category)=>WorkThirdPartySuppliers.options(id,category,purchasingRecords());
 const getType=id=>types().find(row=>String(row[0])===String(id));
 const getSupplier=(typeId,category,id)=>suppliers(typeId,category).find(row=>String(row[0])===String(id))
  ||WorkThirdPartyCatalog.suppliers.find(row=>String(row[1])===String(typeId)&&String(row[0])===String(id));
 const defaultMarkup=()=>typeof MasterData==='undefined'?40:MasterData.get('markup',40);
 const defaultRate=()=>typeof MasterData==='undefined'?95:MasterData.rate(2,95);
 const part=({prepressHours=0}={})=>({subject:'',typeId:'',supplierCategory:'Belettering',supplierLinkId:'',memo:'',purchase:0,markup:defaultMarkup(),
  extraPurchase:0,extraMarkup:defaultMarkup(),prepressHours,prepressRate:defaultRate()});
 const defaults=(r,{orderCosts=false}={})=>({version:1,workThirdParty:true,branch,subject:r.subject||'',description:r.description||'',parts:orderCosts?[]:[part()],orderCosts,reviewed:false,planningExtras:[]});
 function number(value,label){
  const n=Calculation.decimal(value);
  if(!Number.isFinite(n)||n<0||n>1000000)throw Error('Controleer '+label+'.');
  return n;
 }
 const cents=value=>Math.round((value+1e-9)*100)/100;
 function accessRound(value){
  const whole=Math.floor(value);
  return Math.abs(value-whole-.5)<1e-8?whole+whole%2:Math.round(value);
 }
 function calculate(data){
  if(!Array.isArray(data.parts)||data.parts.length>maxParts)throw Error('Voeg maximaal '+maxParts+' artikelen toe.');
  const parts=data.parts.map((p,i)=>{
   const purchase=number(p.purchase,'inkoop post '+(i+1)),extraPurchase=number(p.extraPurchase,'extra inkoop post '+(i+1));
   const work=purchase*(1+number(p.markup,'opslag werk derden')/100);
   const extra=extraPurchase*(1+number(p.extraMarkup,'opslag extra inkoop')/100);
   const prepress=number(p.prepressHours,'prepressuren')*number(p.prepressRate,'prepresstarief');
   return {purchase,extraPurchase,work:cents(work),extra:cents(extra),prepress:cents(prepress),
    materialPurchase:cents(purchase+extraPurchase),sale:accessRound(work+extra+prepress)};
  });
  const base=parts.reduce((sum,p)=>sum+p.sale,0);
  const planningExtra=cents((data.planningExtras||[]).reduce((sum,p)=>sum+number(p.hours,'extra planuren')*number(p.rate,'tarief extra planuren'),0));
  const costs=data.orderCosts&&parts.length?Calculation.orderCosts(base,'Belettering'):0;
  const articleTotal=cents(base+costs);
  const final=cents((parts.length?articleTotal:number(data.manualTotal??0,'bedrag excl. btw'))+planningExtra);
  return {parts,base,articleTotal,planningExtra,advice:final,final,costs,surcharge:0,loads:[],errors:[],
   materialCost:cents(parts.reduce((sum,p)=>sum+p.materialPurchase,0))};
 }
 const escText=v=>esc(v??'');
 const numberField=(p,key,label)=>`<label><span class="label">${label}</span><input class="field" inputmode="decimal" maxlength="20" data-third-field="${key}" value="${escText(Calculation.decimalText(p[key]))}"></label>`;
 const textField=(key,label,value,limit)=>`<label><span class="label">${label}</span><input class="field" maxlength="${limit}" data-third-field="${key}" value="${escText(value)}"></label>`;
 function supplierOptions(p){
  const options=suppliers(p.typeId,p.supplierCategory||'Belettering');
  const selected=String(p.supplierLinkId||'');
  let html='<option value="">Geen / handmatig</option>'+options.map(([id,,,name])=>
   `<option value="${escText(id)}" ${String(id)===selected?'selected':''}>${escText(name)}</option>`).join('');
  if(selected&&!options.some(row=>String(row[0])===selected)){
   const existing=getSupplier(p.typeId,p.supplierCategory||'Belettering',selected);
   html+=`<option value="${escText(selected)}" selected>${escText(p.supplierName||existing?.[3]||'Eerder gekozen leverancier')}</option>`;
  }
  return html;
 }
 const shortLine=row=>['temporary','short'].includes(row?.standalonePurpose);
 const shortSuppliers=['Probo','Print.com'];
 const clothDescription='Doeken / banners met of zonder frame';
 const directEntry=r=>shortLine(r)&&r.calculation?.workThirdParty&&r.calculation.parts?.length<=1&&!r.calculation.parts[0]?.supplierLinkId;
 function otherSuppliers(){
  const names=new Map(WorkThirdPartyCatalog.suppliers.map(([, , ,name, ,number])=>[Number(number),name]));
  for(const record of Object.values(purchasingRecords()||{})){
   if(record.kind!=='company')continue;
   const number=Number(record.customerNumber),values=record.values||{};
   if(record.deleted||values.inactive||values.relationCreditorEnabled===false)names.delete(number);
   else if(values.name&&(names.has(number)||values.relationCreditorEnabled===true))names.set(number,values.name);
  }
  return [...new Set(names.values())].filter(name=>name&&!shortSuppliers.some(supplier=>supplier.toLowerCase()===name.trim().toLowerCase()))
   .sort((a,b)=>a.localeCompare(b,'nl'));
 }
 function supplierChooser(selected,{id,field}){
  return `<div class="third-supplier">
   <span class="label" id="${escText(id)}-label">Leverancier</span>
   <div class="actions" role="group" aria-labelledby="${escText(id)}-label">
    <button type="button" class="btn primary small" data-third-probo>Probo</button>
    <button type="button" class="btn primary small" data-third-printcom>Print.com</button>
   </div>
   <input type="search" class="field" placeholder="Kies een andere leverancier" aria-label="Kies een andere leverancier"
    list="${escText(id)}" ${field} data-selected-supplier="${escText(selected)}" value="${escText(selected)}" maxlength="160" autocomplete="off">
   <datalist id="${escText(id)}">${otherSuppliers().map(name=>`<option value="${escText(name)}"></option>`).join('')}</datalist>
  </div>`;
 }
 function shortSupplier(p,direct=false){
  const selected=p.supplierManual||p.supplierName||'';
  if(direct)return supplierChooser(selected,{id:'third-supplier',field:'data-third-field="supplierManual"'});
  return `<div class="article-print-supplier">
   <label><span class="label">Leverancier</span><select class="field" data-third-field="supplierManual"><option value="">Kies een leverancier</option>
    ${shortSuppliers.map(name=>`<option ${name===selected?'selected':''}>${name}</option>`).join('')}</select></label>
   <button type="button" class="btn primary small" data-third-probo ${selected==='Probo'?'':'hidden'}>Opvragen</button>
  </div>`;
 }
 function setDirectSupplier(form,supplier,name){
  const previous=supplier.dataset.selectedSupplier;
  supplier.value=name;
  supplier.dataset.selectedSupplier=name;
  if(previous&&previous.toLowerCase()!==name.toLowerCase()){
   form.querySelector('[data-third-field="purchase"]').value='';
   form.querySelector('[data-third-field="memo"]').value='';
  }
  update(form);
 }
 function shortEntry(p){
  return `<div data-third-part>
   ${shortSupplier(p,true)}
   <div class="form-grid">${numberField(p,'purchase','Inkoop hele oplage (€)')}${numberField(p,'markup','Opslag (%)')}</div>
   <details ${p.memo?'open':''}><summary>Specificaties en extra kosten</summary>
    <label><span class="label">Materiaal en specificaties</span><textarea class="field" data-third-field="memo" rows="3" maxlength="1500">${escText(p.memo)}</textarea></label>
    <div class="form-grid">${numberField(p,'extraPurchase','Extra inkoop (€)')}${numberField(p,'extraMarkup','Opslag extra inkoop (%)')}
     ${numberField(p,'prepressHours','Prepress (uren)')}${numberField(p,'prepressRate','Prepresstarief (€/uur)')}</div>
   </details>
  </div>`;
 }
 function partHtml(p,i,{identify=false,short=false}={}){
  const counts=new Map();
  for(const [,name] of types())counts.set(name,(counts.get(name)||0)+1);
  return `<fieldset class="box" data-third-part ${identify?'data-third-identify':''} hidden><legend>Post ${i+1} · Artikelgegevens</legend>
   <div class="form-grid">
    <label><span class="label">Werksoort / productsoort</span><select class="field" data-third-field="typeId"><option value="">Kies een soort</option>
     ${types().map(([id,name])=>`<option value="${escText(id)}" ${String(id)===String(p.typeId)?'selected':''}>${escText(name)}${counts.get(name)>1?' · '+id:''}</option>`).join('')}</select></label>
    ${textField('subject','Artikelomschrijving',p.subject,160)}
   </div>
   <div data-third-identify-controls ${identify?'':'hidden'}>
    <p class="op-save-error" data-third-article-error role="alert" hidden></p>
    <button class="btn primary" type="button" data-third-price-open>Prijsinvoer openen</button>
   </div>
   <div data-third-price ${identify?'hidden':''}>
   <div class="form-grid">
    <label ${short?'hidden':''}><span class="label">Hoofdindeling leverancier</span><select class="field" data-third-field="supplierCategory">
     ${WorkThirdPartySuppliers.categories.map(category=>`<option ${category===(p.supplierCategory||'Belettering')?'selected':''}>${category}</option>`).join('')}
    </select></label>
    <label ${short?'hidden':''}><span class="label">Leverancier uit lijst</span><select class="field" data-third-field="supplierLinkId">${supplierOptions(p)}</select></label>
    <div data-third-manual ${p.supplierLinkId?'hidden':''}>${short?shortSupplier(p):textField('supplierManual','Leverancier handmatig',p.supplierManual,160)}</div>
   </div>
   <p class="subtext" data-third-unit>${escText(getType(p.typeId)?.[4]||'')}</p>
   <label><span class="label">Materiaal en specificaties</span><textarea class="field" data-third-field="memo" rows="3" maxlength="1500">${escText(p.memo)}</textarea></label>
   <div class="form-grid">
    ${numberField(p,'purchase','Inkoop werk derden (€)')}${numberField(p,'markup','Opslag werk derden (%)')}
    ${numberField(p,'extraPurchase','Extra inkoop (€)')}${numberField(p,'extraMarkup','Opslag extra inkoop (%)')}
    ${numberField(p,'prepressHours','Prepress (uren)')}${numberField(p,'prepressRate','Prepresstarief (€/uur)')}
   </div>
   <p class="subtext" data-third-breakdown></p>
   </div>
  </fieldset>`;
 }
 function read(form){
  const r=currentLine(form.dataset.requestId),previous=r?.calculation;
  const direct=form.hasAttribute('data-third-direct');
  const subject=form.elements.subject.value.trim();
  const parts=Array.from(form.querySelectorAll('[data-third-part]'),(row,index)=>{
   const values=Object.fromEntries(Array.from(row.querySelectorAll('[data-third-field]'),field=>[field.dataset.thirdField,field.value.trim()]));
   if(direct)return {...values,subject,typeId:'',supplierLinkId:'',supplierName:values.supplierManual,supplierCategory:'Belettering',typeName:clothDescription};
   const supplier=getSupplier(values.typeId,values.supplierCategory,values.supplierLinkId);
   const saved=previous?.parts?.[index];
   const sameSupplier=values.supplierLinkId&&String(saved?.supplierLinkId)===values.supplierLinkId&&String(saved?.typeId)===values.typeId;
   return {...values,supplierId:supplier?.[2]??(sameSupplier?saved.supplierId:null),supplierName:supplier?.[3]||(sameSupplier?saved.supplierName:'')||values.supplierManual||'',supplierCustomerNumber:supplier?.[5]??(sameSupplier?saved.supplierCustomerNumber:null),
    typeName:getType(values.typeId)?.[1]||(String(saved?.typeId)===values.typeId?saved.typeName:'')||''};
  });
  return {version:1,workThirdParty:true,branch,subject,description:form.elements.description.value.trim(),parts,reviewed:form.elements.reviewed.checked,
   qty:form.elements.qty.value.trim(),invoiceReference:form.elements.invoiceReference.value.trim(),
   orderCosts:form.elements.orderCosts.checked,manualTotal:(parts.length?form.dataset.manualTotal:form.elements.manualTotal.value.trim())||0,
   planningExtras:structuredClone(previous?.planningExtras||[])};
 }
 function articleRows(parts,amounts=[],selection=''){
  return parts.map((p,i)=>`<tr>
   <td><input type="radio" name="articleSelection" data-third-select value="${i}" aria-label="Artikel ${i+1} selecteren" ${String(i)===selection?'checked':''}></td>
   <td>${escText(getType(p.typeId)?.[1]||p.typeName||branch)}</td><td>${escText(p.subject||'Nieuw artikel')}</td>
   <td class="money">${amounts[i]?money(amounts[i].sale):'—'}</td></tr>`).join('')||'<tr><td colspan="4">Er zijn nog geen artikelen toegevoegd.</td></tr>';
 }
 function editor(r){
  const data=r.calculation||defaults(r);
  const direct=directEntry(r);
  const subject=data.subject||r.subject;
  const articleSubject=data.parts[0]?.subject||(subject===clothDescription?'':subject);
  const invoice=r.invoiceNumber||r.factuurnummer||data.invoiceReference||'';
  const hasPhase=typeof CalculationNext!=='undefined'&&typeof activeId!=='undefined'&&activeId===r.id;
  return `<form class="compact-calculation third-line-editor" id="work-third-party-calc-form" data-request-id="${escText(r.id)}" data-manual-total="${escText(data.manualTotal||0)}" ${direct?'data-third-direct':''} novalidate>
   <div class="third-line-fields">
    <label><span class="label">Aantal</span><input class="field" name="qty" ${direct?'type="number" min="1" step="1"':'inputmode="decimal"'} required value="${escText(r.qty||1)}"></label>
    <label><span class="label">${direct?'Artikelomschrijving':'Orderregelomschrijving'}</span><textarea class="field" name="subject" rows="${direct?2:3}" required>${escText(direct?articleSubject:subject)}</textarea></label>
    <label ${direct?'hidden':''}><span class="label">Ex btw</span><input class="field" name="manualTotal" inputmode="decimal" value="${escText(data.manualTotal||0)}" ${data.parts.length?'readonly':''}></label>
    <label ${direct?'hidden':''}><span class="label">Factuurnr</span><input class="field" name="invoiceReference" maxlength="40" value="${escText(invoice)}" ${r.invoiceNumber?'readonly':''}></label>
   </div>
   ${direct?`<div class="box">${shortEntry({...part(),purchase:data.manualTotal||0,...data.parts[0]})}</div>
    <button type="submit" class="btn" value="draft" data-save-action hidden>Opslaan</button>`:`
   <h3>Artikelen</h3>
   <div class="table-scroll"><table class="calculation-list calculation-legacy-articles">
    <thead><tr><th scope="col">Keuze</th><th scope="col">Werksoort</th><th scope="col">Omschrijving</th><th scope="col" class="money">Ex btw</th></tr></thead>
    <tbody data-third-article-rows>${articleRows(data.parts)}</tbody>
   </table></div>
   <div class="actions third-article-actions">
    <button type="button" class="btn primary" data-third-add data-add-action>+ Toevoegen</button>
    <button type="button" class="btn" data-third-remove disabled>× Verwijderen</button>
    <button type="submit" class="btn" value="draft" data-save-action>Opslaan</button>
   </div>
   <div data-third-parts>${data.parts.map((item,index)=>partHtml(item,index,{short:shortLine(r)})).join('')}</div>`}
   <section class="box third-line-totals">
    <label class="calc-check"><input type="checkbox" name="orderCosts" ${data.orderCosts?'checked':''}> Orderkosten meerekenen</label>
    <p data-third-costs></p><p data-third-total role="status"></p><p class="op-save-error" data-third-error hidden role="alert"></p>
    <details><summary>Toelichting voor de offerte</summary><textarea class="field" name="description" maxlength="1000" rows="3">${escText(data.description)}</textarea></details>
    <label class="calc-check"><input type="checkbox" name="reviewed" ${data.reviewed?'checked':''}> Calculatie gecontroleerd</label>
    ${r.standalonePurpose&&r.standalonePurpose!=='standard'&&typeof QuickCalculations!=='undefined'?QuickCalculations.actions(r):
     `<div class="actions"><button type="submit" class="btn primary" value="ready" ${hasPhase?CalculationNext.attributes():''} data-save-action>${hasPhase?CalculationNext.label():'Opslaan als offerte'}</button></div>`}
   </section></form>`;
 }
 function update(form=document.querySelector('#work-third-party-calc-form'),refreshRows=true){
  if(!form)return;
  const data=read(form),selected=form.dataset.articleSelection??'';
  const total=form.querySelector('[data-third-total]'),net=form.elements.manualTotal;
  try{
   const result=calculate(data);
   const rows=form.querySelector('[data-third-article-rows]');
   if(refreshRows&&rows)rows.innerHTML=articleRows(data.parts,result.parts,selected);
   for(const [i,out] of Array.from(form.querySelectorAll('[data-third-breakdown]')).entries()){
    const p=result.parts[i];
    out.textContent='Verkoop werk derden '+money(p.work)+' · Extra '+money(p.extra)+' · Prepress '+money(p.prepress)+' · Artikel excl. btw '+money(p.sale);
   }
   net.readOnly=!!data.parts.length;
   if(net.readOnly)net.value=Calculation.decimalText(result.final);
   form.querySelector('[data-third-costs]').textContent=(data.orderCosts?'Orderkosten '+money(result.costs):'')+
    (result.planningExtra?' · Extra planuren '+money(result.planningExtra):'');
   total.textContent='Artikeltotaal '+money(result.articleTotal)+' · Orderregel excl. btw '+money(result.final);
  }catch(error){
   const rows=form.querySelector('[data-third-article-rows]');
   if(rows)rows.innerHTML=articleRows(data.parts,[],selected);
   total.textContent=error.message;
  }
 }
 const currentLine=id=>db.requests.find(r=>r.id===id);
 function hasDossier(d){
  return !d.standalonePurpose&&Dossiers.activeLines(d.id).some(row=>row.calculation?.workThirdParty&&!row.orderNumber);
 }
 // Order-line classifications from Access t_SoortWerk, with their original IDs.
 const lineWorkTypes=[
  [29,"3D opject"],[10,"Anders"],[18,"Badges"],[11,"Banner"],[38,"Beach flags"],
  [20,"Behang"],[13,"Binnen signing"],[6,"Borden"],[26,"Canvas"],[27,"Credit"],
  [24,"Dakbord"],[42,"Displays"],[22,"Doek met print"],[8,"Drukwerk"],[31,"Fc-screen"],
  [30,"Folie verwijderen"],[17,"Frame"],[47,"Freesletters"],[7,"Glasfolie"],[37,"Handling/verzenden"],
  [43,"Hoogwerker"],[53,"Interieurfolie"],[34,"Kaarten"],[40,"Kentekenplaathouders"],[57,"Keukenwrap"],
  [14,"Korting"],[45,"Labels"],[35,"Leaflets"],[4,"Lichtreclame"],[19,"Machine"],
  [12,"Magneetplaten"],[15,"Montage"],[33,"Muursticker"],[9,"Opmaak"],[2,"Pand"],
  [49,"Peesdoek"],[50,"Plaat"],[36,"Prepress"],[5,"Prints"],[25,"Reclamezuil"],
  [16,"Reistijd"],[51,"Ringbanden"],[39,"Rollup banners"],[56,"Schilderwerk"],[23,"Spuitmal"],
  [58,"Spuitwerk"],[48,"Staal"],[44,"Steiger"],[3,"Stickers"],[21,"Transfers"],
  [41,"Transport"],[52,"Vaartuig"],[46,"Veiligheidsfolie"],[28,"Vlaggen"],[54,"Vloerstickers"],
  [1,"Voertuig"],[55,"Zeefdruk"],[32,"Zonwering"]
 ];
 const lineWorkAliases={voertuigbelettering:'Voertuig',wrap:'Voertuig',interieurwrap:'Interieurfolie',glasfolies:'Glasfolie',
  spuiten:'Spuitwerk',gevelbeeld:'Pand','leaflets-folders':'Leaflets','werk-derden':'Werk derden'};
 const lineWorkEntry=value=>lineWorkTypes.find(([,label])=>label.toLocaleLowerCase('nl')===String(value??'').toLocaleLowerCase('nl'));
 function lineWork(row){
  const stored=row.workType||row.werksoort;
  if(stored)return lineWorkEntry(stored)?.[1]||stored;
  return lineWorkTypes.find(([id])=>id===Number(row.workTypeId))?.[1]||lineWorkAliases[row.type]||
   (row.type!=='anders'?lineWorkEntry(row.type)?.[1]:'')||(row.route==='Drukwerk'?'Drukwerk':'');
 }
 function lineWorkFields(row,value){
  if(!value)return {};
  const entry=lineWorkEntry(value);
  if(entry)return {workType:entry[1],workTypeId:entry[0]};
  if(value===lineWork(row))return {};
  throw Error('Kies een geldige soort werk.');
 }
 function lineWorkSelect(row={}, {inline=false,disabled=false}={}){
  const current=lineWork(row);
  return `<select class="field ${inline?'calculation-line-work-select':''}"
   ${inline?`aria-label="Soort werk voor regel ${escText(row.lineNumber)}" data-calculation-line-work="${escText(row.id)}"`:'name="lineWorkType"'}
   ${disabled?'disabled':''}>
   <option value="" disabled ${current?'':'selected'}>Kies soort werk</option>
   ${current&&!lineWorkEntry(current)?`<option value="${escText(current)}" selected>${escText(current)}</option>`:''}
   ${lineWorkTypes.map(([,label])=>`<option value="${escText(label)}" ${current===label?'selected':''}>${escText(label==='Drukwerk'?'Print-/drukwerk':label)}</option>`).join('')}
  </select>`;
 }
 function saveLineWork(row,changes){
  const {workType,workTypeId}=row;
  Object.assign(row,changes);
  try{
   if(save()===false)throw Error('De soort werk kon niet worden opgeslagen.');
  }catch(error){
   if(workType===undefined)delete row.workType;
   else row.workType=workType;
   if(workTypeId===undefined)delete row.workTypeId;
   else row.workTypeId=workTypeId;
   throw error;
  }
 }
 document.addEventListener('change',event=>{
  const field=event.target;
  if(clientMode||!field.matches?.('[data-calculation-line-work]'))return;
  const row=currentLine(field.dataset.calculationLineWork);
  if(!row||Dossiers.inactive(row)||Dossiers.activeLines(row.dossierId).some(r=>r.orderNumber||['sent','approved'].includes(r.status)))return;
  try{saveLineWork(row,lineWorkFields(row,field.value));}
  catch(error){field.value=lineWork(row);toast(error.message);}
 });
 function dossier(d){
  if(clientMode||!d)return;
  if(typeof activeId!=='undefined')activeId=null;
  const rows=Dossiers.activeLines(d.id),total=rows.reduce((sum,row)=>sum+(Number(price(row))||0),0);
  const isPrintLine=row=>row.route==='Drukwerk'||(!row.route&&lineWork(row)==='Drukwerk')||
   (typeof LineArticles!=='undefined'&&LineArticles.hasPrintArticles(row));
  const showQuantity=rows.some(isPrintLine);
  const locked=rows.some(row=>row.orderNumber||['sent','approved'].includes(row.status));
  showModal('Klantcalculatie',`<div class="dossier-wide third-dossier">
   <form id="third-dossier-title" data-dossier="${escText(d.id)}">
    ${Dossiers.calculationCustomer?Dossiers.calculationCustomer(d,locked):`<p><strong>${escText(d.client)}</strong></p>
     <dl class="third-contact">${[['Contactpersoon',d.contactName],['Telefoon',d.contactPhone],['Mobiel',d.contactMobile],['E-mail',d.contactEmail]].map(([key,value])=>`<div><dt>${key}</dt><dd>${escText(value||'—')}</dd></div>`).join('')}</dl>`}
    <div class="dossier-header-fields">
     <label><span class="label">Algemene orderomschrijving</span><input class="field" name="title" maxlength="200" required value="${escText(d.title)}" ${locked?'readonly':''}></label>
     <label><span class="label">PO- / inkoopnummer</span><input class="field" name="po" value="${escText(d.po)}" ${locked?'readonly':''}></label>
    </div>
    <p data-header-error class="op-save-error" role="alert" hidden></p>
   <h3>Orderregels</h3>
   ${rows.length?`<div class="table-scroll"><table class="calculation-list calculation-order-lines">
    <colgroup><col class="calculation-list-number"><col><col class="calculation-list-work">${showQuantity?'<col class="calculation-print-quantity">':''}<col class="calculation-list-price"><col class="calculation-list-invoice"><col class="calculation-list-line-actions"></colgroup>
    <thead><tr><th class="money" scope="col">#</th><th scope="col">Orderregelomschrijving</th><th scope="col">Soort werk</th>${showQuantity?'<th class="money" scope="col">Aantal</th>':''}<th scope="col" class="money">Ex btw</th><th class="money" scope="col">Factuur</th><th scope="col">Actie</th></tr></thead>
    <tbody>${rows.map(row=>`<tr><td class="money">${escText(row.lineNumber)}</td><td class="calculation-line-description">${escText(row.subject)}</td><td>${lineWorkSelect(row,{inline:true,disabled:locked})}</td>
     ${showQuantity?'<td class="money">'+escText(isPrintLine(row)?row.qty??1:'—')+'</td>':''}<td class="money">${money(Number(price(row))||0)}</td><td class="money">${escText(row.invoiceNumber||row.factuurnummer||row.calculation?.invoiceReference||'—')}</td>
     <td><div class="calculation-line-actions"><button type="button" class="btn small primary" data-third-edit-line="${escText(row.id)}">Bewerken</button></div></td></tr>`).join('')}</tbody>
   </table></div>`:'<p class="subtext">Er zijn nog geen orderregels.</p>'}
   <p class="total"><span>Ordertotaal excl. btw</span> <strong>${money(total)}</strong></p>
   <div class="actions">
    ${locked?'':`<button type="submit" class="btn primary" form="third-dossier-title" data-save-action>Ordergegevens opslaan</button>
      <button type="submit" class="btn primary" form="third-dossier-title" value="add-line" data-add-action>+ Regel toevoegen</button>`}
    <button type="button" class="btn" data-dossier-add="${escText(d.id)}" data-add-action>Specialistische productcalculatie toevoegen</button>
    <button type="button" class="btn" data-dossier-quote="${escText(d.id)}">Conceptofferte bekijken</button>
    ${typeof CalculationClipboard==='undefined'?'':CalculationClipboard.pasteButton('dossier',d.id)}
    ${typeof BillingSetup==='undefined'?'':BillingSetup.button('dossier',d.id)}
   </div>
   ${!locked&&typeof Directory!=='undefined'?`<details class="calculation-billing"><summary>Factuuradres</summary>${Directory.invoiceField()}</details>`:''}
   </form>
  </div>`);
  const form=document.querySelector('#third-dossier-title');
  if(typeof OrderAddresses!=='undefined')OrderAddresses.mountDraft(form,d.calculationDestination);
  if(!locked&&d.customerNumber&&form?.addEventListener&&typeof Directory!=='undefined'){
   form.addEventListener('change',event=>{
    if(['contactId','contactName','contactPhone','contactMobile','contactEmail'].includes(event.target.name))form.dataset.contactChanged='yes';
    if(event.target.name==='invoiceId')form.dataset.invoiceChanged='yes';
   });
   void Directory.prefill(form,d.customerNumber,{existing:d});
  }
 }
 function start(){
  if(clientMode)return;
  const d=Dossiers.context();
  if(!d)return toast('Open een korte calculatie of aanvraag en kies Belettering → Werk derden.');
  if(shortLine(d)){
   const now=new Date().toISOString();
   const row={id:'A-'+crypto.randomUUID(),subject:clothDescription,route:'Belettering',type,
    qty:1,format:'',material:'',description:'',date:now.slice(0,10),due:'In overleg',dueISO:'',
    status:'calc',version:1,missing:'Werk derden nog calculeren.',history:[],files:[],materialCost:0};
   row.calculation=defaults(row,{orderCosts:true});
   Dossiers.attach(row,d.id);
   db.requests.unshift(row);
   if(save()===false){
    db.requests=db.requests.filter(item=>item!==row);
    return toast('De korte calculatie kon niet worden opgeslagen.');
   }
   Dossiers.consume();
   return openDetail(row.id,'calculatie',true);
  }
  if(d.standalonePurpose)return;
  Dossiers.consume();
  if(typeof LineArticles!=='undefined')return LineArticles.addLine(d.id);
  addLine(d.id);
 }
 function addLine(id){
  const d=Dossiers.get(id);
  if(!d||d.standalonePurpose||Dossiers.activeLines(id).some(row=>row.orderNumber))return;
  if(typeof activeId!=='undefined')activeId=null;
  showModal('Orderregel toevoegen',`<form id="third-line-header" class="dossier-wide" data-dossier="${escText(id)}">
   <div class="third-new-line-fields">
    <label><span class="label">Aantal</span><input class="field" name="qty" inputmode="decimal" required value="1"></label>
    <label><span class="label">Orderregelomschrijving</span><textarea class="field" name="subject" rows="3" required></textarea></label>
   </div>
   <p class="op-save-error" data-third-error hidden role="alert"></p>
   <div class="actions"><button class="btn primary" type="submit" data-save-action>Opslaan</button>
    <button class="btn" type="button" data-third-back="${escText(id)}">Annuleren</button></div>
  </form>`,escText(d.title));
  if(typeof drawerBack!=='undefined')drawerBack=()=>dossier(Dossiers.get(id));
 }
 function saveLineHeader(form){
  const d=Dossiers.get(form.dataset.dossier);
  if(!d||d.standalonePurpose||Dossiers.activeLines(d.id).some(row=>row.orderNumber))throw Error('Deze calculatie kan niet meer worden bewerkt.');
  const qty=number(form.elements.qty.value,'aantal'),subject=form.elements.subject.value.trim();
  if(!qty||!subject)throw Error('Vul een positief aantal en een orderregelomschrijving in.');
  const time=new Date().toISOString();
  const row={id:'A-'+crypto.randomUUID(),subject,route:'Belettering',type,qty,format:'',material:'',description:'',
   date:time.slice(0,10),createdAt:time,due:'In overleg',dueISO:'',status:'calc',version:1,
   missing:'Voeg een artikel toe aan deze orderregel.',history:[],files:[],materialCost:0,calculationSavedAt:time};
  row.calculation=defaults(row,{orderCosts:true});
  row.calculationResult=calculate(row.calculation);
  Dossiers.attach(row,d.id);
  db.requests.unshift(row);
  if(save()===false){
   db.requests=db.requests.filter(item=>item!==row);
   throw Error('De orderregel kon niet worden opgeslagen. Je invoer is behouden.');
  }
  form.dataset.saved='yes';
  render();
  editLine(row);
 }
 function editLine(row){
  if(!row)return;
  openDetail(row.id,'calculatie',true);
  if(typeof drawerBack!=='undefined')drawerBack=()=>dossier(Dossiers.get(row.dossierId));
 }
 document.addEventListener('input',event=>{
  const form=event.target.closest?.('#work-third-party-calc-form');
  if(form&&!clientMode&&!event.target.matches?.('[data-third-select]'))update(form);
 });
 document.addEventListener('change',event=>{
  const field=event.target,form=field.closest?.('#work-third-party-calc-form');
  if(!form||clientMode)return;
  if(field.hasAttribute?.('data-third-select'))return selectArticle(form,field.value);
  if(form.hasAttribute('data-third-direct')){
   if(field.dataset.thirdField==='supplierManual')return setDirectSupplier(form,field,field.value.trim());
   return update(form);
  }
  const row=field.closest('[data-third-part]'),get=key=>row?.querySelector('[data-third-field="'+key+'"]');
  if(field.dataset.thirdField==='typeId'){
   const item=getType(field.value);
   get('supplierLinkId').innerHTML=supplierOptions({typeId:field.value,supplierCategory:get('supplierCategory').value});
   get('supplierManual').value='';
   get('purchase').value=Calculation.decimalText(item?.[2]??0);
   get('markup').value=Calculation.decimalText(item?.[3]??defaultMarkup());
   row.querySelector('[data-third-unit]').textContent=item?.[4]||'';
  }
  if(field.dataset.thirdField==='supplierCategory'){
   const typeId=get('typeId').value,select=get('supplierLinkId'),current=select.value;
   const supplierLinkId=suppliers(typeId,field.value).some(row=>String(row[0])===current)?current:'';
   select.innerHTML=supplierOptions({typeId,supplierCategory:field.value,supplierLinkId});
   if(current&&!supplierLinkId)get('markup').value=Calculation.decimalText(getType(typeId)?.[3]??defaultMarkup());
  }
  if(field.dataset.thirdField==='supplierLinkId'){
   const item=getSupplier(get('typeId').value,get('supplierCategory').value,field.value);
   get('markup').value=Calculation.decimalText(item?.[4]??getType(get('typeId').value)?.[3]??defaultMarkup());
  }
  if(row){
   row.querySelector('[data-third-manual]').hidden=!!get('supplierLinkId').value;
   const probo=row.querySelector('[data-third-probo]');
   if(probo)probo.hidden=get('supplierManual').value!=='Probo';
  }
  update(form);
 });
 function selectArticle(form,index){
  form.dataset.articleSelection=index;
  form.querySelectorAll('[data-third-part]').forEach((item,i)=>{item.hidden=String(i)!==index;});
  form.querySelector('[data-third-remove]').disabled=index==='';
 }
 function openShortSupplier(form,row,vendor){
  const field=key=>row.querySelector('[data-third-field="'+key+'"]');
  if(!shortLine(currentLine(form.dataset.requestId)))return;
  const direct=form.hasAttribute('data-third-direct'),supplier=field('supplierManual');
  if(supplier.value!==vendor){
   if(!direct)return;
   setDirectSupplier(form,supplier,vendor);
  }
  const qty=Number(form.elements.qty.value),subject=form.elements.subject.value.trim();
  const validQty=Number.isSafeInteger(qty)&&qty>0;
  form.querySelector('[data-third-error]').hidden=true;
  const originalPurchase=field('purchase').value;
  const dialog=document.createElement('dialog');
  dialog.className='pc-dialog';
  dialog.setAttribute('aria-label','Uitvoering '+vendor);
  dialog.innerHTML=`<div class="pc-heading"><h3>Uitvoering ${vendor}</h3><div class="actions">
   ${vendor==='Print.com'?'<a class="btn small" href="https://app.print.com/" target="_blank" rel="noopener noreferrer">Open Print.com-app</a>':''}
   <button type="button" class="btn" data-close>Sluiten</button></div></div><div data-options></div>`;
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  const root=dialog.querySelector('[data-options]');
  const apply=(purchase,specifications,copies)=>{
   if(direct&&(!validQty||!subject))throw Error('Vul in Werk derden eerst het aantal en de artikelomschrijving in.');
   if(!dialog.isConnected||!row.isConnected||field('supplierManual').value!==vendor||field('purchase').value!==originalPurchase||
      (direct&&(Number(form.elements.qty.value)!==qty||form.elements.subject.value.trim()!==subject)))
    throw Error('De artikelgegevens zijn gewijzigd. Open de leveranciersuitvoering opnieuw.');
   const memo=field('memo'),details=specifications.filter(Boolean).join(' · ');
   const summary=direct||memo.value.trim()===details?details:[memo.value.trim(),details].filter(Boolean).join('\n');
   if(summary.length>memo.maxLength)throw Error('Er past geen leveranciersuitvoering meer bij de huidige specificaties.');
   if(summary)memo.value=summary;
   if(direct&&Number.isSafeInteger(copies)&&copies>0)form.elements.qty.value=copies;
   if(direct&&summary)memo.closest('details').open=true;
   field('purchase').value=Calculation.decimalText(purchase);
   update(form);
   dialog.close();
  };
  if(vendor==='Probo'){
   return ProboIntake.mount(root,{
    workThirdParty:true,focusSearch:direct,value:{qty:validQty?qty:1,purchase:originalPurchase},
    onApply:({purchase,qty:copies,format,paper,productName,code})=>apply(purchase,
     code?[copies+' × '+(productName||code),format,paper]:[],copies)
   });
  }
  mountPrintcom(root,{subject,qty,apply});
 }
 function mountPrintcom(root,{subject,qty,apply}){
  const copies=Number.isSafeInteger(qty)&&qty>0?qty:1;
  return PrintApiIntake.mount(root,{customer:{},searchCatalogue:true,source:{route:'Drukwerk',type:'doeken-banners',
   subject:subject||clothDescription,qty:copies,customerInput:{quickProductId:'doeken-banners'}},
   pricing:{copies,quantity:copies},
   onSubmit:input=>PrintcomPrice.open({supplier:'print.com',productKind:input.printApi.productId,
    sku:input.printApi.sku,catalogOptions:input.printApi.options,technique:'auto'},proof=>
    apply(proof.total,[input.printApi.name,...input.printApi.rows.map(([label,value])=>label+': '+value)],input.qty))
  });
 }
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-third-add],[data-third-remove],[data-third-new-line],[data-third-edit-line],[data-third-back],[data-third-price-open],[data-third-probo],[data-third-printcom]');
  if(!button||clientMode)return;
  if(button.dataset.thirdNewLine)return addLine(button.dataset.thirdNewLine);
  if(button.dataset.thirdEditLine)return editLine(currentLine(button.dataset.thirdEditLine));
  if(button.dataset.thirdBack)return dossier(Dossiers.get(button.dataset.thirdBack));
  const form=button.closest('#work-third-party-calc-form');
  if(!form)return;
  if(button.hasAttribute('data-third-probo')||button.hasAttribute('data-third-printcom'))
   return openShortSupplier(form,button.closest('[data-third-part]'),button.hasAttribute('data-third-probo')?'Probo':'Print.com');
  const container=form.querySelector('[data-third-parts]');
  if(button.hasAttribute('data-third-price-open')){
   const row=button.closest('[data-third-part]'),subject=row.querySelector('[data-third-field="subject"]'),
    kind=row.querySelector('[data-third-field="typeId"]'),error=row.querySelector('[data-third-article-error]');
   if(!subject.value.trim()||!getType(kind.value)){
    error.textContent='Kies een werksoort en vul de artikelomschrijving in.';
    error.hidden=false;
    (!getType(kind.value)?kind:subject).focus();
    return;
   }
   row.removeAttribute('data-third-identify');
   row.querySelector('[data-third-identify-controls]').hidden=true;
   row.querySelector('[data-third-price]').hidden=false;
   row.querySelector('[data-third-field="supplierLinkId"]').focus();
   return;
  }
  if(button.hasAttribute('data-third-add')){
   if(container.children.length>=maxParts)return toast('Maximaal '+maxParts+' artikelen per regel.');
   if(!container.children.length)form.dataset.manualTotal=form.elements.manualTotal.value.trim();
   const index=container.children.length;
   container.insertAdjacentHTML('beforeend',partHtml(part({prepressHours:.25}),index,{identify:true,short:shortLine(currentLine(form.dataset.requestId))}));
   selectArticle(form,String(index));
   container.lastElementChild.querySelector('[data-third-field="typeId"]')?.focus();
  }else{
   if(!form.dataset.articleSelection)return;
   const index=Number(form.dataset.articleSelection);
   container.children[index]?.remove();
   if(!container.children.length)form.elements.manualTotal.value=form.dataset.manualTotal||'0';
   Array.from(container.children).forEach((row,i)=>{row.querySelector('legend').textContent='Post '+(i+1)+' · Artikelgegevens';});
   selectArticle(form,'');
  }
  update(form);
 });
 document.addEventListener('submit',event=>{
  const form=event.target;
  if(clientMode||!['third-dossier-title','third-line-header','work-third-party-calc-form'].includes(form.id))return;
  event.preventDefault();
  if(form.id==='third-dossier-title'){
   const d=Dossiers.get(form.dataset.dossier),title=form.elements.title.value.trim(),po=form.elements.po.value.trim();
   if(!d||form.elements.title.readOnly)return;
   const error=form.querySelector('[data-header-error]');
   error.hidden=true;
   try{
    if(!title||title.length>200)throw Error('Vul de algemene orderomschrijving in.');
    const changes={title,po};
    const target=typeof OrderAddresses==='undefined'?undefined:OrderAddresses.readDraft(form);
    const priorTarget=d.calculationDestination;
    const targetChanged=target!==undefined&&JSON.stringify(target||null)!==JSON.stringify(priorTarget||null);
    if(targetChanged)changes.calculationDestination=target;
    if(typeof Directory!=='undefined'){
     const fields=Object.fromEntries(new FormData(form));
     if(form.dataset.contactChanged){
      const contact=Directory.requireHeader(fields,form);
      for(const key of ['contactId','contactName','contactPhone','contactMobile','contactEmail'])changes[key]=contact[key];
     }
     if(form.dataset.invoiceChanged){
      const billing=Directory.enrich(fields,form);
      changes.invoiceId=billing.invoiceId;changes.invoiceAddress=billing.invoiceAddress;
     }
    }
    const previous=Object.fromEntries(Object.keys(changes).map(key=>[key,d[key]]));
    const linked=Dossiers.activeLines(d.id).filter(row=>!row.orderNumber);
    const previousLines=linked.map(row=>{
     const inherited={};
     for(const key of Object.keys(changes)){
      if(['title','calculationDestination'].includes(key)||(row[key]??'')!==(previous[key]??''))continue;
      inherited[key]=row[key];
      row[key]=changes[key];
     }
     if(targetChanged){
      const previousFields=OrderAddresses.lineDestination(priorTarget);
      const sameAddress=JSON.stringify(row.executionAddress||null)===JSON.stringify(previousFields.executionAddress);
      if((row.executionMode||'')===previousFields.executionMode&&sameAddress){
       const nextFields=OrderAddresses.lineDestination(target);
       for(const key of Object.keys(nextFields))inherited[key]=row[key];
       Object.assign(row,nextFields);
      }
     }
     return [row,inherited];
    });
    Object.assign(d,changes);
    if(save()===false){
     Object.assign(d,previous);
     for(const [row,prior] of previousLines)Object.assign(row,prior);
     throw Error('De ordergegevens konden niet worden opgeslagen.');
    }
    render();
    if(event.submitter?.value==='add-line'){
     if(typeof LineArticles!=='undefined')LineArticles.addLine(d.id);
     else addLine(d.id);
    }else{
     dossier(d);
     toast('Ordergegevens opgeslagen.');
    }
   }catch(reason){error.textContent=reason.message;error.hidden=false;}
   return;
  }
  if(form.id==='third-line-header'){
   const error=form.querySelector('[data-third-error]');
   error.hidden=true;
   if(form.dataset.saved)return;
   try{saveLineHeader(form);}
   catch(reason){error.textContent=reason.message;error.hidden=false;}
   return;
  }
  const request=currentLine(form.dataset.requestId);
  if(!request||request.orderNumber)return;
  const error=form.querySelector('[data-third-error]');
  error.hidden=true;
  try{
   const data=read(form),ready=event.submitter?.value==='ready',qty=number(data.qty,'aantal');
   if(!qty||!data.subject||data.description.length>1000||data.invoiceReference.length>40)
    throw Error('Vul een positief aantal en een orderregelomschrijving in en controleer de overige velden.');
   if(form.hasAttribute('data-third-direct')&&(!Number.isSafeInteger(qty)||!data.parts[0]?.supplierManual))
    throw Error('Vul een geheel aantal in en kies een leverancier.');
   if(form.querySelector('[data-third-identify]'))throw Error('Open eerst de prijsinvoer van het nieuwe artikel of verwijder het artikel.');
   const result=calculate(data);
   if(ready&&(!data.reviewed||!data.parts.length||result.final<=0||data.parts.some(p=>!p.subject||!p.typeName)))
    throw Error('Vul per artikel de omschrijving en soort in, controleer het bedrag en vink Calculatie gecontroleerd aan.');
   const previous={...request};
   if(['sent','approved','declined','question'].includes(request.status))request.version++;
   request.calculation=data;
   request.calculationResult=result;
   request.subject=data.subject;
   request.qty=qty;
   request.description=data.description;
   request.materialCost=result.materialCost;
   request.status=typeof CalculationNext==='undefined'?(ready?'ready':'calc'):CalculationNext.saveStatus(request,ready);
   request.missing=ready?'':'Calculatie werk derden nog controleren.';
   request.history=[...(request.history||[]),'Werk derden '+(ready?'gecontroleerd':'als concept bewaard')];
   request.calculationSavedAt=new Date().toISOString();
   const returnToDossier=!ready&&request.dossierId&&!request.standalonePurpose;
   if(!(returnToDossier?save():calculationSaved(request,ready))){
    Object.assign(request,previous);
    throw Error('Opslaan is niet gelukt. De invoer staat nog open.');
   }
   if(returnToDossier){render();Dossiers.open(request.dossierId);}
   toast(ready?'Werk derden gecontroleerd en opgeslagen.':'Orderregel opgeslagen.');
  }catch(reason){error.textContent=reason.message;error.hidden=false;}
 });
 return {calculate,defaults,directEntry,supplierChooser,mountPrintcom,editor,read,start,update,hasDossier,dossier,lineWork,lineWorkSelect,lineWorkFields,saveLineWork};
})();
