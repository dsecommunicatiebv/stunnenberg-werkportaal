const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const events={};const c={structuredClone,document:{addEventListener(name,fn){(events[name]??=[]).push(fn)}}};vm.createContext(c);vm.runInContext(fs.readFileSync('web/calculation.js','utf8')+';globalThis.engine=Calculation;',c);const E=c.engine;
// Exact bovengrenzen, empty amounts and percentage fallback for each route.
for(const [n,w] of [[0,0],[30,15],[50,15],[100,15],[100.01,25],[250,25],[250.01,30],[25000,300],[25000.01,650],[50000,650],[50000.01,375]])assert.equal(E.orderCosts(n,'Belettering'),w);
for(const [n,w] of [[30,0],[30.01,15],[100,15],[100.01,20],[1000,46],[25000.01,475],[50000,475],[60000,450]])assert.equal(E.orderCosts(n,'Drukwerk'),w);
for(const [n,w] of [[0,1],[69.9,1],[70,1.03],[85,1.07],[95,1.12],[105,1.18],[998,1.18]])assert.equal(E.factor(n),w);assert.throws(()=>E.factor(999));
const make=()=>({lines:[{tariff:'amount',qty:2,rate:100},{tariff:1,qty:2,rate:0}],orderCosts:true,dynamic:false,days:1,planned:{STUDIO:0,PRODUCTIE:0,MONTAGE:0},final:''});
let d=make(),r=E.calculate(d,'Belettering');assert.equal(r.base,390);assert.equal(r.costs,30);assert.equal(r.final,420);
d.dynamic=true;d.planned.STUDIO=4;r=E.calculate(d,'Belettering');assert.equal(r.loads[0].available,6.8);assert.equal(r.loads[0].added,2);assert.equal(r.loads[0].pct,88.2);assert.equal(r.surcharge,13.3);assert.equal(r.advice,433.3);
d.final=499;r=E.calculate(d,'Belettering');assert.equal(r.final,499);d.lines[0].qty=3;assert.equal(E.calculate(d,'Belettering').final,499);
d.lines.push({tariff:32,qty:1,rate:0});r=E.calculate(d,'Belettering');assert.equal(r.loads.find(l=>l.code==='PRODUCTIE').added,1);assert.ok(!r.errors.some(e=>/Frezen|FREES/.test(e)));assert.equal(E.tariffs.find(t=>t[0]===32)[3],'PRODUCTIE');
d=make();d.dynamic=true;d.planned.STUDIO='';assert.throws(()=>E.calculate(d,'Belettering'),/openstaande uren/);
d=make();d.lines.push({tariff:13,qty:1,rate:0});d.dynamic=true;assert.match(E.calculate(d,'Belettering').errors.join(),/Ontwerp/);assert.match(E.calculate(d,'Drukwerk').errors.join(),/drukwerk/);
d=make();d.lines[0].rate=-1;assert.throws(()=>E.calculate(d,'Belettering'));
console.log('PASS: both order-cost tiers, exact boundaries, capacity factors, hours/tariffs, independent final price, missing mappings, incomplete input and negative values.');

for(const [id,rate] of [[18,88],[24,240],[3,80],[26,80],[7,80]]){const d=make();d.lines=[E.workPart(id)];d.lines[0].qty=2;d.orderCosts=false;assert.equal(E.calculate(d,'Belettering').base,2*rate);assert.equal(d.lines[0].tariff,String(id));}
console.log('PASS: snijden, alleen Colorado, lamineren, pellen en reizen met eigen uren en tarieven.');

assert.equal(E.quick.includes(17),false);assert.throws(()=>E.workPart(17),/Mimaki/);const legacy=make();legacy.lines=[{tariff:17,qty:1,rate:105}];assert.throws(()=>E.calculate(legacy,'Belettering'),/Mimaki/);

const sun=E.sunDefaults(make());
assert.deepEqual(Array.from(sun.lines.slice(0,5),l=>Number(l.tariff)),[1,2,18,26,9]);
assert.equal(sun.lines.length,6); // Existing opmaak reused, amount line retained.
sun.lines[0].qty=.25;sun.lines[1].qty=.25;sun.lines[2].qty=.5;sun.lines[3].qty=.5;sun.lines[4].qty=1;sun.lines[5].qty=0;
assert.equal(E.calculate(sun,'Belettering').base,216.5);
const second=E.sunDefaults(sun);assert.equal(second.lines.length,sun.lines.length);assert.equal(second.lines[0].qty,.25);assert.equal(second.lines[4].qty,1);
assert.equal(make().lines.length,2);
const custom=make();custom.lines[1].description='Klant-specifieke opmaak';custom.lines[1].qty=3;custom.final=999;
const preserved=E.sunDefaults(custom);assert.equal(preserved.lines[0].description,'Klant-specifieke opmaak');assert.equal(preserved.lines[0].qty,3);assert.equal(preserved.final,999);
console.log('PASS: five zonwering defaults in requested order, preserved hours/descriptions/final price, no duplication and time-to-price calculation.');

for(const text of ['0,4','0.4',' 0,4 ']){const d=make();d.lines=[{tariff:1,qty:text,rate:95}];d.orderCosts=false;assert.equal(E.calculate(d,'Belettering').base,38);}
assert.equal(E.decimalText(.4),'0,4');assert.equal(E.decimalText('0.25'),'0,25');
for(const text of ['','abc','1,2,3','1.2.3','-0,4','1.000,4'])assert.ok(Number.isNaN(E.decimal(text)));
const fresh=E.sunDefaults(E.defaults({type:'zonwering',route:'Belettering'}));assert.equal(fresh.lines[1].qty,.25);assert.equal(fresh.lines[3].autoFrom,'sun-default-snijden');
const manual=E.sunDefaults({...fresh,lines:fresh.lines.map(l=>l.source==='sun-default-prepress'?{...l,qty:0}:l)});assert.equal(manual.lines[1].qty,0);
const overrides=make();overrides.final='499,50';assert.equal(E.calculate(overrides,'Belettering').final,499.5);
console.log('PASS: comma/point input, Dutch display, invalid values rejected, 0.25-hour prepress on first entry, existing zero preserved.');

E.update=()=>{};
const pelRow={dataset:{source:'sun-default-pellen',autoFrom:'sun-default-snijden'}};
const snijRow={dataset:{source:'sun-default-snijden'}};
const pelInput={dataset:{part:'qty'},value:'0',closest:s=>s==='#calc-form'?form:s==='[data-line]'?pelRow:null};
const form={querySelector:()=>pelRow.dataset.autoFrom?pelInput:null};
const snijInput={dataset:{part:'qty'},value:'0,4',closest:s=>s==='#calc-form'?form:s==='[data-line]'?snijRow:null};
for(const fn of events.input)fn({target:snijInput});assert.equal(pelInput.value,'0,4');
pelInput.value='0,7';for(const fn of events.input)fn({target:pelInput});assert.equal(pelRow.dataset.autoFrom,'');
snijInput.value='1,2';for(const fn of events.input)fn({target:snijInput});assert.equal(pelInput.value,'0,7');
c.esc=String;c.money=n=>String(n);
assert.match(E.row(fresh.lines[1],1),/type="text" inputmode="decimal"/);assert.match(E.row(fresh.lines[1],1),/value="0,25"/);
console.log('PASS: first-entry pellen follows snijden, manual override stops synchronization, rendered fields accept comma text.');

const oldDefaults={...E.defaults({type:'zonwering',route:'Belettering'}),lines:[1,2,18,26,9].map((id,i)=>({...E.workPart(id),qty:0,source:['sun-default-dtp','sun-default-prepress','sun-default-snijden','sun-default-pellen','sun-default-werkplaats'][i]}))};
oldDefaults.lines[2].qty='0,4';
const upgraded=E.sunDefaults(oldDefaults);assert.equal(upgraded.lines[1].qty,.25);assert.equal(upgraded.lines[3].qty,'0,4');assert.equal(upgraded.lines[3].autoFrom,'sun-default-snijden');assert.equal(upgraded.lines.length,5);
assert.equal(oldDefaults.lines[1].qty,0);
upgraded.lines[1].qty=0;upgraded.lines[1].qtyEdited=true;
upgraded.lines[3].qty='0,7';upgraded.lines[3].qtyEdited=true;delete upgraded.lines[3].autoFrom;
const savedAgain=E.sunDefaults(JSON.parse(JSON.stringify(upgraded)));assert.equal(savedAgain.lines[1].qty,0);assert.equal(savedAgain.lines[3].qty,'0,7');assert.equal(savedAgain.lines[3].autoFrom,undefined);
const protectedLegacy=structuredClone(oldDefaults);protectedLegacy.lines[1].qty=.5;protectedLegacy.lines[3].qty=.75;const keepLegacy=E.sunDefaults(protectedLegacy);assert.equal(keepLegacy.lines[1].qty,.5);assert.equal(keepLegacy.lines[3].qty,.75);
assert.equal(pelRow.dataset.qtyEdited,'true');
console.log('PASS: existing legacy zero rows upgrade to 0.25 prepress and linked pellen, manual/nonzero values survive reopen.');

const rowNodes=savedAgain.lines.map(l=>({dataset:{source:l.source,autoFrom:l.autoFrom||'',qtyEdited:l.qtyEdited?'true':'false',defaultVersion:String(l.defaultVersion)},querySelectorAll:()=>['description','tariff','qty','rate'].map(k=>({dataset:{part:k},value:String(l[k])}))}));
const controls={branch:{value:'Zonwering bedrukken'},orderCosts:{checked:true},dynamic:{checked:false},days:{value:'10'},planned_STUDIO:{value:''},planned_PRODUCTIE:{value:''},planned_MONTAGE:{value:''},final:{value:''},reviewed:{checked:false}};
const roundTrip=E.read({elements:{namedItem:n=>controls[n]},querySelectorAll:()=>rowNodes});
const reopened=E.sunDefaults(roundTrip);assert.equal(reopened.lines[1].qty,'0');assert.equal(reopened.lines[1].qtyEdited,true);assert.equal(reopened.lines[3].qty,'0,7');assert.equal(reopened.lines[3].autoFrom,undefined);
console.log('PASS: manual defaults and disabled auto-link survive actual form reading and reopening.');
