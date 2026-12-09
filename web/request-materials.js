// Use the same catalog lookup in intake and calculation, retaining stable row references.
const RequestMaterials=(()=>{
 const get=(form,name)=>form?.querySelector?.('[name='+name+']');
 const internal=form=>(typeof clientMode==='undefined'||!clientMode)&&form?.dataset?.prospect!=='yes';
 const kind=form=>get(form,'calculationVariant')?.value==='snijfolies'?'snijfolie':'printfolie';
 const active=form=>internal(form)&&get(form,'route')?.value==='Belettering'&&get(form,'type')?.value==='stickers';
 function label(m){return m.name+' · '+m.width+' cm · '+m.supplier;}
 function results(form){const out=form?.querySelector?.('[data-request-material-results]');if(!out)return;const input=get(form,'material');if(!active(form)){out.innerHTML='';return;}const found=Vehicle.search(input.value,kind(form));out.innerHTML=found.length?found.slice(0,30).map(m=>`<button class="btn small" type="button" data-request-material="${esc(m.ref)}">${esc(label(m)+' · '+m.orderNumber)}</button>`).join(''):(input.value.trim()?'<p>Geen folie gevonden. Zoek op artikelcode of omschrijving.</p>':'');}
 function laminates(form,ref,selected=''){const box=form?.querySelector?.('[data-request-laminate]'),select=get(form,'laminateRef');if(!box||!select)return;box.hidden=!ref||kind(form)==='snijfolie';select.disabled=box.hidden;select.innerHTML='<option value="">Geen laminaat / later bepalen</option>'+Vehicle.linkedLaminates(ref).map(({finish,material:m})=>`<option value="${esc(m.ref)}" ${m.ref===selected?'selected':''}>${esc(finish+' · '+label(m))}</option>`).join('');}
 function sync(form){if(!form?.querySelector)return;const input=get(form,'material'),ref=get(form,'materialRef');if(!input||!ref)return;input.placeholder=!internal(form)?'Bijvoorbeeld wit zelfklevend vinyl, papier of tekst uit snijfolie':active(form)?'Typ bijvoorbeeld 3551 en kies hieronder':'Of: graag advies';if(!active(form)){ref.value='';laminates(form,'');}results(form);}
 function init(form,record){if(!form?.querySelector)return;const ref=get(form,'materialRef');if(!ref)return;ref.value=record?.materialRef||'';sync(form);if(ref.value)laminates(form,ref.value,record?.laminateRef||'');}
 function pick(form,ref){if(!active(form))return;const m=Vehicle.material(ref);if(m.kind!==kind(form))return;get(form,'material').value=label(m);get(form,'materialRef').value=m.ref;form.querySelector('[data-request-material-results]').innerHTML='';laminates(form,m.ref);}
 document.addEventListener('input',e=>{if(e.target.name!=='material')return;const form=e.target.closest?.('#request-form');if(!form||!active(form))return;get(form,'materialRef').value='';laminates(form,'');results(form);});
 document.addEventListener('change',e=>{if(e.target.name!=='type')return;const form=e.target.closest?.('#request-form');if(form)sync(form);});
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-request-material]');if(b)pick(b.closest('#request-form'),b.dataset.requestMaterial);});
 return {active,sync,init,pick,results};
})();
