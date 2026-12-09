// Exact, catalogue-checked brochure mapping. Never choose nearest paper/size.
const norm=v=>String(v??'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,'');
const gram=v=>Number(String(v).match(/\d+/)?.[0]||0);
const family=v=>/silk/i.test(v)?'silk':/gesatineerd|gloss/i.test(v)?'gloss':/hvo|hv offset|uncoated/i.test(v)?'hvo':'';
export function brochureSku(s){if(s.binding==='hechten')return 'stapled-magazines';if(s.binding==='verlijmen')return 'bounded-magazines';throw Error('Brocheren: alleen hechten en verlijmen kunnen nu bij Print.com worden opgevraagd.');}
export function mapBrochure(s,p){
 const issues=[],options={},rows=[];
 const prop=k=>p.properties?.find(x=>x.slug===k);
 function put(k,value,label,optional=false){const x=prop(k);if(!x){if(!optional)issues.push(label+' is niet gevonden bij Print.com.');return;}
  const matches=x.options?.filter(o=>String(o.slug)===String(value))||[];if(matches.length!==1){if(!optional)issues.push(label+': deze keuze is niet gevonden bij Print.com.');return;}options[k]=matches[0].slug;rows.push([label,matches[0].name||String(value)]);
 }
 function paper(k,value,label){const f=family(value),g=gram(value),x=prop(k),matches=x?.options?.filter(o=>norm(o.name)===norm(value)||(f&&g&&family(o.name)===f&&gram(o.name)===g))||[];
  if(matches.length!==1){issues.push(label+' “'+String(value||'nog niet ingevuld')+'” niet eenduidig gevonden bij Print.com.');return;}options[k]=matches[0].slug;rows.push([label,matches[0].name]);
 }
 if(String(s.supplier).toLowerCase()!=='print.com')issues.push('Kies print.com als leverancier.');
 if(!Number.isSafeInteger(Number(s.qty))||Number(s.qty)<1)issues.push('Vul een geheel aantal brochures in.');else options.copies=Number(s.qty);
 rows.push(['Aantal',String(s.qty)]);
 const format=norm(s.format).replace(/staand|portrait/g,'').replace(/liggend|landscape/g,'landscape'),size=prop('size')?.options?.filter(o=>norm(o.slug)===format)||[];
 if(size.length!==1)issues.push('Paginaformaat “'+String(s.format||'nog niet ingevuld')+'” niet exact gevonden.');else{options.size=size[0].slug;rows.push(['Paginaformaat',size[0].name]);}
 paper('material',s.innerPaper,'Papier binnenwerk');
 if(s.coverType==='separate'){
  if(norm(s.coverFormat)!==norm(s.format))issues.push('Binnenwerk en omslag hebben verschillende paginaformaten.');
  if(Number(s.coverPages)!==4)issues.push('De Print.com-brochure heeft een omslag van 4 pagina’s.');
  paper('cover_material',s.coverPaper,'Papier omslag');
 }else if(s.coverType==='self')put('cover_material','selfcover','Omslag');else issues.push('Kies een selfcover of een aparte omslag.');
 if(s.innerPrinting!=='fc/fc'||s.coverType==='separate'&&s.coverPrinting!=='fc/fc')issues.push('Bedrukking: alleen tweezijdig full colour wordt nu automatisch gekoppeld.');
 put('printtype','44','Bedrukking');
 const pages=Number(s.innerPages)+(s.coverType==='separate'?Number(s.coverPages):0);
 if(!Number.isSafeInteger(pages)||pages<4)issues.push('Controleer het aantal pagina’s.');else put('pages',String(pages),'Pagina’s inclusief omslag');
 const methods={'HP Indigo':'digital',Digitaal:'digital',Inkjet:'inkjet',offset:'offset'};
 if(!methods[s.technique])issues.push('Kies voor de prijsopvraag digitaal, HP Indigo, Inkjet of offset.');else put('printingmethod',methods[s.technique],'Techniek');
 if(s.looseInsert)issues.push('Los insteken kan nog niet bij Print.com worden gekoppeld.');
 if((s.innerFinish||[]).length)issues.push('Extra afwerking binnenwerk kan nog niet automatisch worden gekoppeld.');
 const finishes=s.coverType==='separate'?(s.coverFinish||[]):[];
 const finishMap={mat1:'single_sided_matt_lamination',mat2:'double_sided_matt_lamination',glans1:'single_sided_gloss_lamination',glans2:'double_sided_gloss_lamination'};
 if(finishes.length>1||finishes.length===1&&!finishMap[finishes[0]])issues.push('Extra afwerking omslag is niet eenduidig te koppelen.');
 else put('finish',finishes.length?finishMap[finishes[0]]:'geen','Veredeling omslag');
 put('binding',s.binding==='hechten'?'stapled':'bounded','Brocheren');
 const defaults={number_of_loop_stitches:'none',spot_finish:'none',squarefold:'no',cover_fold_out:'none',fold_out_finish_cover:'none',letter_fold:'no',sample:'none',flexibleprintingmethod:'false',urgency:'standard',clean_cut:'yes',special_size:'false',packaging_extras:'packaging_handling',standard_bundle:'no',cross_bundle:'no',drillholes:'none',sealed:'none'};
 for(const [k,v] of Object.entries(defaults)){if(prop(k)?.options?.some(o=>String(o.slug)===v))options[k]=v;}
 for(const group of p.excludes||[]){if(group.length&&group.every(x=>x.options?.map(String).includes(String(options[x.property]))))issues.push('Print.com biedt deze combinatie van '+group.map(x=>x.property).join(', ')+' niet aan.');}
 if(issues.length)throw Error([...new Set(issues)].join('\n'));
 return {sku:p.sku,options,rows};
}
export function changedChoices(sent,got){return ['copies','size','material','cover_material','pages','printtype','printingmethod','finish','binding'].filter(k=>sent[k]!==undefined&&!(k==='cover_material'&&sent[k]==='selfcover'&&got.cover_material_selfcover===true)&&String(sent[k])!==String(got[k]));}
export function deliveryChoices(result){return (result.results||[]).flatMap(d=>(d.possibilities||[]).filter(x=>x.method==='DHG_EUROPLUS'&&x.urgency==='standard'&&x.price?.urgency===0&&x.allowedDeliveryPromises?.includes(0)&&Number.isFinite(x.price?.cost)&&x.price.cost>=0).map(x=>({date:d.deliveryDate,method:x.method,cost:x.price.cost,latest:x.latestDeliveryDates?.['0']?.slice(0,10)||d.deliveryDate,submission:x.submission}))).slice(0,7);}
