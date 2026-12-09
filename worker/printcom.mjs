export async function printcomRoute(request,env,fetcher=fetch){
 const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}),u=new URL(request.url);
 const siteUser=request.headers.get('oai-authenticated-user-id'),actorEmail=request.headers.get('oai-authenticated-user-email')?.toLowerCase();
 if(!siteUser||actorEmail!=='arnoud@stunnenberg.nl')return out({error:'Alleen de interne beheerder kan leveranciersprijzen opvragen.'},403);
 if(u.pathname!=='/api/printcom/quote')return out({error:'Niet gevonden.'},404);
 if(request.method!=='POST')return out({error:'Alleen POST.'},405);
 if(request.headers.get('origin')!==u.origin)return out({error:'Niet toegestaan.'},403);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return out({error:'Ongeldige invoer.'},415);
 if(!env.PRINTCOM_FUNCTION_URL||!env.PRINTCOM_GATEWAY_KEY)return out({error:'De leverancierskoppeling is nog niet aangesloten.'},503);
 let body;try{const raw=await request.text();if(raw.length>32000)throw Error();body=JSON.parse(raw);}catch{return out({error:'Ongeldige invoer.'},400);}
 const source=body?.spec;if(!source||typeof source!=='object'||Array.isArray(source))return out({error:'Brochurespecificaties ontbreken.'},400);
 const fields=['supplier','qty','format','innerPaper','coverPaper','coverType','coverPages','coverFormat','innerPages','innerPrinting','coverPrinting','innerFinish','coverFinish','looseInsert','binding','technique'];
 const spec=Object.fromEntries(fields.filter(k=>Object.hasOwn(source,k)).map(k=>[k,source[k]]));
 try{const r=await fetcher(env.PRINTCOM_FUNCTION_URL,{method:'POST',headers:{'Content-Type':'application/json','x-supplier-gateway':env.PRINTCOM_GATEWAY_KEY},body:JSON.stringify({action:'quote',siteUser,actorEmail,payload:{spec}}),signal:AbortSignal.timeout(55000)});return out(await r.json(),r.status);}catch{return out({error:'De prijsopvraag is niet gelukt. De bestaande inkoopprijs blijft behouden.'},503);}
}
