// Home is a single stage. Frame zero is the interactive WebGL preview;
// the following frames reuse the same assets and compositions as the proof viewer.
(function(root){
 'use strict';
 const $=id=>document.getElementById(id),fmt=n=>String(n).padStart(2,'0');
 root.LSReel=function({cover,home,icon}){
   const start=$('start'),dock=$('reelDock'),pause=$('reelPause'),track=$('reelTrack'),art=$('reelArt');
   const photos=Array.from($('lightbox').querySelectorAll('img'));
   const names=['互动影棚',...LSDelivery.list.map(p=>p.title)];
   const count=names.length,story=cover.querySelector('.reelStory');
   const control=cover.querySelector('[data-import]'),live=[control,cover.querySelector('.lightSet'),cover.querySelector('.heroHint')];
   const proof=[story,$('seePrints'),$('liveAgain'),$('shotMeta')];
   const html=document.documentElement;
   const motion=()=>html.dataset.motion==='on';
   const active=()=>!document.hidden&&!home.hidden&&!home.inert&&!start.hidden;
   const accents=['','#ffe9ce','#ace6ff','#ffbfb0','#ffcb87'];
   let frame=0,elapsed=0,last=0,raf=0,frozen=false,quiet=false,hold=0,swipe=null;
   let running=[],clock=0;
   const layers=photos.map((img,i)=>{
     const layer=document.createElement('div'),plate=img.cloneNode(false);
     layer.className='shot shot'+i;plate.alt='';plate.draggable=false;
     plate.className='shotPrint';
     layer.append(plate);art.append(layer);
     return layer
   });
   const stops=names.map((name,i)=>{
     const b=document.createElement('button'),fill=document.createElement('span');
     b.type='button';b.setAttribute('aria-label',name);b.title=fmt(i+1)+'　'+name;
     b.append(fill);b.onclick=()=>show(i);track.append(b);
     return b
   });
   const duration=()=>frame?5800:7400;
   function progress(){
     stops[frame].firstChild.style.transform='scaleX('+(motion()?Math.min(1,elapsed/duration()):1)+')'
   }
   function clearEffects(){
     for(const a of running)a.cancel();running=[];
     for(const el of layers)el.classList.remove('outgoing')
   }
   function enter(el,keys,ms,delay=0){
     const anim=el.animate(keys,{duration:ms,delay,easing:'cubic-bezier(.2,.74,.19,1)',fill:'backwards'});
     running.push(anim);return anim
   }
   function show(n,direction=Math.sign(n-frame)||1){
     const next=(n+count)%count;
     elapsed=0;last=0;swipe=null;progress();
     if(next===frame)return;
     clearEffects();
     const prev=frame;frame=next;
     cover.dataset.frame=String(frame);
     if(frame)start.style.setProperty('--accent',accents[frame]);
     else start.style.setProperty('--accent',getComputedStyle(cover).getPropertyValue('--tone'));
     live.forEach(b=>b.hidden=!!frame);proof.forEach(b=>b.hidden=!frame);
     layers.forEach((el,i)=>{
       el.classList.toggle('outgoing',motion()&&i+1===prev);
       el.classList.toggle('current',i+1===frame)
     });
     art.style.setProperty('--shift-x','0px');art.style.setProperty('--shift-y','0px');
     $('reelCount').textContent=fmt(frame+1)+' / '+fmt(count);
     $('reelTitle').textContent=names[frame];
     stops.forEach((b,i)=>{
       b.setAttribute('aria-pressed',String(i===frame));b.firstChild.style.transform='scaleX('+(i<frame?1:0)+')'
     });
     progress();
     if(frame){
       const i=frame-1,scene=LSShowcase.print(i),[code,description]=LSShowcase.prints[i];
       $('shotCode').textContent=code;
       $('shotName').textContent=names[frame];
       $('shotNote').textContent=description;
       $('shotMeta').textContent=LSScene.presets[scene.preset][0]+'　 /　'+LSDelivery.list[i].ratio.join(':')+'　 /　'+scene.width+' × '+scene.height+' px'
     }
     if(motion()){
       const offset=direction*26;
       const text=frame?Array.from(story.children):Array.from(cover.querySelectorAll('.kline,.heroWords h1,.opening p'));
       text.forEach((el,i)=>enter(el,[{opacity:0,transform:'translateY('+offset+'px)'},{opacity:1,transform:'none'}],560,65+i*68));
       enter($('reelTitle'),[{opacity:0,transform:'translateX(8px)'},{opacity:1,transform:'none'}],370);
       // Keep one complete image below the wipe even if the user changes direction mid-transition.
       if(prev){
         const lower=layers[prev-1];
         const exit=enter(lower,[{visibility:'visible',opacity:1},{visibility:'visible',opacity:frame?1:0}],frame?720:540);
         exit.onfinish=()=>lower.classList.remove('outgoing')
       }
       if(frame){
         const edge=direction>0?'polygon(108% 0,108% 0,100% 100%,100% 100%)':'polygon(0 0,0 0,-8% 100%,-8% 100%)';
         enter(layers[frame-1],[{clipPath:edge},{clipPath:'polygon(0 0,100% 0,100% 100%,0 100%)'}],710)
       }
     }
   }
   function refresh(){
     const label=frozen?'继续放映':'暂停放映';
     pause.hidden=!motion();pause.innerHTML=icon(frozen?'Play':'Pause');
     pause.title=label;pause.setAttribute('aria-label',label);
     start.classList.toggle('paused',frozen||!motion()||quiet||!active());
     if(!motion()||!active())clearEffects();
     last=0;progress();
     if(raf)cancelAnimationFrame(raf);
     raf=motion()&&!frozen&&!quiet&&active()?requestAnimationFrame(tick):0
   }
   function tick(t){
     raf=0;
     if(!motion()||frozen||quiet||!active())return;
     const waiting=swipe||t<hold||$('lsIntro')||document.querySelector('dialog[open]')||cover.querySelector('.openActions:hover,.openActions :focus-visible');
     if(!waiting&&last){
       elapsed+=Math.min(125,t-last);
       if(t-clock>32){progress();clock=t}
       if(elapsed>=duration())show(frame+1,1)
     }
     last=t;raf=requestAnimationFrame(tick)
   }
   const move=step=>show(frame+step,step);
   $('reelPrev').onclick=()=>move(-1);$('reelNext').onclick=()=>move(1);
   $('liveAgain').onclick=()=>show(0);
   pause.onclick=()=>{frozen=!frozen;refresh()};
   stops[0].setAttribute('aria-pressed','true');
   // Avoid switching away while the user is inspecting the WebGL bottle or changing a light.
   cover.addEventListener('pointermove',e=>{
     if(!motion())return;
     if(!frame){hold=performance.now()+1750;return}
     if(e.target.closest('button')||!e.isPrimary)return;
     const r=cover.getBoundingClientRect();
     art.style.setProperty('--shift-x',(e.clientX-r.left-r.width/2)*.022+'px');
     art.style.setProperty('--shift-y',(e.clientY-r.top-r.height/2)*.026+'px')
   });
   function leave(){
     swipe=null;art.style.setProperty('--shift-x','0px');art.style.setProperty('--shift-y','0px')
   }
   cover.addEventListener('pointerdown',e=>{
     if(!e.isPrimary||e.button!==0)return;
     hold=performance.now()+2000;
     if(!frame||e.target.closest('button'))return;
     swipe={id:e.pointerId,x:e.clientX,y:e.clientY};
     if(e.isTrusted&&!cover.hasPointerCapture(e.pointerId))cover.setPointerCapture(e.pointerId)
   });
   cover.addEventListener('pointerup',e=>{
     if(!swipe||e.pointerId!==swipe.id)return;
     const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;swipe=null;
     if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.4)move(dx<0?1:-1);
     else if(Math.hypot(dx,dy)<8&&e.clientX>cover.getBoundingClientRect().left+cover.clientWidth*.5)$('seePrints').click()
   });
   for(const event of ['pointerleave','pointercancel'])cover.addEventListener(event,leave);
   cover.addEventListener('lostpointercapture',e=>{if(e.target===cover&&swipe?.id===e.pointerId)leave()});
   dock.addEventListener('pointerdown',()=>{hold=0});
   const observer=new MutationObserver(refresh);
   observer.observe(home,{attributeFilter:['inert','hidden']});
   observer.observe(start,{attributeFilter:['hidden']});
   observer.observe(html,{attributeFilter:['data-motion']});
   new MutationObserver(()=>{
     if(!frame){
       start.style.setProperty('--accent',getComputedStyle(cover).getPropertyValue('--tone'));
       elapsed=0
     }
   }).observe(cover,{attributeFilter:['data-light']});
   window.addEventListener('blur',()=>{quiet=true;leave();refresh()});
   window.addEventListener('focus',()=>{quiet=false;refresh()});
   document.addEventListener('visibilitychange',refresh);
   refresh();
   return {frame:()=>frame,move,reset:()=>show(0)}
 }
})(globalThis);
