import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import {capacityRange} from '../worker/capacity.mjs';

test('availability uses five eight-hour contract days and preserves montage work windows',()=>{
 const from='2026-12-14',to='2026-12-20';
 const john={id:'J',name:'John',department:'Montage',percentage:100,roster:[0,8,8,8,8,8,0],inService:true};
 const exported=capacityRange({people:[john],adjustments:[]},from,to);
 const profile=exported.profiles[0];
 assert.deepEqual(profile.contractRoster,[0,8,8,8,8,8,0]);
 const monday=exported.days[from].Montage.people[0];
 assert.equal(monday.base,7.75);
 assert.equal(monday.contractBase,8);
 assert.deepEqual([monday.workWindow.start,monday.workWindow.end],['08:15','17:00']);

 const ctx=vm.createContext({
  Date,Intl,document:{addEventListener(){}},
  PlanningCapacity:{day:(department,date)=>exported.days[date]?.[department]}
 });
 vm.runInContext(readFileSync('web/date-fields.js','utf8'),ctx);
 vm.runInContext(readFileSync('web/availability.js','utf8'),ctx);
 const availability=vm.runInContext('Availability',ctx);
 const days=Object.keys(exported.days);
 for(const date of days.slice(0,5)){
  assert.equal(availability.capacity(profile,date).base,8);
  assert.equal(availability.capacity(profile,date).available,8);
 }
 assert.equal(days.reduce((hours,date)=>hours+availability.capacity(profile,date).available,0),40);
 const adjusted=capacityRange({people:[john],adjustments:[{id:'1',date:from,department:'Montage',personId:'J',hours:-2,kind:'vrij'}]},from,to);
 exported.days=adjusted.days;
 assert.equal(availability.capacity(profile,from).available,6);
 assert.equal(exported.days[from].Montage.people[0].available,5.75);
});
