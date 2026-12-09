// Supplied t_btw_percentages rows. These are explicit business choices, not country rules.
const VATCatalog=(()=>{
 const entries=[
  {id:1,rate:0,description:'0 NL',memo:'',code:'O0',text:'btw nul NL',revenueGroupId:19,notes:'',showVatNumber:true},
  {id:2,rate:9,description:'laag NL',memo:'genaaid gebonden boeken, jaarverslagen, periodieken >3x per jaar',code:'O9',text:'btw laag NL',revenueGroupId:18,notes:'',showVatNumber:true},
  {id:5,rate:0,description:'BTW verlegd (binnen EU)',memo:'binnen EU',code:'OIBI',text:'btw verlegd',revenueGroupId:16,notes:'',showVatNumber:true},
  {id:6,rate:21,description:'hoog NL',memo:'',code:'O21',text:'btw hoog NL',revenueGroupId:15,notes:'vanaf 2012',showVatNumber:true},
  {id:7,rate:0,description:'0 buiten EU',memo:'wereldwijd buiten EU',code:'OEXP',text:'btw export',revenueGroupId:17,notes:'vanaf okt 2018',showVatNumber:true}
 ];
 function find(value){if(value===null||value===undefined||String(value).trim()==='')return null;const key=String(value).trim().toUpperCase();return entries.find(r=>String(r.id)===key||r.code===key)||null;}
 function from(record){if(!record)return null;return find(record.vatId??record.btwId??record.BTWDefaultID_C)||find(record.vatCode??record.btwCode);}
 return {entries,find,from};
})();
