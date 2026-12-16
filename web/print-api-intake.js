// The same step-by-step customer flow, with choices supplied by the live product catalogue.
const PrintApiIntake=(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const translate=v=>PrintApiLanguage.text(v);
 const label=p=>PrintApiLanguage.label(p);
 const optionName=(option,property)=>PrintApiLanguage.option(option,property);
 function group(p){const k=p.slug;if(/copies|quantity|size|width|height|length|pages|versions|design|shape|sheets_per_block/.test(k))return 'basics';if(/material|paper|weight|stock|colour_paper/.test(k))return 'paper';if(/printtype|colour|color|pms/.test(k))return 'printing';if(/finish|laminat|fold|crease|creas|perfor|bind|corner|lak|varnish/.test(k))return 'finishing';return 'extras';}
 function pricingGroup(p){
  if(/^(shape|sheets_per_block)$|window|closure|businesscard_slits|die_cut|binding_edge/.test(p.slug))return 'execution';
  return group(p);
 }
 const pricingTitles={execution:'Uitvoering',review:'Controle en prijs'};
 const normalize=value=>translate(value).normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase('nl-NL');
 function articleChoice(p,requested){
  if(requested===undefined||requested==='')return undefined;
  const matches=(p.options||[]).filter(o=>normalize(o.slug)===normalize(requested)||normalize(optionName(o,p))===normalize(requested));
  if(matches.length===1)return matches[0].slug;
  if(!p.options?.length&&Number.isFinite(Number(requested)))return requested;
  return undefined;
 }
 const titles={services:'WAT KUNNEN WIJ VOOR JE DOEN?',design:'OPMAAK',basics:'Aantal en formaat',paper:'Papier / materiaal',printing:'Bedrukking',finishing:'Afwerking',extras:'Extra’s',contact:'Contact en levering',review:'Alles naar wens?'};
 function mount(root,{customer,source,onSubmit,fetcher=fetch,pricing=null,onLink,onProgress,searchCatalogue=false}={}){
  const form=document.createElement('form');form.className='intake-wizard print-api-wizard';form.noValidate=true;root.replaceChildren(form);let product=null,options=structuredClone(source.customerInput?.printApi?.options||{}),current=pricing?'basics':'services',editing=false,busy=false;
  const d={...IntakeWizard.initial(source),services:source.customerInput?.services||['print'],phone:customer.phone||source.contactPhone||'',email:customer.email||source.contactEmail||'',contactName:customer.contactName||source.contactName||'',brand:customer.brand||source.brand||'',description:source.customerInput?.description||'',due:source.customerInput?.due||'',designInput:source.customerInput?.designInput||'check',cardVariants:source.customerInput?.cardVariants||1};
  const fields=step=>(product?.properties||[]).filter(p=>(pricing?pricingGroup(p):group(p))===step);
  const topics=['basics','execution','paper','printing','finishing','extras'];
  const steps=()=>pricing?[...topics.filter(k=>fields(k).length),'review']:
   ['services',...(d.services.includes('design')?['design']:[]),'basics',...topics.slice(2).filter(k=>fields(k).length),'contact','review'];
  const title=key=>(pricing?pricingTitles[key]:null)||titles[key];
  function pricingControl(p){
   const value=pricing[p.slug];
   return control(p)+(value!==undefined&&value!==''?
    `<p class="subtext">In het artikel staat ${esc(value)}.${articleChoice(p,value)===undefined?' Kies de overeenkomstige uitvoering bij Print.com.':''}</p>`:'');
  }
  function capture(){for(const el of form.querySelectorAll('[name]')){if(el.type==='radio'&&!el.checked)continue;if(el.dataset.apiField){options[el.dataset.apiField]=el.value;continue;}if(el.name==='designNeeded'){d.services=el.checked?['print','design']:['print'];continue;}d[el.name]=el.type==='checkbox'?el.checked:el.value;}}
  function control(p){const value=options[p.slug]??'',raw=p.options||[],items=raw.length&&!p.required&&!raw.some(o=>/^(?:geen|nee|niet |zonder )/i.test(optionName(o,p)))?[{slug:'',name:PrintApiLanguage.isBundling(p)?'Niet bundelen':'Niet toepassen'},...raw]:raw,title=label(p);if(items.length&&items.length<=8)return `<fieldset class="iw-choices"><legend>${esc(title)}${p.required?' *':''}</legend>${items.map(o=>`<label class="iw-choice"><input type="radio" name="api-${esc(p.slug)}" data-api-field="${esc(p.slug)}" value="${esc(o.slug)}" ${String(value)===String(o.slug)?'checked':''}>${source.type==='mappen'&&p.slug==='shape'&&typeof MapOptions!=='undefined'?MapOptions.illustration(o.slug,o.name):''}<span><strong>${esc(optionName(o,p))}</strong>${o.description?'<small>'+esc(translate(o.description))+'</small>':''}</span></label>`).join('')}</fieldset>`;
   return `<label><span class="label">${esc(title)}${p.required?' *':''}</span>${items.length?`<select class="field" name="api-${esc(p.slug)}" data-api-field="${esc(p.slug)}"><option value="">Maak een keuze</option>${items.map(o=>`<option value="${esc(o.slug)}" ${String(value)===String(o.slug)?'selected':''}>${esc(optionName(o,p))}</option>`).join('')}</select>`:`<input class="field" type="number" name="api-${esc(p.slug)}" data-api-field="${esc(p.slug)}" value="${esc(value)}" min="${p.min??(p.slug==='copies'?1:0)}" ${p.max!==undefined?'max="'+esc(p.max)+'"':''} step="${p.step||1}">`}</label>`;
  }
  function rows(properties=product?.properties||[]){
   const selected=properties.flatMap(p=>{
    const value=options[p.slug];
    if(value===undefined)return [];
    if(value==='')return PrintApiLanguage.isBundling(p)?[[label(p),'Niet bundelen']]:[];
    const choice=p.options?.find(o=>String(o.slug)===String(value));
    const selected=choice?optionName(choice,p):String(value);
    return PrintApiLanguage.isPaper(p)&&!PrintApiLanguage.isPaperLabel(selected)?[]:[[label(p),selected]];
   });
   if(options.size==='custom')selected.push(['Eigen formaat',d.customWidth+' × '+d.customHeight+' mm']);
   return selected;
  }
  const executionName=()=>PrintApiLanguage.execution(product)||d.subject;
  const supplierName=()=>PrintApiLanguage.catalogueName(product?.name)||PrintApiLanguage.catalogueName(product?.title);
  function reportProgress(){if(product&&onProgress)onProgress({name:executionName(),supplierName:supplierName(),rows:rows()});}
  function body(step){if(step==='services')return `<label class="iw-choice"><input type="checkbox" name="designNeeded" ${d.services.includes('design')?'checked':''}><span><strong>Ontwerp / opmaak nodig</strong><small>Druk-/printwerk en de gekozen afwerking worden meegenomen.</small></span></label>`;
   if(step==='design')return `<p>Wat is het vertrekpunt voor de opmaak?</p>${IntakeWizard.leafletDesignOptions.map(([key,text])=>`<label class="iw-choice"><input type="radio" name="designInput" value="${key}" ${d.designInput===key?'checked':''}><span><strong>${esc(text)}</strong></span></label>`).join('')}`;
   if(pricing&&step!=='review')return fields(step).map(pricingControl).join('');
   if(step==='basics')return `<label><span class="label">Omschrijving</span><input class="field" name="subject" value="${esc(d.subject)}"></label>${source.type==='kaarten'?`<label><span class="label">Aantal soorten / namen</span><input class="field" name="cardVariants" type="number" min="1" value="${esc(d.cardVariants)}"><small>Meer soorten worden zo nodig persoonlijk gecalculeerd.</small></label>`:''}`+fields(step).map(control).join('')+(options.size==='custom'?`<div class="iw-grid"><label>Breedte (mm)<input class="field" type="number" name="customWidth" min="1" value="${esc(d.customWidth||'')}"></label><label>Hoogte (mm)<input class="field" type="number" name="customHeight" min="1" value="${esc(d.customHeight||'')}"></label></div><p>Een eigen formaat wordt zo nodig persoonlijk gecalculeerd.</p>`:'');
   if(step==='contact')return `<div class="iw-grid"><label><span class="label">Contactpersoon (optioneel)</span><input class="field" name="contactName" value="${esc(d.contactName)}"></label><label><span class="label">Telefoon</span><input class="field" type="tel" name="phone" value="${esc(d.phone)}"></label><label><span class="label">E-mail</span><input class="field" type="email" name="email" value="${esc(d.email)}"></label><label><span class="label">Gewenste levering (optioneel)</span><input class="field" name="due" data-date inputmode="numeric" placeholder="dd-mm-jjjj" value="${esc(DateFields.show(d.due))}"></label></div><label><span class="label">Aanvullende wensen (optioneel)</span><textarea class="field" name="description">${esc(d.description)}</textarea></label>`;
   if(step==='review'&&pricing)return topics.filter(key=>fields(key).length).map(key=>
    `<section><h3>${esc(title(key))}</h3><dl class="pc-specs">${rows(fields(key)).map(([name,value])=>`<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></section>`).join('');
   if(step==='review')return `<div class="iw-review"><section><header><h3>Opmaak</h3><button type="button" class="textlink" data-pai-edit="services">Wijzigen</button></header><p>${d.services.includes('design')?esc(IntakeWizard.leafletDesignOptions.find(([k])=>k===d.designInput)?.[1]||d.designInput):'Geen opmaak gevraagd'}</p></section>${steps().filter(k=>!['review','services','design','contact'].includes(k)).map(k=>`<section><header><h3>${esc(titles[k])}</h3><button type="button" class="textlink" data-pai-edit="${k}">Wijzigen</button></header><dl>${rows().filter(([title])=>(k==='basics'&&title==='Eigen formaat')||fields(k).some(p=>label(p)===title)).map(([title,value])=>`<div><dt>${esc(title)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></section>`).join('')}<section><header><h3>Contact en wensen</h3><button type="button" class="textlink" data-pai-edit="contact">Wijzigen</button></header><p>${esc(d.contactName)} · ${esc(d.email)}</p><p>${esc(d.description||'Geen aanvullende wensen')}</p></section></div><p class="note">We controleren de mogelijkheden en berekenen je prijs. Als een persoonlijke beoordeling nodig is, gaat je volledige invoer mee in een prijsaanvraag.</p>`;
   return fields(step).map(control).join('');
  }
  function draw(){
   const list=steps(),i=list.indexOf(current);
   const topicNav=pricing?'<nav class="actions pc-topics" aria-label="Print.com-onderwerpen">'+list.map(key=>
    `<button type="button" class="btn small" data-pai-topic="${key}" ${key===current?'aria-current="step"':''}>${esc(title(key))}</button>`).join('')+'<button type="button" class="btn small" data-pai-catalog>Andere uitvoering</button></nav>':'';
   form.innerHTML=`<div class="iw-progress"><span>Stap ${i+1} van ${list.length}</span><span>${esc(pricing?executionName():d.subject)}</span></div><progress max="${list.length}" value="${i+1}" aria-label="Voortgang"></progress>${topicNav}<h2 tabindex="-1" data-iw-heading>${esc(title(current))}</h2><div class="iw-errors" role="alert" hidden></div>${body(current)}<div class="iw-actions"><button type="button" class="btn" data-pai-back ${i===0?'hidden':''}>Vorig scherm</button>${current==='review'&&pricing&&onLink?'<button class="btn" type="submit" value="link">Koppeling overnemen</button>':''}<button class="btn primary" type="submit" data-next-action>${current==='review'?(pricing?'Inkoopprijs opvragen':'Bekijk mijn prijs'):'Verder'}</button></div>`;
   if(typeof StepNavigation!=='undefined')StepNavigation.top(form,form.querySelector('h2'));
   reportProgress();
  }
  function issues(){const keys=current==='review'?product.properties:fields(current),errors=[];for(const p of keys){const value=options[p.slug];if((p.required&&(value===undefined||value===''))||(value===undefined&&pricing?.[p.slug]!==undefined&&pricing[p.slug]!==''))errors.push('Maak een keuze bij '+label(p)+'.');if(value!==undefined&&value!==''&&p.options?.length&&!p.options.some(o=>String(o.slug)===String(value)))errors.push('Controleer '+label(p)+'.');if(value!==undefined&&value!==''&&!p.options?.length&&(!Number.isFinite(Number(value))||Number(value)<Number(p.min??(p.slug==='copies'?1:0))||p.max!==undefined&&Number(value)>Number(p.max)))errors.push('Vul een geldige waarde in bij '+label(p)+'.');}if(['basics','review'].includes(current)&&options.size==='custom'&&(!Number.isFinite(Number(d.customWidth))||Number(d.customWidth)<=0||!Number.isFinite(Number(d.customHeight))||Number(d.customHeight)<=0))errors.push(pricing?'Een eigen formaat vraagt om een handmatige inkoopprijs.':'Vul de breedte en hoogte van je eigen formaat in.');if(['basics','review'].includes(current)&&!String(d.subject).trim())errors.push('Vul een omschrijving in.');if(!pricing&&['contact','review'].includes(current)){if(!/^\S+@\S+\.\S+$/.test(d.email))errors.push('Vul een geldig e-mailadres in.');if(!d.phone)errors.push('Vul een telefoonnummer in.');if(d.due&&!DateFields.iso(d.due))errors.push('Vul een geldige leverdatum in.');}for(const group of current==='review'?product.excludes||[]:[])if(group.length&&group.every(x=>(x.options||[]).map(String).includes(String(options[x.property]))))errors.push('Deze combinatie wordt niet aangeboden. Pas je keuzes aan.');return errors;}
  function record(){const selectedRows=rows(),value=slug=>{const p=product.properties.find(p=>p.slug===slug);const v=options[slug];const choice=p?.options?.find(o=>String(o.slug)===String(v));if(!PrintApiLanguage.isPaper(p))return choice?.name||String(v??'');const selected=choice?optionName(choice,p):String(v??'');return PrintApiLanguage.isPaperLabel(selected)?selected:'';};const copies=Number(options.copies||options.quantity||d.qty||1),qty=source.type==='kaarten'?copies*Number(d.cardVariants||1):copies;
   const input={...d,route:'Drukwerk',type:source.type,quickProductId:source.customerInput.quickProductId,supplier:'print.com',qty,format:options.size==='custom'?d.customWidth+' × '+d.customHeight+' mm':value('size')||d.format||'Nog te bepalen',material:value('material'),cardPerPerson:copies,printApi:{productId:source.customerInput.quickProductId,sku:product.sku,name:executionName(),supplierName:supplierName(),options:structuredClone(options),rows:selectedRows,configuredAt:new Date().toISOString()}};
   if(pricing)return input;const r=IntakeWizard.record(input,customer);r.customerInput=input;r.qty=qty;r.format=input.format;r.material=input.material;r.description=selectedRows.map(([k,v])=>k+': '+v).join('\n')+(d.description?'\nAanvullende wensen: '+d.description:'');r.supplier='print.com';return r;
  }
  function unavailable(reason){if(pricing){form.innerHTML='<p role="alert">'+esc(reason)+'</p><button type="button" class="btn" data-pai-catalog>Uitvoering kiezen</button>';return;}form.innerHTML='<h2>'+esc(d.subject)+'</h2><p>'+esc(reason)+'</p><p>Je kunt dezelfde productwens als prijsaanvraag doorgeven.</p><button type="button" class="btn primary" data-pai-manual>Prijsaanvraag invullen</button>';}
  function chooseExecution(products){
   form.innerHTML=`<h2>Kies de uitvoering</h2>
    ${searchCatalogue?'<label><span class="label">Zoeken in Print.com</span><input type="search" class="field" data-pai-search></label>':''}
    <div class="actions" data-pai-products></div>`;
   const choices=form.querySelector('[data-pai-products]');
   const render=(term='')=>{
    const words=normalize(term).split(' ').filter(Boolean);
    const matches=products.filter(p=>words.every(word=>normalize([p.name,p.title,p.sku].filter(Boolean).join(' ')).includes(word)));
    choices.innerHTML=matches.length?matches.map(p=>
     '<button type="button" class="btn" data-pai-sku="'+esc(p.sku)+'">'+esc(PrintApiLanguage.execution(p)||d.subject)+'</button>'
    ).join(''):'<p role="status">Geen producten gevonden.</p>';
   };
   render();
   if(searchCatalogue){
    const search=form.querySelector('[data-pai-search]');
    search.addEventListener('input',()=>render(search.value));
    search.focus();
   }
  }
  async function load(sku=''){form.innerHTML='<p role="status">Beschikbare productopties ophalen…</p>';try{const response=await fetcher('/api/customer-quick/catalog?productId='+encodeURIComponent(source.customerInput.quickProductId)+(sku?'&sku='+encodeURIComponent(sku):''),{signal:AbortSignal.timeout(30000)}),data=await response.json();if(!response.ok||!data.available){unavailable(data.reason||'De productopties zijn nu niet beschikbaar.');return;}if(!data.product){if(!searchCatalogue&&data.products?.length===1)return load(data.products[0].sku);chooseExecution(data.products||[]);return;}product=data.product;
   for(const p of product.properties){
    const requested=pricing?.[p.slug],match=articleChoice(p,requested);
    if(match!==undefined&&options[p.slug]===undefined)options[p.slug]=match;
    if(requested!==undefined&&requested!==''&&match===undefined&&options[p.slug]===undefined)continue;
    if(options[p.slug]===undefined&&p.default!==undefined)options[p.slug]=p.default;
   }
   if(!steps().includes(current))current=steps()[0];
   draw();}catch{unavailable('De actuele productopties kunnen nu niet worden opgehaald.');}}
  form.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(pricing&&b.hasAttribute('data-pai-catalog')){options={};current='basics';load();return;}if(b.dataset.paiSku){options={};load(b.dataset.paiSku);}if(b.hasAttribute('data-pai-manual')){IntakeWizard.mount(root,{customer,source,mode:'request',onSubmit:r=>onSubmit({...r,forceManualCalculation:true})});return;}capture();if(b.hasAttribute('data-pai-back')){current=steps()[Math.max(0,steps().indexOf(current)-1)];editing=false;draw();}if(b.dataset.paiEdit){current=b.dataset.paiEdit;editing=true;draw();}if(pricing&&steps().includes(b.dataset.paiTopic)){current=b.dataset.paiTopic;draw();}});
  form.addEventListener('submit',async e=>{e.preventDefault();e.stopPropagation();if(busy||!product)return;capture();const errors=issues();if(errors.length){const box=form.querySelector('.iw-errors');box.hidden=false;box.innerHTML='<ul>'+errors.map(e=>'<li>'+esc(e)+'</li>').join('')+'</ul>';return;}if(current!=='review'){current=editing?'review':steps()[steps().indexOf(current)+1];editing=false;draw();return;}busy=true;const submit=e.submitter||form.querySelector('[type=submit]');submit.disabled=true;try{await (submit.value==='link'&&onLink?onLink:onSubmit)(record());}catch(e){const box=form.querySelector('.iw-errors');box.hidden=false;box.textContent=e.message||'Bewaren is niet gelukt.';}finally{busy=false;submit.disabled=false;}});
  form.addEventListener('change',e=>{if(e.target.dataset.apiField==='size'){capture();draw();}});
  if(onProgress)form.addEventListener('input',()=>{capture();reportProgress();});
  load(pricing?source.customerInput?.printApi?.sku||'':'');return {form,state:()=>structuredClone(d)};
 }
 function summary(r){return '<section class="box iw-saved"><h3>Invoer klant</h3><dl>'+(r.customerInput?.printApi?.rows||[]).map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl></section>';}
 return {mount,summary,group,label};
})();
