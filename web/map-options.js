// User-supplied presentation-folder choices, shared by customer intake and calculation.
const MapOptions=(()=>{
 const types=[['A4-1-slits','A4, 1 mm rugdikte, met visitekaartslitten'],['A4-5-slits','A4, 5 mm rugdikte, met visitekaartslitten'],['A4-1-plain','A4, 1 mm rugdikte, zonder slitten'],['A4-5-plain','A4, 5 mm rugdikte, zonder slitten'],['A5-1-plain','A5, 1 mm rugdikte, zonder slitten'],['A5-5-plain','A5, 5 mm rugdikte, zonder slitten']];
 const papers=['350 grs MC silk','400 grs MC silk','300 grs 1-zijd sulfaatkarton','350 grs 1-zijd sulfaatkarton','300 grs HVO','350 grs HVO'].map(text=>[text,text]);
 const techniques=[['HP Indigo','Indigo'],['offset','Offset']];
 const printing=[['pms1-0','1/0 PMS'],['pms1-1','1/1 PMS'],['pms2-0','2/0 PMS'],['pms2-2','2/2 PMS'],['pms3-0','3/0 PMS'],['pms3-3','3/3 PMS'],['fc-0','1-zijdig full colour'],['fc-fc','tweezijdig full colour']];
 const finishes=[['none','geen veredeling'],['gloss1','enkelzijdig glanslaminaat'],['mat1','enkelzijdig matlaminaat'],['soft1','enkelzijdig softtouch matlaminaat'],['scratch1','enkelzijdig krasvast matlaminaat'],['gloss2','dubbelzijdig glanslaminaat'],['mat2','dubbelzijdig matlaminaat']];
 const label=(list,key)=>list.find(([k])=>k===key)?.[1]||'nog kiezen';
 const size=key=>types.some(([k])=>k===key)?key.startsWith('A5')?'A5':'A4':'';
 function sides(key){const pair=key==='fc-0'?['fc','none']:key==='fc-fc'?['fc','fc']:/^pms[1-3]-[0-3]$/.test(key)?['pms'+key[3],key[5]==='0'?'none':'pms'+key[5]]:['',''];return {front:pair[0],back:pair[1]};}
 return {types,papers,techniques,printing,finishes,label,size,sides};
})();
