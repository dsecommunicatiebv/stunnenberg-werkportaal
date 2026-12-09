const assert=require('node:assert/strict');
const decode=s=>String(s||'').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
class FormNode{
 constructor(){this.listeners={};this.fields=[];this.error={hidden:true,innerHTML:'',focus(){}};this.heading={focus(){}};this.submit={disabled:false};}
 set innerHTML(html){this.html=html;this.fields=[];const attr=(s,k)=>decode(s.match(new RegExp('(?:^|\\s)'+k+'="([^"]*)"'))?.[1]||'');for(const m of html.matchAll(/<(input|select|textarea)\b([^>]*)(?:>([\s\S]*?)<\/\1>|>)/g)){const [,tag,attrs,contents]=m,name=attr(attrs,'name');if(!name)continue;let value=attr(attrs,'value');if(tag==='textarea')value=decode(contents);if(tag==='select'){const options=[...(contents||'').matchAll(/<option([^>]*)>(.*?)<\/option>/g)];value=attr((options.find(x=>/\bselected\b/.test(x[1]))||options[0]||[])[1]||'','value');}this.fields.push({name,value,type:attr(attrs,'type')||(tag==='select'?'select':'text'),checked:/\bchecked\b/.test(attrs),files:[],focus(){this.focused=true;}});}}
 get innerHTML(){return this.html;}
 addEventListener(n,f){this.listeners[n]=f;}
 querySelectorAll(sel){if(sel==='[name]')return this.fields;const name=sel.match(/^\[name=([^\]]+)\]:checked$/)?.[1];if(name)return this.fields.filter(x=>x.name===name&&x.checked);return [];}
 querySelector(sel){if(sel==='.iw-errors')return this.error;if(sel==='[data-iw-heading]')return this.heading;if(sel==='[type=submit]')return this.submit;const name=sel.match(/^\[name=["']?([^\]"']+)["']?\]$/)?.[1];return this.fields.find(x=>x.name===name)||null;}
 scrollIntoView(){}
 async submitForm(){return this.listeners.submit({preventDefault(){},stopPropagation(){}});}
 set(name,value){const field=this.fields.find(x=>x.name===name);assert.ok(field,'rendered '+name);if(field.type==='radio'){this.fields.filter(x=>x.name===name).forEach(x=>x.checked=x.value===value);}else if(field.type==='checkbox'){field.checked=!!value;}else field.value=String(value);this.listeners.change({target:field});}
 toggle(name,value,checked=true){const field=this.fields.find(x=>x.name===name&&x.value===value);assert.ok(field,'rendered '+name+' '+value);field.checked=checked;this.listeners.change({target:field});}
 click(dataset={},attribute=''){const b={dataset,hasAttribute:k=>k===attribute};this.listeners.click({target:{closest:()=>b}});}
}
module.exports={FormNode};
