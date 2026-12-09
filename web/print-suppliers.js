// Shared print supplier catalogue. Persisted with the browser-local app database.
const PrintSuppliers=(()=>{
 const defaults=[['print.com','Print.com'],['probo','Probo'],['Ro-Wi','Ro-Wi'],['Damen drukkers','Damen'],['Veldhuizen','Veldhuizen']];
 const norm=s=>String(s||'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('nl-NL');
 function clean(s){const v=String(s||'').normalize('NFC').trim().replace(/\s+/g,' ');if(!v||v.length>120||/[<>\u0000-\u001f]/.test(v)||norm(v)==='anders')throw Error('Vul een geldige leveranciersnaam in (maximaal 120 tekens).');return v;}
 function data(){try{if(typeof db!=='undefined'&&db)return db;if(typeof localStorage!=='undefined')return JSON.parse(localStorage.getItem('dse-prototype-v1')||'{}');}catch{}return {};}
 const known=s=>defaults.find(([k,l])=>norm(k)===norm(s)||norm(l)===norm(s));
 function list(includeInactive=false){const result=defaults.map(x=>[...x]),seen=new Set(defaults.flatMap(([k,l])=>[norm(k),norm(l)]));for(const raw of data().printSuppliers||[]){try{const v=clean(raw);if(!seen.has(norm(v))){result.push([v,v]);seen.add(norm(v));}}catch{}}return includeInactive||typeof MasterData==='undefined'?result:MasterData.options('suppliers',result);}
 function choice(value){const v=String(value||'').trim();if(!v)return '';if(norm(v)==='anders')return 'anders';const k=known(v);if(k)return k[0];return list(true).find(([id])=>norm(id)===norm(v))?.[0]||'anders';}
 function actual(c){return norm(c.supplier)==='anders'?String(c.supplierOther||'').trim():String(c.supplier||'').trim();}
 function options(value=''){const selected=choice(value);return [['','Maak een keuze'],...(typeof MasterData==='undefined'?list():MasterData.options('suppliers',list(true),selected)),['anders','Anders (invullen)']].map(([v,l])=>`<option value="${esc(v)}" ${v===selected?'selected':''}>${esc(l)}</option>`).join('');}
 function register(target,components){const previous=[...(target.printSuppliers||[])],existing=new Map(previous.map(n=>[norm(n),n]));for(const c of components||[]){if(!['print','purchase','finish'].includes(c.kind))continue;const raw=actual(c);if(!raw)continue;const v=clean(raw),standard=known(v);if(standard){c.supplier=standard[0];c.supplierOther='';continue;}if(!existing.has(norm(v)))existing.set(norm(v),v);c.supplier=existing.get(norm(v));c.supplierOther='';}target.printSuppliers=[...existing.values()];return previous;}
 return {defaults,list,choice,actual,options,register,clean};
})();
