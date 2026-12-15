const InvoicePaymentMail=(()=>{
 const paymentHosts=new Set(['pay.mollie.com','payment-links.mollie.com','checkout.mollie.com']);
 const emailAddress=/^[^\s@,;<>"\\]+@[^\s@,;<>"\\]+\.[^\s@,;<>"\\]+$/u;

 function paymentLink(value){
  let link;
  try{link=new URL(value.trim());}catch{}
  if(!link||link.protocol!=='https:'||!paymentHosts.has(link.hostname)||link.username||link.password||link.port||link.pathname==='/')
   throw Error('Plak de HTTPS-betaallink van deze factuur uit Mollie.');
  return link.href;
 }

 function draft({to,cc='',contact='',number,link,pdf}){
  to=to.trim();
  cc=cc.trim();
  number=number.trim();
  if(!MailRouting.testRecipient&&(!emailAddress.test(to)||cc&&!emailAddress.test(cc)))throw Error('Vul per veld één geldig e-mailadres in.');
  if(!number||number.length>40||/[\r\n]/.test(number))throw Error('Vul het factuurnummer in.');
  if(!(pdf instanceof Uint8Array)||new TextDecoder().decode(pdf.subarray(0,5))!=='%PDF-')
   throw Error('Kies de definitieve factuur-pdf.');
  const url=paymentLink(link);
  const title='Uw factuur '+number+' van Stunnenberg';
  const file='Factuur-'+number.replace(/[^\p{L}\p{N}-]+/gu,'-').replace(/[^a-zA-Z0-9-]/g,'-');
  const html=`<!doctype html><html lang="nl"><body style="font:16px/1.5 Arial,sans-serif;color:#171717">
   <p>Beste ${esc(contact.trim()||'klant')},</p>
   <p>In de bijlage vindt u factuur ${esc(number)} van Stunnenberg.</p>
   <p><a href="${esc(url)}" style="display:inline-block;padding:10px 16px;border-radius:6px;background:#ffcc00;color:#171717;font-weight:bold;text-decoration:none">Betaal direct</a></p>
   <p>U kunt ook overboeken met de bankgegevens op de factuur.</p>
   <p>Met vriendelijke groet,<br>Team Stunnenberg</p>
   </body></html>`;
  return {name:file+'.eml',content:QuoteMailFile.eml({
   to,cc:cc.toLowerCase()===to.toLowerCase()?'':cc,subject:title,html,attachments:[{name:file+'.pdf',data:pdf}]
  })};
 }

 function form({recipient='',cc='',contact=''}={}){
  return `<form class="box" data-invoice-payment-mail>
   <h3>Factuurmail maken met Betaal direct</h3>
   ${MailRouting.notice?`<p class="note">${MailRouting.notice}</p>`:''}
   <div class="form-grid">
    <label><span class="label">Factuurnummer</span><input class="field" name="number" maxlength="40" required></label>
    <label><span class="label">Factuurmailadres</span><input class="field" name="to" type="email" maxlength="254" value="${esc(recipient)}" required></label>
    <label><span class="label">CC</span><input class="field" name="cc" type="email" maxlength="254" value="${esc(cc)}"></label>
    <label><span class="label">Contactpersoon</span><input class="field" name="contact" maxlength="120" value="${esc(contact)}"></label>
    <label><span class="label">Mollie-betaallink van deze factuur</span><input class="field" name="link" type="url" required></label>
    <label><span class="label">Definitieve factuur-pdf</span><input class="field" name="pdf" type="file" accept=".pdf,application/pdf" required></label>
   </div>
   <p class="subtext">Controleer in Mollie of het factuurnummer en het te betalen bedrag bij de pdf horen. Open daarna het gedownloade concept in je mailprogramma.</p>
   <p role="status" data-invoice-payment-status></p>
   <div class="actions"><button class="btn primary" type="submit">Mailconcept downloaden</button></div>
  </form>`;
 }

 document.addEventListener('click',event=>{
  if(clientMode||!event.target.closest?.('[data-open-invoice-payment-mail]'))return;
  showModal('Factuurmail met Betaal direct',form());
 });

 document.addEventListener('submit',async event=>{
  const target=event.target;
  if(clientMode||!target.matches?.('[data-invoice-payment-mail]'))return;
  event.preventDefault();
  const status=target.querySelector('[data-invoice-payment-status]'),button=target.querySelector('[type=submit]');
  const fields=Object.fromEntries(new FormData(target));
  button.disabled=true;
  status.textContent='';
  try{
   if(!fields.pdf?.size)throw Error('Kies de definitieve factuur-pdf.');
   const pdf=new Uint8Array(await fields.pdf.arrayBuffer());
   if(!target.isConnected)return;
   QuoteMailFile.download(draft({...fields,pdf}));
   status.textContent='Mailconcept gedownload. Open het in je mailprogramma.';
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
 });

 return {form,draft};
})();
