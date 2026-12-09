// Rectangular mixed-format nesting in cm. Best of deterministic row and MaxRects layouts.
// Heuristic search: never presents an unproved global optimum as guaranteed.
const StickerLayout=(()=>{
 const EPS=1e-7,cache=new Map();
 const number=v=>typeof v==='number'?v:/^\d+(?:[.,]\d+)?$/.test(String(v).trim())?Number(String(v).trim().replace(',','.')):NaN;
 function calculate(input){
  const key=JSON.stringify(input);if(cache.has(key))return cache.get(key);
  const width=number(input.width),gap=number(input.gap??0),maxHeight=input.maxHeight===''||input.maxHeight==null?0:number(input.maxHeight),rotate=input.rotate!==false;
  if(!Number.isFinite(width)||width<=0||width>1e6)throw Error('Vul een geldige beschikbare rolbreedte in.');
  if(!Number.isFinite(gap)||gap<0||!Number.isFinite(maxHeight)||maxHeight<0)throw Error('Controleer tussenruimte en maximale velhoogte.');
  if(!Array.isArray(input.formats)||input.formats.length>20)throw Error('Gebruik maximaal 20 stickerformaten per onderdeel.');
  const formats=input.formats.map((r,sourceIndex)=>({...r,sourceIndex})).filter(r=>[r.qty,r.width,r.height].some(v=>v!==''&&v!=null&&String(v)!=='0')).map((r,i)=>{const qty=number(r.qty),w=number(r.width),h=number(r.height);if(!Number.isInteger(qty)||qty<1||!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w>1e6||h>1e6)throw Error('Vul aantal, breedte en hoogte in bij stickerformaat '+(i+1)+'.');const fits=(a,b)=>a<=width+EPS&&(!maxHeight||b<=maxHeight+EPS);if(!fits(w,h)&&!(rotate&&fits(h,w)))throw Error('Stickerformaat '+(i+1)+' past niet binnen de beschikbare velmaat.');return {index:r.sourceIndex,qty,w,h};});
  if(!formats.length)throw Error('Vul minimaal één stickerformaat in.');
  const count=formats.reduce((n,r)=>n+r.qty,0);if(formats.length>20||count>10000)throw Error('Gebruik maximaal 20 formaten en 10.000 stickers per gemengd onderdeel.');
  const sorts=[(a,b)=>b.w*b.h-a.w*a.h,(a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h),(a,b)=>b.h-a.h,(a,b)=>b.w-a.w];
  const items=formats.flatMap(f=>Array.from({length:f.qty},()=>({...f}))),upper=items.reduce((n,p)=>n+Math.max(p.w,p.h)+gap,0);
  let best=null;
  const cost=result=>[result.sheets.reduce((n,s)=>n+s.height+40,0),result.sheets.length];
  function consider(result){const a=cost(result),b=best?cost(best):[Infinity,Infinity];if(a[0]<b[0]||(a[0]===b[0]&&a[1]<b[1]-EPS))best=result;}
  function orientations(p){return rotate&&p.w!==p.h?[{w:p.w,h:p.h,rotated:false},{w:p.h,h:p.w,rotated:true}]:[{w:p.w,h:p.h,rotated:false}];}
  for(const sort of sorts){const sorted=[...items].sort(sort);for(const pref of ['height','width'])consider(shelf(sorted,pref));if(count<=300)for(const method of ['bottom','short','area'])consider(rectangles(sorted,method));}
  function shelf(sorted,pref){const sheets=[];for(const p of sorted){let choice=null;for(const s of (count>300&&sheets.length>128?[...sheets.slice(0,64),...sheets.slice(-64)]:sheets))for(const row of (count>300&&s.rows.length>128?[...s.rows.slice(0,64),...s.rows.slice(-64)]:s.rows))for(const o of orientations(p)){if(o.w+row.x<=width+EPS&&o.h<=row.h+EPS){const score=[row.h-o.h,width-row.x-o.w];if(!choice||score[0]<choice.score[0]-EPS||(Math.abs(score[0]-choice.score[0])<EPS&&score[1]<choice.score[1]))choice={s,row,o,score};}}
    if(choice){const {s,row}=choice;s.items.push({format:p.index,x:row.x,y:row.y,...choice.o});row.x+=choice.o.w+gap;continue;}
    let options=orientations(p).filter(o=>o.w<=width+EPS&&(!maxHeight||o.h<=maxHeight+EPS)).sort((a,b)=>pref==='height'?a.h-b.h||b.w-a.w:b.w-a.w||a.h-b.h);const o=options[0];let s=(count>300&&sheets.length>128?[...sheets.slice(0,64),...sheets.slice(-64)]:sheets).find(s=>!maxHeight||s.height+gap+o.h<=maxHeight+EPS);if(!s){s={height:0,items:[],rows:[]};sheets.push(s);}const y=s.rows.length?s.height+gap:0;s.rows.push({y,h:o.h,x:o.w+gap});s.items.push({format:p.index,x:0,y,...o});s.height=y+o.h;
   }return {sheets:sheets.map(({height,items})=>({height,items}))};}
  function rectangles(sorted,method){const sheets=[],H=maxHeight||upper;for(const p of sorted){let bestFit=null;for(const [si,s] of sheets.entries()){for(const f of s.free)for(const o of orientations(p)){const w=o.w+gap,h=o.h+gap;if(w>f.w+EPS||h>f.h+EPS)continue;const dw=f.w-w,dh=f.h-h,score=method==='bottom'?[f.y+h,f.x]:method==='short'?[Math.min(dw,dh),Math.max(dw,dh)]:[f.w*f.h-w*h,Math.min(dw,dh)];if(!bestFit||score[0]<bestFit.score[0]-EPS||(Math.abs(score[0]-bestFit.score[0])<EPS&&score[1]<bestFit.score[1]-EPS))bestFit={si,o,x:f.x,y:f.y,score};}if(bestFit)break;}
    if(!bestFit){sheets.push({height:0,items:[],free:[{x:0,y:0,w:width+gap,h:H+gap}]});const o=orientations(p).filter(o=>o.w<=width+EPS&&o.h<=H+EPS).sort((a,b)=>a.h-b.h)[0];bestFit={si:sheets.length-1,o,x:0,y:0};}
    const s=sheets[bestFit.si],placed={x:bestFit.x,y:bestFit.y,w:bestFit.o.w+gap,h:bestFit.o.h+gap},next=[];
    for(const f of s.free){if(placed.x>=f.x+f.w-EPS||placed.x+placed.w<=f.x+EPS||placed.y>=f.y+f.h-EPS||placed.y+placed.h<=f.y+EPS){next.push(f);continue;}if(placed.x>f.x+EPS)next.push({...f,w:placed.x-f.x});if(placed.x+placed.w<f.x+f.w-EPS)next.push({...f,x:placed.x+placed.w,w:f.x+f.w-placed.x-placed.w});if(placed.y>f.y+EPS)next.push({...f,h:placed.y-f.y});if(placed.y+placed.h<f.y+f.h-EPS)next.push({...f,y:placed.y+placed.h,h:f.y+f.h-placed.y-placed.h});}
    s.free=next.filter((a,i)=>!next.some((b,j)=>i!==j&&(b.x<=a.x+EPS&&b.y<=a.y+EPS&&b.x+b.w>=a.x+a.w-EPS&&b.y+b.h>=a.y+a.h-EPS)&&(j<i||b.w*b.h>a.w*a.h+EPS)));
    s.items.push({format:p.index,x:placed.x,y:placed.y,...bestFit.o});s.height=Math.max(s.height,placed.y+bestFit.o.h);
   }return {sheets:sheets.map(({height,items})=>({height,items}))};}
  const area=formats.reduce((n,f)=>n+f.qty*f.w*f.h,0),length=best.sheets.reduce((n,s)=>n+s.height,0),result={...best,width,gap,count,formats,length,area,utilisation:area/(width*length)*100,optimal:false,method:count<=300?'Beste van rij-indelingen en rechthoekindelingen':'Beste van meerdere rij-indelingen'};
  cache.set(key,result);if(cache.size>6)cache.delete(cache.keys().next().value);return result;
 }
 function drawing(result){const colors=['#f6c600','#86c5bb','#efb48a','#b7b3df','#a3c679','#e7a6be'];let shown=0;const sheets=result.sheets.slice(0,4).map((s,i)=>{const limit=Math.min(s.items.length,Math.max(0,200-shown));shown+=limit;const rects=s.items.slice(0,limit).map(p=>`<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${colors[p.format%colors.length]}" stroke="#203c34" stroke-width=".2"><title>Formaat ${p.format+1}${p.rotated?' — gedraaid':''}</title></rect>`).join('');return `<figure><figcaption>Vel ${i+1} · ${result.width.toLocaleString('nl-NL',{maximumFractionDigits:2})} × ${s.height.toLocaleString('nl-NL',{maximumFractionDigits:2})} cm bedrukt</figcaption><svg role="img" aria-label="Indeling vel ${i+1}" viewBox="0 0 ${result.width} ${s.height}" preserveAspectRatio="xMinYMin meet"><rect width="${result.width}" height="${s.height}" fill="#f4f4f1"/>${rects}</svg></figure>`;}).join('');return `<div class="sticker-layout-preview">${sheets}</div><p class="subtext">Kleuren verwijzen naar de formaatregels. Rechthoekige begrenzingen, geen uitsnijlijnen. ${result.count>shown?'Voorbeeld beperkt tot '+shown+' stickers; de berekening bevat alle '+result.count+' stickers. ':''}Controleer snijruimte en productierichting vóór productie.</p>`;}
 return {calculate,drawing};
})();
