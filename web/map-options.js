// User-supplied presentation-folder choices, shared by customer intake and calculation.
const MapOptions=(()=>{
 const types=[['A4-1-slits','A4, 1 mm rugdikte, met visitekaartslitten'],['A4-5-slits','A4, 5 mm rugdikte, met visitekaartslitten'],['A4-1-plain','A4, 1 mm rugdikte, zonder slitten'],['A4-5-plain','A4, 5 mm rugdikte, zonder slitten'],['A5-1-plain','A5, 1 mm rugdikte, zonder slitten'],['A5-5-plain','A5, 5 mm rugdikte, zonder slitten']];
 const papers=['350 grs MC silk','400 grs MC silk','300 grs 1-zijd sulfaatkarton','350 grs 1-zijd sulfaatkarton','300 grs HVO','350 grs HVO'].map(text=>[text,text]);
 const techniques=[['HP Indigo','Indigo'],['offset','Offset']];
 const printing=[['pms1-0','1/0 PMS'],['pms1-1','1/1 PMS'],['pms2-0','2/0 PMS'],['pms2-2','2/2 PMS'],['pms3-0','3/0 PMS'],['pms3-3','3/3 PMS'],['fc-0','1-zijdig full colour'],['fc-fc','tweezijdig full colour']];
 const finishes=[['none','geen veredeling'],['gloss1','enkelzijdig glanslaminaat'],['mat1','enkelzijdig matlaminaat'],['soft1','enkelzijdig softtouch matlaminaat'],['scratch1','enkelzijdig krasvast matlaminaat'],['gloss2','dubbelzijdig glanslaminaat'],['mat2','dubbelzijdig matlaminaat']];
 const label=(list,key)=>list.find(([k])=>k===key)?.[1]||'nog kiezen';
 const size=key=>types.some(([k])=>k===key)?key.startsWith('A5')?'A5':'A4':'';
 const openSize=key=>({'A4-1-slits':'490 × 345 mm','A4-1-plain':'490 × 345 mm','A4-5-slits':'501 × 350 mm','A4-5-plain':'501 × 350 mm','A5-1-plain':'356 × 255 mm','A5-5-plain':'366 × 260 mm'})[key]||'490 × 345 mm';
 function sides(key){const pair=key==='fc-0'?['fc','none']:key==='fc-fc'?['fc','fc']:/^pms[1-3]-[0-3]$/.test(key)?['pms'+key[3],key[5]==='0'?'none':'pms'+key[5]]:['',''];return {front:pair[0],back:pair[1]};}
 function illustration(key,name=''){
  const text=(String(key)+' '+String(name)).toLowerCase().replace(/[_-]+/g,' ');
  const a4=/\ba4\b/.test(text)&&(/\bslits\b/.test(text)||/visitekaartslitten/.test(text))&&!/\b(?:without|zonder|plain)\b/.test(text);
  const a5=/\ba5\b/.test(text);
  if(!a4&&!a5)return '';
  const asset=a4?'map-a4-visitekaartslitten.svg':'map-a5-presentatiemap.svg';
  const alt=a4?'A4 map met visitekaartslitten':'A5 presentatiemap';
  return `<span class="map-option-image"><img src="assets/${asset}" width="80" height="80" alt="${alt}"></span>`;
 }
 // Keep stable product IDs and supplier codes; normalize older names at data boundaries.
 function normalizeRecords(root){
  const aliases=/^(?:verkoopmap(?:pen)?|presentatiemap(?:pen)?)$/i;
  const walk=value=>{
   if(!value||typeof value!=='object')return;
   for(const [key,item] of Object.entries(value)){
    if(value.central===true&&(key==='approvedSnapshot'||(key==='title'&&value.id==='order:'+value.orderNumber)))continue;
    if(typeof item==='string'){
     if(['type','product'].includes(key)&&aliases.test(item.trim()))value[key]='mappen';
     else if(['subject','title','description','omschrijving','productLabel'].includes(key)){
      value[key]=item.replace(/\bverkoopmap(?:pen)?\b/gi,'presentatiemappen');
      if(/^(?:mappen|presentatiemappen)$/i.test(value[key].trim()))value[key]=key==='productLabel'?'presentatiemappen':'Presentatiemappen';
     }
    }else if(item&&typeof item==='object')walk(item);
   }
  };
  walk(root);return root;
 }
 return {types,papers,techniques,printing,finishes,label,size,openSize,sides,illustration,normalizeRecords};
})();
