const ProjectFleets=(()=>{
 const root='• Wagenparken';
 const customers={
  'Bliq Mobility':['Orona','Peterson - TLR','A&D Post','Belfor','Tums - Censo','Control Union','Elite - van Noort',
   'Home made By','ICT Conceet','Lagaay','Lantmannen','Lifecheck - Robidusgroep','MES Liften','Q-park',
   'RIG Rail Innovation Group','Rollepaal','Solarge','Stadgenoot','TM Techniek','Tools 2 Grow'],
  'van Leer Mobility':['Hommerson','Basic Arbodiensten','Impact Personeel']
 };
 const includes=(manager,customer)=>Object.hasOwn(customers,manager)&&customers[manager].includes(customer);
 const nameKey=value=>String(value??'').toLocaleLowerCase('nl-NL').normalize('NFD').replace(/\p{M}/gu,'')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+(?:b ?v|n ?v|v ?o ?f|b ?v ?b ?a|b ?a)$/,'');
 function managerKey(value){
  const key=nameKey(value);
  return key==='bliq'||key==='van leer'?key+' mobility':key;
 }
 function customerKey(value){
  const key=nameKey(value);
  if(key==='ict concept')return 'ict conceet';
  if(key==='lifecheck robidusgroup')return 'lifecheck robidusgroep';
  return key;
 }
 function orderScope(client){
  const key=customerKey(client);
  if(!key)return {};
  return Object.fromEntries(Object.entries(customers).flatMap(([manager,names])=>{
   const matches=managerKey(manager)===managerKey(client)?names:names.filter(name=>
    customerKey(name)===key||name.split(' - ').some(part=>customerKey(part)===key));
   return matches.length?[[manager,matches]]:[];
  }));
 }
 let settings=[];
 const sameCustomer=(key,label)=>customerKey(label)===key||label.split(' - ').some(part=>customerKey(part)===key);
 function effectiveScope(client,number){
  const owners=Object.keys(customers).filter(name=>managerKey(name)===managerKey(client));
  if(owners.length)return Object.fromEntries(owners.map(manager=>{
   const base=customers[manager].filter(label=>!settings.some(row=>sameCustomer(customerKey(row.relationName),label)||
    managerKey(row.manager)===managerKey(manager)&&customerKey(row.folder)===customerKey(label)));
   const added=settings.filter(row=>row.enabled&&managerKey(row.manager)===managerKey(manager)).map(row=>row.folder);
   return [manager,[...new Set([...base,...added])]];
  }).filter(([,names])=>names.length));
  const relation=settings.find(row=>Number(row.number)===Number(number));
  return relation?(relation.enabled?{[relation.manager]:[relation.folder]}:{}):orderScope(client);
 }
 const allowsOrder=(client,manager,customer,number)=>Object.entries(effectiveScope(client,number)).some(([name,customers])=>
  managerKey(name)===managerKey(manager)&&customers.some(label=>customerKey(label)===customerKey(customer)));
 return {root,customers,includes,managerKey,customerKey,orderScope,effectiveScope,allowsOrder,setSettings:rows=>{settings=rows;}};
})();
if(typeof module!=='undefined')module.exports=ProjectFleets;
