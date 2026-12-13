const panelVisionOrigin='https://portal.panelvision.nl';
const panelVisionLogin=panelVisionOrigin+'/index.php?route=account/login';
const panelVisionAccount=panelVisionOrigin+'/index.php?route=account/account';
const panelVisionGroups=['/platen/geschuimd-pvc','/platen/Alupanel','/platen/acrylaat'];

function panelVisionText(value){
 const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',euro:'€',sup2:'²',reg:'®'};
 return value.replace(/<[^>]*>/g,'').replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]*);/gi,(entity,code)=>{
  if(code[0]!=='#')return entities[code.toLowerCase()]??entity;
  const n=code[1].toLowerCase()==='x'?parseInt(code.slice(2),16):Number(code.slice(1));
  return n>0&&n<=0x10ffff?String.fromCodePoint(n):entity;
 }).replace(/\s+/g,' ').trim();
}

function panelVisionAttribute(tag,name){
 const value=tag.match(new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'));
 return value?panelVisionText(value[1]??value[2]??value[3]):'';
}

function panelVisionSignedIn(html){
 return [...html.matchAll(/<a\b[^>]*>/gi)].some(([link])=>{
  const url=panelVisionUrl(panelVisionAttribute(link,'href'));
  return url?.searchParams.get('route')==='account/logout';
 });
}

function panelVisionUrl(value){
 if(!value)return null;
 try{
  const url=new URL(value,panelVisionOrigin);
  return url.origin===panelVisionOrigin&&!url.username&&!url.password?url:null;
 }catch{return null;}
}

export function parsePanelVisionCategory(html,path){
 const rows=[];
 const cards=html.split(/<div\b[^>]*class=["'][^"']*\bcaption\b[^"']*["'][^>]*>/i).slice(1);
 for(const card of cards){
  const title=card.match(/<h4\b[^>]*>\s*(<a\b[^>]*>)([\s\S]*?)<\/a>\s*<\/h4>/i);
  if(!title)continue;
  const product=panelVisionUrl(panelVisionAttribute(title[1],'href'));
  const id=product?.searchParams.get('product_id');
  if(product?.pathname!==path||!/^\d+$/.test(id||''))continue;
  const price=card.slice(title.index+title[0].length).match(/^\s*(?:<div\b[^>]*class=["'][^"']*\bdescription\b[^"']*["'][^>]*>[\s\S]*?<\/div>\s*)?<div\b[^>]*class=["'][^"']*\bprice\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const amount=price&&panelVisionText(price[1]).match(/^€\s*((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})\s*\/\s*per\s*m[²2]$/i);
  if(amount)rows.push({id,name:panelVisionText(title[2]),price:Number(amount[1].replaceAll('.','').replace(',','.'))});
 }
 const pagination=html.match(/<ul\b[^>]*class=["'][^"']*\bpagination\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
 const pages=new Set();
 for(const [link] of (pagination?.[1]||'').matchAll(/<a\b[^>]*>/gi)){
  const url=panelVisionUrl(panelVisionAttribute(link,'href'));
  const page=url?.searchParams.get('page');
  if(url?.pathname===path&&/^\d{1,2}$/.test(page||'')&&Number(page)>1)pages.add(Number(page));
 }
 return {rows,pages};
}

export async function panelVisionPrices(request,env,send,json,ownerEmail){
 if(!request.headers.get('oai-authenticated-user-id')||
    request.headers.get('oai-authenticated-user-email')?.toLowerCase()!==ownerEmail)
  return json({error:'Alleen de interne beheerder kan Panel Vision-prijzen ophalen.'},403);
 if(request.method!=='POST')return json({error:'Ongeldige aanvraag.'},405);
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Niet toegestaan.'},403);
 const email=env.PANEL_VISION_EMAIL?.trim(),password=env.PANEL_VISION_PASSWORD;
 if(!email||!password)return json({error:'De inloggegevens voor Panel Vision ontbreken in de instellingen van het Werkportaal.'},503);

 // The supplier session lives only for this comparison and stays on the server.
 const cookies=new Map();
 const signal=AbortSignal.timeout(24000);
 async function portal(url,body){
  const headers=new Headers({Accept:'text/html'});
  if(cookies.size)headers.set('Cookie',[...cookies].map(([key,value])=>key+'='+value).join('; '));
  if(body)headers.set('Content-Type','application/x-www-form-urlencoded');
  const response=await send(url,{headers,method:body?'POST':'GET',body,redirect:'manual',signal});
  const setCookies=response.headers.getSetCookie?.()??response.headers.getAll('Set-Cookie');
  for(const entry of setCookies){
   const [keyValue]=entry.split(';'), delim=keyValue.indexOf('=');
   if(delim<1)continue;
   const key=keyValue.slice(0,delim).trim(),value=keyValue.slice(delim+1);
   if(!value)cookies.delete(key);
   else cookies.set(key,value);
  }
  return response;
 }

 try{
  const login=await portal(panelVisionLogin);
  if(!login.ok)return json({error:'Het inlogscherm van Panel Vision is niet bereikbaar.'},502);
  const form=[...(await login.text()).matchAll(/(<form\b[^>]*>)([\s\S]*?)<\/form>/gi)].find(([,tag,fields])=>
   panelVisionAttribute(tag,'method').toLowerCase()==='post'&&/<input\b[^>]*type=["']password["']/i.test(fields));
  const action=panelVisionUrl(form&&panelVisionAttribute(form[1],'action'));
  if(!form||!action||action.pathname!=='/index.php'||action.searchParams.get('route')!=='account/login'||
     /captcha|turnstile/i.test(form[2]))
   return json({error:'Het inlogformulier van Panel Vision kan niet automatisch worden verwerkt.'},502);
  const fields=new URLSearchParams(), inputs=[...form[2].matchAll(/<input\b[^>]*>/gi)].map(([tag])=>tag);
  const emailField=inputs.find(tag=>['email','username'].includes(panelVisionAttribute(tag,'name')));
  const passwordField=inputs.find(tag=>panelVisionAttribute(tag,'type').toLowerCase()==='password');
  const emailName=emailField&&panelVisionAttribute(emailField,'name');
  const passwordName=passwordField&&panelVisionAttribute(passwordField,'name');
  if(!emailName||!passwordName)return json({error:'Panel Vision gebruikt een ander inlogformulier.'},502);
  for(const tag of inputs){
   const name=panelVisionAttribute(tag,'name');
   if(name&&panelVisionAttribute(tag,'type').toLowerCase()==='hidden')fields.append(name,panelVisionAttribute(tag,'value'));
  }
  fields.set(emailName,email);
  fields.set(passwordName,password);
  const submitted=await portal(action,fields);
  await submitted.body?.cancel();
  if(submitted.status>=400)return json({error:'Panel Vision heeft de aanmelding niet verwerkt.'},502);

  const account=await portal(panelVisionAccount);
  if(!account.ok||!panelVisionSignedIn(await account.text()))
   return json({error:'Inloggen bij Panel Vision is niet gelukt. Controleer je gegevens of kijk of het portaal om een extra controle vraagt.'},422);

  async function category(path,page){
   const url=new URL(path,panelVisionOrigin);
   if(page>1)url.searchParams.set('page',page);
   const response=await portal(url);
   if(!response.ok)throw Error();
   const html=await response.text();
   if(!panelVisionSignedIn(html))throw Error();
   return parsePanelVisionCategory(html,path);
  }
  const groups=await Promise.all(panelVisionGroups.map(async path=>{
   const rows=[], queue=[1], visited=new Set(queue);
   for(const page of queue){
    if(visited.size>10)throw Error();
    const result=await category(path,page);
    rows.push(...result.rows);
    for(const next of result.pages){
     if(!visited.has(next)){visited.add(next);queue.push(next);}
    }
   }
   return rows;
  }));
  const rows=groups.flat();
  if(groups.some(group=>!group.length))return json({error:'Panel Vision gaf niet voor alle drie de productgroepen prijzen per m² terug.'},502);
  return json({rows,sourceDate:new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',dateStyle:'short'}).format(new Date())});
 }catch{return json({error:'De prijzen van Panel Vision konden niet volledig worden opgehaald.'},502);}
}
