// Customer number is the identity; names come only from the customer directory.
const CustomerNames=(()=>{
 const names=new Map(),pending=new Set(),failed=new Set();let repaint=false;
 const number=r=>typeof CustomerBrands==='undefined'?Number(r?.customerNumber)||0:CustomerBrands.number(r);
 const sharedNumber=n=>n===3059||n===6859;
 function remember(c){const n=Number(c?.number);if(n>0&&String(c.name||'').trim())names.set(n,String(c.name).trim());}
 function name(r){const n=number(r);return n?(sharedNumber(n)&&r.client||names.get(n)||'Klant '+n):r?.client||'';}
 function normalize(data){for(const list of ['requests','orders','orderHeaders','dossiers'])for(const r of data[list]||[]){if(list==='orderHeaders'&&r.central===true)continue;const n=number(r),official=names.get(n);if(official&&!sharedNumber(n))r.client=official;}return data;}
 function hydrate(){if(typeof db==='undefined'||typeof Directory==='undefined')return;const numbers=new Set(['requests','orders','orderHeaders','dossiers'].flatMap(k=>(db[k]||[]).map(number)).filter(n=>n>0));if(typeof clientMode!=='undefined'&&clientMode)numbers.add(Zonwering.customerNumber());for(const n of numbers){if(names.has(n)||pending.has(n)||failed.has(n))continue;pending.add(n);Directory.customer(n).then(data=>{remember(data.customer);normalize(db);if(!repaint){repaint=true;setTimeout(()=>{repaint=false;if(typeof render==='function')render();},0);}}).catch(()=>failed.add(n)).finally(()=>pending.delete(n));}}
 return {name,remember,normalize,hydrate};
})();
