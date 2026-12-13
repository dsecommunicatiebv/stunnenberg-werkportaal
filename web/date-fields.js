// Fixed Dutch date entry/display; ISO dates remain the internal storage format.
const DateFields=(()=>{
 function iso(value){const s=String(value??'').trim();if(!s)return '';let y,m,d,a;if((a=s.match(/^(\d{4})-(\d{2})-(\d{2})$/))){[,y,m,d]=a;}else if((a=s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)||s.match(/^(\d{2})(\d{2})(\d{4})$/))){[,d,m,y]=a;}else return '';y=Number(y);m=Number(m);d=Number(d);if(y<1000||y>9999||m<1||m>12||d<1||d>31)return '';const date=new Date(Date.UTC(y,m-1,d));if(date.getUTCFullYear()!==y||date.getUTCMonth()!==m-1||date.getUTCDate()!==d)return '';return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
 function show(value){const s=String(value??''),i=iso(s);if(i)return i.slice(8,10)+'-'+i.slice(5,7)+'-'+i.slice(0,4);const m=s.match(/^(\d{1,2})\s*(jan(?:uari)?|feb(?:ruari)?|maart|mrt|apr(?:il)?|mei|jun(?:i)?|jul(?:i)?|aug(?:ustus)?|sep(?:tember)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?(.*)$/i);if(!m)return s;const months={jan:1,feb:2,maa:3,mrt:3,apr:4,mei:5,jun:6,jul:7,aug:8,sep:9,okt:10,nov:11,dec:12};const date=iso(`${m[1]}-${months[m[2].slice(0,3).toLowerCase()]}-${m[3]||2026}`);return date?show(date)+(m[4]||''):s;}
 const officeDateTime=new Intl.DateTimeFormat('nl-NL',{
  timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
 });
 function timestamp(value,{time=false,seconds=false}={}){
  const calendarDate=iso(value);
  if(calendarDate)return show(calendarDate);
  if(!value)return '';
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return '';
  const parts=Object.fromEntries(officeDateTime.formatToParts(date).map(({type,value})=>[type,value]));
  return `${parts.day}-${parts.month}-${parts.year}`+
   (time?` ${parts.hour}:${parts.minute}${seconds?':'+parts.second:''}`:'');
 }
 function form(f){const data=new FormData(f),names=new Set(['due','date','deadline','leverdatum']);for(const x of f.querySelectorAll?.('[data-date][name]')||[])if(x.name)names.add(x.name);return new Proxy(data,{get(target,key){if(key==='get')return name=>names.has(name)?iso(target.get(name)):target.get(name);const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});}
 function validate(field){
  const raw=field.value.trim(),date=iso(raw),min=iso(field.dataset?.dateMin),max=iso(field.dataset?.dateMax);
  const error=raw&&!date?'Gebruik een geldige datum als dd-mm-jjjj, bijvoorbeeld 04-12-2026.':
   date&&min&&date<min?'Kies een datum vanaf '+show(min)+'.':
   date&&max&&date>max?'Kies een datum tot en met '+show(max)+'.':'';
  field.setCustomValidity(error);
  return !error;
 }
 document.addEventListener('input',e=>{if(e.target.matches?.('[data-date]'))validate(e.target);});
 document.addEventListener('change',e=>{if(e.target.matches?.('[data-date]')&&validate(e.target)&&e.target.value)e.target.value=show(e.target.value);});
 document.addEventListener('focusout',e=>{if(e.target.matches?.('[data-date]')&&validate(e.target)&&e.target.value)e.target.value=show(e.target.value);});
 return {iso,show,timestamp,form};
})();
