// Prototype numbering is persisted separately from internal record IDs.
const QuoteNumbers=(()=>{
 const valid=value=>/^(?:[1-9]\d{0,5}|[BDC]off-\d{2}-\d{4})$/.test(String(value??'').trim());
 const annual=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric'}).format(new Date())>='2027';
 const explicit=record=>[record?.quoteNumber,record?.offertenummer].find(valid);
 const series=value=>/^23\d{4}$/.test(String(value??''))?Number(value):0;
 function records(data){return [...(data?.requests||[]),...(data?.dossiers||[]),...(data?.orders||[])];}
 function highWater(data){return Math.max(230000,series(data?.quoteSequence23),...records(data).flatMap(r=>[series(r.quoteNumber),series(r.offertenummer)]));}
 function number(record,{persist=true}={}){if(typeof QuickCalculations!=='undefined'&&QuickCalculations.isWorking(record))return '';const existing=explicit(record);if(existing!==undefined)return String(existing).trim();if(typeof db==='undefined'||!record)return '';const dossier=record.dossierId&&typeof Dossiers!=='undefined'?Dossiers.get(record.dossierId):null,owner=dossier||db.requests?.find(r=>r.id===record.id)||db.dossiers?.find(d=>d.id===record.id);const shared=explicit(owner);if(shared!==undefined)return String(shared).trim();if(!owner||(typeof clientMode!=='undefined'&&clientMode))return '';
  let previous=null;try{previous=JSON.parse(localStorage.getItem('dse-prototype-v1')||'null');}catch{}
  // Also recover the already assigned number if this tab has an older copy of the record.
  const persisted=records(previous).find(r=>r.id===owner.id),recovered=explicit(persisted);if(recovered!==undefined){owner.quoteNumber=String(recovered).trim();return owner.quoteNumber;}
  if(annual())return '';
  const next=Math.max(highWater(db),highWater(previous))+1;if(next>239999){toast('De 23-serie is vol. Er is geen nieuw offertenummer toegekend.');return '';}
  const oldNumber=owner.quoteNumber,oldCounter=db.quoteSequence23;owner.quoteNumber=String(next);db.quoteSequence23=next;if(!persist)return owner.quoteNumber;let stored=false;try{stored=save()!==false;}catch{}
  if(!stored){if(oldNumber===undefined)delete owner.quoteNumber;else owner.quoteNumber=oldNumber;if(oldCounter===undefined)delete db.quoteSequence23;else db.quoteSequence23=oldCounter;return '';}
  return owner.quoteNumber;
 }
 async function ensure(record){
  const existing=number(record);
  if(existing||!annual()||clientMode)return existing;
  if(!record||typeof CloudStorage==='undefined')throw Error('Sla de offerte eerst centraal op.');
  const id=record.dossierId||record.id;
  await CloudStorage.sync();
  const response=await fetch('/api/quote-document-number',{method:'POST',credentials:'same-origin',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});
  const data=await response.json();
  if(!response.ok||!valid(data.documentNumber))throw Error(data.error||'Het centrale offertenummer ontbreekt.');
  const owner=db.dossiers.find(row=>row.id===id)||db.requests.find(row=>row.id===id);
  if(!owner)throw Error('Open de actuele offerte opnieuw.');
  owner.quoteNumber=data.documentNumber;
  if(data.documentYear){
   owner.quoteDocumentYear=data.documentYear;
   owner.quoteDocumentRoute=data.documentRoute;
  }
  save();
  return owner.quoteNumber;
 }
 return {number,valid,annual,ensure};
})();
