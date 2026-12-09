// Start each successfully opened step at the top of its actual scroll container.
const StepNavigation=(()=>{
 function top(form,heading=null){if(!form)return;const drawer=form.closest?.('.drawer');if(heading){heading.setAttribute?.('tabindex','-1');heading.focus?.({preventScroll:true});}if(drawer){drawer.scrollTop=0;drawer.scrollLeft=0;}else form.scrollIntoView?.({block:'start',behavior:'instant'});}
 return {top};
})();
