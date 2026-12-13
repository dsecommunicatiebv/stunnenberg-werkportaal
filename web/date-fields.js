// Fixed Dutch date entry/display; ISO dates remain the internal storage format.
const DateFields=(()=>{
 function iso(value){const s=String(value??'').trim();if(!s)return '';let y,m,d,a;if((a=s.match(/^(\d{4})-(\d{2})-(\d{2})$/))){[,y,m,d]=a;}else if((a=s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/))){[,d,m,y]=a;}else return '';y=Number(y);m=Number(m);d=Number(d);if(y<1000||y>9999||m<1||m>12||d<1||d>31)return '';const date=new Date(Date.UTC(y,m-1,d));if(date.getUTCFullYear()!==y||date.getUTCMonth()!==m-1||date.getUTCDate()!==d)return '';return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
 function show(value){const s=String(value??''),i=iso(s);if(i)return i.slice(8,10)+'-'+i.slice(5,7)+'-'+i.slice(0,4);const m=s.match(/^(\d{1,2})\s*(jan(?:uari)?|feb(?:ruari)?|maart|mrt|apr(?:il)?|mei|jun(?:i)?|jul(?:i)?|aug(?:ustus)?|sep(?:tember)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?(.*)$/i);if(!m)return s;const months={jan:1,feb:2,maa:3,mrt:3,apr:4,mei:5,jun:6,jul:7,aug:8,sep:9,okt:10,nov:11,dec:12};const date=iso(`${m[1]}-${months[m[2].slice(0,3).toLowerCase()]}-${m[3]||2026}`);return date?show(date)+(m[4]||''):s;}
 function input(value){const date=iso(value);return date?show(date).replaceAll('-','/'):String(value??'');}
 function formatField(field){return field.dataset?.calendarFormat==='slash'?input(field.value):show(field.value);}
 function form(f){const data=new FormData(f),names=new Set(['due','date','deadline','leverdatum']);for(const x of f.querySelectorAll?.('[data-date][name]')||[])if(x.name)names.add(x.name);return new Proxy(data,{get(target,key){if(key==='get')return name=>names.has(name)?iso(target.get(name)):target.get(name);const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});}
 function validate(input){const raw=input.value.trim(),valid=!raw||!!iso(raw);input.setCustomValidity(valid?'':input.dataset?.calendarFormat==='slash'?
  'Gebruik een geldige datum als dd/mm/yyyy, bijvoorbeeld 04/12/2026.':'Gebruik een geldige datum als dd-mm-jjjj, bijvoorbeeld 04-12-2026.');return valid;}
 document.addEventListener('input',e=>{if(e.target.matches?.('[data-date]'))validate(e.target);});
 document.addEventListener('change',e=>{if(e.target.matches?.('[data-date]')&&validate(e.target)&&e.target.value)e.target.value=formatField(e.target);});
 document.addEventListener('focusout',e=>{if(e.target.matches?.('[data-date]')&&validate(e.target)&&e.target.value)e.target.value=formatField(e.target);});
 return {iso,show,input,form};
})();
