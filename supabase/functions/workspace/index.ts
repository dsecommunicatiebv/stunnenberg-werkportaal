const TABLES={dossiers:'portal_request_groups',requests:'portal_request_lines',customerRecords:'portal_customer_mutations',billingFinance:'portal_billing_mutations',customerVatRates:'portal_vat_mutations',orderHeaders:'portal_app_order_headers',orders:'portal_app_order_lines',plan:'portal_app_plan_items',orderPlanningSettings:'portal_app_plan_settings'};
const gatewayHash='c1f61cec4b0907e896285c30abe414e3bf8561f88e774dcb58da8f466e9d3d9a';
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
export function createWorkspaceHandler({env,fetcher=fetch,expectedHash=gatewayHash}){
 const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 async function db(table,{query='',method='GET',data}={}){const r=await fetcher(env('SUPABASE_URL')+'/rest/v1/'+table+query,{method,headers:{apikey:env('SUPABASE_SERVICE_ROLE_KEY'),Authorization:'Bearer '+env('SUPABASE_SERVICE_ROLE_KEY'),'Content-Type':'application/json',Prefer:'return=representation'},...(data?{body:JSON.stringify(data)}:{})});if(!r.ok){let error;try{error=await r.json();}catch{}const e=Error('storage');e.code=error?.code;e.invoiceMessage=error?.message;e.status=r.status;throw e;}return r.status===204?[]:r.json();}
 const present=v=>!!String(v??'').trim()&&!['0','—','-'].includes(String(v).trim());
 const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
 const identical=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
 async function poState(h){const n=Number(h.customerNumber||0),mutations=n?await db(TABLES.customerRecords,{query:'?id=eq.'+encodeURIComponent(n+':company:default')+'&select=data,deleted'}):[],values=mutations[0]?.deleted?null:mutations[0]?.data?.values,required=typeof values?.poRequired==='boolean'?values.poRequired:h.poRequired===true;return {required,missing:required&&!present(h.po)};}
 async function orderHead(n){const rows=await db(TABLES.orderHeaders,{query:'?order_number=eq.'+encodeURIComponent(n)+'&select=data,deleted'});return rows[0]&&!rows[0].deleted?rows[0].data:null;}
 async function signedInOwner(request,siteUser){
  const authorization=request.headers.get('authorization')||'';
  if(!authorization.startsWith('Bearer '))return false;
  try{
   const identity=await fetcher(new URL('/auth/v1/user',env('SUPABASE_URL')),{
    headers:{Authorization:authorization,apikey:env('SUPABASE_ANON_KEY')},redirect:'error',signal:AbortSignal.timeout(8000)
   });
   if(!identity.ok)return false;
   const user=await identity.json();
   return user.id===siteUser&&user.email?.toLowerCase()==='arnoud@stunnenberg.nl'&&!!user.email_confirmed_at&&
    user.identities?.some(entry=>entry.provider==='azure')===true;
  }catch{return false;}
 }
 return async request=>{
  if(request.method!=='POST')return out({error:'Alleen POST.'},405);
  const gateway=request.headers.get('x-personnel-gateway');
  const legacy=!!gateway&&await digest(gateway)===expectedHash;
  if(!legacy&&(gateway||!request.headers.get('authorization')?.startsWith('Bearer ')))return out({error:'Geen toegang.'},403);
  let body;
  try{body=await request.json();}catch{return out({error:'Ongeldige invoer.'},400);}
  const {action,siteUser,payload={}}=body||{};
  if(!siteUser||payload?.actorEmail!=='arnoud@stunnenberg.nl')return out({error:'Alleen de interne beheerder kan dit uitvoeren.'},403);
  if(!legacy){
   const canWrite=['dossiers','requests','orderPlanningSettings'].includes(payload.kind)||
    payload.kind==='plan'&&!String(payload.data?.sourceLineId||'').startsWith('access:102:');
   if(!(['complete-production','production-mail-ready','production-state'].includes(action)||action==='write'&&canWrite&&payload.deleted===false)||!await signedInOwner(request,siteUser)){
    return out({error:'Geen toegang.'},403);
   }
  }
  try{
 if(action==='production-state'){
  const number=String(payload.number||'');
  if(!/^[1-9]\d{0,14}$/.test(number))return out({error:'Ongeldig ordernummer.'},400);
  const fields='&deleted=eq.false&select=id,data,revision,deleted';
  const [header]=await db(TABLES.orderHeaders,{query:'?order_number=eq.'+number+fields});
  if(!header)return out({error:'Deze order staat niet centraal.'},404);
  const [lines,plan]=await Promise.all([
   db(TABLES.orders,{query:'?header_id=eq.'+encodeURIComponent(header.id)+fields}),
   db(TABLES.plan,{query:'?data->>orderNumber=eq.'+number+fields})
  ]);
  return out({records:[{...header,kind:'orderHeaders'},...lines.map(line=>({...line,kind:'orders'})),
   ...plan.map(task=>({...task,kind:'plan'}))]});
 }
 if(action==='production-mail-ready'){
  const number=String(payload.number||'');
  if(!/^[1-9]\d{0,14}$/.test(number))return out({error:'Ongeldig ordernummer.'},400);
  const header=await orderHead(number);
  return out({ready:header?.productionDone===true});
 }
 if(action==='approve-print-price'){
 const d=payload.decision;
 if(!d||typeof d.sourceId!=='string'||d.sourceId.length>200||!Number.isSafeInteger(d.customerNumber)||d.customerNumber<0||!Number.isFinite(d.net)||d.net<=10000||![d.markup,d.discount].every(v=>Number.isFinite(v)&&v>=0&&v<=100))return out({error:'Controleer de netto inkoop, opslag en korting.'},422);
 const approval={decision:{sourceId:d.sourceId,customerNumber:d.customerNumber,net:d.net,markup:d.markup,discount:d.discount},by:'Arnoud',actor:siteUser,at:new Date().toISOString()};
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(request.headers.get('x-personnel-gateway')),{name:'HMAC',hash:'SHA-256'},false,['sign']);approval.proof=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(JSON.stringify(stable(approval))))),b=>b.toString(16).padStart(2,'0')).join('');return out({approval});
 }
 if(action==='access-order-archive'){
  const {kind,digest,part}=payload;
  if(!['orders','planning'].includes(kind))return out({error:'Onbekend archief.'},400);
  const scope='?kind=eq.'+kind+'&published_at=not.is.null';
  if(digest===undefined&&part===undefined){
   const rows=await db('portal_order_archive_snapshots',{query:scope+'&select=digest,part_count,compressed_bytes&order=published_at.desc&limit=1'});
   return rows[0]?out(rows[0]):out({error:'Archief ontbreekt.'},404);
  }
  if(typeof digest!=='string'||! /^[0-9a-f]{64}$/.test(digest)||!Number.isInteger(part)||part<0||part>=64){
   return out({error:'Ongeldig archiefdeel.'},400);
  }
  const snapshots=await db('portal_order_archive_snapshots',{query:scope+'&digest=eq.'+digest+'&select=digest'});
  if(!snapshots.length)return out({error:'Archief ontbreekt.'},404);
  const rows=await db('portal_order_archive_parts',{query:'?digest=eq.'+digest+'&part=eq.'+part+'&select=content'});
  return rows[0]?out(rows[0]):out({error:'Archiefdeel ontbreekt.'},404);
 }
 if(action==='status'){const counts={};for(const [kind,table] of Object.entries(TABLES)){const records=await db(table,{query:'?select=id&deleted=eq.false&limit=1'});counts[kind]=records.length>0;}return out({available:true,hasData:Object.values(counts).some(Boolean),collections:counts});}
 if(action==='archive-request'){
  const {id,groupRevision,lines}=payload;
  if(typeof id!=='string'||!id||id.length>150||groupRevision!==null&&(!Number.isSafeInteger(groupRevision)||groupRevision<1)||
     !lines||typeof lines!=='object'||Array.isArray(lines)||!Object.keys(lines).length||
     Object.entries(lines).some(([key,revision])=>!key||key.length>150||!Number.isSafeInteger(revision)||Number(revision)<1))
   return out({error:'Ongeldige aanvraagversie.'},400);
 }
 const orderActions={'register-invoice':'portal_register_invoice','register-credit-notes':'portal_register_credit_notes','add-order-repair':'portal_add_order_repair','paste-order-line':'portal_paste_order_line','archive-request':'portal_archive_request'};
 if(Object.hasOwn(orderActions,action)){
  try{return out(await db('rpc/'+orderActions[action],{method:'POST',data:{p_payload:payload,p_actor:siteUser}}));}
  catch(e){if(['22023','40001','23505'].includes(e.code)&&typeof e.invoiceMessage==='string')return out({error:e.invoiceMessage},e.code==='22023'?422:409);throw e;}
 }
 if(action==='create-order'){
 const sourceKey=String(payload.sourceKey||''),expected=payload.expected,values=payload.values||{};
 if(!/^(dossier|request):.{1,150}$/.test(sourceKey)||!expected||!expected.lines||typeof expected.lines!=='object'||Array.isArray(expected.lines)||!Object.keys(expected.lines).length||Object.keys(expected.lines).length>100||Object.values(expected.lines).some(n=>!Number.isSafeInteger(n)||n<1)||sourceKey.startsWith('dossier:')&&(!Number.isSafeInteger(expected.header)||expected.header<1))return out({error:'Ongeldige bronversie.'},400);
 if(['po','instruction','acceptedBy','acceptanceNote','due','forceReason'].some(k=>values[k]!==undefined&&(typeof values[k]!=='string'||values[k].length>4000))||values.due&&!/^20\d\d-\d\d-\d\d$/.test(values.due)||!Number.isSafeInteger(values.numberFloor)||values.numberFloor<600000||values.numberFloor>699999)return out({error:'Controleer de ordergegevens.'},400);
 const result=await db('rpc/portal_create_app_order',{method:'POST',data:{p_source_key:sourceKey,p_expected:expected,p_values:values,p_actor:siteUser}});return out(result);
 }
 const {kind}=payload,table=Object.hasOwn(TABLES,kind)?TABLES[kind]:null;if(!table)return out({error:'Onbekend recordtype.'},400);
 if(action==='read'){const offset=Number(payload.offset||0);if(!Number.isSafeInteger(offset)||offset<0||offset>100000)return out({error:'Ongeldige pagina.'},400);const records=await db(table,{query:'?select=id,data,revision,deleted&order=id&limit=50&offset='+offset});return out({records,more:records.length===50});}
 if(action==='complete-production'){
  const {id,revision,completedAt,status}=payload;
  if(!['orders','orderHeaders'].includes(kind)||typeof id!=='string'||!id||id.length>200||
   !Number.isSafeInteger(revision)||revision<1||typeof completedAt!=='string'||!Number.isFinite(Date.parse(completedAt))){
   return out({error:'Controleer de order en de afmelding.'},400);
  }
  const query='?id=eq.'+encodeURIComponent(id)+'&deleted=eq.false';
  const [record]=await db(table,{query:query+'&select=data,revision'});
  if(!record)return out({error:'De centrale orderregel of orderkop ontbreekt.'},409);
  const old=record.data;
  if(old.productionDone===true&&(kind==='orders'||old.status===status))return out({ok:true,id,kind,revision:record.revision,data:old});
  if(record.revision!==revision)return out({error:'De order is intussen gewijzigd. Haal de centrale gegevens opnieuw op.',conflict:true},409);
  if(['invoiced','gefactureerd','billed','cancelled','canceled','geannuleerd','vervallen','verloren'].includes(String(old.status||'').toLowerCase())){
   return out({error:'De order is al afgesloten.'},409);
  }
  const data={...old,productionDone:true,productionCompletedAt:new Date(completedAt).toISOString()};
  if(kind==='orders'){
   const plans=await db(TABLES.plan,{query:'?order_line_id=eq.'+encodeURIComponent(id)+'&deleted=eq.false&select=data'});
   if(plans.some(({data:plan})=>!plan.done&&plan.workCode!=='delivery'&&!/aflever|verzend/i.test(plan.action||'')&&
    !['cancelled','canceled','geannuleerd','vervallen','verloren'].includes(String(plan.status||'').toLowerCase()))){
    return out({error:'Er staan nog productieactiviteiten open voor deze orderregel.',conflict:true},409);
   }
   data.status=old.repair&&!old.repair.billable?'zeroInvoice':'productionDone';
   data.history=[...(old.history||[]),'Productie afgemeld · '+data.productionCompletedAt];
  }else{
   const lines=await db(TABLES.orders,{query:'?header_id=eq.'+encodeURIComponent(id)+'&deleted=eq.false&select=data'});
   if(!lines.length||!lines.every(line=>line.data.productionDone||['invoiced','gefactureerd','billed','cancelled','canceled','geannuleerd','vervallen','verloren','zeroinvoice'].includes(String(line.data.status||'').toLowerCase())||present(line.data.invoiceNumber||line.data.factuurnummer))){
    return out({error:'Er staan nog orderregels open. Sla die eerst afgemeld op.',conflict:true},409);
   }
   if(old.status==='partialInvoice'&&status==='invoiced'&&lines.some(line=>line.data.repair)&&
    lines.filter(line=>line.data.repair).every(line=>['zeroinvoice','invoiced','gefactureerd','billed'].includes(String(line.data.status||'').toLowerCase()))){
    data.status='invoiced';
   }else if(status==='productionDone')data.status='productionDone';
  }
  const [saved]=await db(table,{method:'PATCH',query:query+'&revision=eq.'+revision,
   data:{data,revision:revision+1,updated_at:new Date().toISOString(),updated_by:siteUser}});
  if(!saved)return out({error:'De order is intussen gewijzigd. Haal de centrale gegevens opnieuw op.',conflict:true},409);
  return out({ok:true,id,kind,revision:saved.revision,data:saved.data});
 }
 if(action!=='write')return out({error:'Onbekende bewerking.'},400);
 const id=String(payload.id||''),expected=Number(payload.revision),deleted=payload.deleted===true,data=payload.data;
 if(!id||id.length>200||!Number.isSafeInteger(expected)||expected<0||!data||typeof data!=='object'||Array.isArray(data)||JSON.stringify(data).length>240000||['requests','orders','dossiers'].some(k=>Object.prototype.hasOwnProperty.call(data,k)))return out({error:'Ongeldig of te groot record.'},400);
 const customer=Number(data.customerNumber||0);if(!Number.isSafeInteger(customer)||customer<0)return out({error:'Ongeldig klantnummer.'},400);
 if(['dossiers','requests'].includes(kind)&&data.id!==id)return out({error:'Recordnummer komt niet overeen.'},400);
 if(kind==='customerRecords'&&(!['company','contacts','addresses','colors','billing'].includes(data.kind)||customer<=0))return out({error:'Ongeldige klantmutatie.'},400);
 const row={id,data,customer_number:customer,revision:expected+1,deleted,updated_at:new Date().toISOString(),updated_by:siteUser};
 if(['requests','orders'].includes(kind)&&data.printCalculation?.pricing){
 if(Array.isArray(data.printCalculation.pricing.adjustments))data.printCalculation.pricing.adjustments=data.printCalculation.pricing.adjustments.map(a=>a.actor?a:{...a,by:'Arnoud',actor:siteUser,recordedAt:new Date().toISOString()});
 const p=data.printCalculation.pricing,net=Math.round((data.printCalculation.components||[]).filter(c=>c.kind==='print').reduce((s,c)=>s+Number(String(c.purchase).replace(',','.')),0)*100)/100;
 const agreementRows=customer>0?await db(TABLES.customerRecords,{query:'?id=eq.'+encodeURIComponent(customer+':company:default')+'&select=data,deleted'}):[],agreement=agreementRows[0]?.deleted?null:agreementRows[0]?.data?.values,hasDiscount=typeof agreement?.printDiscountEnabled==='boolean'?agreement.printDiscountEnabled:customer===3932;
 if(!hasDiscount&&net>10000){
 if(!legacy)return out({error:'Voor deze drukwerkprijs is een bestaande goedkeuringskoppeling nodig.'},422);
 const a=p.approval;if(!a?.proof||a.by!=='Arnoud'||a.decision?.sourceId!==(kind==='orders'?data.sourceRequestId:id)||a.decision?.customerNumber!==customer||a.decision?.net!==net||a.decision?.markup!==Number(String(p.manualMarkup).replace(',','.'))||a.decision?.discount!==Number(String(p.discountOverride).replace(',','.')))return out({error:'Arnoud moet deze drukwerkprijs expliciet bevestigen.'},422);
 const {proof,...signed}=a,key=await crypto.subtle.importKey('raw',new TextEncoder().encode(request.headers.get('x-personnel-gateway')),{name:'HMAC',hash:'SHA-256'},false,['verify']);if(!/^[a-f0-9]{64}$/.test(proof)||!await crypto.subtle.verify('HMAC',key,Uint8Array.from(proof.match(/../g),x=>parseInt(x,16)),new TextEncoder().encode(JSON.stringify(stable(signed)))))return out({error:'De prijsbevestiging van Arnoud is niet geldig. Bevestig opnieuw.'},422);
 }
 }
 if(kind==='dossiers')row.title=String(data.title||'').slice(0,500);
 if(kind==='requests'){row.title=String(data.subject||'').slice(0,500);row.group_id=data.dossierId||null;row.route=String(data.route||'').slice(0,50);row.status=String(data.status||'new');if(!['new','calc','ready','sent','approved','declined','question','ordered'].includes(row.status))return out({error:'Ongeldige aanvraagstatus.'},400);const previous=expected>0?await db(table,{query:'?id=eq.'+encodeURIComponent(id)+'&select=status,data'}):[];if(!previous.length||previous[0].status!==row.status)row.data={...data,statusStartedAt:new Date().toISOString()};else if(previous[0].data?.statusStartedAt)row.data={...data,statusStartedAt:previous[0].data.statusStartedAt};if(row.group_id&&!deleted){const parents=await db(TABLES.dossiers,{query:'?id=eq.'+encodeURIComponent(row.group_id)+'&select=customer_number,deleted'});if(!parents.length||parents[0].deleted||Number(parents[0].customer_number)!==customer)return out({error:'Sla eerst de bijbehorende aanvraag met dezelfde klant op.'},409);}}
 if(kind==='customerRecords')row.kind=data.kind;
 if(kind==='orderHeaders'){
 const previous=await db(table,{query:'?id=eq.'+encodeURIComponent(id)+'&select=data,deleted'}),old=previous[0]?.data;
 if(!old||previous[0].deleted||deleted||expected===0)return out({error:'Orderkoppen worden centraal vanuit de aanvraag aangemaakt.'},409);
 const mutable=['po','poRequired','poWorkflow','billingWorkflow','workflowHistory','productionDone','productionCompletedAt','status','invoiceNumber','expectedDeliveryDate'],omit=v=>Object.fromEntries(Object.entries(v).filter(([k])=>!mutable.includes(k)));
 if(!identical(omit(old),omit(data)))return out({error:'Vaste ordergegevens en prijzen mogen niet via de verwerking worden gewijzigd.'},409);
 const po=await poState({...old,po:data.po});data.poRequired=po.required;data.poWorkflow??={};
 for(const key of ['orderOverride','deliveryOverride']){const value=data.poWorkflow[key],was=old.poWorkflow?.[key];if(value&&!identical(value,was)){if(!String(value.reason||'').trim()||String(value.reason).length>4000)return out({error:'Vul de reden voor het forceren door Arnoud in.'},422);data.poWorkflow[key]={at:new Date().toISOString(),reason:String(value.reason).trim(),by:'Arnoud',actor:siteUser};}}
 if(po.missing&&data.poWorkflow.deliveryReleasedAt&&!data.poWorkflow.deliveryOverride?.reason)return out({error:'PO ontbreekt: Arnoud moet aflevering afzonderlijk forceren.'},422);
 if(!identical(data.billingWorkflow?.creditNotes||[],old.billingWorkflow?.creditNotes||[]))
  return out({error:'Creditfacturen kunnen alleen via de centrale factuuractie worden gewijzigd.'},409);
 const fiscalChanged=(['invoiced','invoicePending'].includes(data.status)&&data.status!==old.status)||!identical(data.billingWorkflow?.invoice,old.billingWorkflow?.invoice)||!identical(data.billingWorkflow?.yukiFiat,old.billingWorkflow?.yukiFiat)||data.invoiceNumber!==old.invoiceNumber;
 if(po.missing&&fiscalChanged)return out({error:'Factureren geblokkeerd: verplicht PO-nummer ontbreekt.'},422);
 row.data={...data,poWorkflow:data.poWorkflow};
 }

 if(kind==='orders'){
  const header=await orderHead(String(data.orderNumber||''));if(header&&(await poState(header)).missing&&(['invoiced','invoicePending'].includes(data.status)||present(data.invoiceNumber)||present(data.invoice)&&data.invoice!=='—'))return out({error:'Factureren geblokkeerd: verplicht PO-nummer ontbreekt.'},422);
  const previous=await db(table,{query:'?id=eq.'+encodeURIComponent(id)+'&select=data,deleted'}),old=previous[0]?.data;
  const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
  if(!old||previous[0].deleted||deleted||JSON.stringify(stable(data.approvedSnapshot))!==JSON.stringify(stable(old.approvedSnapshot))||['id','orderNumber','sourceRequestId','sourceDossierId','customerNumber','route','lineNumber'].some(k=>data[k]!==old[k])||Number(data.price)!==Number(old.price)||data.central!==true)return out({error:'De bevestigde ordergegevens of verkoopprijs mogen niet ongemerkt veranderen.'},409);
 }
 if(kind==='plan'){
  const source=String(data.sourceLineId||''),hours=Number(data.hours),date=String(data.date||'');
  if(String(data.id)!==id||!Number.isSafeInteger(Number(data.id))||Number(data.id)<1||!source||source.length>200||!Number.isFinite(hours)||hours<0||hours>10000||!/^20\d\d-\d\d-\d\d$/.test(date)||Number.isNaN(Date.parse(date+'T12:00:00Z'))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date||!Array.isArray(data.people)||data.people.length>20||data.people.some(n=>typeof n!=='string'||n.length>100))return out({error:'Controleer de planningsregel.'},400);

  if(source.startsWith('access:102:')){
   const matches=await db('portal_access_plan_sources',{query:'?id=eq.'+encodeURIComponent(source)+'&select=id,customer_number,order_number,route,archive_key'});
   const reference=matches[0];
   if(!reference||String(data.orderNumber)!==reference.order_number||data.planningGroup!==reference.route+':'+reference.order_number||
      data.accessArchiveKey!==reference.archive_key||Number(data.customerNumber)!==reference.customer_number){
    return out({error:'De planning hoort niet bij deze Access-orderregel.'},409);
   }
   if(expected>0){
    const previous=await db(table,{query:'?id=eq.'+encodeURIComponent(id)+'&select=access_source_line_id'});
    if(previous[0]?.access_source_line_id!==source)return out({error:'De bronorderregel mag niet worden gewijzigd.'},409);
   }
   row.access_source_line_id=source;row.order_line_id=null;row.request_line_id=null;row.customer_number=reference.customer_number;
   row.data={...data,central:true};
  }else{
  const order=await db(TABLES.orders,{query:'?id=eq.'+encodeURIComponent(source)+'&select=id,customer_number,route,data,deleted'});
  if(order.length&&!order[0].deleted){if(String(data.orderNumber)!==order[0].data.orderNumber||data.planningGroup!==order[0].route+':'+order[0].data.orderNumber)return out({error:'De planning hoort niet bij deze order.'},409);const h=await orderHead(order[0].data.orderNumber);if(h){const po=await poState(h);if(po.missing&&!h.poWorkflow?.orderOverride?.reason)return out({error:'PO vereist: Arnoud moet de order eerst forceren.'},422);if(po.missing&&data.done&&data.workCode==='delivery'&&!h.poWorkflow?.deliveryOverride?.reason)return out({error:'PO ontbreekt: aflevering vereist afzonderlijke vrijgave door Arnoud.'},422);}
  row.order_line_id=source;row.request_line_id=null;row.customer_number=order[0].customer_number;}
  else{const request=await db(TABLES.requests,{query:'?id=eq.'+encodeURIComponent(source)+'&select=id,customer_number,status,deleted'});if(!request.length||request[0].deleted||request[0].status==='ordered')return out({error:'De gekoppelde order of aanvraag ontbreekt of is gewijzigd.'},409);row.request_line_id=source;row.order_line_id=null;row.customer_number=request[0].customer_number;}
  row.data={...data,central:true};
  }
 }
 if(kind==='orderPlanningSettings'){
  const match=id.match(/^(Belettering|Drukwerk):(6\d{5})$/);if(!match)return out({error:'Ongeldige planningsgroep.'},400);
  const header=await db(TABLES.orderHeaders,{query:'?order_number=eq.'+match[2]+'&select=id,customer_number,deleted'});if(!header.length||header[0].deleted)return out({error:'De centrale order ontbreekt.'},409);row.header_id=header[0].id;row.customer_number=header[0].customer_number;
 }

 let result;
 if(expected===0){result=await db(table,{method:'POST',data:row});}else{result=await db(table,{method:'PATCH',query:'?id=eq.'+encodeURIComponent(id)+'&revision=eq.'+expected+(legacy?'':'&deleted=eq.false'),data:row});if(!result.length)return out({error:'Dit record is elders gewijzigd. Haal de centrale gegevens opnieuw op; je lokale kopie is behouden.',conflict:true,id,kind},409);}
 return out({ok:true,id,kind,revision:result[0].revision,data:result[0].data});
 }catch(e){if(e.code==='40001')return out({error:'De aanvraag of calculatie is gewijzigd. Haal de centrale gegevens opnieuw op en controleer de order.',conflict:true},409);if(e.code==='22023'||e.code==='22P02'||e.code==='22007'||e.code==='22008')return out({error:'Controleer klant, akkoord, leverdatum en de volledige gecontroleerde calculatie.'},422);if(e.code==='23505')return out({error:'Dit record bestaat al centraal. Je lokale kopie is behouden.',conflict:true},409);return out({error:'Centrale opslag is niet bereikbaar. Je lokale kopie blijft behouden.'},503);}};
}
if(typeof Deno!=='undefined')Deno.serve(createWorkspaceHandler({env:name=>Deno.env.get(name)||''}));
