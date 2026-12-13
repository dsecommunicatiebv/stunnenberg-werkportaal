/* Source: Access VBA and four tariff/capacity exports supplied 14 November 2026.
 * Standalone browser demo. Amount lines are selling bases, not purchase costs.
 * Capacity categories intentionally retain Access definitions, including prepress in STUDIO.
 */
const Calculation = (() => {
  const tariffs = [[1,'Opmaak',95,'STUDIO'],[2,'Prepress',95,'STUDIO'],[3,'Lamineren',80,'PRODUCTIE'],[4,'Pellen / appliceren',80,'PRODUCTIE'],[7,'Reizen',80,''],[8,'Spuiten',85,''],[9,'Werkplaats',85,'MONTAGE'],[10,'Montage op locatie',85,'MONTAGE'],[11,'Completeren',85,'PRODUCTIE'],[12,'Handsnijden',85,''],[13,'Ontwerp',110,''],[14,'Projectbegeleiding',81,''],[17,'Plotten / printen — Mimaki',105,''],[18,'Snijden — folie',88,'PRODUCTIE'],[19,'Contoursnijden',90,'PRODUCTIE'],[20,'Flatbed',85,''],[21,'Afwerken',85,''],[23,'Verzenden',75,''],[24,'Printen',240,'PRODUCTIE'],[25,'Appliceren',80,''],[26,'Pellen',80,''],[27,'Opmaak met bedrag',95,''],[28,'Opmaak zonder bedrag',0,''],[29,'Preprint',88,'PRODUCTIE'],[30,'Premontage',85,'MONTAGE'],[32,'Frezen',80,'PRODUCTIE']];
  function unitScale(unit='cm'){const scales={m:100,cm:1,mm:0.1};if(!Object.hasOwn(scales,unit))throw Error('Kies m, cm of mm als eenheid.');return scales[unit];}
  const unitOptions=unit=>['m','cm','mm'].map(u=>`<option value="${u}" ${u===(unit??'cm')?'selected':''}>${u}</option>`).join('');
  const quick=[18,24,3,26,7];
  function workPart(id){if(typeof MasterData!=='undefined'&&!MasterData.isActive('tariffs',id))throw Error('Deze werksoort is uitgezet.');const t=tariffs.find(x=>x[0]===Number(id));if(!t||t[0]===17)throw Error('Mimaki is vervallen. Kies plotten op de Colorado.');return {description:t[1],tariff:String(t[0]),qty:0,rate:t[2]};}
  const capacity={STUDIO:6.8,PRODUCTIE:6.8,MONTAGE:27.2};
  const cents=n=>Math.round((n+Number.EPSILON)*100)/100;
  function decimal(v){if(typeof v==='number')return Number.isFinite(v)?v:NaN;if(typeof v!=='string')return NaN;const text=v.trim();return /^\d+(?:[.,]\d+)?$/.test(text)?Number(text.replace(',','.')):NaN;}
  function decimalText(v){if(v===''||v===null||v===undefined)return '';const n=decimal(v);return Number.isFinite(n)?n.toLocaleString('nl-NL',{useGrouping:false,maximumFractionDigits:12}):String(v);}
  function number(v,label){const n=decimal(v);if(!Number.isFinite(n)||n<0)throw Error('Vul een geldig positief getal in bij '+label+' (bijvoorbeeld 0,4).');return n;}
  function orderCosts(total,route){if(typeof MasterData!=='undefined')return MasterData.orderCosts(total,route);if(total<=0)return 0;const tiers=route==='Drukwerk'?[[30,0],[100,15],[250,20],[500,30],[1000,46],[2500,70],[5000,110],[10000,180],[25000,300],[50000,475]]:[[50,15],[100,15],[250,25],[500,30],[1000,50],[2500,70],[5000,110],[10000,180],[25000,300],[50000,650]];return tiers.find(([limit])=>total<=limit)?.[1]??cents(total*.0075);}
  function factor(p){const tier=[[70,1],[85,1.03],[95,1.07],[105,1.12],[999,1.18]].find(([limit])=>p<limit);if(!tier)throw Error('Bezetting vanaf 999% valt buiten de aangeleverde factorstaffel.');return tier[1];}
  function calculate(d,route){if(d.articleBased&&typeof LineArticles!=='undefined')return LineArticles.calculate(d,route);if(d.interiorWrap&&typeof InteriorWrap!=='undefined')return InteriorWrap.calculate(d);if(d.workThirdParty&&typeof WorkThirdParty!=='undefined')return WorkThirdParty.calculate(d);if(d.compactSpray)return SprayCalculation.calculate(d);let base=0;const hours={},amounts={},errors=[];for(const l of d.lines){const qty=number(l.qty,'aantal / uren');let rate=number(l.rate,'eenheidsbedrag');let t=null;if(l.tariff!=='amount'){t=tariffs.find(x=>x[0]===Number(l.tariff));if(!t)throw Error('Onbekend uurtarief.');if(t[0]===17)throw Error('Mimaki is vervallen. Kies voor dit onderdeel plotten op de Colorado.');rate=t[2];}const amount=cents(qty*rate);base+=amount;if(t&&qty>0){if(!t[3])errors.push('Dynamische koppeling ontbreekt voor '+t[1]+'.');else {hours[t[3]]=(hours[t[3]]||0)+qty;amounts[t[3]]=(amounts[t[3]]||0)+amount;}}}
    base=cents(base);const costs=d.orderCosts?orderCosts(base,route):0;let surcharge=0;const loads=[];
    if(d.dynamic){if(route==='Drukwerk')errors.push('Dynamische opslag voor drukwerk is nog niet aangeleverd.');const days=number(d.days,'werkdagen');if(!Number.isInteger(days)||days<1)throw Error('Vul minimaal één hele werkdag in.');for(const code of Object.keys(hours)){if(!capacity[code]){errors.push('Capaciteitsinstelling ontbreekt voor '+code+'.');continue;}const planned=number(d.planned[code],'openstaande uren '+code);const available=cents(capacity[code]*days);const pct=Math.round((planned+hours[code])/available*1000)/10;const f=factor(pct);const add=cents(amounts[code]*(f-1));surcharge+=add;loads.push({code,planned,added:hours[code],available,pct,f,add});}}
    const advice=cents(base+costs+surcharge);const final=d.final===''?advice:number(d.final,'definitieve verkoopprijs');return {base,costs,surcharge:cents(surcharge),advice,final,loads,errors:d.dynamic?[...new Set(errors)]:[]};
  }
  function sunDefaults(d){
    const copy=structuredClone(d),remaining=[...copy.lines],first=[];
    for(const [key,label,ids] of [['dtp','DTP / opmaak',[1,27,28]],['prepress','Prepress',[2]],['snijden','Snijden',[18]],['pellen','Pellen',[26,4]],['werkplaats','Werkplaats (opspannen, spuiten, schoonmaken, inpakken)',[9]]]){
      const index=remaining.findIndex(l=>l.source==='sun-default-'+key||ids.includes(Number(l.tariff)));
      const l=index>=0?remaining.splice(index,1)[0]:workPart(ids[0]);
      l.source='sun-default-'+key;
      if(index<0)l.description=label;
      // Upgrade old zero defaults as well as newly created rows, once only.
      const untouched=!l.qtyEdited&&(!Number.isFinite(decimal(l.qty))||decimal(l.qty)===0);
      if(key==='prepress'&&(index<0||(!l.defaultVersion&&untouched)))l.qty=0.25;
      if(key==='pellen'&&(index<0||(!l.defaultVersion&&untouched))){l.autoFrom='sun-default-snijden';l.qty=first.find(x=>x.source==='sun-default-snijden')?.qty||0;}
      l.defaultVersion=2;
      first.push(l);
    }
    copy.lines=[...first,...remaining];return copy;
  }
  function sunRow(l,i){const t=tariffs.find(t=>t[0]===Number(l.tariff));const amount=decimal(l.qty)*(t?.[2]||0);return `<div class="sun-hours-row" data-line="${i}" data-source="${esc(l.source)}" data-auto-from="${esc(l.autoFrom||'')}" data-qty-edited="${l.qtyEdited?'true':'false'}" data-default-version="${l.defaultVersion||2}"><label for="sun-hours-${i}">${esc(l.description)}<small>${money(t?.[2]||0)} per uur</small></label><input data-part="description" type="hidden" value="${esc(l.description)}"><input data-part="tariff" type="hidden" value="${l.tariff}"><input data-part="rate" type="hidden" value="${esc(decimalText(l.rate))}"><span class="sun-hours-input"><input class="field" id="sun-hours-${i}" aria-label="Uren ${esc(l.description)}" data-part="qty" type="text" inputmode="decimal" data-decimal pattern="[0-9]+([,.][0-9]+)?" required value="${esc(decimalText(l.qty))}"><span>uur</span></span><strong data-line-total>${money(amount)}</strong></div>`;}
  function defaults(r){return {version:1,branch:r.type==='glasfolies'?'Glasfolies'+(r.glassApplication==='internal'?' — intern':r.glassApplication==='external'?' — extern':''):r.route==='Drukwerk'?'Drukwerk / print / afwerking':r.type==='zonwering'?'Zonwering bedrukken':r.type==='voertuigbelettering'||r.type==='wrap'?'Voertuigbelettering / wrap':'Stickers / borden / gebouwen',lines:[{description:'Materiaal en bewerkingen — verkoopbasis nog invullen',tariff:'amount',qty:1,rate:0}],orderCosts:true,dynamic:false,days:10,planned:{STUDIO:'',PRODUCTIE:'',MONTAGE:''},final:'',reviewed:false};}
  function row(l,i){if(l.source?.startsWith('sun-default-'))return sunRow(l,i);return `<fieldset class="calc-part" data-line="${i}" data-source="${esc(l.source||'')}" data-planning-extra-id="${esc(l.planningExtraId||'')}"><legend>Onderdeel ${i+1}</legend><label><span class="label">Omschrijving</span><input class="field" data-part="description" value="${esc(l.description)}" required maxlength="160"></label><label><span class="label">Bewerking / tarief</span><select class="field" data-part="tariff"><option value="amount">Bedrag per stuk (verkoopbasis)</option>${tariffs.filter(t=>(t[0]!==17||String(l.tariff)==='17')&&(typeof MasterData==='undefined'||MasterData.isActive('tariffs',t[0])||String(l.tariff)===String(t[0]))).map(t=>`<option value="${t[0]}" ${String(l.tariff)===String(t[0])?'selected':''}>${t[0]===17?'VERVALLEN — kies Colorado: ':''}${esc(t[1])} — ${money(t[2])}/uur</option>`).join('')}</select></label><div class="form-grid"><label><span class="label" data-unit-label>${l.tariff==='amount'?'Aantal':'Uren'}</span><input class="field" data-part="qty" type="text" inputmode="decimal" data-decimal pattern="[0-9]+([,.][0-9]+)?" required value="${esc(decimalText(l.qty))}"></label><label><span class="label" data-rate-label>${l.tariff==='amount'?'Verkoopbasis per stuk (€)':'Uurtarief (€)'}</span><input class="field" data-part="rate" type="text" inputmode="decimal" data-decimal pattern="[0-9]+([,.][0-9]+)?" required value="${esc(decimalText(l.rate))}" ${l.tariff!=='amount'?'disabled':''}></label></div><button class="textlink" type="button" data-calc-remove="${i}">Onderdeel verwijderen</button></fieldset>`;}
  function editor(r,d=r.calculation||defaults(r)){if(d.compactSpray)return SprayCalculation.editor(r);if(r.type==='zonwering')d=sunDefaults(d);return `<form id="calc-form" class="compact-calculation" data-route="${esc(r.route)}"><div class="box"><h3>Calculatie per orderregel</h3><p>Tarieven en orderkosten uit Access. Materiaalverbruik, machinetijden en externe inkoop worden voorlopig door jullie ingevuld.</p>${!r.calculation?'<div class="note">De eerdere voorbeeldprijs is niet overgenomen. Bouw deze regel opnieuw op met jullie verkoopbedragen en uren.</div>':''}<label><span class="label">Calculatieroute</span><select class="field" name="branch">${(r.route==='Drukwerk'?['Drukwerk / print / afwerking']:['Voertuigbelettering / wrap','Stickers / borden / gebouwen','Zonwering bedrukken']).map(x=>`<option ${x===d.branch?'selected':''}>${x}</option>`).join('')}</select></label><div class="calc-worktypes"><span class="label">Werksoort toevoegen</span><div class="actions">${[...new Set([...quick,...(typeof MasterData!=='undefined'?tariffs.filter(t=>MasterData.isCustom('tariffs',t[0])).map(t=>t[0]):[])])].filter(id=>typeof MasterData==='undefined'||MasterData.isActive('tariffs',id)).map(id=>`<button class="btn" type="button" data-calc-work="${id}">+ ${esc(tariffs.find(t=>t[0]===id)[1])}</button>`).join('')}</div><p>Elke bewerking krijgt een eigen onderdeel met uren × uurtarief. Reizen betreft reistijd; kilometers en overige reiskosten kun je als apart bedragonderdeel invoeren.</p></div>${r.type==='zonwering'?'<h3>Standaard werkzaamheden</h3><p>Vul de tijd in decimale uren in, bijvoorbeeld 0,25 voor 15 minuten. Prepress begint op 0,25 uur. Pellen volgt eerst de snijtijd; zelf aanpassen stopt die koppeling. Laat 0 staan als een onderdeel niet nodig is. Werkplaats omvat opspannen, spuiten, schoonmaken en inpakken.</p>':''}<div id="calc-parts">${d.lines.map(row).join('')}</div><button class="btn" type="button" data-calc-add data-add-action>+ Onderdeel toevoegen</button><label class="calc-check"><input type="checkbox" name="orderCosts" ${d.orderCosts?'checked':''}> Orderkosten toepassen (${r.route==='Drukwerk'?'drukwerkstaffel':'beletteringstaffel met bovengrenzen'})</label><label class="calc-check"><input type="checkbox" name="dynamic" ${d.dynamic?'checked':''}> Dynamische opslag berekenen</label><details ${d.dynamic?'open':''}><summary>Bezettingsgegevens voor dynamische opslag</summary><p>Handmatige invoer: openstaande geplande uren, exclusief deze orderregel. Deze regel wordt één keer toegevoegd. Nog geen verbinding met Access-planning. Prepress valt in de aangeleverde prijsberekening onder Studio.</p><label><span class="label">Aantal werkdagen in de prijshorizon (ma–vr)</span><input class="field" type="number" min="1" step="1" name="days" value="${d.days}"></label>${Object.keys(capacity).map(c=>`<label><span class="label">${c} · ${capacity[c].toLocaleString('nl-NL')} uur per werkdag · openstaande uren</span><input class="field" type="text" inputmode="decimal" data-decimal pattern="[0-9]+([,.][0-9]+)?" name="planned_${c}" value="${esc(decimalText(d.planned[c]))}"></label>`).join('')}<p>Niet gekoppelde bewerkingen en ontbrekende capaciteit blokkeren dynamische opslag. Zonder dynamische opslag zijn de gewone uurtarieven wel bruikbaar.</p></details><div id="calc-breakdown" aria-live="polite"></div><label><span class="label">Definitieve verkoopprijs excl. btw (€)</span><input class="field" name="final" type="text" inputmode="decimal" data-decimal pattern="[0-9]+([,.][0-9]+)?" value="${esc(decimalText(d.final))}" placeholder="Leeg = adviesprijs volgen"></label><p>Een ingevulde verkoopprijs blijft staan bij herberekenen.</p><label class="calc-check"><input type="checkbox" name="reviewed" ${d.reviewed?'checked':''}> Materialen, aantallen, uren, ontwerp/DTP, montage en eventuele externe kosten zijn volledig beoordeeld.</label></div><label class="label" for="calc-note">Toelichting voor de offerte</label><textarea class="field" id="calc-note" name="description" required>${esc(r.description)}</textarea><p>Wijzigen van een aangeboden calculatie maakt bij opslaan een nieuwe conceptversie.</p><div class="actions"><button class="btn" type="submit" name="intent" value="draft" data-save-action>Opslaan</button><button class="btn primary" type="submit" name="intent" value="ready" ${typeof CalculationNext==='undefined'?'':CalculationNext.attributes()} data-next-action>${typeof CalculationNext==='undefined'?'Naar offerte':CalculationNext.label()}</button></div></form>`;}
  function read(f){if(f.id==='spray-calc-form')return SprayCalculation.read(f);const v=n=>f.elements.namedItem(n);return {version:1,planningExtras:JSON.parse(v('planningExtras')?.value||'[]'),branch:v('branch').value,lines:[...f.querySelectorAll('[data-line]')].map(el=>({...Object.fromEntries([...el.querySelectorAll('[data-part]')].map(x=>[x.dataset.part,x.value])),...(el.dataset.source?{source:el.dataset.source}:{}),...(el.dataset.planningExtraId?{planningExtraId:el.dataset.planningExtraId}:{}),...(el.dataset.autoFrom?{autoFrom:el.dataset.autoFrom}:{}),qtyEdited:el.dataset.qtyEdited==='true',...(el.dataset.defaultVersion?{defaultVersion:Number(el.dataset.defaultVersion)}:{})})),orderCosts:v('orderCosts').checked,dynamic:v('dynamic').checked,days:v('days').value,planned:Object.fromEntries(Object.keys(capacity).map(c=>[c,v('planned_'+c).value])),final:v('final').value,reviewed:v('reviewed').checked};}
  function update(){const f=document.querySelector('#calc-form');if(!f)return;const out=document.querySelector('#calc-breakdown');try{const data=read(f);for(const [i,l] of data.lines.entries()){const cell=f.querySelector(`[data-line="${i}"] [data-line-total]`);if(cell){const t=tariffs.find(x=>x[0]===Number(l.tariff));const n=decimal(l.qty)*(t?.[2]||0);cell.textContent=Number.isFinite(n)?money(cents(n)):'—';}}const result=calculate(data,f.dataset.route);out.innerHTML=`${[['Verkoopbasis onderdelen',result.base],['Orderkosten',result.costs],['Dynamische opslag',result.surcharge],['Adviesprijs excl. btw',result.advice],['Definitieve verkoopprijs',result.final]].map(([n,v])=>`<div class="calc-line"><span>${n}</span><strong>${money(v)}</strong></div>`).join('')}${result.loads.map(x=>`<p>${x.code}: ${decimalText(x.planned)} + ${decimalText(x.added)} uur / ${decimalText(x.available)} beschikbaar = ${decimalText(x.pct)}% · factor ${decimalText(x.f)} · ${money(x.add)}</p>`).join('')}${result.errors.map(x=>`<p class="note">${esc(x)}</p>`).join('')}`;}catch(e){out.innerHTML=`<p class="note">${esc(e.message)}</p>`;}}
  return {unitScale,unitOptions,decimal,decimalText,tariffs,quick,workPart,sunDefaults,capacity,orderCosts,factor,calculate,defaults,editor,row,read,update,startSpray:()=>SprayCalculation.start()};
})();
document.addEventListener('input',e=>{const f=e.target.closest('#calc-form');if(!f)return;const line=e.target.closest('[data-line]');if(line&&e.target.dataset.part==='qty'){line.dataset.qtyEdited='true';if(line.dataset.source==='sun-default-pellen')line.dataset.autoFrom='';if(line.dataset.source==='sun-default-snijden'){const pel=f.querySelector('[data-source="sun-default-pellen"][data-auto-from="sun-default-snijden"] [data-part="qty"]');if(pel)pel.value=e.target.value;}}Calculation.update();});
// Format after entry, while accepting either separator during typing.
document.addEventListener('focusout',e=>{if(e.target.closest('#calc-form')&&e.target.matches('[data-decimal]')&&Number.isFinite(Calculation.decimal(e.target.value))){e.target.value=Calculation.decimalText(e.target.value);Calculation.update();}});
document.addEventListener('change',e=>{const f=e.target.closest('#calc-form');if(!f)return;if(e.target.matches('[data-part=tariff]')){const rate=e.target.closest('[data-line]').querySelector('[data-part=rate]');const t=Calculation.tariffs.find(x=>String(x[0])===e.target.value);rate.disabled=!!t;rate.value=Calculation.decimalText(t?t[2]:0);const part=e.target.closest('[data-line]');part.querySelector('[data-unit-label]').textContent=t?'Uren':'Aantal';part.querySelector('[data-rate-label]').textContent=t?'Uurtarief (€)':'Verkoopbasis per stuk (€)';}if(e.target.name==='dynamic'&&e.target.checked)f.querySelector('details').open=true;Calculation.update();});
document.addEventListener('click',e=>{const b=e.target.closest('[data-calc-add],[data-calc-remove],[data-calc-work]');if(!b)return;const f=b.closest('form'),d=Calculation.read(f);if(b.hasAttribute('data-calc-work'))d.lines.push(Calculation.workPart(b.dataset.calcWork));else if(b.hasAttribute('data-calc-add'))d.lines.push({description:'',tariff:'amount',qty:1,rate:0});else d.lines.splice(Number(b.dataset.calcRemove),1);f.querySelector('#calc-parts').innerHTML=d.lines.map(Calculation.row).join('');Calculation.update();});

// Compact spray/sunshade route, bundled with the calculation entry point.
// Shared optional design work inside a single line, used by short and customer calculations.
var LineDesign=(()=>{
 const choices=[['check','check aangeleverd bestand'],['info','opmaak obv info en teksten'],['logo','opmaak obv info, teksten en logo'],['intake','eerst intake, dan aanleveren en complete opmaak']];
 function defaults(){return {enabled:false,supply:'info',instruction:'volgens info',hours:0,extra:0,rate:typeof MasterData!=='undefined'?MasterData.rate(1,95):95,start:0};}
 function number(v,label){const n=Calculation.decimal(v);if(!Number.isFinite(n)||n<0)throw Error('Controleer '+label+' bij opmaak.');return n;}
 function result(d){const v={...defaults(),...d?.design};if(!v.enabled)return {sale:0,hours:0};if(!choices.some(([key])=>key===v.supply))throw Error('Kies de aanlevering bij opmaak.');const hours=number(v.hours,'opmaaktijd')+number(v.extra,'extra tijd'),sale=Math.round((hours*number(v.rate,'uurtarief')+number(v.start,'startkosten'))*100)/100;if(!Number.isFinite(sale))throw Error('Het opmaakbedrag is te groot.');return {sale,hours};}
 function editor(d){const v={...defaults(),...d.design};let amount='Controleer opmaak';try{amount=money(result(d).sale);}catch{}const input=(key,label,numeric=true)=>`<label><span class="label">${label}</span><input class="field" data-line-design-field="${key}" ${numeric?'inputmode="decimal"':''} value="${esc(v[key])}"></label>`;return `<section class="box" data-line-design><header class="workflow-subtotal-head"><h3>Opmaak</h3><strong data-line-design-total>${amount}</strong></header><label class="calc-check"><input type="checkbox" data-line-design-enabled ${v.enabled?'checked':''}> Ontwerp / opmaak toevoegen aan deze regel</label><div data-line-design-details ${v.enabled?'':'hidden'}><div class="form-grid"><label><span class="label">Aanlevering</span><select class="field" data-line-design-field="supply">${choices.map(([key,label])=>`<option value="${key}" ${v.supply===key?'selected':''}>${label}</option>`).join('')}</select></label>${input('instruction','Opmaakinstructie',false)}</div><div class="form-grid">${input('hours','Opmaaktijd (uur)')}${input('extra','Extra tijd (uur)')}${input('rate','Uurtarief (€)')}${input('start','Startkosten (€)')}</div></div></section>`;}
 function read(f,d){d.design={...defaults(),...d.design};const toggle=f.querySelector('[data-line-design-enabled]');if(typeof toggle?.checked==='boolean')d.design.enabled=toggle.checked;for(const e of f.querySelectorAll('[data-line-design-field]'))d.design[e.dataset.lineDesignField]=e.value;return d;}
 function update(f,d){const details=f.querySelector('[data-line-design-details]'),out=f.querySelector('[data-line-design-total]');if(details)details.hidden=!d.design?.enabled;if(out)try{out.textContent=money(result(d).sale);}catch{out.textContent='Controleer opmaak';}}
 return {defaults,result,editor,read,update};
})();

var SprayCalculation=(()=>{
 let state=null,previousPrice=null;
 const round=n=>Math.round((n+Number.EPSILON)*100)/100,dec=v=>Calculation.decimalText(v??'');
 const rate=(id,fallback)=>typeof MasterData!=='undefined'?MasterData.rate(id,fallback):fallback;
 const num=(v,label)=>{const n=Calculation.decimal(v);if(!Number.isFinite(n)||n<0)throw Error('Controleer '+label+'.');return n;};
 const operations=[
  {key:'cut',label:'Snijden spuitfolie (Summa S2 140)',tariff:18,plan:'cut'},
  {key:'peel',label:'Pellen',tariff:4,plan:'pel',fallback:80},
  {key:'setup',label:'Opspannen / afwerken',tariff:9,plan:'workshop',fallback:85,minimum:1},
  {key:'spray',label:'Spuiten',tariff:9,plan:'spray',fallback:85,minimum:.5},
  {key:'extra',label:'Extra werk',tariff:9,plan:'workshop',fallback:85}
 ];
 const accessLayout=d=>d.version===2;
 function productionDefaults(){
  const summa=AccessCatalog.machines.find(m=>m.id===3);
  const summaRate=typeof MasterData==='undefined'?summa?.rate:MasterData.machineRate(3,summa?.rate);
  return Object.fromEntries(operations.map(({key,tariff,fallback})=>[key,{time:0,
   rate:key==='cut'?(summaRate??rate(18,88)):rate(tariff,fallback),
   start:key==='cut'?(summa?.start??0):0}]));
 }
 function workResult(time,work,label,minimum=0){
  const hours=num(time,label+' uren'),hourRate=num(work.rate,label+' uurtarief'),start=num(work.start??0,label+' startkosten');
  const billed=hours?Math.max(hours,minimum):0;
  return {hours,billed,rate:hourRate,start:hours?start:0,sale:round(billed*hourRate+(hours?start:0))};
 }
 function productionWork(d){
  return operations.map(operation=>({...operation,...d.work[operation.key]}));
 }
 function extraMaterial(d){
  const ink=num(d.extraMaterial.purchase,'extra materiaalinkoop');
  return {ink,sale:round(ink*(1+num(d.extraMaterial.markup,'opslag extra materialen')/100))};
 }
 const cloth=()=>({qty:1,width:'',height:'',imageWidth:'',imageHeight:'',unit:'cm',clothColor:'',colorInfo:'',colors:1});
 const color=(access=false)=>access?{ral:'',paintId:'',paintLiters:0,paintPrice:'',paintMarkup:35}:
  {ral:'',stretchTime:0,stretchRate:rate(9,85),sprayTime:0,sprayRate:rate(8,85),finishTime:0,finishRate:rate(21,85),paintLiters:0,paintPrice:'',paintMarkup:40};
 const material=()=>({ref:'',name:'',meters:0,price:'',markup:40});
 const supplies=[['check','check aangeleverd bestand'],['info','opmaak obv info en teksten'],['logo','opmaak obv info, teksten en logo'],['intake','eerst intake, dan aanleveren en complete opmaak']];
 const areaPrice=m=>Number.isFinite(m?.price)&&m.width>0?m.price/(m.width/100):'';
 function areaMaterial(m,fallback=''){
  return {ref:m?.ref||'',name:m?.name||fallback,area:0,price:areaPrice(m),markup:m?.markup??40};
 }
 function defaults(r){
  if(r.calculation?.compactSpray)return structuredClone(r.calculation);
  return {version:2,compactSpray:true,branch:'Spuiten / zonwering',subject:r.subject||'Spuiten / zonwering',product:'',other:'',
   design:{supply:'info',instruction:'volgens info',time:0,extra:0,rate:rate(1,95),start:0},
   prepress:{time:.30,rate:rate(2,95),start:0},work:productionDefaults(),cloths:[cloth()],
   materials:{spray:areaMaterial(),cover:areaMaterial(AccessCatalog.materials.find(x=>x.ref==='price:6818'),'Maskeerpapier')},
   colors:[color(true)],colorSlots:1,extraMaterial:{purchase:0,markup:45},
   shipping:{enabled:false,purchase:0,markup:40},orderCosts:true,final:'',reviewed:false,extra:0,lines:[],instruction:'',description:r.description||''};
 }
 function articleDefaults(description,previous){
  if(previous?.compactSpray)return {...structuredClone(previous),article:true,orderCosts:false};
  const d=defaults({subject:description});
  Object.assign(d,{article:true,product:'anders',subject:description,orderCosts:false,instruction:previous?.memo||''});
  if(previous){
   d.prepress.time=0;
   d.work.spray.time=previous.hours??0;
   d.work.spray.rate=previous.rate??d.work.spray.rate;
  }
  return d;
 }
 function colorCount(d){return Math.max(d.colorSlots||1,...d.cloths.map((r,i)=>{const n=num(r.colors,'het aantal kleuren bij doek '+(i+1));if(!Number.isSafeInteger(n)||n<1||n>32)throw Error('Vul 1 t/m 32 kleuren in bij doek '+(i+1)+'.');return n;}));}
 function ensureColors(d){let count=1;try{count=colorCount(d);}catch{}while(d.colors.length<count)d.colors.push(color(accessLayout(d)));return count;}
 function materialResult(m,title){
  const area=Object.hasOwn(m,'area'),unit=area?'m²':'m';
  const measure=num(m[area?'area':'meters'],title+' '+(area?'oppervlakte':'lengte'));
  const quantity=area?measure:Math.ceil(measure-1e-9);
  const used=area?{area:quantity}:{meters:quantity};
  if(!quantity)return {...used,ink:0,sale:0};
  if(title==='Spuitfolie'&&!AccessCatalog.materials.some(x=>x.ref===m.ref&&x.kind==='spuitfolie'))throw Error('Kies spuitfolie uit de prijslijst.');
  if(m.price===''||m.price==null)throw Error('Vul de inkoopprijs van '+title.toLowerCase()+' in.');
  const ink=round(quantity*num(m.price,title+' inkoop /'+unit));
  return {...used,ink,sale:round(ink*(1+num(m.markup,title+' opslag')/100))};
 }
 function designResult(d){
  const time=num(d.design.time,'opmaaktijd')+num(d.design.extra,'extra opmaaktijd');
  const result=workResult(time,d.design,'Opmaak');
  if(!accessLayout(d)&&!time)result.sale=round(num(d.design.start,'startkosten'));
  return result;
 }
 function paintResult(c,i){
  const liters=num(c.paintLiters,'liters verf bij kleur '+(i+1));
  if(!liters)return {ink:0,paint:0};
  if(c.paintPrice===''||c.paintPrice==null)throw Error('Vul de verfprijs per liter in bij kleur '+(i+1)+'.');
  const ink=round(liters*num(c.paintPrice,'verfprijs'));
  return {ink,paint:round(ink*(1+num(c.paintMarkup,'verfopslag')/100))};
 }
 const colorOperations=[['stretchTime','stretchRate','9','Opspannen'],['sprayTime','sprayRate','8','Spuiten'],['finishTime','finishRate','21','Afwerken']];
 function colorResult(c,i,access){
  const {paint,ink}=paintResult(c,i);
  if(access)return {paint,ink,total:paint};
  const [stretch,spray,finish]=colorOperations.map(([time,rate,,label])=>round(num(c[time],label+' uren')*num(c[rate],label+' uurtarief')));
  return {stretch,spray,finish,paint,ink,total:round(stretch+spray+finish+paint)};
 }
 function calculate(d){if(!['volant','doek','anders'].includes(d.product))throw Error('Kies volant, zonweringdoek of anders.');if(d.product==='anders'&&!d.article&&!String(d.other||'').trim())throw Error('Geef aan wat je wilt laten spuiten.');const maxLength=d.article?160:100;
 if(!String(d.subject||'').trim()||d.subject.length>maxLength)throw Error('Vul een omschrijving in (maximaal '+maxLength+' tekens).');if(!d.cloths?.length)throw Error('Voeg minimaal één doekregel toe.');const rows=d.cloths.map((r,i)=>{const qty=num(r.qty,'het aantal bij doek '+(i+1));
  if(!Number.isSafeInteger(qty)||qty<1)throw Error('Vul een positief geheel aantal in bij doek '+(i+1)+'.');
  if(accessLayout(d)&&d.product==='anders'&&[r.width,r.height,r.imageWidth,r.imageHeight].every(value=>String(value??'').trim()===''))return {qty};
  const scale=Calculation.unitScale(r.unit),width=num(r.width,'de doekbreedte')*scale,height=num(r.height,'de doekhoogte')*scale,imageWidth=num(r.imageWidth,'de beeldbreedte')*scale,imageHeight=num(r.imageHeight,'de beeldhoogte')*scale;if(Math.min(width,height,imageWidth,imageHeight)<=0)throw Error('Vul doekmaat en beeldmaat in bij doek '+(i+1)+'.');if(imageWidth>width||imageHeight>height)throw Error('De beeldmaat is groter dan de doekmaat bij doek '+(i+1)+'.');return {qty,width,height,imageWidth,imageHeight};}),count=colorCount(d);if(d.colors.length<count)throw Error('Vul de gegevens voor alle kleuren in.');if(!supplies.some(([key])=>key===d.design.supply))throw Error('Kies de aanlevering voor opmaak.');const access=accessLayout(d);
  const designWork=designResult(d),prepressWork=workResult(d.prepress.time,d.prepress,'Prepress');
  const design=designWork.sale,prepress=prepressWork.sale;
  const sprayFoil=materialResult(d.materials.spray,'Spuitfolie');
  const coverFoil=materialResult(d.materials.cover,access?'Maskeerpapier':'Afdekfolie');
  const work=access?productionWork(d).map(step=>({...step,...workResult(step.time,step,step.label,step.minimum)})):[];
  const colors=d.colors.slice(0,count).map((c,i)=>colorResult(c,i,access));
  const additional=access?extraMaterial(d):{ink:0,sale:0};
  const shippingInk=d.shipping.enabled?num(d.shipping.purchase,'inkoop verzending'):0;
  const shipping=d.shipping.enabled?round(shippingInk*(1+num(d.shipping.markup,'opslag verzending')/100)):0;
  const extra=num(d.extra||0,'aanvullende kosten');
  const planningExtra=round((d.planningExtras||[]).reduce((sum,x)=>sum+num(x.hours,'extra uren')*num(x.rate,'extra uurtarief'),0));
  const base=round(design+prepress+work.reduce((sum,step)=>sum+step.sale,0)+sprayFoil.sale+coverFoil.sale+
   colors.reduce((sum,c)=>sum+c.total,0)+additional.sale+shipping+extra+planningExtra);
  const costs=d.orderCosts?Calculation.orderCosts(base,'Belettering'):0,advice=round(base+costs);
  const final=d.final===''||d.final==null?advice:num(d.final,'definitieve verkoopprijs');
  if(!Number.isFinite(final)||!Number.isFinite(base))throw Error('Het bedrag is te groot.');
  const workLine=(description,tariff,step)=>({description,tariff:String(tariff),qty:step.hours,rate:step.rate});
  const lines=[workLine('Opmaak',1,designWork),workLine('Prepress',2,prepressWork),...work.map(step=>workLine(step.label,step.tariff,step))];
  if(!access)for(const [i,c] of d.colors.slice(0,count).entries()){
   for(const [time,rate,tariff,name] of colorOperations)lines.push(workLine(name+' kleur '+(i+1)+' '+(c.ral||''),tariff,{hours:num(c[time],time),rate:num(c[rate],rate)}));
  }
  const machineHours=work.find(step=>step.key==='cut')?.hours??0;
  const workHours=round(designWork.hours+prepressWork.hours+work.filter(step=>step.key!=='cut').reduce((sum,step)=>sum+step.hours,0));
  const materialInk=round(sprayFoil.ink+coverFoil.ink+colors.reduce((sum,c)=>sum+c.ink,0)+additional.ink);
  return {rows,qty:rows.reduce((n,r)=>n+r.qty,0),count,design,prepress,sprayFoil,coverFoil,colors,work,machineHours,workHours,additional,materialInk,
   shippingInk,shipping,ink:round(materialInk+shippingInk),base,costs,advice,final,lines,errors:[],loads:[],surcharge:0};
 }
 const field=(scope,key,title,value,numeric=true,attrs='')=>`<label><span class="label">${title}</span><input class="field" data-sp-${scope}="${key}" value="${esc(numeric?dec(value):value)}" ${numeric?'inputmode="decimal"':''} ${attrs}></label>`;
 const select=(scope,key,title,options,value)=>`<label><span class="label">${title}</span><select class="field" data-sp-${scope}="${key}">${options.map(([key,text])=>`<option value="${esc(key)}" ${key===value?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`;
 function materialEditor(m,key,title){const area=Object.hasOwn(m,'area');return `<section class="spray-material" data-sp-material="${key}"><strong>${title}</strong>${key==='spray'?select('material-field','ref','Spuitfolie', [['','Kies spuitfolie'],...AccessCatalog.materials.filter(m=>m.kind==='spuitfolie'&&(typeof MasterData==='undefined'||MasterData.isActive('foils',m.ref))).map(m=>[m.ref,m.name+' · '+m.width+' cm'])],m.ref):select('material-field','ref','Afdekfolie / maskeerpapier',[['','Ander afdekmateriaal (handmatig)'],...AccessCatalog.materials.filter(x=>x.kind==='maskeerpapier'&&(typeof MasterData==='undefined'||MasterData.isActive('foils',x.ref))).map(x=>[x.ref,x.name+' · '+x.supplier])],m.ref||'')+field('material-field','name','Omschrijving',m.name,false)}<div class="sp-prices">${area?field('material-field','area','Oppervlakte (m²)',m.area):field('material-field','meters','Lengte (m)',m.meters)}${field('material-field','price',area?'Inkoop /m² (€)':'Inkoop /m (€)',m.price)}${field('material-field','markup','Opslag (%)',m.markup)}<label><span class="label">Verkoop (€)</span><output class="field" data-sp-material-sale>—</output></label></div></section>`;}
 function productionEditor(d){
  return `<section class="box"><h3>Werkzaamheden spuitwerk</h3>
   <div class="table-scroll"><table class="sp-production-table"><thead><tr>
    <th scope="col">Bewerking</th><th scope="col">Uren</th><th scope="col">€/uur</th><th scope="col">Start (€)</th><th scope="col" class="money">Verkoop</th>
   </tr></thead><tbody>${productionWork(d).map(step=>`<tr data-sp-operation="${step.key}">
    <th scope="row">${step.label}${step.minimum?`<small class="subtext">Min. ${dec(step.minimum)} uur in de prijs</small>`:''}</th>
    ${[['time','Uren'],['rate','Uurtarief'],['start','Startkosten']].map(([key,title])=>`<td>
     <input class="field" data-sp-operation-field="${key}" aria-label="${title} ${step.label}" inputmode="decimal" value="${esc(dec(step[key]))}"${key==='time'?'':' tabindex="-1"'}>
    </td>`).join('')}<td class="money" data-sp-operation-sale>—</td>
   </tr>`).join('')}</tbody></table></div></section>`;
 }
 function extraMaterialEditor(d){
  return `<section class="spray-material"><strong>Extra materialen</strong><div class="sp-prices">
   ${field('extra-material','purchase','Inkoop (€)',d.extraMaterial.purchase)}
   ${field('extra-material','markup','Opslag (%)',d.extraMaterial.markup)}
   <label><span class="label">Verkoop (€)</span><output class="field" data-sp-extra-material-sale>—</output></label>
  </div></section>`;
 }
 function colorEditor(c,i,access){
  return `<article class="sp-color" data-sp-color="${i}"><header class="workflow-subtotal-head"><strong>Kleur ${i+1}</strong><strong data-sp-color-sale>—</strong></header>${field('color-field','ral','RAL / kleurindicatie',c.ral,false,'placeholder="Bijvoorbeeld RAL 9010 / wit"')}${access?`<div class="sp-grid">${select('color-field','paintId','Soort verf',[['','Handmatig / geen verf'],...AccessCatalog.paint.map(row=>[String(row.id),row.type])],c.paintId)}${field('color-field','paintLiters','Aantal liters',c.paintLiters)}${field('color-field','paintPrice','Inkoop /liter (€)',c.paintPrice)}${field('color-field','paintMarkup','Opslag (%)',c.paintMarkup)}</div>`:`<div class="sp-work-grid"><strong>Bewerking</strong><strong>Uren</strong><strong>Uurtarief (€)</strong>${[['stretch','Opspannen'],['spray','Spuiten'],['finish','Afwerken']].map(([key,label])=>`<span>${label}</span>${field('color-field',key+'Time',label+' (uur)',c[key+'Time'])}${field('color-field',key+'Rate',label+' tarief (€)',c[key+'Rate'])}`).join('')}</div><details><summary>Verfinkoop (optioneel)</summary><div class="sp-grid">${field('color-field','paintLiters','Aantal liters',c.paintLiters)}${field('color-field','paintPrice','Inkoop /liter (€)',c.paintPrice)}${field('color-field','paintMarkup','Opslag (%)',c.paintMarkup)}</div></details>`}</article>`;
 }
 function contents(d){const count=ensureColors(d),access=accessLayout(d);return `<section class="box"><div class="sp-grid">${select('global','product','Artikelsoort',[['','Kies artikelsoort'],['volant','Volant'],['doek','Zonweringdoek'],['anders','Anders']],d.product)}${d.product==='anders'&&!d.article?field('global','other','Wat wil je laten spuiten?',d.other,false):''}${field('global','subject',d.article?'Artikelomschrijving':'Korte omschrijving',d.subject,false,d.article?'maxlength="160"':'maxlength="100"')}</div></section><section class="box"><header class="workflow-subtotal-head"><h3>Opmaak</h3><strong data-sp-design-total>—</strong></header><div class="sp-design-first">${select('design','supply','Aanlevering',supplies,d.design.supply)}${field('design','instruction','Opmaakinstructie',d.design.instruction,false)}</div><div class="sp-grid">${field('design','time','Opmaaktijd (uur)',d.design.time)}${field('design','extra','Extra tijd (uur)',d.design.extra)}${field('design','rate','Uurtarief (€)',d.design.rate)}${field('design','start','Startkosten (€)',d.design.start)}</div></section><section class="box"><header class="workflow-subtotal-head"><h3>Prepress</h3><strong data-sp-prepress-total>—</strong></header><div class="sp-grid">${field('prepress','time','Prepress (uur)',d.prepress.time)}${field('prepress','rate','Uurtarief (€)',d.prepress.rate)}${access?field('prepress','start','Startkosten (€)',d.prepress.start):''}</div></section><section class="box"><h3>${d.article&&d.product==='anders'?'Aantal en formaat':'Doekinfo'}</h3><div data-sp-cloths>${d.cloths.map((r,i)=>`<article class="sp-cloth" data-sp-cloth="${i}"><strong>${i+1}.</strong><div class="sp-cloth-fields">${field('cloth-field','qty','Aantal',r.qty)}${field('cloth-field','width','Doekbreedte',r.width)}${field('cloth-field','height','Doekhoogte',r.height)}${field('cloth-field','imageWidth','Beeldbreedte',r.imageWidth)}${field('cloth-field','imageHeight','Beeldhoogte',r.imageHeight)}${select('cloth-field','unit','Eenheid',[['cm','cm'],['mm','mm'],['m','m']],r.unit)}${field('cloth-field','clothColor','Doekkleur',r.clothColor,false)}${field('cloth-field','colors','Aantal kleuren',r.colors)}${field('cloth-field','colorInfo','Kleur(en)',r.colorInfo||'',false)}</div><button class="textlink" type="button" data-sp-remove="${i}" ${d.cloths.length===1?'hidden':''}>Verwijderen</button></article>`).join('')}</div><button class="btn small" type="button" data-sp-add data-add-action>+ Doek / formaat toevoegen</button></section>${access?productionEditor(d):''}<section class="box"><h3>Materialen</h3><p class="subtext">${access?'Vul het totale verbruik in m² in. Bij maskeerpapier telt ook het afgedekte deel buiten het beeld mee.':'Vul het totale verbruik voor deze calculatie in. Folie wordt naar boven op hele meters afgerond.'}</p>${materialEditor(d.materials.spray,'spray','Spuitfolie')}${materialEditor(d.materials.cover,'cover',access?'Maskeerpapier':'Afdekfolie')}${access?extraMaterialEditor(d):''}</section><section class="box"><h3>${access?'Verf per kleur':'Spuitwerk per kleur'}</h3>${access?'':'<p class="subtext">De tijden gelden voor alle doeken samen, per kleur. Ze worden niet met het aantal doeken vermenigvuldigd.</p>'}${d.colors.slice(0,count).map((c,i)=>colorEditor(c,i,access)).join('')}<div class="actions"><button type="button" class="btn small" data-sp-color-add data-add-action>+ Kleur toevoegen</button><button type="button" class="textlink" data-sp-color-remove>Laatste kleur verwijderen</button></div></section><section class="box"><h3>Verzendkosten (optioneel)</h3><label class="calc-check"><input type="checkbox" data-sp-shipping-enabled ${d.shipping.enabled?'checked':''}> Verzendkosten meenemen</label><div class="sp-grid" data-sp-shipping-fields ${d.shipping.enabled?'':'hidden'}>${field('shipping','purchase','Inkoop (€)',d.shipping.purchase)}${field('shipping','markup','Opslag (%)',d.shipping.markup)}<label><span class="label">Verkoop (€)</span><output class="field" data-sp-shipping-sale>—</output></label></div></section><details class="box"><summary>${access?'Materialen, kleurnummers en opmerkingen':'Interne info / instructie'}</summary><textarea class="field" data-sp-global="instruction">${esc(d.instruction||'')}</textarea></details><section class="box"><div class="note" data-sp-total aria-live="polite"></div><p class="note" data-sp-error hidden role="alert"></p><div class="sp-grid">${field('global','extra','Aanvullende verkoopkosten (€)',d.extra)}${field('global','final','Definitieve verkoopprijs (€), leeg = advies',d.final)}</div>${d.article?'':`<div class="cut-inline-controls"><label class="calc-check"><input type="checkbox" data-sp-check="orderCosts" ${d.orderCosts?'checked':''}> Orderkosten toepassen</label><label class="calc-check"><input type="checkbox" data-sp-check="reviewed" ${d.reviewed?'checked':''}> Calculatie gecontroleerd</label></div>`}<textarea name="description" hidden>${esc(d.description||'')}</textarea><div class="actions">${d.article?`
 <button type="submit" class="btn primary" data-save-action>Artikel opslaan</button>
 <button type="submit" class="btn" value="save-and-add" data-save-action>Opslaan en spuitartikel toevoegen</button>`:`
 <button type="submit" class="btn" value="draft" formnovalidate data-save-action>Opslaan</button>
 <button type="submit" class="btn primary" value="ready" ${typeof CalculationNext==='undefined'?'':CalculationNext.attributes()} data-next-action>${typeof CalculationNext==='undefined'?'Naar offerte':CalculationNext.label()}</button>`}</div></section>`;}
 function editor(r,{articleLine='',articleId='',existing=false,editable=true}={}){
  state=defaults(r);
  previousPrice=r.calculationResult?.final??null;
  const articleAttributes=articleLine?`data-spray-article-line="${esc(articleLine)}" data-spray-article-id="${esc(articleId)}"`:'';
  const content=contents(state);
  return `<form id="spray-calc-form" class="compact-calculation compact-spray" data-spray-calculation ${articleAttributes} novalidate>
   ${articleLine?`<fieldset class="ordered-calculation" data-sp-inputs ${editable?'':'disabled'}>${content}</fieldset>`:content}
   ${articleLine?`<div class="actions">
    ${editable&&existing?`<button type="button" class="btn small" data-line-article-delete="${esc(articleId)}" data-line-article-line="${esc(articleLine)}">Verwijderen</button>`:''}
    <button type="button" class="btn" data-line-article-return="${esc(articleLine)}">Terug naar orderregel</button>
   </div>`:''}
  </form>`;
 }
 function description(d){const name=d.product==='anders'?(d.article?d.subject:d.other):d.product==='volant'?'volant':'zonweringdoek';let count=1;try{count=colorCount(d);}catch{}return d.cloths.map(r=>r.qty+' × '+name+(r.width&&r.height?' · doek '+r.width+' × '+r.height+' '+r.unit:'')+(r.imageWidth&&r.imageHeight?' · beeld '+r.imageWidth+' × '+r.imageHeight+' '+r.unit:'')+(r.clothColor?' · '+r.clothColor:'')+' · '+r.colors+' kleur(en)'+(r.colorInfo?' · '+r.colorInfo:'')).join('\n')+'\nKleurindicatie: '+d.colors.slice(0,count).map((c,i)=>'kleur '+(i+1)+': '+(c.ral||'nog te bepalen')).join('; ')+(d.shipping.enabled?'\nInclusief verzending':'');}
 function read(f){const d=structuredClone(state);for(const e of f.querySelectorAll('[data-sp-global]'))d[e.dataset.spGlobal]=e.value;for(const e of f.querySelectorAll('[data-sp-design]'))d.design[e.dataset.spDesign]=e.value;for(const e of f.querySelectorAll('[data-sp-prepress]'))d.prepress[e.dataset.spPrepress]=e.value;for(const el of f.querySelectorAll('[data-sp-operation]'))for(const e of el.querySelectorAll('[data-sp-operation-field]'))d.work[el.dataset.spOperation][e.dataset.spOperationField]=e.value;for(const e of f.querySelectorAll('[data-sp-extra-material]'))d.extraMaterial[e.dataset.spExtraMaterial]=e.value;for(const el of f.querySelectorAll('[data-sp-cloth]'))for(const e of el.querySelectorAll('[data-sp-cloth-field]'))d.cloths[Number(el.dataset.spCloth)][e.dataset.spClothField]=e.value;for(const el of f.querySelectorAll('[data-sp-material]'))for(const e of el.querySelectorAll('[data-sp-material-field]'))d.materials[el.dataset.spMaterial][e.dataset.spMaterialField]=e.value;for(const el of f.querySelectorAll('[data-sp-color]'))for(const e of el.querySelectorAll('[data-sp-color-field]'))d.colors[Number(el.dataset.spColor)][e.dataset.spColorField]=e.value;for(const e of f.querySelectorAll('[data-sp-shipping]'))d.shipping[e.dataset.spShipping]=e.value;for(const e of f.querySelectorAll('[data-sp-check]'))d[e.dataset.spCheck]=e.checked;d.shipping.enabled=f.querySelector('[data-sp-shipping-enabled]').checked;ensureColors(d);d.description=description(d);try{d.lines=calculate(d).lines;}catch{d.lines=[];}return d;}
 function applyRecord(r,d){r.subject=d.subject.trim();r.qty=d.cloths.reduce((n,c)=>n+(Calculation.decimal(c.qty)||0),0)||1;r.format=d.cloths.filter(c=>c.width&&c.height).map(c=>c.width+' × '+c.height+' '+c.unit).join('; ');r.material=[...new Set(d.cloths.map(c=>c.clothColor).filter(Boolean))].join('; ');}
 function update(){
  const f=document.querySelector('#spray-calc-form[data-spray-calculation]');if(!f)return;
  state=read(f);
  const d=state,error=f.querySelector('[data-sp-error]'),access=accessLayout(d);
  f.querySelector('[data-sp-shipping-fields]').hidden=!d.shipping.enabled;
  const showAmount=(node,value)=>{
   if(!node)return;
   try{node.textContent=money(value());}catch{node.textContent='—';}
  };
  showAmount(f.querySelector('[data-sp-design-total]'),()=>designResult(d).sale);
  showAmount(f.querySelector('[data-sp-prepress-total]'),()=>workResult(d.prepress.time,d.prepress,'Prepress').sale);
  if(access){
   for(const step of productionWork(d)){
    const output=f.querySelector('[data-sp-operation="'+step.key+'"] [data-sp-operation-sale]');
    showAmount(output,()=>workResult(step.time,step,step.label,step.minimum).sale);
   }
   showAmount(f.querySelector('[data-sp-extra-material-sale]'),()=>extraMaterial(d).sale);
  }
  for(const el of f.querySelectorAll('[data-sp-material]')){
   const key=el.dataset.spMaterial,title=key==='spray'?'Spuitfolie':access?'Maskeerpapier':'Afdekfolie';
   showAmount(el.querySelector('[data-sp-material-sale]'),()=>materialResult(d.materials[key],title).sale);
  }
  for(const el of f.querySelectorAll('[data-sp-color]')){
   const i=Number(el.dataset.spColor);
   showAmount(el.querySelector('[data-sp-color-sale]'),()=>colorResult(d.colors[i],i,access).total);
  }
  const total=f.querySelector('[data-sp-total]');
  try{
   const x=calculate(d);
   const amounts=d.article?[['Gecalculeerd excl. btw',x.advice]]:
    [['Artikelen subtotaal',x.base],['Orderkosten',x.costs],['Adviesprijs excl. btw',x.advice]];
   if(access&&previousPrice!==null)amounts.push(['Vorige opgeslagen prijs',previousPrice]);
   amounts.push([d.article?'Verkoopprijs artikel':'Definitieve verkoopprijs',x.final]);
   const rows=access?[
    ['Machine-uren',dec(x.machineHours)],['Werkuren',dec(x.workHours)],['Inkoop materiaal',money(x.materialInk)]
   ]:[['Inkoop totaal',money(x.ink)]];
   total.innerHTML=[...rows,...amounts.map(([label,value])=>[label,money(value)])]
    .map(([label,value])=>`<div class="calc-line"><span>${label}</span><strong>${value}</strong></div>`).join('');
   f.querySelector('[data-sp-shipping-sale]').textContent=money(x.shipping);
   error.hidden=true;
  }catch(e){error.hidden=false;error.textContent=e.message;total.textContent='Calculatie nog onvolledig.';}
  f.querySelector('[name=description]').value=d.description;
 }
 function refresh(f){
  const area=f.querySelector('[data-sp-inputs]');
  if(area)area.innerHTML=contents(state);
  else f.innerHTML=contents(state);
  update();
 }
 function start(){if(clientMode)return false;if(!Dossiers.context())Dossiers.startStandalone();const context=Dossiers.context();if(!context)return false;const date=new Date().toISOString().slice(0,10),r={id:'A-'+crypto.randomUUID(),type:'anders',route:'Belettering',subject:'Spuiten / zonwering',client:context.client,customerNumber:context.customerNumber,qty:1,format:'',material:'',description:'',date,due:'In overleg',dueISO:'',status:'calc',version:1,history:['Spuitcalculatie gestart · '+DateFields.show(date)],files:[],po:context.po||'',materialCost:0,production:0,hours:0,rate:85,margin:30};Dossiers.attach(r,context.id);r.calculation=defaults(r);r.calculationResult=null;db.requests.unshift(r);if(save()===false){db.requests=db.requests.filter(x=>x.id!==r.id);throw Error('De calculatie kon niet worden gestart.');}Dossiers.consume();view=r.standalonePurpose?'Calculaties':'Aanvragen';render();openDetail(r.id,'calculatie',true);return r;}
 document.addEventListener('input',e=>{const f=e.target.closest?.('[data-spray-calculation]');if(!f)return;if(e.target.dataset.spCheck==='reviewed'){update();return;}const reviewed=f.querySelector('[data-sp-check="reviewed"]');if(reviewed)reviewed.checked=false;update();});
 document.addEventListener('change',e=>{
  const f=e.target.closest?.('[data-spray-calculation]');
  if(!f)return;
  if(e.target.dataset.spOperationField==='time'&&e.target.closest('[data-sp-operation]')?.dataset.spOperation==='cut'){
   const peelTime=f.querySelector('[data-sp-operation="peel"] [data-sp-operation-field="time"]');
   if(peelTime&&Calculation.decimal(peelTime.value)===0&&Calculation.decimal(e.target.value)>0)
    peelTime.value=e.target.value;
  }
  state=read(f);if(e.target.dataset.spCheck==='reviewed'){update();return;}state.reviewed=false;if(e.target.dataset.spMaterialField==='ref'){const key=e.target.closest('[data-sp-material]').dataset.spMaterial,kind=key==='spray'?'spuitfolie':'maskeerpapier',m=AccessCatalog.materials.find(m=>m.kind===kind&&m.ref===e.target.value);const fallback=key==='cover'?(accessLayout(state)?'Maskeerpapier':'Afdekfolie'):'';
 Object.assign(state.materials[key],{ref:m?.ref||'',name:m?.name||fallback,price:accessLayout(state)?areaPrice(m):m?.price??'',markup:m?.markup??40});refresh(f);return;}if(e.target.dataset.spColorField==='paintId'){
  const c=state.colors[Number(e.target.closest('[data-sp-color]').dataset.spColor)];
  const paint=AccessCatalog.paint.find(row=>String(row.id)===c.paintId);
  if(paint){
   c.paintPrice=paint.literPrice??'';
   if(Calculation.decimal(c.paintLiters)===0)c.paintLiters=1;
  }
  refresh(f);return;
 }if(e.target.dataset.spGlobal==='product'||e.target.dataset.spClothField==='colors'){refresh(f);return;}const reviewed=f.querySelector('[data-sp-check="reviewed"]');if(reviewed)reviewed.checked=false;update();});
 document.addEventListener('click',e=>{const button=e.target.closest?.('[data-sp-add],[data-sp-remove],[data-sp-color-add],[data-sp-color-remove]');if(!button)return;const f=button.closest('[data-spray-calculation]');if(!f)return;state=read(f);state.reviewed=false;if(button.hasAttribute('data-sp-color-add')){const n=colorCount(state);if(n>=32){toast('Maximaal 32 kleuren.');return;}state.colorSlots=n+1;ensureColors(state);}else if(button.hasAttribute('data-sp-color-remove')){const required=Math.max(1,...state.cloths.map(r=>Number(Calculation.decimal(r.colors))||1));if(colorCount(state)>required)state.colorSlots=colorCount(state)-1;}else if(button.hasAttribute('data-sp-add'))state.cloths.push(cloth());else if(state.cloths.length>1)state.cloths.splice(Number(button.dataset.spRemove),1);refresh(f);});
 document.addEventListener('submit',e=>{const f=e.target;if(f.id!=='spray-calc-form'||f.dataset?.sprayArticleLine)return;e.preventDefault();if(clientMode)return;const r=db.requests.find(r=>r.id===activeId);if(!r)return;const d=read(f),ready=e.submitter?.value==='ready';let result=null,error='';try{result=calculate(d);}catch(e){error=e.message;}if(!String(d.subject||'').trim()||d.subject.length>100){toast('Vul een korte omschrijving in (maximaal 100 tekens).');return;}if(ready&&(!result||result.final<=0||!d.reviewed)){toast(error||'Controleer de calculatie en vink de beoordeling aan.');return;}if(['sent','approved','declined','question'].includes(r.status))r.version++;r.calculation=d;r.calculationResult=result;r.description=d.description;applyRecord(r,d);r.status=typeof CalculationNext==='undefined'?(ready?'ready':r.status||'calc'):CalculationNext.saveStatus(r,ready);r.missing=ready?'':error||'Spuitcalculatie nog beoordelen.';r.history.push('Spuitcalculatie '+(ready?'omgezet naar offerte':'als concept bewaard')+' · '+DateFields.show(new Date().toISOString().slice(0,10)));if(calculationSaved(r,ready))toast(ready?'Spuitcalculatie opgeslagen als offerte.':'Spuitconcept bewaard.');});
 return {start,defaults,articleDefaults,cloth,color,colorCount,ensureColors,materialResult,productionWork,calculate,editor,read,applyRecord,update,description};
})();
