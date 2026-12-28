(function(){
'use strict';
const $=id=>document.getElementById(id), $$=sel=>Array.from(document.querySelectorAll(sel));
const icon=name=>'<svg class="ico" aria-hidden="true"><use href="#i'+name+'"/></svg>';
$$('[data-i]').forEach(i=>i.outerHTML=icon(i.dataset.i));
const {make,changePreset,read,clamp,presets}=LSScene;
const serial=JSON.stringify,clone=x=>JSON.parse(serial(x)),key='LightStage.C.scene.v1',snapKey=key+'.snapshot';
let s=make(),snap=null,selected='key',comparing=false,pan=false;
let back=[],ahead=[],prior='',saveTimer,flashTimer,gesture=null,exportId=0;
const lights=['key','fill','rim'],parts=['glass','liquid','cap','label'];
const names={glass:'玻璃瓶身',liquid:'香水液体',cap:'瓶盖与颈圈',label:'瓶身字标',key:'主光灯',fill:'补光灯',rim:'轮廓灯',camera:'相机',environment:'背景与地面'};
const icons={glass:'Box',liquid:'Droplet',cap:'Cylinder',label:'Type',key:'Sun',fill:'SunMedium',rim:'Eclipse',camera:'Camera',environment:'Image'};
const engine=LSEngine($('mainView'),$('reference'),$('gate'),$('frame'),$('status'));
const light=id=>s.lights[lights.indexOf(id)];
function notify(msg){$('message').textContent=msg;$('message').hidden=false;clearTimeout(flashTimer);flashTimer=setTimeout(()=>$('message').hidden=true,2700)}
function restore(k){try{let data=localStorage.getItem(k);if(data)return read(data)}catch{}return null}
s=restore(key)||s;snap=restore(snapKey);
function guardScene(scene){
 // A lock preserves the view direction. Changing the shape of the frame
 // or revealing a hidden part can still require a smaller crop.
 if(scene)scene.camera=LSFraming.constrain(scene)
}
guardScene(s);guardScene(snap);
function persist(){
 clearTimeout(saveTimer);
 try{localStorage.setItem(key,serial(s));if(snap)localStorage.setItem(snapKey,serial(snap));$('disk').innerHTML=icon('CheckCheck')+'已存本机'}
 catch{$('disk').textContent='请手动保存场景';return false}
 return true
}
function later(){clearTimeout(saveTimer);saveTimer=setTimeout(persist,300)}
window.addEventListener('pagehide',()=>{if(started)persist()});
function remember(group=''){
 const before=serial(s),now=performance.now();
 if(!group||prior!==group||now-(remember.when||0)>520){
   if(back.at(-1)!==before)back.push(before);
   if(back.length>80)back.shift();
 }
 prior=group;remember.when=now;ahead.length=0;
}
function change(fn){remember();fn();redraw()}
function protectRig(key,enabled){
 if(!['locked','lightsLocked'].includes(key)||typeof enabled!=='boolean'||s[key]===enabled)return;
 change(()=>{s[key]=enabled})
}
function historyStep(from,to){
 if(!from.length)return;prior='';to.push(serial(s));s=read(from.pop());redraw()
}
$('undo').onclick=()=>historyStep(back,ahead);$('redo').onclick=()=>historyStep(ahead,back);
function ratio(x=s){
 let val=x.width/x.height;
 return ['4:3','3:4','1:1','16:9','9:16','3:2','2:3'].find(r=>{let [a,b]=r.split(':');return Math.abs(a/b-val)<.003})||x.width+':'+x.height
}
function resize(x,edge,r=ratio(x)){
 const [a,b]=r.split(':').map(Number),m=Math.max(a,b);
 x.width=Math.round(edge*a/m);x.height=Math.round(edge*b/m);
}
$('ratio').onchange=()=>{
 const r=$('ratio').value,previous=clone(s);
 const next=clone(s);
 resize(next,Math.max(800,s.width,s.height),r);
 change(()=>{s=next;LSFraming.reframe(previous,s)});
 if(s.locked)notify(serial(previous.camera)===serial(s.camera)?'已保留当前机位，按 L 可解锁':'已保留拍摄角度，自动调整取景以免裁切商品')
};
function items(ids){
 return ids.map(id=>{
   let on=parts.includes(id)?s.parts[id]:lights.includes(id)?light(id).on:true;
   const vis=parts.includes(id)||lights.includes(id);
   const suffix=lights.includes(id)?'<small data-power="'+lights.indexOf(id)+'">'+(on?light(id).power+'%':'关')+'</small><span class="dot" style="background:'+light(id).color+'"></span>':id==='camera'?'<small>'+s.camera.focal+' mm</small>':'';
   const glyph=lights.includes(id)?'<span class="lampNo" style="--t:'+light(id).color+'">'+(lights.indexOf(id)+1)+'</span>':icon(icons[id]);
   const protectedLight=lights.includes(id)&&s.lightsLocked;
   const action=protectedLight?'Lock':vis?(on?'Eye':'EyeOff'):s.locked?'Lock':'LockOpen';
   const control=protectedLight?' disabled title="灯光已锁定，按 Shift+L 解锁"':' title="'+(vis?(on?'隐藏':'显示')+names[id]:s.locked?'解锁机位':'锁定机位')+'"';
   return '<div data-row="'+id+'" class="obj '+(selected===id?'chosen ':'')+(on?'':'off')+'"><button data-pick="'+id+'">'+glyph+names[id]+suffix+'</button>'+
    (id==='environment'?'':'<button data-switch="'+id+'" class="ic"'+control+'>'+icon(action)+'</button>')+'</div>'
 }).join('')
}
function tree(){
 $('parts').innerHTML=items(parts);$('lights').innerHTML=items(lights);$('setup').innerHTML=items(['camera','environment']);
 $$('[data-pick]').forEach(b=>b.onclick=()=>pick(b.dataset.pick));
 $$('[data-switch]').forEach(b=>b.onclick=()=>toggle(b.dataset.switch));
}
function pick(id){selected=id;tree();inspect();focusRig?.([...lights,'camera'].indexOf(id))}
function toggle(id){
 if(id==='camera')return protectRig('locked',!s.locked);
 if(lights.includes(id)&&s.lightsLocked)return;
 change(()=>{
   if(lights.includes(id))light(id).on=!light(id).on;
   else if(parts.includes(id)){
     s.parts[id]=!s.parts[id];
     if(!s.locked&&id!=='label'){
       const plan=s.composition;
       if(plan?.mode==='shot')s.camera=LSFraming.shot(plan.index,s);
       if(plan?.mode==='fit')s.camera=LSFraming.fit(s,plan.height,plan.anchor)
     }
   }
 })
}
$('model').onclick=()=>{$('parts').hidden=!$('parts').hidden;$('model').setAttribute('aria-expanded',!$('parts').hidden)};
$('cameraHint').onclick=()=>pick('camera');
const desk=LSDesk.shelf({engine,state:()=>s,apply:(next,source)=>{
 if(source==='scene')endCompare();change(()=>{s=LSFraming.protect(s,next);if(source==='camera')selected='camera'});
 if(source==='camera')focusRig?.(3)
},dialog,close,notify,saveKey:key+'.takes',icon});
$('strip').innerHTML=presets.map(([name],i)=>'<button class="sceneCard" data-look="'+i+'" title="'+name+' · 切换灯光与背景，保留机位"><canvas width="288" height="158"></canvas>'+icon('Check')+'<span>'+name+'</span></button>').join('');
$$('#strip [data-look]').forEach((b,i)=>{
 b.onclick=()=>change(()=>{changePreset(s,i);s.transparent=false});
});
function sync(quick=false){
 $('mainView').dispatchEvent(new Event('ls-motion'));
 $('compositionAlert').hidden=true;
 $('undo').disabled=!back.length;$('redo').disabled=!ahead.length;
 $('projectName').textContent=s.name;
 $('percentage').textContent=Math.round(s.camera.zoom*100)+'%';
 $('cameraHint').lastElementChild.textContent=s.camera.focal+' mm';
 $('frame').classList.toggle('locked',s.locked);
 $('center').classList.toggle('landscape',s.width>s.height);
 $('lock').innerHTML=icon(s.locked?'Lock':'LockOpen');$('lock').classList.toggle('active',s.locked);
 $('lock').setAttribute('aria-pressed',String(s.locked));
 $('lock').title=(s.locked?'解锁':'锁定')+'机位 · L';
 $('lock').setAttribute('aria-label',$('lock').title);
 for(let id of ['minus','plus','percentage','resetView','orbit','pan'])$(id).disabled=s.locked;
 if(comparing&&(!snap||ratio(snap)!==ratio(s)||snap.transparent||s.transparent))endCompare();
 $('snap').title=snap?'用当前画面替换快照，原快照将被覆盖':'记录本次机位、灯光和材质';
 $('compare').disabled=$('swap').disabled=!snap;
 $('compare').classList.toggle('active',comparing);
 $('compare').lastChild.textContent=comparing?'退出':'对比';
 $('snap').lastChild.textContent=snap?'更新快照':'存为快照';
 const r=ratio();if(!Array.from($('ratio').options).some(o=>o.value===r))$('ratio').add(new Option(r,r));$('ratio').value=r;
 $$('#strip [data-look]').forEach((b,i)=>{
   b.classList.toggle('current',s.preset===i);
   b.title=presets[i][0]+(s.lightsLocked?' · 保留灯光与机位，仅切换布景':' · 切换灯光与背景，保留机位')
 });
 desk.sync(quick);engine.refresh(s,quick);updateRig?.();later()
}
function redraw(){guardScene(s);tree();inspect();sync()}
function endCompare(){
 comparing=false;$('reference').hidden=$('split').hidden=true;engine.compare(null);$('frame').style.removeProperty('--split');$('frame').style.cursor=''
}
$('snap').onclick=()=>{endCompare();snap=clone(s);sync();persist();notify('已记录当前场景，可更换预设后对比')};
$('swap').onclick=()=>{if(!snap)return;endCompare();change(()=>{[s,snap]=[LSFraming.protect(s,read(snap)),s]});notify('当前场景与快照已交换')};
$('compare').onclick=()=>{
 if(!snap)return;
 if(comparing)endCompare();
 else{
  if(ratio(s)!==ratio(snap))return notify('请将画幅切回 '+ratio(snap)+' 后对比');
  if(s.transparent||snap.transparent)return notify('请使用带背景的场景与快照进行对比');
  comparing=true;$('reference').hidden=$('split').hidden=false;$('frame').style.cursor='ew-resize';engine.compare(snap);notify('在画面上左右拖动对比分界线')
 }
 sync()
};
function setPan(x){pan=x;$('pan').classList.toggle('active',x);$('orbit').classList.toggle('active',!x);$('frame').classList.toggle('pan',x)}
$('orbit').onclick=()=>setPan(false);$('pan').onclick=()=>setPan(true);
$('grid').onclick=()=>{let g=document.querySelector('.guide');g.hidden=!g.hidden;$('grid').classList.toggle('active',!g.hidden)};
$('focus').onclick=()=>{let on=document.body.classList.toggle('focus');$('focus').innerHTML=icon(on?'Minimize':'Maximize');$('focus').title=(on?'退出专注':'专注预览')+' · F'};
$('lock').onclick=()=>toggle('camera');
$('resetView').onclick=()=>{if(!s.locked)change(()=>{s.camera=make().camera;delete s.composition})};
// Constrain before storing an undo step. Repeated wheel events against
// a limit must not fill history with identical frames or discard redo.
function editCamera(patch,group){
 if(s.locked||!Object.values(patch).every(Number.isFinite))return;
 const next=LSFraming.constrain(s,{...s.camera,...patch});
 if(['panX','panY','zoom'].some(key=>key in patch&&Math.abs(next[key]-patch[key])>1e-6))signalBoundary?.();
 if(Object.keys(next).every(k=>next[k]===s.camera[k])){
   if(selected==='camera')adjustFields();
   return
 }
 if(group!==null)remember(group);
 if(s.composition?.index!==3)delete s.composition;
 s.camera=next;
 if(selected==='camera'||lights.includes(selected))adjustFields();
 sync(true)
}
function autoFit(anchor='center',height=.70){
 if(s.locked)return notify('机位已锁定，按 L 解锁后可自动构图');
 if(!s.parts.glass&&!s.parts.liquid&&!s.parts.cap)return notify('请先显示至少一个商品部件');
 const next=LSFraming.fit(s,height,anchor);
 change(()=>{
   s.camera=next;s.composition={mode:'fit',anchor,height};
   selected='camera'
 })
}
function centerRig(){
 if(!s.locked){endCompare();setPan(false)}
 autoFit()
}
$('fit').onclick=centerRig;
$('rescue').onclick=centerRig;
$('mainView').addEventListener('refined',()=>{
 const box=LSFraming.measure(s),info=LSFraming.diagnosis(s,box);
 const note=$('compositionAlert');
 note.hidden=comparing||info.kind==='ok'||(info.kind==='crop'&&s.composition?.index===3);
 note.querySelector('span').textContent=info.text;
 $('rescue').hidden=!info.canFit||s.locked;
 if($('occupancy'))$('occupancy').textContent=info.text
});
function zoom(z){
 if(s.locked)return;
 z=clamp(Math.round(z*100)/100,.5,2.5);if(s.camera.zoom===z)return;
 editCamera({zoom:z},'zoom')
}
$('minus').onclick=()=>zoom(s.camera.zoom-.1);$('plus').onclick=()=>zoom(s.camera.zoom+.1);$('percentage').onclick=()=>zoom(1);
const frame=$('frame'),angle=x=>Math.round(((x+540)%360+360)%360-180);
frame.oncontextmenu=e=>e.preventDefault();
frame.addEventListener('wheel',e=>{if(s.locked||comparing)return;e.preventDefault();zoom(s.camera.zoom*Math.exp(-clamp(e.deltaY,-155,155)*.0011))},{passive:false});
function splitAt(e){const r=frame.getBoundingClientRect();frame.style.setProperty('--split',clamp((e.clientX-r.left)/r.width*100,2,98)+'%')}
frame.onpointerdown=e=>{
 if(gesture)return;
 if(!comparing&&s.locked)return notify('机位已锁定，按 L 解锁');
 if(e.isTrusted)frame.setPointerCapture(e.pointerId);
 gesture={id:e.pointerId,x:e.clientX,y:e.clientY,c:clone(s.camera),move:pan||e.button!==0||e.shiftKey,begun:false};
 if(comparing)splitAt(e)
};
frame.onpointermove=e=>{
 if(gesture?.id!==e.pointerId)return;if(comparing)return splitAt(e);
 if(s.locked)return;let g=gesture,dx=e.clientX-g.x,dy=e.clientY-g.y;
 if(!g.begun&&Math.abs(dx)+Math.abs(dy)<2)return;
 const before=s.camera;
 if(g.move){
   // Use incremental deltas so reversing a drag at the edge responds
   // immediately, including when the pointer has left the canvas.
   editCamera({panX:before.panX+dx/frame.clientWidth,panY:before.panY-dy/frame.clientHeight},g.begun?null:'');
   g.x=e.clientX;g.y=e.clientY
 }else editCamera({yaw:angle(g.c.yaw-dx*.39),pitch:clamp(Math.round(g.c.pitch+dy*.25),-5,65)},g.begun?null:'');
 if(s.camera!==before)g.begun=true
};
frame.onpointerup=frame.onpointercancel=frame.onlostpointercapture=e=>{if(gesture?.id===e.pointerId){gesture=null;prior=''}};
new ResizeObserver(()=>{if($('lobby').hidden){engine.refresh(s);if(comparing)engine.compare(snap)}}).observe($('gate'));
const lamps=['#ffb665','#ffd297','#ffe5c4','#fff6e7','#ffffff','#d5edff','#93bcff'];
const perfumes=['#b65110','#cf9335','#d66357','#80475b','#22564a','#186590','#46336c'];
const metals=['#1a1717','#4c4643','#915123','#d69852','#bcbdc2','#ffffff'];
const env=['#101115','#663c28','#b96d64','#baa48e','#efeae5','#ffffff','#99bddd'];
function target(path){const p=path.split('.');let obj=s;while(p.length>1){let k=p.shift();obj=k==='lamp'?light(selected):obj[k]}return [obj,p[0]]}
function value(path){let [o,k]=target(path);return o[k]}
function setField(path,v){let [o,k]=target(path);o[k]=v}
function fieldLocked(path){
 return (s.locked&&path.startsWith('camera.'))||(s.lightsLocked&&(path==='exposure'||path.startsWith('lamp.')))
}
function field(path,label,min,max,unit='',step=1,mul=1){
 let attrs=' min="'+min+'" max="'+max+'" step="'+step+'" aria-label="'+label+'"'+(fieldLocked(path)?' disabled':'');
 return '<div class="field" data-field="'+path+'" data-mul="'+mul+'"><div class="row">'+label+'<span class="edit"><input type="number"'+attrs+'><em>'+unit+'</em></span></div><input type="range"'+attrs+'></div>'
}
function color(path,label,palette){
 return '<div class="colors" data-color="'+path+'"><div class="row">'+label+'<label class="edit"><span></span><output></output><input type="color" aria-label="'+label+'"></label></div>'+
 (palette?'<div class="swatches">'+palette.map(c=>'<button style="--c:'+c+'" data-c="'+c+'" title="'+c+'"></button>').join('')+'</div>':'')+'</div>'
}
function inside(str){return '<div class="inside">'+str+'</div>'}
function sw(id,yes,aria){return '<button role="switch" class="toggle" id="'+id+'" aria-checked="'+yes+'" title="'+aria+'" aria-label="'+aria+'"></button>'}
function resetSelected(){
 const from=make(s.preset);
 if(selected==='camera'&&s.locked)return notify('解锁后可重置相机');
 if(lights.includes(selected)&&s.lightsLocked)return notify('灯光已锁定，按 Shift+L 解锁');
 change(()=>{
   if(lights.includes(selected)){const i=lights.indexOf(selected);s.lights[i]=from.lights[i]}
   else if(selected==='camera'){s.camera=from.camera;delete s.composition}
   else if(selected==='environment'){s.environment=from.environment;if(!s.lightsLocked)s.exposure=0;s.transparent=false}
   else{s.parts[selected]=true;if(selected!=='label'){const k=selected==='glass'?'roughness':selected;s.material[k]=from.material[k]}}
 })
}
const cameraPositions=[
 ['正面',0,0],['左斜 45°',-45,5],['右斜 45°',45,5],
 ['正侧 90°',90,5],['背面',180,5],['俯拍',0,55]
];
function inspect(){
 const lamp=lights.includes(selected),part=parts.includes(selected),camera=selected==='camera';
 let on=lamp?light(selected).on:part?s.parts[selected]:camera?s.locked:false;
 let html='<div class="panelTitle"><h2>'+icon(icons[selected])+names[selected]+'</h2><button class="ic" id="resetSelected" title="恢复此项默认参数">'+icon('RotateCcw')+'</button>'+((lamp||part||camera)?sw('enabled',on,camera?'锁定机位':'启用'+names[selected]):'')+'</div>';
 if(lamp){
   const lampHint=s.lightsLocked?'灯光已锁定':'拖动灯位调整方位角';
   const lampLock='<button id="lampLock" title="'+(s.lightsLocked?'解锁':'锁定')+'三盏灯与曝光 · Shift+L" aria-pressed="'+s.lightsLocked+'">'+icon(s.lightsLocked?'Lock':'LockOpen')+(s.lightsLocked?'解锁灯光':'锁定灯光')+'</button>';
   html+=inside('<div class="row"><b>灯位俯视图</b>'+lampLock+'</div><div id="map" class="'+(s.lightsLocked?'rigLocked':'')+'"><svg id="dial" viewBox="0 0 240 186" aria-label="'+lampHint+'"></svg></div>')+
     inside(color('lamp.color','灯光颜色',lamps)+field('lamp.power','光照强度',0,150,'%')+field('lamp.size','柔光箱尺寸',20,220,'%'))+
     inside(field('lamp.azimuth','水平角度',-180,180,'°')+field('lamp.elevation','俯照角度',0,90,'°'))+
     inside(field('exposure','全局曝光',-2,2,'EV',.1))
 }else if(camera){
   const plan=s.composition?.mode==='fit'?s.composition:null;
   const targetHeight=Math.round(100*(plan?.height||.70));
   html+=inside('<div class="row"><b>自动构图</b><small id="occupancy">'+LSFraming.diagnosis(s).text+'</small></div>'+
     '<div class="quick placements">'+['左侧留白','主体居中','右侧留白'].map((label,i)=>{
       const pos=['right','center','left'][i];
       return '<button data-place="'+pos+'" aria-pressed="'+(plan?.anchor===pos)+'" '+(s.locked?'disabled':'')+'>'+label+'</button>'
     }).join('')+'</div><label class="row sizing">目标高度<select id="fitHeight" '+(s.locked?'disabled':'')+'>'+
       [...new Set([.55,.70,.80,targetHeight/100])].sort().map(n=>'<option value="'+n+'" '+(Math.round(n*100)===targetHeight?'selected':'')+'>'+Math.round(n*100)+'%</option>').join('')+
     '</select></label>')+
     inside('<div class="row"><b>快捷机位</b><small>'+(s.locked?'已锁定':'可拖动相机微调')+'</small></div><div class="quick anglePresets">'+cameraPositions.map(([name,yaw,pitch])=>'<button data-view="'+yaw+'" data-tilt="'+pitch+'" '+(s.locked?'disabled':'')+'>'+name+'</button>').join('')+'</div>')+
     inside(field('camera.focal','镜头焦距',28,120,'mm')+field('camera.zoom','相机缩放',50,250,'%',1,100)+field('camera.yaw','环绕角度',-180,180,'°')+field('camera.pitch','俯仰角度',-5,65,'°'))+
     inside(field('camera.panX','水平偏移',-80,80,'%',1,100)+field('camera.panY','垂直偏移',-80,80,'%',1,100))+
     inside('<p>平移和缩放会自动保留安全边距。需要局部画面时选择「瓶身特写」。按住 Shift 拖动平移，按 C 恢复居中。</p>')
 }else if(part){
   let content=selected==='glass'?field('material.roughness','玻璃粗糙度',0,100,'%',1,100):
    selected==='liquid'?color('material.liquid','液体颜色',perfumes):
    selected==='cap'?color('material.cap','瓶盖颜色',metals):'';
   const hints={glass:'粗糙度越低，玻璃边缘与高光越清晰。',liquid:'旋转瓶身查看液面和透射颜色。',cap:'瓶盖与金属颈圈一起显示或隐藏。调色只影响瓶盖，金属颈圈保留金色。',label:'AMBRE 字标贴在瓶身正面。可关掉字标导出无字版本。'};
   html+=(content?inside(content):'')+inside('<p>'+hints[selected]+'</p>')+inside(field('exposure','全局曝光',-2,2,'EV',.1))
 }else{
   html+=inside('<div class="row"><b>透明背景</b>'+sw('alpha',s.transparent,'透明背景')+'</div>')+
    inside(color('environment.top','顶部颜色',env)+color('environment.bottom','背景底色')+color('environment.glow','光晕颜色')+color('environment.floor','地面颜色'))+
    inside(field('environment.glowX','光晕位置',0,100,'%',1,100)+field('environment.brightness','背景亮度',0,200,'%',1,100)+field('environment.reflection','地面倒影',0,100,'%',1,100)+field('exposure','全局曝光',-2,2,'EV',.1))+
    inside('<p>透明背景会移除地面、倒影和阴影。导出面板可以单独指定透明 PNG。</p>')
 }
 $('inspector').innerHTML=html;
 $('resetSelected').disabled=lamp&&s.lightsLocked||camera&&s.locked;
 $('resetSelected').onclick=resetSelected;
 if(lamp){
   $('lampLock').onclick=()=>protectRig('lightsLocked',!s.lightsLocked);
   if(s.lightsLocked){
     $('enabled').disabled=true;
     $$('#inspector [data-color] :is(input,button)').forEach(el=>el.disabled=true)
   }
 }
 if($('enabled'))$('enabled').onclick=()=>toggle(selected);
 if($('alpha'))$('alpha').onclick=()=>change(()=>{s.transparent=!s.transparent});
 $$('#inspector button[data-place]').forEach(b=>b.onclick=()=>autoFit(b.dataset.place,+$('fitHeight').value));
 if($('fitHeight'))$('fitHeight').onchange=()=>autoFit(s.composition?.anchor||'center',+$('fitHeight').value);
 // The viewport and imported-model controls also use data-view. A click
 // bubbling from a canvas must never reach a camera preset handler.
 if(camera)for(const button of $('inspector').querySelectorAll('button[data-view]')){
   const pose=cameraPositions.find(([,yaw,pitch])=>String(yaw)===button.dataset.view&&String(pitch)===button.dataset.tilt);
   if(!pose)continue;
   button.onclick=()=>{
     if(s.locked)return;
     change(()=>{delete s.composition;s.camera.yaw=pose[1];s.camera.pitch=pose[2]});
     focusRig?.(3)
   }
 }
 $$('#inspector [data-field]').forEach(el=>{
   let path=el.dataset.field,mul=+el.dataset.mul;
   let [number,range]=el.querySelectorAll('input');
   function update(v){
     if(fieldLocked(path))return;
     const n=clamp(Math.round(v/(+range.step))* +range.step,+range.min,+range.max);
     if(value(path)===n/mul)return;
     const group='field:'+selected+':'+path,next=Number((n/mul).toFixed(5));
     if(path.startsWith('camera.')){
       editCamera({[path.slice(7)]:next},group);
       if(path==='camera.focal')tree();
       return
     }
     remember(group);setField(path,next);adjustFields();sync(true)
   }
   range.oninput=()=>update(+range.value);range.onchange=()=>{prior=''};
   number.onchange=()=>{if(number.value!==''&&Number.isFinite(+number.value))update(+number.value);adjustFields();prior=''};
   number.onkeydown=e=>{if(e.key==='Enter')number.blur()}
 });
 $$('#inspector [data-color]').forEach(el=>{
   let path=el.dataset.color;
   function update(hex){if(fieldLocked(path))return;remember('color:'+selected+path);setField(path,hex);adjustFields();tree();sync(true)}
   el.querySelector('input').oninput=e=>update(e.target.value);
   el.querySelectorAll('button').forEach(b=>b.onclick=()=>update(b.dataset.c))
 });
 if(lamp)bindDial();adjustFields()
}
function adjustFields(){
 if(selected==='camera')for(const b of $$('#inspector .anglePresets button')){
   b.setAttribute('aria-pressed',String(+b.dataset.view===s.camera.yaw&&+b.dataset.tilt===s.camera.pitch))
 }
 if(selected==='camera')$$('#inspector button[data-place]').forEach(b=>b.setAttribute('aria-pressed',String(s.composition?.anchor===b.dataset.place)));
 $$('#inspector [data-field]').forEach(el=>{
   let n=value(el.dataset.field)* +el.dataset.mul,[edit,r]=el.querySelectorAll('input');
   r.value=n;edit.value=r.value;r.style.setProperty('--p',((+r.value-r.min)/(r.max-r.min)*100)+'%')
 });
 $$('#inspector [data-color]').forEach(el=>{
    let c=value(el.dataset.color);el.querySelector('input').value=c;el.querySelector('output').textContent=c.toUpperCase();el.querySelector('span').style.setProperty('--c',c)
 });
 if($('dial'))drawDial()
}
const rad=Math.PI/180;
function drawDial(){
 let art='<g transform="translate(120 93)" fill="none"><g stroke="#3a3c41"><circle r="71"/><circle r="47" stroke-dasharray="3 4"/><circle r="24"/><path d="M-98 0H98M0-83V83" stroke-dasharray="3 5"/></g>';
 art+='<g fill="#9699a3" font-family="Segoe UI,sans-serif" font-size="9" text-anchor="middle"><text x="-98" y="-6">左</text><text x="98" y="-6">右</text></g>';
 for(let a=0;a<360;a+=10)art+='<path d="M0-71V-'+(a%30?74:78)+'" stroke="#55565c" transform="rotate('+a+')"/>';
 const order=[...s.lights.filter(l=>l.id!==selected),light(selected)];
 for(let l of order){
  let span=8+l.size*.10;
  art+='<defs><linearGradient id="beam-'+l.id+'" x1="0" x2="0" y1="1" y2="0"><stop stop-color="'+l.color+'" stop-opacity=".64"/><stop offset="1" stop-color="'+l.color+'" stop-opacity="0"/></linearGradient></defs>';
  art+='<g transform="rotate('+(-l.azimuth)+')" opacity="'+(l.on?clamp(l.power/150,0,1):0)+'"><path fill="url(#beam-'+l.id+')" d="M-6 66L-'+span+' -10 '+span+' -10 6 66Z"/><path d="M0 66V10" stroke="'+l.color+'" stroke-dasharray="3 4" opacity=".82"/></g>'
 }
 art+='<rect x="-15" y="-8" width="30" height="16" rx="4" fill="#333335" stroke="#b5b5b8"/><circle r="6" fill="#1b1c20" stroke="#c0c0c1"/><g transform="rotate('+(-s.camera.yaw)+')"><title>相机 '+s.camera.yaw+'°</title><path d="M-9 72 -22 35M9 72 22 35" stroke="#bcc6d0" stroke-opacity=".48" stroke-dasharray="3 4"/><rect x="-7" y="76" width="14" height="8" rx="2" fill="#242832" stroke="#c4c7d1"/><path d="M-4 76v-3h8v3" stroke="#c4c7d1"/></g>';
 for(let l of order){
   let x=71*Math.sin(l.azimuth*rad),y=71*Math.cos(l.azimuth*rad),hot=l.id===selected;
   art+='<g transform="translate('+x+' '+y+')" data-bulb="'+l.id+'"><title>'+names[l.id]+' '+l.azimuth+'°</title><circle r="15" fill="transparent"/>'+(hot?'<circle r="12" stroke="#ffc079" stroke-width="1.5"/>':'')+'<circle r="8" fill="'+(l.on?l.color:'#303136')+'" stroke="'+l.color+'"/><text y="3.3" font-size="9" font-weight="700" text-anchor="middle" fill="'+(l.on?'#2c231a':'white')+'">'+(lights.indexOf(l.id)+1)+'</text></g>'
 }
 $('dial').innerHTML=art+'</g>'
}
function bindDial(){
 const dial=$('dial');let active=null;
 function drag(e){
   if(active!==e.pointerId||s.lightsLocked)return;
   let p=new DOMPoint(e.clientX,e.clientY).matrixTransform(dial.getScreenCTM().inverse()),x=p.x-120,y=p.y-93;
   if(Math.hypot(x,y)<19)return;
   let a=Math.round(Math.atan2(x,y)/rad);
   if(light(selected).azimuth===a)return;
   remember('position:'+selected);light(selected).azimuth=a;adjustFields();sync(true)
 }
 dial.onpointerdown=e=>{
   const id=e.target.closest('[data-bulb]')?.dataset.bulb;
   if(s.lightsLocked){
     if(id&&id!==selected)pick(id);
     else notify('灯光已锁定，按 Shift+L 解锁');
     return
   }
   if(id&&id!==selected){
    selected=id;tree();inspect();const next=$('dial');
    next.setPointerCapture(e.pointerId);next.begin(e.pointerId);return
   }
   dial.setPointerCapture(e.pointerId);active=e.pointerId;if(!id)drag(e)
 };
 dial.begin=id=>{active=id};dial.onpointermove=drag;dial.onlostpointercapture=()=>{active=null;prior=''}
}
function menu(show){$('menu').hidden=!show;$('project').setAttribute('aria-expanded',show)}
$('project').onclick=()=>menu($('menu').hidden);
document.addEventListener('click',e=>{if(!e.target.closest('#project'))menu(false)});
const modal=$('modal');
function close(){exportId++;engine.stop();modal.close();modal.classList.remove('batchModal')}
modal.oncancel=e=>{e.preventDefault();close()};
function dialog(title,body,button,run,backText='取消'){
 $('dialogContent').innerHTML='<div class="modalHead"><h2>'+title+'</h2><button class="ic" id="close" title="关闭">'+icon('X')+'</button></div><div class="body">'+body+'</div><div class="foot">'+(button?'<button class="secondary" id="cancel">'+backText+'</button>':'')+'<button class="primary" id="ok">'+(button||'知道了')+'</button></div>';
 $('close').onclick=close;if($('cancel'))$('cancel').onclick=close;$('ok').onclick=run||close;
 if(!modal.open)modal.showModal()
}
$('rename').onclick=()=>{
 dialog('重命名项目','<input type="text" aria-label="项目名称" maxlength="32" id="newName">','确定',()=>{
  let v=$('newName').value.trim();if(!v)return $('newName').focus();
  change(()=>{s.name=v});close()
 });
 $('newName').value=s.name;$('newName').select();$('newName').onkeydown=e=>{if(e.key==='Enter')$('ok').click()}
};
$('fresh').onclick=()=>dialog('恢复初始场景','<p>当前画面将恢复为琥珀暮光预设。已有快照会保留，可撤销本次恢复。</p>','恢复',()=>{endCompare();change(()=>{s=make();selected='key'});close()});
function safe(x){return x.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_')}
function download(blob,name){
 if(window.LSDesktop?.save)return window.LSDesktop.save(blob,name);
 const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(blob);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('save').onclick=$('saveTop').onclick=()=>{
 download(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}),safe(s)+'.scene.json');notify('场景文件已生成，可从项目菜单重新打开')
};
$('open').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 try{
   if(f.size>100000)throw Error('请选择小于 100 KB 的场景参数文件');
   const obj=read(await f.text());home.open(obj);notify('已打开场景，可按 Ctrl Z 撤销')
 }catch(err){notify(err instanceof SyntaxError?'文件不是有效的 JSON':err.message)}
};
$('help').onclick=()=>dialog('操作指南',
 (document.getElementById('railToggle')?'<p><b>启动中心</b>　按 Ctrl+B 展开或收起左栏。最近项目保存商品模型和灯光，样瓶与案例里可找回样瓶方案、查看样片和花露水演示。已有场景文件可按 Ctrl+O 打开。</p>':'')+
 '<p><b>调整画面</b>　拖动预览旋转相机，滚轮缩放。按住 Shift 或右键拖动平移。按 R 复位，L 锁定机位，G 显示构图线，F 进入专注模式。</p>'+
 '<p><b>布光与材质</b>　选择左侧部件或灯光，右侧可调参数。灯位图中的 1、2、3 分别对应主光、补光与轮廓光。拖动圆点可改变光线方向。</p>'+
 '<p><b>方案对比</b>　存为快照后换一套灯光，点击对比，在画面上左右拖动。请保持相同画幅与不透明背景。双箭头可互换两个方案。</p>'+
 '<p><b>保存与出片</b>　项目名下可导入场景。Ctrl S 保存参数，Ctrl Z 撤销，Ctrl Y 重做。导出成片只包含相机画面。</p>'+
 '<p><b>构图与收藏</b>　下方可试用五种机位。点击收藏方案可留存完整参数。曝光直方图随当前预览更新，点 RGB 切换为亮度。</p>'+
 '<p><b>自动构图</b>　按 C 自动居中。相机面板可选留白方向和目标高度，优先保全商品轮廓。按 G 显示三分线和 5% 安全区。特写允许裁切。</p>'+
 '<p><b>锁定参数</b>　L 锁定机位，Shift+L 锁定三盏灯与曝光。再次按下可解锁。更换预设、调用收藏和一键套图时沿用锁定的参数。</p>'+
 '<p><b>一键套图</b>　选图后下载 ZIP，每张 PNG 都配有可重新打开的场景参数。机位锁定时，特写改为 4 比 5 竖版主图，必要时会自动缩小或平移商品以免裁切。</p>'+
 '<p class="muted">AMBRE 样瓶在本机渲染，透明图片保留瓶内着色。</p>');
$('pack').onclick=()=>LSDelivery.open({scene:clone(s),engine,dialog,close,notify,download,safe,icon,
  begin:()=>++exportId,current:token=>exportId===token,
  edit:x=>{endCompare();change(()=>{s=read(x);selected='camera'})}
});
$('export').onclick=()=>{
 const edges=[1200,1600,2048,3200,4096],edge=Math.max(s.width,s.height);
 if(!edges.includes(edge))edges.push(edge);edges.sort((a,b)=>a-b);
 const opts=edges.map(n=>{let x=clone(s);resize(x,n);return '<option value="'+n+'" '+(edge===n?'selected':'')+'>'+x.width+' × '+x.height+'</option>'}).join('');
 dialog('导出成片','<div id="proof"><canvas id="proofView"></canvas></div><label class="row">PNG 像素尺寸<select id="dims">'+opts+'</select></label><label class="row">边缘采样<select id="sample"><option value="4">精细 · 4 次采样</option><option value="1">快速 · 1 次采样</option></select></label><label class="row">透明背景<input id="trans" type="checkbox" '+(s.transparent?'checked':'')+'></label><p class="muted">仅导出当前机位的画面。透明模式会移除地面与倒影。</p>','生成 PNG',()=>{
   const x=clone(s),aa=+$('sample').value;resize(x,+$('dims').value);x.transparent=$('trans').checked;
   const diag=LSFraming.diagnosis(x);
   if(diag.kind==='empty')return;
   const job=++exportId,name=safe(x)+'_'+x.width+'x'+x.height+(x.transparent?'_透明':'')+'.png';
   $('dialogContent').innerHTML='<div class="body"><div class="row"><b>正在生成成片</b><span id="percent">0%</span></div><progress id="progress" max="1" value="0"></progress><p>'+x.width+' × '+x.height+' px　 PNG</p></div><div class="foot"><button class="secondary" id="cancel">取消</button></div>';
   $('cancel').onclick=close;
   engine.renderFile(x,aa,n=>{if(job===exportId){$('progress').value=n;$('percent').textContent=n===1?'编码中':Math.round(n*100)+'%'}},
     file=>{if(job!==exportId)return;download(file,name);close();notify('已生成 '+x.width+' × '+x.height+' PNG')},
     ()=>{if(job!==exportId)return;close();notify('生成失败，请尝试较小尺寸')})
 });
 function proof(){
   const cv=$('proofView'),k=420/Math.max(s.width,s.height);
   cv.width=Math.round(s.width*k);cv.height=Math.round(s.height*k);
   engine.thumb(cv,{...s,transparent:$('trans').checked})
 }
 const report=LSFraming.diagnosis(s),feedback=document.createElement('div');
 feedback.className='proofNote '+report.kind;
 feedback.textContent=report.text;
 $('proof').after(feedback);
 if(report.kind==='empty')$('ok').disabled=true;
 if(report.canFit&&!s.locked&&report.kind!=='ok'){
   const btn=document.createElement('button');btn.textContent='居中后重看';
   btn.onclick=()=>{const dims=$('dims').value,alpha=$('trans').checked,aa=$('sample').value;
     close();autoFit();$('export').click();$('dims').value=dims;$('sample').value=aa;$('trans').checked=alpha;$('trans').onchange()
   };feedback.append(btn)
 }
 $('trans').onchange=proof;proof()
};
document.addEventListener('keydown',e=>{
 if(!$('lobby').hidden||($('bShop')&&!$('bShop').hidden)||modal.open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
 let k=e.key.toLowerCase();
 if(e.ctrlKey||e.metaKey){
   let id=k==='s'?'save':k==='z'&&e.shiftKey?'redo':k==='z'?'undo':k==='y'?'redo':null;
   if(id){e.preventDefault();$(id).click()}return
 }
 if(e.altKey)return;
 if(k==='l'&&e.shiftKey){
   e.preventDefault();
   if(!e.repeat){protectRig('lightsLocked',!s.lightsLocked);notify(s.lightsLocked?'已锁定三盏灯与曝光':'已解锁灯光')}
   return
 }
 if(k==='escape'){menu(false);if(comparing)$('compare').click();else if(document.body.classList.contains('focus'))$('focus').click();return}
 const id=({'1':'orbit','2':'pan','?':'help',c:'fit',r:'resetView',g:'grid',f:'focus',l:'lock',v:'compare','+':'plus','-':'minus'})[k];
 if(id&&!e.repeat){e.preventDefault();$(id).click()}
});
$$('button[title]').forEach(b=>{if(!b.textContent.trim())b.setAttribute('aria-label',b.title)});
let started=false,updateRig=null,focusRig=null,signalBoundary=null;
const home=LSHome({
 scene:()=>s,takes:desk.takes,thumb:engine.thumb,notify,close,dialog,icon,flush:()=>!started||persist(),
 centerRig,protectRig,
 syncRig(update,focus,boundary){updateRig=update;focusRig=focus;signalBoundary=boundary},
 pickRig(i){const id=[...lights,'camera'][i];if(id&&id!==selected)pick(id)},
 moveRig(i,k,v){
   const group='rig:'+i+':'+k;
   if(i===3){
     const patch=k==='view'?{yaw:v>180?v-360:v}:k==='pitch'?{pitch:v}:{zoom:v/100};
     editCamera(patch,group);return
   }
   if(s.lightsLocked)return;
   remember(group);
   const l=s.lights[i];
   if(['light','fillAngle','rimAngle'].includes(k))l.azimuth=v;
   else if(['elevation','fillHeight','rimHeight'].includes(k))l.elevation=v;
   else{l.power=v;if(!l.on&&v){l.on=true;tree();inspect()}}
   adjustFields();sync(true)
 },
 enter(next){
   if(next){
     endCompare();setPan(false);remember();s=read(next);
     selected=next.composition?'camera':'key';
     desk.show(next.composition?'shot':'look')
   }
   if(!started){
     LSDesk.histogram($('mainView'));
     $$('#strip [data-look]').forEach((b,i)=>requestAnimationFrame(()=>engine.thumb(b.querySelector('canvas'),make(i))));
   }
   redraw();persist();started=true
 },
 leave(){menu(false);if(started)persist();$('message').hidden=true}
});

globalThis.LSAdvisor?.sample({
 scene:()=>s,thumb:engine.thumb,blocked:()=>comparing,
 apply(next,summary){
   endCompare();change(()=>{s=read(next)});
   notify('已采用 · '+summary+'，Ctrl Z 可撤销')
 }
});
/* BROWSER_TEST */
})();
