/* The worker runs the same code as the synchronous renderer, including the
   lettering bitmap. Work in strips so an export can report progress. */
(function(root){
'use strict';
function workerLoop(){
 let mask,render,request;
 self.onmessage=function({data:j}){
   if('mask' in j){mask=j.mask;return}
   // A new request replaces a cancelled frame. Only the main thread asks for
   // the next strip, so stale full-resolution frames cannot block dragging.
   if(j.s){request=j;render=LSOptics(j.s,j.w,j.h,mask,j.plate)}
   const {h,aa,tile}=request,y=j.y||0,end=Math.min(h,y+tile);
   const pixels=render(y,end,aa);
   self.postMessage({y,pixels},[pixels.buffer]);
   if(end===h)request=render=null
 }
}
// Resolve photos on the main thread. Each render owns just its cropped
// pixels, so a worker never depends on the DOM, a URL or mutable UI state.
function backdrop(s,w,h){
 if(s.transparent||!s.background||s.background.id==='studio')return null;
 const library=root.LSBackdrops;
 const cfg=library?.normalize(s.background)??root.LSScene.background(s.background);
 const look=cfg.look||['dawn','ice','ivory','dawn','gold'][s.preset];
 const resolved=library?.resolve(cfg,look)??{id:cfg.id};
 if(resolved.id==='solid'){
   const rgb=parseInt(cfg.color.slice(1),16);
   return new Uint8ClampedArray([rgb>>16,rgb>>8&255,rgb&255].map(v=>v*cfg.light/100))
 }
 const img=resolved.image;
 // A scene reopened without its session photo keeps the original studio.
 if(resolved.id==='studio'||!img?.complete||!img.naturalWidth||!img.naturalHeight)return null;
 const iw=img.naturalWidth,ih=img.naturalHeight;
 const scale=Math.max(w/iw,h/ih)*cfg.zoom/100,sw=w/scale,sh=h/scale;
 const x=(iw-sw)*(cfg.x+100)/200,y=(ih-sh)*(cfg.y+100)/200;
 const layer=document.createElement('canvas');layer.width=w;layer.height=h;
 const ctx=layer.getContext('2d',{willReadFrequently:true});
 if(!ctx)throw Error('无法创建背景画布');
 const radius=cfg.blur*Math.max(w,h)/1000;
 ctx.fillStyle=cfg.color;ctx.fillRect(0,0,w,h);
 if(cfg.light!==100)ctx.filter='brightness('+cfg.light+'%)';
 if(radius>0){
   // Blur on a smaller surface for large radii. Extend its edge texels so
   // neither the edge of the crop nor a large blur adds a translucent rim.
   const factor=Math.max(1,radius/2),a=Math.ceil(w/factor),b=Math.ceil(h/factor);
   const r=radius/factor,pad=Math.ceil(3*r),pw=a+2*pad,ph=b+2*pad;
   const tmp=document.createElement('canvas');tmp.width=pw;tmp.height=ph;
   const g=tmp.getContext('2d');
   if(!g)throw Error('无法创建虚化画布');
   g.fillStyle=cfg.color;g.fillRect(pad,pad,a,b);
   g.drawImage(img,x,y,sw,sh,pad,pad,a,b);
   g.imageSmoothingEnabled=false;
   g.drawImage(tmp,pad,pad,1,b,0,pad,pad,b);
   g.drawImage(tmp,pad+a-1,pad,1,b,pad+a,pad,pad,b);
   g.drawImage(tmp,0,pad,pw,1,0,0,pw,pad);
   g.drawImage(tmp,0,pad+b-1,pw,1,0,pad+b,pw,pad);
   g.filter='blur('+r+'px)';g.drawImage(tmp,0,0);
   ctx.drawImage(tmp,pad,pad,a,b,0,0,w,h);
   tmp.width=tmp.height=1
 }else ctx.drawImage(img,x,y,sw,sh,0,0,w,h);
 const pixels=ctx.getImageData(0,0,w,h).data;
 layer.width=layer.height=1;
 return pixels
}
function fallback(target,s,w,h){
 let plate;
 try{plate=backdrop(s,w,h)}catch{}
 drawFallback(target.getContext('2d'),s,w,h,plate)
}
function engine(view,reference,stage,frame,status){
 const mask=LSLabel(document.createElement('canvas'));
 let url;
 try{url=URL.createObjectURL(new Blob([document.getElementById('optics').textContent,'\n;(',workerLoop.toString(),')();'],{type:'text/javascript'}))}catch{}
 let noWorker=!url;
 function setStatus(text,busy=false){status.textContent=text;status.parentElement.classList.toggle('busy',busy)}
 function queue(){
   let worker=null,next=null,job=null,timer=0;
   function finish(err){
     const j=job;job=null;
     if(!next||j.interactive){if(err)j.fail(err);else j.complete(j.buf)}
     if(next){let n=next;next=null;start(n)}
   }
   function consume({y,pixels}){
     const j=job;if(!j)return;
     if(next&&!j.interactive){finish();return}
     const rows=pixels.length/(j.w*4);
     try{j.ctx.putImageData(new ImageData(pixels,j.w,rows),0,y)}catch(e){finish(e);return}
     if(j.progress)j.progress((y+rows)/j.h);
     if(job!==j)return;
     if(y+rows===j.h)finish();
     else if(worker)worker.postMessage({y:y+rows})
   }
   function direct(){
     const j=job,rows=Math.max(1,Math.min(j.tile,Math.floor(18500/j.w/j.aa)));let render,y=0;
     try{render=LSOptics(j.s,j.w,j.h,mask,backdrop(j.s,j.w,j.h))}catch(e){finish(e);return}
     function step(){
       if(job!==j)return;
       if(next&&!j.interactive){finish();return}
       try{let end=Math.min(y+rows,j.h),pixels=render(y,end,j.aa);
         let pos=y;y=end;consume({y:pos,pixels});if(y<j.h&&job===j)timer=setTimeout(step,0)
       }catch(e){finish(e)}
     }
     timer=setTimeout(step,0)
   }
   function start(j){
     job=j;
     try{
       j.buf=document.createElement('canvas');j.buf.width=j.w;j.buf.height=j.h;
       j.ctx=j.buf.getContext('2d');if(!j.ctx)throw Error('无法创建画布');
     }catch(err){finish(err);return}
     if(!worker&&!noWorker){
       try{
         const active=worker=new Worker(url);
         worker.onmessage=e=>{if(worker===active)consume(e.data)};
         worker.onerror=e=>{e.preventDefault();if(worker!==active)return;noWorker=true;worker.terminate();worker=null;if(job)direct()};
         worker.postMessage({mask})
       }catch{noWorker=true;worker?.terminate();worker=null}
     }
     if(worker){
       const {w,h,s,aa,tile}=j;
       try{
         const plate=backdrop(s,w,h),message={w,h,s,aa,tile,plate};
         try{worker.postMessage(message,plate?[plate.buffer]:[])}
         catch(err){
           // Some Canvas hosts return non-transferable pixel buffers.
           if(err.name!=='DataCloneError'||!plate?.byteLength)throw err;
           worker.postMessage(message)
         }
       }catch(err){finish(err)}
     }
     else direct();
   }
   return {submit(j){if(job)next=j;else start(j)},cancel(){worker?.terminate();worker=null;clearTimeout(timer);job=null;next=null}}
 }
 const live=queue(),still=queue(),photo=queue();
 let timer,last=0,refId=0,raf=0,current,dirty=false,fast=false,first=true,exportId=0;
 function size(s){
   let scale=Math.min(stage.clientWidth/s.width,stage.clientHeight/s.height);
   let w=Math.max(1,Math.round(s.width*scale)),h=Math.max(1,Math.round(s.height*scale));
   frame.style.width=w+'px';frame.style.height=h+'px';return [w,h]
 }
 function copy(target,buf){target.width=buf.width;target.height=buf.height;target.getContext('2d').drawImage(buf,0,0)}
 function draw(s,preview,ref=false){
   let target=ref?reference:view,q=ref?still:live,[a,b]=size(s);
   const maxSide=preview?360:Math.max(750,Math.min(1680,Math.round(Math.max(a,b)*Math.max(window.devicePixelRatio||1,1.8))));
   const factor=maxSide/Math.max(s.width,s.height);
   let w=Math.round(s.width*factor),h=Math.round(s.height*factor);
   const id=ref?++refId:++last;
   if(!ref)setStatus(preview?'交互预览':'细化画面',true);
   let state=JSON.parse(JSON.stringify(s));
   q.submit({s:state,w,h,aa:1,tile:preview?h:Math.max(8,Math.floor(24576/w)),interactive:preview,
     complete(buf){if(!preview&&id!==(ref?refId:last))return;copy(target,buf);
       if(!ref){setStatus(preview?'交互预览':'实时预览',preview);if(!preview)view.dispatchEvent(new Event('refined'))}},
     fail(){target.width=w;target.height=h;fallback(target,state,w,h);setStatus('兼容预览')}
   })
 }
 function refresh(s,quick=false){
   if(first){
     first=false;size(s);
     const k=620/Math.max(s.width,s.height);
     view.width=Math.round(s.width*k);view.height=Math.round(s.height*k);
     try{thumb(view,s)}catch{fallback(view,s,view.width,view.height)}
   }
   current=s;fast=quick;dirty=true;clearTimeout(timer);
   if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(dirty){dirty=false;draw(current,fast)}});
   if(quick)timer=setTimeout(()=>{dirty=false;draw(current,false)},150)
 }
 function compare(s){if(!s){refId++;still.cancel();return}draw(s,false,true)}
 function renderFile(s,aa,progress,done,fail){
   photo.cancel();const id=++exportId;
   photo.submit({s,w:s.width,h:s.height,aa,tile:Math.max(8,Math.floor(64000/s.width)),progress,
     complete(buf){photo.cancel();try{buf.toBlob(file=>{if(id!==exportId)return;if(file)done(file);else fail(Error('浏览器无法编码 PNG'))},'image/png')}catch(e){fail(e)}},
     fail(e){photo.cancel();fail(e)}
   })
 }
 function thumb(canvas,s){const w=canvas.width,h=canvas.height;
   canvas.getContext('2d').putImageData(new ImageData(LSOptics(s,w,h,mask,backdrop(s,w,h))(),w,h),0,0)}
 return {refresh,compare,renderFile,thumb,stop(){exportId++;photo.cancel()}}
}
root.LSEngine=engine;
})(globalThis);
