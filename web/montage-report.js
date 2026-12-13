const MontageReport=(()=>{
 const maxPhotos=3, photoBudget=50000;
 const photoTypes=['image/jpeg','image/png','image/webp'];
 const photoUrl=photo=>typeof photo?.data==='string'&&photo.data.length<=photoBudget&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo.data)?photo.data:'';

 function photoList(photos,{label='Montagefoto',filename='montagefoto'}={}){
  return photos.length?`<ul class="completion-photos">${photos.map((photo,index)=>{
   const url=photoUrl(photo);
   if(!url)return '';
   return `<li><a href="${url}" download="${esc(filename)}-${index+1}.jpg"><img src="${url}" alt="${esc(photo.name||label+' '+(index+1))}" loading="lazy"></a></li>`;
  }).join('')}</ul>`:'';
 }

 async function encodePhoto(file){
  const source=URL.createObjectURL(file);
  try{
   const image=new Image();
   image.src=source;
   await image.decode();
   if(!image.naturalWidth||!image.naturalHeight)throw Error();
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
   for(const [size,quality] of [[900,.82],[720,.74],[540,.66],[400,.58]]){
    const scale=Math.min(1,size/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const photo={name:file.name.slice(0,160),data:canvas.toDataURL('image/jpeg',quality)};
    if(photoUrl(photo))return photo;
   }
  }catch{
   throw Error('De foto '+file.name+' kon niet worden verwerkt. Kies een leesbare JPG-, PNG- of WebP-foto.');
  }finally{URL.revokeObjectURL(source);}
  throw Error('De foto '+file.name+' is te groot om bij deze afmelding op te slaan.');
 }

 async function readPhotos(values,existing,{context='afmelding'}={}){
  const photos=[...existing];
  const files=values.getAll('photos').filter(file=>file?.name&&file.size>0);
  if(photos.length+files.length>maxPhotos)throw Error('Voeg maximaal '+maxPhotos+' foto’s toe per '+context+'.');
  if(files.some(file=>!photoTypes.includes(file.type)||file.size>15*1024*1024))throw Error('Kies JPG-, PNG- of WebP-foto’s van maximaal 15 MB per stuk.');
  for(const file of files)photos.push(await encodePhoto(file));
  return photos;
 }

 function orderReports(activities){
  const reports=activities.flatMap(p=>Object.values(p.montageReports||{})
   .filter(report=>String(report.planId)===String(p.id)).map(report=>({p,report})));
  return reports.length?`<section class="box"><h3>Montageregistraties</h3>${reports.map(({p,report})=>
   `<section class="completion-report"><h4>${esc(p.sourceLineId||p.order||'')} · ${esc(p.action||p.subject||'Montage')}</h4>
   <p>${esc(report.person)} · ${esc(DateFields.show(report.reportDate))} om ${esc(report.reportTime)}</p>
   ${report.note?`<p class="completion-notes">${esc(report.note)}</p>`:''}${photoList(report.photos||[])}</section>`
  ).join('')}</section>`:'';
 }
 return {readPhotos,photoList,orderReports};
})();
