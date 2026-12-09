// Intake-only prototype; no account creation, mail sending or customer-number assignment.
const Prospects=(()=>{
 const fieldsConfig=[['street','Straat','text',true],['houseNumber','Huisnummer en toevoeging','text',true],['postalCode','Postcode','text',true],['city','Plaatsnaam','text',true],['phone','Telefoonnummer','tel',true],['mobile','Mobiel nummer (optioneel)','tel',false],['email','E-mailadres','email',true]];
 const fieldName=k=>'prospect'+k[0].toUpperCase()+k.slice(1);
 function fields(data={}){return `<fieldset class="wide vehicle-option"><legend>Je contact- en adresgegevens</legend><div class="form-grid">${fieldsConfig.map(([key,label,type,required])=>`<label><span class="label">${label}${required?' *':''}</span><input class="field" name="${fieldName(key)}" type="${type}" value="${esc(data[key]||'')}" ${required?'required':''}></label>`).join('')}</div></fieldset>`;}
 function read(f){return Object.fromEntries(fieldsConfig.map(([k])=>[k,String(f.get(fieldName(k))||'').trim()]));}
 function errors(name,data){const out=[];if(!String(name||'').trim())out.push('Vul je (bedrijfs)naam in.');for(const [key,label,,required] of fieldsConfig)if(required&&!data[key])out.push('Vul '+label.toLowerCase()+' in.');if(data.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))out.push('Vul een geldig e-mailadres in.');return out;}
 function summary(r){if(!r.isProspect)return '';return `<section class="box"><h3>Prospect — contactgegevens</h3><p>Nieuwe aanvraag zonder toegewezen klantnummer.</p>${r.accountRequested?'<p class="note"><strong>Account gewenst.</strong> Voorkeur vastgelegd; account nog niet aangemaakt of geactiveerd.</p>':''}<div class="kv">${[['(Bedrijfs)naam',r.client],...fieldsConfig.map(([k,label])=>[label,r.prospectContact?.[k]||'Niet ingevuld'])].map(([k,v])=>`<div><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}</div></section>`;}
 return {fields,read,errors,summary};
})();
