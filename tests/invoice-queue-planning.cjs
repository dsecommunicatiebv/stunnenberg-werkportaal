const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');

test('invoice tile opens when a completed planning item has no order header',async()=>{
 const click=[];
 const items=[1,2].map(line=>({id:line,orderNumber:'726143',order:`726143-${line}`,
  sourceLineId:`access:102:drij:9:orderregel:${line}`,client:'Voorbeeldklant',customerNumber:3179,
  dept:'Studio',route:'Drukwerk',subject:'Drukwerk voorbereiden',done:true}));
 let body='',focused=false,scrolled=false;
 const heading={focus(){focused=true;},scrollIntoView(){scrolled=true;}};
 const context=vm.createContext({
  db:{orders:[],orderHeaders:[],requests:[],dossiers:[],plan:items},view:'Overzicht',clientMode:false,
  document:{addEventListener(type,listener){if(type==='click')click.push(listener);},
   querySelector(selector){return selector==='#al-worklist-title'?heading:null;}},
  localStorage:{getItem(){return null;}},esc:value=>String(value??''),DateFields:{show:value=>value||''},
  render(){body=vm.runInContext('ActionLists.page()',context);}
 });
 for(const script of ['mail-routing','order-addresses','billing-setup','invoice-preparation','action-lists']){
  vm.runInContext(fs.readFileSync('web/'+script+'.js','utf8'),context,{filename:script+'.js'});
 }
 context.render();
 assert.match(body,/Gereedgemeld \/ te factureren<\/span><strong data-al-count="invoice">1/);
 const button={dataset:{alStage:'invoice'},hasAttribute(){return false;}};
 for(const listener of click){
  await listener({target:{closest(selector){return selector.includes('[data-al-stage]')?button:null;}},preventDefault(){}});
 }
 assert.match(body,/id="al-worklist"/);
 assert.equal((body.match(/class="invoice-queue-order"/g)||[]).length,1);
 assert.equal((body.match(/class="invoice-queue-line"/g)||[]).length,2);
 assert.match(body,/Order 726143/);
 assert.match(body,/Ordergegevens aanvullen/);
 assert.match(body,/data-invoice-prepare disabled/);
 assert.equal(focused,true);
 assert.equal(scrolled,true);
});

test('linked Access line can prepare a draft at its agreed fixed price',async()=>{
 const item={id:123,orderNumber:'721234',order:'721234-1213',orderregelid:1213,sourceLineId:'access:102:drij:4567:orderregel:1213',
  accessArchiveKey:'access:102:drij:4567',client:'Voorbeeldklant',customerNumber:5555,dept:'Studio',route:'Drukwerk',
  subject:'DTP Q4',hours:5,done:true,doneDate:'2026-12-13T21:40:00Z'};
 item.accessInvoiceSource={planId:123,archiveKey:item.accessArchiveKey,sourceLineId:1213,orderNumber:'721234',
  customerNumber:5555,client:'Voorbeeldklant',route:'Drukwerk',title:'Opmaak jaaruitgaven',subject:'DTP Q4',orderContact:'Voorbeeldcontact',
  price:1920,quantity:1,customerReference:'PO nr 9876543210 (Referentie van de klant)',billingUnit:'DTP-opdracht',hourlyRateCents:9500,calculatedLayoutHours:28,sourceOplage:0,po:'9876543210',invoiceId:'701',vatCode:'O21',vatPercentage:21,previousInvoices:['712345','712346']};
 let modal='';
 const events=new Map();
 const context=vm.createContext({
  db:{orders:[],orderHeaders:[],requests:[],dossiers:[],plan:[item]},view:'Overzicht',clientMode:false,
  document:{addEventListener(type,fn){events.set(type,[...(events.get(type)||[]),fn]);}},localStorage:{getItem(){return null;}},
  esc:value=>String(value??''),showModal(_,html){modal=html;},render(){},closeModal(){},toast(){},
  FormData:class{constructor(form){this.values=form.values;}get(name){return this.values[name];}},
  Calculation:{tariffs:[[1,'Opmaak',97.5,'STUDIO']]},
  CloudStorage:{async saveAccessPlanning(task){Object.assign(item,task);}}
 });
 for(const script of ['mail-routing','date-fields','vat-catalog','customer-vat','order-addresses','billing-setup','invoice-preparation','action-lists']){
  vm.runInContext(fs.readFileSync('web/'+script+'.js','utf8'),context,{filename:script+'.js'});
 }
 const actions=vm.runInContext('ActionLists',context),invoice=vm.runInContext('InvoicePreparation',context);
 const [row]=actions.derive(context.db);
 assert.equal(row.accessBilling,true);
 assert.equal(invoice.selectable(row),true);
 assert.equal(row.lines.length,1);
 assert.equal(row.lines[0].invoiceHourlyRateCents,9500);
 item.accessInvoiceSource.hourlyRateCents=null;
 const [defaultRate]=actions.derive(context.db);
 assert.equal(defaultRate.lines[0].invoiceHourlyRateCents,9750);
 assert.equal(defaultRate.lines[0].invoiceUsesStandardHourlyRate,true);
 assert.equal(defaultRate.lines[0].price,2730);
 const standardButton={dataset:{invoiceEditAccess:defaultRate.key}};
 for(const listener of events.get('click'))await listener({target:{closest(selector){
  return selector==='[data-invoice-edit-access]'?standardButton:null;
 }}});
 assert.match(modal,/name="hourlyRate"[^>]*value="97,50"/);
 assert.match(modal,/Standaard opmaaktarief/);
 item.accessInvoiceSource.hourlyRateCents=9500;
 const address={id:'701',name:'Voorbeeldklant',street:'Straat 1',postalCode:'1234 AB',city:'Plaats',country:'Nederland',invoiceEmail:'factuur@example.test',paymentDays:'14'};
 const proposal=await invoice.prepare([row],async()=>({customer:{number:5555},billing:[address]}),()=>({rate:null}));
 assert.equal(proposal.errors.length,0);
 assert.equal(proposal.subtotal,266000);
 assert.equal(proposal.total,321860);
 assert.equal(proposal.lines[0].quantity,28);
 invoice.preview(proposal);
 assert.match(modal,/document quote-letter invoice-document/);
 assert.match(modal,/quote-logo-stunnenberg.png/);
 assert.match(modal,/quote-footer/);
 assert.match(modal,/Definitief maken/);
 const noDelivery={...row,lines:row.lines.map(line=>({...line,productionCompletedAt:''})),
  tasks:row.tasks.map(task=>({...task,doneDate:''}))};
 const needsDate=await invoice.prepare([noDelivery],async()=>({customer:{number:5555},billing:[address]}),()=>({rate:null}));
 assert.equal(needsDate.errors.length,0);
 invoice.preview(needsDate);
 assert.match(modal,/data-date data-calendar-open-on-click aria-haspopup="dialog" inputmode="numeric" placeholder="dd-mm-jjjj" name="delivery-0" required/);
 invoice.preview(proposal);
 assert.doesNotMatch(modal,/<h[234][^>]*>(Afzender|Conceptfactuur)</);
 assert.match(modal,/aria-label="Factuurvoorvertoning"/);
 assert.match(modal,/<strong>factuur:<\/strong>/);
 assert.match(modal,/PO-nummer: 9876543210<\/div>\s*<div>uw referentie: \(Referentie van de klant\)/);
 assert.match(modal,/ordercontact: Voorbeeldcontact/);
 assert.match(modal,/<th scope="col">oplage<\/th>/);
 assert.match(modal,/<td><\/td>\s*<td>DTP Q4/);
 invoice.preview({...proposal,lines:proposal.lines.map(entry=>({...entry,quantity:250,
  delivered:'2026-12-04',deliveryLabel:'Geleverd',line:{...entry.line,subject:'Drukwerk',invoicePricingMode:'fixed',invoiceBillingUnit:''}}))});
 assert.match(modal,/<td>250<\/td>\s*<td>Drukwerk/);
 assert.match(modal,/Geleverd 04-12-2026/);
 assert.match(modal,/name="delivery-0" required\s+value="04-12-2026"/);
 invoice.preview(proposal);
 assert.match(modal,/factuurbedrag vóór/);
 assert.match(modal,/totaal incl. BTW €<\/dt><dd><strong>3.218,60/);
 assert.doesNotMatch(modal,/Gereedgemeld|unknown VATnr/);
 invoice.preview({...proposal,address:{...address,vatNumber:'NL123456789B01'}});
 assert.match(modal,/Uw BTWnummer: NL123456789B01/);
 invoice.preview({...proposal,vat:[{rate:9,value:23940}]});
 assert.match(modal,/unknown VATnr/);
 const withReference=reference=>({...proposal,rows:[{...row,head:{...row.head,
  accessInvoiceSource:{...row.head.accessInvoiceSource,customerReference:reference}}}]});
 invoice.preview(withReference('PO-nummer: 9876543210'));
 assert.doesNotMatch(modal,/uw referentie:/);
 invoice.preview(withReference('PO nr 98765432100, afroep 2'));
 assert.match(modal,/uw referentie: PO nr 98765432100, afroep 2/);
 assert.doesNotMatch(modal,/portal-invoice-register|712345|712346/);
 const edit={dataset:{invoiceEditAccess:row.key}};
 for(const listener of events.get('click'))await listener({target:{closest(selector){
  return selector==='[data-invoice-edit-access]'?edit:null;
 }}});
 assert.match(modal,/Factuurregel opslaan/);
 assert.match(modal,/Totaal opmaakuren/);
 assert.match(modal,/name="hours"[^>]*value="28"/);
 assert.match(modal,/name="hourlyRate"[^>]*value="95,00"/);
 assert.doesNotMatch(modal,/name="quantity"/);
 const button={disabled:false},error={hidden:true};
 const form={id:'access-invoice-line-edit',dataset:{key:row.key},
  values:{subject:'DTP Q4 aangepast',hours:'3,5',hourlyRate:'95,00',amount:'1920,00'},
  querySelector(selector){return selector==='[type=submit]'?button:error;}};
 for(const listener of events.get('submit'))await listener({target:form,preventDefault(){}});
 assert.equal(error.hidden,true);
 assert.equal(item.accessInvoiceDraft.hours,3.5);
 assert.equal(item.accessInvoiceDraft.amountCents,33250);
 const [edited]=actions.derive(context.db);
 const updated=await invoice.prepare([edited],async()=>({customer:{number:5555},billing:[address]}),()=>({rate:null}));
 assert.equal(updated.subtotal,33250);
 assert.equal(updated.lines[0].quantity,3.5);
 invoice.preview(updated);
 assert.match(modal,/3,5 uur/);
 assert.match(modal,/95,00 per uur/);
 assert.doesNotMatch(modal,/1 opdracht/);
});
