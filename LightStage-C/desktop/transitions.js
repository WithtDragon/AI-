(function(root){
 'use strict';
 root.LSPageMotion=function(home){
   const nav=home.querySelector('.rail .views'),prints=home.querySelector('#prints');
   const title=home.querySelector('#proofTitle'),reduce=matchMedia('(prefers-reduced-motion:reduce)');
   const details=prints.querySelectorAll('#proofIndex,#proofTitle,#proofNote,.proofInfo dl');
   let active=false,last='',running=[];

   function align(){
     let current=nav.querySelector('[aria-current="page"]');
     if(current?.closest('#examplesList[hidden]'))current=nav.querySelector('#examplesToggle');
     if(!current||!current.offsetHeight)return;
     nav.style.setProperty('--page-center',current.offsetTop+current.offsetHeight/2+'px')
   }
   function update(){
     align();
     const visible=!home.hidden&&!home.inert&&!prints.hidden;
     const entering=visible&&!active,changed=last!==title.textContent;
     active=visible;last=title.textContent;
     const allowed=visible&&!reduce.matches&&document.documentElement.dataset.motion==='on';
     if(allowed&&!entering&&!changed)return;
     // Replace, never queue, detail transitions on wheel or rapid arrow-key input.
     running.forEach(a=>a.cancel());running=[];
     if(!allowed)return;
     details.forEach((el,i)=>{
       running.push(el.animate([
         {opacity:entering ? .15 : .54,transform:'translateY('+(entering?11:6)+'px)'},
         {opacity:1,transform:'translateY(0)'}
       ],{duration:entering?360:245,delay:i*(entering?39:19),fill:'backwards',easing:'cubic-bezier(.17,.8,.25,1)'}))
     })
   }
   const observer=new MutationObserver(update);
   observer.observe(nav,{subtree:true,attributeFilter:['aria-current','hidden']});
   observer.observe(home,{attributeFilter:['hidden','inert']});
   observer.observe(prints,{attributeFilter:['hidden']});
   observer.observe(title,{childList:true});
   observer.observe(document.documentElement,{attributeFilter:['data-motion']});
   reduce.addEventListener('change',update);
   new ResizeObserver(align).observe(nav);
   update()
 }
})(globalThis);
