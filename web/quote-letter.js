// One letter template for the offer tab, combined draft offers and browser printing.
// Identity and prices come from app records; the supplied PDF is a visual reference only.
const QuoteLetter=(()=>{
 const recipientCache=new Map(),recipientPending=new Map();let checkSequence=0;
 const hasAddress=a=>!!(a&&(a.street||a.postalCode||a.city));
 function recipientKey(m){return String(m.head.customerNumber||'')+':'+String(m.head.id||'');}
 function recipientHtml(m){return `<strong>${esc(m.client)}</strong>${m.contact?'<br>t.a.v. '+esc(m.contact):''}${m.street?'<br>'+esc(m.street):''}${m.postalCity?'<br>'+esc(m.postalCity):''}${m.country?'<br>'+esc(m.country):''}${m.email?'<p>per mail aan: '+esc(m.email)+'</p>':''}${!m.street&&!m.postalCity?'<p class="quote-address-missing">Adresgegevens ontbreken bij deze aanvraag.</p>':''}`;}
 async function ensureRecipient(m){
  if(m.street&&m.postalCity)return m;
  const n=Number(m.head.customerNumber);if(!n||typeof Directory==='undefined'||(typeof clientMode!=='undefined'&&clientMode))return m;
  try{if(!recipientPending.has(n))recipientPending.set(n,Directory.customer(n).then(data=>{if(Number(data.customer?.number)===n)recipientCache.set(n,data.customer);}).finally(()=>recipientPending.delete(n)));await recipientPending.get(n);return {...m,...details(m.head,m.lines,m.isDossier)};}catch{return m;}
 }
 function refreshRecipient(m){ensureRecipient(m).then(updated=>{for(const node of document.querySelectorAll?.('[data-quote-recipient]')||[])if(node.dataset.quoteRecipient===recipientKey(m))node.innerHTML=recipientHtml(updated);});}

 function productionText(head){const fallback=head.poRequired===true,required=typeof CustomerRecords!=='undefined'?CustomerRecords.poRequired(head.customerNumber,fallback):fallback;return 'Productie start na uw akkoord op de te ontvangen proef'+(required?' en na ontvangst van het PO-nummer':'')+'.';}
 function details(head,lines,isDossier=false){const first=lines[0]||head,sameCustomer=Number(head.customerNumber)>0&&Number(first.customerNumber)===Number(head.customerNumber),address=hasAddress(head.customerAddress)?head.customerAddress:sameCustomer&&hasAddress(first.customerAddress)?first.customerAddress:recipientCache.get(Number(head.customerNumber))||{},p=head.prospectContact||{};return {head,lines,isDossier,client:head.client||first.client||'',contact:head.contactName||first.contactName||'',street:address.street||[p.street,p.houseNumber].filter(Boolean).join(' '),postalCity:[address.postalCode||p.postalCode,address.city||p.city].filter(Boolean).join(' '),country:address.country||p.country||'',email:head.contactEmail||first.contactEmail||p.email||'',title:head.title||head.subject||'',number:[head.quoteNumber,head.offertenummer].find(v=>/^(?:[1-9]\d{0,5}|[BDC]off-\d{2}-\d{4})$/.test(String(v??'').trim()))||'Nog geen offertenummer',reference:head.reference||'',version:head.deliveryHandoff?.revision||head.version||1,date:DateFields.show(head.quoteDate||head.sentAt||head.date||head.createdAt?.slice(0,10)||new Date().toISOString().slice(0,10)),po:head.po||'',status:head.status||'calc'};}
 function model(r){const dossier=typeof Dossiers==='undefined'?null:Dossiers.get(r.dossierId);return details(dossier?{...dossier,id:r.id,reference:r.reference,title:r.subject,subject:r.subject,quoteNumber:typeof QuoteNumbers!=='undefined'?QuoteNumbers.number(r):r.quoteNumber,offertenummer:r.offertenummer,version:r.version,status:r.status,vatSnapshot:r.vatSnapshot,vatRecordId:dossier.id,vatPercentage:r.vatPercentage??dossier.vatPercentage,date:r.date,sentAt:r.sentAt,quoteDate:r.quoteDate,po:r.po}:{...r,quoteNumber:typeof QuoteNumbers!=='undefined'?QuoteNumbers.number(r):r.quoteNumber},[r]);}
 function dossierModel(d){return details({...d,quoteNumber:typeof QuoteNumbers!=='undefined'?QuoteNumbers.number(d):d.quoteNumber},Dossiers.activeLines(d.id),true);}
 function referenceNumber(model){
  const number=String(model.number||'');
  return /^[1-9]\d{0,5}$/.test(number)?number+'-'+(Number(model.version)||1):number;
 }
 function known(r,isDossier,showDraftPrices=false){
  const draft=(isDossier||showDraftPrices)&&!['ready','sent','approved','declined','question','ordered'].includes(r.status);
  if(draft&&(!showDraftPrices||r.status!=='calc'))return false;
  for(const [calc,result] of [['printCalculation','printResult'],['clothCalculation','clothResult'],
   ['displayCalculation','displayResult'],['vehicleCalculation','vehicleResult'],['calculation','calculationResult']]){
   if(!r[calc])continue;
   const saved=r[result];
   return Number.isFinite(saved?.final)&&(!draft||saved.final>0&&!saved.errors?.length);
  }
  return !draft&&Number.isFinite(price(r));
 }
 const hasPdfPrice=r=>['calc','ready','sent'].includes(r.status)&&known(r,true,true)&&price(r)>0;
 function materials(r){return typeof PrintWork!=='undefined'&&PrintWork.handles(r)?PrintWork.materialRows(r):[['Materiaal',r.materialWish!==undefined?(r.materialWish||r.material||'Nog te bepalen'):r.material||'Nog te bepalen']];}
 const detailFields=[['quantity','Aantal'],['variants','Aantal soorten'],['format','Formaat'],['material','Materiaal'],['distribution','Verdeling'],['finish','Afwerking'],['delivery','Aflevering']];
 const deliveryLabels={pickup:'Ophalen',delivery:'Afleveren'};
 const filled=value=>{
  const clean=typeof value==='string'||typeof value==='number'?String(value).trim():'';
  return /^(?:0|—|-|nog te bepalen|nog invullen)$/i.test(clean)?'':clean;
 };
 function specRows(rows){
  const filledRows=orderedSpecification(bundleBrochureRows(rows)).filter(([,value])=>filled(value));
  return filledRows.length?`<div class="quote-specifications">${filledRows.map(([label,value])=>
   `<div class="quote-spec"><span>${esc(label)}:</span><strong>${esc(value)}</strong></div>`).join('')}</div>`:'';
 }
 const printSpecLabels=new Map([
  ['Aantal',['aantal','oplage','copies','quantity']],
  ['Aantal soorten',['aantal soorten','aantal ontwerpen','aantal versies','designs','versions','number of designs','number of versions']],
  ['Formaat',['formaat','paginaformaat','eindformaat','eigen formaat','size','finished size']],
  ['Aantal pagina’s',['aantal pagina’s','pagina’s','pages','number of pages']],
  ['Binnenwerk – aantal pagina’s',['binnenwerk – aantal pagina’s','pagina’s binnenwerk','aantal pagina’s binnenwerk','binnenwerk pagina’s','inside pages']],
  ['Binnenwerk – papier',['papier binnenwerk','papier biwerk','papier binnenzijde','inside paper','inner paper','binnenwerk – papier']],
  ['Binnenwerk – bedrukking',['bedrukking binnenwerk','binnenwerk – bedrukking','inside printing']],
  ['Omslag – aantal pagina’s',['omslag – aantal pagina’s','pagina’s omslag','aantal pagina’s omslag','omslag pagina’s','cover pages']],
  ['Omslag – papier',['papier omslag','papier / materiaal omslag','cover paper','cover material','omslag – papier']],
  ['Omslag – bedrukking',['bedrukking omslag','omslag – bedrukking','print type - cover','cover printing']],
  ['Omslag – afwerking',['omslag – afwerking','afwerking omslag','extra afwerking omslag','veredeling omslag','laminaat omslag','cover finish','cover lamination']],
  ['Materiaal',['materiaal','papier','papier / materiaal','papiersoort','papierkeuze','material','paper']],
  ['Bedrukking',['bedrukking','druk','print type','printtype','printing','colours','colors','drukkleuren']],
  ['Verdeling',['verdeling','verdeling oplage','distribution']],
  ['Bundelen',['bundelen','kruislings bundelen','bundle','bundling']],
  ['Afwerking',['afwerking','extra afwerking','brocheren','veredeling','laminaat','vouwwijze','finishing','binding','lamination']],
  ['Verpakking',['verpakking','packaging']]
 ].flatMap(([label,keys])=>keys.map(key=>[key,label])));
 const printSpecOrder=[...new Set(printSpecLabels.values())];
 const paperSpecLabels=['Materiaal','Binnenwerk – papier','Omslag – papier'];
 const brochureFields=['aantal pagina’s','papier','bedrukking'];
 const brochureSections=['Binnenwerk','Omslag'];
 const coverFinishLabel='Omslag – afwerking';
 const laminate=value=>/^(?:(?:[12][ -]zijdig|eenzijdig|enkelzijdig|tweezijdig|dubbelzijdig)\s+)?(?:mat|glans|soft[ -]?touch)?\s*laminaat$/i.test(value);
 const paperLabel=value=>typeof PrintApiLanguage==='undefined'?/\p{L}/u.test(filled(value)):PrintApiLanguage.isPaperLabel(filled(value));
 function printSpecLabel(label){
  const key=String(label??'').toLocaleLowerCase('nl-NL').replace(/'/g,'’').replace(/^(binnenwerk|omslag)\s+[-–]\s+/,'$1 – ')
   .replace(/\s*\([^)]*\)\s*$/,'').trim();
  return printSpecLabels.get(key);
 }
 function printingText(value){
  const text=filled(value).replace(/^(?:druk|bedrukking)[: ]+\s*/i,'');
  if(!text||/^anders$/i.test(text))return '';
  if(/^(?:onbedrukt|unprinted|geen bedrukking)$/i.test(text))return 'druk 0/0';
  const sides=/^(fc|full colo[u]?r|\d+)\s*\/\s*(fc|full colo[u]?r|\d+)(?:\s+(full colo[u]?r|PMS))?$/i.exec(text);
  if(sides){
   const fullColour=!!sides[3]&&/^full/i.test(sides[3]);
   return 'druk '+sides.slice(1,3).map(side=>/^fc$|^full/i.test(side)||fullColour&&side==='4'?'fc':side).join('/');
  }
  if(/^(?:1[- ]zijdig|enkelzijdig|single[- ]sided) full colo[u]?r$/i.test(text))return 'druk fc/0';
  if(/^(?:2[- ]zijdig|dubbelzijdig|tweezijdig|double[- ]sided) full colo[u]?r$/i.test(text))return 'druk fc/fc';
  return 'druk '+text;
 }
 function sideInk(mode,other){
  if(mode==='fc')return 'fc';
  if(mode==='none')return '0';
  if(/^pms[1-4]$/.test(mode))return mode.slice(3);
  return filled(other);
 }
 const variantCount=value=>{
  const count=/^(\d+)(?:\s+soorten?)?$/i.exec(filled(value));
  return count?Number(count[1]):0;
 };
 function orderedSpecification(rows){
  const ordered=rows.filter(([label,value])=>label!=='Aantal soorten'||variantCount(value)>1);
  const variants=ordered.findIndex(([label])=>label==='Aantal soorten');
  const format=ordered.findIndex(([label])=>label==='Formaat');
  if(format>=0&&variants>format){
   const [variant]=ordered.splice(variants,1);
   ordered.splice(format,0,variant);
  }
  return ordered;
 }
 function bundleBrochureRows(rows){
  let bundled=rows;
  for(const section of brochureSections){
   const labels=brochureFields.map(field=>section+' – '+field);
   if(section==='Omslag')labels.push(coverFinishLabel);
   const first=bundled.findIndex(([label])=>labels.includes(label)||label===section);
   if(first<0)continue;
   const existing=bundled.find(([label])=>label===section);
   const values=new Map(bundled.map(([label,value])=>[label,filled(value)]));
   const [pages,paper,printing,finish]=labels.map(label=>values.get(label)||'');
   const finishing=section==='Omslag'?bundled.find(([label])=>label==='Afwerking'):undefined;
   const finishParts=filled(finishing?.[1]).split(/,\s+| · /);
   const moved=finishParts.filter(laminate);
   if(existing&&!finish&&!moved.length)continue;
   const pageText=/^\d+$/.test(pages)?pages+(Number(pages)===1?' pagina':' pagina’s'):pages;
   const base=existing?.[1]??[pageText,paper&&'papier, '+paper,printingText(printing)].filter(Boolean).join(', ');
   const parts=[base];
   const seen=new Set(base.toLowerCase().split(/,\s+| · /));
   for(const value of [...filled(finish).split(' · '),...moved]){
    const key=value.toLowerCase();
    if(value&&!seen.has(key)){parts.push(value);seen.add(key);}
   }
   bundled=bundled.flatMap((row,index)=>{
    if(index===first)return [[section,parts.filter(Boolean).join(', ')]];
    if(labels.includes(row[0])||row===existing)return [];
    if(moved.length&&row===finishing){
     const rest=finishParts.filter(value=>!laminate(value));
     return rest.length?[['Afwerking',rest.join(', ')]]:[];
    }
    return [row];
   });
  }
  return bundled;
 }
 function finishingWithBundles(finishing,bundles){
  const entries=[...finishing];
  for(const value of bundles){
   const bundle=filled(value).toLocaleLowerCase('nl-NL');
   if(bundle&&!entries.some(entry=>entry.toLocaleLowerCase('nl-NL').split(/,\s+| · /).includes(bundle)))entries.push(bundle);
  }
  return entries.filter(Boolean).join(', ');
 }
 const processingChoices=new Set(['schoonsnijden','boorgaten','rillen','perforeren','aftellen en sealen']);
 function productRows(c){
  const link=c.printcomLink,api=link?.printApi||c.printApi;
  const isBrochure=c.product==='brochures'||api?.productId==='brochures';
  const collected=new Map();
  function add(label,value){
   const text=filled(value);
   if(!label||!text)return;
   if(label==='Aantal soorten'){
    const count=Math.max(variantCount(text),variantCount(collected.get(label)?.[0]));
    if(count>1)collected.set(label,[String(count)]);
    return;
   }
   const values=collected.get(label)||[];
   if(!values.some(v=>v.toLocaleLowerCase('nl-NL')===text.toLocaleLowerCase('nl-NL')))collected.set(label,[...values,text]);
  }
  for(const [source,value] of api?.rows??c.proboConfiguration?.rows??[]){
   const label=printSpecLabel(source),option=filled(value);
   if(processingChoices.has(String(source).trim().toLowerCase())&&option&&!/^(?:geen|nee|no|none|zonder .+|niet .+)$/i.test(option)){
    add('Afwerking',/^(?:ja|yes)$/i.test(option)?source:/^\d+$/.test(option)?option+' '+source.toLowerCase():option);
   }else if(label===coverFinishLabel){
    if(option&&!/^(?:geen\b|nee$|no\b|none$|zonder\b)/i.test(option))add(isBrochure?label:'Afwerking',option);
   }else if(label==='Bedrukking')add(isBrochure?'Binnenwerk – bedrukking':label,printingText(value));
   else if(label?.endsWith('– bedrukking'))add(label,printingText(value));
   else if(!paperSpecLabels.includes(label)||paperLabel(value)){
    add(label==='Materiaal'&&isBrochure?'Binnenwerk – papier':label,value);
   }
  }
  if(!collected.has('Aantal'))add('Aantal',c.qty);
  if(!api&&!c.proboConfiguration){
   add('Formaat',c.format);
   add(isBrochure?'Binnenwerk – papier':'Materiaal',c.innerPaper||c.paper||c.material);
   const front=sideInk(c.frontPrint,c.frontOther||c.frontPMS),back=sideInk(c.backPrint,c.backOther||c.backPMS);
   const innerPrinting=c.innerPrinting==='anders'?c.innerPrintOther:c.innerPrinting;
   const print=printingText((front&&back?front+'/'+back:'')||innerPrinting||c.innerPMS||(c.innerFC?(isBrochure?'fc/fc':'full colour'):''));
   add(isBrochure?'Binnenwerk – bedrukking':'Bedrukking',print);
   if(isBrochure){
    if(Number(c.innerPages)>0)add('Binnenwerk – aantal pagina’s',c.innerPages);
    if(Number(c.coverPages)>0)add('Omslag – aantal pagina’s',c.coverPages);
    add('Omslag – papier',c.coverPaper);
    if(Number(c.coverPages)>0||filled(c.coverPaper)){
     const coverPrinting=c.coverPrinting==='anders'?c.coverPrintOther:c.coverPrinting;
     add('Omslag – bedrukking',printingText(coverPrinting||c.coverPMS||(c.coverFC?'fc/fc':'')));
     for(const key of c.coverFinish||[]){
      add(coverFinishLabel,key==='anders'?c.coverFinishOther:
       typeof BrochureCalculation==='undefined'?'':BrochureCalculation.finishes.find(([id])=>id===key)?.[1]);
     }
    }
   }
   add('Afwerking',({hechten:'Geniet',verlijmen:'Verlijmd'})[link?.binding]);
   add('Afwerking',c.finish);
  }
  if(!collected.has('Aantal soorten'))add('Aantal soorten',c.cardSpecs?.variants);
  if(!collected.has('Verdeling'))add('Verdeling',c.distribution);
  const finishing=finishingWithBundles(collected.get('Afwerking')||[],collected.get('Bundelen')||[]);
  collected.delete('Bundelen');
  if(finishing)collected.set('Afwerking',[finishing]);
  return printSpecOrder.filter(label=>collected.has(label)).map(label=>[label,collected.get(label).join(' · ')]);
 }
 function articleSpecificationGroups(r){
  return (r.calculation?.articles||[]).filter(article=>article.workType==='druk:print')
   .map(article=>({id:article.articleId,rows:productRows(article.calculation||{})})).filter(group=>group.rows.length);
 }
 const specificationField=([label,value])=>label==='Bedrukking'?value:label+': '+value;
 function specificationFields(rows){
  return new Map(orderedSpecification(bundleBrochureRows(rows)).filter(([label,value])=>label!=='Aantal'&&filled(value)));
 }
 function specificationGroups(r){
  const details=r.quoteDetails?detailFields.map(([key,label])=>[label,key==='delivery'?deliveryLabels[r.quoteDetails[key]]:r.quoteDetails[key]])
   .filter(([,value])=>filled(value)):[];
  if(r.calculation?.articleBased){
   const products=articleSpecificationGroups(r).map(group=>group.rows);
   if(products.length===1){
    const present=new Set(products[0].map(([label])=>label));
    return [[...products[0],...details.filter(([label])=>!present.has(label))]];
   }
   return [details,...products.map((rows,index)=>[['Artikel',String(index+1)],...rows])];
  }
  if(r.quoteDetails)return [details];
  if(r.route!=='Drukwerk')return [];
  const c=r.printCalculation?.components?.find(component=>component.kind==='print');
  const api=r.customerInput?.printApi;
  const rows=c||api?productRows({qty:r.qty,format:r.format,product:r.type,...c,printApi:c?.printApi||api}):[];
  return [rows.length?rows:[['Aantal',r.qty],['Formaat',r.format],...materials(r)]];
 }
 function specificationText(r){
  const groups=specificationGroups(r);
  if(typeof r.productSpecification==='string'){
   const corrected=r.productSpecification.replace(/(^|[;\n])\s*((?:papier(?:keuze|soort| \/ materiaal)?|materiaal|(?:binnenwerk|omslag)\s*[–-]\s*papier)\s*:)\s*\d{3,}(?=\s*(?:;|\n|$))/gi,
    (_match,separator,label)=>{
     const key=printSpecLabel(label.replace(/:$/,''));
     const names=[...new Set(groups.flatMap(rows=>rows.filter(([name,value])=>name===key&&paperLabel(value)).map(([,value])=>value)))];
     return names.length===1?separator+' '+label+' '+names[0]:separator;
    });
   const withoutPaperCode=corrected===r.productSpecification?corrected:corrected.replace(/(^|;|\n)\s*;+/g,'$1').replace(/^\s*;?\s*|;\s*$/g,'');
   const formatStored=value=>value.split(/\r?\n\s*\r?\n/).map(compactStoredGroup).filter(group=>group.trim()).join('\n\n');
   const stored=formatStored(withoutPaperCode);
   if(!stored.trim()||/(?:^|[;\n])\s*(?:(?:binnenwerk|omslag)\s*:|(?:(?:binnenwerk|omslag)\s*[–-]\s*)?(?:bedrukking\b|druk\b))/i.test(withoutPaperCode))return stored;
   const products=groups.filter(rows=>rows.some(([label])=>label.endsWith('bedrukking')||label==='Bedrukking'));
   if(products.length!==1)return stored;
   const printing=products[0].filter(([label])=>label.endsWith('bedrukking')||label==='Bedrukking')
    .map(([label,value])=>label==='Bedrukking'?value:label+': '+value).join('; ');
   const paper=/(^|[;\n])\s*(?:papier(?:keuze|soort| \/ materiaal)?|materiaal|(?:binnenwerk|omslag)\s*[–-]\s*papier)\s*:[^;\n]+/gi;
   const last=[...withoutPaperCode.matchAll(paper)].at(-1);
   const at=last?last.index+last[0].trimEnd().length:withoutPaperCode.length;
   return formatStored(withoutPaperCode.slice(0,at)+'; '+printing+withoutPaperCode.slice(at));
  }
  return compactSpecification(groups);
 }
 function compactSpecification(groups){
  return groups.map(rows=>[...specificationFields(rows)].map(specificationField).join('; ')).filter(Boolean).join('\n\n');
 }
 function specificationKey(segment){
  const colon=segment.indexOf(':');
  if(colon>=0){
   const label=segment.slice(0,colon).trim();
   return brochureSections.find(section=>section.toLowerCase()===label.toLowerCase())||printSpecLabel(label);
  }
  if(/^druk\s/i.test(segment))return 'Bedrukking';
  const compact=/^(formaat|papier(?:keuze|soort)?|materiaal|afwerking|verdeling|bundelen)\s/i.exec(segment);
  return compact?printSpecLabel(compact[1]):undefined;
 }
 function compactStoredGroup(group){
  const entries=group.split(/\r?\n|;/).map(part=>part.trim()).filter(Boolean);
  const read=entry=>entry.slice(entry.indexOf(':')+1).trim();
  const fields=entries.map(entry=>[specificationKey(entry),read(entry),entry]);
  const bundles=fields.filter(([label])=>label==='Bundelen').map(([,value])=>value);
  const variants=fields.findIndex(([label])=>label==='Aantal soorten');
  const format=fields.findIndex(([label])=>label==='Formaat');
  const bundled=bundleBrochureRows(fields);
  const reorderVariants=variants>=0&&(variantCount(fields[variants][1])<=1||format>=0&&variants>format);
  if(!bundles.length&&bundled===fields&&!reorderVariants)return group;
  const kept=bundled.filter(([label])=>label!=='Bundelen');
  if(bundles.length){
   const finish=kept.findIndex(([label])=>label==='Afwerking');
   const value=finishingWithBundles(finish<0?[]:[kept[finish][1]],bundles);
   if(value)kept.splice(finish<0?kept.length:finish,finish<0?0:1,['Afwerking',value]);
  }
  return orderedSpecification(kept).filter(([,value,entry])=>entry||value)
   .map(([label,value,entry])=>entry??specificationField([label,value])).join('; ');
 }
 function refreshSpecification(previous,next,{force=false}={}){
  if(typeof previous.productSpecification!=='string')return {};
  const before=articleSpecificationGroups(previous),after=articleSpecificationGroups(next);
  if(!force&&JSON.stringify(before)===JSON.stringify(after))return {};
  const current=specificationGroups(next);
  const known=new Set(['Aantal','Bundelen']);
  for(const rows of [...before.map(group=>group.rows),...current]){
   for(const [label] of rows)known.add(label);
   for(const [label] of bundleBrochureRows(rows))known.add(label);
  }
  const extras=previous.productSpecification.split(/\r?\n|;/).map(part=>part.trim())
   .filter(part=>part&&!/^artikel\s*:\s*\d+$/i.test(part)&&!known.has(specificationKey(part)));
  const rebuilt=compactSpecification(current);
  const value=[rebuilt,extras.join('; ')].filter(Boolean).join('\n\n');
  return value===previous.productSpecification?{}:{productSpecification:value};
 }
 function specificationEditor(r){
  return `<div class="order-product-specification wide"><label><span class="label">Productspecificatie</span>
   <textarea class="field" name="productSpecification" rows="3" maxlength="4000">${esc(specificationText(r))}</textarea></label>
   <button type="button" class="btn small" data-print-product-specification>Productspecificatie afdrukken</button></div>`;
 }
 function specificationChanges(r,fields){
  const input=fields.get('productSpecification');
  if(input==null)return {};
  const value=String(input).replace(/\r\n?/g,'\n').trim();
  if(value===specificationText(r).replace(/\r\n?/g,'\n').trim())return {};
  if(value.length>4000)throw Error('Gebruik maximaal 4.000 tekens voor de productspecificatie.');
  return {productSpecification:value};
 }
 function specificationPrint(title,value){
  if(!value.trim()){toast('Vul eerst de productspecificatie in.');return;}
  const popup=window.open('','_blank');
  if(!popup){toast('Sta het afdrukvenster toe om de productspecificatie af te drukken.');return;}
  popup.opener=null;
  popup.document.write(`<!doctype html><html lang="nl"><meta charset="utf-8"><title>Productspecificatie</title>
   <style>@page{size:A4;margin:15mm}body{font:10pt/1.35 Arial,sans-serif;color:#191919}h1{font-size:13pt;margin:0 0 7pt}.spec{white-space:pre-wrap;overflow-wrap:anywhere}</style>
   <h1>${esc(title||'Productspecificatie')}</h1><div class="spec">${esc(value)}</div></html>`);
  popup.document.close();
  popup.focus?.();
  popup.print?.();
 }
 function printSpecs(r){
  if(typeof r.productSpecification!=='string')return specificationGroups(r).map(specRows).join('');
  return specificationText(r).split(/\r?\n\s*\r?\n/).map(group=>{
   const lines=group.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
   return lines.length?`<div class="quote-specifications">${lines.map(line=>`<div class="quote-spec">${esc(line)}</div>`).join('')}</div>`:'';
  }).join('');
 }
 const vehicleFields=[
  ['merk','Merk',['merk','make','vehicleMake']],['type','Type',['model','vehicleModel']],
  ['bouwjaar','Bouwjaar',['bouwjaar','year','vehicleYear']],['kleur','Kleur',['kleur','color','vehicleColor']],
  ['kenteken','Kenteken',['kenteken','plate','vehiclePlate']],['chassisnummer','Chassisnummer',['chassisnummer','chassinummer','vin']],
  ['meldcode','Meldcode',['meldcode']],['voertuignummer','Voertuignummer',['voertuignummer','vehicleNumber']],
  ['berijder','Berijder',['berijder','driver','driverName']],['leasemaatschappij','Leasemaatschappij',['leasemaatschappij','leaseMaatschappij','leaseCompany']],
  ['contractnummer','Contractnummer',['contractnummer','contractNumber']]
 ];
 function vehicleValue(r,key,aliases){
  const data=r.vehicleData||{},input=r.customerInput||{};
  if(Object.hasOwn(data,key))return filled(data[key]);
  const sources=[data,r.vehicleSpecs,input.vehicleSpecs,input,r].filter(Boolean);
  return sources.flatMap(source=>aliases.map(alias=>filled(source[alias]))).find(Boolean)||
   (key==='type'?filled(r.quoteDetails?.vehicleType):'');
 }
 function vehicleSpecs(r){
  const values=Object.fromEntries(vehicleFields.map(([key,,aliases])=>[key,vehicleValue(r,key,aliases)]));
  const legacyType=Object.hasOwn(r.vehicleData||{},'type')?'':filled(r.quoteDetails?.vehicleType);
  return specRows([
   ['Autotype',legacyType||[values.merk,values.type].filter(Boolean).join(' ')],['Bouwjaar',values.bouwjaar],['Kleur',values.kleur],['Kenteken',values.kenteken]
  ]);
 }
 function canEditLine(r){
  return !clientMode&&!!r&&!r.orderNumber&&!Dossiers.inactive(r)&&!['sent','approved','question','ordered'].includes(r.status);
 }
 const hasDetails=r=>[...detailFields,['vehicleType']].some(([key])=>filled(r.quoteDetails?.[key]));
 function detailButton(r){
  return canEditLine(r)?`<button type="button" class="btn small quote-line-detail-button${hasDetails(r)?' has-details':''}"
   data-quote-line-details="${esc(r.id)}" aria-haspopup="dialog" aria-expanded="false">Regeldetails</button>`:'';
 }
 function vehicleButton(r,visible){
  return canEditLine(r)?`<button type="button" class="btn small" data-quote-line-vehicle="${esc(r.id)}"
   aria-haspopup="dialog" aria-expanded="false" ${visible?'':'hidden'}>Voertuiginfo</button>`:'';
 }
 let activeDetails;
 function openLineDetails(button,r,vehicle=false){
  const drawer=button.closest('.drawer');
  if(!drawer||!canEditLine(r)||button.hidden)return;
  if(activeDetails?.form.matches(':popover-open')){
   const same=activeDetails.button===button;
   if(!closeDetails(activeDetails.form)||same)return;
  }
  const stored=r.quoteDetails||{};
  const fields=vehicle?vehicleFields.map(([key,label,aliases])=>[key,label,vehicleValue(r,key,aliases)]):
   detailFields.map(([key,label])=>[key,label,stored[key]||'']);
  const form=document.createElement('form');
  form.id='quote-line-details';
  form.dataset.id=r.id;
  if(vehicle)form.dataset.vehicle='true';
  form.setAttribute('popover',vehicle?'manual':'auto');
  form.setAttribute('role','dialog');
  form.setAttribute('aria-label',vehicle?'Voertuiginfo':'Regeldetails');
  form.innerHTML=`<div class="quote-detail-fields">${fields.map(([key,label,value])=>`<label><span class="label">${label}</span>${key==='delivery'?
    `<select class="field" name="delivery"><option value="">Geen keuze</option>${Object.entries(deliveryLabels).map(([option,caption])=>
     `<option value="${option}" ${value===option?'selected':''}>${caption}</option>`).join('')}</select>`:
    `<input class="field" name="${key}" maxlength="${key==='kenteken'?20:160}" value="${esc(value)}">`}</label>`).join('')}</div>
   <p data-quote-detail-error class="op-save-error" role="alert" hidden></p>
   <div class="actions"><button class="btn small primary" type="submit" data-save-action>${vehicle?'Opslaan en sluiten':'Opslaan'}</button>
   ${vehicle?'':'<button class="btn small" type="button" data-quote-detail-cancel>Annuleren</button>'}</div>`;
  form.querySelector('[data-quote-detail-cancel]')?.addEventListener('click',()=>form.hidePopover());
  form.addEventListener('keydown',event=>{
   if(event.key!=='Escape')return;
   event.preventDefault();
   event.stopPropagation();
   closeDetails(form);
  });
  form.addEventListener('beforetoggle',event=>{
   if(event.newState!=='closed')return;
   button.setAttribute('aria-expanded','false');
   if(activeDetails?.form===form)activeDetails=null;
  });
  form.addEventListener('toggle',event=>{if(event.newState==='closed')form.remove();});
  drawer.append(form);
  activeDetails={form,button};
  button.setAttribute('aria-expanded','true');
  form.showPopover({source:button});
  const anchor=button.getBoundingClientRect(),popup=form.getBoundingClientRect(),root=document.documentElement;
  const below=anchor.bottom+6,above=anchor.top-popup.height-6;
  form.style.top=Math.max(8,below+popup.height<=root.clientHeight-8||above<8?Math.min(below,root.clientHeight-popup.height-8):above)+'px';
  form.style.left=Math.max(8,Math.min(anchor.right-popup.width,root.clientWidth-popup.width-8))+'px';
  form.querySelector('input')?.focus({preventScroll:true});
 }
 function saveVehicleDetails(row,fields){
  const previous=row.vehicleData;
  const values=Object.fromEntries(vehicleFields.map(([key,,aliases])=>{
   const input=String(fields.get(key)||'').trim();
   const value=key==='kenteken'?input.toUpperCase():input;
   if(value.length>(key==='kenteken'?20:160))throw Error('Controleer de voertuiggegevens.');
   return [key,value===vehicleValue(row,key,aliases)?undefined:value];
  }).filter(([,value])=>value!==undefined));
  if(!Object.keys(values).length)return;
  row.vehicleData={...previous,...values};
  try{
   if(save()===false)throw Error('De voertuiggegevens konden niet worden opgeslagen.');
  }catch(error){
   if(previous===undefined)delete row.vehicleData;
   else row.vehicleData=previous;
   throw error;
  }
 }
 function saveQuoteDetails(row,fields){
  const previous=row.quoteDetails;
  const values=Object.fromEntries([...detailFields,['vehicleType']].map(([key])=>
   [key,filled(fields.get(key)??previous?.[key])]).filter(([,value])=>value));
  if(Object.values(values).some(value=>value.length>160)||(values.delivery&&!Object.hasOwn(deliveryLabels,values.delivery)))
   throw Error('Controleer de ingevulde offertedetails.');
  row.quoteDetails=values;
  try{
   if(save()===false)throw Error('De offertedetails konden niet worden opgeslagen.');
  }catch(error){
   if(previous===undefined)delete row.quoteDetails;
   else row.quoteDetails=previous;
   throw error;
  }
 }
 function closeDetails(form,{saveDetails=false,restoreFocus=true}={}){
  const row=db.requests.find(record=>record.id===form.dataset.id);
  const vehicle=form.dataset.vehicle==='true',button=activeDetails?.form===form?activeDetails.button:null;
  try{
   if(vehicle||saveDetails){
    if(!canEditLine(row))throw Error('Deze regel kan niet meer worden bewerkt.');
    const fields=new FormData(form);
    if(vehicle)saveVehicleDetails(row,fields);
    else{
     saveQuoteDetails(row,fields);
     button?.classList.toggle('has-details',hasDetails(row));
    }
   }
  }catch(error){
   const message=form.querySelector('[data-quote-detail-error]');
   message.textContent=error.message;
   message.hidden=false;
   return false;
  }
  form.hidePopover();
  if(restoreFocus)button?.focus();
  return true;
 }
 document.addEventListener('click',event=>{
  const {form,button}=activeDetails||{};
  if(form?.dataset.vehicle!=='true'||form.contains(event.target)||button.contains(event.target))return;
  if(!closeDetails(form,{restoreFocus:false})){
   event.preventDefault();
   event.stopImmediatePropagation();
  }
 },true);
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-quote-line-details],[data-quote-line-vehicle]');
  if(button)openLineDetails(button,db.requests.find(row=>row.id===(button.dataset.quoteLineVehicle||button.dataset.quoteLineDetails)),!!button.dataset.quoteLineVehicle);
 });
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-print-product-specification]');
  const fields=button?.form?.elements;
  if(fields)specificationPrint(fields.namedItem('subject')?.value,fields.namedItem('productSpecification')?.value||'');
 });
 document.addEventListener('submit',event=>{
  const form=event.target;
  if(form.id!=='quote-line-details')return;
  event.preventDefault();
  closeDetails(form,{saveDetails:true});
 });
 const titleKey=value=>String(value||'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('nl-NL');
 function offerRoute(r){if(r.type==='mappen'&&typeof MapCalculation!=='undefined'&&(r.printCalculation?.components||[]).filter(c=>c.kind==='print').length===1)return MapCalculation;if(r.type==='enveloppen'&&typeof EnvelopeCalculation!=='undefined'&&(r.printCalculation?.components||[]).filter(c=>c.kind==='print').length===1)return EnvelopeCalculation;if(r.type==='briefpapier'&&typeof LetterheadCalculation!=='undefined'&&(r.printCalculation?.components||[]).filter(c=>c.kind==='print').length===1)return LetterheadCalculation;if(r.type==='kaarten'&&typeof CardCalculation!=='undefined'&&(r.printCalculation?.components||[]).filter(c=>c.kind==='print').length===1)return CardCalculation;if((r.printCalculation?.components||[]).filter(c=>c.kind==='print').length!==1)return null;if(['leaflets-folders','folders','leaflets'].includes(r.type)&&typeof LeafletCalculation!=='undefined')return LeafletCalculation;if(r.type==='brochures'&&typeof BrochureCalculation!=='undefined')return BrochureCalculation;return null;}
 function structuredLine(r){return !!offerRoute(r);}
 function line(r,index,isDossier,projectTitle='',single=false,showDraftPrices=false){const amount=known(r,isDossier,showDraftPrices)?money(price(r)):'Nog te calculeren',brand=CustomerBrands.allowed(r)&&r.brand&&r.brand!=='Algemeen'?r.brand:'';const cloth=!!r.clothCalculation||['doeken','banner','peesdoek'].includes(r.type),map=r.type==='mappen',envelope=r.type==='enveloppen',letterhead=r.type==='briefpapier',cards=r.type==='kaarten',leaflet=['leaflets-folders','folders','leaflets'].includes(r.type),brochure=!r.quoteDetails&&typeof r.productSpecification!=='string'&&!r.calculation?.articleBased&&structuredLine(r),subject=r.subject||'Nieuwe regel',sameTitle=single&&titleKey(subject)===titleKey(projectTitle),description=String(r.description||'').split(/\r?\n/);while(description.length&&(!description[0].trim()||titleKey(description[0])===titleKey(subject)))description.shift();const primary=r.printCalculation?.components?.find(c=>c.kind==='print'),qty=Number(primary?.qty??r.qty),format=String(primary?.format||r.format||'').replace(/\s+(staand|liggend)$/i,''),kind=primary?.leafletKind||r.printCalculation?.leaflet?.productKind||(r.type==='leaflets'?'leaflet':r.type==='folders'?'folder':''),articleFormat=(leaflet||letterhead)?(format.match(/^(?:A[0-6]|B[0-6]|C[0-6]|DL)\b/i)?.[0]?.toUpperCase()||format):format,heading=cloth?(r.clothCalculation?.compactCloths?r.clothCalculation.subject||subject:subject):brochure&&map?[Number.isFinite(qty)&&qty>0?qty.toLocaleString('nl-NL'):'','presentatiemappen',format].filter(Boolean).join(' '):brochure&&envelope?[Number.isFinite(qty)&&qty>0?qty.toLocaleString('nl-NL'):'','enveloppen',primary?.envelopeFormat&&primary.envelopeFormat!=='other'?primary.envelopeFormat:format].filter(Boolean).join(' '):brochure&&letterhead?[Number.isFinite(qty)&&qty>0?qty.toLocaleString('nl-NL'):'','vel briefpapier',articleFormat].filter(Boolean).join(' '):brochure&&cards?[Number.isFinite(qty)&&qty>0?qty.toLocaleString('nl-NL'):'','visitekaarten',format].filter(Boolean).join(' '):brochure&&leaflet?[Number.isFinite(qty)&&qty>0?qty.toLocaleString('nl-NL'):'',kind==='leaflet'?'leaflets':kind==='folder'?'folders':'folders / leaflets',articleFormat].filter(Boolean).join(' '):brochure?[Number.isFinite(qty)&&qty>0?qty.toLocaleString('nl-NL'):'',format,subject.replace(/^(Brochures|Folders|Leaflets)\b/,word=>word.toLocaleLowerCase('nl-NL'))].filter(Boolean).join(' '):sameTitle&&!r.calculation?.articleBased?(brand?'Merk: '+brand:''):subject+(brand?' · '+brand:'');const body=r.clothCalculation?.compactCloths?`<p>${esc(typeof cleanDescription==='function'?cleanDescription(['sent','approved','declined','question'].includes(r.status)&&r.description?r.description:CompactCloths.description(r.clothCalculation)):CompactCloths.description(r.clothCalculation))}</p>${r.dueISO||r.due?`<div class="quote-spec">Gewenste levering: ${esc(DateFields.show(r.dueISO||r.due))}</div>`:''}`:brochure?`<p class="quote-structured-specifications">${esc(['sent','approved','declined','question'].includes(r.status)&&description.length?description.join('\n'):offerRoute(r).offerRows(r).join('\n'))}</p>${brand&&(!(leaflet||cards||letterhead||envelope||map)||!titleKey(projectTitle).includes(titleKey(brand)))?`<div class="quote-spec">Merk: ${esc(brand)}</div>`:''}${r.dueISO||r.due?`<div class="quote-spec">Gewenste levering: ${esc(DateFields.show(r.dueISO||r.due))}</div>`:''}`:`${printSpecs(r)}${description.length?`<p>${esc(description.join('\n'))}</p>`:''}${r.dueISO||r.due?specRows([['Gewenste levering',DateFields.show(r.dueISO||r.due)]]):''}`;return `<tr><td class="quote-line-number">${index+1}.</td><td class="quote-description">${heading?`<strong class="quote-line-title">${esc(heading)}</strong>`:''}${body}${vehicleSpecs(r)}${typeof PrintPricing!=='undefined'?PrintPricing.documentHtml(r):''}</td><td class="quote-line-price">${amount}</td></tr>`;}

 function footer(){return `<footer class="quote-footer"><div>Stunnenberg<br>is een activiteit van<br><strong>DSE Communicatie bv</strong><br>Einsteinweg 8<br>6662 PW Elst (gld)<br>T. 0481 - 35 00 48<br>www.stunnenberg.nl<br>info@stunnenberg.nl</div><div>administratie<br>administratie@stunnenberg.nl<br>T. 0481 - 35 00 48</div><div>IBAN: NL62ABNA0565321846<br>BIC: ABNANL2A<br>BTW: NL8516.35.283.B01<br>KvK: 55275990</div><div>Op al onze leveringen en overeenkomsten zijn uitsluitend van toepassing onze leveringsvoorwaarden zoals toegevoegd aan al onze offertes, opdrachtbevestigingen en facturen. Een exemplaar is ook te downloaden van onze website.</div></footer>`;}

 function taxSummary(m,total,complete,{editing=true,report}={}){if(typeof CustomerVAT!=='undefined'){
  const deferMissing=['checking','offline','missing'].includes(report?.status);
  return CustomerVAT.summary(total,{...m.head,status:m.status},complete,{editing:editing&&report?.status!=='checking',deferMissing})+
   (CustomerVAT.checkHtml?.(report)||'');
 }const raw=m.head.invoiceId?m.head.invoiceAddress?.vatPercentage:m.head.vatPercentage,text=raw===null||raw===undefined?'':String(raw).trim().replace(',','.'),rate=/^\d+(?:\.\d+)?$/.test(text)&&Number(text)<=100?Number(text):null,vat=rate===null?null:Math.round((total*rate/100+Number.EPSILON)*100)/100;return `<div><span>${complete?'Totaal excl. btw':'Bekend subtotaal excl. btw'}</span><strong>${money(total)}</strong></div>${complete&&vat!==null?`<div><span>Btw ${rate.toLocaleString('nl-NL')}%</span><strong>${money(vat)}</strong></div><div class="quote-grand-total"><span>Inclusief btw</span><strong>${money(Math.round((total+vat+Number.EPSILON)*100)/100)}</strong></div>`:!complete?'<p>Er zijn nog ongecalculeerde regels. Het subtotaal is nog geen volledige offerteprijs.</p>':'<p class="quote-vat-missing">Btw-percentage ontbreekt. Vul dit in bij Factuurgegevens.</p>'}`;}
 function refreshTax(m){if(typeof CustomerVAT==='undefined')return;const before=CustomerVAT.identity(m.head).key;const task=CustomerVAT.check?CustomerVAT.check(m.head):CustomerVAT.ensure(m.head,{fresh:true}).then(()=>null);task.then(report=>{const key=CustomerVAT.identity(m.head).key;for(const node of document.querySelectorAll?.('[data-quote-vat-key]')||[])if([before,key].includes(node.dataset.quoteVatKey)&&(!node.dataset.quoteVatToken||node.dataset.quoteVatToken===String(m.checkToken))){node.dataset.quoteVatKey=key;node.innerHTML=taxSummary(m,Number(node.dataset.quoteVatTotal),node.dataset.quoteVatComplete==='true',{report});}});}
 function render(m,{editing=true}={}){const total=Math.round((m.lines.reduce((sum,r)=>sum+(known(r,m.isDossier,m.showDraftPrices)?price(r):0),0)+Number.EPSILON)*100)/100,complete=!!m.lines.length&&m.lines.every(r=>known(r,m.isDossier,m.showDraftPrices)),sent=!m.isDossier&&['sent','approved','declined','question'].includes(m.status);return `<article class="document quote-letter"><div class="quote-letter-content"><table class="quote-letterhead" role="presentation"><tr><td></td><td><img class="quote-logo" src="assets/quote-logo-stunnenberg.png" alt="Stunnenberg"></td></tr></table><address class="quote-recipient" data-quote-recipient="${esc(recipientKey(m))}">${recipientHtml(m)}</address><div class="quote-date">Elst, ${esc(m.date)}</div><h2 class="quote-number">offerte: ${esc(referenceNumber(m))}</h2><p class="quote-state">${sent?'Aangeboden in prototype':'Concept'}${/^[BDC]off-/.test(m.number)?' · Versie '+(Number(m.version)||1):''}${m.reference?' · '+esc(m.reference):''}${m.po?' · PO / referentie: '+esc(m.po):''}</p><p class="quote-intro">Volgens onderstaande omschrijving bieden wij u de volgende diensten en/of goederen aan:</p>${m.lines.length===1&&m.lines[0].type==='brochures'&&!m.lines[0].quoteDetails&&typeof m.lines[0].productSpecification!=='string'&&structuredLine(m.lines[0])&&titleKey(m.title)===titleKey(m.lines[0].subject)?'':`<h3 class="quote-project">${esc(m.title)}</h3>`}<table class="quote-items"><colgroup><col style="width:24px"><col><col style="width:110px"></colgroup><thead><tr><th scope="col" class="quote-line-number">#</th><th scope="col">artikelomschrijving</th><th class="quote-line-price">kosten in €</th></tr></thead><tbody>${m.lines.map((r,i)=>line(r,i,m.isDossier,m.title,m.lines.length===1,m.showDraftPrices)).join('')||'<tr><td colspan="3">Nog geen offerteregels.</td></tr>'}</tbody></table><section class="quote-amount-summary" ${typeof CustomerVAT!=='undefined'?`data-quote-vat-key="${esc(CustomerVAT.identity(m.head).key)}" data-quote-vat-token="${m.checkToken||''}" data-quote-vat-total="${total}" data-quote-vat-complete="${complete}"`:''}>${taxSummary(m,total,complete,{editing,report:editing&&m.checkToken&&typeof CustomerVAT!=='undefined'&&
  typeof Directory!=='undefined'&&!clientMode&&CustomerVAT.identity(m.head).number&&
  !CustomerVAT.isComplete(CustomerVAT.resolve(m.head))?{status:'checking'}:undefined})}</section><div class="quote-conditions"><p>${esc(productionText(m.head))}</p>${!m.isDossier?`<p>Geldigheid: ${sent?'tot '+esc(DateFields.show(m.head.expires||'28 november')):'14 dagen na aanbieden'}.</p>`:''}<p class="quote-prototype">Prototype-offerte. Dit voorbeeld vormt geen echte overeenkomst of betaalverzoek.</p></div></div>${footer()}</article>`;}
 function request(r){const m=model(r);m.checkToken=++checkSequence;refreshTax(m);refreshRecipient(m);return render(m);}
 function dossier(d){const m={...dossierModel(d),showDraftPrices:!clientMode};m.checkToken=++checkSequence;refreshTax(m);refreshRecipient(m);return render(m);}
 function page(m,origin=''){const root=origin.replace(/\/$/,'');return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base href="${esc(root+'/')}"><title>Offerte ${esc(m.number)}</title><link rel="stylesheet" href="${esc(root+'/quote-letter.css?v=productspecificatie-486')}"></head><body class="quote-print-page"><div class="quote-print-actions"><button type="button" onclick="window.print()">Afdrukken / als PDF bewaren</button></div>${render(m,{editing:false})}</body></html>`;}
 function printModel(m,record){
  const popup=window.open('','_blank');
  if(!popup){toast('Sta het afdrukvenster toe om de offerte als PDF te bewaren.');return false;}
  popup.opener=null;
  const write=html=>{
   if(popup.closed)return;
   popup.document.open?.();
   popup.document.write(html);
   popup.document.close();
  };
  const notice=message=>write('<!doctype html><html lang="nl"><body><p>'+esc(message)+'</p></body></html>');
  if(typeof QuoteMailFile==='undefined'&&typeof CustomerVAT==='undefined'){
   write(page(m,window.location.origin));
   return true;
  }
  notice('Offerte-pdf maken…');
  (async()=>{
   if(record&&typeof QuoteNumbers!=='undefined'&&QuoteNumbers.annual?.())m.number=await QuoteNumbers.ensure(record)||m.number;
   if(typeof CustomerVAT!=='undefined'){
    const ok=await CustomerVAT.ensure(m.head,{fresh:true});
    const tax=CustomerVAT.resolve({...m.head,status:m.status});
    if((CustomerVAT.isComplete?!CustomerVAT.isComplete(tax):tax.rate===null)||
       (!ok&&!CustomerVAT.hasOverride(m.head)&&!['sent','approved','declined','question'].includes(m.status))){
     throw Error('Vul eerst het btw-percentage en de btw-regeling in bij Factuurgegevens in de app.');
    }
   }
   if(typeof QuoteMailFile==='undefined'){
    write(page(await ensureRecipient(m),window.location.origin));
    return;
   }
   const file=await QuoteMailFile.preparePdf(m);
   if(popup.closed)return;
   const url=URL.createObjectURL(new Blob([file.data],{type:'application/pdf'}));
   popup.location.replace(url);
   setTimeout(()=>URL.revokeObjectURL(url),1800000);
  })().catch(error=>{notice(error.message);toast(error.message);});
  return true;
 }

 function printRequest(r){return printModel(model(r),r);}
 function printDossier(id){const d=typeof Dossiers==='undefined'?null:Dossiers.get(id);if(!d||clientMode)return;return printModel({...dossierModel(d),showDraftPrices:true},d);}
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-quote-print-dossier]');if(b)printDossier(b.dataset.quotePrintDossier);});
 return {documentFooter:footer,referenceNumber,detailButton,vehicleButton,specificationEditor,specificationChanges,refreshSpecification,ensureRecipient,hasPdfPrice,model,dossierModel,materials,render,request,dossier,page,printRequest,printDossier,productionText};
})();
