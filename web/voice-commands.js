const VoiceCommands=(()=>{
 const digits={nul:0,een:1,twee:2,drie:3,vier:4,vijf:5,zes:6,zeven:7,acht:8,negen:9,tien:10,elf:11,twaalf:12};
 const normalize=value=>value.toLocaleLowerCase('nl-NL').normalize('NFD').replace(/\p{M}/gu,'');
 const code=value=>normalize(String(value||'')).replace(/[^a-z0-9]/g,'').replace(/^751c(?=\d)/,'751');
 let listener;
 function quantity(value){
  const text=normalize(value.trim());
  if(/^\d+(?:[,.]\d+)?$/.test(text))return Number(text.replace(',','.'));
  const word=text.replace(/\s+/g,'');
  if(Object.hasOwn(digits,word))return digits[word];
  const hundreds=word.match(/^(\d+|een|twee|drie|vier|vijf|zes|zeven|acht|negen)?honderd$/);
  return hundreds?100*(digits[hundreds[1]]??Number(hundreds[1]||1)):NaN;
 }
 function parse(input){
  const text=input.trim().replace(/\s+/g,' ').replace(/[?!]$|\.$/,'');
  const proof=text.match(/^(?:de )?proef (?:van|voor) (?:order(?:nummer)? )?(\d(?:[ .]?\d){5})(?:\s*[-–]\s*(\d{1,4}))?(?:[ ,]+(?:van |klant )?(.+?))?[ ,]+is (?:goedgekeurd|akkoord|ok)$/i);
  if(proof){
   const number=proof[1].replace(/\D/g,'');
   return {type:'proofApproval',number,customer:proof[3]?.trim()||'',lineId:proof[2]?number+'-'+proof[2]:''};
  }
  const print=text.match(/^(?:wil je |kun je )?(?:maak(?: een)?|(?:een )?offerte maken(?: voor)?)\s+(?:(?:een )?offerte\s+(?:maken\s+)?voor\s+)?(.+?)\s+(?:vel(?:len)?|stuks)\s+briefpapier\s+(?:voor|voor klant)\s+(.+)$/i);
  if(print){
   const count=quantity(print[1]);
   if(!Number.isSafeInteger(count)||count<=0)throw Error('Gebruik een oplage in hele vellen, bijvoorbeeld 500.');
   return {type:'letterhead',quantity:count,customer:print[2].replace(/^klant\s+/i,'').trim()};
  }
  const buying=text.match(/^(?:wil je |kun je )?(bestel\s+)?(.+?)\s+(?:meter|m)\s+(.+?)\s+bij\s+(.+?)(\s+bestellen)?$/i);
  if(buying&&(buying[1]||buying[5])){
   const count=quantity(buying[2]);
   const article=buying[3].replace(/^(?:artikel(?:nummer)?|folie)\s+/i,'').trim();
   if(!Number.isFinite(count)||count<=0)throw Error('Vul een positieve hoeveelheid in meters in.');
   if(!code(article)||!/[0-9]/.test(article))throw Error('Gebruik de artikelcode, bijvoorbeeld 751-010.');
   return {type:'purchase',quantity:count,article,supplier:buying[4].trim()};
  }
  throw Error('Gebruik een opdracht voor een briefpapierofferte, een materiaalbestelling of een proefakkoord.');
 }

 function matchingArticles(rows,intent){
  const supplier=normalize(intent.supplier),article=code(intent.article);
  return rows.filter(item=>normalize(item.supplier||'').includes(supplier)&&[item.article,item.code].some(value=>code(value)===article));
 }

 function open(){
  const Recognition=globalThis.SpeechRecognition||globalThis.webkitSpeechRecognition;
  showModal('Spraakopdracht',`<form id="voice-command-form">
   <label><span class="label">Opdracht</span><textarea class="field" name="command" rows="3" maxlength="400" required></textarea></label>
   <div class="actions">
    ${Recognition?'<button type="button" class="btn" data-voice-listen>Start microfoon</button>':''}
    <button type="submit" class="btn primary" data-next-action>Opdracht controleren</button>
   </div>
   <p role="status" data-voice-status>${Recognition?'Spreek je opdracht in of typ hem. Je browser verzorgt de spraakherkenning.':'Spraakherkenning is in deze browser niet beschikbaar. Je kunt je opdracht typen.'}</p>
   <p class="subtext">Bijvoorbeeld ‘Maak een offerte voor 500 vel briefpapier voor Willemsen de Koning’, ‘Bestel 4 m 751-010 bij Nauta’ of ‘Proef van order 526679 Jansen Recycling is goedgekeurd’.</p>
   <div data-voice-preview></div>
  </form>`);
  const form=document.querySelector('#voice-command-form');
  const field=form.elements.command,preview=form.querySelector('[data-voice-preview]');
  const status=form.querySelector('[data-voice-status]');
  const mic=form.querySelector('[data-voice-listen]');
  field.focus();
  let command,recording;
  field.addEventListener('input',()=>{command=null;preview.replaceChildren();});
  mic?.addEventListener('click',()=>{
   if(recording){recording.abort();return;}
   if(listener)listener.abort();
   const recognition=new Recognition();
   recognition.lang='nl-NL';
   recognition.onresult=event=>{
    if(!form.isConnected)return;
    field.value=event.results[0][0].transcript.slice(0,400);
    field.dispatchEvent(new Event('input'));
    status.textContent='Controleer de herkende opdracht.';
   };
   recognition.onerror=()=>{if(form.isConnected)status.textContent='Inspreken is niet gelukt. Controleer de microfoontoegang of typ je opdracht.';};
   recognition.onend=()=>{
    if(listener===recognition)listener=null;
    recording=null;
    mic.textContent='Start microfoon';
    if(status.textContent==='Aan het luisteren…')status.textContent='Spreek opnieuw in of typ je opdracht.';
   };
   try{
    recognition.start();listener=recording=recognition;
    mic.textContent='Stop microfoon';
    status.textContent='Aan het luisteren…';
   }catch{status.textContent='De microfoon kon niet starten. Je kunt je opdracht typen.';}
  });
  const observer=mic&&new MutationObserver(()=>{
   if(form.isConnected)return;
   observer.disconnect();
   recording?.abort();
  });
  observer?.observe(form.closest('#overlay')||document.getElementById('overlay'),{childList:true});
  form.addEventListener('submit',event=>{
   event.preventDefault();
   try{
    command=parse(field.value);
    status.textContent='';
    if(command.type==='letterhead'){
     preview.innerHTML=`<p><strong>${esc(command.quantity)} vel briefpapier</strong> voor ${esc(command.customer)}</p>
      <button type="button" class="btn primary" data-voice-apply>Offerteaanvraag invullen</button>`;
     return;
    }
    if(command.type==='proofApproval'){
     const order=ActionLists.spokenProof(command);
     preview.innerHTML=`<p><strong>Order ${esc(order.id)}</strong> · ${esc(order.client)} · ${esc(order.title)}</p>
      <button type="button" class="btn primary" data-voice-apply>Proef OK vastleggen</button>`;
     return;
    }
    const matches=matchingArticles(PurchaseOrders.catalog(),command);
    if(!matches.length)throw Error('Geen artikel met die code gevonden bij deze leverancier. Controleer de code en de leveranciersnaam.');
    preview.innerHTML=`<label><span class="label">Artikel voor ${esc(command.quantity)} m</span><select class="field" name="article">
     ${matches.length>1?'<option value="">Kies de juiste uitvoering</option>':''}
     ${matches.map(item=>`<option value="${esc(item.materialRef)}">${esc([item.description,item.article,item.width?item.width+' cm':'',item.supplier,item.unit].filter(Boolean).join(' · '))}</option>`).join('')}
     </select></label><p class="subtext">Controleer de uitvoering en de besteleenheid.</p>
     <button type="button" class="btn primary" data-voice-apply>Nieuwe bestelling invullen</button>`;
   }catch(error){command=null;preview.replaceChildren();status.textContent=error.message;}
  });
  preview.addEventListener('click',event=>{
   if(!command||!event.target.closest('[data-voice-apply]'))return;
   try{
    if(command.type==='letterhead')return PhoneIntake.start(command);
    if(command.type==='proofApproval')return ActionLists.openSpokenProof(command);
    if(!form.elements.article.value)throw Error('Kies eerst de juiste uitvoering.');
    PurchaseOrders.openSpokenDraft(form.elements.article.value,command.quantity);
   }catch(error){status.textContent=error.message;}
  });
 }
 document.addEventListener('click',event=>{
  if(event.target.closest?.('[data-open-voice-command]')&&!clientMode)open();
 });
 return {parse,matchingArticles};
})();
