const ProjectFleets=(()=>{
 const root='• Wagenparken';
 const customers={
  'Bliq Mobility':['Orona','Peterson - TLR','A&D Post','Belfor','Tums - Censo','Control Union','Elite - van Noort',
   'Home made By','ICT Conceet','Lagaay','Lantmannen','Lifecheck - Robidusgroep','MES Liften','Q-park',
   'RIG Rail Innovation Group','Rollepaal','Solarge','Stadgenoot','TM Techniek','Tools 2 Grow'],
  'van Leer Mobility':['Hommerson','Basic Arbodiensten','Impact Personeel']
 };
 const includes=(manager,customer)=>Object.hasOwn(customers,manager)&&customers[manager].includes(customer);
 return {root,customers,includes};
})();
if(typeof module!=='undefined')module.exports=ProjectFleets;
