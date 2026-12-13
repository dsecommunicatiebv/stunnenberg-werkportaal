/* Present centrally stored articles through the existing calculation and order references. */
const MaterialCatalog=(()=>{
 const defaultMarkup=40;
 const numeric=['breedte_cm','rollengte_m','plaatlengte_cm','dikte_mm','inhoud','inkoopsprijs','prijs_per_stuk','rolprijs','opslag'];
 const editable=['soort','leverancier_id','leverancier','artikelnummer','omschrijving','merk','serie','kleur','kleurcode','prijsgroep',
  ...numeric,'prijseenheid','besteleenheid','besteladvies','bestelemail'];
 const classes=['snijfolie','glasfolie','printfolie','laminaat','applicatie','spuitfolie','maskeerpapier','plaatmateriaal','accessoire'];
 const units=['m','rol','m2','stuk','doos','verpakking','plaat'];
 const unitAdvice={m:'per m',rol:'hele rol(len)',m2:'per m²',stuk:'per stuk',doos:'per doos',verpakking:'per verpakking',plaat:'per plaat'};
 function advisedUnit(advice){
  const value=String(advice??'').trim().toLowerCase().replace(/\s+/g,' ');
  if(/^(?:(?:per |\/ *)?(?:m|meter))$/.test(value))return 'm';
  if(/^(?:per )?m[²2]$/.test(value))return 'm2';
  if(/^(?:(?:\d+ |per |hele )?(?:rol(?:len|\(len\))?|rl)(?: bestellen| [àa] \d+(?:[.,]\d+)? *m)?)$/.test(value))return 'rol';
  return /^(?:per )?(stuk|doos|verpakking|plaat)$/.exec(value)?.[1]||'';
 }
 function orderAdviceForUnit(advice,unit){
  const described=advisedUnit(advice);
  const target=unit==='m²'?'m2':unit;
  return !String(advice??'').trim()||described&&described!==target?unitAdvice[target]??advice:advice;
 }
 const labels={
  soort:'Materiaalsoort',omschrijving:'Omschrijving',leverancier:'Leverancier',inkoopsprijs:'Netto inkoopprijs (€)',
  leverancier_id:'Leverancier-ID',artikelnummer:'Artikelnummer',merk:'Merk',serie:'Serie',kleur:'Kleur',
  kleurcode:'Kleurcode',prijsgroep:'Prijsgroep',breedte_cm:'Breedte (cm)',rollengte_m:'Rollengte (m)',
  plaatlengte_cm:'Plaatlengte (cm)',dikte_mm:'Dikte (mm)',inhoud:'Inhoud per besteleenheid',prijs_per_stuk:'Stuksprijs (€)',
  rolprijs:'Rolprijs (€)',opslag:'Opslag (%)',prijseenheid:'Prijseenheid',besteleenheid:'Besteleenheid',
  besteladvies:'Besteladvies',bestelemail:'Bestelmailadres',handmatig:'Uitsluiten van prijsupdates'
 };
 const central=new Map(),historicalAliases=new Map(),supplierDirectory=new Map();
 const priceUpdateIds={nauta:'147',vink:'186',panelVision:'189'};
 const priceUpdateKeys=Object.fromEntries(Object.entries(priceUpdateIds).map(([key,id])=>[id,key]));
 let supplierDirectoryLoaded=false;
 let supplierDirectoryFailed=false;
 const priceUpdateSuppliers=(enabled=true)=>supplierDirectoryFailed?false:supplierDirectoryLoaded?
  Array.from(supplierDirectory.values()).filter(row=>row.priceUpdate===enabled)
   .map(row=>({id:row.id,key:priceUpdateKeys[row.id],name:row.name,result:row.priceUpdateResult}))
   .sort((a,b)=>a.name.localeCompare(b.name,'nl')||a.id.localeCompare(b.id,'nl',{numeric:true})):null;

 const withdrawnFoilRefs=new Set(AccessCatalog.materials.filter(row=>String(row.supplierId)==='38').map(row=>row.ref));
 const withdrawnFoil=id=>withdrawnFoilRefs.has(String(id));
 let state='loading',pending,legacyCount=0;

 function changedProjection(row){
  const {id,soort,bron}=row;
  const panel=soort==='plaatmateriaal';
  const plateArea=(row.breedte_cm??0)*(row.plaatlengte_cm??0)/10000;
  const squareMeterPrice=row.prijseenheid==='m2'?row.inkoopsprijs:
   row.prijseenheid==='plaat'&&plateArea>0&&row.inkoopsprijs!==null?row.inkoopsprijs/plateArea:null;
  return {
   ...bron,ref:id,kind:soort,name:row.omschrijving,supplier:row.leverancier,supplierId:row.leverancier_id,
   orderNumber:row.artikelnummer,brand:row.merk,series:row.serie,color:row.kleur,code:row.kleurcode,group:row.prijsgroep||row.serie,
   width:row.breedte_cm,rollLength:row.rollengte_m,plateLength:row.plaatlengte_cm,thickness:row.dikte_mm,
   price:panel?squareMeterPrice:row.meterprijs,priceBasis:row.prijsgrondslag,markup:row.opslag,
   unit:row.prijseenheid,purchaseUnit:advisedUnit(row.besteladvies)||row.besteleenheid,purchasePrice:row.inkoopsprijs,
   supplierRollMeters:row.rollengte_m,supplierRollPrice:row.rolprijs,unitPrice:row.prijs_per_stuk,
   supplierPriceDate:row.prijsdatum,sourceDate:row.prijsdatum,supplierEmail:row.bestelemail,orderAdvice:row.besteladvies,
   linked:bron.linked??true,centralRevision:row.revisie,manualPrice:row.handmatig
  };
 }

 function install(rows){
  central.clear();
  historicalAliases.clear();
  const items=[];
  for(const row of rows){
   central.set(row.id,row);
   const article=changedProjection(row);
   items.push(article);
   for(const ref of row.bron.aliases||[]){
    historicalAliases.set(ref,row.id);
    items.push({...article,ref});
   }
  }
  AccessCatalog.materials.splice(0,AccessCatalog.materials.length,...items.filter(r=>r.kind!=='plaatmateriaal'));
  PanelCatalog.materials.splice(0,PanelCatalog.materials.length,...items.filter(r=>r.kind==='plaatmateriaal'));
  state='central';
 }

 async function call(body,path='/api/materials'){
  const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...(body?{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }:{})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'De centrale materiaalcatalogus is tijdelijk niet bereikbaar.');
  return result;
 }

 function refresh(){
  if(pending)return pending;
  pending=call().then(rows=>{
   if(!Array.isArray(rows)||!rows.length||rows.some(row=>!row.id||!row.revisie||!row.bron))
    throw Error('De centrale materiaalcatalogus is leeg of onvolledig.');
   install(rows);
   return true;
  }).catch(()=>{
   if(!central.size)state='local';
   return false;
  }).finally(()=>{pending=null;});
  return pending;
 }

 const configured=()=>typeof fetch==='function'&&globalThis.location?.protocol!=='file:';
 function start(){
  if(!configured())return;
  const previous=db.masterData||{};
  legacyCount=['foils','panels','cutPrices'].reduce((total,key)=>total+
   new Set(['tables','active','supplierPrices'].flatMap(type=>Object.keys(previous[type]?.[key]||{}))).size,0);
  const suppliers=call(null,'/api/materials?leveranciers=1').then(rows=>{
   if(!Array.isArray(rows))throw Error('Leveranciers ontbreken.');
   supplierDirectory.clear();
   for(const row of rows){
    if(row.id&&row.naam)supplierDirectory.set(row.id,{id:row.id,name:row.naam,email:row.email||'',foil:row.folie===true,
     priceUpdate:row.prijsupdate_beschikbaar===true,priceUpdateResult:row.prijsupdate_resultaat});
   }
   supplierDirectoryLoaded=true;
   supplierDirectoryFailed=false;
  }).catch(()=>{supplierDirectoryFailed=true;});
  return Promise.all([refresh(),suppliers]).then(()=>{
   if(['Bestellen','Nieuwe bestelling','Materialen','Prijzen updaten','Stamgegevens'].includes(view)&&
    !document.querySelector('#overlay .drawer, #overlay form'))render();
  });
 }

 const ready=()=>state==='central';
 const active=id=>!withdrawnFoil(id)&&!historicalAliases.has(id)&&(central.get(id)?.actief??true);
 function status(){
  if(!ready())return state==='loading'?'Centrale materiaalcatalogus laden…':
   'Centrale materiaalcatalogus niet bereikbaar. Voor raadplegen wordt de laatst meegeleverde catalogus gebruikt.';
  return legacyCount?'Materiaalcatalogus uit Supabase. Eerdere wijzigingen in deze browser zijn bewaard en zijn geen centrale artikelprijzen.':
   'Materiaalcatalogus uit Supabase.';
 }

 const normalizeSupplierId=id=>id==='panelVision'?'189':String(id??'');
 function supplierChoices(current={}){
  const options=new Map([...supplierDirectory].filter(([,supplier])=>supplier.foil));
  const fallback=new Map();
  for(const row of central.values()){
   if(!row.actief||!row.leverancier_id||!row.leverancier)continue;
   const id=normalizeSupplierId(row.leverancier_id);
   if(!options.has(id)||options.get(id).email)continue;
   const group=fallback.get(id)??{id,name:row.leverancier,emails:new Set()};
   if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.bestelemail||''))
    group.emails.add(row.bestelemail.toLowerCase());
   fallback.set(id,group);
  }
  for(const {id,name,emails} of fallback.values()){
   options.set(id,{id,name:options.get(id)?.name||name,email:emails.size===1?[...emails][0]:''});
  }
  const currentId=normalizeSupplierId(current.leverancier_id);
  if(currentId&&!options.has(currentId))
   options.set(currentId,{id:currentId,
    name:(current.leverancier||supplierDirectory.get(currentId)?.name||'Leverancier-ID '+currentId)+' (huidige leverancier)',
    email:supplierDirectory.get(currentId)?.email||'',currentOnly:true});
  const sorted=[...options.values()].sort((a,b)=>a.name.localeCompare(b.name,'nl')||a.id.localeCompare(b.id));
  return [{id:'',name:!currentId&&current.leverancier||'Kies een leverancier',email:''},...sorted];
 }
 function supplierChoice(current={},id){
  const choice=supplierChoices(current).find(option=>option.id===id);
  if(!choice)return null;
  if(normalizeSupplierId(current.leverancier_id)===id){
   return {id:current.leverancier_id||'',name:current.leverancier||supplierDirectory.get(id)?.name||(!id||choice.currentOnly?'':choice.name),
    email:current.bestelemail||choice.email};
  }
  return id?choice:{id:'',name:'',email:''};
 }
 function defaultSupplierEmail(id){
  const key=normalizeSupplierId(id);
  return key?supplierDirectory.get(key)?.email||supplierChoices().find(choice=>choice.id===key)?.email||'':'';
 }
 function editorFields(){
  const order=['soort','omschrijving','leverancier','inkoopsprijs','prijseenheid','besteleenheid','besteladvies',...editable,'handmatig'];
  return [...new Set(order)].map(key=>({key,label:labels[key],
   ...(numeric.includes(key)?{type:'number',nullable:true,min:['inkoopsprijs','prijs_per_stuk','rolprijs','opslag'].includes(key)?0:.00001}:
    ['soort','prijseenheid','besteleenheid'].includes(key)?{type:'select',choices:key==='soort'?classes:units}:
    key==='handmatig'?{type:'boolean'}:{type:'text',required:key==='omschrijving'})
  }));
 }
 function editDefaults(){return {soort:'snijfolie',prijseenheid:'m',besteleenheid:'m',opslag:defaultMarkup};}
 async function write(id,values){
  if(!ready())throw Error('Wacht tot de centrale materiaalcatalogus geladen is.');
  const original=central.get(id);
  if(typeof values.actief!=='boolean'){
   const pairedField={rol:'rolprijs',plaat:'prijs_per_stuk',stuk:'prijs_per_stuk',doos:'prijs_per_stuk',verpakking:'prijs_per_stuk'}[values.prijseenheid];
   if(pairedField){
    const baseChanged=values.inkoopsprijs!==(original?.inkoopsprijs??null);
    const pairedChanged=values[pairedField]!==(original?.[pairedField]??null);
    if(baseChanged&&pairedChanged&&values.inkoopsprijs!==values[pairedField])
     throw Error('Vul bij de inkoopprijs en de prijs per rol, plaat of stuk hetzelfde bedrag in.');
    if(pairedChanged&&!baseChanged)values={...values,inkoopsprijs:values[pairedField]};
    else if(baseChanged)values={...values,[pairedField]:values.inkoopsprijs};
   }
   const changedPrice=!original||['inkoopsprijs','prijseenheid','rollengte_m'].some(key=>values[key]!==original[key]);
   values={...values,besteleenheid:advisedUnit(values.besteladvies)||values.besteleenheid,nieuwePrijs:changedPrice};
  }
  const [row]=await call({action:'save',id,revision:original?.revisie??0,values});
  const rows=Array.from(central.values());
  const index=rows.findIndex(item=>item.id===id);
  if(index<0)rows.push(row);else rows[index]=row;
  install(rows);
 }
 async function importPrices(supplier,date,changes){
  if(!ready())throw Error('Wacht tot de centrale materiaalcatalogus geladen is.');
  const id=supplier==='panelVision'?'panelVision':priceUpdateIds[supplier];
  const imported=await call({action:'import',supplier:id,date,rows:changes.map(row=>({
   id:row.ref,revisie:row.revision,prijs:row.supplierRollPrice??row.price
  }))});
  return {imported,refreshed:await refresh()};
 }
 function importSummary(id){
  if(!ready())return null;
  const key=priceUpdateIds[id]||id;
  const imports=[...central.values()].filter(row=>normalizeSupplierId(row.leverancier_id)===normalizeSupplierId(key)&&row.prijs_import_op);
  imports.sort((a,b)=>b.prijs_import_op.localeCompare(a.prijs_import_op));
  const latest=imports[0];
  if(!latest)return null;
  const count=imports.filter(row=>row.prijs_import_op===latest.prijs_import_op).length;
  return {lastUpdatedAt:latest.prijs_import_op,lastCheckedAt:latest.prijs_import_op,summary:count+' artikelprijzen centraal opgeslagen.'};
 }
 async function recordPriceUpdateResult(key,outcome,changes,review){
  const supplier=priceUpdateIds[key],entry=supplierDirectory.get(supplier);
  if(!entry?.priceUpdate)return null;
  const result=await call({action:'price-update-result',supplier,outcome,changes,review});
  entry.priceUpdateResult=result;
  return result;
 }
 async function setPriceUpdateSupplier(supplier,enabled){
  const entry=supplierDirectory.get(supplier);
  if(!entry)throw Error('Leverancier niet gevonden.');
  const result=await call({action:'price-update-supplier',supplier,enabled});
  entry.priceUpdate=result.enabled;
  entry.priceUpdateResult=result.result;
 }
 return {priceUpdateSuppliers,recordPriceUpdateResult,setPriceUpdateSupplier,start,configured,ready,active,withdrawnFoil,status,rows:()=>Array.from(central.values()),editorFields,editDefaults,advisedUnit,orderAdviceForUnit,normalizeSupplierId,supplierChoices,supplierChoice,defaultSupplierEmail,write,importPrices,importSummary};
})();
