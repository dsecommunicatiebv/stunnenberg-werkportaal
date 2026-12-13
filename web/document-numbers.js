const DocumentNumbers=(()=>{
 const routes={B:'Belettering',D:'Drukwerk',C:'Combi'};
 function parse(value){
  const found=/^([BDC])(off|ord|fac)-(\d{2})-(\d{4})(?:-\d+)?$/i.exec(String(value??'').trim());
  if(!found||Number(found[3])<27||Number(found[4])===0)return null;
  return {route:routes[found[1].toUpperCase()],type:found[2].toLowerCase(),year:2000+Number(found[3]),sequence:Number(found[4])};
 }
 function order(value){
  if(value?.documentNumber)return value.documentNumber;
  const number=String(value?.orderNumber??value??'');
  return (typeof db==='undefined'?null:db.orderHeaders?.find(h=>String(h.orderNumber)===number))?.documentNumber||number;
 }
 return {parse,order};
})();
