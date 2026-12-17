const proboOut=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const proboCode=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(value);
const proboLabel=value=>String(value??'').slice(0,200);
const tokenPattern=/^[A-Za-z0-9._~+/-]+=*$/;
function unwrapToken(value){
 const pairs={'"':'"',"'":"'",'“':'”','‘':'’',[String.fromCharCode(96)]:String.fromCharCode(96)};
 const end=pairs[value[0]];
 return end&&value.endsWith(end)&&value.length>1?value.slice(1,-1).trim():value;
}
function normalizeToken(value){
 if(typeof value!=='string')return '';
 let header=unwrapToken(value.replace(/\p{Cf}/gu,'').trim());
 if(/^curl\s/i.test(header)){
  const matches=[...header.matchAll(/(?:^|\s)(?:-H|--header)(?:\s+|=)(['"])Authorization[ \t]*:[ \t]*Basic[ \t]+([^"'\r\n]+)\1/gi)];
  if(matches.length!==1)return header;
  header=matches[0][2];
 }
 const token=header.replace(/^Authorization[ \t]*:[ \t]*(?=Basic\p{White_Space})/iu,'')
  .replace(/^Basic\p{White_Space}+/iu,'');
 return unwrapToken(token).replace(/\p{White_Space}/gu,'').replace(/%(2b|2f|3d)/gi,encoded=>decodeURIComponent(encoded));
}
function tokenFormat(token){
 if(/^https?:\/\//i.test(token))return 'link';
 if(/^curl/i.test(token))return 'commando';
 if(/[^\x20-\x7e]/.test(token))return 'bijzondere tekens';
 return 'tekens buiten het tokenformaat';
}
function upstreamError(status,operation){
 console.warn('Probo',operation,'HTTP',status);
 const error=[401,403].includes(status)
  ?`Probo weigert toegang (HTTP ${status}). Controleer het API-token bij de bestelgegevens van Probo.`
  :`Probo gaf HTTP ${status} terug bij deze aanvraag.`;
 return proboOut({error},502);
}
function getProductData(path,token,fetcher){
 return fetcher('https://api.proboprints.com/'+path,{
  method:'GET',redirect:'manual',headers:{Authorization:'Basic '+token,Accept:'application/json'},signal:AbortSignal.timeout(20000)
 });
}
const priceValue=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
function priceResponseShape(value,depth=0){
 if(value===null)return null;
 if(depth>=4||!value||typeof value!=='object')return typeof value;
 if(Array.isArray(value))return value.length?[priceResponseShape(value[0],depth+1)]:[];
 return Object.fromEntries(Object.keys(value).filter(key=>/^[a-z][a-z_]{1,39}$/.test(key))
  .slice(0,20).map(key=>[key,priceResponseShape(value[key],depth+1)]));
}
function priceResponseIssue(result,issue){
 const status=['ok','success','error','failed','warning'].includes(result?.status)?result.status:'other';
 const hints=String(JSON.stringify(result?.errors??result?.messages??result?.message??'')).toLowerCase();
 const fields=['delivery_date','shipping_method','preset','postal_code','address','country','products','options',
  'quantity','amount','required','invalid','unavailable'].filter(field=>hints.includes(field));
 console.warn('Probo prijsantwoord',issue,status,JSON.stringify(priceResponseShape(result)),fields.join(','));
 return proboOut({error:'Het Werkportaal kon de inkoopprijs uit het Probo-antwoord niet lezen.'},502);
}
const searchText=value=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\bdecostof\b/g,'dekostof');
async function proboCatalogue(input,token,fetcher,test){
 const query=typeof input?.query==='string'&&input.query.length<=100?searchText(input.query):'';
 if(!test&&query.length<2)return proboOut({error:'Vul minimaal twee letters of cijfers in.'},400);
 const response=await getProductData('products?language=nl',token,fetcher);
 if(!response.ok)return upstreamError(response.status,test?'verbindingstest':'catalogus');
 const result=await response.json();
 const products=Array.isArray(result)?result:result?.data??result?.products;
 if(!Array.isArray(products))throw Error('catalogus');
 if(test)return proboOut({connected:true});
 const words=query.split(' ');
 const matches=products.filter(product=>proboCode(product?.code)).map(({code,name,label,translations})=>
  ({code,name:proboLabel(translations?.nl?.title||name||label||code)})).filter(({code,name})=>{
   const haystack=searchText(name+' '+code);
   return words.every(word=>haystack.includes(word));
  }).slice(0,25);
 return proboOut({products:matches});
}

export async function proboConfigure(request,env,fetcher=(...args)=>globalThis.fetch(...args)){
 const url=new URL(request.url);
 const quote=url.pathname==='/api/probo/price',search=url.pathname==='/api/probo/search',test=url.pathname==='/api/probo/test';
 if(!request.headers.get('oai-authenticated-user-id')||request.headers.get('oai-authenticated-user-email')?.toLowerCase()!=='arnoud@stunnenberg.nl')
  return proboOut({error:'Alleen de interne beheerder kan Probo-artikelen opvragen.'},403);
 if(request.method!=='POST')return proboOut({error:'Alleen POST.'},405);
 if(request.headers.get('origin')!==url.origin)return proboOut({error:'Niet toegestaan.'},403);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return proboOut({error:'Ongeldige invoer.'},415);
 let input;
 try{
  const raw=await request.text();
  if(raw.length>16000)throw Error();
  input=JSON.parse(raw);
  if(!search&&!test&&(!proboCode(input?.code)||!Array.isArray(input.options)||input.options.length>80||!input.options.every(option=>
   proboCode(option?.code)&&(option.value===undefined||typeof option.value==='string'&&/^[0-9]+(?:[.,][0-9]+)?$/.test(option.value)&&option.value.length<20))))throw Error();
 }catch{return proboOut({error:'Controleer de Probo-productcode en opties.'},400);}
 const fallback=normalizeToken(env.PROBO_API_TOKEN);
 let token;
 try{
  token=normalizeToken(await env.LOAD_PROBO_TOKEN?.())||fallback;
 }catch{
  if(!fallback)return proboOut({error:'De bestelgegevens van Probo konden niet worden gelezen.'},503);
  token=fallback;
 }
 if(!token)return proboOut({error:'Vul het API-token in bij de bestelgegevens van Probo.'},503);
 if(!tokenPattern.test(token)){
  const format=tokenFormat(token);
  console.warn('Probo token lokaal geweigerd:',format);
  return proboOut({error:`Het opgeslagen Probo-token bevat ongeldige tekens (${format}). Gebruik de tokenwaarde uit Mijn Account → Gegevens en Voorkeuren → API Koppeling bij Probo.`},503);
 }
 try{
  if(search||test)return await proboCatalogue(input,token,fetcher,test);
  const options=input.options.map(({code,value})=>value===undefined?{code}:{code,value:value.replace(',','.')});
  const endpoint=quote?'price':'products/configure';
  const productInput={code:input.code};
  if(quote||options.length)productInput.options=options;
  const payload={language:'nl',products:[productInput]};
  if(quote)payload.deliveries=[{address:{company_name:'Stunnenberg',first_name:'Inkoop',last_name:'Stunnenberg',
   street:'Einsteinweg',house_number:'8',postal_code:'6662 PW',city:'Elst',country:'NL'},
   delivery_date_preset:'cheapest',shipping_method_preset:'cheapest'}];
  const response=await fetcher('https://api.proboprints.com/'+endpoint,{
   method:'POST',redirect:'manual',headers:{Authorization:'Basic '+token,Accept:'application/json','Content-Type':'application/json'},
   body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)
  });
  if(!response.ok)return upstreamError(response.status,endpoint);
  const result=await response.json(),product=result.products?.[0];
  if(quote){
   if(result.status!=='ok')return priceResponseIssue(result,'status');
   const price=[result.price,result.prices,product?.price,product?.prices]
    .map(entry=>entry?.products_purchase_price).find(priceValue);
   if(price===undefined)return priceResponseIssue(result,'bedrag');
   const delivery=result.deliveries?.[0];
   const shippingPrice=[delivery?.prices,delivery?.price,delivery,result.prices,result.price].find(entry=>
    priceValue(entry?.purchase_shipping_price)&&priceValue(entry?.purchase_packaging_price));
   return proboOut({purchase:price,...(shippingPrice?{
    shipping:shippingPrice.purchase_shipping_price,packaging:shippingPrice.purchase_packaging_price
   }:{})});
  }
  if(result.status!=='ok'||product?.code!==input.code)throw Error();
  const groups=(product.available_options||[]).filter(group=>group.available!==false).map(group=>({
   label:proboLabel(group.name),options:(group.children||[]).filter(option=>option.available!==false&&proboCode(option.code)).map(option=>({
    code:option.code,label:proboLabel(option.name),numeric:option.type_code!=='radio'&&option.type_code!=='checkbox',
    multiple:option.type_code==='checkbox',
    unit:proboLabel(option.unit_code),min:proboLabel(option.min_value),max:proboLabel(option.max_value)
   }))
  })).filter(group=>group.options.length);
  const rows=(product.selected_options||[]).filter(option=>proboCode(option.code)).map(option=>
   [proboLabel(option.value==null?option.parent_name||option.name:option.name||option.parent_name),proboLabel(option.value==null?option.name:[option.value,option.unit_code].filter(Boolean).join(' '))]);
  return proboOut({complete:product.can_order===true,groups,rows,amount:Number(product.amount)||0,width:Number(product.width)||0,height:Number(product.height)||0});
 }catch(error){
  const diagnostic=String(error?.message||'');
  const reason=/network connection lost|fetch failed|failed to fetch|connection refused|timed out|timeout|abort|internal error|outbound|egress|host not allowed|cannot make requests|invalid header|not a valid header|illegal invocation/i.exec(diagnostic)?.[0];
  console.warn('Probo',test?'verbindingstest':search?'catalogus':quote?'prijs':'configuratie',error?.name||'Error',reason||'onbekend');
  return proboOut({error:test?'De Probo-verbinding kon niet worden bevestigd.':search?'De Probo-catalogus is tijdelijk niet bereikbaar.':'Probo kan deze uitvoering nu niet ophalen. Controleer de code of open Probo.'},502);
 }
}
