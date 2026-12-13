// Shared prototype master data. Stable record keys keep existing calculations linked.
const MasterData=(()=>{
 const baseSettings={markup:40,prepressHours:.25,preprintHours:.15,printSupplier:'print.com',printLeadDays:5,brochureLeadDays:7,stickerGap:.5,planningTarget:80,kmRate:.67,overflowOrderCost:.75,quickLifetimeDays:60};
 const settingsLabels={markup:'Standaard opslag (%)',prepressHours:'Standaard prepress (uur)',preprintHours:'Standaard preprint (uur)',printSupplier:'Standaard leverancier drukwerk',printLeadDays:'Levertijd drukwerk (werkdagen)',brochureLeadDays:'Levertijd brochures (kalenderdagen)',stickerGap:'Tussenruimte stickers (cm)',planningTarget:'Normale plangrens (%)',kmRate:'Kilometervergoeding (€ / km)',overflowOrderCost:'Orderkosten boven hoogste staffel (%)',quickLifetimeDays:'Leeftijd korte calculatie (dagen)'};
 const orderTiers={print:[[30,0],[100,15],[250,20],[500,30],[1000,46],[2500,70],[5000,110],[10000,180],[25000,300],[50000,475]],sign:[[50,15],[100,15],[250,25],[500,30],[1000,50],[2500,70],[5000,110],[10000,180],[25000,300],[50000,650]]};
 const planningLabels={design:'Opmaak / ontwerp',prepress:'Prepress',preprint:'Preprint',print:'Printen',cut:'Snijden rol',laminate:'Lamineren',flat:'Snijden / contouren vlakbed',pel:'Pellen',apply:'Appliceren',complete:'Completeren',workshop:'Werkplaats / montage',travel:'Reizen',location:'Montage op locatie',pack:'Verpakken',delivery:'Afleveren / verzenden',saw:'Zagen',mill:'Frezen',bend:'Buigen',spray:'Spuiten',other:'Andere werkzaamheden'};
 const aliasOriginals=new WeakMap();const originals=new Map();let section='tariffs',groupId='',query='',pageNo=0;
 const attempt=fn=>{try{return fn();}catch{return null;}};
 const database=()=>attempt(()=>db)||attempt(()=>JSON.parse(localStorage.getItem('dse-prototype-v1')||'{}'))||{};
 const get=(key,fallback)=>database().masterData?.settings?.[key]??baseSettings[key]??fallback;
 const rate=(id,fallback)=>database().masterData?.tables?.tariffs?.[String(id)]?.rate??attempt(()=>Calculation.tariffs.find(r=>r[0]===id)?.[2])??fallback;
 const f=(key,label,type='text',extra={})=>({key,label,type,...extra});
 const text=(k,l)=>f(k,l,'text',{required:true}),num=(k,l,extra={})=>f(k,l,'number',{min:0,...extra});
 const centralMaterials=()=>attempt(()=>MaterialCatalog.ready())===true;
 const waitingForMaterials=g=>['foils','panels','cutPrices'].includes(g.id)&&attempt(()=>MaterialCatalog.configured())===true&&!centralMaterials();
 function groups(){const out=[];const add=(id,title,category,rows,fields,options={})=>{if(rows)out.push({id,title,category,rows,fields,...options});};
  add('tariffs','Uurtarieven','tariffs',attempt(()=>Calculation.tariffs),[f('name','Werksoort','text',{index:1,required:true}),f('rate','Uurtarief (€)','number',{index:2,min:0}),f('capacity','Capaciteitsgroep','select',{index:3,choices:['','STUDIO','PRODUCTIE','MONTAGE']}),f('planning','Werksoort planning','select',{index:4,choices:['','design','prepress','preprint','print','cut','laminate','flat','pel','apply','complete','workshop','travel','location','pack','delivery','saw','mill','bend','spray','other']})],{array:true,add:true});
  add('vat','Btw-regelingen','vat',attempt(()=>VATCatalog.entries),[text('description','Btw-soort'),num('rate','Percentage (%)',{max:100}),text('code','Btw-code'),text('text','Tekst op factuur'),f('memo','Toelichting'),num('revenueGroupId','Omzetgroep',{integer:true}),f('showVatNumber','Btw-nummer op factuur','boolean')],{add:true});
  add('suppliers','Leveranciers','suppliers',attempt(()=>PrintSuppliers.defaults),[
   f('name','Leveranciersnaam','text',{index:1,required:true}),
   num('leadDays','Levertijd vanaf besteldatum',{index:2,nullable:true,integer:true}),
   f('leadUnit','Dagen tellen als','select',{index:3,choices:['','kalenderdagen','werkdagen']}),
   f('leadSchedule','Bestel- en leverafspraak','text',{index:4})
  ],{array:true,add:true});
  add('machines','Machines','machines',attempt(()=>AccessCatalog.machines),[text('name','Naam'),text('code','Korte aanduiding'),num('rate','Uurtarief (€)'),num('start','Startkosten (€)'),num('high','Highres (m²/uur)',{nullable:true}),num('medium','Mediumres (m²/uur)',{nullable:true}),num('low','Lowres (m²/uur)',{nullable:true}),num('metersPerHour','Snelheid (m/uur)')]);
  if(centralMaterials()){add('materials','Materiaalprijzen','materials',MaterialCatalog.rows(),MaterialCatalog.editorFields(),{key:'id',label:'omschrijving',add:true});}else{
  add('cutPrices','Prijsgroepen snijfolie','materials',attempt(()=>AccessCatalog.cutPriceGroups),[f('group','Prijscode','text',{readOnly:true}),f('supplier','Leverancier','text',{readOnly:true}),num('width','Rolbreedte (cm)',{readOnly:true}),num('price','Inkoop / m (€)',{nullable:true}),num('markup','Opslag (%)'),f('supplierId','Leverancier-ID','text',{readOnly:true}),f('description','Omschrijving','text',{readOnly:true}),f('priceBasis','Prijsgrondslag','text',{readOnly:true}),f('priceDate','Datum leveranciersprijs','text',{readOnly:true})]);
  add('foils','Folies en laminaten','materials',attempt(()=>AccessCatalog.materials),[f('kind','Materiaalsoort','select',{choices:['snijfolie','printfolie','laminaat','applicatie','spuitfolie','maskeerpapier']}),text('name','Omschrijving'),text('code','Artikel-/kleurcode'),f('color','Kleur'),f('group','Prijsgroep'),f('orderNumber','Bestelnummer'),f('supplier','Leverancier'),num('width','Rolbreedte (cm)',{min:.01}),num('price','Inkoop / m (€)'),num('markup','Opslag (%)'),f('partnerLamGloss','Bijbehorend glanslaminaat — code'),f('partnerLamMatt','Bijbehorend matlaminaat — code')],{key:'ref',label:'name',add:true});
  add('panels','Plaatmaterialen','materials',attempt(()=>PanelCatalog.materials),[text('name','Omschrijving'),text('group','Materiaalsoort'),text('supplier','Leverancier'),num('price','Inkoop / m² (€)')],{key:'ref',add:true});
  }
  for(const [id,title,rows,aliases] of [
   ['printProducts','Drukwerk — productnamen',attempt(()=>PrintWork.products)],['brochureFinish','Brochures — papierveredeling',attempt(()=>BrochureCalculation.finishes)],['brochureBinding','Brochures — brocheren',attempt(()=>BrochureCalculation.bindings)],['leafLaminates','Folders / leaflets — laminaten',attempt(()=>LeafletCalculation.laminates)],['leafFolds','Folders / leaflets — vouwsoorten',attempt(()=>LeafletCalculation.folds)],['mapTypes','Presentatiemappen — type',attempt(()=>MapOptions.types)],['mapPaper','Presentatiemappen — papier',attempt(()=>MapOptions.papers)],['mapFinish','Presentatiemappen — veredeling',attempt(()=>MapOptions.finishes)],['mapPrinting','Presentatiemappen — bedrukking',attempt(()=>MapOptions.printing)],
   ['cardPaper','Visitekaarten — papier',attempt(()=>IntakeWizard.cardPapers)||attempt(()=>CardCalculation.papers),[attempt(()=>CardCalculation.papers),attempt(()=>IntakeWizard.cardPapers)]],
   ['cardFormats','Visitekaarten — formaat',attempt(()=>IntakeWizard.cardFormats)||attempt(()=>CardCalculation.formats),[attempt(()=>CardCalculation.formats),attempt(()=>IntakeWizard.cardFormats)]],
   ['cardFinish','Visitekaarten — afwerking',attempt(()=>IntakeWizard.cardFinishes)||attempt(()=>CardCalculation.finishes),[attempt(()=>CardCalculation.finishes),attempt(()=>IntakeWizard.cardFinishes)]],
   ['letterPaper','Briefpapier — papier',attempt(()=>IntakeWizard.letterPapers)||attempt(()=>LetterheadCalculation.papers),[attempt(()=>LetterheadCalculation.papers),attempt(()=>IntakeWizard.letterPapers)]],
   ['envelopeFormats','Enveloppen — formaat',attempt(()=>IntakeWizard.envelopeFormats)||attempt(()=>EnvelopeCalculation.formats),[attempt(()=>EnvelopeCalculation.formats),attempt(()=>IntakeWizard.envelopeFormats)]],
   ['envelopeWindows','Enveloppen — venster',attempt(()=>IntakeWizard.envelopeWindows)||attempt(()=>EnvelopeCalculation.windows),[attempt(()=>EnvelopeCalculation.windows),attempt(()=>IntakeWizard.envelopeWindows)]],
   ['envelopeClosures','Enveloppen — sluiting',attempt(()=>IntakeWizard.envelopeClosures)||attempt(()=>EnvelopeCalculation.closures),[attempt(()=>EnvelopeCalculation.closures),attempt(()=>IntakeWizard.envelopeClosures)]],
   ['leafFinish','Folders / leaflets — afwerking',attempt(()=>IntakeWizard.finishingOptions)]
  ])add(id,title,'products',rows,[f('name','Omschrijving','text',{index:1,required:true}),f('info','Toelichting','text',{index:2})],{array:true,add:['mapPaper','cardPaper','letterPaper'].includes(id),aliases:aliases?.filter(Boolean)});
  for(const [id,title,rows] of [['printCosts','Orderkosten drukwerk',orderTiers.print],['signCosts','Orderkosten belettering',orderTiers.sign]])add(id,title,'ordercosts',rows,[f('limit','Tot en met (€)','number',{index:0,min:0}),f('cost','Orderkosten (€)','number',{index:1,min:0})],{array:true,indexKey:true});
  return out;
 }
 const key=(g,row,index)=>String(g.indexKey?index:g.array?row[0]:row[g.key||'id']);
 const read=(g,row)=>Object.fromEntries(g.fields.map(field=>[field.key,g.array?row[field.index]:row[field.key]]));
 const write=(g,row,values)=>{for(const field of g.fields)if(Object.hasOwn(values,field.key)){if(g.array)row[field.index]=values[field.key];else row[field.key]=values[field.key];}};
 function apply(){const data=database();for(const value of Object.values(data.masterData?.tables?.tariffs||{}))if(value.capacity==='FREES')value.capacity='PRODUCTIE';for(const g of groups()){
   if(g.id==='materials')continue;
   if(!originals.has(g.id))originals.set(g.id,structuredClone(g.rows));
   g.rows.splice(0,g.rows.length,...structuredClone(originals.get(g.id)));
   if(g.id==='suppliers')for(const name of database().printSuppliers||[])if(!g.rows.some(r=>r[0]===name))g.rows.push([name,name]);
   for(const [id,values] of Object.entries(database().masterData?.tables?.[g.id]||{})){if(g.id==='foils'&&typeof AccessCatalog!=='undefined'&&Object.hasOwn(AccessCatalog.historicalMaterialRefs||{},id))continue;let index=g.rows.findIndex((r,i)=>key(g,r,i)===id);if(index<0&&g.add){g.rows.push(makeRow(g,id,values));index=g.rows.length-1;}if(index>=0){write(g,g.rows[index],values);if(g.id==='tariffs'&&g.rows[index][3]==='FREES')g.rows[index][3]='PRODUCTIE';}}
   if(g.id==='printProducts'){for(const row of g.rows)if(row[0]==='mappen'&&/^(?:mappen|verkoopmap(?:pen)?|presentatiemap(?:pen)?)$/i.test(row[1]))row[1]='Presentatiemappen';const labels=attempt(()=>IntakeWizard.labels);if(labels)for(const [key,name] of g.rows)labels[key]=name;}for(const alias of g.aliases||[])if(alias!==g.rows){if(!aliasOriginals.has(alias))aliasOriginals.set(alias,structuredClone(alias));alias.splice(0,alias.length,...structuredClone(aliasOriginals.get(alias)));for(const row of g.rows){const found=alias.find(r=>r[0]===row[0]);if(found){found[1]=row[1];if(row[2]!==undefined)found[2]=row[2];}else if(g.add)alias.push([...row]);}}
  }if(!centralMaterials()&&typeof FoilPrices!=='undefined')FoilPrices.apply(data.masterData||{});
  for(const [table,prices] of Object.entries(data.masterData?.supplierPrices||{})){
   const group=groups().find(g=>g.id===table);
   if(!group)continue;
   for(const row of group.rows){
    const update=prices[row.ref];
    if(!update||Object.hasOwn(data.masterData?.tables?.[table]?.[row.ref]||{},'price')||
     Object.hasOwn(data.masterData?.tables?.cutPrices?.[row.priceId]||{},'price')||
     row.supplierPriceDate&&row.supplierPriceDate>update.supplierPriceDate)continue;
    Object.assign(row,update);
   }
  }
 }
 function makeRow(g,id,values){if(g.array)return g.id==='tariffs'?[Number(id),'',0,'','']:[id,values.name||''];if(g.id==='vat')return {id:Number(id),notes:'',memo:'',showVatNumber:true};if(g.id==='foils')return {ref:id,kind:'snijfolie',colorId:id,priceId:id,supplierId:'',priceBasis:'handmatig',linked:true};return {ref:id,id,unit:'m2',sourceDate:new Date().toISOString().slice(0,10)};}
 const isActive=(group,id)=>centralMaterials()&&['materials','foils','panels'].includes(group)?MaterialCatalog.active(String(id)):!(group==='tariffs'&&String(id)==='17')&&database().masterData?.active?.[group]?.[String(id)]!==false&&!(group==='foils'&&attempt(()=>MaterialCatalog.withdrawnFoil(id)))&&!(group==='foils'&&attempt(()=>AccessCatalog.materials.find(m=>m.ref===String(id)&&m.priceGroupStatus==='gekoppeld'&&database().masterData?.active?.cutPrices?.[String(m.priceId)]===false)));
 const isCustom=(group,id)=>database().masterData?.created?.[group]?.[String(id)]===true;
 function options(group,rows,current){return rows.filter(r=>!r[0]||isActive(group,r[0])||(Array.isArray(current)?current:[current]).some(v=>String(r[0])===String(v))).map(r=>!r[0]||isActive(group,r[0])?r:[r[0],r[1]+' (uitgezet)',...r.slice(2)]);}
 function records(group,rows,current,field='id'){return rows.filter(r=>isActive(group,r[field])||String(r[field])===String(current));}
 function protectedRow(g,id){if(waitingForMaterials(g))return 'Centrale catalogus niet beschikbaar.';if(!id||g.indexKey)return 'Dit onderdeel hoort bij de vaste staffel of keuzestructuur.';if(g.id==='tariffs'&&String(id)==='17')return 'Mimaki is definitief vervallen.';if(g.id==='machines'&&[3,4,9,12,13].includes(Number(id)))return 'Deze machine heeft een vaste productkoppeling. Die route moet eerst een alternatief krijgen.';if(g.id==='suppliers'&&id===get('printSupplier'))return 'Deze leverancier is standaard. Kies eerst een andere leverancier bij Standaarden.';return '';}
 function isReferenced(g,id){const row=g.rows.find((r,i)=>key(g,r,i)===String(id)),values=read(g,row||{}),aliases=new Set([String(id),String(values.code||''),String(values.name||'')].filter(Boolean));const keys=g.id==='tariffs'?['tariff','tariffId']:g.id==='vat'?['vatId','btwId','vatCode','btwCode']:g.id==='suppliers'?['supplier','supplierOther','supplierId']:g.id==='foils'||g.id==='panels'?['ref','materialRef','laminateRef','panelRef','printRef','applicationRef']:['paperChoice','paper','material','innerPaper','coverPaper','letterPaper'];let found=false;const visit=o=>{if(!o||typeof o!=='object'||found)return;for(const [k,v] of Object.entries(o)){if(keys.includes(k)&&aliases.has(String(v))){found=true;return;}if(typeof v==='object')visit(v);}};const d=database();visit([d.requests,d.orders,d.dossiers,d.plan,d.customerRecords,d.customerVatRates]);if(g.id==='suppliers'&&get('printSupplier')===id)found=true;return found;}
 function changeStatus(g,id){if(g.id==='materials'){void MaterialCatalog.write(id,{actief:!isActive(g.id,id)}).then(()=>{render();toast('Artikelstatus centraal opgeslagen.');}).catch(e=>toast(e.message));return;}const reason=protectedRow(g,id);if(reason){toast(reason);return;}const active=isActive(g.id,id);storeChange(d=>{d.active??={};d.active[g.id]??={};d.active[g.id][id]=!active;},g.title+' · '+id+' '+(active?'uitgezet':'aangezet'));render();toast(active?'Onderdeel uitgezet voor nieuwe keuzen.':'Onderdeel weer actief.');}
 function remove(g,id){if(!isCustom(g.id,id)||isReferenced(g,id)){toast('Dit onderdeel is een bronrecord of wordt al gebruikt. Gebruik Uitzetten om de historie te behouden.');return;}if(!window.confirm('Dit eigen, ongebruikte onderdeel verwijderen?'))return;storeChange(d=>{delete d.tables?.[g.id]?.[id];delete d.created?.[g.id]?.[id];delete d.active?.[g.id]?.[id];},g.title+' · '+id+' verwijderd');render();toast('Ongebruikt onderdeel verwijderd.');}
 const planningCode=id=>database().masterData?.tables?.tariffs?.[String(id)]?.planning||'';
 function planningTariff(code){return groups().find(g=>g.id==='tariffs')?.rows.find(r=>isActive('tariffs',r[0])&&planningCode(r[0])===code);}
 const planningRate=code=>planningTariff(code)?.[2];
 function orderCosts(total,route){const rows=route==='Drukwerk'?orderTiers.print:orderTiers.sign;return total<=0?0:rows.find(([limit])=>total<=limit)?.[1]??Math.round(total*Number(get('overflowOrderCost')))/100;}
 const tabs=[['tariffs','Uurtarieven'],['vat','Btw'],['suppliers','Leveranciers'],['machines','Machines'],['materials','Materialen'],['products','Productkeuzes'],['ordercosts','Orderkosten'],['settings','Standaarden'],['supplierUpdates','Leveranciersupdates'],['history','Wijzigingen']];
 function selected(){const available=groups().filter(g=>g.category===section);return available.find(g=>g.id===groupId)||available[0];}
 function table(){const g=selected();if(!g)return '<p class="empty">Geen gegevens in deze categorie.</p>';groupId=g.id;const all=g.rows.map((row,i)=>({row,id:key(g,row,i)})).filter(x=>!query||[x.id,...Object.values(read(g,x.row))].join(' ').toLocaleLowerCase('nl-NL').includes(query.toLocaleLowerCase('nl-NL'))),slice=all.slice(pageNo*30,pageNo*30+30);return `<div class="table-scroll"><table><thead><tr><th>Code / ID</th>${g.fields.slice(0,4).map(f=>`<th>${esc(f.label)}</th>`).join('')}<th>Status</th><th></th></tr></thead><tbody>${slice.map(({row,id})=>{const v=read(g,row);return `<tr><td>${esc(id)}</td>${g.fields.slice(0,4).map(f=>`<td>${f.key==='inkoopsprijs'?(v.inkoopsprijs==null?'—':esc(money(v.inkoopsprijs)+' / '+(v.prijseenheid==='m2'?'m²':v.prijseenheid))):esc(f.type==='boolean'?(v[f.key]?'Ja':'Nee'):f.type==='number'&&v[f.key]!=null?Number(v[f.key]).toLocaleString('nl-NL'):v[f.key]??'')}</td>`).join('')}<td>${isActive(g.id,id)?'Actief':'Uitgezet'}</td><td><button type="button" class="btn small" data-master-edit="${esc(id)}" data-master-group="${g.id}">Wijzigen</button> ${protectedRow(g,id)?`<span class="subtext">${esc(protectedRow(g,id))}</span>`:`<button type="button" class="btn small" data-master-toggle="${esc(id)}" data-master-group="${g.id}">${isActive(g.id,id)?'Uitzetten':'Aanzetten'}</button>`}${isCustom(g.id,id)?` <button type="button" class="textlink" data-master-delete="${esc(id)}" data-master-group="${g.id}">Verwijderen</button>`:''}</td></tr>`;}).join('')||'<tr><td colspan="6">Geen resultaten.</td></tr>'}</tbody></table></div><div class="actions"><span class="subtext">${all.length} resultaten · pagina ${pageNo+1}</span><button class="btn small" type="button" data-master-page="-1" ${pageNo===0?'disabled':''}>Vorige</button><button class="btn small" type="button" data-master-page="1" ${(pageNo+1)*30>=all.length?'disabled':''}>Volgende</button></div>`;}
 function settingsHtml(){return `<form id="master-settings-form" class="box"><div class="form-grid">${Object.entries(settingsLabels).map(([key,label])=>`<label><span class="label">${esc(label)}</span>${key==='printSupplier'?`<select class="field" name="${key}">${PrintSuppliers.list().map(([id,label])=>`<option value="${esc(id)}" ${get(key)===id?'selected':''}>${esc(label)}</option>`).join('')}</select>`:`<input class="field" name="${key}" inputmode="decimal" value="${esc(Calculation.decimalText(get(key)))}">`}</label>`).join('')}</div><div class="note" data-master-error hidden role="alert"></div><div class="actions"><button class="btn primary" type="submit" data-save-action>Standaarden opslaan</button></div></form>`;}
 function page(){if(typeof clientMode!=='undefined'&&clientMode)return '<p class="empty">Alleen beschikbaar voor intern beheer.</p>';apply();const list=groups().filter(g=>g.category===section),g=selected();return `<section class="heading"><div><span class="eyebrow">Beheer</span><h1>Stamgegevens</h1><p>Tarieven, keuzen en rekeninstellingen op één plek.</p></div><button class="btn" data-nav="Klantgegevens">Klantgegevens beheren</button></section><p class="note">Wijzigingen gelden voor nieuwe calculatieonderdelen. Opgeslagen productcalculaties behouden hun ingevulde waarden. ${section==='materials'&&typeof MaterialCatalog!=='undefined'?esc(MaterialCatalog.status()):'Overige stamgegevens worden in deze browser opgeslagen.'}</p><div class="tabs master-tabs" role="tablist">${tabs.map(([id,label])=>`<button type="button" role="tab" aria-selected="${section===id}" class="${section===id?'active':''}" data-master-tab="${id}">${label}</button>`).join('')}</div>${section==='settings'?settingsHtml():section==='supplierUpdates'?SupplierPriceUpdates.page():section==='history'?`<section class="box"><h3>Laatste wijzigingen</h3>${(database().masterData?.history||[]).slice().reverse().map(h=>`<p><strong>${esc(h.subject)}</strong><br><span class="subtext">${esc(DateFields.timestamp(h.at,{time:true,seconds:true}))}</span></p>`).join('')||'<p>Nog geen wijzigingen opgeslagen.</p>'}</section>`:`<section class="box"><div class="actions master-tools"><label><span class="label">Onderdeel</span><select class="field" data-master-group-select>${list.map(x=>`<option value="${x.id}" ${x.id===g?.id?'selected':''}>${esc(x.title)}</option>`).join('')}</select></label><label><span class="label">Zoeken</span><input class="field" data-master-search placeholder="Naam, code of omschrijving" value="${esc(query)}"></label>${g?.add?'<button class="btn primary" type="button" data-master-add data-add-action>+ Toevoegen</button>':''}</div><p class="subtext">Uitzetten verbergt een onderdeel bij nieuwe keuzen. Bestaande gegevens blijven beschikbaar. Alleen eigen, ongebruikte onderdelen kun je verwijderen.</p>${g?.id==='tariffs'?'<p class="note">Nieuwe werksoort, bijvoorbeeld Buigen: vul het uurtarief in, kies Productie / logistiek en koppel de werksoort aan Buigen in de planning. Frezen valt ook onder Productie / logistiek; het heeft geen eigen capaciteit.</p>':''}<div data-master-results>${table()}</div></section>`}<p class="subtext">Medewerkers, roosters en afwezigheid blijven volgens afspraak in Access beheerd. Klantgebonden gegevens beheer je bij Klantgegevens.</p>`;}
 function control(field,value){if(field.type==='boolean')return `<label class="calc-check"><input type="checkbox" name="${field.key}" ${value?'checked':''}> ${esc(field.label)}</label>`;return `<label><span class="label">${esc(field.label)}${field.required?' *':''}</span>${field.type==='select'?`<select class="field" name="${field.key}">${field.choices.map(v=>`<option value="${esc(v)}" ${value===v?'selected':''}>${esc(v?(field.key==='planning'?planningLabels[v]||v:field.key==='capacity'?({STUDIO:'Studio',PRODUCTIE:'Productie / logistiek',MONTAGE:'Montage'})[v]||v:v):field.key==='planning'?'Geen koppeling':field.key==='leadUnit'?'Niet vastgelegd':'Geen dynamische groep')}</option>`).join('')}</select>`:`<input class="field" name="${field.key}" value="${esc(field.type==='number'?Calculation.decimalText(value):value??'')}" ${field.type==='number'?'inputmode="decimal"':''} ${field.required?'required':''} ${field.readOnly?'readonly':''} maxlength="1000">`}</label>`;}
 function materialControl(field,values,isNew){
  const value=values[field.key];
  if(field.key==='leverancier_id')return '';
  if(field.key==='leverancier'){
   const id=MaterialCatalog.normalizeSupplierId(values.leverancier_id);
   const choices=MaterialCatalog.supplierChoices(values);
   return `<label><span class="label">Leverancier</span><select class="field" name="leverancier_id" data-material-supplier>
    ${choices.map(choice=>`<option value="${esc(choice.id)}" ${choice.id===id?'selected':''}>${esc(choice.name)}</option>`).join('')}
   </select></label>`;
  }
  if(field.key==='bestelemail'){
   const choice=MaterialCatalog.supplierChoice(values,MaterialCatalog.normalizeSupplierId(values.leverancier_id));
   return `<div><label><span class="label">Bestelmailadres</span>
    <input class="field" type="email" name="bestelemail" data-material-mail maxlength="1000" aria-describedby="material-supplier-mail-help"
     value="${esc(choice?.email||value||'')}">
   </label><div id="material-supplier-mail-help" data-material-mail-help ${choice?.email||value?'hidden':''}>
    <small class="subtext">Geen bestelmailadres bekend.</small>
   </div></div>`;
  }
  if(field.key==='opslag')return control(field,value??MaterialCatalog.editDefaults().opslag);
  return control(!isNew&&field.key==='soort'?{...field,type:'text',readOnly:true}:field,value);
 }
 function edit(id,isNew=false,g=selected()){if(g&&waitingForMaterials(g))return toast('De centrale catalogus is nog niet beschikbaar.');const index=g?.rows.findIndex((r,i)=>key(g,r,i)===id);if(!g||(!isNew&&index<0))return;const values=isNew?Object.fromEntries(g.fields.map(f=>[f.key,f.type==='number'?(g.id==='materials'||f.key==='leadDays'?null:0):f.type==='boolean'?g.id!=='materials':f.type==='select'?f.choices[0]:''])):read(g,g.rows[index]);if(g.id==='materials'){if(isNew)Object.assign(values,MaterialCatalog.editDefaults());else values.besteleenheid=MaterialCatalog.advisedUnit(values.besteladvies)||values.besteleenheid;}if(isNew&&g.id==='foils'){values.width=137;values.markup=get('markup',40);}if(isNew&&g.id==='tariffs')values.capacity='PRODUCTIE';showModal(isNew?g.title+' toevoegen':g.title+' wijzigen',`<form id="master-edit-form" data-group="${g.id}" data-key="${esc(id)}" data-new="${isNew?'yes':'no'}"><div class="form-grid">${g.fields.map(f=>g.id==='materials'?materialControl(f,values,isNew):control(f,values[f.key])).join('')}</div><div class="note" data-master-error hidden role="alert"></div><div class="actions"><button class="btn primary" type="submit" data-save-action>Opslaan</button><button class="btn" type="button" data-action="close">Annuleren</button></div></form>`,'Code / ID blijft behouden, zodat bestaande koppelingen geldig blijven.');}
 function parse(field,value){if(field.type==='boolean')return value==='on';if(field.type==='number'){if(field.nullable&&String(value??'').trim()==='')return null;const n=Calculation.decimal(String(value??''));if(!Number.isFinite(n)||n<(field.min??0)||field.max!==undefined&&n>field.max||field.integer&&!Number.isInteger(n))throw Error('Controleer '+field.label+'.');return n;}const text=String(value??'').trim();if(field.required&&!text||text.length>1000||/[\u0000-\u001f]/.test(text))throw Error('Controleer '+field.label+'.');if(field.key==='planning'&&text==='')return '';if(field.type==='select'&&!field.choices.includes(text))throw Error('Kies een geldige '+field.label+'.');return text;}
 function storeChange(work,subject){const before=structuredClone(database().masterData||null);db.masterData??={};try{work(db.masterData);db.masterData.history??=[];db.masterData.history.push({at:new Date().toISOString(),subject});db.masterData.history=db.masterData.history.slice(-100);apply();if(save()===false)throw Error('Opslaan is niet gelukt. Je invoer blijft hier staan.');}catch(e){if(before===null)delete db.masterData;else db.masterData=before;apply();throw e;}}
 function error(form,message){const node=form.querySelector('[data-master-error]');if(node){node.hidden=false;node.textContent=message;}}
 document.addEventListener('click',e=>{if(typeof clientMode!=='undefined'&&clientMode)return;const b=e.target.closest?.('[data-master-tab],[data-master-edit],[data-master-add],[data-master-page],[data-master-toggle],[data-master-delete]');if(!b)return;if(b.dataset.masterToggle!==undefined||b.dataset.masterDelete!==undefined){const g=groups().find(g=>g.id===b.dataset.masterGroup);if(!g)return;try{if(b.dataset.masterToggle!==undefined)changeStatus(g,b.dataset.masterToggle);else remove(g,b.dataset.masterDelete);}catch(e){toast(e.message);}return;}if(b.dataset.masterTab){section=b.dataset.masterTab;groupId='';query='';pageNo=0;render();}else if(b.dataset.masterEdit!==undefined){groupId=b.dataset.masterGroup;edit(b.dataset.masterEdit);}else if(b.hasAttribute('data-master-add')){const g=selected();if(!g?.add)return;const id=['tariffs','vat'].includes(g.id)?String(Math.max(0,...g.rows.map(r=>Number(g.array?r[0]:r.id)||0))+1):'custom:'+crypto.randomUUID();edit(id,true);}else if(b.dataset.masterPage){pageNo=Math.max(0,pageNo+Number(b.dataset.masterPage));document.querySelector('[data-master-results]').innerHTML=table();}});
 document.addEventListener('change',e=>{
  if(typeof clientMode!=='undefined'&&clientMode)return;
  if(e.target.form?.id==='master-edit-form'&&e.target.form.dataset.group==='materials'){
   const {besteleenheid,besteladvies}=e.target.form.elements;
   if(e.target===besteladvies){
    const suggested=MaterialCatalog.advisedUnit(besteladvies.value);
    if(suggested)besteleenheid.value=suggested;
   }
   if(e.target===besteleenheid)besteladvies.value=MaterialCatalog.orderAdviceForUnit(besteladvies.value,besteleenheid.value);
  }
  if(e.target.hasAttribute?.('data-material-supplier')){
   const form=e.target.form;
   const row=MaterialCatalog.rows().find(item=>item.id===form.dataset.key);
   const supplier=MaterialCatalog.supplierChoice(row,e.target.value);
   form.elements.bestelemail.value=supplier?.email||'';
   form.querySelector('[data-material-mail-help]').hidden=!!supplier?.email;
  }
  if(e.target.hasAttribute?.('data-master-group-select')){
   groupId=e.target.value;pageNo=0;query='';render();
  }
 });
 document.addEventListener('input',e=>{if(typeof clientMode!=='undefined'&&clientMode)return;if(e.target.hasAttribute?.('data-material-mail')){e.target.form.querySelector('[data-material-mail-help]').hidden=!!e.target.value.trim();return;}if(e.target.hasAttribute?.('data-master-search')){query=e.target.value;pageNo=0;document.querySelector('[data-master-results]').innerHTML=table();}});
 document.addEventListener('submit',async e=>{const form=e.target;if(!['master-edit-form','master-settings-form'].includes(form.id))return;e.preventDefault();if(typeof clientMode!=='undefined'&&clientMode)return;try{const values=new FormData(form);if(form.id==='master-settings-form'){const result={};for(const key of Object.keys(baseSettings)){if(key==='printSupplier'){if(!PrintSuppliers.list().some(([id])=>id===values.get(key)))throw Error('Kies een leverancier.');result[key]=values.get(key);}else result[key]=parse(num(key,settingsLabels[key],{max:key==='planningTarget'?100:100000,integer:key.endsWith('Days'),...(key.endsWith('Days')?{max:key==='quickLifetimeDays'?3650:365}:{}),...(key==='quickLifetimeDays'?{min:1}:{})}),values.get(key));}if(result.planningTarget<=0)throw Error('De plangrens moet groter zijn dan 0.');storeChange(d=>d.settings=result,'Standaardinstellingen');render();toast('Standaarden opgeslagen.');return;}
 const g=groups().find(x=>x.id===form.dataset.group);if(!g)throw Error('Onderdeel niet gevonden.');if(waitingForMaterials(g))throw Error('De centrale catalogus is nog niet beschikbaar.');let id=form.dataset.key;const result=Object.fromEntries(g.fields.map(field=>[field.key,field.readOnly?read(g,g.rows.find((r,i)=>key(g,r,i)===id)||{})[field.key]:parse(field,values.get(field.key))]));if(g.id==='cutPrices')result.priceBasis='handmatig';if(g.id==='suppliers'){result.name=PrintSuppliers.clean(result.name);if(form.dataset.new==='yes'){if(g.rows.some(r=>r[1].toLocaleLowerCase('nl-NL')===result.name.toLocaleLowerCase('nl-NL')))throw Error('Deze leverancier bestaat al.');id=result.name;}}if(form.dataset.new==='yes'&&!g.add)throw Error('Toevoegen is niet beschikbaar voor dit onderdeel.');if(form.dataset.new==='yes'&&['tariffs','vat'].includes(g.id)){id=String(Math.max(0,...g.rows.map(r=>Number(g.array?r[0]:r.id)||0))+1);}if(g.id==='vat'&&g.rows.some(r=>String(r.id)!==id&&r.code.toLowerCase()===result.code.toLowerCase()))throw Error('De btw-code bestaat al.');if(g.indexKey){const i=Number(id);if(i>0&&result.limit<=g.rows[i-1][0]||i<g.rows.length-1&&result.limit>=g.rows[i+1][0])throw Error('De staffelgrenzen moeten oplopend blijven.');}
 if(g.id==='suppliers'&&(result.leadDays!==null)!==Boolean(result.leadUnit))
  throw Error('Vul de levertijd én de dagsoort in, of laat beide leeg.');
 if(g.id==='materials'){
  const supplier=MaterialCatalog.supplierChoice(g.rows.find(row=>row.id===id),values.get('leverancier_id'));
  if(!supplier)throw Error('Kies een leverancier uit de lijst.');
  result.leverancier_id=supplier.id;
  result.leverancier=supplier.name;
  result.opslag??=MaterialCatalog.editDefaults().opslag;
  const button=form.querySelector('[type="submit"]');
  if(button?.disabled)return;
  if(button)button.disabled=true;
  try{await MaterialCatalog.write(id,result);closeModal();render();toast('Materiaal centraal opgeslagen.');}
  finally{if(button)button.disabled=false;}
  return;
 }
 storeChange(d=>{d.tables??={};d.tables[g.id]??={};d.tables[g.id][id]=result;if(form.dataset.new==='yes'){d.created??={};d.created[g.id]??={};d.created[g.id][id]=true;}},g.title+' · '+(result.name||result.description||id));closeModal();render();toast('Stamgegevens opgeslagen.');}catch(e){error(form,e.message);}});
 const planningMachineKeys={3:'Summa rol',9:'Summa F1612',12:'Colorado',13:'Laminator'};
 function planningMachines(current=''){
  const catalog=attempt(()=>AccessCatalog.machines)||[];
  const original=originals.get('machines')||catalog;
  const choices=catalog.flatMap(row=>{
   const value=planningMachineKeys[row.id]||original.find(item=>item.id===row.id)?.name||row.name;
   const active=isActive('machines',row.id);
   return active||value===current?[[value,row.name+(active?'':' (uitgezet)')]]:[];
  });
  if(current&&!choices.some(([value])=>value===current))choices.push([current,current]);
  return choices;
 }
 const machineRate=(id,fallback)=>database().masterData?.tables?.machines?.[String(id)]?.rate??fallback;
 const vatConfigured=o=>!!database().masterData?.tables?.vat?.[attempt(()=>VATCatalog.from(o)?.id)];
 function editMaterial(id){
  if(typeof clientMode!=='undefined'&&clientMode)return;
  const group=groups().find(g=>g.id==='materials');
  if(!group)return toast('De centrale catalogus is nog niet beschikbaar.');
  if(!group.rows.some(row=>row.id===id&&row.actief))return toast('Dit artikel is niet meer beschikbaar.');
  edit(id,false,group);
 }
 function openSection(id){
  if(!tabs.some(([key])=>key===id))return;
  section=id;groupId='';query='';pageNo=0;render();
 }
 return {openSection,editMaterial,isActive,isCustom,options,records,planningCode,planningRate,planningTariff,planningMachines,machineRate,vatConfigured,get,rate,apply,page,orderCosts,groups};
})();
