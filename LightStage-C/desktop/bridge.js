// Runs at the end of B's verified demo, in an isolated, read-only frame.
// Keep the original gestures, shaders and optical parameters. Only C chooses paths.
(()=>{
 'use strict';
 const host='https://lightstage.invalid';
 const emit=(type,data={})=>parent.postMessage({type,...data},host);
 const panel=document.getElementById('stage'),cv=document.getElementById('viewport');
 const style=document.createElement('style');
 style.textContent='body{margin:0!important;padding:0!important;display:block!important;overflow:hidden!important}body>*:not(#stage){display:none!important}#stage{display:block!important;position:fixed!important;inset:0!important;width:100%!important;height:100%!important;border-radius:0!important}#stage>*:not(#viewport):not(#loader):not(#fail){display:none!important}#viewport{display:block!important;width:100%!important;height:100%!important}';
 document.head.append(style);document.body.append(panel);
 const fail=message=>emit('error',{message:String(message).slice(0,240)});
 let busy=false,loaded=false,changed=0;
 function sync(){
   if(!loaded||busy||changed)return;
   changed=requestAnimationFrame(()=>{changed=0;emit('state',{state:window.preview.packState()})})
 }
 function watch(){
   if(window.preview&&document.body.dataset.ready==='1'){
     loaded=true;emit('ready',{state:window.preview.packState()});
   }else if(!document.getElementById('fail').hidden)fail(document.getElementById('error').textContent);
   else setTimeout(watch,140)
 }
 cv.addEventListener('webglcontextlost',()=>fail('图形设备连接中断，请重新载入样品'));
 for(const k of ['pointerup','wheel','dblclick','keydown'])window.addEventListener(k,sync);
 window.addEventListener('keydown',e=>{
   if((e.ctrlKey&&['s','o'].includes(e.key.toLowerCase()))||e.key==='Escape'){
     e.stopImmediatePropagation();e.preventDefault();emit('shortcut',{key:e.key.toLowerCase()})
   }else if(e.key===' '||e.key.toLowerCase()==='b'){
     e.preventDefault();e.stopImmediatePropagation()
   }
 },true);
 // Make a new render at the selected output resolution. Restore the preview
 // buffer and avoid changing the source parameters even in a failed export.
 async function photo(data){
   const p=window.preview,r=p.renderer,gl=r.gl,ow=cv.width,oh=cv.height;
   const {w,h}=data;
   if(![w,h].every(v=>Number.isInteger(v)&&v>=320&&v<=3200))throw Error('不支持的尺寸');
   if(busy)throw Error('上一张仍在输出');
   busy=true;cv.style.pointerEvents='none';
   let blob,state;
   try{
     const sample={...p.cfg};
     if(Number.isFinite(data.az))sample.az=data.az;
     state={...p.packState(),parameters:sample,canvas:[w,h]};
     r.resize(w,h);r.draw(sample);
     if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR||gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h)throw Error('图形设备内存不足，请调低分辨率');
     blob=await new Promise(resolve=>cv.toBlob(resolve,'image/png'));
     if(!blob||blob.size<1024)throw Error('渲染未返回有效图片');
   }finally{
     busy=false;cv.style.pointerEvents='';
     r.resize(ow,oh);r.draw(p.cfg)
   }
   emit('photo',{blob,state})
 }
 window.addEventListener('message',async e=>{
   if(e.origin!==host||e.source!==parent||!loaded)return;
   const d=e.data,p=window.preview;
   try{
     if(d.type==='export'){await photo(d);return}
     if(busy)return;
     if(d.type==='load')p.applyState(d.state);
     else if(d.type==='patch')p.applyState({...p.packState(),parameters:{...p.cfg,...d.delta}});
     else return;
     sync()
   }catch(err){fail(err.message)}
 });
 watch()
})();
