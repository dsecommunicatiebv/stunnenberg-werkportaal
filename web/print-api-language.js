// Customer-facing Print.com catalogue vocabulary. Supplier codes stay unchanged.
const PrintApiLanguage=(()=>{
 const labels={copies:'Aantal',quantity:'Aantal',size:'Paginaformaat (breedte × hoogte)',shape:'Type map',designs:'Aantal ontwerpen',material:'Papier / materiaal',cover_material:'Papier omslag',printtype:'Bedrukking',printtype_cover:'Bedrukking omslag',finish:'Veredeling',finish_products:'Extra afwerking',binding:'Afwerking',binding_edge:'Bindzijde',fold:'Vouwwijze',folding:'Vouwwijze',pages:'Aantal pagina’s',clean_cut:'Schoonsnijden',drillholes:'Boorgaten',sealed:'Aftellen en sealen',bundle:'Bundelen',standard_bundle:'Standaard bundelen',width:'Breedte (mm)',height:'Hoogte (mm)',window:'Venster',lock:'Sluiting','wire-o_color':'Kleur Wire-o binding',sheets_per_block:'Aantal vellen per bloc',spot_finish:'Speciale veredeling voorzijde',spot_finish_back:'Speciale veredeling achterzijde',perforation:'Perforeren',personalize:'Personaliseren',rounded_corners:'Rondhoeken',variable_creasing_line:'Rillen',creasing:'Rillen',die_cut:'Contour snijden',loop_stitches:'Oognieten',plano_delivery:'Ongevouwen leveren',delivery:'Verpakking',pallet_delivery:'Palletverpakking',cross_bundle:'Kruislings bundelen',box_delivery:'Doosgewicht (kg)',businesscard_slits:'Visitekaartslitten'};
 const exact={'Tyoe of presentation folder':'Type presentatiemap','Plano size (width x height)':'Formaat opengeslagen (breedte × hoogte)','Contour cutting':'Snijden / stansen','Businesscard slits':'Visitekaartslitten',Mappen:'Presentatiemappen',verkoopmap:'Presentatiemappen',verkoopmappen:'Presentatiemappen',Binding:'Afwerking',Material:'Papier / materiaal',Copies:'Aantal','Finished size (width x height)':'Paginaformaat (breedte × hoogte)','Binding edge':'Bindzijde','Print type':'Bedrukking','Print type - cover':'Bedrukking omslag',Cover:'Papier omslag',Lamination:'Veredeling','Wire-o colour':'Kleur Wire-o binding','Sheets per block':'Aantal vellen per bloc','Drill holes':'Boorgaten',Perforation:'Perforeren',Personalise:'Personaliseren','Extra finish':'Extra afwerking',None:'Geen',none:'Geen',No:'Nee',no:'Nee',Yes:'Ja',yes:'Ja',custom:'Eigen formaat','Custom size':'Eigen formaat','4/0 Full colour':'1-zijdig full colour','4/4 Full colour':'2-zijdig full colour','5/0 Full colour + white':'1-zijdig full colour + wit','5/5 Full colour + white':'2-zijdig full colour + wit','Full colour + white':'Full colour + wit','Single fold left':'Enkele verticale vouw','Single horizontal fold':'Enkele horizontale vouw','No fold':'Niet vouwen','Tri-fold - 6 sides':'Wikkelvouw — 6 pagina’s','Map fold - 6 sides':'Zigzagvouw — 6 pagina’s','Gate fold - 6 sides':'Luikvouw — 6 pagina’s','Gate fold - 8 sides':'Gesloten luikvouw — 8 pagina’s','Accordion fold - 8 sides':'Zigzagvouw — 8 pagina’s','Cross fold - 8 sides':'Kruisvouw — 8 pagina’s','Gate fold open - 8 sides':'Open luikvouw — 8 pagina’s','Gate fold - 10 sides':'Luikvouw — 10 pagina’s','Accordion fold - 10 sides':'Zigzagvouw — 10 pagina’s','Single sided gloss lamination':'1-zijdig glanslaminaat','Single sided matt lamination':'1-zijdig matlaminaat','Double sided gloss lamination':'2-zijdig glanslaminaat','Double sided matt lamination':'2-zijdig matlaminaat','Single soft touch matt lamination':'1-zijdig softtouch matlaminaat','Double soft touch matt lamination':'2-zijdig softtouch matlaminaat','Single sided scratch resistant lamination':'1-zijdig krasvast matlaminaat','Double sided scratch resistant lamination':'2-zijdig krasvast matlaminaat','Single sided ECO UV coating gloss':'1-zijdige glanzende ECO UV-lak','Single sided ECO UV coating matt':'1-zijdige matte ECO UV-lak','Double sided ECO UV coating gloss':'2-zijdige glanzende ECO UV-lak','Double sided ECO UV coating matt':'2-zijdige matte ECO UV-lak','3D spot UV varnish (40μm)':'Verdikte spot-UV-lak (40 μm)','Partial Gloss':'Gedeeltelijke glanslak','Gold foil':'Goudfolie','Silver foil':'Zilverfolie','Rose gold foil':'Roségoudfolie','Foil rose':'Roséfolie','Copper foil':'Koperfolie','Red foil':'Rode folie','Green foil':'Groene folie','Ocean blue foil':'Oceaanblauwe folie','Blue foil':'Blauwe folie','Black foil':'Zwarte folie','Glitter foil':'Glitterfolie','Rainbow foil':'Regenboogfolie','No creasing':'Niet rillen','Creased':'Gerild','Not creased':'Niet gerild','No perforation':'Niet perforeren','Do not seal':'Niet sealen','No loop stitches':'Geen oognieten','2 loop stitches':'2 oognieten','Glued notepads':'Gelijmde blocs','Stapled and perforated':'Geniet en geperforeerd','Wire-o':'Wire-o binding','Binding top':'Bovenaan gebonden','Binding left':'Links gebonden','Linen strip':'Linnenstrook','Ascending numbering (1 position)':'Oplopend nummeren (1 positie)','Personalise from excel':'Personaliseren vanuit Excel','Default business card':'Standaard verpakking','Business cards box':'Visitekaartdoosje','Box max weight 15 kg':'Dozen tot 15 kg','Box max weight 25 kg':'Dozen tot 25 kg','Luxury poster packaging':'Luxe posterverpakking',Bundled:'Gebundeld',Without:'Zonder venster','Window left':'Venster links','Window right':'Venster rechts','Window right round corners':'Venster rechts met ronde hoeken','Window left round corners':'Venster links met ronde hoeken',Gummed:'Gegomd',Striplock:'Striplock','Gummed (flap long rightside)':'Gegomd, lange klep rechts','With slits':'Met visitekaartslitten','Without slits':'Zonder visitekaartslitten','Not applicable (custom design)':'Niet van toepassing (eigen ontwerp)','Cut contour + creaselines':'Contour snijden en rillen','Punch contour':'Contour stansen',White:'Wit',Silver:'Zilver',Black:'Zwart',blue:'Blauw',green:'Groen',red:'Rood',yellow:'Geel',digital:'Digitaal',folders:'Folders',flyers:'Leaflets',blocknotes:'Schrijfblocs','printed-letterheads':'Briefpapier','printed-envelopes':'Bedrukte enveloppen','colored-envelope':'Gekleurde enveloppen','envelopes-with-side-fold':'Enveloppen met zijvouw','all-over-printed-envelopes':'Volledig bedrukte enveloppen','presentation-folders':'Presentatiemappen',document_folders:'Documentmappen',businesscards:'Visitekaarten','multiloft-businesscards':'Meerlaagse visitekaarten','luxurious-businesscards':'Luxe visitekaarten'};
 const dutch={
  'flyer':'Flyer','flyers':'Flyers','leaflet':'Flyer','leaflets':'Flyers','folded flyer':'Gevouwen folder','folded flyers':'Gevouwen folders',
  'business card':'Visitekaartje','business cards':'Visitekaartjes','standard business cards':'Standaard visitekaartjes',
  'greeting card':'Wenskaart','greeting cards':'Wenskaarten','postcard':'Ansichtkaart','postcards':'Ansichtkaarten',
  'thank you cards':'Bedankkaartjes','card sets':'Kaartensets','cards with envelopes':'Kaarten met enveloppen',
  'cards':'Kaarten','folded cards':'Gevouwen kaarten','flat cards':'Ongevouwen kaarten','pop up cards':'Pop-upkaarten',
  'luxury cards':'Luxe kaarten','scratch cards':'Kraskaarten','wooden cards':'Houten kaarten','seed paper cards':'Groeipapierkaarten',
  'poster':'Poster','posters':'Posters','self adhesive posters':'Zelfklevende posters','waterproof posters':'Watervaste posters',
  'magnetic posters':'Magneetposters','backlit posters':'Lichtbakposters','recycled posters':'Posters op gerecycled papier',
  'envelope':'Envelop','envelopes':'Enveloppen','printed envelopes':'Bedrukte enveloppen','coloured envelopes':'Gekleurde enveloppen',
  'letterhead':'Briefpapier','letterheads':'Briefpapier','notepad':'Notitieblok','notepads':'Notitieblokken','writing pads':'Schrijfblokken',
  'glued notepad':'Gelijmd notitieblok','office stationery':'Kantoordrukwerk',
  'stapled brochure':'Geniete brochure','stapled brochures':'Geniete brochures','stapled magazines':'Geniete brochures',
  'perfect bound magazines':'Gelijmde brochures','glued brochures':'Gelijmde brochures',
  'stapled':'Geniet','perfect bound':'Gelijmd','glued':'Gelijmd','unbound':'Ongebonden','selfcover':'Omslag gelijk aan binnenwerk',
  'separate cover':'Aparte omslag','no cover':'Zonder omslag','squarefold':'Geniet met rechte rug','loop stitching':'Oognieten',
  'single sided':'Enkelzijdig','double sided':'Dubbelzijdig','no printing':'Onbedrukt','unprinted':'Onbedrukt',
  'black and white':'Zwart-wit','full colour':'Full colour','portrait':'Staand','landscape':'Liggend',
  'unfolded':'Ongevouwen','flat':'Ongevouwen','folded':'Gevouwen','single fold':'Enkele vouw',
  'matt':'Mat','matte':'Mat','glossy':'Glanzend','uncoated':'Ongestreken','coated':'Gestreken','recycled':'Gerecycled',
  'paper':'Papier','cardboard':'Karton','white':'Wit','black':'Zwart','natural white':'Naturel wit','grey':'Grijs','gray':'Grijs',
  'transparent':'Transparant','no lamination':'Zonder laminaat','no coating':'Zonder lak','no finish':'Geen afwerking',
  'no drilling':'Zonder boorgaten','no hole':'Zonder boorgat','no rounded corners':'Zonder afgeronde hoeken','rounded corners':'Afgeronde hoeken',
  'no bundling':'Niet bundelen','no packaging':'Zonder verpakking','standard packaging':'Standaardverpakking',
  'box':'Doos','boxes':'Dozen','shrink wrapped':'Geseald','in bulk':'Los verpakt','clean cut':'Schoonsnijden',
  'window':'Venster','no window':'Zonder venster','with window':'Met venster','without window':'Zonder venster',
  'closure':'Sluiting','self seal':'Zelfklevend','peel and seal':'Striplock','gummed closure':'Gegomd',
  'product type':'Productsoort','paper weight':'Papiergewicht','paper colour':'Papierkleur','number of copies':'Oplage',
  'number of designs':'Aantal ontwerpen','number of sides':'Aantal zijden','number of pages':'Aantal pagina’s',
  'printed side':'Bedrukte zijde','finished size':'Eindformaat','folded size':'Gevouwen formaat','open size':'Open formaat',
  'finishing':'Afwerking','orientation':'Afdrukstand','printing technique':'Druktechniek','print method':'Druktechniek',
  'lamination':'Laminaat','paper stock':'Papier / materiaal','thickness':'Dikte','paper thickness':'Papierdikte',
  'sizes':'Formaten','sheets':'Vellen','packaging':'Verpakking','print colour':'Drukkleur','version':'Versie','versions':'Aantal versies',
  'standard businesscards':'Standaard visitekaartjes','deluxe businesscards':'Luxe visitekaartjes',
  'compliment cards':'Complimentkaartjes','complimentcards':'Complimentkaartjes',
  'with compliment cards':'Complimentkaartjes','with compliments cards':'Complimentkaartjes',
  'with complimentcards':'Complimentkaartjes',
  'folded greeting cards':'Gevouwen wenskaarten','flat greeting cards':'Ongevouwen wenskaarten',
  'single folded cards':'Enkelgevouwen kaarten','double folded cards':'Dubbelgevouwen kaarten',
  'paper posters':'Papieren posters','outdoor posters':'Buitenposters','indoor posters':'Binnenposters',
  'large format posters':'Grootformaatposters','blueback posters':'Blueback-posters','water resistant posters':'Watervaste posters',
  'neon posters':'Neonposters','bus shelter posters':'Abriposters','adhesive posters':'Zelfklevende posters',
  'standard flyers':'Standaardflyers','printed flyers':'Bedrukte flyers','premium flyers':'Luxe flyers',
  'notepads glued':'Gelijmde notitieblokken','notepads wire o':'Notitieblokken met Wire-O-binding',
  'envelopes with window':'Enveloppen met venster','envelopes without window':'Enveloppen zonder venster',
  'gusset envelopes':'Enveloppen met zijvouw','self adhesive envelopes':'Zelfklevende enveloppen','digitally printed envelopes':'Digitaal bedrukte enveloppen',
  'window position':'Vensterpositie','envelope closure':'Envelopsluiting','window shape':'Venstervorm','straight corners':'Rechte hoeken',
  'round corners':'Afgeronde hoeken','none selected':'Geen keuze','cutting only':'Alleen snijden',
  'half fold':'Enkele vouw','roll fold':'Wikkelvouw','accordion fold':'Zigzagvouw','cut and crease':'Snijden en rillen',
  'with business card slits':'Met visitekaartslitten','without business card slits':'Zonder visitekaartslitten'
 };
 const foldedKey=value=>value.toLocaleLowerCase('nl-NL').replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim();
 const byName=new Map(Object.entries(exact).map(([key,value])=>[foldedKey(key),value]));
 for(const [key,value] of Object.entries(dutch))byName.set(key,value);
 function localizedName(value){
  const name=typeof value==='object'?value?.nl_NL??value?.['nl-NL']??value?.nl??value?.en_GB??value?.['en-GB']??value?.en:value;
  return String(name??'').trim();
 }
 function text(value){
  const s=localizedName(value).replace(/\s+/g,' ');
  const match=byName.get(foldedKey(s));
  if(match)return match;
  return s
 .replace(/^(\d+) sheets on (\d+)gsm grey board$/,'$1 vellen op $2 g/m² grijskarton')
 .replace(/^(A[45]),?\s*(\d+)\s*mm spine with businesscard slits$/i,'$1, $2 mm rug, met visitekaartslitten')
 .replace(/^(A[45]) presentation folder (?:basic )?(\d+)\s*mm spine$/i,'$1, $2 mm rug, zonder visitekaartslitten')
 .replace(/(\d+) PMS \/ (\d+) PMS printing flap side/gi,'$1 PMS / $2 PMS op de klepzijde')
 .replace(/Full colour \/ (\d+) PMS printing flap side/gi,'Full colour / $1 PMS op de klepzijde')
 .replace(/uncoated premium white\s*\(writable\)/gi,'houtvrij ongestreken, extra wit (beschrijfbaar)')
 .replace(/offset \(uncoated\) security envelope with blue interior \(bankpost\)/gi,'Bankpost met blauwe binnendruk')
 .replace(/uncoated \(writable\)/gi,'houtvrij ongestreken (beschrijfbaar)')
 .replace(/uncoated offset natural carton/gi,'houtvrij ongestreken naturel karton')
 .replace(/offset \(writable\) natural cardboard/gi,'naturel offsetkarton (beschrijfbaar)')
 .replace(/(single|one)[ -]sided (?:coated )?SBS board/gi,'1-zijdig gestreken sulfaatkarton')
 .replace(/double[ -]sided (?:coated )?SBS board/gi,'2-zijdig gestreken sulfaatkarton')
 .replace(/recycled paper/gi,'gerecycled papier').replace(/tear-proof, waterproof/gi,'scheurvast en waterbestendig')
 .replace(/Rip-proof and water proof/gi,'scheurvast en waterbestendig').replace(/\(linen\)/gi,'(linnenpersing)')
 .replace(/Sirio metallic white/g,'Sirio metallic wit').replace(/Sirio metallic pearl/g,'Sirio metallic parelmoer').replace(/Sirio metallic gold/g,'Sirio metallic goud').replace(/Sirio metallic silver/g,'Sirio metallic zilver')
 .replace(/Bio Top 3® natural/g,'Bio Top 3® naturel').replace(/Softcover - /g,'Omslag — ')
 .replace(/(\d+)\s*gsm\s*/gi,'$1 g/m² ').replace(/\bgloss\b/gi,'gesatineerd MC').replace(/(?<!\bMC )\bsilk(?: mc)?\b/gi,'silk MC')
 .replace(/\bBusiness card /g,'Visitekaart ').replace(/\(horizontal\)/g,'(liggend)').replace(/\(vertical\)/g,'(staand)')
 .replace(/\b(?:landscape|horizontal)\b/gi,'liggend').replace(/\b(?:portrait|vertical)\b/gi,'staand').replace(/Medium square/g,'Carré M').replace(/XS square/g,'Carré XS')
 .replace(/XL Square/gi,'Carré XL').replace(/Square L/g,'Carré L').replace(/Small square/g,'Carré S')
 .replace(/Square card/g,'Vierkante kaart').replace(/Card medium/g,'Kaart middel').replace(/Card small/g,'Kaart klein')
 .replace(/CD cover/g,'Cd-omslag').replace(/Ring band/g,'Ringband').replace(/\blong\b/gi,'lang').replace(/\blarge\b/gi,'groot')
 .replace(/(\d+) creas(?:e ?lines?|elines?)/gi,'$1 rillijnen').replace(/(\d+)[ _]perforation[ _]lines?(?:[ _]block)?/gi,'$1 perforatielijnen')
 .replace(/bundle[_ ]per[_ ](\d+)/gi,'Per $1 bundelen').replace(/bundle (\d+) (no boxes|boxes)/gi,(_,n,b)=>'Per '+n+' bundelen, '+(b==='boxes'?'in dozen':'zonder dozen'))
 .replace(/bundle random (no boxes|boxes)/gi,(_,b)=>'Willekeurig bundelen, '+(b==='boxes'?'in dozen':'zonder dozen'))
 .replace(/one drillhole/gi,'1 boorgat').replace(/two drillholes/gi,'2 boorgaten').replace(/three drillholes/gi,'3 boorgaten').replace(/four drillholes/gi,'4 boorgaten')
 .replace(/(\d+(?:\.\d+)?) mm radius/gi,'Hoekradius $1 mm').replace(/Full colour/gi,'full colour')
 .replace(/\b(\d+) sheets\b/gi,'$1 vellen').replace(/\b(\d+) pages\b/gi,'$1 pagina’s')
 .replace(/\b(\d+) pieces\b/gi,'$1 stuks').replace(/\bprinted on both sides\b/gi,'tweezijdig bedrukt')
 .replace(/\bprinted on one side\b/gi,'eenzijdig bedrukt').replace(/\brounded corners\b/gi,'afgeronde hoeken')
 .replace(/\bwhite cardboard\b/gi,'wit karton').replace(/\bgrey board\b/gi,'grijskarton')
 .replace(/\bwith rounded corners\b/gi,'met afgeronde hoeken')
 .replace(/\bwith(?:out)? (?:an? )?window\b/gi,phrase=>/^without/i.test(phrase)?'zonder venster':'met venster')
 .replace(/\bwith envelopes\b/gi,'met enveloppen');}
 const additionalLabels={paper_weight:'Papiergewicht',paper_color:'Papierkleur',paper_colour:'Papierkleur',
  fold_type:'Vouwwijze',open_size:'Open formaat',folded_size:'Gevouwen formaat',orientation:'Afdrukstand',
  versions:'Aantal versies',bundling:'Bundelen',number_of_designs:'Aantal ontwerpen',closure:'Sluiting',packaging_extras:'Extra verpakking',
  printing_method:'Druktechniek',printingmethod:'Druktechniek',cover_printtype:'Bedrukking omslag',
  cover_sides:'Zijden omslag',inside_pages:'Aantal pagina’s binnenwerk',cover_pages:'Aantal pagina’s omslag'};
 const label=p=>labels[p.slug]||additionalLabels[p.slug]||text(p.title||p.slug);
 const isPaper=property=>/^(?:material|(?:cover|inner)_material|paper|(?:cover|inner)_paper)$/.test(property?.slug);
 const isPaperLabel=value=>/\p{L}/u.test(localizedName(value))&&!/^(?:[a-z]{1,5}[-_]?)?\d+$/i.test(localizedName(value))&&
  !/[<>]/.test(localizedName(value));
 const isBundling=property=>['bundle','bundling'].includes(property?.slug);
 function option(o,property){
  const raw=o.name||o.slug;
  if(isPaper(property)&&!isPaperLabel(raw)&&isPaperLabel(o.description)){
   return text(o.description);
  }
  if(isBundling(property)){
   const neutral=/^(?:no|none|without|false|0|no bundl(?:e|ing)|without bundl(?:e|ing)|not bundled|unbundled|niet bundelen|zonder bundel(?:en|ing)|geen bundel(?:en|ing)?)$/;
   if([o.slug,raw].some(value=>neutral.test(foldedKey(localizedName(value)))))return 'Niet bundelen';
  }
  if(foldedKey(String(raw))==='without'&&property?.slug!=='window')return 'Zonder';
  return text(raw);
 }
 const familyPhrases=[
  [/\bbusiness[ -]?cards?\b/i,'visitekaartjes'],[/\bgreeting[ -]?cards?\b/i,'wenskaarten'],
  [/\bpostcards?\b/i,'ansichtkaarten'],[/\bcards\b/i,'kaarten'],[/\benvelopes?\b/i,'enveloppen'],
  [/\b(?:writing[ -]?pads?|note[ -]?pads?|blocknotes)\b/i,'notitieblokken'],[/\bletterheads?\b/i,'briefpapier'],
  [/\b(?:flyers?|leaflets?)\b/i,'flyers'],[/\bfolders?\b/i,'folders'],[/\bposters?\b/i,'posters'],
  [/\b(?:brochures?|magazines)\b/i,'brochures']
 ];
 function execution(product){
  const raw=localizedName(product?.name)||localizedName(product?.title);
  const sku=foldedKey(String(product?.sku??''));
  if(!raw)return byName.get(sku)||'';
  const translated=text(raw);
  if(byName.has(foldedKey(raw)))return translated;
  const input=translated.replace(/\bfront side\b/gi,'voorzijde').replace(/\bback side\b/gi,'achterzijde')
   .replace(/\bfull[- ]bleed\b/gi,'aflopend').replace(/\bextra thick\b/gi,'extra dik')
   .replace(/\bstandard\b/gi,'standaard').replace(/\b(?:deluxe|premium|luxury)\b/gi,'luxe')
   .replace(/\b(?:folded|creased)\b/gi,word=>/^folded$/i.test(word)?'gevouwen':'gerild')
   .replace(/\bunfolded\b/gi,'ongevouwen').replace(/\bstapled\b/gi,'geniete').replace(/\bglued\b/gi,'gelijmde')
   .replace(/\blandscape\b/gi,'liggend').replace(/\bwaterproof\b/gi,'watervaste');
  for(const [phrase,replacement] of familyPhrases){
   if(phrase.test(input)){const result=input.replace(phrase,replacement);return result.charAt(0).toUpperCase()+result.slice(1);}
  }
  return byName.get(sku)||translated;
 }
 return {text,label,option,execution,isBundling,isPaper,isPaperLabel,catalogueName:localizedName};
})();
