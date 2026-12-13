/* t_foliekleuren.prijsgroep + leverancier -> t_belettering_folieprijzen.
 * Width only disambiguates variants; a missing supplier ID never matches.
 */
const FoilPrices=(()=>{
 const normalize=v=>String(v??'').trim().replace(/\s+/g,' ').toUpperCase();
 const aliases={'186':{'AVR-SWF-BR':'AVR-SWF_BR','AVR-SWF-BR-02':'AVR-SWF_BR-02'}};
 const code=(supplier,value)=>aliases[String(supplier)]?.[normalize(value)]||normalize(value);
 const supplierId=v=>String(v??'').trim();
 function match(material,groups=AccessCatalog.cutPriceGroups||[]){
  if(material.supplierVariant)return {status:'artikelprijs',candidates:[]};
  const supplier=supplierId(material.supplierId),group=code(supplier,material.group);
  if(!supplier||!group)return {status:'ontbreekt',candidates:[]};
  const candidates=groups.filter(g=>supplierId(g.supplierId)===supplier&&code(supplier,g.group)===group);
  const width=Number(material.width),sameWidth=candidates.filter(g=>Number.isFinite(width)&&width>0&&Number.isFinite(Number(g.width))&&Math.abs(Number(g.width)-width)<.01);
  return sameWidth.length===1?{status:'gekoppeld',record:sameWidth[0],alias:normalize(material.group)!==normalize(sameWidth[0].group)}:{status:sameWidth.length>1?'meerdere prijzen':candidates.length?'breedte wijkt af':'prijscode ontbreekt',candidates};
 }
 function apply(master={}){
  for(const m of AccessCatalog.materials){
   if(m.kind!=='snijfolie'||m.supplierVariant||!['147','186'].includes(supplierId(m.supplierId)))continue;
   const found=match(m);m.priceGroupStatus=found.status;
   if(!found.record){delete m.priceGroupKey;delete m.priceGroupAlias;m.priceId=null;m.linked=false;const own=master.tables?.foils?.[m.ref]||{};if(!Object.hasOwn(own,'price'))m.price=null;if(!Object.hasOwn(own,'markup'))m.markup=null;continue;}
   const g=found.record;m.priceId=String(g.id);m.priceGroupKey=supplierId(g.supplierId)+'|'+normalize(g.group);m.linked=true;m.priceGroupAlias=!!found.alias;
   // Existing explicit per-colour edits retain precedence. A fresh SKU update
   // remains intact until a group update has been verified at least as recently.
   const own=master.tables?.foils?.[m.ref]||{};
   const newerSKU=!Object.hasOwn(master.tables?.cutPrices?.[g.id]||{},'price')&&m.supplierPriceDate&&(!g.priceDate||m.supplierPriceDate>g.priceDate);
   if(!Object.hasOwn(own,'price')&&!newerSKU){m.price=g.price;m.priceBasis=g.priceBasis;}
   if(!Object.hasOwn(own,'markup'))m.markup=g.markup;
   if(g.priceDate&&!newerSKU&&!Object.hasOwn(own,'price'))m.supplierPriceDate=g.priceDate;
  }
 }
 const status=()=>{
  const rows=AccessCatalog.materials.filter(m=>m.kind==='snijfolie'&&!m.supplierVariant&&['147','186'].includes(supplierId(m.supplierId)));
  return ['186','147'].map(id=>({supplierId:id,supplier:id==='186'?'Vink VTS':'Nauta Sign',total:rows.filter(m=>m.supplierId===id).length,linked:rows.filter(m=>m.supplierId===id&&m.priceGroupStatus==='gekoppeld').length,review:rows.filter(m=>m.supplierId===id&&m.priceGroupStatus!=='gekoppeld')}));
 };
 return {normalize,match,apply,status};
})();
