// Brand selection is a customer feature, enabled only for customer 3932.
const CustomerBrands=(()=>{
 const known=[{id:3932,name:'ATAG Nederland'},{id:3883,name:'Sun Circle'},{id:3898,name:'Smits Rolluiken en Zonwering'}];
 const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
 function fromName(name){const n=norm(name);if(n==='atag'||n==='atagnederland')return 3932;return known.find(c=>norm(c.name)===n)?.id||0;}
 function number(record){if(record?.isProspect)return 0;const raw=String(record?.customerNumber??'').trim();if(raw&&raw!=='0')return /^[1-9]\d*$/.test(raw)?Number(raw):0;return fromName(record?.client);}
 const allowed=record=>number(record)===3932;
 function sync(form,nameChanged=false){if(!form?.querySelector)return;const name=form.querySelector('[name=client]'),id=form.querySelector('[name=customerNumber]'),wrap=form.querySelector('#request-brand-field'),select=form.querySelector('[name=brand]');if(!name||!id||!wrap||!select)return;if(form.dataset?.prospect==='yes'){id.value='';wrap.hidden=true;wrap.style.display='none';select.disabled=true;select.value='Algemeen';if(typeof Zonwering!=='undefined')Zonwering.syncRequest(form);return;}if(nameChanged)id.value=fromName(name.value)||'';const show=allowed({customerNumber:id.value});wrap.hidden=!show;wrap.style.display=show?'':'none';select.disabled=!show;if(!show)select.value='Algemeen';if(typeof Zonwering!=='undefined')Zonwering.syncRequest(form);}
 function migrate(db){let changed=false;for(const r of [...db.requests,...db.orders]){let id=number(r);if(!id&&!r.customerNumber&&['526738-2','526731-2','526705-1'].includes(r.id))id=3932;if(id&&Number(r.customerNumber)!==id){r.customerNumber=id;changed=true;}if(id!==3932&&r.brand){r.brand='';changed=true;}}return changed;}
 document.addEventListener('input',e=>{const f=e.target.closest('#request-form');if(f&&['client','customerNumber'].includes(e.target.name))sync(f,e.target.name==='client');});
 document.addEventListener('change',e=>{const f=e.target.closest('#request-form');if(f&&['client','customerNumber'].includes(e.target.name))sync(f,e.target.name==='client');});
 return {known,fromName,number,allowed,sync,migrate};
})();
