// Private read-only projection. It is never merged into fictitious planning or sent to Access.
const AccessOrders=(()=>{
 let promise=null,data=null,error='';
 function ensure(){if(clientMode)return Promise.resolve();if(promise)return promise;promise=(async()=>{try{const r=await fetch('/api/orders/archive',{credentials:'same-origin',cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Orderexport ophalen mislukt.');if(!Array.isArray(d.groups)||!d.report)throw Error('Orderexport heeft een ongeldig formaat.');data=d;error='';}catch(e){error=e.message||'Orderexport ophalen mislukt.';}finally{if(!clientMode&&view==='Orders zoeken')render();}})();return promise;}
 function groups(){return clientMode?[]:data?.groups||[];}
 function loadError(){
  return error?`<p class="subtext" role="alert">${esc(error)} <button type="button" class="textlink" data-orders-reload>Opnieuw proberen</button></p>`:'';
 }
 document.addEventListener('click',e=>{if(clientMode||!e.target.closest?.('[data-orders-reload]'))return;promise=null;data=null;error='';ensure();render();});
 return {ensure,groups,loadError};
})();
