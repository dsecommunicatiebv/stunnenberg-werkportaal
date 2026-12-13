const xml=value=>String(value??'')
 .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'')
 .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const basic=(tag,value,attributes='')=>value==null||value===''?'':`<cbc:${tag}${attributes}>${xml(value)}</cbc:${tag}>`;
const group=(tag,body)=>`<cac:${tag}>${body}</cac:${tag}>`;
const amount=(tag,cents)=>basic(tag,(cents/100).toFixed(2),' currencyID="EUR"');
const compact=value=>String(value??'').replace(/[^a-z0-9]/gi,'');
const poNumber=value=>['0','-','—'].includes(String(value).trim())?'':value;

const countries={nederland:'NL',netherlands:'NL','belgië':'BE',belgium:'BE',duitsland:'DE',germany:'DE',frankrijk:'FR',france:'FR',
 luxemburg:'LU',luxembourg:'LU','verenigd koninkrijk':'GB','united kingdom':'GB',uk:'GB'};
function country(value){
 const name=String(value??'').trim();
 const key=name.toLowerCase();
 const code=Object.hasOwn(countries,key)?countries[key]:/^[a-z]{2}$/i.test(name)?name.toUpperCase():'';
 return group('Country',basic('IdentificationCode',code)+basic('Name',name===code?'':name));
}

function party(details,identifier){
 const address=group('PostalAddress',basic('StreetName',details.street)+basic('CityName',details.city)+
  basic('PostalZone',details.postalCode)+country(details.country));
 const vat=compact(details.vatNumber);
 return group('Party',(identifier?group('PartyIdentification',basic('ID',identifier)):'')+
  group('PartyName',basic('Name',details.name))+address+
  (vat?group('PartyTaxScheme',basic('CompanyID',vat)+group('TaxScheme',basic('ID','VAT'))):'')+
  group('PartyLegalEntity',basic('RegistrationName',details.name)+basic('CompanyID',details.chamberNumber))+
  (details.email||details.invoiceEmail?group('Contact',basic('Name',details.contact)+basic('ElectronicMail',details.email||details.invoiceEmail)):''));
}

function taxCategory(tag,rate){
 return group(tag,basic('ID',rate===0?'Z':'S')+basic('Percent',rate)+group('TaxScheme',basic('ID','VAT')));
}

function orderReference(po,order){
 return po?group('OrderReference',basic('ID',po)+basic('SalesOrderID',order)):'';
}

function lineXml(line,index,showOrder){
 const hourly=line.unit==='uur';
 const unitCode=hourly?'HUR':'C62';
 const unitAttribute=` unitCode="${unitCode}"`;
 const po=poNumber(line.po);
 return group('InvoiceLine',basic('ID',index+1)+basic('InvoicedQuantity',line.quantity,unitAttribute)+
  amount('LineExtensionAmount',line.amount)+
  (showOrder&&po?group('OrderLineReference',basic('LineID',line.sourceLine||index+1)+orderReference(po,line.order)):'')+
  (line.deliveryDate?group('Delivery',basic('ActualDeliveryDate',line.deliveryDate)):'')+
  group('Item',basic('Description',line.title)+basic('Name',line.subject)+taxCategory('ClassifiedTaxCategory',line.vat.rate))+
  group('Price',amount('PriceAmount',hourly?line.unitPriceCents:line.amount)+basic('BaseQuantity',hourly?1:line.quantity,unitAttribute)));
}

export function workInvoiceXml(invoice){
 const {number,date,issuer,address,lines,subtotal,vat,total,customerNumber}=invoice;
 const term=String(address.paymentDays??'').trim();
 const due=new Date(date+'T00:00:00Z');
 if(/^\d{1,3}$/.test(term))due.setUTCDate(due.getUTCDate()+Number(term));
 const dueDate=/^\d{1,3}$/.test(term)?due.toISOString().slice(0,10):'';
 const orders=new Set(lines.map(line=>line.order));
 const pos=new Set(lines.map(line=>poNumber(line.po)).filter(Boolean));
 const singleOrder=orders.size===1&&pos.size===1;
 const payment=group('PaymentMeans',basic('PaymentMeansCode','30')+basic('PaymentID',[number,customerNumber].filter(Boolean).join(' / '))+
  group('PayeeFinancialAccount',basic('ID',compact(issuer.iban))+
   (issuer.bic?group('FinancialInstitutionBranch',basic('ID',compact(issuer.bic))):'')));
 const tax=group('TaxTotal',amount('TaxAmount',total-subtotal)+vat.map(entry=>group('TaxSubtotal',
  amount('TaxableAmount',entry.subtotal)+amount('TaxAmount',entry.value)+taxCategory('TaxCategory',entry.rate))).join(''));
 const totals=group('LegalMonetaryTotal',amount('LineExtensionAmount',subtotal)+amount('TaxExclusiveAmount',subtotal)+
  amount('TaxInclusiveAmount',total)+amount('PayableAmount',total));
 const reference=[...new Set(lines.map(line=>line.customerReference).filter(Boolean))].join(' · ');
 return '<?xml version="1.0" encoding="UTF-8"?>\n'+
  '<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"'+
  ' xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"'+
  ' xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">'+
  basic('UBLVersionID','2.1')+basic('ID',number)+basic('IssueDate',date)+basic('DueDate',dueDate)+
  basic('InvoiceTypeCode','380')+basic('Note',reference)+basic('DocumentCurrencyCode','EUR')+
  (singleOrder?orderReference([...pos][0],[...orders][0]):'')+
  group('AccountingSupplierParty',party(issuer))+group('AccountingCustomerParty',party(address,customerNumber))+
  payment+tax+totals+lines.map((line,index)=>lineXml(line,index,!singleOrder)).join('')+'</Invoice>';
}
