// Verpakking middel. The selected address is used for this print only.
const OrderLabels=(()=>{
 const text=value=>typeof value==='string'||typeof value==='number'?String(value).trim():'';
 const first=(...values)=>values.map(text).find(value=>value&&!['0','—','-'].includes(value))||'';
 const reference=record=>first(record?.referentieklant,record?.REFERENTIEKLANT,record?.customerReference,record?.klantreferentie);
 const maxCopies=99;
 const route=value=>['drij','drukwerk'].includes(text(value).toLowerCase())?'drukwerk':'belettering';
 const addressText=(value,client)=>{
  if(typeof value==='string')return value.trim();
  if(!value||!first(value.street)||!first(value.city))return '';
  return [first(value.name,client),first(value.contact),value.street,[value.postalCode,value.city].map(text).filter(Boolean).join(' '),value.country].map(text).filter(Boolean).join('\n');
 };
 function details(line,header={},group={}){
  const accessHeader=group.sources?.find(source=>source.sourceTable==='t_belettering_orders');
  const numberedLine=/^(\d+)-\d+$/.exec(text(line.id));
  const number=first(line.orderNumber,line.ordernummer,header.orderNumber,group.number,numberedLine?.[1]);
  const client=first(line.client,header.client,group.client);
  const destination=typeof OrderAddresses==='undefined'?undefined:OrderAddresses.effectiveLineDestination?.(header,line,'shipping');
  const address=destination?addressText(destination.address,client):[line.verzendadres,line.executionMode==='verzenden'&&line.executionAddress,
   header.verzendadres,accessHeader?.verzendadres].map(value=>addressText(value,client)).find(Boolean)||'';
  const reset=Object.hasOwn(line.lineDestinations||{},'shipping')&&!destination;
  return {number,address:reset?'':address,
   title:first(line.algemene_omschrijving,line.generalDescription,header.title,line.orderTitle,group.description),
   description:first(line.orderregelOmschrijving,line.OrderregelOmschrijving,line.subject,line.description),
   reference:first(reference(line),reference(header),reference(accessHeader),accessHeader?.reference)};
 }

 function orderDetails(header={},group={},lines=[]){
  const accessHeader=group.sources?.find(source=>source.sourceTable==='t_belettering_orders');
  const client=first(header.client,group.client);
  const addresses=lines.map(line=>details(line,header,group).address);
  const standard=typeof OrderAddresses==='undefined'?null:OrderAddresses.orderDestination?.(header,'shipping');
  const sharedAddress=addresses.length&&addresses.every(address=>address===addresses[0])?addresses[0]:'';
  return {
   number:first(header.orderNumber,group.number),
   address:new Set(addresses).size>1?'':first(sharedAddress,standard?addressText(standard.address,client):
    first(addressText(header.verzendadres,client),addressText(accessHeader?.verzendadres,client))),
   title:first(header.title,header.algemene_omschrijving,header.generalDescription,accessHeader?.generalDescription,
    group.partial?group.description:'',...lines.map(line=>first(line.orderTitle,line.generalDescription,line.algemene_omschrijving))),
   reference:first(reference(header),reference(accessHeader),accessHeader?.reference)
  };
 }

 function button(line,groupKey=''){
  if(clientMode||!line?.id)return '';
  return `<button class="btn small" type="button" data-order-label="${esc(line.id)}" data-label-group="${esc(groupKey)}" data-label-route="${route(line.route)}">Regeletiket afdrukken</button>`;
 }
 function orderButton(number,groupKey='',workRoute=''){
  if(clientMode||!first(number))return '';
  return `<button class="btn small" type="button" data-label-order="${esc(number)}" data-label-group="${esc(groupKey)}" data-label-route="${workRoute?route(workRoute):''}">Orderetiket afdrukken</button>`;
 }
 function open({order,id,key,workRoute}){
  if(clientMode)return;
  const group=key&&typeof OrderSearch!=='undefined'?OrderSearch.find(key):null;
  const orders=(db.orders||[]).filter(row=>!workRoute||route(row.route)===workRoute);
  const line=id&&(key?group?.lines.find(row=>String(row.id)===String(id))?.order:orders.find(row=>String(row.id)===String(id)));
  const number=first(group?.number,order,line?.orderNumber,/^(\d+)-\d+$/.exec(text(line?.id))?.[1]);
  const header=(db.orderHeaders||[]).find(row=>!group?.partial&&Number(number)>0&&String(row.orderNumber)===number);
  const lines=order&&(group?group.lines.map(row=>row.order).filter(Boolean):orders.filter(row=>first(row.orderNumber,/^(\d+)-\d+$/.exec(text(row.id))?.[1])===number));
  if((key&&!group)||(id&&!line)||(order&&!group&&!header&&!lines.length)){
   toast('De ordergegevens zijn niet beschikbaar. Open de order opnieuw.');return;
  }
  const data=order?orderDetails(header,{...group,number},lines):details(line,header,group||{});
  if(!data.number){toast('Er is geen ordernummer beschikbaar voor dit etiket.');return;}
  const type=order?'Orderetiket':'Regeletiket';
  showModal(type+' · '+data.number,`<form id="order-label-form">
   ${line?`<p>${esc(line.id)} · ${esc(data.description)}</p>`:''}
   <label><span class="label">Verzendadres</span><textarea class="field" name="address" rows="5" required maxlength="700">${esc(data.address)}</textarea></label>
   <label><span class="label">Klantreferentie (optioneel)</span><input class="field" name="reference" value="${esc(data.reference)}" maxlength="240"></label>
   <label><span class="label">Aantal etiketten</span><input class="field" type="number" name="copies" min="1" max="${maxCopies}" step="1" value="1" required></label>
   <p class="subtext">Controleer het verzendadres. Aanpassingen gelden alleen voor dit etiket.</p>
   <div class="actions"><button type="submit" class="btn primary">Afdrukvoorbeeld openen</button><button type="button" class="btn" data-action="close">Sluiten</button></div>
  </form>`);
  const form=document.querySelector('#order-label-form');
  form?.addEventListener('submit',event=>{
   event.preventDefault();
   const values=new FormData(form),address=text(values.get('address'));
   if(!address){toast('Vul het verzendadres in.');return;}
   const copies=Number(values.get('copies'));
   if(!Number.isInteger(copies)||copies<1||copies>maxCopies){toast('Kies 1 tot en met '+maxCopies+' etiketten.');return;}
   print({...data,type,copies,address,reference:text(values.get('reference'))});
  });
 }

 function documentHtml(data,logo){
  const heading=`Onze order: ${data.number}${data.title?' '+data.title:''}`;
  const copies=data.copies??1;
  const label=`<main><div class="logo"><img src="${esc(logo)}" alt="Stunnenberg"></div><h1>Alsjeblieft: je bestelling!!</h1>
   <div class="recipient">${esc(data.address)}</div>
   <div class="order">${esc(heading)}${data.description?`<br><br>details: ${esc(data.description)}`:''}</div>
   <div class="reference">${esc(data.reference)}</div>
   <footer><div>Afz.: DSE Communicatie bv<br>Einsteinweg 8<br>6662 PW Elst (gld)<br>Nederland</div></footer></main>`;
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(data.type||'Verpakkingsetiket')} ${esc(data.number)}</title>
   <style>
    @page{size:102mm 152mm;margin:5mm}
    *{box-sizing:border-box}body{margin:0;font:11pt/1.25 Arial,sans-serif;color:#000}
    main{width:90mm;height:140mm;display:grid;grid-template-rows:22mm 9mm 30mm minmax(0,1fr) 13mm 21mm;border:1px solid;overflow-wrap:anywhere;break-inside:avoid}
    .logo{display:flex;justify-content:center;padding:1mm}
    .logo img{display:block;width:64%;height:100%;object-fit:contain;filter:grayscale(1) contrast(1.65)}
    h1{display:flex;align-items:center;margin:0;padding:0 2.5mm;background:#000;color:#fff;font-size:12pt;font-weight:400;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    .recipient,.order,.reference{margin:1.5mm 2mm 0;padding:1.5mm;border-top:1px solid;white-space:pre-wrap;overflow:hidden}
    .recipient{font-weight:700;border-top:0}.reference{font-style:italic}
    footer{display:grid;place-content:center;padding:1mm 2mm;border-top:1px solid;text-align:center;font-weight:700;font-size:9pt}
    @media screen{body{padding:12px}main+main{display:none}button{padding:9px 14px}}
    @media print{main{margin:1mm 0 0 1mm}main+main{break-before:page}aside{display:none}body.label-overflow main{display:none}body.label-overflow aside{display:block}body.label-overflow aside>:not([role=alert]){display:none}}
   </style></head><body>
   ${label.repeat(copies)}<aside>
   <p>${copies} ${copies===1?'etiket':'etiketten'} in deze afdrukopdracht. Laat het aantal exemplaren in het printervenster op 1.</p>
   <p>Kies Brother QL-1110NWB, papier 102 × 152 mm, staand, schaal 100%. Schakel kop- en voetteksten van de browser uit.</p>
   <p role="alert" hidden>De tekst past niet volledig op één etiket. Kort de adres- of referentietekst in of controleer de orderomschrijving.</p>
   <button type="button" id="print-label">Afdrukken</button></aside>
   <script>
    function fitLabel(){
     document.body.classList.remove('label-overflow');
     let overflow=false;
     for(const field of document.querySelectorAll('.recipient,.order,.reference')){
      if(!field.clientHeight)continue;
      field.style.fontSize='';
      for(let size=11;size>=8&&field.scrollHeight>field.clientHeight+1;size-=.5)field.style.fontSize=size+'pt';
      overflow=overflow||field.scrollHeight>field.clientHeight+1;
     }
     document.body.classList.toggle('label-overflow',overflow);
     document.querySelector('[role=alert]').hidden=!overflow;
     document.querySelector('#print-label').disabled=overflow;
     return !overflow;
    }
    fitLabel();
    window.addEventListener('beforeprint',fitLabel);
    document.querySelector('#print-label').addEventListener('click',()=>{if(fitLabel())window.print();});
   </script>
   </body></html>`;
 }
 function print(data){
  const preview=window.open('','_blank');
  if(!preview){toast('Sta pop-ups voor het portaal toe om het afdrukvoorbeeld te openen.');return;}
  preview.opener=null;
  preview.document.write(documentHtml(data,new URL('/assets/quote-logo-stunnenberg.png',window.location.origin).href));
  preview.document.close();
 }
 document.addEventListener('click',event=>{
  const target=event.target.closest?.('[data-order-label],[data-label-order]');
  if(target)open({order:target.dataset.labelOrder,id:target.dataset.orderLabel,key:target.dataset.labelGroup,workRoute:target.dataset.labelRoute});
 });
 return {button,orderButton,details,orderDetails,documentHtml};
})();
