const PrintcomPrice=(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const money=n=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(n);
 const standardDelivery=deliveries=>(deliveries||[]).filter(d=>Number.isFinite(d.cost)&&d.cost>=0).slice().sort((a,b)=>a.cost-b.cost||String(a.date||'').localeCompare(String(b.date||'')))[0]||null;
 async function lookup(spec,fetcher=fetch){const fetchPrice=async technique=>{const response=await fetcher('/api/printcom/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({spec:{...spec,technique}}),signal:AbortSignal.timeout(60000)});return {ok:response.ok,quote:await response.json()};};
   let response,q;if(spec.technique==='auto'){const results=await Promise.allSettled(['Digitaal','Inkjet','offset'].map(fetchPrice));const valid=results.filter(x=>x.status==='fulfilled'&&x.value.ok&&x.value.quote.currency==='EUR'&&Number.isFinite(x.value.quote.product)&&standardDelivery(x.value.quote.deliveries)).map(x=>x.value.quote);valid.sort((a,b)=>(a.product+standardDelivery(a.deliveries).cost)-(b.product+standardDelivery(b.deliveries).cost));if(!valid.length){const detail=results.filter(x=>x.status==='fulfilled'&&typeof x.value.quote.error==='string').at(-1)?.value.quote.error;throw Error((detail||'Voor deze uitvoering is geen passende directe prijs gevonden.')+' Je bestaande calculatie blijft behouden.');}q=valid[0];response={ok:true};}else{const found=await fetchPrice(spec.technique);response={ok:found.ok};q=found.quote;}
  return {ok:response.ok,quote:q};
 }
 async function open(spec,onApply){
  if(typeof clientMode!=='undefined'&&clientMode)return;
  const box=document.createElement('dialog');box.className='pc-dialog';box.setAttribute('aria-label','Inkoopprijs Print.com');
  box.innerHTML='<div class="pc-heading"><h3>Inkoopprijs Print.com</h3><button class="btn" type="button" data-pc-close>Sluiten</button></div><div data-pc-content role="status">Productkeuzes en actuele prijs controleren…</div>';
  document.body.append(box);box.querySelector('[data-pc-close]').onclick=()=>box.close();box.addEventListener('close',()=>box.remove());box.showModal();
  const target=box.querySelector('[data-pc-content]');
  try{const found=await lookup(spec),response={ok:found.ok},q=found.quote;
   if(!box.isConnected)return;
   if(!response.ok||q.error)throw Error(q.error||'Prijsopvraag mislukt.');
   if(q.currency!=='EUR'||!Number.isFinite(q.product)||!Array.isArray(q.deliveries)||!q.deliveries.length)throw Error('Geen volledige prijs ontvangen.');
   const delivery=standardDelivery(q.deliveries);if(!delivery)throw Error('Geen geldige standaardverzending ontvangen.');
   target.removeAttribute('role');
   target.innerHTML='<p class="subtext">Controleer de gekoppelde specificaties. Alleen het drukwerk en de standaardverzending worden overgenomen; opmaak en prepress blijven apart.</p><dl class="pc-specs">'+q.rows.map(([k,v])=>'<div><dt>'+esc(typeof PrintApiLanguage==='undefined'?k:PrintApiLanguage.label({slug:k,title:k}))+'</dt><dd>'+esc(typeof PrintApiLanguage==='undefined'?v:PrintApiLanguage.text(v))+'</dd></div>').join('')+'</dl><p>'+esc(q.destination)+'<br>Standaard DHL Europlus, zonder aanvullende verzekering.</p><p>Standaardverzending: automatisch de goedkoopste mogelijkheid.</p><div class="note"><div class="calc-line"><span>Drukwerk na korting</span><strong>'+money(q.product)+'</strong></div><div class="calc-line"><span>Verzending</span><strong data-pc-shipping>'+money(delivery.cost)+'</strong></div><div class="calc-line"><span>Inkoop totaal excl. btw</span><strong data-pc-total>'+money(Math.round((q.product+delivery.cost)*100)/100)+'</strong></div></div>'+q.notes.map(n=>'<p class="subtext">'+esc(n)+'</p>').join('')+'<p class="subtext">Prijs opgehaald: '+esc(new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(new Date(q.checkedAt)))+'. De leverdatum is een verwachting bij tijdige bestandsaanlevering.</p><label class="calc-check"><input type="checkbox" data-pc-checked> Specificaties en prijs gecontroleerd</label><p data-pc-error role="alert" hidden></p><div class="actions"><button class="btn primary" type="button" data-pc-apply disabled>Inkoopprijs overnemen</button></div>';
   const check=box.querySelector('[data-pc-checked]'),apply=box.querySelector('[data-pc-apply]');
   check.onchange=()=>{apply.disabled=!check.checked;};
   apply.onclick=()=>{if(apply.disabled)return;const d=delivery,record={supplier:'print.com',source:'api',sku:q.sku,checkedAt:q.checkedAt,confirmedAt:new Date().toISOString(),specificationsChecked:true,product:q.product,shipping:d.cost,total:Math.round((q.product+d.cost)*100)/100,currency:'EUR',vatIncluded:false,delivery:d,destination:q.destination,options:q.options,rows:q.rows};
    try{if(Date.now()-Date.parse(q.checkedAt)>15*60*1000)throw Error('Deze prijsopvraag is verlopen. Sluit dit venster en vraag de prijs opnieuw op.');onApply(record);box.close();}catch(e){const error=box.querySelector('[data-pc-error]');error.hidden=false;error.textContent=e.message;apply.disabled=true;}
   };
  }catch(e){if(box.isConnected){target.setAttribute('role','alert');target.className='pc-error';target.textContent=(e.name==='TimeoutError'?'Print.com reageert niet op tijd.':e.message)+'\nDe bestaande inkoopprijs is behouden.';}}
 }
 return {open,lookup,standardDelivery};
})();
