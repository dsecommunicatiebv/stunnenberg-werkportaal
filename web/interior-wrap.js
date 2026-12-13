const InteriorWrap=(()=>{
 const branch='Interieurwraps',maxItems=40;
 const intakeDrafts=new WeakMap();
 const canMeasure=r=>!!r&&!r.orderNumber&&['new','calc'].includes(r.status);
 const rate=(id,fallback)=>typeof MasterData==='undefined'?fallback:MasterData.rate(id,fallback);
 const setting=(id,fallback)=>typeof MasterData==='undefined'?fallback:MasterData.get(id,fallback);
 const defaultsItem=()=>({kind:'Deurtje',typeId:'1',sizeId:'',width:'',height:'',quantity:1,rollLengthPerRow:'',hoursEach:'',panel:false,memo:'',extraPurchase:0,extraMarkup:setting('markup',40)});
 const defaults=r=>({version:1,interiorWrap:true,branch,subject:r.subject||branch,description:r.description||'',
  foilRef:'',foilName:'',supplier:'',orderCode:'',meterPrice:'',rollWidth:122,allowance:5,markup:setting('markup',40),hourRate:rate(10,85),
  items:[defaultsItem()],travel:{enabled:false,people:2,trips:2,hours:0,distance:0,hourRate:rate(7,80),kmRate:setting('kmRate',.67)},reviewed:false,planningExtras:[]});
 const num=(value,label,{positive=false,whole=false}={})=>{
  const n=Calculation.decimal(value);
  if(!Number.isFinite(n)||n<0||n>1000000||positive&&n<=0||whole&&!Number.isInteger(n))throw Error('Controleer '+label+'.');
  return n;
 };
 const round=(value,precision=2)=>Math.round((value+1e-10)*10**precision)/10**precision;
 function component(item,data,index){
  const quantity=num(item.quantity,'het aantal bij onderdeel '+index,{positive:true,whole:true});
  const width=num(item.width,'de breedte bij onderdeel '+index,{positive:true});
  const height=num(item.height,'de hoogte bij onderdeel '+index,{positive:true});
  const allowance=num(data.allowance,'de snijtoeslag');
  const across=item.rotate?height+allowance:width+allowance;
  const along=item.rotate?width+allowance:height+allowance;
  const stored=item.sizeId&&item.presetWidth&&item.presetHeight&&item.presetAcross&&item.presetLength&&item.presetArea;
  const candidate=stored?[item.sizeId,item.typeId, ...['presetWidth','presetHeight','presetArea','presetAcross','presetLength'].map(key=>Number(item[key]))]:defaultSize(item);
  const preset=candidate&&candidate[2]===width&&candidate[3]===height&&!item.rotate?candidate:null;
  const rollWidth=num(data.rollWidth,'de rolbreedte',{positive:true});
  const fits=Math.floor((rollWidth+1e-9)/(preset?width:across));
  const perWidth=preset?Math.min(fits,preset[5]):fits;
  if(!perWidth)throw Error('Onderdeel '+index+' past niet op de rolbreedte. Controleer de maat of draai het onderdeel als de folierichting dit toelaat.');
  const lengthPerRow=item.rollLengthPerRow==null||item.rollLengthPerRow===''?(preset?.[6]??along/100):num(item.rollLengthPerRow,'de rollengte per rij bij onderdeel '+index,{positive:true});
  const length=Math.ceil(quantity/perWidth)*lengthPerRow;
  const area=quantity*(preset?.[4]??across*along/10000);
  const hours=quantity*num(item.hoursEach,'de montagetijd per stuk bij onderdeel '+index);
  const foilPurchase=length*num(data.meterPrice,'de inkoopprijs per meter');
  const foilSale=foilPurchase*(1+num(data.markup,'de folieopslag')/100);
  const extraPurchase=num(item.extraPurchase,'de extra inkoop');
  const extraSale=extraPurchase*(1+num(item.extraMarkup,'de opslag voor extra inkoop')/100);
  const labour=hours*num(data.hourRate,'het montage-uurtarief');
  return {length,area,hours,perWidth,foilPurchase,foilSale,extraPurchase,extraSale,labour,sale:foilSale+extraSale+labour};
 }
 function calculate(data){
  if(!data.items?.length||data.items.length>maxItems)throw Error('Voeg minimaal één en maximaal '+maxItems+' onderdelen toe.');
  const items=data.items.map((item,i)=>component(item,data,i+1));
  const sum=key=>items.reduce((total,item)=>total+item[key],0);
  const travel=data.travel?.enabled?Vehicle.travelResult(data.travel):{hours:0,km:0,total:0};
  const materialCost=round(sum('foilPurchase')+sum('extraPurchase'));
  const base=round(sum('sale'));
  const extras=(data.planningExtras||[]).reduce((total,extra)=>total+num(extra.hours,'extra planuren')*num(extra.rate,'het uurtarief voor extra planuren'),0);
  const final=round(sum('sale')+travel.total+extras);
  return {items,meters:round(sum('length'),4),area:round(sum('area'),4),hours:round(sum('hours'),4),materialCost,travel,
   base,advice:final,final,costs:0,surcharge:0,loads:[],errors:[]};
 }
 const escVal=value=>esc(value??'');
 const types=()=>typeof InteriorWrapCatalog==='undefined'?[]:InteriorWrapCatalog.types;
 const sizes=()=>typeof InteriorWrapCatalog==='undefined'?[]:InteriorWrapCatalog.sizes;
 const byId=(records,id)=>records.find(record=>String(record[0])===String(id));
 const same=(a,b)=>String(a??'')===String(b??'');
 const defaultSize=item=>byId(sizes(),item.sizeId);
 function options(records,value,empty,label){
  return '<option value="">'+empty+'</option>'+records.map(record=>
   `<option value="${record[0]}" ${same(record[0],value)?'selected':''}>${escVal(label(record))}</option>`).join('');
 }
 function sizeOptions(typeId,sizeId){
  return options(sizes().filter(size=>same(size[1],typeId)),sizeId,'Vrije maat',size=>size[2]+' × '+size[3]+' cm');
 }
 function field(scope,key,label,value,decimal=false){
  return `<label><span class="label">${label}</span><input class="field" data-wrap-${scope}="${key}" ${decimal?'inputmode="decimal" maxlength="20"':'maxlength="160"'} value="${escVal(decimal?Calculation.decimalText(value):value)}"></label>`;
 }
 function check(scope,key,label,value){
  return `<label class="calc-check"><input type="checkbox" data-wrap-${scope}="${key}" ${value?'checked':''}> ${label}</label>`;
 }
 function catalog(){
  if(typeof AccessCatalog==='undefined')return [];
  const rows=new Map();
  for(const item of AccessCatalog.materials||[]){
   if(!/^interieurfolies?$/i.test(item.kind||'')||item.linked===false)continue;
   if(item.ref)rows.set(item.ref,item);
  }
  return [...rows.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name),'nl'));
 }
 function itemHtml(item,i,intake=false){
  return `<fieldset class="box" data-wrap-item><legend>Onderdeel ${i+1}</legend><div class="form-grid">
   ${['presetWidth','presetHeight','presetArea','presetAcross','presetLength'].map(key=>`<input type="hidden" data-wrap-part="${key}" value="${escVal(item[key])}">`).join('')}
   <label><span class="label">Soort</span><select class="field" data-wrap-part="typeId">${options(types(),item.typeId,'Vrije soort',type=>type[1])}</select></label>
   <label><span class="label">Standaardmaat</span><select class="field" data-wrap-part="sizeId">${sizeOptions(item.typeId,item.sizeId)}</select></label>
   <div class="wrap-intake-wide">${field('part','kind','Omschrijving onderdeel',item.kind)}</div>
   ${field('part','quantity','Aantal',item.quantity,true)}
   ${field('part','width','Netto breedte (cm)',item.width,true)}
   ${field('part','height','Netto hoogte (cm)',item.height,true)}
   <div ${intake?'hidden':'class="form-grid wrap-intake-wide"'}>
   ${field('part','rollLengthPerRow','Rollengte per rij (m, optioneel)',item.rollLengthPerRow,true)}
   ${field('part','hoursEach','Montagetijd per stuk (uur)',item.hoursEach,true)}
   ${field('part','extraPurchase','Extra inkoop (€)',item.extraPurchase,true)}
   ${field('part','extraMarkup','Opslag extra inkoop (%)',item.extraMarkup,true)}
   ${check('part','rotate','90° draaien op de rol',item.rotate)}</div>
   <div class="wrap-intake-wide">${field('part','memo','Opmerking bij onderdeel',item.memo)}</div>
   ${check('part','panel','Paneel',item.panel)}
   </div>${intake?'':'<p class="subtext" data-wrap-item-total></p>'}<button type="button" class="btn small" data-wrap-remove>Onderdeel verwijderen</button></fieldset>`;
 }
 function editor(r){
  const data=r.calculation||defaults(r),t=data.travel,foils=catalog();
  const selection=`<option value="">Handmatig invoeren</option>`+foils.map(f=>`<option value="${escVal(f.ref)}" ${f.ref===data.foilRef?'selected':''}>${escVal([f.name,f.supplier,f.orderNumber].filter(Boolean).join(' · '))}</option>`).join('');
  return `<form id="interior-wrap-calc-form" class="compact-calculation" data-request-id="${escVal(r.id)}" novalidate>
   <section class="box"><h3>Interieurwrap berekenen</h3>
   ${canMeasure(r)?'<div class="actions"><button type="button" class="btn" data-wrap-intake>Opname op locatie</button></div>':''}
   ${data.intakeNotes?`<p class="subtext"><strong>Opnamenotities</strong> ${escVal(data.intakeNotes)}</p>`:''}
   ${field('base','subject','Omschrijving orderregel',data.subject)}
   <label><span class="label">Toelichting voor offerte</span><textarea class="field" name="description" rows="2" maxlength="1000">${escVal(data.description)}</textarea></label></section>
   <section class="box"><h3>Folie en montage</h3><div class="form-grid">
    ${foils.length?`<label><span class="label">Interieurfolie uit catalogus</span><select class="field" data-wrap-base="foilRef">${selection}</select></label>`:`<input type="hidden" data-wrap-base="foilRef" value="${escVal(data.foilRef)}">`}
    ${field('base','foilName','Folie / kleur',data.foilName)}${field('base','supplier','Leverancier',data.supplier)}
    ${field('base','orderCode','Bestelnummer',data.orderCode)}${field('base','meterPrice','Inkoop per strekkende meter (€)',data.meterPrice,true)}
    ${field('base','rollWidth','Rolbreedte (cm)',data.rollWidth,true)}${field('base','allowance','Snijtoeslag per maat (cm)',data.allowance,true)}
    ${field('base','markup','Opslag folie (%)',data.markup,true)}${field('base','hourRate','Montagetarief (€/uur)',data.hourRate,true)}
   </div></section>
   <div data-wrap-items>${data.items.map((item,i)=>itemHtml(item,i)).join('')}</div>
   <div class="actions"><button type="button" class="btn small" data-wrap-add data-add-action>+ Onderdeel toevoegen</button></div>
   <section class="box"><h3>Reizen naar montagelocatie</h3>${check('travel','enabled','Reiskosten meenemen',t.enabled)}
   <div data-wrap-travel-details class="form-grid" ${t.enabled?'':'hidden'}>
    ${field('travel','people','Aantal personen',t.people,true)}${field('travel','trips','Aantal enkele ritten',t.trips,true)}
    ${field('travel','hours','Uren enkele reis',t.hours,true)}${field('travel','distance','Km enkele reis',t.distance,true)}
    ${field('travel','hourRate','Reistarief (€/uur)',t.hourRate,true)}${field('travel','kmRate','Kilometertarief (€)',t.kmRate,true)}
   </div></section>
   ${photosHtml(r,false)}
   <section class="box"><p data-wrap-total role="status"></p><p data-wrap-error class="op-save-error" hidden role="alert"></p>
    <label class="calc-check"><input type="checkbox" name="reviewed" ${data.reviewed?'checked':''}> Calculatie gecontroleerd</label>
    ${r.mobilePrivateDraft&&!r.quoteCreatedAt&&!r.orderNumber?`<div class="actions"><button type="submit" class="btn" value="private">Offerte voor particulier</button></div>`:''}
   ${r.standalonePurpose&&r.standalonePurpose!=='standard'&&typeof QuickCalculations!=='undefined'?QuickCalculations.actions(r):
     `<div class="actions"><button type="submit" class="btn" value="draft" data-save-action>Opslaan</button>
       <button type="submit" class="btn primary" value="ready" ${typeof CalculationNext==='undefined'?'':CalculationNext.attributes()} data-save-action>${typeof CalculationNext==='undefined'?'Opslaan als offerte':CalculationNext.label()}</button></div>`}
   </section></form>`;
 }
 function fields(root,scope){
  return Object.fromEntries(Array.from(root.querySelectorAll('[data-wrap-'+scope+']'),el=>
   [el.getAttribute('data-wrap-'+scope),el.type==='checkbox'?el.checked:el.value.trim()]));
 }
 function read(form){
  const previous=db.requests.find(r=>r.id===form.dataset.requestId)?.calculation;
  return {version:1,interiorWrap:true,branch,...fields(form,'base'),description:form.elements.description.value.trim(),
   items:Array.from(form.querySelectorAll('[data-wrap-item]'),row=>fields(row,'part')),
   travel:fields(form,'travel'),reviewed:form.elements.reviewed.checked,intakeNotes:previous?.intakeNotes||'',planningExtras:structuredClone(previous?.planningExtras||[])};
 }
 function update(form=document.querySelector('#interior-wrap-calc-form')){
  if(!form)return;
  const data=read(form);
  form.querySelector('[data-wrap-travel-details]').hidden=!data.travel.enabled;
  for(const [i,out] of Array.from(form.querySelectorAll('[data-wrap-item-total]')).entries()){
   try{
    const item=component(data.items[i],data,i+1);
    out.textContent=Calculation.decimalText(round(item.length,4))+' m folie · '+item.perWidth+' naast elkaar · '+Calculation.decimalText(round(item.hours,4))+' uur · '+money(round(item.sale));
   }catch(error){out.textContent=error.message;}
  }
  const total=form.querySelector('[data-wrap-total]');
  try{
   const x=calculate(data);
   total.textContent=Calculation.decimalText(x.meters)+' m folie · '+Calculation.decimalText(x.area)+' m² · '+Calculation.decimalText(x.hours)+' montage-uren · Inkoop '+money(x.materialCost)+' · Reis '+money(x.travel.total)+' · Verkoop excl. btw '+money(x.final);
  }catch(error){total.textContent=error.message;}
 }
 const storedPhotos=r=>Dossiers.get(r.dossierId)?.interiorIntakePhotos?.[r.id]||[];
 function photosHtml(r,editable){
  if(typeof MontageReport==='undefined')return '';
  const photos=storedPhotos(r);
  if(!editable&&!photos.length)return '';
  return `<section class="box"><h3>Opnamefoto’s</h3>${MontageReport.photoList(photos,{label:'Opnamefoto',filename:'opnamefoto'})}
   ${editable?`${photos.map((photo,i)=>`<label class="calc-check"><input type="checkbox" name="removePhoto" value="${i}"> Verwijder ${escVal(photo.name||'foto '+(i+1))}</label>`).join('')}
    <label><span class="label">Foto’s toevoegen (maximaal 3)</span><input class="field" type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple></label>`:''}</section>`;
 }
 function intakeHtml(r,data){
  const dossier=Dossiers.get(r.dossierId),address=r.executionAddress||dossier?.intakeAddress||r.customerAddress;
  return `<form id="interior-wrap-intake-form" class="compact-calculation wrap-intake" data-request-id="${escVal(r.id)}" novalidate>
   <section class="box">${dossier?.intakeNumber?`<p><strong>${escVal(dossier.intakeNumber)}</strong></p>`: ''}${address?`<p><strong>${escVal(r.client)}</strong><br>${escVal(address.street)} · ${escVal(address.postalCode)} ${escVal(address.city)}</p>`:''}
    <label><span class="label">Naam of omschrijving van de opname</span><input class="field" name="subject" maxlength="160" required value="${escVal(data.subject)}"></label>
    <label><span class="label">Algemene opnamenotities</span><textarea class="field" name="notes" rows="2" maxlength="1000">${escVal(data.intakeNotes)}</textarea></label></section>
   <div data-wrap-items>${data.items.map((item,i)=>itemHtml(item,i,true)).join('')}</div>
   <div class="actions"><button class="btn" type="button" data-wrap-add data-add-action>+ Onderdeel toevoegen</button></div>
   ${photosHtml(r,true)}
   <p class="op-save-error" data-wrap-error hidden role="alert"></p>
   <div class="actions wrap-intake-actions"><button class="btn primary" type="submit" value="calculate" data-next-action>Naar calculatie</button>
     ${r.standalonePurpose!=='standard'?'<button class="btn" type="submit" value="central" data-save-action>Centraal bewaren</button>':''}</div>
  </form>`;
 }
 function openIntake(r,data){
  if(!canMeasure(r)||clientMode)return;
  showModal('Interieurfolie opnemen',intakeHtml(r,data));
  const form=document.querySelector('#interior-wrap-intake-form');
  if(form)intakeDrafts.set(form,data);
 }
 function readIntake(form,base){
  const subject=form.elements.subject.value.trim(),intakeNotes=form.elements.notes.value.trim();
  const items=Array.from(form.querySelectorAll('[data-wrap-item]'),row=>fields(row,'part'));
  if(!subject||subject.length>160||intakeNotes.length>1000)throw Error('Controleer de naam en opnamenotities.');
  if(!items.length||items.length>maxItems)throw Error('Controleer het aantal onderdelen.');
  for(const [i,item] of items.entries()){
   if(!item.kind)throw Error('Vul de omschrijving van onderdeel '+(i+1)+' in.');
   for(const [key,label] of [['width','breedte'],['height','hoogte'],['quantity','aantal']])
    num(item[key],label+' bij onderdeel '+(i+1),{positive:true,whole:key==='quantity'});
  }
  return {...base,subject,intakeNotes,items,reviewed:false};
 }
 async function saveIntake(r,data,central,photos){
  const dossier=Dossiers.get(r.dossierId);
  if(!canMeasure(r)||!dossier||clientMode)throw Error('De opname is niet meer beschikbaar.');
  const before={r:{...r},d:{...dossier}};
  let result=null;
  try{result=calculate(data);}catch{/* Prijzen en montagetijd kunnen later worden aangevuld. */}
  const promoted=central&&['temporary','short'].includes(r.standalonePurpose);
  if(promoted&&Dossiers.activeLines(dossier.id).length!==1)throw Error('Bewaar deze opname vanuit de bijbehorende klantaanvraag.');
  if(photos!==undefined){
   const allPhotos={...dossier.interiorIntakePhotos,[r.id]:photos};
   if(JSON.stringify(allPhotos).length>151000)throw Error('Er passen maximaal drie gecomprimeerde opnamefoto’s op deze aanvraag.');
   dossier.interiorIntakePhotos=allPhotos;
  }
  if(promoted){
   for(const record of [r,dossier]){
    delete record.standalonePurpose;
    Object.assign(record,{customerNumber:0,client:'Particulier',isProspect:true});
   }
   r.mobilePrivateDraft=true;
   dossier.title=data.subject;
  }
  Object.assign(r,{subject:data.subject,calculation:data,calculationResult:result,materialCost:result?.materialCost??0,status:'calc',
   missing:'Opname verwerken tot interieurfoliecalculatie.',calculationSavedAt:new Date().toISOString()});
  if(save()===false){
   for(const [record,snapshot] of [[r,before.r],[dossier,before.d]]){
    for(const key of Object.keys(record))delete record[key];
    Object.assign(record,snapshot);
   }
   throw Error('Opslaan niet gelukt. De invoer staat nog open.');
  }
  if(typeof QuickCalculations!=='undefined')QuickCalculations.clearFormSnapshot(r.id);
  if(central||r.interiorIntake){
   try{await CloudStorage.sync();}catch(error){throw Error('De opname staat in deze browser. Centrale opslag is nog niet bevestigd. '+error.message);}
   if(typeof ActionLists!=='undefined')ActionLists.openStage('request');
   toast('Opname centraal bewaard bij Te calculeren aanvragen.');
  }
  return r;
 }
 function createLine(dossier){
  const date=new Date().toISOString().slice(0,10);
  const r={id:'A-'+crypto.randomUUID(),client:dossier.client,customerNumber:dossier.customerNumber,subject:branch,route:'Belettering',type:'interieurwrap',
   qty:1,format:'',material:'',description:'',date,due:'In overleg',dueISO:'',status:'calc',version:1,
   missing:'Interieurwrap nog calculeren.',history:['Interieurwrap gestart · '+DateFields.show(date)],files:[],materialCost:0};
  Dossiers.attach(r,dossier.id);
  r.calculation=defaults(r);
  db.requests.unshift(r);
  return r;

 }
 function start(){
  if(clientMode)return;
  if(!Dossiers.context())Dossiers.startStandalone();
  const dossier=Dossiers.context();
  if(!dossier)return;
  const r=createLine(dossier);
  let stored=false;
  try{stored=save()!==false;}finally{if(!stored)db.requests=db.requests.filter(item=>item.id!==r.id);}
  if(!stored)return toast('De calculatieregel kon niet worden opgeslagen.');
  Dossiers.consume();
  openDetail(r.id,'calculatie',true);
 }
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-wrap-open-intake]');
  if(!button?.dataset?.wrapOpenIntake||clientMode)return;
  const r=db.requests.find(row=>row.id===button.dataset.wrapOpenIntake);
  if(r?.calculation?.interiorWrap)openIntake(r,r.calculation);
 });
 document.addEventListener('input',event=>{
  const form=event.target.closest?.('#interior-wrap-calc-form');
  if(form&&!clientMode)update(form);
 });
 document.addEventListener('change',event=>{
  const field=event.target,form=field.closest?.('#interior-wrap-calc-form,#interior-wrap-intake-form');
  if(!form||clientMode)return;
  const part=field.closest('[data-wrap-item]');
  if(part){
   const control=key=>part.querySelector('[data-wrap-part="'+key+'"]');
   const apply=(key,value)=>{control(key).value=value??'';};
   if(field.dataset.wrapPart==='typeId'){
    const type=byId(types(),field.value);
    if(control('sizeId').value)apply('rollLengthPerRow','');
    control('sizeId').innerHTML=sizeOptions(field.value,'');
    if(type)apply('kind',type[2]);
   }else if(field.dataset.wrapPart==='sizeId'){
    const selected=byId(sizes(),field.value);
    if(selected){
     const [, ,width,height,area,across,length,hours]=selected;
     for(const [key,value] of Object.entries({presetWidth:width,presetHeight:height,presetArea:area,presetAcross:across,presetLength:length}))apply(key,value);
     for(const [key,value] of Object.entries({width,height,rollLengthPerRow:length,hoursEach:hours}))apply(key,Calculation.decimalText(value));
     control('rotate').checked=false;
    }else apply('rollLengthPerRow','');
   }else if(['width','height','rotate'].includes(field.dataset.wrapPart)&&control('sizeId').value){
    const selected=byId(sizes(),control('sizeId').value);
    if(!selected||control('rotate').checked||selected[2]!==Calculation.decimal(control('width').value)||selected[3]!==Calculation.decimal(control('height').value)){
     apply('sizeId','');apply('rollLengthPerRow','');
    }
   }
  }
  if(field.dataset.wrapBase==='foilRef'&&field.value){
   const foil=catalog().find(item=>item.ref===field.value);
   if(foil){
    const updates={foilName:foil.name,supplier:foil.supplier,orderCode:foil.orderNumber||foil.code,rollWidth:foil.width,
     meterPrice:foil.price??(foil.unit==='m'?foil.purchasePrice:null),markup:foil.markup};
    for(const [key,value] of Object.entries(updates))form.querySelector('[data-wrap-base="'+key+'"]').value=value??'';
   }
  }
  if(form.id==='interior-wrap-calc-form')update(form);
 });
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-wrap-intake],[data-wrap-add],[data-wrap-remove]');
  if(!button||clientMode)return;
  const form=button.closest('#interior-wrap-calc-form,#interior-wrap-intake-form');
  if(!form)return;
  if(button.hasAttribute('data-wrap-intake')){
   const request=db.requests.find(r=>r.id===form.dataset.requestId);
   return openIntake(request,read(form));
  }
  const container=form.querySelector('[data-wrap-items]'),intake=form.id==='interior-wrap-intake-form';
  if(button.hasAttribute('data-wrap-add')){
   if(container.children.length>=maxItems)return toast('Maximaal '+maxItems+' onderdelen per regel.');
   container.insertAdjacentHTML('beforeend',itemHtml(defaultsItem(),container.children.length,intake));
   container.lastElementChild.querySelector('[data-wrap-part=typeId]')?.focus();
  }else{
   if(container.children.length===1)return toast('Laat minimaal één onderdeel staan.');
   button.closest('[data-wrap-item]').remove();
   Array.from(container.children).forEach((row,i)=>{row.querySelector('legend').textContent='Onderdeel '+(i+1);});
  }
  if(!intake)update(form);
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id!=='interior-wrap-intake-form'||clientMode)return;
  event.preventDefault();
  const r=db.requests.find(record=>record.id===form.dataset.requestId),base=intakeDrafts.get(form);
  if(!r||!base||form.dataset.saving)return;
  const error=form.querySelector('[data-wrap-error]');
  form.dataset.saving='true';
  error.hidden=true;
  try{
   const values=new FormData(form),removed=new Set(values.getAll('removePhoto').map(String));
   const existing=storedPhotos(r),kept=existing.filter((_,i)=>!removed.has(String(i)));
   const photos=await MontageReport.readPhotos(values,kept,{context:'opname'});
   const central=event.submitter?.value==='central'||!!photos.length&&!!r.standalonePurpose;
   await saveIntake(r,readIntake(form,base),central,photos.length||existing.length?photos:undefined);
   if(form.isConnected)openDetail(r.id,'calculatie',true);
  }catch(reason){error.textContent=reason.message;error.hidden=false;}
  finally{delete form.dataset.saving;}
 });
 document.addEventListener('submit',event=>{
  const form=event.target;
  if(form.id!=='interior-wrap-calc-form'||clientMode)return;
  event.preventDefault();
  const r=db.requests.find(item=>item.id===form.dataset.requestId);
  if(!r||r.orderNumber)return;
  const error=form.querySelector('[data-wrap-error]');
  error.hidden=true;
  try{
   const data=read(form),ready=event.submitter?.value==='ready',privateOffer=event.submitter?.value==='private';
   if(!data.subject||data.subject.length>160||data.description.length>1000)throw Error('Controleer de omschrijving en toelichting.');
   let result=null;
   try{result=calculate(data);}catch(reason){if(ready)throw reason;}
   if(ready&&(!data.reviewed||!data.foilName||data.items.some(item=>!item.kind)||!result?.final))
    throw Error('Vul de folie en onderdelen in en vink Calculatie gecontroleerd aan.');
   const previous={...r};
   if(['sent','approved','declined','question'].includes(r.status))r.version++;
   Object.assign(r,{calculation:data,calculationResult:result,subject:data.subject,description:data.description,material:data.foilName,
    materialCost:result?.materialCost??0,status:typeof CalculationNext==='undefined'?(ready?'ready':'calc'):CalculationNext.saveStatus(r,ready),
    missing:ready?'':'Interieurwrap nog controleren.',history:[...(r.history||[]),'Interieurwrap '+(ready?'gecontroleerd':'als concept bewaard')]});
   if(!calculationSaved(r,ready)){Object.assign(r,previous);throw Error('Opslaan is niet gelukt. De invoer staat nog open.');}
   if(privateOffer)return QuickCalculations.openPrivateQuote(r.id);
   toast(ready?'Interieurwrap gecontroleerd en opgeslagen.':'Interieurwrap als concept opgeslagen.');
  }catch(reason){error.textContent=reason.message;error.hidden=false;}
 });
 return {defaults,calculate,editor,read,start,update,intakeHtml,saveIntake};
})();
