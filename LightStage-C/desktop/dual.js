// The set has its own navigation camera. Only rig edits change the photograph.
(function(root){
 'use strict';
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const signed=a=>((Math.round(a)+540)%360+360)%360-180;
 const angles=['light','fillAngle','rimAngle','view'],heights=['elevation','fillHeight','rimHeight','pitch'];
 const powers=['power','fill','rim','zoom'],labels=['主光','补光','轮廓光','相机'];
 const defaultOrbit=()=>({yaw:21,pitch:23,zoom:.96});
 const ease=t=>1-(1-clamp(t,0,1))**3;
 const prefersStatic=matchMedia('(prefers-reduced-motion: reduce)');
 const svg='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">';
 const icons=[
   '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M12 4v16"/>',
   '<path d="M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10"/>',
   '<path d="M4 7h3l2-3h6l2 3h3a2 2 0 012 2v9a2 2 0 01-2 2H4a2 2 0 01-2-2V9a2 2 0 012-2Z"/><circle cx="12" cy="13" r="4"/>'
 ].map(v=>svg+v+'</svg>');
 // Find the closest clear spot for each handle, even with a narrow divider
 // or when two lights are on the same bearing. Never move the actual rig.
 function placePins(picture,w,h){
   const safe=picture.subject,used=[],margin=w<390?15:17;
   const top=44;
   const near=(x,y)=>used.some(b=>(b.x-x)**2+(b.y-y)**2<(margin*2)**2);
   const cover=(x,y)=>safe&&x>safe.left*w-margin&&x<safe.right*w+margin&&y>safe.top*h-margin&&y<safe.bottom*h+margin;
   return picture.pins.map(p=>{
     const ox=clamp(p.x*w,margin,w-margin),oy=clamp(p.y*h,margin,h-margin);
     const clear=(x,y)=>x>=margin&&x<=w-margin&&y>=margin&&y<=h-margin&&
       (y>=top+margin||(x>112+margin&&x<w-111-margin))&&!near(x,y)&&!cover(x,y);
     let x=ox,y=oy;
     if(!clear(x,y)){
       find:for(let r=6;r<=Math.hypot(w,h);r+=6){
         const count=Math.max(12,Math.ceil(Math.PI*r/6)*2);
         for(let i=0;i<count;i++){
           const t=i*Math.PI*2/count,nx=x+r*Math.sin(t),ny=y-r*Math.cos(t);
           if(clear(nx,ny)){x=nx;y=ny;break find}
         }
       }
     }
     const point={x,y,ox,oy,line:Math.hypot(x-ox,y-oy)>margin+3&&!cover(ox,oy)};
     used.push(point);
     return point
   })
 }
 function dual({camera,bar,sample=false,read,write,select,fit,protect,notify}){
   const holder=document.createElement('div'),modes=document.createElement('div');
   holder.className='dsPair';modes.className='dsModes';holder.dataset.view='dual';
   modes.setAttribute('role','group');modes.setAttribute('aria-label','摄影棚视图');
   modes.innerHTML=['dual','set','camera'].map((key,i)=>'<button type="button" data-ds-view="'+key+'" title="'+['双视图','摄影棚','相机取景'][i]+' · 空格切换" aria-pressed="'+(!i)+'">'+icons[i]+['双视图','摄影棚','相机'][i]+'</button>').join('');
   holder.innerHTML='<div class="dsSet"><div class="dsWorld"><canvas tabindex="0" aria-label="三维摄影棚，拖动环视，滚轮缩放，方向键旋转"></canvas>'+
     '<button type="button" class="dsGuides" aria-label="显示拍摄辅助线" aria-pressed="true" title="显示或隐藏轨道和光束 · 仅摄影棚可见">'+svg+'<ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-32 12 12)"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4m0 12v4"/></svg></button>'+
     '<button class="dsReplay" title="重播入棚动画" aria-label="重播入棚动画">'+svg+'<path d="M8 4l12 8-12 8z"/></svg></button>'+
     '<div class="dsName">摄影棚</div><button class="dsHome" title="恢复观察视角" aria-label="恢复观察视角">'+svg+'<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/></svg></button>'+
     '<svg class="dsOrbit" preserveAspectRatio="none" viewBox="0 0 1000 1000" aria-hidden="true"><polygon vector-effect="non-scaling-stroke"/></svg>'+
     '<svg class="dsLeaders" aria-hidden="true">'+labels.map(()=>'<line/>').join('')+'</svg>'+
     labels.map((name,i)=>'<button class="dsPin" style="--dot:'+['#ffc079','#8ecaff','#c6a8ff','#e5eee9'][i]+'" data-pin="'+i+'" aria-label="'+name+'，拖动调整方位" title="'+name+' · 拖动调方位，方向键微调">'+(i<3?i+1:icons[2])+'</button>').join('')+
     '<div class="dsEntry"><span>正在布光</span><i></i><button>跳过</button></div></div>'+
     '<div class="dsRigBar"><div class="dsControl"><button class="dsPick" title="切换灯光或相机"></button><output class="dsAngle"></output>'+
     '<button class="dsMetric" hidden></button>'+
     '<label><span class="dsUnit">强度</span><input class="dsPower" type="range" min="0" max="180" step="1"><output></output></label></div>'+
     '<div class="dsLightControls" role="group" aria-label="选择灯光参数">'+
       ['强度','方位','仰角'].map((name,i)=>'<button type="button" data-lamp-axis="'+i+'">'+name+' <span></span></button>').join('')+'</div>'+
     '<div class="dsStops" role="group" aria-label="相机环绕角度" hidden>'+
       [0,30,45,60,90].map(a=>'<button data-bearing="'+a+'" title="'+(a===0?'正面':a===90?'正侧面':'斜侧 '+a+'°')+'">'+(a?a+'°':'正面')+'</button>').join('')+
       '<button class="dsFlip" title="左右换边，保持角度大小">换边</button></div></div></div>'+
     '<div class="dsDivider" role="separator" aria-label="调整双视图宽度" aria-orientation="vertical" aria-valuemin="32" aria-valuemax="70" aria-valuenow="52" tabindex="0"></div>'+
     '<div class="dsCamera"></div>';
   const q=sel=>holder.querySelector(sel),cv=q('canvas'),world=q('.dsWorld'),inputs=q('.dsPower'),separator=q('.dsDivider');
   const pins=Array.from(holder.querySelectorAll('.dsPin')),tabs=Array.from(modes.children),leaders=q('.dsLeaders').children;
   const metric=q('.dsMetric'),stops=q('.dsStops'),flip=q('.dsFlip'),presets=Array.from(stops.querySelectorAll('[data-bearing]'));
   pins[3].title='沿轨道拖动相机 · 单击选择角度 · 左右键微调 1°';
   let showZoom=false,axis=0,guides=true;
   const guideButton=q('.dsGuides'),lampControls=q('.dsLightControls');
   const lampProperty=i=>[powers,angles,heights][axis][i];
   const lockKeys=['locked','lightsLocked'],lockLabels=['机位','灯光'];
   const lockPanel=document.createElement('div');
   lockPanel.className='dsLocks';lockPanel.setAttribute('role','group');lockPanel.setAttribute('aria-label','构图保护');
   lockPanel.innerHTML=lockKeys.map((k,i)=>'<button type="button" data-protect="'+k+'">'+
     svg+'<rect x="5" y="10" width="14" height="11" rx="2"/><path class="dsLatch" d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg><span>'+lockLabels[i]+'</span></button>').join('');
   function syncLocks(state){
     for(const [i,b] of Array.from(lockPanel.children).entries()){
       const on=!!state[lockKeys[i]],label=lockLabels[i];
       if(b.getAttribute('aria-pressed')===String(on))continue;
       b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label','锁定'+label);
       b.title=(on?'解锁':'锁定')+label+(i?' · Shift + L':' · L');
       b.querySelector('.dsLatch').setAttribute('d',on?'M8 10V7a4 4 0 0 1 8 0v3':'M8 10V7a4 4 0 0 1 8 0')
     }
   }
   function toggleLock(i){
     if(!loaded||dead)return;
     const key=lockKeys[i],next=!read().state[key];
     protect(key,next);syncLocks(read().state);update();
     if(!!read().state[key]===next)notify(next?(i?'灯光已锁定 · 保留三盏灯的角度与强度':'机位已锁定 · 换方案和套图保留当前构图'):lockLabels[i]+'已解锁')
   }
   Array.from(lockPanel.children).forEach((b,i)=>b.onclick=()=>toggleLock(i));
   guideButton.onclick=()=>{
     guides=!guides;guideButton.setAttribute('aria-pressed',String(guides));update()
   };
   Array.from(lampControls.children).forEach((b,i)=>b.onclick=()=>{axis=i;update()});
   const lensAngle=a=>a===180&&inputs.value!=='-180'?180:signed(a);
   const bearingText=a=>a===0?'正面':Math.abs(a)===180?'背面':(a<0?'左':'右')+Math.abs(a)+'°';
   camera.before(holder);q('.dsCamera').append(camera);bar.prepend(modes);
   modes.after(lockPanel);
   const fitButton=sample?bar.querySelector('#fit'):document.createElement('button');
   if(!sample){
     fitButton.type='button';fitButton.className='dsFit';
     fitButton.innerHTML=svg+'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/><circle cx="12" cy="12" r="4"/></svg><span>商品居中</span>';
     bar.querySelector('[data-m=aim]').before(fitButton)
   }else fitButton.querySelector('span').textContent='商品居中';
   fitButton.title='商品居中 · C　保留拍摄角度和灯光';
   fitButton.setAttribute('aria-label','商品居中');fitButton.setAttribute('aria-keyshortcuts','C');
   function recenter(){if(entry)done();fit();update()}
   fitButton.onclick=recenter;
   let renderer=null,loaded=false,dead=false,token=0,entry=0,orbit=defaultOrbit(),drag=null,projection=null,current=0;
   let version=0,ratio=52;
   let boundaryTimer;
   function boundary(){
     holder.classList.add('dsConstrained');clearTimeout(boundaryTimer);
     boundaryTimer=setTimeout(()=>holder.classList.remove('dsConstrained'),750)
   }
   function interactive(){return !!holder.offsetWidth&&loaded&&!dead&&!document.querySelector('dialog[open]')}
   const allowed=()=>document.documentElement.dataset.motion==='on'&&!prefersStatic.matches;
   function update(){
     if(!dead&&loaded&&!token)token=requestAnimationFrame(t=>{token=0;frame(t)})
   }
   function done(){
     entry=0;holder.dataset.enter='done';holder.style.removeProperty('--reveal');update()
   }
   function fail(e){
     done();loaded=false;
     holder.dataset.failure=String(e.message||e);modes.hidden=true;holder.dataset.view='camera';
     renderer?.destroy();renderer=null;
     notify('摄影棚预览暂不可用，已切回相机。'+holder.dataset.failure)
   }
   function frame(now){
     if(!loaded||dead||!holder.offsetWidth)return;
     const {state,look}=read();
     syncLocks(state);
     if(holder.dataset.view==='camera')return;
     const w=world.clientWidth,h=world.clientHeight;
     if(w<2||h<2)return;
     const scale=Math.min(Math.max(devicePixelRatio||1,1.5),2,1560/Math.max(w,h));
     const width=Math.round(w*scale),height=Math.round(h*scale);
     if(cv.width!==width)cv.width=width;if(cv.height!==height)cv.height=height;
     let pose={...orbit,progress:1};
     if(entry){
       if(entry<0)entry=Math.max(1,now);
       const t=allowed()?clamp((now-entry)/2050,0,1):1;
       holder.style.setProperty('--reveal',String(ease((t-.34)/.66)));
       const k=1-ease(t);
       pose={yaw:orbit.yaw-36*k,pitch:orbit.pitch+13*k,zoom:orbit.zoom*(1-.25*k),progress:t};
       if(t===1)done();else update()
     }
     try{
       projection=renderer.draw(state,look,{...pose,selected:current,guides:guides&&!entry});
       if(!projection?.pins)throw Error('摄影棚数据未准备好');
       version++;holder.dataset.draw=version;
       const handles=placePins(projection,w,h);
       for(const [i,b] of pins.entries()){
         const {x,y,ox,oy,line}=handles[i],leader=leaders[i];
         leader.style.display=line?'':'none';
         if(line){
           leader.setAttribute('x1',ox);leader.setAttribute('y1',oy);
           leader.setAttribute('x2',x);leader.setAttribute('y2',y);
           leader.setAttribute('stroke',b.style.getPropertyValue('--dot'))
         }
         b.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%)';
         b.setAttribute('aria-pressed',String(i===current));
         b.classList.toggle('dsDim',!state[powers[i]]);
         b.classList.toggle('dsProtected',!!state[i===3?'locked':'lightsLocked']);
         b.style.zIndex=i===current?'3':'2'
       }
       const ring=projection.pins[current]?.ring;
       const showRing=guides&&current!==3&&ring&&drag?.type==='pin';
       q('.dsOrbit').style.display=showRing?'block':'none';
       if(showRing)q('polygon').setAttribute('points',ring.map(p=>[p.x*1000,p.y*1000].join(',')).join(' '));
       const index=current;
       q('.dsPick').textContent=(index<3?index+1+' · ':'')+labels[index]+' ▾';
       q('.dsPick').style.color=pins[index].style.getPropertyValue('--dot');
       const cameraSelected=index===3,angle=lensAngle(state.view),turning=cameraSelected&&!showZoom;
       const locked=!!state[cameraSelected?'locked':'lightsLocked'];
       // Defer height changes while a pointer is captured so the world
       // doesn't move underneath the first drag of the camera icon.
       stops.hidden=!cameraSelected;lampControls.hidden=cameraSelected;
       metric.hidden=!cameraSelected;
       metric.textContent=showZoom?'缩放':'角度';
       metric.title=showZoom?'切换到环绕角度':'切换到相机缩放';
       q('.dsAngle').hidden=true;
       q('.dsAngle').textContent=signed(state[angles[index]])+'°';
       q('.dsUnit').hidden=cameraSelected;
       const property=['强度','方位','仰角'][axis],bearing=turning||!cameraSelected&&axis===1;
       q('.dsUnit').textContent=property;
       q('.dsName').textContent=cameraSelected?'相机 · '+bearingText(angle):'摄影棚 · '+labels[index];
       if(!cameraSelected)for(const [i,b] of Array.from(lampControls.children).entries()){
         b.setAttribute('aria-pressed',String(i===axis));
         const value=state[[powers,angles,heights][i][index]];
         b.querySelector('span').textContent=(i===1?signed(value):value)+(i?'°':'%')
       }
       inputs.min=bearing?-180:cameraSelected?(sample?50:30):0;
       inputs.max=bearing?180:cameraSelected?(sample?250:state.detail?350:115):axis===2?(sample?90:85):sample?150:index===1?160:180;
       const value=state[lampProperty(index)];
       inputs.value=turning?angle:cameraSelected?state.zoom:bearing?signed(value):value;inputs.disabled=locked;
       inputs.nextElementSibling.textContent=inputs.value+(turning||!cameraSelected&&axis?'°':'%');
       inputs.setAttribute('aria-label',labels[index]+(turning?'环绕角度':cameraSelected?'缩放':property));
       inputs.setAttribute('aria-valuetext',turning?bearingText(angle):inputs.nextElementSibling.textContent);
       if(cameraSelected){
         for(const b of presets){
           b.setAttribute('aria-pressed',String(Math.abs(angle)===+b.dataset.bearing));
           b.disabled=locked
         }
         flip.disabled=locked;
         flip.title=angle===0||Math.abs(angle)===180?'切到左斜 45°':'镜像到'+bearingText(-angle)
       }
       inputs.style.setProperty('--p',(inputs.value-inputs.min)/(inputs.max-inputs.min)*100+'%')
     }catch(e){fail(e)}
   }
   function choose(i,focus=true){
     if(i<0||i>3)return;
     if(i!==current||i===3&&!focus)showZoom=false;
     current=i;if(focus)select(i);update()
   }
   function adjust(index,key,v){
     if(!Number.isFinite(v))return;
     if(read().state[index===3?'locked':'lightsLocked'])return;
     if(key==='view')v=(Math.round(v)%360+360)%360;
     else if(angles.includes(key))v=signed(v);
     else if(heights.includes(key))v=clamp(Math.round(v),index<3?0:sample?-5:-80,index<3?(sample?90:85):sample?65:80);
     write(index,key,v);update()
   }
   function mode(key){
     if(entry)done();
     holder.dataset.view=key;
     for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.dsView===key));
     tabs[0].parentElement.parentElement.dataset.viewport=key;
     update()
   }
   for(const b of tabs)b.onclick=()=>mode(b.dataset.dsView);
   function cycle(e){
     if(!interactive()||e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
     if(e.key==='Escape'&&entry){e.stopImmediatePropagation();e.preventDefault();done();return}
     if(e.repeat||e.target.closest?.('input,textarea,select,[contenteditable=true],summary'))return;
     if(!sample&&e.key?.toLowerCase()==='l'){e.preventDefault();e.stopImmediatePropagation();toggleLock(e.shiftKey?1:0);return}
     if(e.key?.toLowerCase()==='c'){e.preventDefault();e.stopImmediatePropagation();recenter();return}
     if(e.code!=='Space')return;
     if(e.target.closest('button')&&e.target.matches(':focus-visible'))return;
     e.preventDefault();e.stopImmediatePropagation();
     if(entry){done();return}
     mode(({dual:'set',set:'camera',camera:'dual'})[holder.dataset.view])
   }
   document.addEventListener('keydown',cycle,true);
   q('.dsEntry button').onclick=done;
   q('.dsPick').onclick=()=>choose((current+1)%4);
   const initialPose=()=>({...defaultOrbit(),yaw:sample?(read().state.light>0?-19:20):21});
   q('.dsHome').onclick=()=>{orbit=initialPose();done()};
   cv.ondblclick=q('.dsHome').onclick;
   cv.title='拖动环视 · 滚轮缩放 · 双击恢复棚景';
   q('.dsReplay').onclick=()=>{
     if(!allowed())return;
     entry=-1;holder.dataset.enter='playing';holder.style.setProperty('--reveal',0);
     holder.dataset.runs=String(1+Number(holder.dataset.runs||0));update()
   };
   metric.onclick=()=>{showZoom=!showZoom;update()};
   inputs.oninput=()=>adjust(current,current===3?showZoom?'zoom':'view':lampProperty(current),+inputs.value);
   function setBearing(angle){
     if(read().state.locked)return;
     showZoom=false;adjust(3,'view',angle)
   }
   for(const b of presets)b.onclick=()=>{
     const a=lensAngle(read().state.view);
     setBearing(+b.dataset.bearing*(a<0&&a!==-180?-1:1))
   };
   flip.onclick=()=>{
     const a=lensAngle(read().state.view);
     setBearing(!a||Math.abs(a)===180?-45:-a)
   };
   function movePin(i,e){
     const start=drag.start,dx=e.clientX-drag.x,dy=e.clientY-drag.y;
     const ring=drag.ring;
     if(!ring?.length){adjust(i,angles[i],start[angles[i]]+dx*.6);return}
     const w=world.clientWidth,h=world.clientHeight;
     const last=drag.angle??start[angles[i]];
     const nearest=ring.reduce((best,p,k)=>{
       // At a low viewing angle the front and back of the orbit nearly
       // coincide. Prefer a continuous drag to a jump to the opposite side.
       const turn=signed(k*360/ring.length-last);
       const diff=((p.x-drag.pin.x)*w-dx)**2+((p.y-drag.pin.y)*h-dy)**2+.018*turn*turn;
       return diff<best.diff?{diff,k}:best
     },{diff:Infinity,k:0});
     drag.angle=nearest.k*360/ring.length;
     adjust(i,angles[i],drag.angle)
   }
   function bindDrag(target,i){
     target.onpointerdown=e=>{
       if(e.button!==0||drag||!loaded)return;
       e.preventDefault();done();if(i>=0)choose(i);
       if(i===3){
         showZoom=false;
         if(read().state.locked){notify('机位已锁定，按 L 解锁后调整角度');return}
       }
       if(i>=0&&i<3&&read().state.lightsLocked){notify('灯光已锁定，按 Shift + L 解锁');return}
       const pin=projection?.pins[i];
       if(e.isTrusted)target.setPointerCapture(e.pointerId);
       drag={id:e.pointerId,type:i<0?'orbit':'pin',x:e.clientX,y:e.clientY,pin,ring:pin?.ring,start:{...read().state},original:{...orbit}};
       world.dataset.drag=drag.type
     };
     target.onpointermove=e=>{
       if(!drag||e.pointerId!==drag.id||Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3&&!drag.moved)return;
       drag.moved=true;
       if(i>=0)movePin(i,e);
       else{
         orbit.yaw=drag.original.yaw-(e.clientX-drag.x)*.42;
         orbit.pitch=clamp(drag.original.pitch+(e.clientY-drag.y)*.35,6,77);
         update()
       }
     };
     target.onpointerup=target.onpointercancel=target.onlostpointercapture=e=>{
       if(e.pointerId!==drag?.id)return;
       drag=null;delete world.dataset.drag;update()
     };
     target.onkeydown=e=>{
       if(!e.key.startsWith('Arrow'))return;
       e.preventDefault();e.stopPropagation();done();
       const flat=e.key==='ArrowLeft'||e.key==='ArrowRight',sign=e.key==='ArrowLeft'||e.key==='ArrowDown'?-1:1;
       const prop=flat?'yaw':'pitch',step=sign*(e.shiftKey?10:i===3?1:3);
       if(i<0){orbit[prop]+=step;orbit.pitch=clamp(orbit.pitch,6,77);update();return}
       choose(i);const key=(flat?angles:heights)[i];adjust(i,key,read().state[key]+step)
     };
     if(i>=0)target.onclick=e=>{if(!e.detail){if(i===3)showZoom=false;choose(i)}}
   }
   pins.forEach((b,i)=>bindDrag(b,i));bindDrag(cv,-1);
   world.addEventListener('wheel',e=>{
     if(e.ctrlKey)return;
     e.preventDefault();done();orbit.zoom=clamp(orbit.zoom*Math.exp(-clamp(e.deltaY,-180,180)*.00085),.76,1.65)
   },{passive:false});
   function split(v){
     ratio=clamp(v,32,70);holder.style.setProperty('--stageWidth',ratio+'%');
     separator.setAttribute('aria-valuenow',String(Math.round(ratio)));update()
   }
   separator.onpointerdown=e=>{if(e.button===0)separator.setPointerCapture(e.pointerId)};
   separator.onpointermove=e=>{
     if(!separator.hasPointerCapture(e.pointerId))return;
     split(100*(e.clientX-holder.getBoundingClientRect().left)/holder.clientWidth)
   };
   separator.ondblclick=()=>split(52);
   separator.onkeydown=e=>{
     if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();split(ratio+(e.key==='ArrowLeft'?-2:2))}
   };
   const observer=new ResizeObserver(update);observer.observe(world);
   function load(src,image){
     try{
       if(!renderer)renderer=LSStage3D(cv);
       renderer.load(src,image);loaded=true;delete holder.dataset.failure;modes.hidden=false;
       axis=0;choose(0,false);update()
     }catch(e){fail(e)}
   }
   function begin(){
     if(!loaded)return;
     drag=null;orbit=initialPose();split(52);mode('dual');
     entry=allowed()?-1:0;holder.dataset.enter=entry?'playing':'done';holder.style.setProperty('--reveal',entry?'0':'1');
     if(entry)holder.dataset.runs=String(1+Number(holder.dataset.runs||0));
     update()
   }
   function destroy(){
     dead=true;observer.disconnect();cancelAnimationFrame(token);clearTimeout(boundaryTimer);document.removeEventListener('keydown',cycle,true);
     renderer?.destroy()
   }
   return {load,begin,update,destroy,choose,mode,stop:done,boundary}
 }
 const rgb=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255);
 // Scaled AMBRE display geometry. The optical renderer still produces the right-hand image.
 let lettering=null;
 function bottle(s){
   const pos=[],norm=[],idx=[],colors=[],gold=[.91,.68,.34],amber=rgb(s.material.liquid),cap=rgb(s.material.cap);
   const blend=(a,b,t)=>a.map((v,i)=>v*(1-t)+b[i]*t);
   function lathe(levels,exponent){
     const seg=64,first=pos.length/3,pow=(v,e)=>Math.sign(v)*Math.pow(Math.abs(v),e);
     for(const [i,[y,w,d,c]] of levels.entries()){
       const lo=levels[Math.max(0,i-1)],hi=levels[Math.min(levels.length-1,i+1)];
       for(let n=0;n<seg;n++){
         const a=2*Math.PI*n/seg,cs=Math.cos(a),sn=Math.sin(a);
         const x=pow(cs,exponent),z=pow(sn,exponent),nx=pow(cs,2-exponent),nz=pow(sn,2-exponent);
         const ny=-((hi[1]-lo[1])*Math.abs(nx)+(hi[2]-lo[2])*Math.abs(nz))/Math.max(.001,hi[0]-lo[0]);
         const k=1/Math.hypot(nx,ny,nz);
         pos.push(w*x/1.775,y/1.775-1,d*z/1.775);norm.push(k*nx,k*ny,k*nz);
         colors.push(...blend(c,[.97,.90,.74],exponent<1?Math.pow(Math.abs(x),14)*.55:0));
         if(!i)continue;
         const u=first+i*seg+n,v=first+i*seg+(n+1)%seg;
         idx.push(u-seg,u,v,v,v-seg,u-seg)
       }
     }
   }
   const glass=[.80,.79,.72],liquid=s.parts.liquid?blend(amber,[1,.6,.09],.34):glass;
   if(s.parts.glass||s.parts.liquid)lathe([[0,.02,.01,glass],[.01,.93,.39,glass],[.09,1.04,.47,glass],
     [.20,1.05,.48,glass],[.24,1.05,.48,blend(liquid,gold,.5)],[.43,1.05,.48,liquid],[1.26,1.05,.48,blend(liquid,[.16,.04,0],.22)],
     [2.16,1.05,.48,liquid],[2.21,1.05,.48,glass],
     [2.41,1.04,.47,glass],[2.53,.94,.39,glass],[2.54,.01,.01,glass]],.20);
   if(s.parts.cap)lathe([[2.51,.32,.32,gold],[2.59,.36,.36,gold],[2.60,.31,.31,cap],[2.81,.31,.31,cap],
     [2.82,.53,.53,gold],[2.86,.53,.53,gold],[2.87,.525,.525,cap],[3.50,.525,.525,cap],[3.55,.49,.49,cap],[3.55,0,0,cap]],1);
   if(s.parts.label&&(s.parts.glass||s.parts.liquid)){
     if(!lettering){
       const c=document.createElement('canvas'),mini=document.createElement('canvas');
       LSLabel(c);mini.width=mini.height=92;
       const g=mini.getContext('2d');g.drawImage(c,0,0,92,92);lettering=g.getImageData(0,0,92,92).data
     }
     for(let y=0;y<92;y++)for(let x=0;x<92;x++){
       if(lettering[(y*92+x)*4+3]<45)continue;
       const j=pos.length/3;
       for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
         pos.push((x-46+u)*.0092,(46-y-v)*.0092-.285,.273);norm.push(0,0,1);colors.push(1,.94,.75)
       }
       idx.push(j,j+1,j+2,j,j+2,j+3)
     }
   }
   return {pos:new Float32Array(pos),norm:new Float32Array(norm),rgb:new Float32Array(colors),idx:new Uint16Array(idx),half:[1.05/1.775,1,.53/1.775]}
 }
 root.LSSampleDual=function(api){
   let last='';
   const obj=dual({camera:document.getElementById('stage'),bar:document.querySelector('#center>nav'),
     sample:true,notify:api.notify,write:api.moveRig,select:api.pickRig,fit:api.centerRig,protect:api.protectRig,
     read(){
       const s=api.scene(),[a,b,c]=s.lights,env=s.environment;
       const look=s.background?.look||['dawn','ice','ivory','dawn','gold'][s.preset];
       const state={
         light:a.azimuth,fillAngle:b.azimuth,rimAngle:c.azimuth,elevation:a.elevation,fillHeight:b.elevation,rimHeight:c.elevation,
         power:a.on?a.power:0,fill:b.on?b.power:0,rim:c.on?c.power:0,lightColors:s.lights.map(l=>rgb(l.color)),
         look,background:s.background||{id:'studio'},view:s.camera.yaw,pitch:s.camera.pitch,zoom:Math.round(s.camera.zoom*100),
         locked:s.locked,lightsLocked:s.lightsLocked,roughness:s.material.roughness*100
       };
       return {state,look:{id:look,rgb:[env.top,env.glow,env.floor].map(rgb)}}
     }
   });
   const refresh=()=>{
     const scene=api.scene(),key=JSON.stringify([scene.parts,scene.material.liquid,scene.material.cap]);
     if(last!==key){last=key;obj.load({...bottle(scene),sample:true},null)}
     obj.update()
   };
   api.syncRig(refresh,i=>obj.choose(i,false),obj.boundary);
   return {enter(){refresh();obj.begin()},leave:obj.stop}
 };
 root.LSDual=dual
})(globalThis);
