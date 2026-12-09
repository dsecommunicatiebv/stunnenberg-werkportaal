import {createWorker} from '../worker/index.mjs';
const json=(error,status)=>new Response(JSON.stringify({error}),{status,headers:{'Content-Type':'application/json'}});
const page=body=>new Response('<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Stunnenberg werkportaal</title><style>body{font:18px system-ui;margin:3rem auto;max-width:40rem;padding:1rem;background:#f6f6f3}a,button{display:inline-block;padding:1rem;background:#ffcc00;color:black;border:0;border-radius:8px;font:inherit}h1{font-size:2rem}</style><h1>Stunnenberg werkportaal</h1>'+body+'</html>',{headers:{'Content-Type':'text/html; charset=utf-8'}});
export function createApp(config,{auth,assets={},data={},worker=createWorker(assets,data)}={}){
 return async request=>{
  let result,cookies=[];
  try{
   const url=new URL(request.url);
   if(url.pathname==='/healthz')result=new Response('ok');
   else if(url.origin!==config.origin)result=json('Ongeldige host.',400);
   else if(!['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'].includes(request.method))result=json('Verkeerde methode.',405);
   else if(!['GET','HEAD','OPTIONS'].includes(request.method)&&request.headers.get('origin')!==config.origin)result=json('Niet toegestaan.',403);
   else if(url.pathname==='/login'&&request.method==='GET'){
    const to=url.searchParams.get('returnTo')||'/';
    result=page('<p>Meld u aan met uw toegelaten Microsoft-account.</p><a href="/auth/login?returnTo='+encodeURIComponent(to)+'">Aanmelden met Microsoft</a>');
   }else{
    const handled=await auth.handle(request);
    if(handled){result=handled.response;cookies=handled.setCookies;}
    else{
     const session=await auth.authenticate(request);cookies=session.setCookies;
     if(!session.user)result=url.pathname.startsWith('/api/')?json('Aanmelding vereist.',401):new Response(null,{status:303,headers:{Location:'/login?returnTo='+encodeURIComponent(url.pathname+url.search)}});
     else if(url.pathname==='/account')result=page('<p>U bent aangemeld.</p><form action="/auth/logout" method="post"><button>Uitloggen</button></form><p><a href="/">Terug naar het portaal</a></p>');
     else{
      const headers=new Headers(request.headers);
      for(const key of [...headers.keys()])if(/^(oai-authenticated-|x-ms-client-|x-forwarded-|forwarded$|authorization$)/i.test(key))headers.delete(key);
      headers.set('oai-authenticated-user-id',session.user.id);headers.set('oai-authenticated-user-email',session.user.email.toLowerCase());
      result=await worker.fetch(new Request(request,{headers}),config.workerEnv);
     }
    }
   }
  }catch{result=json('De server kan de aanvraag tijdelijk niet verwerken.',503);}
  const headers=new Headers(result.headers);headers.set('Cache-Control','private, no-store');headers.set('X-Content-Type-Options','nosniff');headers.set('X-Frame-Options','SAMEORIGIN');headers.set('Referrer-Policy','same-origin');if(config.secure)headers.set('Strict-Transport-Security','max-age=31536000');for(const cookie of cookies)headers.append('Set-Cookie',cookie);
  return new Response(result.body,{status:result.status,headers});
 };
}
