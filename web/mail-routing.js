// Set this address to an empty string when the Werkportaal goes live with customer mail.
const MailRouting=(()=>{
 const testRecipient='info@stunnenberg.nl';
 const notice=testRecipient?'Testmail gaat alleen naar '+testRecipient+'.':'';

 function route(message){
  if(!testRecipient)return message;
  const subject=message.subject||'Bericht van Stunnenberg';
  return {...message,to:testRecipient,cc:'',bcc:'',subject:'[TEST] '+subject};
 }

 function mailto(message){
  const {to,cc,bcc,subject,body}=route(message);
  const fields={cc,bcc,subject,body};
  const query=new URLSearchParams(Object.entries(fields).filter(([,value])=>value)).toString().replace(/\+/g,'%20');
  return 'mailto:'+encodeURIComponent(to)+(query?'?'+query:'');
 }

 return {testRecipient,notice,route,mailto};
})();
