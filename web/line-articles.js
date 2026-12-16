const LineArticles=(()=>{
 const external='werk-derden',manual='vast-bedrag',orderCostKind='orderkosten',limit=80;
 const spray='8',locationMount='10',cutFoil='18',colorado='24';
 const foilWork=kind=>kind===cutFoil||kind===colorado;
 const text=value=>String(value??'').trim();
 const byWorkType=new Intl.Collator('nl',{sensitivity:'base',numeric:true});
 const cents=value=>Math.round((value+Number.EPSILON)*100)/100;
 const printTypes={print:'Drukwerkproduct',purchase:'Inkoop drukwerk',finish:'Afwerking drukwerk'};
 const isPrint=kind=>kind.startsWith('druk:');
 const printWork=kind=>kind.slice(5);
 const printComponent=kind=>isPrint(kind)&&Object.hasOwn(printTypes,printWork(kind));
 const isOrderCost=article=>article.workType===orderCostKind;
 const products=data=>data.articles.filter(article=>!isOrderCost(article));
 const legacyOrderCost=article=>[manual,'druk:vast-bedrag'].includes(article.workType)&&text(article.description).toLowerCase()==='orderkosten';
 const name=kind=>kind===orderCostKind?'Orderkosten':kind===external?'Werk derden':kind===manual||kind==='druk:vast-bedrag'?'Vast bedrag':
  printComponent(kind)?printTypes[printWork(kind)]:Calculation.tariffs.find(row=>String(row[0])===(isPrint(kind)?printWork(kind):kind))?.[1]||kind;
 const signKinds=()=>[...Calculation.tariffs.filter(([id])=>id!==17&&(typeof MasterData==='undefined'||MasterData.isActive('tariffs',id))).map(([id,label])=>[String(id),label]),[external,'Werk derden'],[manual,'Vast bedrag']];
 const paperKinds=()=>[[1,'Opmaak'],[2,'Prepress'],...Object.entries(printTypes),['vast-bedrag','Vast bedrag']].map(([key,label])=>['druk:'+key,label]);
 const line=id=>db.requests.find(row=>row.id===id);
 const writable=row=>!!row&&!clientMode&&!row.orderNumber&&!Dossiers.inactive(row);
 const isArticleLine=row=>!!row?.calculation?.articleBased||!!(row?.dossierId&&!row.standalonePurpose&&row.calculation?.workThirdParty);
 const applies=d=>!!d&&!d.standalonePurpose&&(d.calculationHeaderSaved||Dossiers.activeLines(d.id).some(isArticleLine));
 const number=(value,label)=>{
  const result=Calculation.decimal(value);
  if(!Number.isFinite(result)||result<0||result>1000000)throw Error('Controleer '+label+'.');
  return result;
 };
 function model(row){
  const previous=row.calculation;
  if(previous?.articleBased)return structuredClone(previous);
  const parts=(previous?.parts||[]).filter(part=>part.subject||part.typeId||Number(part.purchase)||Number(part.extraPurchase)||Number(part.prepressHours));
  const articles=parts.map((part,index)=>({articleId:row.id+':'+(index+1),workType:external,
   description:part.subject||'Werk derden',calculation:structuredClone(part)}));
  const manualTotal=Calculation.decimal(previous?.manualTotal);
  if(!articles.length&&manualTotal>0)articles.push({articleId:row.id+':vast',workType:manual,description:row.subject,calculation:{amount:manualTotal}});
  return {articleBased:true,articles,orderCosts:parts.length?!!previous.orderCosts:!previous,
   reviewed:!!previous?.reviewed,planningExtras:structuredClone(previous?.planningExtras||[]),invoiceReference:previous?.invoiceReference||'',
   description:previous?.description||row.description||''};
 }
 const hasPrintArticles=row=>row.route==='Drukwerk'||model(row).articles.some(article=>printComponent(article.workType));
 const printArticleAction=print=>print?'+ Drukwerkproduct toevoegen':'+ Artikel toevoegen';
 function calculate(data,route='Belettering'){
  if(!Array.isArray(data.articles))throw Error('Controleer de artikelen per regel.');
  const items=products(data),fee=data.articles.find(isOrderCost);
  if(items.length>limit)throw Error('Maximaal '+limit+' artikelen per regel.');
  if(new Set(data.articles.map(article=>article.articleId)).size!==data.articles.length||data.articles.some(article=>!text(article.articleId)))
   throw Error('Elk artikel moet een eigen artikel-ID hebben.');
  let materialCost=0;
  const articles=items.map(article=>{
   const fields=article.calculation;
   if(article.workType===external){
    const result=WorkThirdParty.calculate({parts:[fields]});
    materialCost+=result.materialCost;
    return {...article,price:result.final};
   }
   if(printComponent(article.workType)){
    const result=PrintWork.componentResult({...fields,id:article.articleId,kind:printWork(article.workType),description:article.description});
    materialCost+=result.purchase;
    return {...article,price:result.sale};
   }
   if(foilWork(article.workType)&&fields.compactCut){
    const result=CutFoils.calculate({...fields,orderCosts:false});
    materialCost+=result.ink;
    return {...article,price:result.final};
   }
   if(article.workType===spray&&fields.compactSpray){
    const result=SprayCalculation.calculate({...fields,orderCosts:false});
    materialCost+=result.ink;
    return {...article,price:result.final};
   }
   const price=[manual,'druk:vast-bedrag'].includes(article.workType)?number(fields.amount,'bedrag'):
    number(fields.hours,'uren')*number(fields.rate,'tarief');
   return {...article,price:cents(price)};
  });
  const base=cents(articles.reduce((sum,article)=>sum+article.price,0));
  const costs=(data.orderCosts||fee)?Calculation.orderCosts(base,route):0;
  if(fee&&items.length)articles.push({...fee,price:costs,calculation:{amount:costs}});
  const extras=cents((data.planningExtras||[]).reduce((sum,part)=>sum+number(part.hours,'extra uren')*number(part.rate,'tarief'),0));
  return {articles,base,costs,extras,final:cents(base+costs+extras),materialCost:cents(materialCost),errors:[]};
 }
 function totalsLine(row){
  try{return calculate(model(row),row.route);}catch{return {articles:[],base:0,costs:0,extras:0,final:Number(price(row))||0};}
 }
 function back(id){if(typeof drawerBack!=='undefined')drawerBack=()=>Dossiers.open(id);}
 const memoField=value=>`<label class="article-line-memo"><span class="label">Regelinfo</span>
  <textarea class="field" name="memo" rows="5" maxlength="10000" placeholder="Aanwijzingen voor deze orderregel">${esc(value)}</textarea></label>`;
 const quantityField=(name,label,value)=>`<label><span class="label">${label}</span>
  <input class="field" type="number" min="1" step="1" name="${name}" value="${esc(value)}"></label>`;
 function readQuantity(value){
  const qty=number(value,'aantal');
  if(!Number.isInteger(qty)||qty<1)throw Error('Vul het aantal in als een positief geheel getal.');
  return qty;
 }
 function addLine(dossierId){
  const d=Dossiers.get(dossierId);
  if(!d||clientMode||d.standalonePurpose)return;
  const rows=Dossiers.activeLines(dossierId);
  if(rows.some(row=>row.orderNumber))return;
  const printLine=rows.length>0&&rows.every(row=>row.route==='Drukwerk'||(!row.route&&WorkThirdParty.lineWork(row)==='Drukwerk'));
  showModal('Orderregel toevoegen',`<form id="article-line-new" class="dossier-wide" data-dossier="${esc(dossierId)}">
   <p>Klant <strong>${esc(d.client)}</strong> · ${esc(d.title)}</p>
   <div class="third-new-line-fields${printLine?' print-line-fields':''}"><label><span class="label">Soort werk</span>${WorkThirdParty.lineWorkSelect(printLine?{route:'Drukwerk'}:{})}</label>
    <div data-print-line-quantity ${printLine?'':'hidden'}>${quantityField('qty','Aantal',1)}</div>
    <label><span class="label">Orderregelomschrijving</span><textarea class="field" name="subject" rows="3" required></textarea></label></div>
   ${memoField('')}
   <h3>Artikelen toewijzen</h3><p>Er zijn nog geen artikelen.</p>
   <p data-article-error class="op-save-error" role="alert" hidden></p>
   <div class="actions"><button class="btn primary" type="submit" data-save-action>Regel opslaan</button>
    <button class="btn primary" type="submit" value="add-article">${printArticleAction(printLine)}</button></div>
  </form>`);
  back(dossierId);
 }
 function open(id,{adding=false,highlightArticle=''}={}){
  const row=line(id);
  if(!row||clientMode)return;
  if(typeof ActionLists!=='undefined')ActionLists.trackRequest(row.id);
  const d=Dossiers.get(row.dossierId),data=model(row),result=totalsLine(row),edit=writable(row);
  const printLine=hasPrintArticles(row)||(!row.route&&WorkThirdParty.lineWork(row)==='Drukwerk');
  const hasSpecification=typeof QuoteLetter!=='undefined'&&(printLine||typeof row.productSpecification==='string');
  showModal('Orderregel',`<div class="dossier-wide">
   <p>Klant <strong>${esc(d?.client||row.client)}</strong> · ${esc(d?.title||'')}${data.articles.length?' · '+esc(row.route):''}</p>
   <form id="article-line-header" data-id="${esc(id)}" data-print-work-only="${printOnly(row)}">
    <fieldset ${edit?'':'disabled'}><div class="third-new-line-fields${printLine?' print-line-fields':''}">
     <label><span class="label">Soort werk</span>${WorkThirdParty.lineWorkSelect(row)}</label>
     ${printLine?quantityField('qty','Aantal',row.qty??1):''}
     <label><span class="label">Orderregelomschrijving</span><textarea class="field" name="subject" rows="3" required>${esc(row.subject)}</textarea></label>
    </div>
    ${hasSpecification?QuoteLetter.specificationEditor(row):''}
    ${memoField(row.memo??row.regelmemo??'')}
    <details><summary>Regelbedrag en factuurgegevens</summary><div class="form-grid">
     <label><span class="label">Ex btw</span><input class="field" value="${esc(money(result.final))}" readonly></label>
     <label><span class="label">Factuurnr</span><input class="field" name="invoiceReference" value="${esc(row.invoiceNumber||row.factuurnummer||data.invoiceReference)}" maxlength="40"></label>
    </div></details>
     ${edit?`<div class="actions article-line-actions">
      ${typeof QuoteLetter==='undefined'?'':QuoteLetter.vehicleButton(row,WorkThirdParty.lineWork(row)==='Voertuig')+(hasSpecification?'':QuoteLetter.detailButton(row))}
      <button class="btn small" type="submit" data-save-action>Regel opslaan</button></div>`:''}
    </fieldset><p data-article-error class="op-save-error" role="alert" hidden></p>
   </form>
   <h3>Artikelen toewijzen</h3>
   <div class="table-scroll"><table class="calculation-list calculation-articles">
     <colgroup><col class="calculation-list-number"><col class="calculation-article-work"><col>${printLine?'<col class="calculation-print-quantity">':''}<col class="calculation-list-price"><col class="${edit?'calculation-article-actions':'calculation-list-action'}"></colgroup>
     <thead><tr><th class="money" scope="col">#</th><th scope="col">Werksoort</th><th scope="col">Artikelomschrijving</th>${printLine?'<th class="money" scope="col">Aantal</th>':''}<th class="money" scope="col">Ex btw</th><th scope="col">Actie</th></tr></thead>
    <tbody>${result.articles.map((article,index)=>isOrderCost(article)?`<tr><td class="money">${index+1}</td><td>Orderkosten</td><td>Volgens de staffel</td>${printLine?'<td class="money">—</td>':''}<td class="money">${money(article.price)}</td><td></td></tr>`:
     `<tr ${highlightArticle===article.articleId?'class="article-copied"':''}><td class="money">${index+1}</td><td>${edit?articleWorkSelect(row,article):esc(name(article.workType))}</td><td>${esc(articleDescription(article))}</td>
     ${printLine?'<td class="money">'+esc(article.calculation.qty||'—')+'</td>':''}<td class="money">${money(article.price)}</td><td><div class="article-row-actions">
     <button type="button" class="btn primary small" data-line-article-edit="${esc(article.articleId)}" data-line-article-line="${esc(id)}">${edit?'Calculeren':'Bekijken'}</button>
     ${edit?`<button type="button" class="btn small" data-line-article-copy="${esc(article.articleId)}" data-line-article-line="${esc(id)}" title="Artikel kopiëren" aria-label="Artikel kopiëren: ${esc(article.description)}"><span aria-hidden="true">⧉</span> Kopiëren</button>
      <button type="button" class="btn small" data-line-article-delete="${esc(article.articleId)}" data-line-article-line="${esc(id)}" title="Artikel verwijderen" aria-label="Artikel verwijderen: ${esc(article.description)}"><span aria-hidden="true">×</span> Verwijderen</button>`:''}</div></td></tr>`).join('')||'<tr><td colspan="'+(printLine?6:5)+'">Er zijn nog geen artikelen.</td></tr>'}</tbody>
   </table></div>
   <p>Artikelen excl. btw <strong>${money(result.base)}</strong> · Orderkosten <strong>${money(result.costs)}</strong>${result.extras?' · Extra planuren '+money(result.extras):''}</p>
   ${edit?`<button type="button" class="btn primary" data-line-article-add="${esc(id)}" data-add-action>+ Artikel toevoegen</button>`:''}
   ${edit?articleEntry(row,adding):''}
   <div class="actions">
    ${edit?`${result.articles.length&&result.final>0?`<button type="button" class="btn" data-line-article-ready="${esc(id)}" data-save-action>Calculatie gecontroleerd en opslaan als offerte</button>`:''}`:''}
    <button type="button" class="btn" data-dossier-open="${esc(row.dossierId)}">Terug naar orderregels</button>
   </div>
  </div>`);
  back(row.dossierId);
  if(adding)document.querySelector('#article-kind [name=workType]')?.focus();
 }
 const printOnly=row=>row.route==='Drukwerk'||WorkThirdParty.lineWork(row)==='Drukwerk';
 function workKindGroups(row,{adding=false}={}){
  if(printOnly(row))return [['Drukwerk',paperKinds()]];
  const printKinds=adding&&products(model(row)).length?paperKinds().filter(([kind])=>kind==='druk:print'):paperKinds();
  return [['Belettering',signKinds()],['Drukwerk',printKinds]];
 }
 const includesKind=(groups,kind)=>groups.some(([,items])=>items.some(([id])=>id===kind));
 function workKindOptions(groups,current=''){
  const initial=!current?'<option value="">Kies een werksoort</option>':
   includesKind(groups,current)?'':`<option value="${esc(current)}" selected disabled>${esc(name(current))} (huidig)</option>`;
  return initial+groups.map(([route,items])=>`<optgroup label="${esc(route)}">${items.sort((a,b)=>byWorkType.compare(a[1],b[1])).map(([id,label])=>
   `<option value="${esc(id)}" ${id===current?'selected':''}>${esc(label)}</option>`).join('')}</optgroup>`).join('');
 }
 function articleWorkSelect(row,article){
  return `<select class="field calculation-line-work-select" data-article-work-type="${esc(article.workType)}" aria-label="Werksoort voor ${esc(article.description)}">
   ${workKindOptions(workKindGroups(row),article.workType)}</select>`;
 }
 function articleRoute(data,fallback){
  const routes=new Set(products(data).filter(article=>!legacyOrderCost(article)).map(article=>isPrint(article.workType)?'Drukwerk':'Belettering'));
  return routes.size===1?[...routes][0]:fallback;
 }
 function articleEntry(row,adding){
  return `<form id="article-kind" class="article-entry" data-id="${esc(row.id)}" ${adding?'':'hidden'}>
   <div class="article-entry-fields">
    <label><span class="label">Werksoort</span><select class="field" name="workType" required>${workKindOptions(workKindGroups(row,{adding:true}))}</select></label>
    <label><span class="label">Artikelomschrijving</span><input class="field" name="articleDescription" maxlength="160" required></label>
    <button class="btn primary" type="submit">Calculeren</button>
   </div>
   <p data-article-error class="op-save-error" role="alert" hidden></p>
  </form>`;
 }
 function choose(id){
  const row=line(id);
  if(!writable(row))return;
  const form=document.querySelector('#article-kind');
  if(form?.dataset?.id!==id)return open(id,{adding:true});
  form.hidden=false;
  form.querySelector('[name=workType]')?.focus();
 }
 const input=(key,label,value='',type='text')=>`<label><span class="label">${label}</span><input class="field" name="${key}" type="${type}" value="${esc(value)}" ${type==='text'?'maxlength="160"':''}></label>`;
 function externalSupplier(typeId,linkId){
  return WorkThirdPartyCatalog.suppliers.find(row=>String(row[0])===String(linkId)&&String(row[1])===String(typeId));
 }
 function isExternalProbo({typeId,supplierLinkId,supplierManual,supplierName}){
  const supplier=externalSupplier(typeId,supplierLinkId);
  return text(supplier?.[3]||(supplierLinkId?'':supplierManual||supplierName)).toLowerCase()==='probo';
 }
 function setExternalSupplier(box,name){
  const input=box.querySelector('[name="supplierManual"]');
  const previous=input.dataset.selectedSupplier;
  const typeId=box.querySelector('[name="typeId"]').value;
  const linked=WorkThirdPartyCatalog.suppliers.find(row=>String(row[1])===typeId&&row[3].trim().toLowerCase()===name.toLowerCase());
  if(previous&&previous.toLowerCase()!==name.toLowerCase()){
   box.querySelector('[name="purchase"]').value='0';
   const memo=box.querySelector('[name="memo"]');
   const oldMemo=proboConfigurations.get(box)?.memo;
   if(oldMemo&&memo.value.trim().endsWith(oldMemo))memo.value=memo.value.trim().slice(0,-oldMemo.length).trim();
   proboConfigurations.delete(box);
  }
  input.value=name;
  input.dataset.selectedSupplier=name;
  box.querySelector('[name="supplierLinkId"]').value=linked?.[0]??'';
  if(linked?.[4]!=null)box.querySelector('[name="markup"]').value=linked[4];
 }
 function printSupplier(c,{price=false}={}){
  if(typeof PrintSuppliers==='undefined')return input('supplier','Leverancier',c.supplier);
  const actual=PrintSuppliers.actual(c),known=c.supplier==='anders'?'anders':PrintSuppliers.choice(actual);
  const producers=[['','Kies een producent'],['print.com','Print.com'],['probo','Probo'],['Damen drukkers','Damen'],['anders','Anders']];
  const choice=price&&actual&&!producers.some(([id])=>id===known)?'anders':known;
  const options=price?producers.map(([id,label])=>`<option value="${id}" ${choice===id?'selected':''}>${label}</option>`).join(''):PrintSuppliers.options(choice);
  const selector=`<label><span class="label">${price?'Producent':'Leverancier'}</span><select class="field" name="supplier">${options}</select></label>`;
  return `${price?`<div class="article-print-supplier">${selector}<button type="button" class="btn primary small" data-line-printcom ${['print.com','probo'].includes(choice)?'':'hidden'}>Opvragen</button></div>`:selector}
   <div data-line-other-supplier ${choice==='anders'?'':'hidden'}>${input('supplierOther','Andere leverancier',choice==='anders'?actual:'')}</div>`;
 }
 const printFinishKey=value=>text(value).normalize('NFC').toLocaleLowerCase('nl-NL');
 const extraPrintProducts=[['kaartdrukwerk','Kaarten'],['posters','Posters']];
 const articlePrintProducts=()=>[...PrintWork.products,...extraPrintProducts];
 const printcomGroups=[
  ['kaarten-en-enveloppen','Kaarten en enveloppen',[['kaarten','Visitekaartjes'],['kaartdrukwerk','Kaarten'],['enveloppen','Enveloppen']]],
  ['flyers-folders-posters','Flyers, folders en posters',[['flyers','Flyers'],['folders','Folders'],['posters','Posters']]],
  ['brochures-groep','Brochures',[['geniet','Brochures (geniet)'],['brochures','Overige brochures']]],
  ['kantoordrukwerk','Kantoordrukwerk',[['briefpapier','Briefpapier'],['blocs','Notitieblokken'],['mappen','Presentatiemappen']]]
 ];
 const printcomCatalogue='Papier & Print';
 function printcomProductPath(choice,execution){
  const label=printcomGroups.flatMap(([, ,products])=>products).find(([id])=>id===choice)?.[1];
  const product=choice==='geniet'||choice==='brochures'?'Brochures':label;
  if(!product)return [];
  return [printcomCatalogue,product,...(execution&&execution.toLocaleLowerCase('nl-NL')!==product.toLocaleLowerCase('nl-NL')?[execution]:[])];
 }
 const printcomChoice=id=>({leaflets:'flyers'})[id]||id;
 const printcomBindingLabel=binding=>({hechten:'Geniet',verlijmen:'Verlijmd'})[binding]||'';
 function savedPrintcomPath({printcomLink:link,product}){
  if(!link)return '';
  const api=link.printApi;
  const path=link.productPath??(api?printcomProductPath(printcomChoice(api.productId),api.supplierName||api.name||api.sku):
   printcomProductPath(product,printcomBindingLabel(link.binding)));
  return path.join(' › ');
 }
 function articleDescription(article,path=savedPrintcomPath(article.calculation)){
  const description=text(article.description);
  if(!path)return description;
  const suffix='('+path+')';
  if(description===suffix||description.endsWith(' '+suffix))return description;
  const base=description.endsWith(path)?description.slice(0,-path.length).replace(/\s*·?\s*$/,''):description;
  return [base,suffix].filter(Boolean).join(' ');
 }
 function printFinishes(){
  const defaults=typeof IntakeWizard==='undefined'?['Schoonsnijden','Rillen','Vouwen','Boren','Bundelen']:
   IntakeWizard.finishingOptions.map(([,label])=>label);
  return new Map([...defaults,...(db.printArticleFinishes||[])].map(value=>[printFinishKey(value),value]));
 }
 function printProductFields(article){
  const f=article.calculation,list=esc('print-finish-'+article.articleId);
  const product=`<label><span class="label">Drukwerkproduct</span><select class="field" name="product">
   <option value="">Kies een productsoort</option>${articlePrintProducts().map(([key,label])=>`<option value="${esc(key)}" ${key===f.product?'selected':''}>${esc(label)}</option>`).join('')}
  </select></label>`;
  const finish=`<label><span class="label">Afwerking</span><input class="field" data-pw="finish" list="${list}"
   value="${esc(f.finish??'')}" maxlength="160" placeholder="Kies of typ een nieuwe afwerking">
   <datalist id="${list}">${[...printFinishes().values()].map(value=>`<option value="${esc(value)}"></option>`).join('')}</datalist></label>`;
  const online=['print.com','probo'].includes(f.supplier),manual=!!f.supplier&&!online;
  return `<div class="pw-print-layout">
   <div>${printSupplier(f,{price:true})}</div>
   <ul class="print-input-checklist" data-print-checklist ${online?'':'hidden'}>${printInputList(f.supplier)}</ul>
   <fieldset data-print-manual ${manual?'':'hidden disabled'}>
    ${PrintWork.printSpecificationFields(f,{articleFields:{description:input('description','Artikelomschrijving',article.description),product,finish,supplier:''}})}
    <div data-print-other-technique ${f.technique==='anders'?'':'hidden'}>${printMoneyField('techniqueOther','Andere techniek',f.techniqueOther,false)}</div>
   </fieldset>
   <section data-print-summary ${f.printcomLink||f.proboConfiguration?'':'hidden'}>${f.printcomLink||f.proboConfiguration?printSummary(article):''}</section>
   <div class="actions" data-print-work-actions ${online?'':'hidden'}>
    <button type="button" class="btn primary small" data-line-printcom data-print-edit-link ${f.printcomLink||f.proboConfiguration?'':'hidden'}>Invoer aanpassen</button>
    <button type="button" class="btn small" data-print-use-manual>Handmatig invoeren</button>
   </div>
   <div class="pw-print-layout" data-print-costs ${f.supplier?'':'hidden'}>
   <div class="pw-spec-row pw-price-row article-print-three">
    ${printMoneyField('purchase','Inkoop productie (€)',f.purchase)}
    ${printMoneyField('markup','Opslag (%)',f.markup??40)}
    ${printAmount('data-pw-production-sale','Verkoop productie (€)')}
   </div>
   <div class="pw-spec-row pw-price-row article-print-three">
    ${printMoneyField('prepressHours','Prepress (uur)',f.prepressHours)}
    ${printMoneyField('prepressRate','Prepresstarief (€/uur)',f.prepressRate)}
    ${printAmount('data-article-prepress','Prepress verkoop (€)')}
   </div>
   <div class="pw-spec-row pw-price-row article-print-total">${printAmount('data-pw-production-total','Totale verkoop incl. prepress (€)')}</div>
   <label><span class="label">Interne info / instructie</span><textarea class="field" data-pw="memo" rows="3" maxlength="1500">${esc(f.memo||'')}</textarea></label>
   </div>
  </div>`;
 }
 const printMoneyField=(key,label,value,numeric=true)=>`<label><span class="label">${label}</span>
  <input class="field" data-pw="${key}" ${numeric?'inputmode="decimal"':''} value="${esc(numeric?Calculation.decimalText(value):value??'')}"></label>`;
 const printAmount=(attribute,label)=>`<label><span class="label">${label}</span><output class="field" ${attribute}>—</output></label>`;
 function printInputList(supplier){
  const items=supplier==='probo'?['Probo-productcode','Aantal en formaat','Materiaal en afwerking','Inkoopprijs uit Probo']:
   ['Eindproduct en uitvoering','Oplage en formaat','Papier of materiaal','Bedrukking en afwerking'];
  return items.map(item=>'<li>'+item+'</li>').join('');
 }
 function printSummary(article,progress){
  const {calculation:c}=article,link=c.printcomLink;
  const rows=progress?.rows??c.proboConfiguration?.rows??link?.printApi?.rows??(link?[
   ['Oplage',c.qty],['Formaat',c.format],['Binnenwerk',c.innerPaper],['Omslag',c.coverPaper],
   ['Brocheren',link.binding==='hechten'?'Hechten':'Verlijmen'],['Afwerking',c.finish]]:[]);
  const language=c.supplier==='print.com'&&typeof PrintApiLanguage!=='undefined'?PrintApiLanguage:null;
  const execution=progress?.productPath?.join(' › ')||savedPrintcomPath(c)||progress?.name||link?.printApi?.name;
  return `<h3>${esc(articleDescription(article,execution))}</h3>
   ${progress?'<p class="subtext">Uitvoering nog te bevestigen</p>':''}
   <dl class="pc-specs">${rows.filter(([,value])=>text(value)).map(([label,value])=>
   `<div><dt>${esc(language?language.label({slug:label,title:label}):label)}</dt><dd>${esc(language?language.text(value):value)}</dd></div>`).join('')}</dl>`;
 }
 function showPrintMode(box,article){
  const manual=box.querySelector('[data-print-manual]'),summary=box.querySelector('[data-print-summary]');
  if(!manual||!summary)return;
  const c=article.calculation,online=['print.com','probo'].includes(c.supplier);
  const showManual=!!c.supplier&&(!online||manualPrintBoxes.has(box));
  const checklist=box.querySelector('[data-print-checklist]');
  if(checklist){checklist.hidden=!online||showManual;checklist.innerHTML=printInputList(c.supplier);}
  manual.hidden=manual.disabled=!showManual;
  const progress=printcomProgress.get(box);
  summary.hidden=showManual||(!c.printcomLink&&!c.proboConfiguration&&!progress?.rows.length);
  if(!summary.hidden)summary.innerHTML=printSummary(article,progress);
  const editLink=box.querySelector('[data-print-edit-link]');
  if(editLink)editLink.hidden=!c.printcomLink&&!c.proboConfiguration;
  const actions=box.querySelector('[data-print-work-actions]');
  if(actions)actions.hidden=!online||showManual;
  const costs=box.querySelector('[data-print-costs]');
  if(costs)costs.hidden=!c.supplier;
 }
 function printFields(kind,f){
  if(kind==='purchase')return PrintWork.purchaseEditorFields(f,{
   render:(key,label,value)=>key==='qty'?quantityField(key,label,value):input(key,label,value),renderSupplier:printSupplier
  });
  return input('supplier','Leverancier',f.supplier)+input('purchase','Inkoop hele oplage (€)',f.purchase)+
   input('markup','Opslag (%)',f.markup)+input('qty','Oplage',f.qty)+input('finish','Afwerking',f.finish);
 }
 function articleFields(article){
  if(article.workType==='druk:print')return printProductFields(article);
  const f=article.calculation,ext=article.workType===external;
  return `<div class="form-grid">
   ${input('description','Artikelomschrijving',article.description)}
   ${ext?`<label><span class="label">Productsoort</span><select class="field" name="typeId"><option value="">Kies productsoort</option>
    ${WorkThirdPartyCatalog.types.map(([id,label])=>`<option value="${esc(id)}" ${String(id)===String(f.typeId)?'selected':''}>${esc(label)}</option>`).join('')}</select></label>
    <input type="hidden" name="supplierLinkId" value="${esc(f.supplierLinkId||'')}">
    ${WorkThirdParty.supplierChooser(externalSupplier(f.typeId,f.supplierLinkId)?.[3]||f.supplierName||f.supplierManual||'',{
     id:'third-supplier-'+article.articleId,field:'name="supplierManual"'
    })}
    ${input('purchase','Inkoop (€)',f.purchase)}${input('markup','Opslag (%)',f.markup)}
    ${input('extraPurchase','Extra inkoop (€)',f.extraPurchase)}${input('extraMarkup','Opslag extra (%)',f.extraMarkup)}
    ${input('prepressHours','Prepressuren',Calculation.decimalText(f.prepressHours))}${input('prepressRate','Prepresstarief (€)',f.prepressRate)}`:
    printComponent(article.workType)?printFields(printWork(article.workType),f):
    [manual,'druk:vast-bedrag'].includes(article.workType)?input('amount','Bedrag excl. btw',f.amount):
     input('hours','Uren',f.hours)+input('rate','Uurtarief (€)',f.rate)}
   <label class="wide"><span class="label">Informatie / specificaties</span><textarea class="field" name="memo" maxlength="1500" rows="2">${esc(f.memo||'')}</textarea></label>
  </div>`;
 }
 function createArticle(kind,row){
  const tariff=isPrint(kind)?printWork(kind):kind;
  const rate=Calculation.tariffs.find(row=>String(row[0])===tariff)?.[2]||0;
  const calculation=kind===external?{purchase:0,markup:typeof MasterData==='undefined'?40:MasterData.get('markup',40),extraPurchase:0,
   extraMarkup:typeof MasterData==='undefined'?40:MasterData.get('markup',40),prepressHours:.25,prepressRate:typeof MasterData==='undefined'?95:MasterData.rate(2,95)}:
   printComponent(kind)?{...PrintWork.component(printWork(kind),row),product:'',purchase:0,...(kind==='druk:print'?{supplier:''}:{})}:
   [manual,'druk:vast-bedrag'].includes(kind)?{amount:0}:{hours:0,rate:typeof MasterData==='undefined'?rate:MasterData.rate(Number(tariff),rate)};
  return {articleId:'ART-'+crypto.randomUUID(),workType:kind,description:'',calculation};
 }
 function travelSummary(seconds,meters){
  const minutes=Math.round(seconds/60);
  const hours=Math.floor(minutes/60),remainder=minutes%60;
  const duration=hours?hours+' uur '+remainder+' min':minutes+' min';
  return duration+' · '+new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1}).format(meters/1000)+' km enkele reis';
 }
 function travelFields(article,row){
  const to=OrderAddresses.travelDestination(row),route=article.calculation.travelRoute;
  const current=to&&route?.to===to&&Number.isFinite(route.seconds)&&Number.isFinite(route.meters);
  return `<div class="box">
   <strong>Reistijd naar montagelocatie</strong>
   ${to?`<p>Van ${esc(OrderAddresses.workshopRouteAddress)} naar ${esc(to)}</p>
    <button type="button" class="btn small" data-calculate-mount-route>Bereken reistijd</button>`:
    '<p>Kies bij de klantcalculatie eerst een montageadres op locatie en sla de ordergegevens op.</p>'}
   <input type="hidden" name="travelTo" value="${esc(current?route.to:'')}">
   <input type="hidden" name="travelSeconds" value="${current?route.seconds:''}">
   <input type="hidden" name="travelMeters" value="${current?route.meters:''}">
   <p data-mount-route-result role="status">${current?esc(travelSummary(route.seconds,route.meters)):''}</p>
  </div>`;
 }
 async function calculateMountRoute(button,row){
  if(button.disabled)return;
  const box=button.closest('[data-line-article-box]');
  const to=OrderAddresses.travelDestination(row),output=box.querySelector('[data-mount-route-result]');
  if(!to)return;
  button.disabled=true;
  output.textContent='Reistijd ophalen bij Google Maps…';
  try{
   const data=await Vehicle.requestRoute(OrderAddresses.workshopRouteAddress,to);
   if(!box.isConnected)return;
   if(to!==OrderAddresses.travelDestination(row))throw Error('Het montageadres is gewijzigd. Open het artikel opnieuw.');
   box.querySelector('[name=travelTo]').value=to;
   box.querySelector('[name=travelSeconds]').value=data.durationSeconds;
   box.querySelector('[name=travelMeters]').value=data.distanceMeters;
   output.textContent=travelSummary(data.durationSeconds,data.distanceMeters);
  }catch(error){
   if(box.isConnected)output.textContent=error.message||'De reistijd kon niet worden opgehaald.';
  }finally{
   button.disabled=false;
  }
 }
 const articleBox=(article,edit,row,removable=edit)=>`<fieldset class="box" data-line-article-box="${esc(article.articleId)}"
  ${article.workType==='druk:print'?`data-print-current-supplier="${esc(article.calculation.supplier||'')}"`:''} ${edit?'':'disabled'}>
  <legend>Artikel ${esc(article.articleId)}</legend>${articleFields(article)}
  ${article.workType===locationMount?travelFields(article,row):''}
  ${article.workType==='druk:purchase'?'':'<p data-line-article-price aria-live="polite"></p>'}
  ${edit&&removable?'<button type="button" class="btn small" data-line-article-remove>× Verwijderen</button>':''}
 </fieldset>`;
 function workScreen(id,kind,{newDescription='',articleId='',replacement=null}={}){
  const row=line(id);
  if(!row||clientMode||!isArticleLine(row))return;
  const edit=writable(row),articles=replacement?[replacement]:model(row).articles.filter(article=>article.workType===kind);
  const selected=articles.find(article=>article.articleId===articleId);
  if(kind===spray)return sprayScreen(row,{article:selected,description:newDescription,replacement});
  if(replacement&&foilWork(kind))return foilScreen(row,kind,null,replacement.description,replacement.articleId);
  if(foilWork(kind)&&(newDescription||selected?.calculation.compactCut)){
   return foilScreen(row,kind,selected,newDescription);
  }
  if(newDescription&&edit&&model(row).articles.length<limit)articles.push({...createArticle(kind,row),description:newDescription});
  showModal(name(kind),`<form id="article-work-form" class="dossier-wide" data-id="${esc(id)}" data-kind="${esc(kind)}" ${replacement?`data-replaces="${esc(replacement.articleId)}"`:''}>
   <p>Klant <strong>${esc(row.client)}</strong> · Regel <strong>${esc(row.subject)}</strong></p>
   <div data-line-article-boxes>${articles.filter(article=>!foilWork(kind)||!article.calculation.compactCut).map(article=>articleBox(article,edit,row,!replacement)).join('')}</div>
   <p data-article-error class="op-save-error" role="alert" hidden></p>
   <div class="actions">${edit?`${replacement?'':`<button type="button" class="btn" data-line-article-repeat ${foilWork(kind)?'hidden':''} data-add-action>+ ${esc(name(kind))} toevoegen</button>`}
    <button type="submit" class="btn primary" data-save-action>Artikelen opslaan</button>`:''}
    <button type="button" class="btn" data-line-article-return="${esc(id)}">Terug naar orderregel</button></div>
  </form>`);
  if(typeof drawerBack!=='undefined')drawerBack=()=>open(id);
  const form=document.querySelector('#article-work-form');
  if(form?.querySelectorAll){
   for(const box of form.querySelectorAll('[data-line-article-box]')){
    const fields=articles.find(article=>article.articleId===box.dataset.lineArticleBox)?.calculation;
    const proof=fields?.supplierPriceCheck;
    if(proof)printcomPrices.set(box,proof);
    if(fields?.printcomLink)printcomLinks.set(box,fields.printcomLink);
    if(fields?.proboConfiguration)proboConfigurations.set(box,fields.proboConfiguration);
   }
   refresh(form);
   if(articleId)Array.from(form.querySelectorAll('[data-line-article-box]')).find(box=>box.dataset.lineArticleBox===articleId)?.querySelector('[name=description]')?.focus();
  }
 }
 function foilScreen(row,kind,article,description,replaces=''){
  const d=CutFoils.defaults({...row,subject:article?.description||description,compactPrint:kind===colorado,vehicleCalculation:article?.calculation});
  d.orderCosts=false;
  showModal(name(kind),CutFoils.editor(row,d,{articleKind:kind,articleId:replaces||article?.articleId||'ART-'+crypto.randomUUID(),articleReplacement:replaces,editable:writable(row),existing:!!article}));
  if(typeof drawerBack!=='undefined')drawerBack=()=>open(row.id);
  CutFoils.update();
  Vehicle.loadMapsStatus();
 }
 let sprayEditing=null;
 function sprayScreen(row,{article,description='',replacement}={}){
  const original=replacement?model(row).articles.find(item=>item.articleId===replacement.articleId):article;
  const articleId=original?.articleId||'ART-'+crypto.randomUUID();
  const calculation=SprayCalculation.articleDefaults(original?.description||description,replacement?null:article?.calculation);
  if(replacement)calculation.instruction=original?.calculation.memo||original?.calculation.instruction||'';
  sprayEditing={lineId:row.id,articleId,original:original?JSON.stringify(original):null};
  showModal(name(spray),SprayCalculation.editor({calculation,calculationResult:{final:original?.price}},{
   articleLine:row.id,articleId,existing:!!article&&!replacement,editable:writable(row)
  }));
  if(typeof drawerBack!=='undefined')drawerBack=()=>open(row.id);
  SprayCalculation.update();
 }
 document.addEventListener('submit',event=>{
  const form=event.target,{sprayArticleLine:lineId,sprayArticleId:articleId}=form.dataset||{};
  if(form.id!=='spray-calc-form'||!lineId)return;
  event.preventDefault();
  const row=line(lineId);
  if(!writable(row))return;
  try{
   const data=model(row),index=data.articles.findIndex(article=>article.articleId===articleId);
   const latest=index<0?null:JSON.stringify(data.articles[index]);
   if(sprayEditing?.lineId!==lineId||sprayEditing.articleId!==articleId||sprayEditing.original!==latest)
    throw Error('Het artikel is gewijzigd. Open de orderregel opnieuw.');
   if(index<0&&products(data).length>=limit)throw Error('Maximaal '+limit+' artikelen per regel.');
   const calculation=SprayCalculation.read(form),description=text(calculation.subject);
   calculation.subject=description;
   calculation.orderCosts=false;
   calculation.memo=text(calculation.instruction);
   const article={articleId,workType:spray,description,calculation};
   if(index<0)data.articles.push(article);
   else data.articles[index]=article;
   const adding=event.submitter?.value==='save-and-add'&&products(data).length<limit;
   saveModel(row,data,{route:articleRoute(data,row.route),reopen:!adding,highlightArticle:articleId});
   if(adding){render();sprayScreen(row);}
  }catch(error){
   const output=form.querySelector('[data-sp-error]');
   output.textContent=error.message;
   output.hidden=false;
   output.scrollIntoView?.({block:'nearest'});
  }
 });
 document.addEventListener('submit',event=>{
  const form=event.target,id=form.dataset?.foilArticleLine;
  if(form.id!=='vehicle-calc-form'||!id)return;
  event.preventDefault();
  const row=line(id);
  if(!writable(row))return;
  try{
   const data=model(row),{foilArticleId:articleId,foilArticleKind:kind,foilArticleReplacement:replaces}=form.dataset;
   if(!foilWork(kind))return;
   const index=data.articles.findIndex(article=>article.articleId===articleId&&(replaces===articleId?article.workType!==kind:article.workType===kind));
   if(replaces&&index<0)throw Error('Het oorspronkelijke artikel is gewijzigd. Open de orderregel opnieuw.');
   if(event.submitter?.value==='remove'){
    if(index<0||replaces)return;
    data.articles.splice(index,1);
    return saveModel(row,data);
   }
   if(index<0&&products(data).length>=limit)throw Error('Maximaal '+limit+' artikelen per regel.');
   const calculation=CutFoils.read(form),description=text(calculation.subject);
   if(!description||description.length>160)throw Error('Vul de artikelomschrijving in.');
   const article={articleId,workType:kind,description,calculation};
   if(index<0)data.articles.push(article);
   else data.articles[index]=article;
   saveModel(row,data,{route:replaces?articleRoute(data,row.route):'Belettering'});
  }catch(error){
   const output=form.querySelector('[data-cut-error]');
   output.textContent=error.message;
   output.hidden=false;
  }
 });
 function readArticle(kind,box){
  const fields=Object.fromEntries(Array.from(box.querySelectorAll('[name]'),field=>[field.name,text(field.value)]));
  const {description,travelTo,travelSeconds,travelMeters,...calculation}=fields;
  if(kind===locationMount&&travelTo&&travelSeconds&&travelMeters){
   const seconds=Number(travelSeconds),meters=Number(travelMeters);
   if([seconds,meters].every(value=>Number.isFinite(value)&&value>=0))calculation.travelRoute={to:travelTo,seconds,meters};
  }
  if(kind==='druk:print'){
   for(const field of box.querySelectorAll('[data-pw],[data-pw-check]')){
    if(field.dataset?.pwCheck)calculation[field.dataset.pwCheck]=field.checked;
    else if(field.dataset?.pw)calculation[field.dataset.pw]=text(field.value);
   }
   calculation.layoutVersion=2;
   calculation.prepressAuto=true;
   const priced=printcomPrices.get(box);
   if(priced)calculation.supplierPriceCheck=priced;
   const link=printcomLinks.get(box);
   if(link&&link.fingerprint===priceFingerprint(calculation))calculation.printcomLink=link;
   const probo=proboConfigurations.get(box);
   if(probo&&calculation.supplier==='probo')calculation.proboConfiguration=probo;
  }
  if(kind===external){
   const supplier=externalSupplier(calculation.typeId,calculation.supplierLinkId);
   calculation.typeName=WorkThirdPartyCatalog.types.find(row=>String(row[0])===calculation.typeId)?.[1]||'';
   calculation.supplierId=supplier?.[2]??null;
   calculation.supplierName=supplier?.[3]||calculation.supplierManual||'';
   calculation.supplierCustomerNumber=supplier?.[5]??null;
   const probo=proboConfigurations.get(box);
   if(probo&&isExternalProbo(calculation))calculation.proboConfiguration=probo;
  }
  return {articleId:box.dataset.lineArticleBox,workType:kind,description,calculation};
 }
 const printcomPrices=new WeakMap(),printcomLinks=new WeakMap(),printcomProgress=new WeakMap(),proboConfigurations=new WeakMap(),manualPrintBoxes=new WeakSet();
 const priceOptions=['product','supplier','qty','format','innerPaper','coverPaper','innerPages','coverPages','innerFC','coverFC','innerPMS','coverPMS','technique','finish'];
 const priceFingerprint=c=>JSON.stringify(priceOptions.map(key=>c[key]??''));
 function checkPrintcomPrice(c){
  const price=c.supplierPriceCheck;
  if(!price)return;
  if(Calculation.decimal(c.purchase)!==price.total||c.supplier!=='print.com'){
   delete c.supplierPriceCheck;
   return;
  }
  if(price.fingerprint!==priceFingerprint(c))throw Error('De uitvoering is gewijzigd. Vraag de Print.com-prijs opnieuw op of vul een handmatige inkoopprijs in.');
 }
 function printcomDialog(title='Uitvoering Print.com'){
  const dialog=document.createElement('dialog');
  dialog.className='pc-dialog';
  dialog.setAttribute('aria-label',title);
  dialog.innerHTML='<div class="pc-heading"><h3>'+esc(title)+'</h3><div class="actions"><button class="btn small" type="button" data-print-products-back hidden>Terug naar Papier &amp; Print</button><button class="btn" type="button" data-close>Sluiten</button></div></div><div data-options></div>';
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
 }
 function openExternalProbo(form,box,row){
  const original=readArticle(external,box).calculation;
  if(!writable(row)||!isExternalProbo(original))return;
  const dialog=printcomDialog('Uitvoering Probo'),prior=original.proboConfiguration;
  const originalState=JSON.stringify(original);
  ProboIntake.mount(dialog.querySelector('[data-options]'),{
   workThirdParty:true,focusSearch:true,prior,
   value:{qty:prior?.qty||row.qty,format:prior?.format,innerPaper:prior?.paper,purchase:original.purchase},
   onApply:({purchase,qty,format,paper,productName,price,rows,...configuration})=>{
    if(!form.isConnected||!box.isConnected||!writable(line(row.id))||
       JSON.stringify(readArticle(external,box).calculation)!==originalState)
     throw Error('Het artikel is gewijzigd. Open de Probo-uitvoering opnieuw.');
    const field=name=>box.querySelector('[name="'+name+'"]');
    const heading=qty+' × '+(productName||configuration.code);
    const details=[...new Set([...rows.filter(([label])=>!['Probo-productcode','Aantal','Formaat','Materiaal'].includes(label))
     .map(([,value])=>value),paper,format].filter(Boolean))];
    const total=price?`Totaal excl. btw ${money(price.production)} + ${money(price.shipping)} + ${money(price.packaging)} = ${money(purchase)}`:
     'Totaal excl. btw '+money(purchase);
    const currentMemo=field('memo').value.trim();
    const previous=prior?.memo;
    const notes=previous&&currentMemo.endsWith(previous)?currentMemo.slice(0,-previous.length).trim():currentMemo;
    const memo=configuration.code?[heading,...details].join('; ')+'\n'+total:'';
    const combined=[notes,memo].filter(Boolean).join('\n\n');
    if(combined.length>field('memo').maxLength)throw Error('Er past geen Probo-resumé meer bij de huidige specificaties.');
    field('purchase').value=Calculation.decimalText(purchase);
    if(memo){
     field('memo').value=combined;
     proboConfigurations.set(box,{...configuration,qty,format,paper,productName,memo});
    }
    dialog.close();
    refresh(form);
   }
  });
 }
 function openExternalPrintcom(form,box,row){
  const original=readArticle(external,box);
  const originalState=JSON.stringify(original.calculation);
  const dialog=printcomDialog('Uitvoering Print.com');
  dialog.querySelector('.pc-heading .actions').insertAdjacentHTML('afterbegin',
   '<a class="btn small" href="https://app.print.com/" target="_blank" rel="noopener noreferrer">Open Print.com-app</a>');
  WorkThirdParty.mountPrintcom(dialog.querySelector('[data-options]'),{
   subject:original.description,qty:Number(row.qty),
   apply:(purchase,specifications)=>{
    if(!dialog.isConnected||!form.isConnected||!box.isConnected||!writable(line(row.id))||
       JSON.stringify(readArticle(external,box).calculation)!==originalState)
     throw Error('Het artikel is gewijzigd. Open de Print.com-uitvoering opnieuw.');
    const memo=box.querySelector('[name="memo"]');
    const combined=[memo.value.trim(),specifications.filter(Boolean).join(' · ')].filter(Boolean).join('\n\n');
    if(combined.length>memo.maxLength)throw Error('Er past geen Print.com-uitvoering meer bij de huidige specificaties.');
    box.querySelector('[name="purchase"]').value=Calculation.decimalText(purchase);
    memo.value=combined;
    dialog.close();
    refresh(form);
   }
  });
 }
 function openProducerInput(form,box,row,{edit=false}={}){
  const value=readArticle('druk:print',box).calculation;
  if(value.supplier==='print.com')return openPrintcomPrice(form,box,row,{
   choice:edit&&value.printcomLink?
    ({leaflets:'flyers',folders:'folders'}[value.printcomLink.printApi?.productId]||
     (value.product==='brochures'&&value.printcomLink.binding==='hechten'?'geniet':value.product)):''
  });
  if(value.supplier!=='probo')return;
  const dialog=printcomDialog('Uitvoering Probo'),fingerprint=priceFingerprint(value);
  ProboIntake.mount(dialog.querySelector('[data-options]'),{value,prior:value.proboConfiguration,
   onProgress:progress=>{printcomProgress.set(box,progress);showPrintMode(box,readArticle('druk:print',box));},
   onApply:({qty,format,paper,purchase,...configuration})=>{
    const latest=readArticle('druk:print',box).calculation;
    if(!form.isConnected||!box.isConnected||!writable(row)||priceFingerprint(latest)!==fingerprint||latest.purchase!==value.purchase)
     throw Error('Het artikel is gewijzigd. Open de Probo-uitvoering opnieuw.');
    for(const [key,val] of Object.entries({qty,format,innerPaper:paper,purchase}))
     box.querySelector('[data-pw="'+key+'"]').value=String(val);
    const product=box.querySelector('[name=product]');
    if(!product.value)product.value='anders';
    proboConfigurations.set(box,configuration);
    printcomProgress.delete(box);
    manualPrintBoxes.delete(box);
    showPrintMode(box,readArticle('druk:print',box));
    dialog.close();
    refresh(form);
   }});
 }
 const productScreen=new WeakMap();
 function openPrintcomPrice(form,box,row,{dialog=null,choice='',openGroup=''}={}){
  const original=readArticle('druk:print',box).calculation;
  const product=({flyers:'leaflets-folders',folders:'leaflets-folders',geniet:'brochures'})[choice]||choice;
  const c={...original,product};
  if(c.supplier!=='print.com'||!writable(row)){dialog?.close();return;}
  const qty=readQuantity(c.qty),technique=c.technique||'auto';
  if(!['auto','Digitaal','HP Indigo','Inkjet','offset'].includes(technique))
   throw Error('Kies voor Print.com een ondersteunde druktechniek of laat de techniek leeg.');
  dialog??=printcomDialog();
  const screen={};
  productScreen.set(dialog,screen);
  const root=dialog.querySelector('[data-options]');
  const back=dialog.querySelector('[data-print-products-back]');
  const group=printcomGroups.find(([, ,products])=>products.some(([id])=>id===choice))?.[0]||
   (choice==='leaflets-folders'?'flyers-folders-posters':'');
  const choosing=!choice||choice==='anders';
  back.hidden=choosing;
  back.onclick=()=>{
   printcomProgress.delete(box);
   showPrintMode(box,readArticle('druk:print',box));
   openPrintcomPrice(form,box,row,{dialog,openGroup:group});
  };
  if(choosing){
   root.innerHTML=`<h4>Papier &amp; Print</h4><div class="pc-product-tree">${printcomGroups.map(([id,label,products])=>
    `<details name="printcom-product-groups" data-print-group="${esc(id)}" ${id===openGroup?'open':''}>
     <summary>${esc(label)}</summary><div>${products.map(([product,name])=>
      `<button type="button" class="btn small" data-print-product="${esc(product)}">${esc(name)}</button>`).join('')}</div>
    </details>`).join('')}</div>`;
   for(const button of root.querySelectorAll('[data-print-product]'))button.onclick=()=>{
    openPrintcomPrice(form,box,row,{dialog,choice:button.dataset.printProduct});
   };
   return;
  }
  const fingerprint=priceFingerprint(original),sameProduct=original.product===product;
  const priorLink=sameProduct?(original.printcomLink??(original.supplierPriceCheck?.fingerprint===fingerprint?original.supplierPriceCheck:null)):null;
  const ensureCurrent=()=>{
   const latest=readArticle('druk:print',box).calculation;
   if(productScreen.get(dialog)!==screen||!form.isConnected||!box.isConnected||!writable(row)||priceFingerprint(latest)!==fingerprint||latest.purchase!==original.purchase)
    throw Error('Het artikel is gewijzigd. Open de Print.com-uitvoering opnieuw.');
  };
  const pathFor=api=>printcomProductPath(choice==='leaflets-folders'?printcomChoice(api?.productId):choice,
   api?.supplierName||api?.name||api?.sku);
  const brochurePath=binding=>printcomProductPath(choice,printcomBindingLabel(binding));
  const linkChoices=(spec,input,changes={})=>{
   ensureCurrent();
   if(!sameProduct)box.querySelector('[name=product]').value=product;
   const newQty=String(input?.qty??spec.qty??qty);
   for(const [key,value] of Object.entries({...changes,qty:newQty})){
    if(value===c[key])continue;
    const field=box.querySelector('[data-pw="'+key+'"],[data-pw-check="'+key+'"]')||box.querySelector('[data-pw="'+key+'"]');
    if(field){if(typeof value==='boolean')field.checked=value;else field.value=value;}
   }
   const nextFingerprint=priceFingerprint(readArticle('druk:print',box).calculation);
   const productPath=input?pathFor(input.printApi):brochurePath(spec.binding);
   const link={fingerprint:nextFingerprint,productPath,...(input?{printApi:input.printApi}:{binding:spec.binding})};
   printcomLinks.set(box,link);
   manualPrintBoxes.delete(box);
   printcomProgress.delete(box);
   return nextFingerprint;
  };
  const takeLink=(spec,input,changes)=>{
   const proof=c.supplierPriceCheck;
   if(sameProduct&&proof&&Calculation.decimal(c.purchase)===proof.total){
    const oldApi=priorLink?.printApi,newApi=input?.printApi;
    const entries=api=>Object.entries(api?.options||{}).sort(([a],[b])=>a.localeCompare(b));
    if(priceFingerprint({...c,...changes})!==fingerprint||priorLink?.binding!==spec.binding||oldApi?.sku!==newApi?.sku||
     JSON.stringify(entries(oldApi))!==JSON.stringify(entries(newApi)))
     throw Error('Vraag bij de gewijzigde uitvoering opnieuw een inkoopprijs op, of vul eerst een handmatige inkoopprijs in.');
   }
   linkChoices(spec,input,changes);
   if(!sameProduct){
    box.querySelector('[data-pw="purchase"]').value='0';
    printcomPrices.delete(box);
   }
   showPrintMode(box,readArticle('druk:print',box));
   dialog.close();
   if(!sameProduct)refresh(form);
   toast('Print.com-uitvoering overgenomen. Sla het artikel op om de koppeling te bewaren.');
  };
  const request=(spec,input=null,changes)=>{
   if(!dialog.isConnected)return;
   return PrintcomPrice.open(spec,proof=>{
    const nextFingerprint=linkChoices(spec,input,changes);
    box.querySelector('[data-pw="purchase"]').value=Calculation.decimalText(proof.total);
    printcomPrices.set(box,{...proof,fingerprint:nextFingerprint,...(input?{printApi:input.printApi}:{})});
    showPrintMode(box,readArticle('druk:print',box));
    dialog.close();
    refresh(form);
    toast('Print.com-inkoopprijs overgenomen. Sla het artikel op om de prijs te bewaren.');
   });
  };
  if(c.product==='brochures'){
   const laminates={'1-zijdig matlaminaat':'mat1','2-zijdig matlaminaat':'mat2','1-zijdig glanslaminaat':'glans1','2-zijdig glanslaminaat':'glans2'};
   root.innerHTML=`<div class="form-grid">
    ${printMoneyField('qty','Oplage',c.qty)}${printMoneyField('format','Formaat',c.format,false)}
    ${printMoneyField('innerPages','Pagina’s binnenwerk',c.innerPages)}${printMoneyField('innerPaper','Papier binnenwerk',c.innerPaper,false)}
    ${printMoneyField('coverPages','Pagina’s aparte omslag',c.coverPages)}${printMoneyField('coverPaper','Papier omslag',c.coverPaper,false)}
    <label class="calc-check"><input type="checkbox" data-pw-check="innerFC" ${c.innerFC&&!c.innerPMS?'checked':''}> Binnenwerk tweezijdig full colour</label>
    <label class="calc-check"><input type="checkbox" data-pw-check="coverFC" ${c.coverFC&&!c.coverPMS?'checked':''}> Omslag tweezijdig full colour</label>
    <label><span class="label">Veredeling omslag</span><select class="field" data-pw="finish">
     ${['',...new Set([...Object.keys(laminates),c.finish].filter(Boolean))].map(key=>`<option value="${esc(key)}" ${key===c.finish?'selected':''}>${esc(key||'Geen')}</option>`).join('')}
    </select></label>
    <label><span class="label">Brocheren</span>${choice==='geniet'?'<input class="field" data-binding value="hechten" readonly>':
     '<select class="field" data-binding><option value="">Maak een keuze</option><option value="hechten">Hechten</option><option value="verlijmen">Verlijmen</option></select>'}</label>
   </div><p data-brochure-print-error class="op-save-error" role="alert" hidden></p>
   <div class="actions"><button type="button" class="btn" data-link>Koppeling overnemen</button><button type="button" class="btn primary" data-quote>Inkoopprijs opvragen</button></div>`;
   const binding=root.querySelector('[data-binding]'),error=root.querySelector('[data-brochure-print-error]');
   binding.value=choice==='geniet'?'hechten':priorLink?.binding||'';
   const read=()=>Object.fromEntries([...root.querySelectorAll('[data-pw],[data-pw-check]')].map(field=>
    field.dataset.pwCheck?[field.dataset.pwCheck,field.checked]:[field.dataset.pw,text(field.value)]));
   const report=()=>{
    const d=read();
    printcomProgress.set(box,{name:'Brochure',productPath:brochurePath(binding.value),rows:[['Oplage',d.qty],['Formaat',d.format],
     ['Papier binnenwerk',d.innerPaper],['Pagina’s binnenwerk',d.innerPages],['Papier omslag',d.coverPaper],
     ['Brocheren',binding.value],['Afwerking',d.finish]]});
    showPrintMode(box,readArticle('druk:print',box));
   };
   const send=callback=>{
    try{
     const d=read(),coverPages=Calculation.decimal(d.coverPages),innerPages=Calculation.decimal(d.innerPages);
     const finish=d.finish.toLocaleLowerCase('nl-NL'),copies=readQuantity(d.qty);
     if(!binding.value||!d.format||!d.innerPaper||!Number.isSafeInteger(innerPages)||innerPages<1||!Number.isSafeInteger(coverPages)||coverPages<0||coverPages&&!d.coverPaper)
      throw Error('Vul de brochuregegevens in en kies hoe de brochure wordt gebonden.');
     if(finish&&finish!=='geen'&&(!coverPages||!Object.hasOwn(laminates,finish)))
      throw Error('Gebruik de specialistische brochurecalculatie voor deze afwerking.');
     if(!d.innerFC||coverPages&&!d.coverFC)throw Error('Print.com ondersteunt via dit scherm tweezijdig full colour voor brochures.');
     error.hidden=true;
     return callback({supplier:'print.com',qty:copies,technique,binding:binding.value,format:d.format,innerPaper:d.innerPaper,
      innerPages,innerPrinting:'fc/fc',coverType:coverPages?'separate':'self',coverPages,coverFormat:d.format,
      coverPaper:d.coverPaper,coverPrinting:d.coverFC?'fc/fc':'anders',
      coverFinish:laminates[finish]?[laminates[finish]]:[],innerFinish:[],looseInsert:false},null,{...d,innerPMS:'',coverPMS:''});
    }catch(err){error.textContent=err.message;error.hidden=false;}
   };
   root.querySelector('[data-quote]').onclick=()=>send(request);
   root.querySelector('[data-link]').onclick=()=>send(takeLink);
   root.addEventListener('input',report);
   report();
   return;
  }
  const specFrom=input=>{
   readQuantity(input.qty);
   const {productId,sku,options}=input.printApi;
   return {supplier:'print.com',productKind:productId,sku,catalogOptions:options,technique};
  };
  const mount=productId=>PrintApiIntake.mount(root,{customer:{},source:{route:'Drukwerk',type:c.product,subject:'Print.com',
   qty,format:c.format,customerInput:{quickProductId:productId,printApi:priorLink?.printApi?.productId===productId?priorLink.printApi:null}},
   pricing:{copies:qty,quantity:qty,size:c.format,material:c.innerPaper,cover_material:c.coverPaper,
    pages:Calculation.decimal(c.innerPages)>0?Calculation.decimal(c.innerPages)+(Calculation.decimal(c.coverPages)||0):undefined,finish:c.finish},
   onProgress:progress=>{
    if(productScreen.get(dialog)!==screen||!dialog.isConnected)return;
    printcomProgress.set(box,{...progress,productPath:pathFor({...progress,productId})});showPrintMode(box,readArticle('druk:print',box));
   },
   onSubmit:input=>request(specFrom(input),input),onLink:input=>takeLink(specFrom(input),input)});
  if(choice==='flyers'||choice==='folders')return mount(choice==='flyers'?'leaflets':'folders');
  if(c.product!=='leaflets-folders')return mount(c.product);
  root.innerHTML='<p>Kies de uitvoering voor de prijsopvraag.</p><div class="actions"><button type="button" class="btn" data-leaflet>Leaflet</button><button type="button" class="btn" data-folder>Gevouwen folder</button></div>';
  root.querySelector('[data-leaflet]').onclick=()=>mount('leaflets');
  root.querySelector('[data-folder]').onclick=()=>mount('folders');
 }
 function refresh(form){
  for(const box of form.querySelectorAll('[data-line-article-box]')){
   const kind=form.dataset.kind,article=readArticle(kind,box);
   const output=box.querySelector(kind==='druk:purchase'?'[data-pw-part-total]':'[data-line-article-price]');
   const sale=box.querySelector('[data-pw-production-sale]'),total=box.querySelector('[data-pw-production-total]');
   const prepress=box.querySelector('[data-article-prepress]');
   try{
    checkPrintcomPrice(article.calculation);
    if(prepress&&sale&&total){
     const c=article.calculation,prepressSale=PrintWork.prepressSale(c);
     prepress.textContent=money(prepressSale);
     const purchase=Calculation.decimal(c.purchase),markup=Calculation.decimal(c.markup);
     const production=Number.isFinite(purchase)&&Number.isFinite(markup)?cents(purchase*(1+markup/100)):NaN;
     sale.textContent=Number.isFinite(production)?money(production):'—';
     total.textContent=Number.isFinite(production)?money(cents(production+prepressSale)):'—';
     output.textContent='';
     continue;
    }
    output.textContent=money(calculate({articles:[article]}).base)+(kind==='druk:purchase'?'':' excl. btw');
   }catch(error){
    if(sale&&total)sale.textContent=total.textContent='—';
    output.textContent=error.message;
   }
  }
 }
 function withOrderCosts(data,rowId){
  const articles=products(data).filter(article=>!legacyOrderCost(article));
  if(articles.length){
   const existing=data.articles.find(isOrderCost)||data.articles.find(legacyOrderCost);
   articles.push({articleId:existing?.articleId||rowId+':orderkosten',workType:orderCostKind,description:'Orderkosten',calculation:{amount:0}});
  }
  return {...data,orderCosts:articles.length>0,articles};
 }
 function saveModel(row,data,{ready=false,subject=row.subject,route=row.route,memo=row.memo,reopen=true,work={},highlightArticle='',refreshPrint=false}={}){
  const next=withOrderCosts(data,row.id),result=calculate(next,route);
  if(ready&&(!result.articles.length||result.final<=0))throw Error('Voeg artikelen met een positief totaalbedrag toe.');
  Object.assign(next,{reviewed:ready,articles:result.articles});
  const previous={...row};
  const specification=typeof QuoteLetter==='undefined'||Object.hasOwn(work,'productSpecification')?{}:
   QuoteLetter.refreshSpecification(previous,{...row,route,calculation:next},{force:refreshPrint});
  Object.assign(row,specification,work,{subject,route,memo,calculation:next,calculationResult:result,materialCost:result.materialCost,status:ready?'ready':'calc',
   calculationSavedAt:new Date().toISOString(),missing:ready?'':'Calculatie nog controleren.'});
  if(['sent','approved','question'].includes(previous.status))row.version=(previous.version||1)+1;
  if(!(ready?calculationSaved(row,true):save())){
   for(const key of Object.keys(row))if(!Object.hasOwn(previous,key))delete row[key];
   Object.assign(row,previous);
   throw Error('Opslaan is niet gelukt. De invoer staat nog open.');
  }
  if(!ready&&reopen){render();open(row.id,{highlightArticle});}
 }
 function saveHeader(row,fields,{reopen=true}={}){
  const data=model(row),subject=text(fields.get('subject')),
   invoiceReference=text(fields.get('invoiceReference')),memo=text(fields.get('memo'));
  if(!subject||memo.length>10000||invoiceReference.length>40)throw Error('Controleer de omschrijving en regelinfo.');
  const work=WorkThirdParty.lineWorkFields(row,fields.get('lineWorkType'));
  const qty=fields.has('qty')?readQuantity(fields.get('qty')):row.qty;
  const specification=typeof QuoteLetter==='undefined'?{}:QuoteLetter.specificationChanges(row,fields);
  const specificationChanged=Object.hasOwn(specification,'productSpecification');
  const reviseOffer=specificationChanged&&['sent','approved','question'].includes(row.status);
  if(!reviseOffer&&subject===row.subject&&memo===(row.memo??row.regelmemo??'')&&
   invoiceReference===data.invoiceReference&&qty===row.qty){
   if(!specificationChanged){
    if(Object.entries(work).some(([key,value])=>row[key]!==value))WorkThirdParty.saveLineWork(row,work);
    return;
   }
   const previous=row.productSpecification;
   Object.assign(row,specification);
   try{WorkThirdParty.saveLineWork(row,work);}
   catch(error){
    if(previous===undefined)delete row.productSpecification;
    else row.productSpecification=previous;
    throw error;
   }
   return;
  }
  data.invoiceReference=invoiceReference;
  if(qty!==undefined)work.qty=qty;
  saveModel(row,data,{subject,memo,reopen,work:{...work,...specification}});
 }
 function saveOpenHeader(row){
  const header=document.querySelector('#article-line-header');
  if(writable(row)&&header?.dataset?.id===row.id)saveHeader(row,new FormData(header),{reopen:false});
 }
 function applyArticleAction(button){
  const {lineArticleLine,lineArticleCopy,lineArticleDelete}=button.dataset;
  const row=line(lineArticleLine),articleId=lineArticleCopy||lineArticleDelete;
  if(!writable(row)||!articleId||button.disabled)return;
  const article=model(row).articles.find(article=>article.articleId===articleId);
  if(!article||isOrderCost(article))return;
  if(!lineArticleCopy&&!window.confirm('Artikel “'+article.description+'” verwijderen?'))return;
  saveOpenHeader(row);
  const data=model(row),index=data.articles.findIndex(article=>article.articleId===articleId);
  if(index<0)return;
  if(lineArticleCopy){
   if(products(data).length>=limit)throw Error('Maximaal '+limit+' artikelen per regel.');
   const newId='ART-'+crypto.randomUUID();
   data.articles.splice(index+1,0,{...data.articles[index],articleId:newId});
   saveModel(row,data,{highlightArticle:newId});
  }else{
   data.articles.splice(index,1);
   saveModel(row,data,{route:articleRoute(data,row.route)});
  }
 }
 document.addEventListener('click',event=>{
  if(clientMode)return;
  const listAction=event.target.closest?.('[data-line-article-copy],[data-line-article-delete]');
  if(listAction){
   try{applyArticleAction(listAction);}catch(error){toast(error.message);}
   return;
  }
  const manualButton=event.target.closest?.('[data-print-use-manual]');
  if(manualButton){
   const form=manualButton.closest('#article-work-form'),row=line(form?.dataset.id);
   if(form?.dataset.kind!=='druk:print'||!writable(row))return;
   const box=manualButton.closest('[data-line-article-box]');
   manualPrintBoxes.add(box);
   printcomLinks.delete(box);
   printcomPrices.delete(box);
   printcomProgress.delete(box);
   proboConfigurations.delete(box);
   showPrintMode(box,readArticle('druk:print',box));
   refresh(form);
   box.querySelector('[name=description]')?.focus();
   return;
  }
  const priceButton=event.target.closest?.('[data-line-printcom],[data-third-probo],[data-third-printcom]');
  if(priceButton&&!priceButton.hidden){
   const form=priceButton.closest('#article-work-form'),row=line(form?.dataset.id);
   if(!writable(row))return;
   const box=priceButton.closest('[data-line-article-box]');
   try{
    if(form.dataset.kind===external){
     const probo=priceButton.hasAttribute('data-third-probo');
     setExternalSupplier(box,probo?'Probo':'Print.com');
     refresh(form);
     if(probo)openExternalProbo(form,box,row);
     else openExternalPrintcom(form,box,row);
    }
    if(form.dataset.kind==='druk:print')openProducerInput(form,box,row,{edit:priceButton.hasAttribute('data-print-edit-link')});
   }catch(error){toast(error.message);}
   return;
  }
  const button=event.target.closest?.('[data-line-article-new],[data-line-article-add],[data-line-article-edit],[data-line-article-return],[data-line-article-repeat],[data-line-article-remove],[data-line-article-ready],[data-calculate-mount-route]');
  if(!button)return;
  const data=button.dataset;
  if(data.lineArticleNew)return addLine(data.lineArticleNew);
  if(data.lineArticleAdd)return choose(data.lineArticleAdd);
  if(data.lineArticleReturn)return open(data.lineArticleReturn);
  if(data.lineArticleEdit){
   const row=line(data.lineArticleLine),article=row&&model(row).articles.find(entry=>entry.articleId===data.lineArticleEdit);
   if(article&&!isOrderCost(article)){
    try{
     const kind=button.closest?.('tr')?.querySelector('[data-article-work-type]')?.value||article.workType;
     saveOpenHeader(row);
     if(kind===article.workType)return workScreen(row.id,kind,{articleId:article.articleId});
     if(!writable(row)||!includesKind(workKindGroups(row),kind))return;
     const replacement=createArticle(kind,row);
     replacement.articleId=article.articleId;
     replacement.description=article.description;
     replacement.calculation.memo=article.calculation.memo||'';
     workScreen(row.id,kind,{articleId:article.articleId,replacement});
    }
    catch(error){toast(error.message);}
   }
   return;
  }
  if(data.lineArticleReady){
   const row=line(data.lineArticleReady);
   if(writable(row))try{saveOpenHeader(row);saveModel(row,model(row),{ready:true});}catch(error){toast(error.message);}
   return;
  }
  const form=button.closest('#article-work-form'),row=line(form?.dataset.id);
  if(!form||!writable(row))return;
  if(button.hasAttribute('data-calculate-mount-route')){
   if(form.dataset.kind===locationMount)return calculateMountRoute(button,row);
   return;
  }
  if(button.hasAttribute('data-line-article-remove'))button.closest('[data-line-article-box]').remove();
  else{
   if(form.querySelectorAll('[data-line-article-box]').length>=limit)return toast('Maximaal '+limit+' artikelen per regel.');
   form.querySelector('[data-line-article-boxes]').insertAdjacentHTML('beforeend',articleBox(createArticle(form.dataset.kind,row),true,row));
  }
  refresh(form);
 });
 document.addEventListener('change',event=>{
  const field=event.target;
  if(field.name==='lineWorkType'){
   const header=field.closest?.('#article-line-header');
   const button=header?.querySelector('[data-quote-line-vehicle]');
   if(button)button.hidden=field.value!=='Voertuig';
   const row=line(header?.dataset?.id);
   if(writable(row)){
    const updated={...row,workType:field.value};
    const printWorkOnly=String(printOnly(updated));
    if(header.dataset.printWorkOnly!==printWorkOnly){
     header.dataset.printWorkOnly=printWorkOnly;
     const panel=header.parentElement;
     for(const select of panel.querySelectorAll('[data-article-work-type]'))
      select.innerHTML=workKindOptions(workKindGroups(updated),select.dataset.articleWorkType);
     const select=panel.querySelector('#article-kind [name=workType]');
     if(select)select.innerHTML=workKindOptions(workKindGroups(updated,{adding:true}));
    }
   }
   const newLine=field.closest?.('#article-line-new');
   const quantity=newLine?.querySelector('[data-print-line-quantity]');
   if(quantity){
    quantity.hidden=field.value!=='Drukwerk';
    quantity.parentElement.classList.toggle('print-line-fields',!quantity.hidden);
    newLine.querySelector('button[value="add-article"]').textContent=printArticleAction(!quantity.hidden);
   }
   return;
  }
  const form=field.closest?.('#article-work-form');
  if(!form||clientMode)return;
  const box=field.closest('[data-line-article-box]');
  if(!box)return;
  const element=name=>box.querySelector('[name='+name+']');
  if(field.name==='typeId'){
   const product=WorkThirdPartyCatalog.types.find(row=>String(row[0])===field.value);
   if(product){element('purchase').value=product[2];element('markup').value=product[3];}
   setExternalSupplier(box,element('supplierManual').value.trim());
  }
  if(form.dataset.kind===external&&field.name==='supplierManual')setExternalSupplier(box,field.value.trim());
  if(field.name==='supplier'&&printComponent(form.dataset.kind)){
   const other=box.querySelector('[data-line-other-supplier]');
   if(other)other.hidden=field.value!=='anders';
   const priceButton=box.querySelector('[data-line-printcom]');
   if(priceButton)priceButton.hidden=!['print.com','probo'].includes(field.value);
   if(form.dataset.kind==='druk:print'){
    const previous=box.dataset.printCurrentSupplier;
    box.dataset.printCurrentSupplier=field.value;
    manualPrintBoxes.delete(box);
    printcomProgress.delete(box);
    if(field.value!=='print.com'){printcomLinks.delete(box);printcomPrices.delete(box);}
    if(field.value!=='probo')proboConfigurations.delete(box);
    if(previous&&previous!==field.value)box.querySelector('[data-pw="purchase"]').value='0';
    showPrintMode(box,readArticle('druk:print',box));
    if(['print.com','probo'].includes(field.value)){
     const row=line(form.dataset.id);
     if(writable(row))try{openProducerInput(form,box,row);}catch(error){toast(error.message);}
    }
   }
  }
  if(field.dataset?.pw==='technique'){
   const other=box.querySelector('[data-print-other-technique]');
   if(other)other.hidden=field.value!=='anders';
  }
  refresh(form);
 });
 document.addEventListener('input',event=>{
  const form=event.target.closest?.('#article-work-form');
  if(form&&!clientMode){
   refresh(form);
  }
 });
 document.addEventListener('submit',event=>{
  const form=event.target;
  if(clientMode||!['article-line-new','article-line-header','article-kind','article-work-form'].includes(form.id))return;
  event.preventDefault();
  const fields=new FormData(form);
  try{
   if(form.id==='article-line-new'){
    if(form.dataset.saved)return;
    const d=Dossiers.get(form.dataset.dossier),subject=text(fields.get('subject')),memo=text(fields.get('memo'));
    if(!d||!subject||memo.length>10000||Dossiers.activeLines(d.id).some(row=>row.orderNumber))throw Error('Vul een orderregelomschrijving in.');
    const time=new Date().toISOString();
    const work=WorkThirdParty.lineWorkFields({},fields.get('lineWorkType'));
    const qty=work.workType==='Drukwerk'&&fields.has('qty')?readQuantity(fields.get('qty')):1;
    const row={...work,id:'A-'+crypto.randomUUID(),qty,subject,memo,route:'',type:'anders',status:'calc',version:1,date:time.slice(0,10),
     createdAt:time,calculationSavedAt:time,files:[],history:[],description:'',due:'In overleg',missing:'Voeg een artikel toe.'};
    row.calculation=model(row);row.calculationResult=calculate(row.calculation,row.route);
    Dossiers.attach(row,d.id);
    db.requests.unshift(row);
    if(!save()){db.requests=db.requests.filter(item=>item!==row);throw Error('Opslaan is niet gelukt. De invoer staat nog open.');}
    form.dataset.saved='yes';render();
    const adding=event.submitter?.value==='add-article';
    if(adding&&work.workType==='Drukwerk')workScreen(row.id,'druk:print',{newDescription:subject});
    else open(row.id,{adding});
    return;
   }
   const row=line(form.dataset.id);
   if(!writable(row))return;
   const data=model(row);
   if(form.id==='article-kind'){
    const kind=text(fields.get('workType')),description=text(fields.get('articleDescription'));
    if(!description||description.length>160)
     throw Error('Kies een werksoort en vul de artikelomschrijving in.');
    if(products(data).length>=limit)throw Error('Maximaal '+limit+' artikelen per regel.');
    saveOpenHeader(row);
    if(!includesKind(workKindGroups(row,{adding:true}),kind))throw Error('Kies een beschikbare werksoort.');
    workScreen(row.id,kind,{newDescription:description});
    return;
   }
   if(form.id==='article-line-header'){saveHeader(row,fields);toast('Regelgegevens opgeslagen.');return;}
   const {kind,replaces}=form.dataset;
   if(!replaces&&!data.articles.some(article=>article.workType===kind)&&!includesKind(workKindGroups(row,{adding:true}),kind))
    throw Error('Kies een beschikbare werksoort.');
   const updated=Array.from(form.querySelectorAll('[data-line-article-box]'),box=>readArticle(kind,box));
   if(kind==='druk:print'&&updated.some(article=>!article.calculation.supplier))
    throw Error('Kies eerst de producent van het drukwerkproduct.');
   if(kind==='druk:print')updated.forEach(article=>checkPrintcomPrice(article.calculation));
   if(kind==='druk:print'&&updated.some(article=>(article.calculation.finish||'').length>160))
    throw Error('Gebruik maximaal 160 tekens voor de afwerking.');
   if(updated.some(article=>!article.description||article.description.length>160||(article.calculation.memo||'').length>1500||
    article.workType==='druk:print'&&!articlePrintProducts().some(([key])=>key===article.calculation.product)||
    article.workType===external&&!article.calculation.typeName))throw Error('Vul bij elk artikel de omschrijving en, bij Werk derden, de productsoort in.');
   const byId=new Map(updated.map(article=>[article.articleId,article]));
   if(replaces){
    const index=data.articles.findIndex(article=>article.articleId===replaces&&article.workType!==kind);
    if(index<0||!includesKind(workKindGroups(row),kind)||updated.length!==1||!byId.has(replaces))throw Error('Het oorspronkelijke artikel is gewijzigd. Open de orderregel opnieuw.');
    data.articles[index]=byId.get(replaces);
   }else data.articles=data.articles.flatMap(article=>{
    if(article.workType!==kind||foilWork(kind)&&article.calculation.compactCut)return [article];
    const replacement=byId.get(article.articleId);
    if(replacement&&kind==='druk:print'&&article.calculation.openFormat!==undefined)
     replacement.calculation.openFormat=article.calculation.openFormat;
    byId.delete(article.articleId);
    return replacement?[replacement]:[];
   }).concat([...byId.values()]);
   const previousSuppliers=db.printSuppliers,previousFinishes=db.printArticleFinishes;
   try{
    if(['druk:purchase','druk:print'].includes(kind)&&typeof PrintSuppliers!=='undefined')
     PrintSuppliers.register(db,updated.map(article=>Object.assign(article.calculation,{kind:printWork(kind)})));
    if(kind==='druk:print'){
     const known=printFinishes(),added=new Map();
     for(const {calculation:{finish}} of updated){
      const key=printFinishKey(finish);
      if(key&&!known.has(key)&&!added.has(key))added.set(key,finish);
     }
     if(added.size)db.printArticleFinishes=[...(previousFinishes||[]),...added.values()];
    }
    saveModel(row,data,{route:updated.length?articleRoute(data,row.route):row.route,refreshPrint:kind==='druk:print'});
   }catch(error){
    if(previousSuppliers===undefined)delete db.printSuppliers;
    else db.printSuppliers=previousSuppliers;
    if(previousFinishes===undefined)delete db.printArticleFinishes;
    else db.printArticleFinishes=previousFinishes;
    throw error;
   }
  }catch(error){
   const status=form.querySelector('[data-article-error]');
   if(status){status.hidden=false;status.textContent=error.message;}else toast(error.message);
  }
 });
 return {calculate,isArticleLine,hasPrintArticles,applies,open,addLine,model,name};
})();
