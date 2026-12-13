// Per-page customer working context, never an authorization boundary or stored login identity.
const CustomerContext=(()=>{
 let brand='';
 const valid=value=>typeof IntakeWizard!=='undefined'&&IntakeWizard.brandOptions.includes(value);
 return {brand:customerNumber=>Number(customerNumber)===3932&&valid(brand)?brand:'',choose(value){if(!valid(value))return false;brand=value;return true;},clear(){brand='';}};
})();
