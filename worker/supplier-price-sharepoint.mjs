const supplierFolders={nauta:'Nautasign',vink:'Vink VTS',panelVision:'Panel Vision'};
const supplierMaxBytes=8*1024*1024;
const supplierXlsx='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const supplierGraph='https://graph.microsoft.com';
const supplierFolderPath=(drive,folder,supplier)=>supplierGraph+'/v1.0/drives/'+encodeURIComponent(drive)+
 '/items/'+encodeURIComponent(folder)+':/'+encodeURIComponent(supplierFolders[supplier]);

async function supplierSharePointToken(send,tenant,client,secret){
 const response=await send('https://login.microsoftonline.com/'+encodeURIComponent(tenant)+'/oauth2/v2.0/token',{
  method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({client_id:client,client_secret:secret,scope:supplierGraph+'/.default',grant_type:'client_credentials'}),
  redirect:'error',signal:AbortSignal.timeout(12000)
 });
 return response.ok?(await response.json()).access_token:null;
}

async function readSupplierWorkbook(body){
 if(!body)return null;
 const reader=body.getReader(),chunks=[];
 let length=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   length+=value.length;
   if(length>supplierMaxBytes){await reader.cancel();return null;}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(length);
 let pos=0;
 for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}
 return bytes;
}

function validSupplierWorkbook(bytes){
 return bytes?.length>=22&&new DataView(bytes.buffer).getUint32(0,true)===0x04034b50;
}

async function latestSupplierWorkbook(send,json,drive,folder,supplier,token){
 let page=supplierFolderPath(drive,folder,supplier)+':/children?$select=id,name,size,file,lastModifiedDateTime';
 const graphOptions={headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(12000)};
 let latest=null;
 for(let pages=0;page;pages++){
  if(pages>=10||new URL(page).origin!==supplierGraph)
   return json({error:'De leveranciersmap kon niet volledig worden gelezen.'},502);
  const response=await send(page,graphOptions);
  if(response.status===404)return json({error:'De map Inkoop / '+supplierFolders[supplier]+' is niet gevonden.'},404);
  if(response.status===403)return json({error:'De app heeft geen leesrechten voor de leveranciersmap in SharePoint.'},403);
  if(!response.ok)return json({error:'De leveranciersmap kon niet worden gelezen.'},502);
  const listing=await response.json();
  for(const item of listing.value||[]){
   if(!item.file||!item.id||typeof item.name!=='string'||/^~\$/.test(item.name)||!/\.xlsx$/i.test(item.name))continue;
   const modified=Date.parse(item.lastModifiedDateTime);
   if(!Number.isFinite(modified))continue;
   if(!latest||modified>latest.modified||modified===latest.modified&&item.name.localeCompare(latest.name)>0)
    latest={id:item.id,name:item.name,size:item.size,modified};
  }
  page=listing['@odata.nextLink'];
 }
 if(!latest)return json({error:'Geen Excel-prijslijst gevonden in Inkoop / '+supplierFolders[supplier]+'.'},404);
 if(latest.size>supplierMaxBytes)return json({error:'De laatst gewijzigde Excel is groter dan 8 MB.'},413);
 const endpoint=supplierGraph+'/v1.0/drives/'+encodeURIComponent(drive)+'/items/'+encodeURIComponent(latest.id)+'/content';
 let response=await send(endpoint,{...graphOptions,redirect:'manual',signal:AbortSignal.timeout(18000)});
 if(response.status===302){
  const location=new URL(response.headers.get('Location'));
  if(location.protocol!=='https:'||location.username||location.password||location.port||
    !/(^|\.)(sharepoint\.com|1drv\.com|sharepointonline\.com)$/i.test(location.hostname))
   return json({error:'SharePoint gaf geen geldige downloadlocatie terug.'},502);
  response=await send(location,{redirect:'error',signal:AbortSignal.timeout(18000)});
 }
 if(!response.ok)return json({error:'De Excel kon niet van SharePoint worden opgehaald.'},502);
 if(Number(response.headers.get('Content-Length'))>supplierMaxBytes)
  return json({error:'De laatst gewijzigde Excel is groter dan 8 MB.'},413);
 const bytes=await readSupplierWorkbook(response.body);
 if(!bytes)return json({error:'De laatst gewijzigde Excel is groter dan 8 MB.'},413);
 if(!validSupplierWorkbook(bytes))return json({error:'Het opgehaalde bestand is geen geldige Excel-prijslijst.'},422);
 return new Response(bytes,{headers:{'Content-Type':supplierXlsx,'Cache-Control':'no-store',
  'X-Supplier-File-Name':encodeURIComponent(latest.name),'X-Content-Type-Options':'nosniff'}});
}

export async function supplierPriceSharePoint(request,env,send,json,ownerEmail){
 const url=new URL(request.url);
 if(!request.headers.get('oai-authenticated-user-id')||request.headers.get('oai-authenticated-user-email')?.toLowerCase()!==ownerEmail)
  return json({error:'Alleen de interne beheerder kan leveranciersprijslijsten verwerken.'},403);
 const origin=request.headers.get('origin');
 if(origin&&origin!==url.origin)return json({error:'Niet toegestaan.'},403);
 const {SHAREPOINT_TENANT_ID:tenant,SHAREPOINT_CLIENT_ID:client,SHAREPOINT_CLIENT_SECRET:secret,
  SHAREPOINT_DRIVE_ID:drive,SHAREPOINT_INKOOP_FOLDER_ID:folder}=env;
 const configured=Boolean(tenant&&client&&secret&&drive&&folder);
 const supplier=url.searchParams.get('supplier');
 const download=request.method==='GET'&&supplier!==null;
 if(request.method==='GET'&&!download)return json({configured});
 if(!download&&request.method!=='POST')return json({error:'Ongeldige aanvraag.'},405);
 if(!configured)return json({error:'De SharePoint-map Inkoop is nog niet aangesloten.'},503);
 if(!Object.hasOwn(supplierFolders,supplier))return json({error:'Kies een geldige leverancier.'},400);
 if(download){
  try{
   const token=await supplierSharePointToken(send,tenant,client,secret);
   if(!token)return json({error:'SharePoint-aanmelding is niet gelukt.'},502);
   return await latestSupplierWorkbook(send,json,drive,folder,supplier,token);
  }catch{return json({error:'SharePoint is tijdelijk niet bereikbaar.'},502);}
 }
 const original=url.searchParams.get('name')||'';
 if(!original.toLowerCase().endsWith('.xlsx')||
  original.length>140||/[\\/\x00-\x1f]/.test(original)||request.headers.get('content-type')!==supplierXlsx)
  return json({error:'Kies een geldige leverancier en Excel-prijslijst.'},400);
 if(!request.body||Number(request.headers.get('content-length'))>supplierMaxBytes)
  return json({error:'Het bestand mag maximaal 8 MB zijn.'},413);
 try{
  const bytes=await readSupplierWorkbook(request.body);
  if(!bytes)return json({error:'Het bestand mag maximaal 8 MB zijn.'},413);
  if(!validSupplierWorkbook(bytes))return json({error:'Het bestand is geen geldige Excel-prijslijst.'},400);
  const token=await supplierSharePointToken(send,tenant,client,secret);
  if(!token)return json({error:'SharePoint-aanmelding is niet gelukt.'},502);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  const basename=original.slice(0,-5).replace(/["*:<>?\x7f|#%]/g,'_').replace(/^\.+|[. ]+$/g,'')||'prijslijst';
  const name=basename+'-'+digest+'.xlsx';
  const endpoint=supplierFolderPath(drive,folder,supplier)+'/'+encodeURIComponent(name)+':/content';
  const response=await send(endpoint,{
   method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':supplierXlsx},
   body:bytes,redirect:'error',signal:AbortSignal.timeout(18000)
  });
  if(!response.ok)return json({error:'SharePoint kon het bestand niet bewaren in de leveranciersmap.'},502);
  return json({saved:true,name});
 }catch{
  return json({error:'SharePoint is tijdelijk niet bereikbaar.'},502);
 }
}
