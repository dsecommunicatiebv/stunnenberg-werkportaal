// Translate the native folder calculator to verified live catalogue choices.
const MapPrintcom=(()=>{
 const shapes={'A4-1-slits':'presentation_folder_basic_1mm_with_slits','A4-5-slits':'presentation_folder_basic_5mm_with_slits','A4-1-plain':'presentation_folder_basic_1mm','A4-5-plain':'presentation_folder_basic_5mm','A5-1-plain':'a5_presentation_folder_1_mm','A5-5-plain':'a5_presentation_folder_5_mm'};
 const sizes={'A4-1-slits':'presentation_folder_basic_1mm','A4-5-slits':'presentation_folder_basic_5mm','A4-1-plain':'presentation_folder_basic_1mm','A4-5-plain':'presentation_folder_basic_5mm','A5-1-plain':'a5_presentation_folder_1_mm','A5-5-plain':'a5_presentation_folder_5_mm'};
 const papers={'350 grs MC silk':'350gr_silk_mc','400 grs MC silk':'400gr_silk_mc','300 grs 1-zijd sulfaatkarton':'300gr_sbs','350 grs 1-zijd sulfaatkarton':'350gr_sbs','300 grs HVO':'300gr_hvo'};
 const finishes={none:'geen',gloss1:'single_sided_gloss_lamination',mat1:'single_sided_matt_lamination',soft1:'single_soft_touch_lamination',scratch1:'single_sided_scratch_resistant_laminate',gloss2:'double_sided_gloss_lamination',mat2:'double_sided_matt_lamination'};
 const fingerprint=s=>JSON.stringify([Number(Calculation.decimal(s.qty)),s.mapType,s.paper,s.openChoice,s.openChoice==='other'?s.openOther:'',s.printMode,s.finish,s.technique,s.dieCut||'punching']);
 function specification(s,p){
  if(p?.productId!=='mappen'||!p.sku||!Array.isArray(p.properties))throw Error('De actuele presentatiemappenkeuzes ontbreken.');
  if(s.openChoice==='other')throw Error('Een afwijkend openformaat moet apart bij print.com worden gecontroleerd; de inkoop blijft behouden.');
  const qty=Number(Calculation.decimal(s.qty));if(!Number.isSafeInteger(qty)||qty<1)throw Error('Vul een positief geheel aantal presentatiemappen in.');
  const desired={shape:shapes[s.mapType],size:sizes[s.mapType],copies:qty,designs:1,material:papers[s.paper],printtype:s.printMode==='fc-0'?'40':s.printMode==='fc-fc'?'44':/^pms(?:1-[01]|2-[02]|3-[03])$/.test(s.printMode)?s.printMode.slice(3).replace('-',''):undefined,finish:finishes[s.finish],die_cut:s.dieCut||'punching',businesscard_slits:s.mapType?.endsWith('-slits')?'with_slits':'without_slits'};
  const options={};for(const prop of p.properties){const key=prop.slug,value=Object.hasOwn(desired,key)?desired[key]:prop.default;
   if(value===undefined||value===''){if(prop.required)throw Error('Geen exacte leverancierskeuze gevonden voor '+(typeof PrintApiLanguage==='undefined'?prop.title:PrintApiLanguage.label(prop))+'. Controleer de uitvoering.');continue;}
   if(prop.options?.length){const match=prop.options.find(o=>String(o.slug)===String(value));if(!match)throw Error('De gekozen '+(typeof PrintApiLanguage==='undefined'?prop.title:PrintApiLanguage.label(prop))+' wordt niet aangeboden door print.com.');options[key]=match.slug;}else options[key]=value;
  }
  const technique=s.technique||'auto';const method={'HP Indigo':'digital',offset:'offset'}[technique];
  if(method&&p.excludes?.some(group=>group.length&&group.every(rule=>(rule.options||[]).map(String).includes(String(rule.property==='printingmethod'?method:options[rule.property])))))throw Error('Print.com biedt deze combinatie niet aan met de gekozen techniek. Kies een andere techniek of laat de techniek leeg voor automatische selectie.');
  return {supplier:'print.com',productKind:'mappen',sku:p.sku,catalogOptions:options,technique};
 }
 async function resolve(s,fetcher=fetch){
  const read=async suffix=>{const response=await fetcher('/api/customer-quick/catalog?productId=mappen'+suffix,{signal:AbortSignal.timeout(30000)});const data=await response.json();if(!response.ok||!data.available)throw Error(data.reason||data.error||'De presentatiemappen bij print.com zijn nu niet bereikbaar.');return data;};
  let data=await read('');if(!data.product){const matches=(data.products||[]).filter(p=>/presentation.?folder|presentatiemap/i.test(p.sku+' '+p.name));if(matches.length!==1)throw Error('Het juiste leveranciersproduct voor presentatiemappen is niet eenduidig gevonden.');data=await read('&sku='+encodeURIComponent(matches[0].sku));}
  return specification(s,data.product);
 }
 function assertCurrent(s){const proof=s.primary?.supplierPriceCheck;if(proof?.mapInput&&proof.mapInput!==fingerprint(s))throw Error('De uitvoering is gewijzigd. Klik op (her)berekenen om de actuele inkoop op te halen.');}
 return {fingerprint,specification,resolve,assertCurrent};
})();
