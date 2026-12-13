// Readiness message and Outlook handoffs. The sender is chosen in Outlook.
const CompletionMail=(()=>{
 const logo='/assets/quote-logo-stunnenberg.png';
 const signature=['montageteam Stunnenberg','DSE Communicatie bv','Einsteinweg 8','6662 PW Elst (gld)','0481 35 00 48','info@stunnenberg.nl','www.stunnenberg.nl'];

 function draft(details,partial,now=new Date()){
  const date=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',day:'numeric',month:'long',year:'numeric'}).format(now);
  const specifications=[
   'Ordernummer: '+details.orderNumber,
   'Orderomschrijving: '+details.title,
   details.reference?'Uw referentie: '+details.reference:'',
   details.subject?'Regelomschrijving: '+details.subject:''
  ].filter(Boolean).join('\n');
  const delivery=partial
   ? 'Deze gereedmelding betreft het afgeronde deel van de order.'
   : details.deliveryBlocked
    ? 'We nemen contact met u op zodra ophalen, verzenden of afleveren mogelijk is.'
    : 'De order is klaar voor ophalen, verzenden of afleveren zoals bij de opdracht is afgesproken.';
  return {
   to:details.recipient,
   cc:details.cc,
   subject:'Gereedmelding order '+details.orderNumber,
   body:[
    'Elst, '+date,
    'Beste '+(details.contact||'klant')+',',
    'Hierbij bevestigen wij dat (een deel van) uw order met onderstaande specificaties gereed is.',
    specifications,
    delivery,
    'Heeft u nog vragen? Neem dan gerust contact met ons op.'
   ].join('\n\n')
  };
 }

 function signatureHtml(source=logo){
  return `<p>Met vriendelijke groet,<br><strong>${esc(signature[0])}</strong></p><p>${signature.slice(1).map(esc).join('<br>')}</p><img src="${esc(source)}" width="160" alt="Stunnenberg">`;
 }
 function outlookUrl(message){
  const url=new URL('https://outlook.office.com/mail/deeplink/compose');
  url.search=new URLSearchParams({to:message.to,subject:message.subject,body:message.body+'\n\nMet vriendelijke groet,\n'+signature.join('\n')});
  if(message.cc)url.searchParams.set('cc',message.cc);
  return url.href;
 }

 function base64(bytes){
  let binary='';
  for(const byte of bytes)binary+=String.fromCharCode(byte);
  return btoa(binary);
 }
 const encoded=value=>base64(new TextEncoder().encode(value));
 const mimeLines=value=>value.match(/.{1,76}/g)?.join('\r\n')||'';

 function eml(message,logoBytes){
  const subject=message.subject.match(/.{1,11}/gu).map(part=>'=?UTF-8?B?'+encoded(part)+'?=').join('\r\n ');
  const html='<html><body>'+esc(message.body).replace(/\r?\n/g,'<br>')+signatureHtml('cid:stunnenberg-logo')+'</body></html>';
  const boundary='stunnenberg-montage-concept';
  return [
   'X-Unsent: 1','To: '+message.to,...(message.cc?['Cc: '+message.cc]:[]),'Subject: '+subject,'MIME-Version: 1.0',
   'Content-Type: multipart/related; boundary="'+boundary+'"','',
   '--'+boundary,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',
   mimeLines(encoded(html)),
   '--'+boundary,'Content-Type: image/png; name="stunnenberg.png"','Content-Transfer-Encoding: base64',
   'Content-ID: <stunnenberg-logo>','Content-Disposition: inline; filename="stunnenberg.png"','',
   mimeLines(base64(logoBytes)),'--'+boundary+'--',''
  ].join('\r\n');
 }

 return {logo,draft,signatureHtml,outlookUrl,eml};
})();
