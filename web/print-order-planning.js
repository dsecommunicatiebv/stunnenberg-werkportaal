// Ordering details belong to the planning task; quoted calculation data stays unchanged.
const PrintOrderPlanning=(()=>{
 const suppliers=[['probo','Probo'],['print.com','Print.com'],['Ro-Wi','Ro-Wi'],['Damen drukkers','Damen'],['Veldhuizen','Veldhuizen']];
 const isPrepress=p=>p.code||p.workCode?String(p.code||p.workCode).toLowerCase()==='prepress':/\bprepress\b/i.test(p.action||'');
 const is=(p,route=p.route)=>isPrepress(p)&&(['drukwerk','drij'].includes(String(route||'').toLowerCase())||p.purchaseExternal===true);
 const destinations=new Map(),loading=new Map();
 const productionOverride=(p,route=p.route)=>is(p,route)&&p.productionStartDate===p.date?'':p.productionStartDate||'';
 const executionDate=p=>p.productionStartDate||(is(p)?p.date||'':'');
 const localData=()=>typeof db==='undefined'?{}:db;
 function customerNumber(p){const data=localData(),line=[...(data.orders||[]),...(data.requests||[])].find(l=>String(l.id)===String(p.lineId||p.sourceLineId||p.order)),header=(data.orderHeaders||[]).find(h=>String(h.orderNumber)===String(p.orderNumber));return Number(p.customerNumber||line?.customerNumber||header?.customerNumber)||0;}
 function addressText(a){return [a?.name,a?.contact,a?.street,[a?.postalCode,a?.city].filter(Boolean).join(' '),a?.country].filter(Boolean).join(' · ');}
 function addressChoices(data){const n=Number(data.customer.number),items=(data.addresses||[]).filter(a=>a.street&&a.city&&Number(a.customerNumber||n)===n).map(a=>({...a,id:String(a.id),customerNumber:n}));if(!items.length&&data.customer.street&&data.customer.city)items.push({...data.customer,id:'customer:'+n,customerNumber:n});return items.map(a=>Object.fromEntries(['id','customerNumber','name','contact','street','postalCode','city','country','default'].map(k=>[k,a[k]??'']))).sort((a,b)=>Number(!!b.default)-Number(!!a.default)||addressText(a).localeCompare(addressText(b),'nl'));}
 function choices(p){const n=customerNumber(p),items=[...(destinations.get(n)||[])],saved=p.purchaseDeliveryAddress;if(saved&&Number(saved.customerNumber)===n&&saved.street&&saved.city&&!items.some(a=>a.id===String(saved.id)))items.push({...saved,id:String(saved.id)});return items;}
 function destination(p){const mode=p.purchaseDeliveryMode||'stunnenberg';if(mode==='stunnenberg')return {id:'stunnenberg',name:'Stunnenberg',street:'Einsteinweg 8',postalCode:'6662 PW',city:'Elst (gld)',country:'Nederland'};if(mode==='other')return null;return choices(p).find(a=>a.id===String(p.purchaseDeliveryAddressId))||null;}
 function deliveryFields(p,mode='op'){const attr=k=>mode==='op'?`data-op="${k}"`:`name="${k}"`,kind=p.purchaseDeliveryMode||'stunnenberg',n=customerNumber(p),items=choices(p),selected=items.find(a=>a.id===String(p.purchaseDeliveryAddressId))||items[0];return `<div class="op-purchase-delivery" data-purchase-delivery data-customer-number="${n}" data-purchase-mode="${mode}" data-purchase-snapshot="${esc(JSON.stringify(p.purchaseDeliveryAddress||null))}"><label><span class="label">Afleveren bij</span><select class="field" ${attr('purchaseDeliveryMode')} data-purchase-destination>${[['stunnenberg','Stunnenberg'],['customer','Klant'],['other','Anders']].map(([v,l])=>`<option value="${v}" ${kind===v?'selected':''}>${l}</option>`).join('')}</select></label><div data-purchase-address-area>${kind==='stunnenberg'?`<p class="subtext">${esc(addressText(destination(p)))}</p>`:kind==='other'?`<label><span class="label">Afleveradres</span><textarea class="field" ${attr('purchaseOtherAddress')} rows="2" placeholder="Naam, straat en huisnummer, postcode en plaats">${esc(p.purchaseOtherAddress||'')}</textarea></label>`:!n?'<p class="note">Koppel een klantnummer om het afleveradres te kiezen.</p>':items.length?`<label><span class="label">${items.length>1?'Kies afleverlocatie':'Ontvangstadres klant'}</span><select class="field" ${attr('purchaseDeliveryAddressId')} data-purchase-address-id ${items.length===1?'aria-label="Ontvangstadres klant"':''}>${items.map(a=>`<option value="${esc(a.id)}" ${a.id===selected?.id?'selected':''}>${esc(addressText(a))}</option>`).join('')}</select></label>`:`<p class="subtext" role="status">${destinations.has(n)?'Geen volledig afleveradres gevonden. Voeg een adres toe bij de klant of kies Anders.':'Afleveradressen ophalen…'}</p>`}</div></div>`;}
 async function loadAddresses(n){if(destinations.has(n))return;if(!loading.has(n))loading.set(n,(async()=>{if(typeof Directory==='undefined')throw Error('Klantadressen zijn hier niet beschikbaar.');const data=await Directory.customer(n,{refresh:true});if(Number(data.customer.number)!==n)throw Error('Het klantnummer van het adres klopt niet.');destinations.set(n,addressChoices(data));})().finally(()=>loading.delete(n)));return loading.get(n);}
 function readDelivery(container,p={}){const box=container.querySelector?.('[data-purchase-delivery]');if(!box)return p;const value=k=>box.querySelector(`[data-op="${k}"],[name="${k}"]`)?.value||'';let snapshot=p.purchaseDeliveryAddress;try{snapshot=JSON.parse(box.dataset.purchaseSnapshot||'null')||snapshot;}catch{}return {...p,purchaseDeliveryAddress:snapshot,customerNumber:Number(box.dataset.customerNumber)||customerNumber(p),purchaseDeliveryMode:value('purchaseDeliveryMode')||'stunnenberg',purchaseDeliveryAddressId:value('purchaseDeliveryAddressId'),purchaseOtherAddress:value('purchaseOtherAddress')};}
 async function hydrate(root=document){for(const box of root.querySelectorAll?.('[data-purchase-delivery]')||[]){if(box.querySelector('[data-purchase-destination]')?.value!=='customer')continue;const n=Number(box.dataset.customerNumber);if(!n||destinations.has(n))continue;const before=readDelivery({querySelector:()=>box});try{await loadAddresses(n);if(box.isConnected===false||box.querySelector('[data-purchase-destination]')?.value!=='customer')continue;const selected=box.querySelector('[data-purchase-address-id]')?.value||before.purchaseDeliveryAddressId;const html=deliveryFields({...before,purchaseDeliveryAddressId:selected},box.dataset.purchaseMode),temp=document.createElement('div');temp.innerHTML=html;box.querySelector('[data-purchase-address-area]').innerHTML=temp.querySelector('[data-purchase-address-area]').innerHTML;}catch{if(box.isConnected!==false&&!box.querySelector('[data-purchase-address-id]'))box.querySelector('[data-purchase-address-area]').innerHTML='<p class="note" role="alert">Afleveradressen ophalen is niet gelukt. Open het planitem opnieuw of kies Anders en vul het adres in.</p>';}}}
 function syncExecutionDate(input){
  const row=input?.closest?.('[data-op-key],#plan-edit');
  const execution=row?.querySelector('[data-prepress-default-day]');
  if(!execution)return;
  const day=DateFields.iso(input.value);
  if(!day&&input.value.trim())return;
  if(!execution.value.trim()||DateFields.iso(execution.value)===execution.dataset.prepressDefaultDay){
   execution.value=dateFieldValue(day,execution.dataset.calendarFormat);
   execution.setCustomValidity('');
  }
  execution.dataset.prepressDefaultDay=day;
 }
 document.addEventListener('change',e=>{
  if(e.target.matches?.('[data-op="date"],#plan-edit [name="date"]'))syncExecutionDate(e.target);
  if(e.target.matches?.('[data-prepress-default-day]')&&!e.target.value.trim()){
   e.target.value=dateFieldValue(e.target.dataset.prepressDefaultDay,e.target.dataset.calendarFormat);
   e.target.setCustomValidity('');
  }
  if(!e.target.matches?.('[data-purchase-destination]'))return;const box=e.target.closest('[data-purchase-delivery]'),p=readDelivery({querySelector:()=>box});box.outerHTML=deliveryFields(p,box.dataset.purchaseMode);hydrate();});
 function defaults(c,line){return {purchaseExternal:!['drukwerk','drij'].includes(String(line.route||'').toLowerCase()),purchaseItem:c.description||line.printCalculation?.product||line.subject||'',purchaseSupplier:String(c.supplier||'').trim().toLowerCase()==='anders'?String(c.supplierOther||'').trim():String(c.supplier||'').trim(),purchaseExpectedDate:c.confirmedDate||c.expectedDate||''};}
 function fromLine(line){if(!line)return null;const external=line.clothCalculation||(line.displayCalculation?.mode==='external'?line.displayCalculation:null),components=line.printCalculation?.components||[];const c=external||components.find(c=>['print','purchase','finish'].includes(c.kind)&&String(c.supplier==='anders'?c.supplierOther:c.supplier||'').trim());if(!c)return null;const result=defaults({...c,description:c.description||line.subject||c.subject},line);return result.purchaseSupplier?result:null;}
 const dateFieldValue=(value,format)=>format==='slash'?DateFields.input(value):DateFields.show(value);
 function dateField(p,key,mode){
  const attr=mode==='op'?'data-op':'name';
  const execution=key==='productionStartDate';
  const label=execution?'Uitvoeringsdatum':'Verwachte aflevering';
  const value=execution?executionDate(p):p.purchaseExpectedDate||'';
  const hint=execution?'title="Startdatum productie of datum waarop je de bestanden uploadt"':'';
  const defaultDay=execution&&is(p)?`data-prepress-default-day="${DateFields.iso(p.date)}"`:'';
  return `<label class="${execution?'op-prepress-execution':'op-prepress-expected'}"><span class="label">${label}</span><input class="field" ${attr}="${key}" ${hint} ${defaultDay} data-date ${mode==='op'?'data-calendar-format="slash"':''} inputmode="numeric" placeholder="${mode==='op'?'dd/mm/yyyy':'dd-mm-jjjj'}" value="${esc(dateFieldValue(value,mode==='op'?'slash':'dash'))}"></label>`;
 }
 function fields(p,mode='op'){
  if(!is(p))return '';
  const dates=mode==='op'?'':`<div class="op-prepress-dates">${dateField(p,'productionStartDate',mode)}${dateField(p,'purchaseExpectedDate',mode)}</div>`;
  const attr=key=>mode==='op'?`data-op="${key}"`:`name="${key}"`;
  const selected=String(p.purchaseSupplier||'').toLowerCase();
  const known=suppliers.some(([value])=>value.toLowerCase()===selected);
  const extra=p.purchaseSupplier&&!known?[[p.purchaseSupplier,p.purchaseSupplier]]:[];
  const heading='<h4>Prepress · bestellen bij derden</h4>';
  const description=`<label><span class="label">Wat wordt besteld</span><input class="field" ${attr('purchaseItem')} value="${esc(p.purchaseItem||p.subject||p.label||'')}" placeholder="Bijvoorbeeld brochures"></label>`;
  const supplier=`<label><span class="label">Waar wordt besteld</span><select class="field" ${attr('purchaseSupplier')}><option value="">Kies leverancier</option>${[...suppliers,...extra].map(([value,label])=>`<option value="${esc(value)}" ${value.toLowerCase()===selected?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`;
  const delivery=deliveryFields(p,mode);
  if(mode==='op')return `<section class="op-purchase-description">${heading}${description}</section>
    ${dateField(p,'productionStartDate',mode)}
    <div class="op-purchase-supplier">${supplier}</div>
    ${dateField(p,'purchaseExpectedDate',mode)}
    <div class="op-purchase-destination">${delivery}</div>`;
  return `<section class="op-purchase box">${heading}<div class="op-purchase-grid">${description}${supplier}</div>${dates}${delivery}</section>`;
 }
 function values(p,people=p.people||[]){
  if(!is(p))return {};
  const dates={productionStartDate:executionDate(p),purchaseExpectedDate:p.purchaseExpectedDate||''};
  const mode=p.purchaseDeliveryMode||'stunnenberg',address=destination(p);return {...dates,purchaseExternal:p.purchaseExternal===true,customerNumber:customerNumber(p),purchaseDeliveryMode:mode,purchaseDeliveryAddressId:mode==='customer'?String(p.purchaseDeliveryAddressId||''):'',purchaseDeliveryAddress:address?structuredClone(address):null,purchaseOtherAddress:mode==='other'?String(p.purchaseOtherAddress||'').trim():'',purchaseItem:String(p.purchaseItem||'').trim(),purchaseSupplier:String(p.purchaseSupplier||'').trim(),purchaseOrderedBy:people.join(', ')};}
 function errors(p,previous){
  if(!is(p))return [];
  const errors=[],start=executionDate(p),expected=p.purchaseExpectedDate;
  // Older entries can still be edited on their existing day.
  const requireDates=!previous||previous.date!==p.date||!!(productionOverride(p)||(previous.productionStartDate&&previous.purchaseExpectedDate));
  const valid=date=>DateFields.iso(date)===date;
  if((requireDates&&!start)||(start&&!valid(start)))errors.push('Vul een geldige uitvoeringsdatum in.');
  else if(start&&p.date&&start<p.date)errors.push('De uitvoeringsdatum ligt vóór de geplande prepressdag.');
  if((requireDates&&!expected)||(expected&&!valid(expected)))errors.push('Vul een geldige verwachte leverdatum in.');
  else if(expected&&start&&valid(start)&&expected<start)errors.push('De verwachte levering ligt vóór de uitvoeringsdatum.');
  else if(expected&&p.date&&expected<p.date)errors.push('De verwachte levering ligt vóór de geplande prepressdag.');
  const mode=p.purchaseDeliveryMode||'stunnenberg';
  if(!['stunnenberg','customer','other'].includes(mode))errors.push('Kies waar de bestelling wordt afgeleverd.');
  if(mode==='other'&&!String(p.purchaseOtherAddress||'').trim())errors.push('Vul het andere afleveradres in.');
  if(mode==='customer'&&!destination(p))errors.push('Kies een volledig afleveradres van deze klant.');
  return errors;
 }
 function summary(p){
  if(!isPrepress(p))return '';
  const dates=[p.productionStartDate?'uitvoering '+DateFields.show(p.productionStartDate):'',p.purchaseExpectedDate?'verwachte levering '+DateFields.show(p.purchaseExpectedDate):''];
  if(!is(p))return dates.filter(Boolean).join(' · ');
  const delivery=p.purchaseDeliveryMode==='other'?p.purchaseOtherAddress:p.purchaseDeliveryMode==='customer'?addressText(p.purchaseDeliveryAddress):'Stunnenberg';
  return ['Bestellen: '+(p.purchaseItem||p.subject||p.label||'drukwerk'),p.purchaseSupplier,...dates,delivery].filter(Boolean).join(' · ');
 }
 return {is,isPrepress,productionOverride,syncExecutionDate,defaults,fromLine,fields,values,errors,summary,customerNumber,addressChoices,destination,deliveryFields,readDelivery,hydrate};
})();
