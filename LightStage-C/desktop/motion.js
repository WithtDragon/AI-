(function(root){
 'use strict';
 const $=id=>document.getElementById(id),clamp=(x,l,h)=>Math.min(h,Math.max(l,x));
 const reduce=matchMedia('(prefers-reduced-motion:reduce)');
 const flag='ls.studio.motion';
 root.LSMotion=function({cover,home,light,look,icon,reel}){
   const q=s=>cover.querySelector(s),art=q('.artwork'),lens=q('.reticle'),tip=lens.querySelector('b');
   const glass=$('amber3d'),rays=$('rays'),g=rays.getContext('2d'),toggle=$('motionSwitch');
   const stops=Array.from($('lightStops').children);
   const tones={0:'255,184,103',1:'155,220,255',3:'255,150,123'};
   let on=!reduce.matches,intro=null,anim=[],gpu=null,tried=false,frame=0,last=0,t=0;
   let hit=false,x=.71,y=.37,tx=x,ty=y,active=0,swipe=null,offscreen=false,quiet=false;
   let startTurn=0,transition=-1,flip=1,previous=look();
   try{const value=localStorage.getItem(flag);if(value!==null)on=value==='on'&&!reduce.matches}catch{}
   const visible=()=>!reel.frame()&&!home.hidden&&!home.inert&&!$('start').hidden&&!document.hidden&&!offscreen&&!document.querySelector('dialog[open]');
   const dots=Array.from({length:79},(_,i)=>[.35+.64*((i*131%179)/179),(i*179%83)/83,.35+(i*89%37)/29,i*2.94]);
   function motionPrefs(){
     document.documentElement.dataset.motion=on?'on':'off';
     toggle.innerHTML=icon(on?'Pause':'Play')+'<span>'+(on?'动效开启':'动效关闭')+'</span>';
     toggle.setAttribute('aria-pressed',String(on));
     $('repeatIntro').hidden=!on;
     q('.heroHint span').textContent=on?'移动探索 · 横滑换光':'横滑切换布光';
     if(!on){cancelIntro();startTurn=0;transition=-1;exit();active=0;last=0}
     wake()
   }
   toggle.onclick=()=>{
     on=!on;motionPrefs();
     try{localStorage.setItem(flag,on?'on':'off')}catch{}
   };
   reduce.addEventListener('change',e=>{if(e.matches){on=false;motionPrefs()}});
   function cancelIntro(){
     if(intro)intro.remove();
     intro=null;for(const a of anim)a.cancel();anim=[]
   }
   function opening(){
     if(!on||home.hidden||home.inert||$('start').hidden)return;
     reel.reset();
     cancelIntro();exit();
     const card=document.createElement('div');
     card.id='lsIntro';card.setAttribute('aria-hidden','true');
     card.style.pointerEvents='auto';card.style.cursor='pointer';
     card.innerHTML='<div class="identity"><svg viewBox="0 0 40 40"><use href="#iris"/></svg><strong>Light<em>Stage</em></strong><small>虚拟产品摄影棚</small></div><span class="skip">点击或按 Esc 跳过</span><div class="bar"></div>';
     intro=card;document.body.append(card);
     const play=(el,keys,ms,delay=0,ease='cubic-bezier(.2,.75,.2,1)')=>{
       const a=el.animate(keys,{duration:ms,delay,fill:'both',easing:ease});
       anim.push(a);return a
     };
     play(card.querySelector('svg'),[{transform:'rotate(-92deg) scale(.52)',opacity:.15},{transform:'rotate(30deg) scale(1)',opacity:1}],950);
     play(card.querySelector('strong'),[{opacity:0,transform:'translateY(14px)',letterSpacing:'.025em'},{opacity:1,transform:'none',letterSpacing:'-.065em'}],630,65);
     play(card.querySelector('small'),[{opacity:0},{opacity:1}],480,228);
     play(card.querySelector('.bar'),[{transform:'scaleX(0)'},{transform:'scaleX(1)'}],970,0,'ease-in-out');
     play(card.querySelector('.identity'),[{opacity:1},{opacity:0,transform:'scale(1.115)'}],310,790);
     // A six-bladed aperture opens from the product's optical centre.
     const bounds=art.getBoundingClientRect(),cx=bounds.left+bounds.width/2,cy=bounds.top+bounds.height/2;
     const hole=(r,a)=>{
       const points=Array.from({length:7},(_,i)=>[cx+Math.cos(i*Math.PI/3+a)*r,cy+Math.sin(i*Math.PI/3+a)*r].map(n=>n.toFixed(1)+'px').join(' '));
       return 'polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,'+points.join(',')+',0 0)'
     };
     const open=play(card,[{clipPath:hole(0,-.32)},{clipPath:hole(innerWidth*.29,-.14)},{clipPath:hole(1.32*Math.hypot(innerWidth,innerHeight),.14)}],680,910,'cubic-bezier(.5,.05,.2,1)');
     play(q('.heroWords h1 span'),[{transform:'translateY(22%)',opacity:0},{transform:'none',opacity:1}],575,1100);
     play(q('.heroWords h1 em'),[{transform:'translateY(34%)',opacity:0},{transform:'none',opacity:1}],630,1170);
     play(q('.openActions'),[{transform:'translateY(10px)',opacity:.1},{transform:'none',opacity:1}],560,1300);
     card.onpointerdown=e=>{e.preventDefault();cancelIntro()};
     open.onfinish=()=>{if(intro===card){card.remove();intro=null}};
     startTurn=t+1.12;wake()
   }
   $('repeatIntro').onclick=opening;
   document.addEventListener('keydown',e=>{
     if(intro){cancelIntro();if(e.key==='Escape'||e.key==='Enter'||e.key===' '){e.stopImmediatePropagation();e.preventDefault()}}
   },true);
   const color=(tone,a)=>'rgba('+tone+','+a+')';
   function drawAir(w,h,r,sec,swing){
     const tone=tones[cover.dataset.light]||tones[0];
     g.clearRect(0,0,w,h);
     const glow=(cx,cy,size,a)=>{
       const grad=g.createRadialGradient(cx,cy,0,cx,cy,size);
       grad.addColorStop(0,color(tone,a));grad.addColorStop(.45,color(tone,a*.29));grad.addColorStop(1,color(tone,0));
       g.fillStyle=grad;g.fillRect(cx-size,cy-size,size*2,size*2)
     };
     const X=.733*w,Y=.46*h;
     const lamp=.74+.17*Math.sin(.5*sec)+(x-.65)*.28*active;
     glow(X+.3*r*swing,Y,r*.92,.23);
     const top=lamp*w,low=(lamp-.22)*w;
     g.save();g.translate(top,-.08*h);g.transform(1,0,(low-top)/h,1,0,0);
     const lightBand=g.createLinearGradient(-.47*h,0,.47*h,0);
     for(const [u,k] of [[0,0],[.27,.03],[.46,.15],[.56,.065],[.68,.09],[1,0]])lightBand.addColorStop(u,color(tone,k));
     g.fillStyle=lightBand;g.fillRect(-.48*h,0,.96*h,h*.9);g.restore();
     // A grounded pool of light, plus the small index on the orbit of the lamp.
     g.save();g.translate(X,.838*h);g.scale(1,.106);glow(r*.12*swing,0,r*.83,.53);g.restore();
     g.lineWidth=1;g.strokeStyle=color(tone,.34);
     g.beginPath();g.ellipse(X,.838*h,r*.613,r*.056,0,-.33,Math.PI+ .33);g.stroke();
     const u=1.55+swing*.96;
     glow(X+r*.613*Math.cos(u),.838*h+r*.056*Math.sin(u),12,.88);
     g.fillStyle='#fff5dc';g.beginPath();g.arc(X+r*.613*Math.cos(u),.838*h+r*.056*Math.sin(u),2.1,0,Math.PI*2);g.fill();
     if(active>.01){
       glow(x*w,y*h,h*.41,.23*active);
       glow(x*w,y*h,43,.11*active)
     }
     for(const [dx,dy,size,p] of dots){
       const px=(dx+.014*Math.sin(sec*.53+p))*w,py=((dy+1-sec*(.011+size*.007)%1)%1)*.88*h;
       const near=active*Math.max(0,1-Math.hypot(px-x*w,py-y*h)/145);
       const opacity=(.18+.14*Math.sin(sec+p)+near*.39)*Math.min(1,py/55,(.88*h-py)/45);
       g.fillStyle=color(tone,opacity);g.beginPath();g.arc(px,py,size*(1+near),0,Math.PI*2);g.fill()
     }
   }
   function fallback(){
     gpu?.destroy();gpu=null;art.removeAttribute('data-live');glass.hidden=true;
     cover.dataset.renderer='still';
   }
   glass.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback()});
   glass.addEventListener('webglcontextrestored',()=>{tried=false;resize()});
   function resize(){
     if(!visible())return;
     const k=Math.min(devicePixelRatio,1.4,1600/cover.clientWidth);
     const H=Math.round(art.clientHeight*Math.min(1.6,devicePixelRatio)),h=Math.max(100,Math.min(700,H));
     for(const [cv,w0,h0] of [[glass,Math.round(.8*h),h],[rays,Math.round(cover.clientWidth*k),Math.round(cover.clientHeight*k)]]){
       if(cv.width!==w0)cv.width=w0;
       if(cv.height!==h0)cv.height=h0
     }
     if(!tried){
       tried=true;
       try{
         gpu=LSFlacon(glass);glass.hidden=false;art.dataset.live='1';cover.dataset.renderer='webgl';
         // CSS box reflections reuse the live GPU layer without CPU pixel readback.
         glass.style.webkitBoxReflect='below -5% linear-gradient(to top,rgba(0,0,0,.32),transparent 21%)'
       }catch(e){fallback();console.warn('Studio preview:',e.message)}
     }
     wake()
   }
   function wake(){if(!frame&&visible())frame=requestAnimationFrame(tick)}
   function tick(now){
     frame=0;if(!visible())return;
     const live=on&&!quiet;
     const dt=last?(now-last)*.001:.033;
     const busy=hit||transition>=0||startTurn>t-.9;
     if(live&&dt<(busy ? .025 : .049)){wake();return}
     last=now;
     const delta=Math.min(.09,dt),f=1-Math.exp(-delta*11);
     if(live)t+=delta;
     x+=(tx-x)*f;y+=(ty-y)*f;active+=((hit?1:0)-active)*f;
     const sec=on?t:0;
     let kick=0;
     if(transition>=0){
       const a=clamp((now-transition)/630,0,1);kick=Math.sin(a*Math.PI)*flip;
       if(a>=1)transition=-1
     }
     const roll=on&&startTurn>0 ? .52*Math.pow(1-clamp((t-startTurn+.22)/1.25,0,1),3) : 0;
     const rest=.12+.17*Math.sin(sec*.63),swing=on?(1-active)*Math.sin(sec*.5)+active*(2*x-1):-.25;
     const yaw=clamp(rest*(1-active)+(x-.59)*active*1.35+kick*.36+roll,-.67,.67);
     const W=cover.clientWidth,H=cover.clientHeight;
     g.setTransform(rays.width/W,0,0,rays.height/H,0,0);
     drawAir(W,H,art.clientHeight,sec,swing);
     if(gpu){
       try{gpu.draw({yaw,pitch:.032+(y-.5)*active*.152,lightX:swing,lightY:(.5-y)*active*2,look:+cover.dataset.light,time:sec})}
       catch(e){fallback()}
     }
     if(hit&&!lens.hidden){
       const ay=(ty*H-art.offsetTop)/art.clientHeight,ax=Math.abs(tx-.733)*W/art.clientWidth;
       const part=ay<.21?'瓶盖':ay<.32?'瓶颈':ay>.83?'瓶底':ax<.19&&ay>.41&&ay<.73?'字标':'瓶身';
       const caption=gpu?part+'　'+Math.abs(Math.round(yaw*180/Math.PI))+'°':$('lightLabel').textContent;
       if(tip.textContent!==caption)tip.textContent=caption
     }
     if(live)wake()
   }
   function exit(){
     hit=false;tx=.71;ty=.37;lens.hidden=true;swipe=null;wake()
   }
   function point(e){
     if(reel.frame())return;
     if(!e.isPrimary||e.target.closest('button')||!on){if(hit)exit();return}
     const r=cover.getBoundingClientRect(),cx=clamp(e.clientX-r.left,0,r.width),cy=clamp(e.clientY-r.top,0,r.height);
     tx=cx/r.width;ty=cy/r.height;hit=true;quiet=false;
     const isFinger=e.pointerType==='touch',over=Math.abs(tx-.733)*r.width<art.clientWidth*.44&&cy>=art.offsetTop&&cy<art.offsetTop+art.clientHeight;
     lens.hidden=!over;
     if(over){
       lens.style.transform='translate('+(cx-29)+'px,'+(cy-29)+'px)';
       tip.style.transform='translate('+(cx>r.width-162?-134:72)+'px,'+(isFinger?(cy<96?85:-54):12)+'px)'
     }
     wake()
   }
   cover.addEventListener('pointermove',e=>{
     if(e.pointerType==='touch'&&!swipe)return;
     point(e)
   });
   cover.addEventListener('pointerdown',e=>{
     if(reel.frame()||e.button!==0||!e.isPrimary||e.target.closest('button'))return;
     swipe={id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now()};
     if(e.isTrusted&&!cover.hasPointerCapture(e.pointerId))cover.setPointerCapture(e.pointerId);
     point(e)
   });
   cover.addEventListener('pointerup',e=>{
     if(!swipe||swipe.id!==e.pointerId)return;
     const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
     if(Math.abs(dx)>62&&Math.abs(dx)>Math.abs(dy)*1.6&&performance.now()-swipe.time<650)light(dx<0?1:-1);
     swipe=null;if(e.pointerType!=='mouse')exit()
   });
   for(const ev of ['pointercancel','pointerleave'])cover.addEventListener(ev,exit);
   cover.addEventListener('lostpointercapture',e=>{if(e.target===cover&&swipe?.id===e.pointerId)exit()});
   stops.forEach((b,i)=>b.onclick=()=>light(i-look()));
   function sync(){
     const n=look();
     stops.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===n)));
     if(n!==previous&&on){
       flip=(n-previous+3)%3===1?1:-1;transition=performance.now();
       $('lightLabel').animate([{opacity:.05,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:380,easing:'ease-out'})
     }
     previous=n;wake()
   }
   new MutationObserver(sync).observe(cover,{attributes:true,attributeFilter:['data-light']});
   const visibility=new MutationObserver(()=>{
     if(!visible()){cancelIntro();exit();last=0}
     else{resize();wake()}
   });
   for(const el of [home,$('start')])visibility.observe(el,{attributes:true,attributeFilter:['hidden','inert']});
   visibility.observe(cover,{attributes:true,attributeFilter:['data-frame']});
   visibility.observe(document.body,{attributes:true,attributeFilter:['open'],subtree:true});
   new ResizeObserver(resize).observe(cover);
   new IntersectionObserver(entries=>{offscreen=!entries[0].isIntersecting;if(!offscreen)resize()}).observe(cover);
   window.addEventListener('blur',()=>{quiet=true;exit()});
   window.addEventListener('focus',()=>{quiet=false;wake()});
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});
   home.addEventListener('pointermove',e=>{
     if(!on)return;
     const b=e.target.closest('.rail button,.openActions button');if(!b)return;
     const r=b.getBoundingClientRect();b.style.setProperty('--hover-x',e.clientX-r.left+'px');b.style.setProperty('--hover-y',e.clientY-r.top+'px')
   });
   for(const tray of home.querySelectorAll('.film')){
     Array.from(tray.children).forEach((b,i)=>{
       const item=LSDelivery.list[i],pic=LSShowcase.print(i);
       b.dataset.ratio=item.ratio.join(':');
       const info=document.createElement('span');info.className='takeMeta';
       info.textContent=LSScene.presets[pic.preset][0]+' · '+pic.width+' × '+pic.height;
       b.append(info);b.addEventListener('pointerdown',()=>b.classList.add('peek'));
       for(const ev of ['pointerup','pointercancel','pointerleave'])b.addEventListener(ev,()=>b.classList.remove('peek'))
     })
   }
   motionPrefs();
   // The first paint must be the intro. Reveal the laid-out lobby behind its
   // opaque backdrop, or immediately if motion is disabled. Replays use the same intro.
   try{opening()}finally{home.removeAttribute('data-starting')}
   resize();sync()
 }
})(globalThis);
