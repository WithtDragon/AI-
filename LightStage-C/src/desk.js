/* Photography tools. Each bookmark holds a validated scene. No image or
   external asset is sent anywhere. */
(function(root){
'use strict';
const $=id=>document.getElementById(id);
const {make,read,presets}=LSScene;
const {shots,shot:compose}=LSFraming;
function shelf({engine,state,apply,dialog,close,notify,saveKey,icon}){
 let tray='look',cache='',stored=[],timer;
 try{
   const arr=JSON.parse(localStorage.getItem(saveKey)||'[]');
   for(const el of arr.slice(0,12)){
     try{stored.push({name:String(el.name).slice(0,26),scene:read(el.scene)})}catch{}
   }
 }catch{}
 const persist=()=>{
   try{localStorage.setItem(saveKey,JSON.stringify(stored));return true}
   catch{notify('本机存储不可用，建议用顶部的保存场景下载 JSON');return false}
 };
 const show=k=>{
   tray=k;
   for(const b of document.querySelectorAll('[data-tray]')){
     b.classList.toggle('current',b.dataset.tray===k);
     b.setAttribute('aria-pressed',b.dataset.tray===k)
   }
   $('strip').hidden=k!=='look';$('shots').hidden=k!=='shot';$('saved').hidden=k!=='saved';
   if(k==='saved')savedCards();
   sync()
 };
 for(const b of document.querySelectorAll('[data-tray]'))b.onclick=()=>show(b.dataset.tray);
 function card(name,click){
   const b=document.createElement('button');
   b.type='button';b.onclick=click;b.title=name;b.className='sceneCard';
   b.innerHTML='<canvas width="264" height="154"></canvas>'+icon('Check')+'<span></span>';
   b.lastElementChild.textContent=name;return b
 }
 shots.forEach(([name],i)=>{
   const b=card(name,()=>{
     const s=state();
     if(s.locked)return notify('机位已锁定，按 L 解锁后可切换构图');
     apply({...s,camera:compose(i,s),composition:{mode:'shot',index:i}},'camera')
   });
   b.dataset.shot=i;$('shots').append(b)
 });
 function refreshShots(s){
   let key=JSON.stringify([s.material,s.parts,s.lights,s.environment,s.exposure,s.width/s.height,s.transparent]);
   if(key===cache)return;
   cache=key;
   const snapshot=read(s);
   Array.from($('shots').children).forEach((button,i)=>{
     const cam=compose(i,snapshot);
     const cv=button.firstElementChild;
     const k=212/Math.max(snapshot.width,snapshot.height);
     cv.width=Math.round(snapshot.width*k);cv.height=Math.round(snapshot.height*k);
     engine.thumb(cv,{...snapshot,camera:cam});
   })
 }
 function savedCards(){
   const list=$('saved');list.replaceChildren();
   if(!stored.length){
     const b=document.createElement('button');b.className='shelfEmpty';b.innerHTML=icon('ImagePlus')+'把当前画面收藏到我的方案';b.onclick=()=>$('keep').click();list.append(b);return
   }
   stored.forEach(({name,scene},i)=>{
     const box=document.createElement('div'),del=document.createElement('button');
     box.className='savedItem';
     const b=card(name,()=>{apply(read(scene),'scene');notify('已恢复「'+name+'」，可按 Ctrl Z 撤销')});
     b.dataset.saved=i;
     del.className='remove';del.innerHTML=icon('X');del.title='移除此收藏';del.setAttribute('aria-label','移除收藏 '+name);
     del.onclick=()=>{
       dialog('移除收藏','<p id="removeText"></p>','移除',()=>{
         stored.splice(i,1);persist();close();savedCards();sync()
       });
       $('removeText').textContent='移除「'+name+'」的本机收藏？当前工作画面与已下载的文件都会保留。'
     };
     box.append(b,del);list.append(box);
     const canvas=b.firstElementChild;
     const k=224/Math.max(scene.width,scene.height);
     canvas.width=Math.round(k*scene.width);canvas.height=Math.round(k*scene.height);
     requestAnimationFrame(()=>{if(canvas.isConnected)engine.thumb(canvas,scene)})
   })
 }
 $('keep').onclick=()=>{
   if(stored.length>=12)return notify('最多保留 12 套方案，请先移除一套收藏');
   dialog('收藏当前方案','<input id="takeName" type="text" maxlength="26" aria-label="方案名称"><p class="muted">保存当前机位、灯光、材质和画幅。收藏仅保存在此浏览器，换电脑前请另存场景文件。</p>','收藏',()=>{
      const name=$('takeName').value.trim();
      if(!name)return $('takeName').focus();
      stored.unshift({name,scene:read(state())});
      const saved=persist();close();show('saved');if(saved)notify('方案已收藏')
   });
   $('takeName').value=presets[state().preset][0]+' · '+String(stored.length+1).padStart(2,'0');
   $('takeName').select();$('takeName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('ok').click()}
 };
 function sync(quick=false){
   const s=state();
   $('resolution').textContent=s.width+' × '+s.height;
   $('lampCount').textContent=s.lights.filter(l=>l.on).length+' / 3';
   for(const [i,lamp] of s.lights.entries()){
     const n=document.querySelector('[data-power="'+i+'"]');if(n)n.textContent=lamp.on?lamp.power+'%':'关'
   }
   clearTimeout(timer);
   if(tray==='shot'){
     Array.from($('shots').children).forEach((b,i)=>{
       b.classList.toggle('current',s.composition?.mode==='shot'&&s.composition.index===i);
       b.classList.toggle('unavailable',s.locked)
     });
     if(quick)timer=setTimeout(()=>refreshShots(s),200);else refreshShots(s)
   }
   if(tray==='saved'){
     const str=JSON.stringify(read(s));
     document.querySelectorAll('[data-saved]').forEach((b,i)=>b.classList.toggle('current',str===JSON.stringify(stored[i].scene)))
   }
 }
 const sample=make(2);sample.transparent=true;sample.camera.zoom=1.28;
 engine.thumb($('modelIcon'),sample);
 return {sync,show,takes:()=>stored.map(t=>({name:t.name,scene:read(t.scene)}))}
}
function histogram(source){
 const buffer=document.createElement('canvas');
 const ctx=buffer.getContext('2d',{willReadFrequently:true}),plot=$('histogram'),g=plot.getContext('2d');
 let rgb=true;
 function draw(){
   const maxEdge=240,k=maxEdge/Math.max(source.width,source.height);
   buffer.width=Math.max(1,Math.round(k*source.width));buffer.height=Math.max(1,Math.round(k*source.height));
   ctx.drawImage(source,0,0,buffer.width,buffer.height);
   const data=ctx.getImageData(0,0,buffer.width,buffer.height).data;
   const values=Array.from({length:4},()=>new Uint32Array(128));
   let dark=0,bright=0,n=0;
   for(let i=0;i<data.length;i+=4){
     if(data[i+3]<255)continue;
     let y=Math.round(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]);
     dark+=y<=3;bright+=y>=252;n++;
     for(let ch=0;ch<3;ch++)values[ch][data[i+ch]>>1]++;
     values[3][y>>1]++
   }
   const w=plot.width,h=plot.height;
   g.clearRect(0,0,w,h);
   g.strokeStyle='#ffffff18';g.lineWidth=1;
   for(let j=1;j<4;j++){g.beginPath();g.moveTo(w*j/4,0);g.lineTo(w*j/4,h);g.moveTo(0,h*j/4);g.lineTo(w,h*j/4);g.stroke()}
   const channels=rgb?[0,1,2]:[3],peak=Math.max(1,...channels.map(ch=>Math.max(...values[ch])));
   g.globalCompositeOperation='screen';
   for(let ch of channels){
     const hue=['#f46b5f','#5ecd9e','#669aff','#ffc584'][ch];
     g.beginPath();g.moveTo(0,h);
     for(let i=0;i<128;i++){
       let y=values[ch][i],v=(2*y+(values[ch][i-1]??y)+(values[ch][i+1]??y))/4;
       g.lineTo(i/127*w,h-1-h*.95*Math.sqrt(v/peak))
     }
     g.lineTo(w,h);g.strokeStyle=hue+'d9';g.lineWidth=1.7;g.stroke();g.closePath();g.fillStyle=hue+'69';g.fill()
   }
   g.globalCompositeOperation='source-over';
   const label=x=>n?(x*100/n).toFixed(1)+'%':'—';
   $('shadows').textContent='近黑 '+label(dark);$('whites').textContent='近白 '+label(bright)
 }
 $('channel').onclick=()=>{rgb=!rgb;$('channel').textContent=rgb?'RGB':'亮度';draw()};
 source.addEventListener('refined',draw);draw()
}
root.LSDesk={shelf,histogram}
})(globalThis);
