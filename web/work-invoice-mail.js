const WorkInvoiceMail=(()=>{
 let active;
 const invoiceNumber=/^(?:WP-20\d{2}-\d{6}|[BDC]fac-\d{2}-\d{4})$/;
 const emailAddress=/^[^\s@,;<>"\\]+@[^\s@,;<>"\\]+\.[^\s@,;<>"\\]+$/u;

 function validRecipient(invoice){
  return invoiceNumber.test(invoice.number)&&emailAddress.test(MailRouting.testRecipient||invoice.address?.invoiceEmail||'');
 }

 function form(invoice,documents){
  active={invoice,documents};
  if(!validRecipient(invoice))return '<p>Voor deze factuur is geen geldig factuurmailadres vastgelegd.</p>';
  return `<form class="box" id="work-invoice-mail" data-invoice-number="${esc(invoice.number)}" hidden>
   <h3>Factuur mailen</h3>
   <p>Aan: <strong>${esc(MailRouting.testRecipient||invoice.address?.invoiceEmail)}</strong></p>
   <label><span class="label">Opgeslagen pdf van factuur ${esc(invoice.number)}</span>
    <input class="field" type="file" name="pdf" accept=".pdf,application/pdf" required></label>
   <p>Bijlagen: factuur-pdf, XML-factuur (UBL 2.1), ${documents.map(document=>esc(document.name)).join(' en ')}.</p>
   <p>Open het gedownloade mailconcept in Outlook en klik daar op Verzenden.</p>
   <p role="status" data-work-invoice-mail-status></p>
   <div class="actions">
    <button class="btn primary" type="submit">Outlook-concept maken</button>
    <button class="btn" type="button" data-work-invoice-print>Pdf opslaan</button>
   </div>
  </form>`;
 }

 async function checkedPdf(file,number){
  if(!file?.size)throw Error('Kies de opgeslagen factuur-pdf.');
  const {readPdf}=await import('./foil-pdf.mjs');
  const {doc,destroy}=await readPdf(file);
  try{
   const page=await doc.getPage(1);
   const {items}=await page.getTextContent();
   const text=items.map(item=>item.str||'').join(' ').replace(/\s*-\s*/g,'-');
   const printedNumber=text.match(/\bfactuur:\s*(WP-20\d{2}-\d{6}|[BDC]fac-\d{2}-\d{4})(?![\w-])/i)?.[1];
   if(printedNumber?.toLowerCase()!==number.toLowerCase())throw Error('Kies de pdf waarop factuurnummer '+number+' staat.');
   return new Uint8Array(await file.arrayBuffer());
  }finally{await destroy();}
 }

 async function documentAttachment({name,path}){
  const response=await fetch(path,{credentials:'same-origin'});
  if(!response.ok||!response.headers.get('content-type')?.startsWith('application/pdf'))throw Error(name+' kon niet worden bijgevoegd.');
  return {name:path.split('/').at(-1),data:new Uint8Array(await response.arrayBuffer())};
 }

 async function prepare(file,{invoice,documents}){
  if(!validRecipient(invoice))throw Error('Factuurnummer of factuurmailadres ontbreekt.');
  const number=invoice.number,recipient=invoice.address.invoiceEmail;
  const pdf=await checkedPdf(file,number);
  const [{workInvoiceXml},...extra]=await Promise.all([
   import('./work-invoice-xml.mjs'),...documents.map(documentAttachment)
  ]);
  const title='Uw factuur '+number+' van Stunnenberg';
  const base='Factuur-'+number;
  const html=`<!doctype html><html lang="nl"><body>
   <p>Beste relatie,</p><p>In de bijlage vindt u factuur ${esc(number)} van Stunnenberg.</p>
   <p>Met vriendelijke groet,<br>Administratie Stunnenberg</p>
  </body></html>`;
  return {name:base+'.eml',content:QuoteMailFile.eml({to:recipient,subject:title,html,attachments:[{name:base+'.pdf',data:pdf},
   {name:base+'.xml',type:'application/xml',data:new TextEncoder().encode(workInvoiceXml(invoice))},...extra]})};
 }

 function open(button){
  const form=document.getElementById('work-invoice-mail');
  if(!form)return;
  form.hidden=false;
  button.setAttribute('aria-expanded','true');
  form.elements.pdf.focus();
 }

 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(clientMode||form.id!=='work-invoice-mail')return;
  event.preventDefault();
  const button=form.querySelector('button[type="submit"]'),status=form.querySelector('[data-work-invoice-mail-status]');
  if(button.disabled)return;
  button.disabled=true;
  status.textContent='Factuur-pdf controleren…';
  try{
   const current=active;
   if(current?.invoice.number!==form.dataset.invoiceNumber)throw Error('Open de definitieve factuur opnieuw.');
   const draft=await prepare(form.elements.pdf.files[0],current);
   if(!form.isConnected)return;
   QuoteMailFile.download(draft);
   status.textContent='Open het gedownloade concept in Outlook om de factuur te verzenden.';
  }catch(error){status.textContent=error.message||'Het mailconcept kon niet worden gemaakt.';}
  finally{button.disabled=false;}
 });

 return {validRecipient,form,open};
})();
