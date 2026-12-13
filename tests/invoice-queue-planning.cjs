const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');

test('invoice tile opens when a completed planning item has no order header',async()=>{
 const click=[];
 const item={id:9,orderNumber:'726143',order:'726143-1',sourceLineId:'access:102:drij:9:orderregel:1',
  client:'Voorbeeldklant',customerNumber:3179,dept:'Studio',route:'Drukwerk',subject:'Drukwerk voorbereiden',done:true};
 let body='',focused=false,scrolled=false;
 const heading={focus(){focused=true;},scrollIntoView(){scrolled=true;}};
 const context=vm.createContext({
  db:{orders:[],orderHeaders:[],requests:[],dossiers:[],plan:[item]},view:'Overzicht',clientMode:false,
  document:{addEventListener(type,listener){if(type==='click')click.push(listener);},
   querySelector(selector){return selector==='#al-worklist-title'?heading:null;}},
  localStorage:{getItem(){return null;}},esc:value=>String(value??''),DateFields:{show:value=>value||''},
  render(){body=vm.runInContext('ActionLists.page()',context);}
 });
 for(const script of ['order-addresses','billing-setup','invoice-preparation','action-lists']){
  vm.runInContext(fs.readFileSync('web/'+script+'.js','utf8'),context,{filename:script+'.js'});
 }
 context.render();
 assert.match(body,/Gereedgemeld \/ te factureren<\/span><strong>1/);
 const button={dataset:{alStage:'invoice'},hasAttribute(){return false;}};
 for(const listener of click){
  await listener({target:{closest(selector){return selector.includes('[data-al-stage]')?button:null;}},preventDefault(){}});
 }
 assert.match(body,/id="al-worklist"/);
 assert.match(body,/Order 726143/);
 assert.match(body,/Ordergegevens aanvullen/);
 assert.match(body,/data-invoice-prepare disabled/);
 assert.equal(focused,true);
 assert.equal(scrolled,true);
});
