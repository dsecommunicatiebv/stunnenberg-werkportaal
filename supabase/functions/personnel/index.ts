// Only the Site server knows the high-entropy gateway key. PINs and sessions never enter the browser bundle.
const ITERATIONS=150000;
const bytesHex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const unhex=s=>Uint8Array.from(String(s).match(/.{2}/g)||[],v=>parseInt(v,16));
export async function hash(value){return bytesHex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));}
export async function pinHash(pin,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);return bytesHex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:unhex(salt),iterations:ITERATIONS,hash:'SHA-256'},key,256));}
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
// A one-way digest is safe to version; the original gateway key is a hosted runtime secret.
const GATEWAY_HASH='c1f61cec4b0907e896285c30abe414e3bf8561f88e774dcb58da8f466e9d3d9a';
export function createPersonnelHandler({env,fetcher=fetch,now=()=>new Date(),gatewayHash=GATEWAY_HASH}){
 const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 async function db(table,{method='GET',query='',data,returning=true}={}){const r=await fetcher(env('SUPABASE_URL')+'/rest/v1/'+table+query,{method,headers:{apikey:env('SUPABASE_SERVICE_ROLE_KEY'),Authorization:'Bearer '+env('SUPABASE_SERVICE_ROLE_KEY'),'Content-Type':'application/json',Prefer:returning?'return=representation':'return=minimal'},...(data!==undefined?{body:JSON.stringify(data)}:{})});if(!r.ok){let detail;try{detail=await r.json();}catch{}console.error('hr_storage',{table,status:r.status,code:detail?.code});throw Error('storage:'+r.status+':'+String(detail?.code||'unknown'));}return !returning||r.status===204?[]:r.json();}
 async function audit(actor,id,action,fields=[]){try{await db('hr_audit',{method:'POST',data:{actor,employee_id:id,action,changed_fields:fields},returning:false});return true;}catch{return false;}}
 async function failure(a){for(let i=0;i<5;i++){const count=a.locked_until&&new Date(a.locked_until)<=now()?1:a.failed_count+1;const rows=await db('hr_accounts',{method:'PATCH',query:'?employee_id=eq.'+encodeURIComponent(a.employee_id)+'&failed_count=eq.'+a.failed_count,data:{failed_count:count,locked_until:count>=5?new Date(+now()+900000).toISOString():null}});if(rows.length)return;const next=await db('hr_accounts',{query:'?employee_id=eq.'+encodeURIComponent(a.employee_id)});if(!next.length)return;a=next[0];}}
 return async request=>{
  if(request.method!=='POST')return reply({error:'Alleen POST.'},405);
  if(!equal(await hash(request.headers.get('x-personnel-gateway')||''),gatewayHash))return reply({error:'Geen toegang.'},403);
  let body;try{body=await request.json();}catch{return reply({error:'Ongeldige invoer.'},400);}const {action,siteUser,session='',payload={}}=body||{};
  if(!siteUser||typeof siteUser!=='string'||siteUser.length>200)return reply({error:'Meld je aan bij het werkportaal.'},401);
  try{
   if(action==='rosters'){const rows=await db('hr_profiles',{query:'?id=neq.MARG&select=id,name,department,roster,capacity_percentage,in_service,start_date,out_of_service,end_date,removed'});return reply({people:rows.map(p=>({id:p.id,name:p.name,department:p.department,roster:p.roster,percentage:Number(p.capacity_percentage),inService:p.in_service,start:p.start_date||'',outOfService:p.out_of_service,end:p.end_date||'',removed:p.removed}))});}
   if(action==='login'){
    const username=String(payload.username||'').trim().toLowerCase(),pin=String(payload.pin||'');
    if(!/^[a-z]{2,30}$/.test(username)||!/^\d{4}$/.test(pin)||String(payload.token||'').length<40)return reply({error:'Gebruikersnaam of code onjuist.'},401);
    const rows=await db('hr_accounts',{query:'?username=eq.'+encodeURIComponent(username)}),a=rows[0];
    if(!a?.enabled||!a.pin_hash)return reply({error:'Gebruikersnaam of code onjuist.'},401);
    if(a.locked_until&&new Date(a.locked_until)>now())return reply({error:'Te veel pogingen. Probeer het over 15 minuten opnieuw.'},429);
    if(!equal(await pinHash(pin,a.pin_salt),a.pin_hash)){await failure(a);return reply({error:'Gebruikersnaam of code onjuist.'},401);}
    await db('hr_accounts',{method:'PATCH',query:'?employee_id=eq.'+a.employee_id,data:{failed_count:0,locked_until:null},returning:false});
    await db('hr_sessions',{method:'POST',data:{token_hash:await hash(payload.token),employee_id:a.employee_id,site_user_id:siteUser,expires_at:new Date(+now()+28800000).toISOString()},returning:false});
    return reply({user:{id:a.employee_id,username:a.username,role:a.role}});
   }
   if(typeof session!=='string'||session.length<40)return reply({error:'Log in met je naam en code.'},401);
   const tokenHash=await hash(session),sessions=await db('hr_sessions',{query:'?token_hash=eq.'+tokenHash+'&site_user_id=eq.'+encodeURIComponent(siteUser)+'&expires_at=gt.'+encodeURIComponent(now().toISOString())});
   if(!sessions.length)return reply({error:'Log in met je naam en code.'},401);
   const accounts=await db('hr_accounts',{query:'?employee_id=eq.'+sessions[0].employee_id}),a=accounts[0];if(!a?.enabled)return reply({error:'Deze login is niet actief.'},401);
   if(action==='logout'){await db('hr_sessions',{method:'DELETE',query:'?token_hash=eq.'+tokenHash,returning:false});return reply({ok:true});}
   if(action==='list'){
    const query=a.role==='manager'?'?order=name':'?id=eq.'+a.employee_id;
    const profiles=await db('hr_profiles',{query});
    const acs=a.role==='manager'?await db('hr_accounts',{query:'?select=employee_id,username,role,enabled'}):[{employee_id:a.employee_id,username:a.username,role:a.role,enabled:a.enabled}];
    return reply({user:{id:a.employee_id,username:a.username,role:a.role},profiles:profiles.map(p=>{const ac=acs.find(x=>x.employee_id===p.id);return {...p,login_enabled:!!ac?.enabled,username:ac?.username||'',login_role:ac?.role||'employee'};})});
   }
   const id=String(payload.id||'');if(!/^[a-zA-Z0-9_-]{1,30}$/.test(id)||a.role!=='manager'&&id!==a.employee_id)return reply({error:'Je hebt alleen toegang tot je eigen gegevens.'},403);
   const rows=await db('hr_profiles',{query:'?id=eq.'+id}),p=rows[0];if(!p)return reply({error:'Personeelskaart niet gevonden.'},404);
   if(action==='pin'){
    if(a.role!=='manager'&&!equal(await pinHash(String(payload.currentPin||''),a.pin_salt),a.pin_hash))return reply({error:'Huidige code onjuist.'},400);
    if(!/^\d{4}$/.test(String(payload.newPin||'')))return reply({error:'Gebruik een code van vier cijfers.'},400);
    const salt=bytesHex(crypto.getRandomValues(new Uint8Array(16))),encoded=await pinHash(payload.newPin,salt);
    await db('hr_accounts',{method:'PATCH',query:'?employee_id=eq.'+id,data:{pin_hash:encoded,pin_salt:salt,enabled:true,failed_count:0,locked_until:null,updated_at:now().toISOString()},returning:false});
    await db('hr_sessions',{method:'DELETE',query:'?employee_id=eq.'+id+'&token_hash=neq.'+tokenHash,returning:false});const logged=await audit(a.employee_id,id,'pin_changed');return reply({ok:true,...(!logged?{warning:'Code opgeslagen; de wijzigingshistorie kon niet worden bijgewerkt.'}:{})});
   }
   if(action!=='save')return reply({error:'Onbekende bewerking.'},400);
   if(Number(payload.version)!==p.version)return reply({error:'Deze kaart is intussen gewijzigd. Open hem opnieuw.'},409);
   const changes=payload.changes;if(!changes||Array.isArray(changes)||typeof changes!=='object')return reply({error:'Ongeldige invoer.'},400);
   const allowed=['work_email','mobile','address','postal_code','city','birth_date'];if(a.role==='manager')allowed.push('name','surname','department','job_title','start_date','end_date','in_service','out_of_service','removed','roster','capacity_percentage');
   if(Object.keys(changes).some(k=>!allowed.includes(k)))return reply({error:'Dit veld kan alleen door administratie of Arnoud worden gewijzigd.'},403);
   for(const [k,v] of Object.entries(changes)){if(['in_service','out_of_service','removed'].includes(k)){if(typeof v!=='boolean')return reply({error:'Controleer de status.'},400);}else if(!['roster','capacity_percentage','start_date','end_date','birth_date'].includes(k)&&(typeof v!=='string'||v.length>200))return reply({error:'Gebruik maximaal 200 tekens per veld.'},400);}
   const next={...p,...changes};
   const validDate=v=>{try{return v===null||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;}catch{return false;}};
   if(!validDate(next.birth_date)||next.birth_date&&next.birth_date>now().toISOString().slice(0,10))return reply({error:'Controleer de geboortedatum.'},400);
   if(!next.name.trim()||!['Kantoor','Studio','Logistiek','Montage'].includes(next.department)||!Array.isArray(next.roster)||next.roster.length!==7||next.roster.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0||n>24)||typeof next.capacity_percentage!=='number'||!Number.isFinite(next.capacity_percentage)||next.capacity_percentage<0||next.capacity_percentage>100||!validDate(next.start_date)||!validDate(next.end_date)||next.start_date&&next.end_date&&next.end_date<next.start_date)return reply({error:'Controleer naam, afdeling, datums, roosteruren en capaciteit.'},400);
   if(next.work_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.work_email))return reply({error:'Controleer het e-mailadres.'},400);
   const updated=await db('hr_profiles',{method:'PATCH',query:'?id=eq.'+id+'&version=eq.'+p.version,data:{...changes,version:p.version+1,updated_at:now().toISOString()}});
   if(!updated.length)return reply({error:'Deze kaart is intussen gewijzigd. Open hem opnieuw.'},409);const logged=await audit(a.employee_id,id,'profile_updated',Object.keys(changes));return reply({ok:true,version:p.version+1,...(!logged?{warning:'Gegevens opgeslagen; de wijzigingshistorie kon niet worden bijgewerkt.'}:{})});
  }catch(error){console.error('hr_operation',{action,error:error?.name,message:error?.message==='storage'?'storage':'runtime'});return reply({error:'Opslaan of ophalen is niet gelukt. Probeer opnieuw.'},503);}
 };
}
if(typeof Deno!=='undefined')Deno.serve(createPersonnelHandler({env:name=>Deno.env.get(name)||''}));
