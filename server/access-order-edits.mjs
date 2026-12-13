const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
const validKey=/^access:102:(drij|belettering):[1-9][0-9]*$/;

export function createAccessOrderEdits(config,findOrder,fetcher=fetch){
 let snapshot;
 async function rpc(name,token,args){
  const response=await fetcher(new URL('/rest/v1/rpc/'+name,config.supabase),{
   method:'POST',headers:{'Content-Type':'application/json',apikey:config.publicKey,Authorization:'Bearer '+token},
   body:JSON.stringify(args),signal:AbortSignal.timeout(12000)
  });
  const result=await response.json();
  if(response.ok)return result;
  const status=['40001','23505'].includes(result.code)?409:response.status===403||response.status===401?403:
   result.code==='22023'?400:503;
  const message=status===409?'De ordergegevens zijn intussen gewijzigd. Open de order opnieuw.':
   status===403?'Geen toegang tot orderwijzigingen.':status===400?'Controleer de PO en de orderomschrijving.':'Orderwijzigingen ophalen of opslaan mislukt.';
  throw Object.assign(Error(message),{status});
 }
 function read(token){
  if(!snapshot||snapshot.expires<=Date.now()){
   const promise=rpc('portal_read_access_order_edits',token,{}).catch(error=>{
    if(snapshot?.promise===promise)snapshot=null;
    throw error;
   });
   snapshot={promise,expires:Date.now()+5000};
  }
  return snapshot.promise;
 }
 async function find(key,token){
  const rows=await read(token);
  return rows.find(row=>row.key===key)||null;
 }
 async function handle(request,session){
  if(session.user?.email?.toLowerCase()!=='arnoud@stunnenberg.nl'||!session.accessToken){
   return json({error:'Geen toegang tot orderwijzigingen.'},403);
  }
  const origin=request.headers.get('origin');
  if(origin&&origin!==new URL(request.url).origin)return json({error:'Niet toegestaan.'},403);
  if(!['GET','POST'].includes(request.method))return json({error:'Verkeerde methode.'},405);
  try{
   if(request.method==='GET')return json({edits:await read(session.accessToken)});
   if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Ongeldige invoer.'},400);
   let input;
   try{input=await request.json();}catch{return json({error:'Ongeldige invoer.'},400);}
   const {key,po,description,customerReference,revision}=input||{};
   if(typeof key!=='string'||!validKey.test(key)||key.length>100||typeof po!=='string'||po.trim().length>150||
      typeof description!=='string'||description.trim().length>500||typeof customerReference!=='string'||customerReference.trim().length>1000||
      !Number.isSafeInteger(revision)||revision<0)return json({error:'Controleer de PO en de orderomschrijving.'},400);
   const order=await findOrder(key,session.accessToken);
   if(!order||order.missingHead)return json({error:'Orderkop ontbreekt in het Access-archief.'},404);
   const saved=await rpc('portal_write_access_order_edit',session.accessToken,{
    p_key:key,p_po:po.trim(),p_description:description.trim(),p_customer_reference:customerReference.trim(),p_revision:revision
   });
   snapshot=null;
   return json(saved);
  }catch(error){
   return json({error:error.status?error.message:'Orderwijzigingen ophalen of opslaan mislukt.'},error.status||503);
  }
 }
 return {handle,find};
}
