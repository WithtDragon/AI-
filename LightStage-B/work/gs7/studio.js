"use strict";
const $=id=>document.getElementById(id),stage=$('stage'),canvas=$('viewport');
const cfg={...initial},narrow=matchMedia('(max-width:880px)'),playIcon=$('play').querySelector("use");
let renderer=null,running=false,last=0,mode="cam",frame=0,initialized=false,moved=false,lastTap=0;
let timer=0,dpr=1,measureT=0;
const mags=['key','power','size','temp','level','ior','mm','rough','density','haze','tubeX','tubeY','yaw'],checks=['ink','stem','fluid'];
const bounds={zoom:[.65,3.4],az:[0,360],elev:[1.5,39],x:[-1,1],y:[-1.7,1.7],room:[0,2]};
for(const k of mags)bounds[k]=[Number($(k).min),Number($(k).max)];
function toast(text,delay=2000){
    clearTimeout(timer);$('status').textContent=text;
    timer=setTimeout(()=>$('status').textContent='',delay);
}
function panel(on){
    document.body.classList.toggle("panelOff",!on);
    $('togglePanel').setAttribute('aria-expanded',String(on));
    $('togglePanel').setAttribute('aria-controls','panel');
}
panel(!narrow.matches);
narrow.addEventListener('change',()=>panel(!narrow.matches));
$('togglePanel').onclick=()=>panel(document.body.classList.contains('panelOff'));
$('hidePanel').onclick=()=>panel(false);
function limitPan(){
    const ax=canvas.clientWidth/Math.max(1,canvas.clientHeight);
    let xMax=Math.min(1,Math.max(.05,.43*ax+.052*cfg.zoom-.11));
    let yMax=Math.min(1.7,.406*cfg.zoom+.12);
    cfg.x=clamp(cfg.x,-xMax,xMax);
    cfg.y=clamp(cfg.y,-yMax,yMax);
}
function measure(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w<1||h<1)return;
    dpr=Math.min(Math.max(2,devicePixelRatio),Math.sqrt(5.65e6/(w*h)),5120/Math.max(w,h));
    if(initialized)renderer.resize(Math.max(1,Math.round(w*dpr)),Math.max(1,Math.round(h*dpr)));
    limitPan();request();
}
function ruler(a){
    const c=$('ruler'),d=c.getContext('2d'),w=c.clientWidth,h=c.clientHeight,v=window.devicePixelRatio||1;
    if(!w||!h)return;
    if(c.width!==Math.round(w*v)||c.height!==Math.round(h*v)){c.width=Math.round(w*v);c.height=Math.round(h*v);}
    d.setTransform(v,0,0,v,0,0);
    d.clearRect(0,0,w,h);d.font="10px Segoe UI, sans-serif";
    d.textAlign="center";
    const pad=8;
    for(let i=0;i<=360;i+=w>474?5:15){
        const x=Math.floor(pad+(w-2*pad)*i/360)+.5;
        const y=i%90===0?15:i%30===0?10:5;
        d.fillStyle=i%90===0?"#9cabac":"#495457";d.fillRect(x,7,1,y);
        if(i%90===0&&w>215){d.fillStyle="#8b999c";d.fillText(i+'°',clamp(x,13,w-14),36);}
    }
    const cur=Math.round(pad+a/360*(w-pad*2));
    d.fillStyle="#a5e8d9";d.fillRect(cur-1,6,2,w>215?18:28);
    d.beginPath();d.moveTo(cur-4,3);d.lineTo(cur+4,3);d.lineTo(cur,9);d.fill();
}
function syncView(){
    const a=wrap(cfg.az);
    $('azimuth').value=a.toFixed(1);
    $('degree').value=String(Math.round(a)%360).padStart(3,"0")+'°';
    $('heightNow').textContent=cfg.elev.toFixed(1)+'°';
    $('scaleReset').textContent=Math.round(cfg.zoom*100)+'%';
    ruler(a);
    const phi=(cfg.key-a)*DEG,dx=Math.sin(phi),dy=Math.cos(phi),
          px=56+40*dx,py=41+23*dy;
    $('lightLine').setAttribute("d",'M'+(56+13*dx)+' '+(41+9*dy)+' L'+px+' '+py);
    $('lightPoint').setAttribute("cx",px);
    $('lightPoint').setAttribute("cy",py);
    $('lightPoint').setAttribute("opacity",cfg.power>0?1:.3);
}
function num(x){return Number(x.toFixed(1)).toString()}
function sync(){
    const delta=k=>(cfg[k]>0?'+':'')+num(cfg[k]);
    let display={yaw:delta('yaw')+'°',tubeX:delta('tubeX')+'%',tubeY:delta('tubeY')+'%',key:num(cfg.key)+'°',power:Math.round(cfg.power)+'%',size:Math.round(cfg.size)+'%',temp:Math.round(cfg.temp)+' K',
        level:Math.round(100*(cfg.level-(shape.zMin+shape.baseThick))/(shape.innerZ-shape.zMin-shape.baseThick))+'%',
        ior:cfg.ior.toFixed(3),mm:cfg.mm.toFixed(2)+' mm',rough:cfg.rough.toFixed(3),density:Math.round(cfg.density)+'%',haze:Math.round(cfg.haze)+'%'};
    for(const k of mags){
        $(k).value=cfg[k];
        const range=bounds[k];$(k).style.setProperty("--level",100*(cfg[k]-range[0])/(range[1]-range[0])+"%");
        $(k+'Out').value=display[k];
        $(k).setAttribute('aria-valuetext',display[k]);
    }
    for(const k of checks)$(k).checked=cfg[k];
    $('level').disabled=$('ior').disabled=!cfg.fluid;
    $('tubeX').disabled=$('tubeY').disabled=!cfg.stem;
    $('liquidSettings').classList.toggle('off',!cfg.fluid);
    for(const b of document.querySelectorAll('[data-set]'))b.setAttribute("aria-pressed",String(Number(b.dataset.set)===cfg.room));
    syncView();
}
function paint(patch){
    if(patch){Object.assign(cfg,patch);sync();}
    else syncView();
    if(initialized)renderer.draw(cfg);
}
function tick(t){
    frame=0;
    if(running){
        if(last>0)cfg.az=wrap(cfg.az+.021*Math.min(t-last,70));
        last=t;
    }
    paint();
    if(running)request();
}
function request(){
    if(!frame)frame=requestAnimationFrame(tick);
}
function play(on){
    running=on;last=0;
    playIcon.setAttribute("href",running?"#pause":"#triangle");
    $('play').title=running?"暂停环绕（空格）":"自动环绕（空格）";
    $('play').setAttribute("aria-label",$('play').title);
    $('play').setAttribute("aria-pressed",String(on));
    request();
}
function resetView(){
    play(false);Object.assign(cfg,{az:initial.az,elev:initial.elev,zoom:1,x:0,y:0});request();
}
function choose(which){
    mode=which;play(false);canvas.classList.toggle('keyDrag',which==='key');
    for(const m of ['cam','key'])$(m+'Mode').setAttribute('aria-pressed',String(which===m));
}
$('camMode').onclick=()=>choose('cam');
$('keyMode').onclick=()=>{choose('key');toast("左右拖动画面移动主灯");};
$('restoreView').onclick=resetView;
$('resetAll').onclick=()=>{play(false);Object.assign(cfg,initial);choose('cam');sync();request();toast("相机、灯光和材质已重置")};
$('mirror').onclick=()=>{
    play(false);
    let delta=wrap(cfg.key-cfg.az+180)-180;
    if(Math.abs(Math.sin(delta*DEG))<.012)delta=-50;
    cfg.key=Math.round((wrap(cfg.az-delta+180)-180)*2)*.5;
    sync();request();
};
for(const k of mags)$(k).oninput=()=>{cfg[k]=Number($(k).value);sync();request()};
for(const k of checks)$(k).onchange=()=>{cfg[k]=$(k).checked;sync();request()};
document.querySelectorAll('[data-set]').forEach(b=>b.onclick=()=>{cfg.room=Number(b.dataset.set);sync();request()});
$('play').onclick=()=>play(!running);
$('azimuth').oninput=()=>{play(false);cfg.az=Number($('azimuth').value);request()};
function zoomTo(z,x=0,y=0){
    const dest=clamp(z,...bounds.zoom),k=dest/cfg.zoom;
    cfg.x=x-(x-cfg.x)*k;cfg.y=y-(y-cfg.y)*k;
    cfg.zoom=dest;limitPan();request();
}
$('zoomIn').onclick=()=>zoomTo(cfg.zoom*1.18);
$('zoomOut').onclick=()=>zoomTo(cfg.zoom/1.18);
$('scaleReset').onclick=()=>{cfg.x=cfg.y=0;zoomTo(1)};
canvas.addEventListener("contextmenu",e=>e.preventDefault());
canvas.addEventListener("dblclick",resetView);
canvas.addEventListener("wheel",e=>{
    e.preventDefault();
    const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left-r.width*.5)/r.height,y=(e.clientY-r.top-r.height*.5)/r.height;
    zoomTo(cfg.zoom*Math.exp(-clamp(e.deltaY*(e.deltaMode===1?.038:.00145),-.25,.25)),x,y);
},{passive:false});
const points=new Map();
let prev=null,startT=0;
function gesture(){
    let [a,b]=[...points.values()];
    if(!a)return null;
    if(!b)return {x:a.x,y:a.y,d:0};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
}
function coords(e){return {x:e.clientX,y:e.clientY}}
canvas.addEventListener("pointerdown",e=>{
    if(narrow.matches&&!document.body.classList.contains("panelOff")){panel(false);return;}
    if(e.button>2)return;
    play(false);canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId,coords(e));prev=gesture();moved=points.size>1;startT=performance.now();canvas.classList.add("moving");
});
canvas.addEventListener("pointermove",e=>{
    if(!points.has(e.pointerId)||!prev)return;
    points.set(e.pointerId,coords(e));
    const p=gesture(),dx=p.x-prev.x,dy=p.y-prev.y,r=canvas.getBoundingClientRect();
    moved=moved||Math.hypot(dx,dy)>1.2;
    if(points.size>1){
        if(prev.d>1&&p.d>1)zoomTo(cfg.zoom*p.d/prev.d,(p.x-r.left-r.width*.5)/r.height,(p.y-r.top-r.height*.5)/r.height);
        cfg.x+=dx/r.height;cfg.y+=dy/r.height;limitPan();
    }else if(e.shiftKey||e.buttons===2||e.buttons===4){
        cfg.x+=dx/r.height;cfg.y+=dy/r.height;limitPan();
    }else if(mode==='key'||e.altKey){
        cfg.key=wrap(cfg.key+dx*318/Math.max(385,r.width)+180)-180;
        sync();
    }else{
        cfg.az=wrap(cfg.az-dx*295/Math.max(440,r.width)/Math.pow(cfg.zoom,.45));
        cfg.elev=clamp(cfg.elev+dy*72/r.height,...bounds.elev);
    }
    prev=p;request();
});
function release(e){
    if(!points.has(e.pointerId))return;
    points.delete(e.pointerId);prev=gesture();
    if(!prev)canvas.classList.remove('moving');
    let now=performance.now();
    if(!prev&&e.pointerType==='touch'&&!moved&&now-startT<280&&e.type==='pointerup'){
        if(lastTap&&now-lastTap<320){resetView();lastTap=0;}else lastTap=now;
    }
}
['pointerup','pointercancel','lostpointercapture'].forEach(n=>canvas.addEventListener(n,release));
window.addEventListener("keydown",e=>{
    if($('guide').open||e.ctrlKey||e.metaKey||e.altKey||e.target instanceof HTMLInputElement)return;
    if(e.key===' '&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();play(!running);return;}
    if(e.key==='Escape'&&narrow.matches)panel(false);
    if(e.key==='Home')resetView();
    if(!e.key.startsWith("Arrow"))return;
    e.preventDefault();play(false);
    const step=e.shiftKey?.5:3;
    if(e.key==="ArrowLeft"||e.key==="ArrowRight")cfg.az=wrap(cfg.az+(e.key==="ArrowLeft"?-step:step));
    if(e.key==="ArrowUp"||e.key==="ArrowDown")cfg.elev=clamp(cfg.elev+(e.key==="ArrowUp"?step:-step),...bounds.elev);
    request();
});
document.addEventListener('visibilitychange',()=>{last=0;if(document.hidden)play(false)});
$('help').onclick=()=>{play(false);$('guide').showModal()};
$('closeHelp').onclick=()=>$('guide').close();
$('guide').onclick=e=>{if(e.target===$('guide'))$('guide').close()};
$('fullscreen').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
    catch(e){toast("当前窗口无法全屏，试试浏览器的 F11。")}
};
document.onfullscreenchange=()=>{
    $('fullscreen').querySelector("use").setAttribute("href",document.fullscreenElement?"#compress":"#expand");
    $('fullscreen').title=document.fullscreenElement?"退出全屏":"全屏查看";
};
function download(blob,name){
    if(!blob){toast("导出失败，请缩小窗口后再试。");return;}
    let a=document.createElement("a"),url=URL.createObjectURL(blob);
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
}
$('save').onclick=()=>{
    if(!initialized)return;
    play(false);paint();
    const name='LightStage-preview-'+Math.round(wrap(cfg.az))+'deg.png';
    canvas.toBlob(blob=>download(blob,name),'image/png');
};
function packState(){
    return {format:'LightStage.Spray190/1',parameters:{...cfg,az:wrap(cfg.az)},canvas:[canvas.width,canvas.height]};
}
$('saveRig').onclick=()=>{
    const packet=packState();
    download(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}),'LightStage-rig.json');
};
function applyState(obj){
    if(!obj||obj.format!=='LightStage.Spray190/1'||typeof obj.parameters!=='object'||!obj.parameters)throw Error('参数格式无效');
    let next={};
    for(const k of Object.keys(initial)){
        const v=!(k in obj.parameters)&&['mm','rough','density','haze','tubeX','tubeY','yaw'].includes(k)?initial[k]:obj.parameters[k],b=bounds[k];
        if(typeof initial[k]==='boolean'){
            if(typeof v!=='boolean')throw Error('缺少参数 '+k);
        }else if(!Number.isFinite(v)||v<b[0]||v>b[1]||(k==='room'&&!Number.isInteger(v)))throw Error("参数超出范围 "+k);
        next[k]=v;
    }
    play(false);Object.assign(cfg,next);sync();request();
}
$('restoreRig').onclick=()=>$('openRig').click();
$('openRig').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
        if(file.size>16384)throw Error("文件过大");
        applyState(JSON.parse(await file.text()));toast("已恢复相机、灯光与材质");
    }catch(err){toast("无法读取。请使用本摄影棚保存的 JSON 参数。",3500)}
    e.target.value='';
};
$('retry').onclick=()=>location.reload();
function failure(e){
    initialized=false;play(false);
    $('save').disabled=true;
    $('loader').hidden=true;$('fail').hidden=false;$('error').textContent=String(e.message||e).slice(0,300);
    console.error(e.message||String(e));
}
canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();failure(Error("浏览器的图形上下文已中断。"))});
canvas.addEventListener("webglcontextrestored",()=>boot());
new ResizeObserver(measure).observe(stage);
window.addEventListener('resize',measure);
async function boot(){
    try{
        $('fail').hidden=true;$('loader').hidden=false;$('error').textContent='';
        sync();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        renderer=new OpticalStudio(canvas);await renderer.init();initialized=true;
        measure();paint();window.preview={renderer,cfg,paint,packState,applyState};
        $('save').disabled=false;$('loader').hidden=true;document.body.dataset.ready="1";
    }catch(e){failure(e)}
}
boot();
