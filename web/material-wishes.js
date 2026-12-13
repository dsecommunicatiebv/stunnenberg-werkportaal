// Article-specific, temporary example text. Only the customer's own input is saved.
const MaterialWishes=(()=>{
 const examples={
  stickers:'Snijfolie, printfolie, anders',
  glasfolies:'Beschrijf de gewenste glasfolie of vraag om advies',
  displays:'Forex, Dibond sandwich, Trespa, Acrylaat of anders (eigen keuze)',
  doeken:'Peesdoek (normaal, verlicht, blockout), banner (dicht, gaatjes)',
  gevelbeeld:'Vul in wat je wensen zijn',
  anders:'Benoem wat je wensen zijn',
  voertuigbelettering:'Snijfolie, printfolie, wrapfolie'
 };
 const legacyArticle=t=>t==='wrap'?'voertuigbelettering':t==='freeswerk'?'displays':Cloths.canonical(Displays.canonical(t));
 const article=t=>typeof PrintWork==='undefined'?legacyArticle(t):PrintWork.canonical(legacyArticle(t));
 const types=route=>route==='Drukwerk'?(typeof PrintWork!=='undefined'?PrintWork.products.map(([k])=>k):['kaarten','brochures','tentkaarten','leaflets','folders','mappen','wobblers','anders']):route==='Belettering'?['displays','stickers','doeken','gevelbeeld','voertuigbelettering','glasfolies','anders']:[];
 const label=type=>type==='interieurwrap'?'Interieurfolie':type==='werk-derden'?'Werk derden':type==='glasfolies'?'Glasfolies':type!=='anders'&&typeof PrintWork!=='undefined'&&PrintWork.products.some(([k])=>k===PrintWork.canonical(type))?PrintWork.label(type):type==='anders'?'Anders, eigen wens':Cloths.label(Displays.label(type));
 function sync(form){const free=form?.querySelector?.('[data-material-free]'),input=form?.querySelector?.('[name=material]'),box=form?.querySelector?.('[data-material-wishes]');if(!free||!input)return;free.hidden=false;const prior=box?.querySelector?.('[name=glassApplication]')?.value||form.dataset?.glassApplication||'';if(box){box.hidden=true;box.innerHTML='';}const type=article(form.querySelector('[name=type]')?.value),route=form.querySelector('[name=route]')?.value;if(type==='glasfolies'&&box){box.hidden=false;box.innerHTML='<label><span class="label">Glasfolie — intern / extern *</span><select name="glassApplication" class="field" required><option value="">Maak een keuze</option><option value="internal" '+(prior==='internal'?'selected':'')+'>Intern</option><option value="external" '+(prior==='external'?'selected':'')+'>Extern</option></select></label>';}input.placeholder=(type==='anders'||route==='Belettering')&&examples[type]?examples[type]:'Beschrijf je materiaalwens, of laat dit leeg voor advies';}
 document.addEventListener('change',e=>{if(e.target.name!=='type')return;const f=e.target.closest?.('#request-form');if(f)sync(f);});
 return {examples,article,types,label,sync};
})();
