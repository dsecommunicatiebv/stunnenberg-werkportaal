const WorkAnnouncements=(()=>{
 const board=document.querySelector('#announcements-board');
 const endpoint='/api/personnel/';
 const audiences=['Iedereen','Studio','Logistiek','Montage','Kantoor'];
 const escape=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
 let unread=0;

 async function api(action,payload){
  const response=await fetch(endpoint+action,{credentials:'same-origin',cache:'no-store',...(payload?{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
  }:{})});
  const data=await response.json();
  if(!response.ok)throw Object.assign(Error(data.error||'Mededelingen zijn niet bereikbaar.'),{status:response.status});
  return data;
 }

 function indicator(){
  return `<a class="screen-back" href="mededelingen.html">Mededelingen <span data-announcements-unread ${unread?'':'hidden'}>${unread||''}</span></a>`;
 }
 async function refreshIndicator(){
  if(!document.querySelector('[data-announcements-unread]'))return;
  try{unread=(await api('announcements')).unread||0;}catch{unread=0;}
  for(const badge of document.querySelectorAll('[data-announcements-unread]')){
   badge.hidden=!unread;
   badge.textContent=unread||'';
   badge.setAttribute('aria-label',unread+' ongelezen');
  }
 }
 if(!board){
  document.addEventListener('DOMContentLoaded',refreshIndicator);
  window.addEventListener('focus',refreshIndicator);
  return {indicator};
 }

 const status=document.querySelector('#announcements-status');
 const timestamp=new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Amsterdam'});
 let messages=[],canPin=false,more=false,offset=0,busy=false;

 function login(){
  board.innerHTML=`<section class="panel announcements-login"><h2>Inloggen</h2>
   <p>Gebruik je gebruikersnaam en persoonlijke code.</p>
   <form id="announcements-login">
    <label><span class="label">Gebruikersnaam</span><input class="field" name="username" autocomplete="username" required maxlength="30"></label>
    <label><span class="label">Persoonlijke code</span><input class="field" name="pin" type="password" autocomplete="current-password" inputmode="numeric" pattern="[0-9]{4}" required></label>
    <div><button class="btn primary" type="submit">Inloggen</button></div>
   </form></section>`;
 }

 function show(){
  board.innerHTML=`<section class="panel"><h2>Bericht plaatsen</h2><form id="announcements-compose">
   <label><span class="label">Onderwerp</span><input class="field" name="title" required maxlength="120"></label>
   <div class="form-grid">
    <label><span class="label">Voor wie?</span><select class="field" name="audience">${audiences.map(value=>`<option>${value}</option>`).join('')}</select></label>
    <label><span class="label">Ordernummer (optioneel)</span><input class="field" name="order" inputmode="numeric" pattern="[1-9][0-9]{0,9}" maxlength="10"></label>
   </div>
   <label><span class="label">Bericht</span><textarea class="field" name="body" rows="4" required maxlength="4000"></textarea></label>
   <div class="announcements-compose-actions"><button class="btn primary" type="submit">Plaatsen</button>
    ${canPin?'<label><input type="checkbox" name="pinned"> Bovenaan vastzetten</label>':''}</div>
  </form></section><section aria-label="Berichten" id="announcements-feed"></section>`;
  list();
 }
 function list(){
  board.querySelector('#announcements-feed').innerHTML=`
   <div class="announcements-compose-actions"><h2>Berichten</h2><span>${unread} ongelezen</span><button class="btn small" type="button" data-announcements-reload>Vernieuwen</button></div>
   ${messages.map(message=>`<article class="panel ${message.pinned?'announcements-pinned':''}"><h2>${escape(message.title)}</h2>
    <div class="announcements-meta"><span>${escape(message.author_name)}</span><span>${escape(timestamp.format(new Date(message.created_at)))}</span>
    <span>${escape(message.audience)}</span>${message.order_number?`<span>Order ${escape(message.order_number)}</span>`:''}
    ${message.pinned?'<span>Vastgezet</span>':''}${message.read?'':'<span>Ongelezen</span>'}</div>
    <p class="announcements-body">${escape(message.body)}</p>
    <div class="announcements-compose-actions">
     ${message.read?'':`<button class="btn small" type="button" data-announcements-read="${escape(message.id)}">Gelezen</button>`}
     ${canPin?`<button class="btn small" type="button" data-announcements-pin="${escape(message.id)}" data-pinned="${message.pinned}">${message.pinned?'Losmaken':'Vastzetten'}</button>`:''}
    </div></article>`).join('')||'<p>Er staan nog geen mededelingen.</p>'}
   ${more?'<button class="btn" type="button" data-announcements-more>Oudere berichten tonen</button>':''}`;
 }
 async function load({append=false}={}){
  const feed=await api('announcements'+(append?'?offset='+offset:''));
  const previous=append?messages:[];
  messages=[...new Map([...previous,...feed.messages].map(message=>[message.id,message])).values()];
  offset=(append?offset:0)+feed.messages.length;
  more=feed.more;
  unread=feed.unread;
  canPin=feed.canPin;
  if(board.querySelector('#announcements-feed'))list();
  else show();
 }
 async function action(button,work){
  if(busy)return;
  busy=true;
  if(button)button.disabled=true;
  status.textContent='';
  try{await work();}
  catch(error){
   if(error.status===401)login();
   status.textContent=error.message;
  }finally{
   busy=false;
   if(button)button.disabled=false;
  }
 }

 board.addEventListener('submit',event=>{
  const form=event.target;
  if(!['announcements-login','announcements-compose'].includes(form.id))return;
  event.preventDefault();
  void action(event.submitter,async()=>{
   const values=Object.fromEntries(new FormData(form));
   if(form.id==='announcements-login'){
    await api('login',values);
    await load();
    return;
   }
   const draft={title:values.title.trim(),body:values.body.trim(),audience:values.audience,order:values.order.trim(),pinned:values.pinned==='on'};
   const contents=JSON.stringify(draft);
   if(form.dataset.contents!==contents){
    form.dataset.id=crypto.randomUUID();
    form.dataset.contents=contents;
   }
   await api('announcement-publish',{...draft,id:form.dataset.id});
   form.reset();
   delete form.dataset.contents;
   await load();
   status.textContent='Bericht geplaatst.';
  });
 });
 board.addEventListener('click',event=>{
  const button=event.target.closest('[data-announcements-reload],[data-announcements-more],[data-announcements-read],[data-announcements-pin]');
  if(!button)return;
  void action(button,async()=>{
   if(button.dataset.announcementsRead)await api('announcement-read',{id:button.dataset.announcementsRead});
   if(button.dataset.announcementsPin)await api('announcement-pin',{id:button.dataset.announcementsPin,pinned:button.dataset.pinned!=='true'});
   await load({append:button.hasAttribute('data-announcements-more')});
  });
 });
 void action(null,load);
 return {indicator};
})();
