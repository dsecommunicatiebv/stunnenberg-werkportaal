// Build the attachment from the same rendered offer used by the portal.
const QuoteMailFile=(()=>{
 const logoPath='assets/quote-logo-stunnenberg.png';
 const signaturePath='assets/email-signature-arnoud-bedrijfswagenplus.png?v=accessoires';
 let library;
 function loadPdf(){
  if(globalThis.PDFLib)return Promise.resolve(globalThis.PDFLib);
  if(!library)library=new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   script.src='vendor/pdf-lib/pdf-lib.min.js';
   script.onload=()=>globalThis.PDFLib?resolve(globalThis.PDFLib):reject(Error('De PDF-module kon niet worden geladen.'));
   script.onerror=()=>reject(Error('De PDF-module kon niet worden geladen.'));
   document.head.append(script);
  }).catch(error=>{library=null;throw error;});
  return library;
 }
 async function bytes(path,name){
  const response=await fetch(path,{credentials:'same-origin'});
  if(!response.ok)throw Error(name+' kon niet worden opgehaald.');
  return new Uint8Array(await response.arrayBuffer());
 }
 const text=node=>Array.from(node?.childNodes||[],child=>child.nodeName==='BR'?'\n':
  child.nodeType===3?child.textContent:child.nodeName==='P'?'\n'+text(child):text(child)).join('').trim();
 async function pdf(root,pdfLib,logo,{personalLink}={}){
  const {PDFDocument,StandardFonts,rgb}=pdfLib;
  const doc=await PDFDocument.create();
  const regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const image=await doc.embedPng(logo);
  const width=595.28,height=841.89,left=39,right=width-left;
  let page,y;
  function next(){page=doc.addPage([width,height]);y=height-45;}
  next();
  page.drawImage(image,{x:right-120,y:y-120*image.height/image.width,width:120,height:120*image.height/image.width});
  y-=55;
  const encode=(value,font)=>Array.from(value.normalize('NFC'),letter=>{
   if(letter==='\n')return letter;
   try{font.encodeText(letter);return letter;}catch{return '?';}
  }).join('');
  function wrap(value,max,font,size){
   const result=[];
   for(const paragraph of encode(value,font).split('\n')){
    let line='';
    for(const word of paragraph.split(/\s+/).filter(Boolean)){
     const joined=line?line+' '+word:word;
     if(font.widthOfTextAtSize(joined,size)<=max){line=joined;continue;}
     if(line)result.push(line);
     line='';
     for(const char of word){
      if(line&&font.widthOfTextAtSize(line+char,size)>max){result.push(line);line='';}
      line+=char;
     }
    }
    result.push(line);
   }
   return result;
  }
  const footerColumns=[...root.querySelectorAll('.quote-footer > div')];
  const columnWidth=(right-left-20)/4;
  const footerLines=footerColumns.map(node=>{
   const emphasis=text(node.querySelector?.('strong'));
   return text(node).split('\n').flatMap(paragraph=>{
    const font=emphasis&&paragraph.trim()===emphasis?bold:regular;
    return wrap(paragraph,columnWidth-6,font,7).map(value=>({value,font}));
   });
  });
  const footerBottom=35,footerHeight=Math.max(0,...footerLines.map(lines=>lines.length))*10+26;
  const footerTop=footerBottom+footerHeight,pageNumberY=footerBottom+7,contentBottom=footerTop+18;
  function put(value,{x=left,max=right-x,size=10,font=regular,gap=0}={}){
   if(!value)return;
   for(const line of wrap(value,max,font,size)){
    if(y<contentBottom)next();
    if(line)page.drawText(line,{x,y,font,size});
    y-=size+4;
   }
   y-=gap;
  }
  function rightText(value,size=10,font=regular){
   const safe=encode(value,font);
   if(safe)page.drawText(safe,{x:right-font.widthOfTextAtSize(safe,size),y,size,font});
  }
  const get=selector=>text(root.querySelector(selector));
  put(get('.quote-recipient'),{max:360,gap:18});
  put(get('.quote-date'),{gap:8});
  put(get('.quote-number'),{font:bold,size:16,gap:2});
  put(get('.quote-state').replace(/^Concept(?:\s*·\s*)?/,'').trim(),{size:9,gap:3});
  put(get('.quote-intro'),{gap:9});
  put(get('.quote-project'),{font:bold,size:12,gap:4});
  page.drawLine({start:{x:left,y:y+8},end:{x:right,y:y+8},thickness:.6});
  rightText('kosten in €',9);
  put('#     artikelomschrijving',{size:9,font:bold,gap:4});
  for(const row of root.querySelectorAll('.quote-items tbody tr')){
   const number=text(row.querySelector('.quote-line-number')),amount=text(row.querySelector('.quote-line-price'));
   const title=text(row.querySelector('.quote-line-title'));
   if(y<contentBottom)next();
   page.drawText(encode(number,regular),{x:left,y,font:regular,size:10});
   rightText(amount);
   const x=left+23,max=right-x-86;
   put(title,{x,max,font:bold});
   for(const detail of row.querySelectorAll('.quote-description > p, .quote-description .quote-spec')){
    const value=detail.matches('.quote-spec')?[...detail.childNodes].map(child=>
     child.nodeType===3?child.textContent.trim():text(child)).filter(Boolean).join(' '):text(detail);
    put(value,{x,max,size:9});
   }
   y-=7;
  }
  const totals=[...root.querySelectorAll('.quote-amount-summary > div')].filter(node=>!node.matches('.quote-vat-controls'));
  if(y<contentBottom+16*Math.max(0,totals.length-1))next();
  page.drawLine({start:{x:left,y:y+8},end:{x:right,y:y+8},thickness:.6});
  for(const row of totals){
   const label=text(row.querySelector('span')),amount=text(row.querySelector('strong'));
   if(!label||!amount)continue;
   const font=row.matches('.quote-grand-total')?bold:regular;
   rightText(amount,10,font);
   const safe=encode(label,font);
   page.drawText(safe,{x:right-100-font.widthOfTextAtSize(safe,10),y,font,size:10});
   y-=16;
  }
  y-=9;
  for(const paragraph of root.querySelectorAll('.quote-conditions p:not(.quote-prototype)'))put(text(paragraph),{size:9});
  if(personalLink){
   const height=29,size=10;
   if(y-height-10<contentBottom)next();
   const bottom=y-height-10;
   let x=left;
   const yellow=rgb(250/255,196/255,0),black=rgb(17/255,17/255,17/255);
   for(const [label,mode] of [
    ['Offerte goedkeuren','akkoord'],
    ['Wijziging doorgeven','wijziging']
   ]){
    const buttonWidth=bold.widthOfTextAtSize(label,size)+28;
    page.drawRectangle({x,y:bottom,width:buttonWidth,height,color:yellow});
    page.drawText(label,{x:x+14,y:bottom+10,font:bold,size,color:black});
    const annotation=doc.context.obj({Type:'Annot',Subtype:'Link',Rect:[x,bottom,x+buttonWidth,bottom+height],
     Border:[0,0,0],H:'I',A:{Type:'Action',S:'URI',URI:pdfLib.PDFString.of(personalLink+'/'+mode)}});
    page.node.addAnnot(doc.context.register(annotation));
    x+=buttonWidth+10;
   }
  }
  const sheets=doc.getPages();
  sheets.forEach((sheet,index)=>{
   sheet.drawRectangle({x:left-5,y:footerBottom,width:right-left+10,height:footerHeight,color:rgb(1,.69,.16)});
   footerLines.forEach((lines,column)=>lines.forEach(({value,font},lineIndex)=>{
    if(value)sheet.drawText(value,{x:left+column*(columnWidth+6),y:footerTop-12-lineIndex*10,size:7,font});
   }));
   const number='Pagina '+(index+1)+' van '+sheets.length,size=8;
   sheet.drawText(number,{x:(width-regular.widthOfTextAtSize(number,size))/2,y:pageNumberY,size,font:regular});
  });
  return doc.save();
 }
 function base64(data){
  let binary='';
  for(let i=0;i<data.length;i+=8192)binary+=String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(binary);
 }
 const encode=value=>base64(new TextEncoder().encode(value));
 const fold=value=>value.match(/.{1,76}/g)?.join('\r\n')||'';
 function eml(message){
  const {to,cc,bcc,subject,html,attachments,signature}=MailRouting.route(message);
  const boundary='stunnenberg-'+crypto.randomUUID();
  const related=boundary+'-related';
  const encodedSubject=subject.match(/.{1,11}/gu).map(part=>'=?UTF-8?B?'+encode(part)+'?=').join('\r\n ');
  const content=['X-Unsent: 1','To: '+to,...(cc?['Cc: '+cc]:[]),...(bcc?['Bcc: '+bcc]:[]),'Subject: '+encodedSubject,'MIME-Version: 1.0',
   'Content-Type: multipart/mixed; boundary="'+boundary+'"','','--'+boundary];
  if(signature)content.push('Content-Type: multipart/related; type="text/html"; boundary="'+related+'"','','--'+related);
  content.push('Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',fold(encode(html)));
  if(signature)content.push('--'+related,'Content-Type: image/png','Content-Transfer-Encoding: base64',
   'Content-ID: <stunnenberg-signature>','Content-Disposition: inline','',fold(base64(signature)),'--'+related+'--');
  for(const file of attachments)content.push('--'+boundary,'Content-Type: '+(file.type==='application/xml'?'application/xml':'application/pdf')+'; name="'+file.name+'"',
   'Content-Transfer-Encoding: base64','Content-Disposition: attachment; filename="'+file.name+'"','',fold(base64(file.data)));
  content.push('--'+boundary+'--','');
  return content.join('\r\n');
 }
 const archivePaths={
  Belettering:String.raw`S:\Stundat\Stunpdfs\Beletteringen\offreren_PDF\offertes_actueel`,
  Drukwerk:String.raw`S:\Stundat\Stunpdfs\Drij\offreren_PDF\offertes_actueel`
 };
 function fileDetails(model){
  const routes=new Set(model.lines.map(line=>line.route).filter(route=>Object.hasOwn(archivePaths,route)));
  const route=routes.size===1?routes.values().next().value:null;
  const number=String(model.number).replace(/[^a-zA-Z0-9-]+/g,'-');
  const annual=/^[BDC]off-\d{2}-\d{4}$/.test(number),version=Number(model.version)||1;
  const reference=/^[1-9]\d{0,5}$/.test(number)||annual&&version>1?number+'-'+version:number;
  const name='Offerte-'+reference;
  return {
   mailName:name+'.eml',
   pdfName:annual?reference+'.PDF':route?(route==='Belettering'?'Belof_':'DrijOf_')+reference+'.PDF':name+'.pdf',
   pickerId:route==='Belettering'?'stunnenberg-belettering':route==='Drukwerk'?'stunnenberg-drukwerk':'stunnenberg-offertes',
   archives:route?[{route,path:archivePaths[route]}]:Object.entries(archivePaths).map(([route,path])=>({route,path}))
  };
 }
 async function preparePdf(model,options){
  const [pdfLib,logo,offerModel]=await Promise.all([
   loadPdf(),bytes(logoPath,'Het logo'),QuoteLetter.ensureRecipient(model)
  ]);
  const root=new DOMParser().parseFromString(QuoteLetter.render(offerModel,{editing:false}),'text/html');
  const details=fileDetails(model);
  return {name:details.pdfName,pickerId:details.pickerId,data:await pdf(root,pdfLib,logo,options)};
 }
 async function prepareOrderConfirmation({to,subject,html,documentHtml,fileName}){
  const [pdfLib,logo,terms]=await Promise.all([
   loadPdf(),bytes(logoPath,'Het logo'),bytes('assets/documents/Stunnenberg_leveringsvoorwaarden.pdf','De leveringsvoorwaarden')
  ]);
  const root=new DOMParser().parseFromString(documentHtml,'text/html');
  const document=await pdf(root,pdfLib,logo);
  const attachments=[{name:fileName+'.pdf',data:document},{name:'Stunnenberg_leveringsvoorwaarden.pdf',data:terms}];
  return {name:fileName+'.eml',content:eml({to,subject,html,attachments})};
 }
 async function prepare(model,draft,html,documents,preparedOffer){
  const [offer,signature,files]=await Promise.all([
   preparedOffer||preparePdf(model),draft.signature?bytes(signaturePath,'De handtekening'):null,
   Promise.all(documents.map(async doc=>({name:doc.name,data:await bytes(doc.path,doc.label)})))
  ]);
  const details=fileDetails(model);
  const to=draft.to.trim(),cc=draft.cc?.trim();
  return {name:details.mailName,pdf:offer,content:eml({to,cc:cc?.toLowerCase()===to.toLowerCase()?'':cc,subject:draft.subject.trim(),html,attachments:[offer,...files],signature})};
 }
 function download(file,type='message/rfc822'){
  const url=URL.createObjectURL(new Blob([file.data??file.content],{type}));
  const link=document.createElement('a');link.href=url;link.download=file.name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
 const archiveHandles=new Map();
 function canLinkArchive(file){
  return !!file?.pickerId&&file.pickerId!=='stunnenberg-offertes'&&typeof window.showDirectoryPicker==='function';
 }
 function archiveStorage(id,folder){
  if(!globalThis.indexedDB)return Promise.resolve();
  const write=folder!==undefined;
  return new Promise((resolve,reject)=>{
   const request=indexedDB.open('stunnenberg-offertemappen',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('mappen');
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>reject(Error('De opgeslagen offertemap kan niet worden geladen.'));
   request.onsuccess=()=>{
    const db=request.result;
    const transaction=db.transaction('mappen',write?'readwrite':'readonly'),store=transaction.objectStore('mappen');
    const operation=write?store.put(folder,id):store.get(id);
    transaction.oncomplete=()=>{db.close();resolve(operation.result);};
    transaction.onabort=()=>{db.close();reject(transaction.error);};
   };
  });
 }
 async function linkArchive(file){
  const folder=await window.showDirectoryPicker({id:file.pickerId,mode:'readwrite'});
  if(folder.name.toLowerCase()!=='offertes_actueel')throw Error('Kies de map offertes_actueel voor deze werkroute.');
  archiveHandles.set(file.pickerId,folder);
  await archiveStorage(file.pickerId,folder).catch(()=>{});
  return folder;
 }
 async function writePdf(handle,file){
  const stream=await handle.createWritable();
  try{await stream.write(file.data);await stream.close();}
  catch(error){await stream.abort().catch(()=>{});throw error;}
  return 'Offerte-pdf opgeslagen.';
 }
 async function chooseFile(file,folder){
  if(typeof window.showSaveFilePicker!=='function'){
   download(file,'application/pdf');
   return 'De PDF is gedownload. Je kunt hem in de offertemap opslaan.';
  }
  const handle=await window.showSaveFilePicker({id:file.pickerId,suggestedName:file.name,...(folder?{startIn:folder}:{}),
   types:[{description:'PDF-bestand',accept:{'application/pdf':['.pdf']}}]});
  return writePdf(handle,file);
 }
 async function savePdf(file,{automatic=false}={}){
  if(automatic&&file.pickerId!=='stunnenberg-drukwerk')return '';
  if(!canLinkArchive(file))return automatic?'Deze browser kan de offertemap niet koppelen. Gebruik PDF opslaan.':chooseFile(file);
  let folder=archiveHandles.get(file.pickerId)||await archiveStorage(file.pickerId).catch(()=>null);
  if(folder){
   const access={mode:'readwrite'};
   if(await folder.queryPermission(access)!=='granted'){
    if(automatic)return 'Klik op PDF opslaan om schrijftoegang tot de drukwerkmap te geven.';
    if(await folder.requestPermission(access)!=='granted')throw Error('Geef schrijftoegang of kies de offertemap opnieuw.');
   }
   archiveHandles.set(file.pickerId,folder);
  }else{
   if(automatic)return 'Kies de drukwerkmap om de offerte-pdf op te slaan.';
   folder=await linkArchive(file);
  }
  try{await folder.getFileHandle(file.name);}
  catch(error){
   if(error.name!=='NotFoundError')throw error;
   return writePdf(await folder.getFileHandle(file.name,{create:true}),file);
  }
  if(automatic)return file.name+' bestaat al. Klik op PDF opslaan om het bestand te vervangen.';
  return chooseFile(file,folder);
 }
 return {loadPdf,prepare,preparePdf,prepareOrderConfirmation,download,savePdf,linkArchive,canLinkArchive,fileDetails,pdf,eml};
})();
