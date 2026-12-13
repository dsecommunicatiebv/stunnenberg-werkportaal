const SupplierPriceImport=(()=>{
 const suppliers={
  nauta:{name:'Nautasign',url:'https://www.nautasign.com/pricelist/index/index/',
   help:'Log in en download je persoonlijke Excel-prijslijst.'},
  vink:{name:'Vink VTS',url:'https://vinkvts.nl/mypricelist/',
   help:'Log in, kies Sign en Digitaal en vraag de prijslijst aan. Gebruik de Excel-bijlage die Vink mailt.'},
  panelVision:{name:'Panel Vision',url:'https://portal.panelvision.nl/index.php?route=account/account'}
 };
 const maxBytes=8*1024*1024,sharePointUrl='/api/supplier-prices/sharepoint';
 const text=v=>String(v??'').trim();
 const normal=v=>text(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
 const parse=v=>/^\d+(?:[.,]\d+)?$/.test(text(v))?Number(text(v).replace(',','.')):NaN;
 const price2=n=>Math.round((n+Number.EPSILON)*100)/100;
 let active;
 let archive;

 function report(current,outcome,changes=0,review=0){
  if(typeof MaterialCatalog==='undefined')return;
  current.resultWrite=MaterialCatalog.recordPriceUpdateResult(current.key,outcome,changes,review)
   .then(result=>{
    if(result&&typeof SupplierPriceUpdates!=='undefined')SupplierPriceUpdates.renderResult(current.key,result);
   }).catch(()=>{});
 }

 // Read only the first Excel worksheet and its shared strings. The ZIP index
 // provides bounds before decompressing, and decompression has its own cap.
 async function readSheet(file){
  if(!/\.xlsx$/i.test(file.name)||file.size>maxBytes)throw Error('Kies een Excel-bestand (.xlsx) van maximaal 8 MB.');
  const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer);
  const endSignature=0x06054b50;
  let end=bytes.length-22;
  while(end>=Math.max(0,bytes.length-65557)&&v.getUint32(end,true)!==endSignature)end--;
  if(end<Math.max(0,bytes.length-65557))throw Error('Deze Excel kan niet worden geopend.');
  const files=new Map(),decoder=new TextDecoder();
  let offset=v.getUint32(end+16,true);
  const count=v.getUint16(end+10,true);
  if(count>2000)throw Error('Deze Excel bevat te veel onderdelen.');
  for(let i=0;i<count;i++){
   if(offset+46>bytes.length||v.getUint32(offset,true)!==0x02014b50)throw Error('Ongeldige Excel-structuur.');
   const nameLength=v.getUint16(offset+28,true);
   const name=decoder.decode(bytes.slice(offset+46,offset+46+nameLength));
   files.set(name,{method:v.getUint16(offset+10,true),size:v.getUint32(offset+20,true),
    expanded:v.getUint32(offset+24,true),offset:v.getUint32(offset+42,true)});
   offset+=46+nameLength+v.getUint16(offset+30,true)+v.getUint16(offset+32,true);
  }
  async function xml(name){
   const entry=files.get(name), limit=16*1024*1024;
   if(!entry)return null;
   const start=entry.offset;
   if(entry.expanded>limit||start+30>bytes.length||v.getUint32(start,true)!==0x04034b50)
    throw Error('Een Excel-onderdeel is ongeldig of te groot.');
   const content=start+30+v.getUint16(start+26,true)+v.getUint16(start+28,true);
   if(content+entry.size>bytes.length||![0,8].includes(entry.method))throw Error('Dit Excel-formaat wordt niet ondersteund.');
   let body=decoder.decode(bytes.slice(content,content+entry.size));
   if(entry.method===8){
    const reader=new Blob([bytes.slice(content,content+entry.size)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks=[];
    let length=0;
    while(true){
     const {done,value}=await reader.read();
     if(done)break;
     length+=value.length;
     if(length>limit){await reader.cancel();throw Error('Een Excel-onderdeel is te groot.');}
     chunks.push(decoder.decode(value,{stream:true}));
    }
    body=chunks.join('')+decoder.decode();
   }
   if(/<!DOCTYPE/i.test(body))throw Error('Ongeldige Excel-inhoud.');
   const doc=new DOMParser().parseFromString(body,'application/xml');
   if(doc.querySelector('parsererror'))throw Error('Ongeldige Excel-inhoud.');
   return doc;
  }
  const sheets=[...files.keys()].filter(name=>/^xl\/worksheets\/sheet\d+\.xml$/.test(name));
  if(sheets.length!==1)throw Error('Gebruik de leverancierslijst met één werkblad.');
  const strings=Array.from((await xml('xl/sharedStrings.xml'))?.getElementsByTagName('si')||[],
   node=>Array.from(node.getElementsByTagName('t'),part=>part.textContent).join(''));
  const sheet=await xml(sheets[0]);
  return Array.from(sheet.getElementsByTagName('row'),r=>{
   const fields={};
   for(const c of r.getElementsByTagName('c')){
    const column=c.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
    if(!column)continue;
    const value=c.getElementsByTagName('v')[0]?.textContent;
    const kind=c.getAttribute('t');
    fields[column]=kind==='s'?strings[Number(value)]:kind==='inlineStr'?
     Array.from(c.getElementsByTagName('t'),part=>part.textContent).join(''):value;
   }
   return fields;
  });
 }

 function sourceRows(rows,supplier){
  const nauta=supplier==='nauta';
  const has=(row,labels)=>labels.every(name=>Object.values(row).map(normal).includes(name));
  const required=nauta?['SKU','NAME','PRICE']:['ARTIKELNUMMER','NETTOPRIJS','PRIJSEENHEID'];
  const index=rows.findIndex(row=>has(row,required));
  if(index<0)throw Error(nauta?'Verwacht een Nautasign-export met SKU, Name en Price.':
   'Verwacht kolommen Artikelnummer, Netto Prijs en Prijs Eenheid.');
  const columns=Object.fromEntries(Object.entries(rows[index]).map(([key,name])=>[normal(name),key]));
  const nameColumn=nauta?columns.NAME:columns.ARTIKELOMSCHRIJVING||columns.OMSCHRIJVING;
  if(!nameColumn)throw Error('De kolom met artikelomschrijvingen ontbreekt.');
  const byCode=new Map();
  for(const row of rows.slice(index+1)){
   const id=text(row[nauta?columns.SKU:columns.ARTIKELNUMMER]);
   if(!id)continue;
   const entry={name:text(row[nameColumn]),price:parse(row[nauta?columns.PRICE:columns.NETTOPRIJS]),
    unit:text(row[columns.PRIJSEENHEID]).toUpperCase()};
   addPrice(byCode,id,entry);
  }
  return byCode;
 }

 function addPrice(byCode,id,entry){
  const choices=byCode.get(id)||new Map();
  choices.set(JSON.stringify(entry),entry);
  byCode.set(id,choices);
 }

 function compare(rows,supplier,sourceDate){
  const panel=supplier==='panelVision',table=panel?'panels':'foils';
  const byCode=panel?new Map():sourceRows(rows,supplier);
  if(panel)for(const {id,name,price} of rows)addPrice(byCode,text(id),{name,price,unit:'M2'});
  const materials=panel?PanelCatalog.materials.filter(x=>!x.centralRevision||['189','panelVision'].includes(x.supplierId)):AccessCatalog.materials.filter(x=>String(x.supplierId)===(supplier==='nauta'?'147':'186'));
  const edits=db.masterData?.tables?.[table]||{},groupEdits=db.masterData?.tables?.cutPrices||{};
  const result={table,changes:[],review:[],unchanged:0};
  const records=MasterData.records(table,materials,null,'ref');
  const numberOfMatches=new Map();
  for(const material of records){
   const sku=text(panel&&!material.centralRevision?material.id:material.orderNumber);
   if(material.centralRevision&&sku)numberOfMatches.set(sku,(numberOfMatches.get(sku)||0)+1);
  }
  for(const material of records){
   const sku=text(panel&&!material.centralRevision?material.id:material.orderNumber);
   const choices=byCode.get(sku),entry=choices?.size===1?[...choices.values()][0]:null;
   const central=!!material.centralRevision,rollPrice=central&&material.unit==='rol';
   const base={ref:material.ref,sku,name:material.name,oldPrice:central?material.purchasePrice:material.price,
    ...(central?{revision:material.centralRevision,unit:material.unit}:{})};
   let proposed=null;
   if(numberOfMatches.get(sku)>1){
    result.review.push({...base,reason:'Dit leveranciersartikelnummer staat bij meerdere varianten. Controleer de stamgegevens.'});
    continue;
   }
   if(!entry||!entry.name||!Number.isFinite(entry.price)||entry.price<=0){
    result.review.push({...base,reason:panel?'Het portaal geeft voor dit artikel geen eenduidige prijs per m².':'Artikel ontbreekt of de regels in de prijslijst zijn niet eenduidig.'});
    continue;
   }
   if(panel){
    if((!central||material.unit==='m2')&&normal(entry.name)===normal(material.name)&&['M2','M²'].includes(entry.unit))proposed={price:entry.price};
   }else if(material.kind!=='snijfolie'||central||material.linked){
    const roll=entry.name.match(/(\d+(?:[.,]\d+)?)\s*m(?:tr\.?)?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*mm/i);
    const width=roll?.[2]||entry.name.match(/(\d+(?:[.,]\d+)?)\s*mm\b/i)?.[1];
    const nominalVink=supplier==='vink'&&/^AVR-SWF/i.test(material.group)&&/^Avery SWF /i.test(entry.name)&&
     parse(width)===1520&&Number(material.width)===152.4;
    const widthMatch=width&&(Math.abs(parse(width)/10-Number(material.width))<.01||nominalVink);
    const code=normal(material.code).replace(/^751C?(?=\d)/,'751');
    const supplierName=normal(entry.name).replace(/751C(?=\d)/,'751');
    const model=code.length>=5&&/\d/.test(code)&&code!==normal(sku)&&supplierName.includes(code);
    // Full description identity is sufficient; otherwise use the variant code.
    if(widthMatch&&(model||nominalVink&&material.code==='SWF-'+sku||normal(entry.name)===normal(material.name))){
     if(material.kind==='snijfolie'&&(!central||material.unit==='m')&&!roll&&(supplier==='nauta'?(!entry.unit||entry.unit==='M'):entry.unit==='M')){
      proposed={price:entry.price};
     }else if(['printfolie','laminaat'].includes(material.kind)&&(!central||rollPrice)&&roll&&supplier==='nauta'&&(!entry.unit||entry.unit==='ROL')){
      const meters=parse(roll[1]);
      if(meters>0&&Number(material.supplierRollMeters)===meters)
       proposed={price:price2(entry.price/meters),supplierRollMeters:meters,supplierRollPrice:entry.price};
     }
    }
   }
   if(!proposed){
    result.review.push({...base,reason:'Controleer artikelomschrijving, afmeting of prijseenheid.'});
   }else if(central?material.manualPrice:Object.hasOwn(edits[material.ref]||{},'price')||Object.hasOwn(groupEdits[material.priceId]||{},'price')){
    result.review.push({...base,reason:'Handmatig ingestelde prijs heeft voorrang.'});
   }else if(material.supplierPriceDate&&material.supplierPriceDate>sourceDate){
    result.review.push({...base,reason:'De catalogus heeft al een recentere prijs.'});
   }else if(proposed.price!==material.price||proposed.supplierRollPrice!==undefined&&proposed.supplierRollPrice!==material.supplierRollPrice){
    result.changes.push({...base,...proposed});
   }else result.unchanged++;
  }
  return result;
 }

 function fileDate(rows,file){
  const metadata=rows.find(row=>normal(row.A)==='AANMAAKDATUM')?.B;
  const date=text(metadata).match(/^\d{1,2}-\d{1,2}-20\d{2}/)?.[0];
  const name=file.match(/(?:^|[._-])(20\d{2})(\d{2})(\d{2})(?=[._-]|$)/);
  return DateFields.iso(date||(name?name.slice(1).join('-'):''));
 }

 function formatMoney(number){return number===null||number===undefined?'—':money(number);}
 function summary(result){
  return `<p><strong>${result.changes.length} te wijzigen</strong> · ${result.unchanged} gelijk · ${result.review.length} ter controle</p>
   ${result.changes.length?`<details open><summary>Prijsverschillen</summary><div class="table-scroll">
    <table><thead><tr><th>Artikel</th><th>Huidig</th><th>Nieuw</th></tr></thead><tbody>
    ${result.changes.map(r=>`<tr><td>${esc(r.sku)} · ${esc(r.name)}</td><td>${formatMoney(r.oldPrice)}</td><td>${formatMoney(r.supplierRollPrice??r.price)}${r.unit?' / '+esc(r.unit==='m2'?'m²':r.unit):''}</td></tr>`).join('')}
    </tbody></table></div></details>`:''}
   ${result.review.length?`<details><summary>Overgeslagen artikelen</summary><div class="table-scroll"><table>
    <thead><tr><th>Artikel</th><th>Reden</th></tr></thead><tbody>
    ${result.review.map(r=>`<tr><td>${esc(r.sku)} · ${esc(r.name)}</td><td>${esc(r.reason)}</td></tr>`).join('')}
    </tbody></table></div></details>`:''}`;
 }

 async function archiveFile(supplier,file){
  archive??=await fetch(sharePointUrl,{credentials:'same-origin',cache:'no-store'})
   .then(r=>r.ok?r.json():null).catch(()=>null);
  if(!archive?.configured)return null;
  const response=await fetch('/api/supplier-prices/sharepoint?'+new URLSearchParams({supplier,name:file.name}),{
   method:'POST',credentials:'same-origin',body:file,headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
  });
  if(!response.ok)throw Error('De Excel kon niet in SharePoint worden bewaard. Probeer opnieuw.');
  return response.json();
 }

 function showComparison(current,rows,sourceDate,plan,result){
  current.plan={rows,sourceDate,plan};
  report(current,plan.changes.length?'compared':'no-changes',plan.changes.length,plan.review.length);
  result.innerHTML=summary(plan)+`<div class="actions"><button type="button" class="btn primary" data-supplier-apply
   ${plan.changes.length&&(typeof MaterialCatalog==='undefined'||MaterialCatalog.ready())?'':'disabled'} data-save-action>Prijswijzigingen centraal opslaan</button></div>
   ${current.key==='panelVision'?'<progress data-panel-vision-progress="save" aria-label="Prijswijzigingen opslaan" hidden></progress>':''}`;
 }

 async function openPanelVision(current,supplier){
  showModal('Panel Vision · prijzen ophalen',`
   <div id="supplier-panel-vision">
    <p data-supplier-import-feedback role="status">Inloggen bij Panel Vision en prijzen vergelijken…</p>
    <progress data-panel-vision-progress="fetch" aria-label="Prijzen ophalen en vergelijken"></progress>
    <section data-supplier-import-result></section>
    <div class="actions">
     <button class="btn primary" type="button" data-supplier-import="panelVision" data-next-action hidden>Opnieuw proberen</button>
     <a class="btn" href="${supplier.url}" target="_blank" rel="noopener noreferrer">Open Panel Vision-portaal</a>
    </div>
   </div>`);
  const panel=document.getElementById('supplier-panel-vision');
  const feedback=panel.querySelector('[data-supplier-import-feedback]');
  const result=panel.querySelector('[data-supplier-import-result]');
  const progress=panel.querySelector('[data-panel-vision-progress="fetch"]');
  try{
   const response=await fetch('/api/supplier-prices/panel-vision',{
    method:'POST',credentials:'same-origin',cache:'no-store'
   });
   const {rows,sourceDate,error}=await response.json();
   if(!response.ok)throw Error(error||'De prijzen konden niet worden opgehaald.');
   if(active!==current||!panel.isConnected)return;
   const plan=compare(rows,current.key,sourceDate);
   if(!plan.changes.length&&!plan.unchanged)throw Error('Geen opgehaalde prijs kon aan een artikel in de catalogus worden gekoppeld.');
   feedback.textContent='Prijzen uit het ingelogde Panel Vision-portaal vergeleken.'+
    (!MaterialCatalog.ready()?' '+MaterialCatalog.status():'');
   showComparison(current,rows,sourceDate,plan,result);
  }catch(e){
   if(active!==current||!panel.isConnected)return;
   feedback.textContent=e.message;
   panel.querySelector('[data-supplier-import]').hidden=false;
   report(current,'failed');
  }finally{progress.hidden=true;}
 }

 async function open(key,fromSharePoint=false){
  const supplier=suppliers[key],current={key,fromSharePoint};
  active=current;
  if(key==='panelVision')return openPanelVision(current,supplier);
  showModal(supplier.name+' · prijslijst verwerken',`
   <p>${fromSharePoint?'De laatst gewijzigde Excel in de leveranciersmap wordt opgehaald.':supplier.help+' Kies hieronder het gedownloade bestand.'}</p>
   ${fromSharePoint?'':`<div class="actions">
    <a class="btn small" href="${supplier.url}" target="_blank" rel="noopener noreferrer">Open leveranciersportaal</a>
    <button class="btn small" type="button" data-supplier-sharepoint="${key}">Inlezen uit SharePoint</button></div>`}
   <form id="supplier-import-form">
    <div class="form-grid">${fromSharePoint?'<div><span class="label">Excel-prijslijst</span><p data-sharepoint-workbook>Ophalen…</p></div>':
     '<label><span class="label">Excel-prijslijst</span><input class="field" name="file" type="file" accept=".xlsx" required></label>'}
    <label><span class="label">Datum op de prijslijst</span><input class="field" name="sourceDate" type="text" data-date inputmode="numeric" placeholder="dd-mm-jjjj"></label></div>
    <div class="actions"><button class="btn primary" type="submit" ${fromSharePoint?'disabled':''}>Vergelijken</button>
     ${fromSharePoint?`<button class="btn" type="button" data-supplier-import="${key}">Zelf een bestand kiezen</button>`:''}</div>
    <p data-supplier-import-feedback role="status"></p>
    <section data-supplier-import-result></section>
   </form>`);
  if(!fromSharePoint)return;
  const form=document.getElementById('supplier-import-form');
  try{
   const query=new URLSearchParams({supplier:key});
   const response=await fetch(sharePointUrl+'?'+query,{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)throw Error((await response.json()).error||'SharePoint kon de prijslijst niet ophalen.');
   const fileName=decodeURIComponent(response.headers.get('X-Supplier-File-Name')||'');
   if(!fileName)throw Error('SharePoint gaf geen bestandsnaam terug.');
   const file=new File([await response.blob()],fileName);
   if(active!==current||!form.isConnected)return;
   current.file=file;
   form.querySelector('[data-sharepoint-workbook]').textContent=file.name;
   form.querySelector('[type=submit]').disabled=false;
   form.requestSubmit();
  }catch(e){
   if(active!==current||!form.isConnected)return;
   form.querySelector('[data-sharepoint-workbook]').textContent='Geen bestand opgehaald';
   form.querySelector('[data-supplier-import-feedback]').textContent=e.message;
   report(current,'failed');
  }
 }
 document.addEventListener('change',event=>{
  const form=event.target.form;
  if(form?.id!=='supplier-import-form'||!active)return;
  active.plan=null;
  form.querySelector('[data-supplier-import-result]').innerHTML='';
  form.querySelector('[data-supplier-import-feedback]').textContent='';
 });

 document.addEventListener('submit',async event=>{
  if(clientMode||event.target.id!=='supplier-import-form')return;
  event.preventDefault();
  const form=event.target,current=active,button=form.querySelector('[type=submit]');
  const feedback=form.querySelector('[data-supplier-import-feedback]');
  const result=form.querySelector('[data-supplier-import-result]');
  const file=current?.file||form.elements.file?.files[0];
  if(!file||button.disabled)return;
  current.plan=null;
  result.innerHTML='';
  button.disabled=true;
  feedback.textContent='Prijslijst vergelijken…';
  try{
   const rows=await readSheet(file);
   const detected=fileDate(rows,file.name);
   const sourceDate=detected||DateFields.iso(form.elements.sourceDate.value);
   if(!sourceDate)throw Error('Vul de datum in die op de prijslijst staat.');
   if(sourceDate>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',dateStyle:'short'}).format(new Date()))throw Error('De datum van de prijslijst ligt in de toekomst.');
   form.elements.sourceDate.value=DateFields.show(sourceDate);
   const plan=compare(rows,current.key,sourceDate);
   const saved=current.fromSharePoint?null:await archiveFile(current.key,file);
   if(active!==current||!form.isConnected||!current.fromSharePoint&&form.elements.file.files[0]!==file||!detected&&DateFields.iso(form.elements.sourceDate.value)!==sourceDate)return;
   feedback.textContent=(current.fromSharePoint?'Vergelijking met '+file.name+' uit SharePoint.':saved?'Excel bewaard in SharePoint.':'De vergelijking gebruikt jouw gekozen Excel-bestand.')+
    (typeof MaterialCatalog!=='undefined'&&!MaterialCatalog.ready()?' '+MaterialCatalog.status():'');
   showComparison(current,rows,sourceDate,plan,result);
  }catch(e){if(active===current&&form.isConnected){feedback.textContent=e.message;report(current,'failed');}}
  finally{button.disabled=false;}
 });

 document.addEventListener('click',async event=>{
  if(typeof clientMode==='undefined'||clientMode)return;
  const button=event.target.closest?.('[data-supplier-import],[data-supplier-sharepoint],[data-supplier-apply]');
  if(!button)return;
  if(button.dataset.supplierSharepoint&&Object.hasOwn(suppliers,button.dataset.supplierSharepoint))return open(button.dataset.supplierSharepoint,true);
  if(button.dataset.supplierImport&&Object.hasOwn(suppliers,button.dataset.supplierImport))return open(button.dataset.supplierImport);
  if(!active?.plan||button.disabled)return;
  const current=active,{rows,sourceDate,plan}=current.plan;
  const latest=compare(rows,current.key,sourceDate);
  if(JSON.stringify(latest)!==JSON.stringify(plan))return toast('De catalogus is gewijzigd. Vergelijk de leveranciersprijzen opnieuw.');
  const progress=button.closest('#supplier-panel-vision')?.querySelector('[data-panel-vision-progress="save"]');
  button.disabled=true;
  if(progress)progress.hidden=false;
  try{
   await current.resultWrite;
   const result=await MaterialCatalog.importPrices(current.key,sourceDate,plan.changes);
   current.plan=null;
   if(active===current)closeModal();
   render();
   toast(result.imported+' artikelprijzen centraal opgeslagen.'+
    (result.refreshed?'':' Vernieuw het Werkportaal om de nieuwe prijzen te zien.'));
  }catch(e){report(current,'failed');toast(e.message);}
  finally{
   if(progress)progress.hidden=true;
   if(current.plan)button.disabled=false;
  }
 });

 return {compare,readSheet,fileDate};
})();
