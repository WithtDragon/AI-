// Inspect the original proof, independent of the composited UI and output canvas.
(function(root){
 'use strict';
 root.LSLoupe=function(){
   const $=id=>document.getElementById(id);
   const box=$('lightbox'),edit=$('editPrint');
   if(!box||!edit||$('proofLoupe'))return;
   const tools=document.createElement('div'),toggle=document.createElement('button');
   tools.className='proofTools';
   toggle.type='button';toggle.id='proofLoupeToggle';
   toggle.setAttribute('aria-pressed','true');
   toggle.setAttribute('aria-label','两倍放大镜');
   toggle.title='放大镜 · 悬停或按住拖动查看细节。键盘聚焦样片后按 W A S D 移动';
   toggle.innerHTML='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></svg>2×';
   edit.before(tools);tools.append(edit,toggle);
   const lens=document.createElement('canvas'),spot=document.createElement('div');
   lens.id='proofLoupe';spot.id='proofSpot';lens.hidden=spot.hidden=true;
   for(const el of [lens,spot]){el.setAttribute('aria-hidden','true');box.append(el)}
   const g=lens.getContext('2d');
   let point=null,touch=null,raf=0,keyboard=false,enabled=true;
   const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
   const current=()=>box.querySelector('img[aria-hidden="false"]');
   box.tabIndex=0;box.setAttribute('role','group');
   box.setAttribute('aria-label','样片细节，按 W A S D 移动放大镜，方向键切换样片');
   box.classList.add('canInspect');
   function hide(){
     lens.hidden=spot.hidden=true;
     box.classList.remove('inspecting')
   }
   function stop(){
     const id=touch;
     point=touch=null;keyboard=false;
     if(id!==null&&box.hasPointerCapture(id))box.releasePointerCapture(id);
     cancelAnimationFrame(raf);raf=0;hide()
   }
   function paint(){
     raf=0;
     const img=current();
     if(!enabled||!point||!img?.naturalWidth||!img.naturalHeight)return hide();
     // Object-fit: contain can leave large empty margins for tall portraits.
     const outer=box.getBoundingClientRect(),rect=img.getBoundingClientRect();
     const scale=Math.min(rect.width/img.naturalWidth,rect.height/img.naturalHeight);
     if(!scale)return stop();
     const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
     const left=rect.left+(rect.width-w)/2,top=rect.top+(rect.height-h)/2;
     const x=keyboard?point.x*w:point.x-left,y=keyboard?point.y*h:point.y-top;
     if(x<0||y<0||x>w||y>h)return hide();
     const px=left+x-outer.left,py=top+y-outer.top;
     const a=$('previousPrint').getBoundingClientRect().right-outer.left+6;
     const b=$('nextPrint').getBoundingClientRect().left-outer.left-6;
     const d=Math.round(Math.min(218,Math.max(130,outer.height*.37),w*1.5,h*1.5,b-a,outer.height-14));
     if(d<20)return hide();
     const r=d/2;
     // Lift the glass away from the fingertip. The small dot stays at the
     // source location. Neither the glass nor the dot receives pointer input.
     const offset=touch===null?0:(py>outer.height*.5?-1:1)*(r+34);
     const cx=clamp(px,a+r,b-r),cy=clamp(py+offset,r+6,outer.height-r-6);
     const size=Math.round(d*Math.min(devicePixelRatio,3));
     if(lens.width!==size){lens.width=lens.height=size;lens.style.width=lens.style.height=d+'px'}
     const src=d/2;
     const sx=clamp(x-src/2,0,w-src),sy=clamp(y-src/2,0,h-src);
     g.imageSmoothingQuality='high';
     g.drawImage(img,sx/scale,sy/scale,src/scale,src/scale,0,0,size,size);
     lens.style.transform='translate3d('+(cx-r)+'px,'+(cy-r)+'px,0)';
     spot.style.transform='translate3d('+px+'px,'+py+'px,0)';
     lens.hidden=false;spot.hidden=touch===null;
     box.classList.add('inspecting')
   }
   function request(){if(enabled&&point&&!raf)raf=requestAnimationFrame(paint)}
   function track(e){
     if(!enabled||e.isPrimary===false)return;
     if(touch!==null&&e.pointerId!==touch)return;
     if(touch===null&&(e.pointerType==='touch'||e.target.closest('button')))return stop();
     keyboard=false;point={x:e.clientX,y:e.clientY};request()
   }
   toggle.onclick=()=>{
     enabled=!enabled;stop();toggle.setAttribute('aria-pressed',String(enabled));
     box.classList.toggle('canInspect',enabled);box.tabIndex=enabled?0:-1
   };
   box.addEventListener('pointerdown',e=>{
     if(!enabled||!e.isPrimary||e.target.closest('button')||e.button!==0)return;
     if(e.pointerType!=='mouse'){
       touch=e.pointerId;
       if(!box.hasPointerCapture(touch)){
         try{box.setPointerCapture(touch)}catch(_){/* Synthetic pointer or detached view. */}
       }
     }
     track(e)
   });
   box.addEventListener('pointermove',track);
   box.addEventListener('pointerleave',()=>{if(touch===null&&!keyboard)stop()});
   for(const t of ['pointercancel','lostpointercapture','pointerup'])
     box.addEventListener(t,e=>{if(e.pointerId===touch)stop()});
   box.addEventListener('focus',()=>{
     if(enabled&&box.matches(':focus-visible')){keyboard=true;point={x:.5,y:.5};request()}
   });
   box.addEventListener('keydown',e=>{
     if(!enabled||e.target!==box||e.ctrlKey||e.altKey||e.metaKey)return;
     const delta=({a:[-1,0],d:[1,0],w:[0,-1],s:[0,1]})[e.key.toLowerCase()];
     if(!delta)return;
     e.preventDefault();if(!keyboard)point={x:.5,y:.5};
     keyboard=true;point.x=clamp(point.x+delta[0]*.055,0,1);point.y=clamp(point.y+delta[1]*.055,0,1);request()
   });
   box.addEventListener('blur',()=>{if(keyboard)stop()});
   window.addEventListener('blur',stop);
   document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
   $('prints').addEventListener('scroll',request,{passive:true});
   const pageWatcher=new MutationObserver(()=>{if($('prints').hidden||$('lobby').hidden||$('lobby').inert)stop()});
   for(const p of [$('lobby'),$('prints')])pageWatcher.observe(p,{attributes:true,attributeFilter:['hidden','inert']});
   new ResizeObserver(request).observe(box);
   new MutationObserver(()=>{hide();request()}).observe(box,{attributes:true,subtree:true,attributeFilter:['aria-hidden']});
   for(const img of box.querySelectorAll('img')){
     img.draggable=false;
     img.addEventListener('load',request);
     img.addEventListener('transitionend',request)
   }
 }
})(globalThis);
