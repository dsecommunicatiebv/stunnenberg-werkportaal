// Trusted supplier routing. Other products stay on the manual route until their API mapping is verified.
export const quickSuppliers=Object.freeze(Object.fromEntries([
 ...['blocs','briefpapier','brochures','enveloppen','folders','leaflets','mappen','kaarten'].map(id=>[id,Object.freeze({supplier:'print.com',priceEnabled:true})]),
 ...['banners','behang','canvasdoek','peesdoek','rollup-banners'].map(id=>[id,Object.freeze({supplier:'probo',priceEnabled:false})])
]));
export function quickSupplier(productId){return Object.hasOwn(quickSuppliers,productId)?quickSuppliers[productId]:null;}
