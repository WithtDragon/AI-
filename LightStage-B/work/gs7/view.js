'use strict';
const $=id=>document.getElementById(id);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), turn=a=>(a%360+360)%360;
const state={ready:false,az:7.8,el:13.5,zoom:1,px:0,py:0,rate:1,play:false,dots:false,proof:false,index:0};
let renderer=null,ticket=null,last=0,toastTime,drag=null,previous=null;
const point=$('surface'),cv=$('model'),real=$('real'),ticks=$('ticks'),context=ticks.getContext('2d');
const state0={az:state.az,el:state.el};
const refList=CFG.refs.slice().sort((a,b)=>turn(a.az)-turn(b.az));
const signed=a=>turn(a+180)-180;
function notice(text){
  $('msg').textContent=text;$('msg').hidden=false;clearTimeout(toastTime);
  toastTime=setTimeout(()=>{$('msg').hidden=true;},2300);
}
function err(e){
  console.error(e);
  state.ready=false;state.play=false;
  $('cover').hidden=false;$('progress').hidden=true;
  $('loaderName').textContent='无法显示模型';
  $('loadText').textContent=e.message||String(e);
}
function icon(el,id){el.querySelector('use').setAttribute('href','#'+id);}
function mark(btn,on){$(btn).setAttribute('aria-pressed',String(on));}
function updateTick(){
  const W=ticks.clientWidth,H=ticks.clientHeight,k=Math.min(window.devicePixelRatio||1,3);
  const tw=Math.round(W*k),th=Math.round(H*k);
  if(ticks.width!==tw||ticks.height!==th){ticks.width=tw;ticks.height=th;}
  let g=context;
  g.setTransform(k,0,0,k,0,0);g.clearRect(0,0,W,H);
  const margin=Math.min(21,W*.08),span=W-2*margin,pos=margin+span*turn(state.az)/360;
  let y=Math.round(H*.46);
  g.textAlign='center';g.font='12px "Cascadia Mono",Consolas,monospace';g.textBaseline='middle';
  const markStep=W<560?10:5;
  for(let a=0;a<=360;a+=markStep){
    const x=margin+span*a/360,major=a%90===0,middle=a%45===0||a%30===0;
    let h=major?13:middle?9:5;
    g.fillStyle=major?'#d5e2df':middle?'#8c9999':'#566061';
    g.fillRect(Math.round(x*k)/k,y-h,1,h);
    if(major||(W>=680&&a%45===0)){
      g.fillStyle=major?'#b6c4c3':'#7b8687';g.fillText(a+'°',x,y+15);
    }
  }
  g.fillStyle='#96e3d4';
  g.fillRect(Math.round(pos*k)/k-.6,y-17,1.9,20);
  g.beginPath();g.moveTo(pos-4,y-21);g.lineTo(pos+4,y-21);g.lineTo(pos,y-16);g.fill();
  $('scrub').setAttribute('aria-valuenow',turn(state.az).toFixed(1));
}
function updateLabels(){
  let az=turn(state.az),e=state.el,angle=az*Math.PI/180;
  $('az').textContent=az.toFixed(1)+'°';$('el').textContent=e.toFixed(1)+'°';
  let x=55+44*Math.sin(angle),y=41+22*Math.cos(angle);
  $('eye').setAttribute('cx',x);$('eye').setAttribute('cy',y);
  $('sight').setAttribute('d','M55 41 L'+x+' '+y);
  $('percent').textContent=Math.round(100*state.zoom)+'%';
  if(!state.proof){
    updateTick();
    $('sparse').hidden=CFG.knots.some(([a,b])=>(signed(a-az)**2+.64*(b-e)**2)<85);
  }
}
function updateProof(){
  const rec=refList[state.index];
  const source=rec.id<2000?'椅子转动':'补充视频';
  const j=rec.id%2000;
  $('choices').value=String(state.index);
  $('frameCount').textContent=String(state.index+1).padStart(2,'0')+' / '+refList.length;
  $('frameInfo').textContent=source+'　·　源帧号 '+j+' 　·　俯角 '+rec.el.toFixed(1)+'°　·　拖动同步平移';
  real.src='data:image/png;base64,'+$('proof'+rec.id).textContent;
  real.alt=source+'，源帧号 '+j;
  real.style.width=cv.style.width=rec.w+'px';real.style.height=cv.style.height=rec.h+'px';
  previous=null;
}
function frame(now){
  ticket=null;
  if(!state.ready)return;
  if(state.play&&!state.proof&&last){
    state.az=turn(state.az+Math.min(90,now-last)*.012*state.rate);
  }
  last=now;
  const W=point.clientWidth,H=point.clientHeight;
  if(!W||!H)return;
  try{
    if(state.proof){
      let r=refList[state.index];
      if(previous!==r){
        renderer.paint(r,r.w,r.h,false,true,1);
        previous=r;
      }
      let scale=Math.min((W/2-24)/r.w,(H-(W<=680?128:44))/r.h)*state.zoom;
      let x=(W/2-r.w*scale)/2+state.px,y=(H-r.h*scale)/2+state.py-(W<=680?10:0);
      let tr='translate('+x+'px,'+y+'px) scale('+scale+')';
      real.style.transform=cv.style.transform=tr;
    }else{
      let aa=Math.min(2.5,Math.max(window.devicePixelRatio||1,1.22),4096/W,2760/H);
      let w=Math.round(W*aa),h=Math.round(H*aa);
      let z=state.zoom*Math.min(1,W/(H*.28));
      const c=orbitCamera(state.az,state.el,w,h,z,state.px*aa,state.py*aa);
      renderer.paint(c,w,h,state.dots,false,aa);
    }
    updateLabels();
    if(state.play)schedule();
  }catch(e){err(e);}
}
function schedule(){if(state.ready&&!ticket)ticket=requestAnimationFrame(frame);}
function setPlay(yes){
  state.play=yes&&!state.proof;last=0;
  icon($('play'),state.play?'pause':'triangle');
  $('play').setAttribute('aria-label',state.play?'暂停环绕':'自动环绕');
  $('play').title=(state.play?'暂停环绕':'自动环绕')+'，空格';
  $('toggleLabel').textContent=state.play?'暂停环绕':'自动环绕';schedule();
}
function toggleDots(){
  if(state.proof)return;
  state.dots=!state.dots;
  mark('points',state.dots);$('kind').textContent=state.dots?'高斯中心 · 1/5':'3DGS';
  $('count').textContent='　·　'+(state.dots?Math.ceil(CFG.N/5):CFG.N).toLocaleString('en-US')+' 点';
  notice(state.dots?'每五个高斯显示一个中心，便于检查结构':'已切回高斯渲染');
  schedule();
}
function fit(){state.zoom=1;state.px=0;state.py=0;schedule();}
function reset(){
  setPlay(false);fit();
  if(!state.proof){
    state.az=state0.az;state.el=state0.el;
    if(state.dots)toggleDots();
  }
  schedule();
}
function mode(proof){
  if(state.proof===proof)return;
  setPlay(false);
  state.proof=proof;
  $('stage').classList.toggle('proof',proof);
  for(let id of ['subject','hud','hint','ring','settings','transport','scrub'])$(id).hidden=proof;
  for(let id of ['proofHead','proofbar','leftClip','real'])$(id).hidden=!proof;
  mark('free',!proof);mark('match',proof);
  fit();previous=null;
  if(proof){
    let diff=1e6;
    refList.forEach((rec,i)=>{
      let d=Math.abs(signed(rec.az-state.az))+.24*Math.abs(rec.el-state.el);
      if(d<diff){state.index=i;diff=d;}
    });
    updateProof();
  }else{
    cv.style.width=cv.style.height='100%';cv.style.transform='none';
  }
  schedule();
}
function goIndex(i){
  state.index=((i%refList.length)+refList.length)%refList.length;
  updateProof();schedule();
}
function limitPan(){
  let w=point.clientWidth/(state.proof?2:1),h=point.clientHeight;
  state.px=clamp(state.px,-w*.46,w*.46);
  state.py=clamp(state.py,-h*.47*state.zoom,h*.47*state.zoom);
}
function zoom(mult,focus){
  let x=0,y=0;
  if(focus){
    let rect=point.getBoundingClientRect();
    x=focus.x-rect.left;y=focus.y-rect.top;
    if(state.proof){x=x%(rect.width/2)-rect.width*.25;y-=rect.height*.5;}
    else{x-=rect.width*.5;y-=rect.height*.531;}
  }
  let z=clamp(state.zoom*mult,.60,state.proof?5:3.8),m=z/state.zoom;
  state.px=x-(x-state.px)*m;state.py=y-(y-state.py)*m;
  state.zoom=z;limitPan();schedule();
}
function setAngle(a){
  setPlay(false);state.az=turn(a);schedule();
}
const ptr=new Map();
function dual(){
  let [[x,y],[j,k]]=[...ptr.values()];
  return {d:Math.max(5,Math.hypot(x-j,y-k)),x:(x+j)*.5,y:(y+k)*.5};
}
point.addEventListener('contextmenu',e=>e.preventDefault());
point.addEventListener('pointerdown',e=>{
  if(e.button>2)return;
  point.setPointerCapture(e.pointerId);
  setPlay(false);ptr.set(e.pointerId,[e.clientX,e.clientY]);
  drag={x:e.clientX,y:e.clientY,pan:state.proof||e.shiftKey||e.button!==0};
  if(ptr.size>1)drag.pinch=dual();
  point.classList.add('move');
});
point.addEventListener('pointermove',e=>{
  if(!drag||!ptr.has(e.pointerId))return;
  ptr.set(e.pointerId,[e.clientX,e.clientY]);
  if(ptr.size>1){
    let a=dual(),b=drag.pinch||a;
    state.px+=a.x-b.x;state.py+=a.y-b.y;
    zoom(a.d/b.d,a);drag.pinch=a;return;
  }
  let dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(drag.pan||e.shiftKey){
    state.px+=dx;state.py+=dy;limitPan();
  }else{
    const k=clamp(265/point.clientWidth,.20,.49);
    state.az=turn(state.az-dx*k/Math.max(1,Math.sqrt(state.zoom)));
    state.el=clamp(state.el+dy*.105,9,32);
  }
  drag.x=e.clientX;drag.y=e.clientY;schedule();
});
function release(e){
  ptr.delete(e.pointerId);
  if(!ptr.size){drag=null;point.classList.remove('move');}
  else if(ptr.size===1){
    let [x,y]=[...ptr.values()][0];drag={x,y,pan:state.proof};
  }
}
for(let ev of ['pointerup','pointercancel','lostpointercapture'])point.addEventListener(ev,release);
point.addEventListener('wheel',e=>{
  e.preventDefault();
  zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-180,180)*.0016),{x:e.clientX,y:e.clientY});
},{passive:false});
point.addEventListener('dblclick',reset);
function scrub(e){
  let r=ticks.getBoundingClientRect(),m=Math.min(21,r.width*.08);
  setAngle(359.99*clamp((e.clientX-r.left-m)/(r.width-2*m),0,1));
}
$('scrub').onpointerdown=e=>{$('scrub').setPointerCapture(e.pointerId);scrub(e);};
$('scrub').onpointermove=e=>{if($('scrub').hasPointerCapture(e.pointerId))scrub(e);};
$('ring').onclick=e=>{
  let r=$('ring').getBoundingClientRect();
  const dx=((e.clientX-r.left)/r.width-.5)*110/44,dy=((e.clientY-r.top)/r.height*83-41)/22;
  setAngle(e.detail&&Math.hypot(dx,dy)>.14?Math.atan2(dx,dy)*180/Math.PI:0);
};
$('play').onclick=()=>setPlay(!state.play);
$('rate').onclick=()=>{state.rate=state.rate===1?2:state.rate===2?.5:1;$('rate').textContent=state.rate+'×';};
$('free').onclick=()=>mode(false);$('match').onclick=()=>mode(true);
$('next').onclick=()=>goIndex(state.index+1);$('prev').onclick=()=>goIndex(state.index-1);
$('choices').onchange=()=>goIndex(Number($('choices').value));
$('zin').onclick=()=>zoom(1.22);$('zout').onclick=()=>zoom(1/1.22);
$('points').onclick=toggleDots;$('fitView').onclick=fit;$('proofFit').onclick=fit;$('reset').onclick=reset;
$('info').onclick=()=>{setPlay(false);$('guide').showModal();};
$('close').onclick=()=>$('guide').close();
$('guide').onclick=e=>{
  let b=$('guide').getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)$('guide').close();};
async function full(){
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
  catch{notice('可用浏览器的 F11 进入全屏');}
}
$('screen').onclick=full;
document.onfullscreenchange=()=>{
  let on=!!document.fullscreenElement;icon($('screen'),on?'compress':'expand');$('screen').title=on?'退出全屏 F':'全屏 F';schedule();
};
$('save').onclick=()=>{
  setPlay(false);
  const stem='LightStage_'+(state.proof?'proof_'+refList[state.index].id:Math.round(turn(state.az))+'deg'+(state.dots?'_points':''));
  requestAnimationFrame(()=>{
    cv.toBlob(b=>{
      if(!b){notice('图片导出失败');return;}
      let a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=stem+'.png';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1e4);
      notice(state.proof?'已导出同机位模型渲染':'已导出模型画面，画布外部透明');
    },'image/png');
  });
};
document.addEventListener('keydown',e=>{
  if(!state.ready||$('guide').open||e.altKey||e.ctrlKey||e.metaKey||e.target.tagName==='SELECT')return;
  if(e.code==='Space'&&e.target.tagName==='BUTTON'&&e.target.matches(':focus-visible'))return;
  let k=e.key.toLowerCase();
  switch(k){
    case ' ':if(!state.proof)setPlay(!state.play);break;
    case 'r':reset();break;
    case 'p':toggleDots();break;
    case 'f':full();break;
    case '+':case '=':zoom(1.15);break;
    case '-':zoom(1/1.15);break;
    case 'arrowleft':case 'arrowright':{
      let d=k==='arrowleft'?-1:1;
      if(state.proof)goIndex(state.index+d);else setAngle(state.az+d*(e.shiftKey?10:1));
      break;}
    case 'arrowup':case 'arrowdown':if(!state.proof){state.el=clamp(state.el+(k==='arrowup'?1:-1),9,32);schedule();}break;
    case 'home':if(!state.proof)setAngle(0);break;
    case 'end':if(!state.proof)setAngle(359.99);break;
    default:return;
  }
  e.preventDefault();
});
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();err(new Error('浏览器的图形上下文已丢失。关闭其他占用显存的程序，然后刷新页面。'));});
document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlay(false);});
new ResizeObserver(()=>{limitPan();schedule();}).observe(point);
(async()=>{
  try{
    $('count').textContent='　·　'+CFG.N.toLocaleString('en-US')+' 点';
    $('details').textContent='本地实拍的 190 mL 驱蚊花露水。用 '+CFG.train+' 帧学习 '+CFG.N.toLocaleString('en-US')+' 个三维高斯的形状和方向相关颜色，另留 '+CFG.refs.length+' 帧用于外观对照。相机标定使用了两段视频中的观测。';
    $('version').textContent='LightStage 3D　/　'+CFG.steps.toLocaleString('en-US')+' 步　/　离线 WebGL 2';
    for(let [i,r] of refList.entries()){
      let src=r.id<2000?'A':'B';
      let opt=document.createElement('option'); opt.value=i;opt.textContent=src+' · '+String(r.id%2000).padStart(4,'0')+'　'+turn(r.az).toFixed(1)+'°';
      $('choices').appendChild(opt);
    }
    renderer=new FieldRenderer(cv,CFG);
    await renderer.init(p=>{$('bar').style.width=p+'%';$('loadText').textContent='正在载入 '+CFG.N.toLocaleString('en-US')+' 个高斯点　'+p+'%';});
    state.ready=true;frame(performance.now());
    if(state.ready){
      $('bar').style.width='100%';requestAnimationFrame(()=>{$('cover').hidden=true;document.body.dataset.ready='1';});
    }
  }catch(e){err(e);}
})();
