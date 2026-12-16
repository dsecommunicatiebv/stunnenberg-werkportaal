const ProboIntake=(()=>{
 const catalogGroups=[
  ['Buitenreclame',[
   {code:'dibond',name:'Dibond'},
   {code:'construction-site-banner',name:'Bouwhekdoek'},
   {code:'transparent-sticker',name:'Transparante stickers'}
  ]],
  ['Vlaggen',[
   {code:'beachflags',name:'Beachflag'},
   {code:'flagline',name:'Vlaggenlijn'}
  ]],
  ['Binnenreclame',[
   {code:'panel',name:'Paneel'},
   {code:'textile-canvas',name:'Peesdoek'}
  ]],
  ['Festivals & events',[
   {code:'construction-site-banner',name:'Bouwhekdoek'},
   {code:'exhibition-banner',name:'Beursbanner'},
   {code:'beachflags',name:'Beachflag'}
  ]],
  ['Beurs',[
   {code:'roll-up-banner',name:'Roll-up banners'},
   {code:'roll-up-bud',name:'Budget roll-up banner'},
   {code:'rollup-bud-bag',name:'Tas roll-up banners'},
   {code:'exhibition-banner',name:'Beursbanner'}
  ]],
  ['Interieur',[
   {code:'wallcovering',name:'Naadloos fotobehang'},
   {code:'textile-canvas',name:'Peesdoek'}
  ]]
 ];
 const knownProducts=[...new Map(catalogGroups.flatMap(([,products])=>products.map(product=>[product.code,product]))).values()];
 const searchable=value=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim();
 function mount(root,{value,prior,onProgress=()=>{},onApply,workThirdParty=false,focusSearch=false,fetcher=fetch}){
  let selectedCode=prior?.code||'',options=structuredClone(prior?.options||[]),product=null,busy=false;
  let productName=prior?.productName||'',price=null,searchRequest=null;
  root.innerHTML=`<div class="pc-entry-list">
   ${workThirdParty?`<div><span class="label">Hoofdgroepen</span>
    <div class="actions" data-probo-groups aria-label="Hoofdgroepen Probo">
    ${catalogGroups.map(([name],index)=>`<button type="button" class="btn small" aria-pressed="false" data-group="${index}">${esc(name)}</button>`).join('')}
    </div></div><label><span class="label">Zoeken in Probo</span><input class="field" data-probo-search maxlength="100" placeholder="Bijv. roll"></label>
    <div><button type="button" class="btn primary small" data-probo-search-button>Zoeken</button></div>
    <p data-probo-search-status role="status"></p><div class="actions" data-probo-results></div>`:''}
   <label><span class="label">Probo-productcode</span><input class="field" data-probo-code maxlength="100" value="${esc(selectedCode)}"></label>
   <div class="actions"><button type="button" class="btn primary small" data-probo-load>Uitvoering ophalen</button>
    <button type="button" class="btn small" data-probo-test>Verbinding testen</button>
    <a class="btn small" href="https://www.probo.nl/" target="_blank" rel="noopener noreferrer">Open Probo</a></div>
   <p data-probo-status role="status"></p><div data-probo-options></div>
   <label><span class="label">Aantal</span><input class="field" data-probo-qty type="number" min="1" value="${esc(value.qty||1)}"></label>
   <label><span class="label">Formaat</span><input class="field" data-probo-format maxlength="160" value="${esc(value.format||'')}"></label>
   <label><span class="label">Materiaal</span><input class="field" data-probo-paper maxlength="160" value="${esc(value.innerPaper||'')}"></label>
   <label><span class="label">${workThirdParty?'Inkoop totaal excl. btw':'Inkoopprijs excl. btw (eventueel uit Probo)'}</span><input class="field" data-probo-purchase inputmode="decimal" value="${esc(Calculation.decimalText(value.purchase))}"></label>
   <div class="actions"><button type="button" class="btn primary small" data-probo-quote hidden>Prijs ophalen</button>
    <button type="button" class="btn primary" data-probo-apply>Overnemen</button></div>
  </div>`;
  const field=key=>root.querySelector('[data-probo-'+key+']');
  const status=field('status'),container=field('options');
  const quoteButton=field('quote');
  const send=(path,choices)=>fetcher('/api/probo/'+path,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({code:selectedCode,options:choices}),signal:AbortSignal.timeout(25000)});
  const testButton=field('test');
  testButton.onclick=async()=>{
   if(busy)return;
   busy=true;
   testButton.disabled=true;
   status.textContent='Probo-verbinding testen…';
   try{
    const response=await send('test',[]);
    const result=await response.json();
    if(!response.ok||result.connected!==true)throw Error(result.error||'De Probo-verbinding kon niet worden bevestigd.');
    status.textContent='Verbinding in orde. Probo accepteert het token en geeft productgegevens terug.';
   }catch(error){status.textContent=error.message;}finally{
    testButton.disabled=false;
    busy=false;
   }
  };
  if(workThirdParty){
   const search=field('search'),results=field('results'),message=field('search-status');
   const renderProducts=products=>{
    results.replaceChildren();
    for(const {code,name} of products){
     const choice=document.createElement('button');
     choice.type='button';
     choice.className='btn small';
     choice.textContent=name;
     choice.onclick=()=>{
      if(busy)return;
      field('code').value=code;
      resetProduct();
      productName=name;
      selectedCode=code;
      void load([]);
     };
     results.append(choice);
    }
   };
   const groupButtons=[...field('groups').querySelectorAll('[data-group]')];
   const selectGroup=selected=>groupButtons.forEach(button=>{
    button.setAttribute('aria-pressed',String(button===selected));
    button.classList.toggle('primary',button===selected);
   });
   for(const button of groupButtons)button.onclick=()=>{
    searchRequest?.abort();
    search.value='';
    selectGroup(button);
    const [name,products]=catalogGroups[Number(button.dataset.group)];
    renderProducts(products);
    message.textContent='Producten in '+name;
   };
   const find=async()=>{
    selectGroup(null);
    const query=search.value.trim(),normalized=searchable(query);
    searchRequest?.abort();
    if(normalized.length<2){renderProducts([]);message.textContent='Vul minimaal twee letters of cijfers in.';return;}
    const local=knownProducts.filter(({code,name})=>normalized.split(' ').every(word=>searchable(name+' '+code).includes(word)));
    renderProducts(local);
    message.textContent='Zoeken in de Probo-catalogus…';
    const request=new AbortController();
    searchRequest=request;
    try{
     const response=await fetcher('/api/probo/search',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({query}),signal:AbortSignal.any([request.signal,AbortSignal.timeout(25000)])});
     const data=await response.json();
     if(!response.ok)throw Error(data.error||'De Probo-catalogus is tijdelijk niet bereikbaar.');
     if(request.signal.aborted)return;
     const products=[...new Map([...local,...data.products].map(p=>[p.code,p])).values()];
     renderProducts(products);
     message.textContent=products.length?'Kies een product.':'Geen producten gevonden.';
    }catch(error){
     if(!request.signal.aborted)message.textContent=local.length?'Bekende producten beschikbaar. '+error.message:error.message;
    }
   };
   search.addEventListener('keydown',event=>{
    if(event.key==='Enter'){event.preventDefault();void find();}
   });
   search.addEventListener('input',()=>{
    searchRequest?.abort();
    selectGroup(null);
    renderProducts([]);
    message.textContent='';
   });
   field('search-button').onclick=find;
   if(focusSearch)search.focus();
  }
  function report(){
   const rows=[['Probo-productcode',field('code').value],['Aantal',field('qty').value],
    ['Formaat',field('format').value],['Materiaal',field('paper').value],...(product?.rows||[])].filter(([,v])=>v);
   onProgress({name:'Probo',rows});
   return rows;
  }
  async function load(next){
   if(busy)return;
   busy=true;
   status.textContent='Probo-uitvoering ophalen…';
   try{
    const response=await send('configure',next);
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Probo-uitvoering ophalen is mislukt.');
    if(field('code').value.trim()!==selectedCode)return;
    if(price)field('purchase').value=Calculation.decimalText(value.purchase);
    options=next;product=result;price=null;
    if(result.amount>0)field('qty').value=result.amount;
    if(result.width>0&&result.height>0){
     const size=result.rows.filter(([name])=>/breedte|hoogte|width|height/i.test(name)).map(([,value])=>value);
     if(size.length===2)field('format').value=size.join(' × ');
    }
    const material=result.rows.find(([name])=>/materiaal|material/i.test(name));
    if(material)field('paper').value=material[1];
    container.innerHTML=result.groups.map(group=>{
     const items=group.options;
     const labels=items.filter(option=>!option.numeric&&!option.multiple);
     return `<fieldset class="pc-entry-list"><legend>${esc(group.label)}</legend>
      ${items.filter(option=>option.numeric).map(option=>`<label><span class="label">${esc(option.label)} ${esc(option.unit)}</span>
       <input class="field" inputmode="decimal" data-next-num="${esc(option.code)}" value="${option.code==='amount'?esc(field('qty').value):''}"></label>`).join('')}
      ${items.filter(option=>option.multiple).map(option=>`<label class="calc-check"><input type="checkbox" data-next-choice value="${esc(option.code)}"> ${esc(option.label)}</label>`).join('')}
      ${labels.length?`<select class="field" data-next-choice aria-label="${esc(group.label)}"><option value="">Maak een keuze</option>${labels.map(option=>
       `<option value="${esc(option.code)}">${esc(option.label)}</option>`).join('')}</select>`:''}</fieldset>`;
    }).join('')+(result.groups.length?'<button type="button" class="btn small" data-probo-next data-next-action>Volgende keuzes ophalen</button>':'');
    const nextButton=field('next');
    if(nextButton)nextButton.onclick=()=>{
     const additions=[...container.querySelectorAll('[data-next-num],[data-next-choice]')].filter(el=>el.value.trim()&&(el.type!=='checkbox'||el.checked))
      .map(el=>el.dataset.nextNum?{code:el.dataset.nextNum,value:el.value.trim()}:{code:el.value});
     if(additions.length)void load([...options,...additions]);
    };
    quoteButton.hidden=!result.complete;
    status.textContent=result.complete?'Uitvoering compleet. Je kunt de inkoopprijs ophalen.':'Kies de volgende opties voor deze uitvoering.';
    report();
   }catch(error){status.textContent=error.message;}finally{busy=false;}
  }
  function resetProduct(){
   if(price)field('purchase').value=Calculation.decimalText(value.purchase);
   if(workThirdParty){
    field('format').value='';
    field('paper').value='';
   }
   product=null;options=[];selectedCode='';productName='';price=null;
   container.replaceChildren();status.textContent='';quoteButton.hidden=true;
  }
  field('code').addEventListener('input',resetProduct);
  field('load').onclick=()=>{
   const code=field('code').value.trim();
   if(!code){status.textContent='Vul de productcode uit Probo in.';return;}
   selectedCode=code;
   void load(options);
  };
  quoteButton.onclick=async()=>{
   if(busy||!product?.complete)return;
   busy=true;
   const requestingCode=selectedCode;
   status.textContent='Inkoopprijs ophalen…';
   try{
    const response=await send('price',options),result=await response.json();
    if(!response.ok||!Number.isFinite(result.purchase))throw Error(result.error||'Geen inkoopprijs ontvangen.');
    if(requestingCode!==selectedCode)return;
    if(workThirdParty){
     if(!Number.isFinite(result.shipping)||!Number.isFinite(result.packaging)){
      status.textContent='Probo gaf geen verzend- en verpakkingskosten terug. Vul de totale inkoop handmatig in.';
      return;
     }
     const total=Math.round((result.purchase+result.shipping+result.packaging)*100)/100;
     price={production:result.purchase,shipping:result.shipping,packaging:result.packaging,total};
     field('purchase').value=Calculation.decimalText(total);
     status.textContent='Inkoopprijs inclusief verzending en verpakking opgehaald, excl. btw.';
    }else{
     field('purchase').value=Calculation.decimalText(result.purchase);
     status.textContent='Productieprijs opgehaald, exclusief btw en eventuele verzending.';
    }
   }catch(error){status.textContent=error.message;}finally{busy=false;}
  };
  root.addEventListener('input',report);
  field('apply').onclick=()=>{
   const qty=Number(field('qty').value),format=field('format').value.trim(),paper=field('paper').value.trim(),
    purchase=Calculation.decimal(field('purchase').value);
   if(!Number.isSafeInteger(qty)||qty<1||(!workThirdParty&&(!format||!paper))||!Number.isFinite(purchase)||purchase<0){
    status.textContent=workThirdParty?'Vul een geldig aantal en een geldige inkoopprijs in.':'Vul aantal, formaat, materiaal en inkoopprijs in.';return;
   }
   if(product?.complete&&product.amount>0&&qty!==product.amount){
    status.textContent='Het aantal wijkt af van de opgehaalde Probo-uitvoering. Vraag de uitvoering opnieuw op.';return;
   }
   try{onApply({qty,format,paper,purchase,code:field('code').value.trim(),options,rows:report(),
    ...(workThirdParty?{productName,price:price?.total===purchase?price:null}:{})});}
   catch(error){status.textContent=error.message;}
  };
  report();
 }
 return {mount};
})();
