const numberPattern=/^[1-9][0-9]{0,14}$/;
const keyPattern=/^access:102:(drij|belettering):[1-9][0-9]{0,14}$/;
const text=value=>String(value??'').trim();
const number=value=>Number.isSafeInteger(value)&&value>0?String(value):'0';
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});

function groupFromRows({route:routeId,header,lines,edit}){
 const route=routeId==='drij'?'Drukwerk':'Belettering',orderId=number(header.orderid);
 const orderNumber=number(header.ordernummer),customerNumber=Number(number(header.klantnummer));
 const key='access:102:'+routeId+':'+orderId,client=text(header.klantnaam);
 const source={
  sourceTable:'t_'+routeId+'_orders',sourceOrderId:orderId,status:text(header.status),
  orderDate:text(header.orderdatum||header.datum_in),invoice:number(header.factuurnummer),quoteNumber:number(header.offertenummer),
  po:text(header.ponummer),reference:text(header.referentieklant),generalDescription:text(header.algemene_omschrijving),client,
  orderContact:text(header.contactpersoon),orderMobile:text(header.contactgsm)
 };
 const projectFolders=Object.fromEntries([['supplied',header.locaangeleverd],['photos',header.locfotos],
  ['design',header.locontwerp],['proofs',header.locproeven]].filter(([,path])=>text(path)).map(([folder,path])=>[folder,text(path)]));
 const entries=lines.map(({line,articles})=>{
  const id=number(line.orderregelid);
  return {id,activities:[],order:{
   id:key+':orderregel:'+id,sourceOrderregelId:id,sourceOrderId:orderId,sourceOrderNumber:number(line.ordernummer),
   orderNumber,customerNumber,route,client,subject:text(line.orderregelomschrijving),description:text(line.orderregelmemo),
   lineNumber:line.volgnr,qty:line.aantal??line.oplage,price:line.orderregelbedrag,status:text(line.status),invoice:number(line.factuurnummer),
   due:text(line.gewenste_leverdatum),kenteken:text(line.kenteken),chassisnummer:text(line.chassisnummer),
   meldcode:text(line.meldcode),contractnummer:text(line.contractnummer),
   accessDetails:articles.map(data=>({sourceTable:'t_'+routeId+'_artikelen',data}))
  }};
 }).sort((a,b)=>(a.order.lineNumber||0)-(b.order.lineNumber||0)||Number(a.id)-Number(b.id));
 return {key,orderId,number:orderNumber,client,customerNumber,route,description:edit?.description??source.generalDescription,
  sources:[source,...entries.map(entry=>entry.order)],lines:entries,referenceTotal:header.orderbedrag??null,projectFolders,accessEdit:edit};
}

export function createImportedOrderLookup(config,fetcher=fetch){
 async function read(args,token,rpc='portal_lookup_imported_orders'){
  const response=await fetcher(new URL('/rest/v1/rpc/'+rpc,config.supabase),{
   method:'POST',headers:{'Content-Type':'application/json',apikey:config.publicKey,Authorization:'Bearer '+token},
   body:JSON.stringify(args),signal:AbortSignal.timeout(12000)
  });
  if(!response.ok)throw Object.assign(Error('Ordergegevens ophalen mislukt.'),{status:response.status});
  return (await response.json()).map(groupFromRows);
 }
 return {
  async find(key,token){
   if(!keyPattern.test(key))return undefined;
   return (await read({p_key:key},token))[0];
  },
  async findMany(keys,token){
   const valid=[...new Set(keys.filter(key=>keyPattern.test(key)))];
   if(!valid.length)return new Map();
   if(valid.length===1){
    const order=(await read({p_key:valid[0]},token))[0];
    return new Map(order?[[order.key,order]]:[]);
   }
   const rows=await read({p_keys:valid},token,'portal_lookup_imported_order_batch');
   return new Map(rows.map(row=>[row.key,row]));
  },
  async handle(request,session){
   if(session.user?.email?.toLowerCase()!=='arnoud@stunnenberg.nl'||!session.accessToken)return json({error:'Geen toegang tot ordergegevens.'},403);
   if(request.method!=='GET')return json({error:'Gebruik GET.'},405);
   const url=new URL(request.url),orderNumber=url.searchParams.get('number')||'';
   if(!numberPattern.test(orderNumber))return json({error:'Ongeldig ordernummer.'},400);
   try{return json({groups:await read({p_number:orderNumber},session.accessToken)});}
   catch(error){
    const denied=error.status===401||error.status===403;
    return json({error:denied?'Geen toegang tot ordergegevens.':'De order kon niet uit Supabase worden opgehaald.'},denied?403:503);
   }
  }
 };
}
