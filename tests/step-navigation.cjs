const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync('web/step-navigation.js','utf8'),ctx);const S=vm.runInContext('StepNavigation',ctx);
const drawer={scrollTop:980,scrollLeft:12},heading={setAttribute(k,v){this[k]=v;},focus(options){this.focusOptions=options;}},form={closest:()=>drawer,scrollIntoView(){throw Error('Must scroll the drawer, not the page behind it.');}};S.top(form,heading);assert.equal(drawer.scrollTop,0);assert.equal(drawer.scrollLeft,0);assert.equal(heading.tabindex,'-1');assert.equal(heading.focusOptions.preventScroll,true);
let options;S.top({closest:()=>null,scrollIntoView:v=>options=v});assert.equal(options.block,'start');assert.equal(options.behavior,'instant');S.top(null);
console.log('PASS: next step resets the drawer scroll container, focus does not undo it, standalone page starts at the form top.');
