const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');

function editor(route,articles=[]){
 const row={id:'R-1',dossierId:'D-1',route,subject:'Voorbeeldorderregel',status:'calc',
  calculation:{articleBased:true,articles,orderCosts:false}};
 const submits=[],failures=[];
 let stored,modal;
 const context=vm.createContext({db:{requests:[row]},clientMode:false,structuredClone,
  document:{querySelector(){return null;},addEventListener(type,fn){if(type==='submit')submits.push(fn);}},
  esc:value=>String(value??''),money:value=>String(value),
  Dossiers:{get:()=>({title:'Opdracht'}),inactive:()=>false},
  WorkThirdParty:{lineWork:()=>route,lineWorkSelect:()=>''},FormData:class{},
  save(){stored=structuredClone(row);return true;},render(){},showModal(title,html){modal=html;},toast:message=>failures.push(message)
 });
 for(const source of ['calculation','master-data','line-articles'])vm.runInContext(fs.readFileSync(`web/${source}.js`,'utf8'),context);
 const fee=()=>stored.calculation.articles.filter(article=>article.workType==='orderkosten');
 const kind=route==='Drukwerk'?'druk:vast-bedrag':'vast-bedrag';
 const article=(id,amount,description='Artikel')=>({articleId:id,workType:kind,description,calculation:{amount}});
 function saveArticles(items){
  const form={id:'article-work-form',dataset:{id:row.id,kind},querySelector(){return null;},
   querySelectorAll(){return items.map(item=>({dataset:{lineArticleBox:item.articleId},querySelectorAll(){return [
    {name:'description',value:item.description},{name:'amount',value:String(item.calculation.amount)}
   ];}}));}};
  for(const submit of submits)submit({target:form,preventDefault(){}});
  assert.deepEqual(failures,[]);
  return stored;
 }
 return {saveArticles,article,fee,modal:()=>modal};
}

test('saving articles creates one order-cost article and writes the updated line total',()=>{
 const {saveArticles,article,fee,modal}=editor('Belettering');
 const first=article('ART-1',90),second=article('ART-2',30);
 let saved=saveArticles([first]);
 assert.equal(saved.calculationResult.base,90);
 assert.equal(saved.calculationResult.final,105);
 assert.equal(fee().length,1);
 assert.equal(fee()[0].calculation.amount,15);
 assert.match(modal(),/Orderkosten<\/td><td>Volgens de staffel<\/td>/);
 const feeId=fee()[0].articleId;
 saved=saveArticles([first,second]);
 assert.equal(saved.calculationResult.costs,25);
 assert.equal(saved.calculationResult.final,145);
 assert.equal(fee().length,1);
 assert.equal(fee()[0].articleId,feeId);
 assert.equal(fee()[0].price,25);
 saved=saveArticles([second]);
 assert.equal(saved.calculationResult.final,45);
 saved=saveArticles([]);
 assert.equal(saved.calculationResult.final,0);
 assert.equal(fee().length,0);
});

test('drukwerk uses its own tier and reuses an existing manual order-cost article',()=>{
 const legacyFee={articleId:'legacy-fee',workType:'druk:vast-bedrag',description:'Orderkosten',calculation:{amount:50}};
 const {saveArticles,article,fee}=editor('Drukwerk',[legacyFee]);
 const product=article('ART-1',30);
 let saved=saveArticles([legacyFee,product]);
 assert.equal(saved.route,'Drukwerk');
 assert.equal(saved.calculationResult.final,30);
 assert.equal(fee().length,1);
 assert.equal(fee()[0].articleId,'legacy-fee');
 assert.equal(fee()[0].price,0);
 saved=saveArticles([article('ART-1',31)]);
 assert.equal(saved.calculationResult.base,31);
 assert.equal(saved.calculationResult.final,46);
 assert.equal(fee()[0].price,15);
});
