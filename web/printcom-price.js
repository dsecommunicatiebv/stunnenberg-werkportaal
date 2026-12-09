const PrintcomPrice=(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const money=n=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(n);
 const date=s=>new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeZone:'Europe/Amsterdam'}).format(new Date(s));
 async function open(spec,onApply){
  if(typeof clientMode!=='undefined'&&clientMode)return;
  const box=document.createElement('dialog');box.className='pc-dialog';box.setAttribute('aria-label','Inkoopprijs Print.com');
  box.innerHTML='<div class="pc-heading"><h3>Inkoopprijs Print.com</h3><button class="btn" type="button" data-pc-close>Sluiten</button></div><div data-pc-content role="status">Productkeuzes en actuele prijs controleren…</div>';
  document.body.append(box);box.querySelector('[data-pc-close]').onclick=()=>box.close();box.addEventListener('close',()=>box.remove());box.showModal();
  const target=box.querySelector('[data-pc-content]');
  try{const response=await fetch('/api/printcom/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({spec}),signal:AbortSignal.timeout(60000)}),q=await response.json();
   if(!box.isConnected)return;
   if(!response.ok||q.error)throw Error(q.error||'Prijsopvraag mislukt.');
   if(q.currency!=='EUR'||!Number.isFinite(q.product)||!Array.isArray(q.deliveries)||!q.deliveries.length)throw Error('Geen volledige prijs ontvangen.');
   target.removeAttribute('role');
   target.innerHTML='<p class="subtext">Controleer de gekoppelde specificaties. Alleen het drukwerk en de gekozen verzending worden overgenomen; opmaak en prepress blijven apart.</p><dl class="pc-specs">'+q.rows.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl><p>'+esc(q.destination)+'<br>Standaard DHL Europlus, zonder aanvullende verzekering.</p><label><span class="label">Verwachte levering — kies een optie</span><select class="field" data-pc-delivery><option value="">Maak een keuze</option>'+q.deliveries.map((d,i)=>'<option value="'+i+'">'+esc(date(d.date))+' (mogelijk '+esc(date(d.latest))+') · '+money(d.cost)+'</option>').join('')+'</select></label><div class="note"><div class="calc-line"><span>Drukwerk na korting</span><strong>'+money(q.product)+'</strong></div><div class="calc-line"><span>Verzending</span><strong data-pc-shipping>Maak een keuze</strong></div><div class="calc-line"><span>Inkoop totaal excl. btw</span><strong data-pc-total>—</strong></div></div>'+q.notes.map(n=>'<p class="subtext">'+esc(n)+'</p>').join('')+'<p class="subtext">Prijs opgehaald: '+esc(new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(new Date(q.checkedAt)))+'. De leverdatum is een verwachting bij tijdige bestandsaanlevering.</p><label class="calc-check"><input type="checkbox" data-pc-checked> Specificaties en prijs gecontroleerd</label><p data-pc-error role="alert" hidden></p><div class="actions"><button class="btn primary" type="button" data-pc-apply disabled>Inkoopprijs overnemen</button></div>';
   const select=box.querySelector('[data-pc-delivery]'),check=box.querySelector('[data-pc-checked]'),apply=box.querySelector('[data-pc-apply]');
   function update(){const d=select.value===''?null:q.deliveries[Number(select.value)];box.querySelector('[data-pc-shipping]').textContent=d?money(d.cost):'Maak een keuze';box.querySelector('[data-pc-total]').textContent=d?money(Math.round((q.product+d.cost)*100)/100):'—';apply.disabled=!d||!check.checked;}
   select.onchange=()=>{check.checked=false;update();};check.onchange=update;
   apply.onclick=()=>{if(apply.disabled)return;const d=q.deliveries[Number(select.value)],record={supplier:'print.com',source:'api',sku:q.sku,checkedAt:q.checkedAt,confirmedAt:new Date().toISOString(),specificationsChecked:true,product:q.product,shipping:d.cost,total:Math.round((q.product+d.cost)*100)/100,currency:'EUR',vatIncluded:false,delivery:d,destination:q.destination,options:q.options,rows:q.rows};
    try{if(Date.now()-Date.parse(q.checkedAt)>15*60*1000)throw Error('Deze prijsopvraag is verlopen. Sluit dit venster en vraag de prijs opnieuw op.');onApply(record);box.close();}catch(e){const error=box.querySelector('[data-pc-error]');error.hidden=false;error.textContent=e.message;apply.disabled=true;}
   };
  }catch(e){if(box.isConnected){target.setAttribute('role','alert');target.className='pc-error';target.textContent=(e.name==='TimeoutError'?'Print.com reageert niet op tijd.':e.message)+'\nDe bestaande inkoopprijs is behouden.';}}
 }
 return {open};
})();
