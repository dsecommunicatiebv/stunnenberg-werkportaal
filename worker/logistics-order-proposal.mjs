const orderProposalWorkPeriods=[[495,600],[615,750],[780,900],[915,990]];

function validOrderProposalDate(value){
 if(typeof value!=='string'||!/^20\d\d-\d\d-\d\d$/.test(value))return false;
 const date=new Date(value+'T12:00:00Z');
 return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value;
}
function validOrderProposalBlock(block,number,today,due){
 return !!block&&typeof block.line==='string'&&new RegExp('^'+number+'-\\d{1,4}$').test(block.line)&&
  typeof block.code==='string'&&/^[a-z]{2,20}$/.test(block.code)&&
  Number.isInteger(block.start)&&Number.isInteger(block.end)&&block.start<block.end&&
  validOrderProposalDate(block.date)&&block.date>=today&&(!due||block.date<=due)&&
  new Date(block.date+'T12:00:00Z').getUTCDay()%6!==0&&
  orderProposalWorkPeriods.some(([from,to])=>block.start>=from&&block.end<=to);
}
const proposalOverlaps=(a,b)=>a.date===b.date&&a.start<b.end&&b.start<a.end;

export async function logisticsOrderProposalRoute(request,env,respond,verifyPersonnel,readSession){
 const account=request.headers.get('oai-authenticated-user-id');
 if(!account)return respond({error:'Meld je aan bij het Werkportaal.'},401);
 const write=request.method==='POST';
 if(!write&&request.method!=='GET')return respond({error:'Verkeerde methode.'},405);
 if(write&&request.headers.get('origin')!==new URL(request.url).origin)return respond({error:'Niet toegestaan.'},403);
 const storage=env.LOGISTICS_DB,store=env.LOGISTICS_STORE;
 if(!storage&&!store)return respond({error:'Bevestigde productievoorstellen zijn tijdelijk niet beschikbaar.'},503);
 let username='';
 const session=readSession(request);
 if(session){
  try{
   const result=await verifyPersonnel(account,session);
   if(result.status===200)username=result.data.user?.username||'';
  }catch{}
 }
 const canConfirm=['arnoud','berry'].includes(username);
 if(write&&!username)return respond({error:'Meld je aan met je eigen voornaam en code.'},401);
 if(write&&!canConfirm)return respond({error:'Alleen Berry en Arnoud kunnen productievoorstellen bevestigen.'},403);
 try{
  const state=store ? await store.read('order_proposals') : await storage.prepare('SELECT revision, proposals FROM logistics_order_proposals WHERE id = 1').first();
  const revision=state?.revision??0,proposals=store ? state.entries : state ? JSON.parse(state.proposals) : [];
  if(!write)return respond({revision,proposals,canConfirm,needsLogin:!username});
  if(!request.headers.get('content-type')?.startsWith('application/json'))return respond({error:'Ongeldige invoer.'},415);
  const input=await request.text();
  if(input.length>50000)return respond({error:'Het voorstel is te groot.'},413);
  let body;
  try{body=JSON.parse(input);}catch{return respond({error:'Ongeldige invoer.'},400);}
  if(body?.revision!==revision)return respond({error:'Een voorstel is ondertussen gewijzigd. Haal de afspraken opnieuw op.'},409);
  const {number,customerDue='',blocks}=body;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  if(typeof number!=='string'||!/^6\d{5}$/.test(number)||customerDue&&!validOrderProposalDate(customerDue)||
   !Array.isArray(blocks)||blocks.length===0||blocks.length>100||!blocks.every(block=>validOrderProposalBlock(block,number,today,customerDue))||
   new Set(blocks.map(block=>block.line+'|'+block.code)).size!==blocks.length)
   return respond({error:'Controleer de order, uiterste opleverdatum en de tijdblokken van Luc.'},400);
  const others=proposals.filter(proposal=>proposal.number!==number);
  const booked=others.flatMap(proposal=>proposal.blocks);
  if(blocks.some((block,index)=>booked.some(other=>proposalOverlaps(block,other))||
    blocks.slice(index+1).some(other=>proposalOverlaps(block,other))))
   return respond({error:'Een blok overlapt met een al bevestigd productievoorstel voor Luc.'},409);
  const confirmed={number,customerDue,confirmedBy:username==='berry'?'Berry':'Arnoud',confirmedAt:new Date().toISOString(),
   blocks:blocks.map(({line,code,date,start,end})=>({line,code,date,start,end}))};
  const next=[...others,confirmed],value=JSON.stringify(next);
  const changed=store?await store.write('order_proposals',revision,next):revision===0?
   await storage.prepare('INSERT INTO logistics_order_proposals (id, revision, proposals) VALUES (1, 1, ?) ON CONFLICT (id) DO NOTHING').bind(value).run():
   await storage.prepare('UPDATE logistics_order_proposals SET proposals = ?, revision = revision + 1 WHERE id = 1 AND revision = ?').bind(value,revision).run();
  if(store?!changed:!changed.meta.changes)return respond({error:'De afspraken zijn ondertussen gewijzigd. Haal ze opnieuw op.'},409);
  return respond({revision:revision+1,proposals:next,canConfirm:true,needsLogin:false});
 }catch{return respond({error:'Het productievoorstel kon niet worden opgehaald of bevestigd.'},503);}
}
