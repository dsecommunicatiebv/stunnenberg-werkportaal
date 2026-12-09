const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

(()=>{
 const root=document.querySelector('#intake-wizard-root');if(!root)return;
 IntakeWizard.mount(root,{onSubmit(r){
  let db;try{db=JSON.parse(localStorage.getItem('dse-prototype-v1')||'null');if(!db?.requests)db={requests:[],orders:[]};db.requests.unshift(r);IntakeWizard.ensureReferences(db);localStorage.setItem('dse-prototype-v1',JSON.stringify(db));}catch(err){throw Error('De aanvraag kon niet in deze browser worden bewaard. Je invoer staat er nog; probeer opnieuw.');}
  root.hidden=true;const success=document.querySelector('#success');success.hidden=false;success.innerHTML='<span class="eyebrow">BEDANKT VOOR JE IDEE</span><h2>Je demoaanvraag is vastgelegd</h2><p>Referentie: <strong>'+esc(r.reference||r.id)+'</strong></p><p>Je vindt de aanvraag in het werkportaal onder Aanvragen. Er is nog geen definitieve bestelling geplaatst.</p><p>Deze demo heeft geen e-mail verstuurd en geen account aangemaakt. De aanvraag is alleen in deze browser bewaard.</p>'+(r.accountRequested?'<p class="note">Je accountwens is vastgelegd. Je maakt hiermee nog geen account aan.</p>':'')+'<a class="btn primary" href="/">Bekijk het werkportaal</a> <a class="btn" href="aanvraag.html">Nog een aanvraag</a>';success.scrollIntoView({block:'start'});return true;
 }});
})();
