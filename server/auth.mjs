import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const redirect=path=>new Response(null,{status:303,headers:{Location:path,'Cache-Control':'no-store'}});
export function safeReturn(value,origin){try{if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\\\r\n]/.test(value))return '/';const u=new URL(value,origin);if(u.origin!==origin||u.pathname.startsWith('/auth/')||u.pathname.startsWith('/api/')||u.pathname.startsWith('/signin-'))return '/';return u.pathname+u.search;}catch{return '/';}}
export function createAuth(config,{fetcher=fetch,now=Date.now,clientFactory=createClient}={}){
 const prefix=config.secure?'__Host-st-':'st-local-',names={access:prefix+'access',refresh:prefix+'refresh',flow:prefix+'flow'},refreshes=new Map();
 const seal=(name,value)=>{const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',config.key,iv);cipher.setAAD(Buffer.from(name));const bytes=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url');};
 function unseal(name,text){try{if(!text||text.length>4000)return null;const bytes=Buffer.from(text,'base64url');if(bytes.length<29)return null;const decipher=createDecipheriv('aes-256-gcm',config.key,bytes.subarray(0,12));decipher.setAAD(Buffer.from(name));decipher.setAuthTag(bytes.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString());}catch{return null;}}
 function cookies(request){const result={};for(const part of (request.headers.get('cookie')||'').split(';')){const p=part.trim(),i=p.indexOf('=');if(i<1)continue;const k=p.slice(0,i);if(Object.values(names).includes(k)){if(Object.hasOwn(result,k))return {};result[k]=p.slice(i+1);}}return result;}
 function cookie(name,value,seconds){const encoded=value===null?'':seal(name,value);if(encoded.length>3800)throw Error('Session cookie exceeds safe size.');return name+'='+encoded+'; Path=/; HttpOnly; SameSite=Lax'+(config.secure?'; Secure':'')+'; Max-Age='+Math.max(0,Math.floor(seconds));}
 const clear=()=>Object.values(names).map(name=>cookie(name,null,0));
 function client(verifier=null){return clientFactory(config.supabase,config.publicKey,{global:{fetch:(url,opts={})=>fetcher(url,{...opts,signal:AbortSignal.timeout(12000)})},auth:{storageKey:'st-azure',autoRefreshToken:false,detectSessionInUrl:false,persistSession:true,flowType:'pkce',storage:{getItem:k=>k.endsWith('code-verifier')?verifier?.value||null:null,setItem:(k,v)=>{if(k.endsWith('code-verifier')&&verifier)verifier.value=v;},removeItem:k=>{if(k.endsWith('code-verifier')&&verifier)verifier.value=null;}}}});}
 function allowed(user){return !!user?.id&&!!user.email_confirmed_at&&config.allowed.has(String(user.email||'').toLowerCase())&&user.identities?.some(i=>i.provider==='azure');}
 function sessionCookies(session,started){const seconds=config.sessionSeconds-(now()-started)/1000;if(seconds<=0)throw Error('Session expired.');if(!session?.access_token||!session.refresh_token||!Number.isFinite(session.expires_at))throw Error('Incomplete session.');return [cookie(names.access,{token:session.access_token,expires:session.expires_at,started},seconds),cookie(names.refresh,{token:session.refresh_token,started},seconds)];}
 async function verified(token){const {data,error}=await client().auth.getUser(token);if(error){if(error.status===401||error.status===403||error.status===400)return null;throw Error('Auth service unavailable.');}return data?.user||null;}
 async function refresh(token){const key=createHash('sha256').update(token).digest('hex');if(!refreshes.has(key)){const pending=client().auth.refreshSession({refresh_token:token}).then(({data,error})=>{if(error){if([400,401,403].includes(error.status))return null;throw Error('Auth service unavailable.');}return data?.session||null;}).finally(()=>{const timer=setTimeout(()=>refreshes.delete(key),10000);timer.unref?.();});refreshes.set(key,pending);}return refreshes.get(key);}
 async function authenticate(request){const raw=cookies(request),a=unseal(names.access,raw[names.access]),r=unseal(names.refresh,raw[names.refresh]),started=a?.started??r?.started;
  if(!Number.isFinite(started)||started>now()+30000||now()-started>=config.sessionSeconds*1000)return {user:null,setCookies:clear()};
  let user=null;if(a?.token&&a.expires*1000>now()+30000)user=await verified(a.token);
  if(user){return allowed(user)?{user,accessToken:a.token,setCookies:[]}:{user:null,setCookies:clear()};}
  if(!r?.token)return {user:null,setCookies:clear()};
  const session=await refresh(r.token);if(!session)return {user:null,setCookies:clear()};user=await verified(session.access_token);if(!allowed(user))return {user:null,setCookies:clear()};return {user,accessToken:session.access_token,setCookies:sessionCookies(session,started)};
 }
 async function handle(request){const url=new URL(request.url),raw=cookies(request);
  if(url.pathname==='/auth/login'){
   if(request.method!=='GET')return {response:json({error:'Alleen GET.'},405),setCookies:[]};
   if(request.headers.get('sec-fetch-site')==='cross-site')return {response:json({error:'Open eerst het portaal om in te loggen.'},403),setCookies:[]};
   const flow={nonce:randomBytes(24).toString('base64url'),value:null,returnTo:safeReturn(url.searchParams.get('returnTo'),config.origin),expires:now()+600000};
   const {data,error}=await client(flow).auth.signInWithOAuth({provider:'azure',options:{redirectTo:config.origin+'/auth/callback',scopes:'email',skipBrowserRedirect:true}});
   if(error||!data?.url||!flow.value)return {response:json({error:'Microsoft-aanmelding kan niet worden gestart.'},503),setCookies:clear()};
   const target=new URL(data.url);if(target.origin!==config.supabase||target.pathname!=='/auth/v1/authorize')return {response:json({error:'Ongeldige aanmeldbestemming.'},503),setCookies:clear()};
   return {response:redirect(target.href),setCookies:[cookie(names.flow,flow,600)]};
  }
  if(url.pathname==='/auth/callback'){
   if(request.method!=='GET')return {response:json({error:'Alleen GET.'},405),setCookies:[]};
   const flow=unseal(names.flow,raw[names.flow]),code=url.searchParams.get('code');
   if(!flow?.value||flow.expires<now()||!code||code.length>4000||url.searchParams.has('error'))return {response:json({error:'De aanmelding is ongeldig of verlopen. Start opnieuw via /login.'},400),setCookies:clear()};
   const {data,error}=await client(flow).auth.exchangeCodeForSession(code);
   if(error||!data?.session)return {response:json({error:'Aanmelding niet gelukt. Start opnieuw via /login.'},401),setCookies:clear()};
   const user=await verified(data.session.access_token);if(!allowed(user))return {response:json({error:'Dit Microsoft-account is niet toegelaten tot deze interne omgeving.'},403),setCookies:clear()};
   return {response:redirect(safeReturn(flow.returnTo,config.origin)),setCookies:[...sessionCookies(data.session,now()),cookie(names.flow,null,0)]};
  }
  if(url.pathname==='/auth/logout'){
   if(request.method!=='POST')return {response:json({error:'Alleen POST.'},405),setCookies:[]};if(request.headers.get('origin')!==config.origin)return {response:json({error:'Niet toegestaan.'},403),setCookies:[]};
   const a=unseal(names.access,raw[names.access]);if(a?.token){try{await fetcher(config.supabase+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:config.publicKey,Authorization:'Bearer '+a.token},signal:AbortSignal.timeout(10000),redirect:'error'});}catch{}}
   return {response:redirect('/login'),setCookies:[...clear(),'__Host-st-personnel=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0']};
  }
  return null;
 }
 return {authenticate,handle,names};
}
