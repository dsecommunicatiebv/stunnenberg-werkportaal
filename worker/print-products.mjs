// Generic print products: catalogue identifiers are discovered, never guessed.
export const printProfiles={
 'doeken-banners':{title:'Doeken, banners en frames',
  include:/banner|spandoek|peesdoek|textiel.?doek|textiel.?frame|seg.?fabric|tension.?frame|textile.?frame|canvas.?banner|roll.?up|sign.?fabric|backlit.?fabric/i,
  exclude:/beach.?flag|bureau.?vlag|banner.?pen/i,identityOnly:true},
 leaflets:{title:'Leaflets',include:/flyer|leaflet|strooifolder/i,exclude:/folded|folding|gevouw|folder|magazine|brochure|flyerholder|election|verkiezing/i},
 folders:{title:'Folders',include:/folded.?flyer|folded.?leaflet|folding.?flyer|folders|gevouwen.?folder/i,exclude:/presentation|pocket|document|map|binder/i},
 mappen:{title:'Presentatiemappen',include:/presentation.?folder|pocket.?folder|document.?folder|presentatiemap|mappen/i},
 enveloppen:{title:'Enveloppen',include:/envelope|envelop/i,exclude:/postcard|air.cushion|growing|board.backed|lookbook|sample.bag|cardboard.shipping/i},
 briefpapier:{title:'Briefpapier',include:/letterhead|briefpapier/i},
 blocs:{title:'Blocs',include:/notepad|writing.?pad|schrijfblok|memo.?pad|note.?pad|blocknotes|bloc(?:s|note|k)?$/i,exclude:/blockout|block.?poster|wood|polystone|block.?stand/i},
 kaarten:{title:'Visitekaarten',include:/business.?card|visitekaart/i,exclude:/box|holder/i},
 kaartdrukwerk:{title:'Kaarten',include:/card|kaart/i,exclude:/business.?card|visitekaart|playing.?card|credit.?card|gift.?card.?holder|postcard.?holder|card.?box|stickers/i,identityOnly:true},
 posters:{title:'Posters',include:/poster/i,exclude:/poster.?holder|poster.?stand|poster.?frame|lijsten|frame.?only|canvas/i,identityOnly:true}
};
const normalizedPrintText=v=>String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function printProductMatches(kind,product){const profile=Object.hasOwn(printProfiles,kind)?printProfiles[kind]:null;if(!profile)return false;const text=[product.sku,product.name,product.title,!profile.identityOnly&&product.description].filter(v=>typeof v==='string').join(' ');return profile.include.test(text)&&!profile.exclude?.test(text);}
export function catalogueItems(value,depth=0){if(depth>3||!value)return [];if(Array.isArray(value))return value.filter(p=>p&&typeof p==='object'&&typeof p.sku==='string').slice(0,3000);for(const key of ['products','items','results','data','result'])if(value[key]){const rows=catalogueItems(value[key],depth+1);if(rows.length)return rows;}return [];}
export function propertyGroup(p){const values=[p.group,p.propertyGroup,p.property_group,p.groupSlug,p.group_slug,...(Array.isArray(p.groups)?p.groups:[])];return values.map(v=>typeof v==='string'?v:v?.slug||v?.name||'').join(' ').toLowerCase();}
const neutralDefaults={cover_material:'none_cover',printtype_cover:'00','wire-o_color':'no',cover_fold_out:'none',fold_out_finish_cover:'none',letter_fold:'no',sample:'none',flexibleprintingmethod:'false',urgency:'standard',clean_cut:'yes',special_size:'false',number_of_loop_stitches:'none',spot_finish:'none',squarefold:'no',cover_fold:'none',standard_bundle:'no',cross_bundle:'no',drillholes:'none',sealed:'none',packaging_extras:'packaging_handling',number_of_designs:'1',versions:'1'};
export function printHidden(p){return p.locked===true||/(?:^|[._])printingmethod$/.test(p.slug)||/hidden/.test(propertyGroup(p))||['stock_item','standard_bundle','summary_image','sheet_size','printingmethod','flexibleprintingmethod','sample','urgency','special_size','cover_fold_out','fold_out_finish_cover','letter_fold'].includes(p.slug);}
export function printDefault(p){const options=p.options||[];let value=Object.hasOwn(neutralDefaults,p.slug)?neutralDefaults[p.slug]:undefined;
 if(value===undefined){const declared=p.default??p.defaultValue??p.default_value;value=typeof declared==='object'?declared?.slug:declared;if(value===undefined)value=options.find(o=>o.default===true||o.selected===true)?.slug;}
 if(value===undefined&&/finish|laminat|corner|crease|perfor|personal|contour|pallet|seal|drill|fold/.test(p.slug)){const neutral=options.find(o=>['none','geen','no','false','0'].includes(String(o.slug)));if(neutral)value=neutral.slug;}
 if(value===undefined&&options.length===1&&p.required)value=options[0].slug;
 if(value!==undefined&&options.length&&!options.some(o=>String(o.slug)===String(value)))return undefined;
 return value;
}
export function publicPrintProduct(kind,p){if(!p.active||!printProductMatches(kind,p))throw Error('Dit product past niet bij de artikelkeuze.');const properties=(p.properties||[]).filter(x=>!printHidden(x)&&!(x.slug==='designs'&&x.type==='radio'&&!x.options?.length)).map(x=>({slug:x.slug,title:x.title||x.name||x.slug,description:x.description||'',required:x.required===true,type:x.type||x.inputType||'',min:x.min??x.minimum,max:x.max??x.maximum,step:x.step,options:(x.slug==='copies'&&(x.options||[]).some(o=>o.slug===null)?[]:x.options||[]).map(o=>({slug:o.slug,name:o.name||String(o.slug),description:o.description||''})),default:printDefault(x)}));
 const unresolved=(p.properties||[]).filter(x=>printHidden(x)&&x.required&&!x.locked&&!['printingmethod','stock_item','standard_bundle','sheet_size','summary_image'].includes(x.slug)&&printDefault(x)===undefined);if(unresolved.length)throw Error('Dit product heeft nog niet gekoppelde technische instellingen.');
 return {sku:p.sku,name:p.name||p.title||printProfiles[kind].title,productId:kind,properties,excludes:p.excludes||[],methods:(p.properties||[]).find(x=>x.slug==='printingmethod')?.options?.map(o=>String(o.slug))||[]};
}
export function mapPrintProduct(s,p){const kind=s.productKind;if(!p.active||!printProductMatches(kind,p)||p.sku!==s.sku)throw Error('Het leveranciersproduct past niet bij het artikel.');
 const input=s.catalogOptions;if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length>100)throw Error('Controleer de productspecificaties.');
 const properties=p.properties||[],known=new Set(properties.map(x=>x.slug));if(Object.keys(input).some(k=>!known.has(k)))throw Error('Een productkeuze wordt niet meer aangeboden.');
 const options={},rows=[],issues=[];for(const prop of properties){const key=prop.slug;if(key==='designs'&&prop.type==='radio'&&!prop.options?.length){if(input[key]!==undefined&&Number(input[key])!==1)throw Error('Meerdere ontwerpen moeten als afzonderlijke artikelregels worden gecalculeerd.');continue;}if(prop.locked||['stock_item','standard_bundle','sheet_size','summary_image'].includes(key))continue;let value;
  if(key==='printingmethod'){value=({'Digitaal':'digital','HP Indigo':'digital','Inkjet':'inkjet',offset:'offset'})[s.technique];if(!value)throw Error('Kies een ondersteunde druktechniek.');}
  else value=printHidden(prop)?printDefault(prop):Object.hasOwn(input,key)?input[key]:printDefault(prop);
  if(value===undefined||value===null||value===''){if(prop.required)issues.push(prop.title||key);continue;}
  if(!['string','number','boolean'].includes(typeof value)||String(value).length>200)throw Error('Ongeldige productkeuze.');
  if(prop.options?.length&&!(key==='copies'&&prop.options.some(o=>o.slug===null))){const found=prop.options.filter(o=>String(o.slug)===String(value));if(found.length!==1)throw Error('De gekozen '+(prop.title||key)+' wordt niet aangeboden.');options[key]=found[0].slug;if(!printHidden(prop))rows.push([prop.title||key,found[0].name||String(value)]);}
  else{const n=Number(value),min=Number(prop.min??prop.minimum??(key==='copies'?1:0)),max=Number(prop.max??prop.maximum??1000000);if(!Number.isFinite(n)||n<min||n>max||(key==='copies'&&!Number.isSafeInteger(n)))throw Error('Controleer '+(prop.title||key)+'.');options[key]=n;rows.push([prop.title||key,String(n)]);}
 }
 if(issues.length)throw Error('Vul de vereiste keuzes in: '+issues.join(', '));
 for(const group of p.excludes||[])if(group.length&&group.every(x=>(x.options||[]).map(String).includes(String(options[x.property]))))throw Error('Deze combinatie wordt niet aangeboden.');
 return {sku:p.sku,options,rows};
}
export function changedPrintChoices(sent,got){return Object.keys(sent).filter(k=>!['standard_bundle','sheet_size','summary_image','cover.printingmethod'].includes(k)&&String(sent[k])!==String(got[k]));}
