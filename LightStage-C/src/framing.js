/* Automatic composition measures a transparent preview. During interaction
   project the AMBRE geometry instead, without tracing rays on pointer move.
   All distances are fractions of the current frame, including copy space. */
(function (root) {
  'use strict';
  const {clamp} = LSScene;
  const shots = [
    ['正面主图', 0, 3, 75, .74, 'center'],
    ['经典斜侧', 32, 10, 68, .69, 'center'],
    ['斜上俯拍', -31, 37, 60, .69, 'center'],
    ['瓶身特写', -12, 3, 92, 1, 'center'],
    ['广告留白', 21, 8, 68, .63, 'right']
  ];

  function measure(s, edge=192) {
    const k=edge/Math.max(s.width,s.height);
    const w=Math.round(k*s.width), h=Math.round(k*s.height);
    const data=LSOptics({...s,transparent:true},w,h)();
    let l=w, r=-1, t=h, b=-1;
    for(let y=0, i=3;y<h;y++){
      for(let x=0;x<w;x++,i+=4){
        if(data[i]<128)continue;
        if(x<l)l=x; if(x>r)r=x; if(y<t)t=y; if(y>b)b=y;
      }
    }
    if(r<0)return {empty:true,cropped:false,height:0,width:0,margin:0};
    const margin=Math.min(l/w,t/h,1-(r+1)/w,1-(b+1)/h);
    return {
      empty:false, cropped:margin<.0001, margin,
      left:l/w, right:1-(r+1)/w, top:t/h, bottom:1-(b+1)/h,
      height:(b-t+1)/h, width:(r-l+1)/w,
      cx:(l+r+1)/(2*w), cy:(t+b+1)/(2*h)
    };
  }

  const round=x=>Math.round(x*10000)/10000;

  // Match both optics.js (perspective) and fallback.js (orthographic).
  // The projected envelopes enclose all visible parts, including the cap
  // when viewed from above. Shadows and reflections may run off the frame.
  function constrain(s,c=s.camera) {
    const {glass,liquid,cap}=s.parts;
    if(!glass&&!liquid&&!cap)return c;
    const aspect=s.width/s.height, factor=Math.min(1,aspect/.8);
    const yaw=c.yaw*Math.PI/180, tilt=c.pitch*Math.PI/180;
    const C=Math.cos(yaw), S=Math.sin(yaw), T=Math.sin(tilt), U=Math.cos(tilt);
    const detail=s.composition?.mode==='shot'&&s.composition.index===3;
    function limits(zoom) {
      const dist=5.36*70/24/zoom/factor, scale=.68*factor*zoom*c.focal/70/3.55;
      let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
      function point(x,y,z) {
        const dy=y-1.745, k=c.focal/24/(dist-dy*T-z*U);
        const xp=.5+x*k/aspect, yp=.479-(dy*U-z*T)*k;
        const xf=.5+x*scale/aspect, yf=.48-((y-1.775)*U-z*T)*scale;
        l=Math.min(l,xp,xf);r=Math.max(r,xp,xf);
        t=Math.min(t,yp,yf);b=Math.max(b,yp,yf);
      }
      if(detail){
        // A requested close-up may crop, but the centre of the bottle
        // body (or the cap if isolated) must remain in the middle third.
        point(0,glass?1.27:liquid?1.23:3.1,0);
      }else{
        if(glass||liquid){
          const w=glass?1.05:.947,d=glass?.48:.386;
          for(const x of [-w,w])for(const z of [-d,d]){
            const u=x*C-z*S,v=x*S+z*C;
            point(u,glass?0:.192,v);point(u,glass?2.54:2.19,v)
          }
        }
        if(cap)for(const x of [-.53,.53])for(const z of [-.53,.53]){
          point(x,2.51,z);point(x,3.55,z)
        }
      }
      // Leave a little extra for pixel rounding at thumbnail resolutions.
      const m=detail?1/3:.06;
      return {x0:Math.max(-.8,m-l), x1:Math.min(.8,1-m-r),
              y0:Math.max(-.8,b-1+m),y1:Math.min(.8,t-m)};
    }
    const fits=a=>a.x0<=a.x1&&a.y0<=a.y1;
    let zoom=c.zoom, bounds=limits(zoom);
    if(!fits(bounds)){
      // Find the largest available whole percent, keeping focal length,
      // yaw and pitch. A step back on the wheel has an immediate effect.
      let lo=50,hi=Math.floor(100*zoom);
      while(lo<hi){
        const mid=Math.ceil((lo+hi)/2);
        if(fits(limits(mid/100)))lo=mid;else hi=mid-1;
      }
      zoom=lo/100;bounds=limits(zoom);
    }
    const panX=clamp(c.panX,bounds.x0,bounds.x1),panY=clamp(c.panY,bounds.y0,bounds.y1);
    return zoom===c.zoom&&panX===c.panX&&panY===c.panY?c:{...c,zoom,panX,panY};
  }
  // Keep the chosen view direction and focal length wherever possible.
  // Measure at a centered position first, ignoring any accidental off-screen pan.
  function fit(s, height=.70, anchor='center') {
    const c={...s.camera,panX:0,panY:0,zoom:1};
    let targetWidth=anchor==='center'?.84:.63;
    const test=()=>measure({...s,camera:c},176);
    for(let pass=0;pass<6;pass++){
      const box=test();
      if(box.empty)return {...s.camera};
      const factor=box.cropped?.73:Math.min(height/box.height,targetWidth/box.width);
      if(Math.abs(factor-1)<.012)break;
      const z=clamp(round(c.zoom*factor),.5,2.5);
      if(Math.abs(z-c.zoom)<.001){
        const focal=clamp(Math.round(c.focal*factor),28,120);
        if(focal===c.focal)break;
        c.focal=focal;
      }else c.zoom=z;
    }
    const box=test();
    if(box.empty)return {...s.camera};
    const goal=anchor==='center'?.5:anchor==='right'?.875-box.width/2:.125+box.width/2;
    c.panX=round(clamp(goal-box.cx,-.8,.8));
    c.panY=round(clamp(box.cy-.48,-.8,.8));
    return constrain({...s,composition:null},c);
  }

  const cache=new Map();
  function shot(index,s) {
    const [,yaw,pitch,focal,height,anchor]=shots[index];
    const key=[index,s.width,s.height,s.parts.glass,s.parts.liquid,s.parts.cap].join('/');
    if(cache.has(key))return {...cache.get(key)};
    const base={yaw,pitch,focal,zoom:1,panX:0,panY:0};
    const camera=index===3 ? constrain({...s,composition:{mode:'shot',index}},{...base,zoom:1.45,panY:.135}) :
      fit({...s,camera:base},height,anchor);
    if(cache.size>=80)cache.delete(cache.keys().next().value);
    cache.set(key,camera);
    return {...camera};
  }

  // Merge protected controls into a proposed scene before rendering a proof,
  // applying a take or exporting. Never share editable objects with the source.
  function protect(source,next) {
    if(source.locked){
      next.locked=true;
      if(source.composition)next.composition={...source.composition};
      else delete next.composition;
      next.camera=constrain(next,{...source.camera});
    }
    if(source.lightsLocked){
      next.lightsLocked=true;
      next.lights=source.lights.map(lamp=>({...lamp}));
      next.exposure=source.exposure;
    }
    return next;
  }
  // Resizing the output resolution alone must never reframe a photograph.
  function reframe(previous, resized) {
    if(previous.locked||Math.abs(previous.width/previous.height-resized.width/resized.height)<.003)return;
    const plan=previous.composition;
    if(plan?.mode==='shot'){
      resized.camera=shot(plan.index,resized);
      return;
    }
    if(plan?.mode==='fit'){
      resized.camera=fit(resized,plan.height,plan.anchor);
      return;
    }
    const box=measure(previous,256);
    if(box.empty||box.cropped)return; // preserve intentional manual crops
    const camera=fit(resized,clamp(box.height,.1,.86));
    const next=measure({...resized,camera},220);
    if(next.empty)return;
    const safeX=Math.max(0,(1-next.width)/2-.055);
    const safeY=Math.max(0,(1-next.height)/2-.055);
    camera.panX=round(clamp(camera.panX+clamp(box.cx-.5,-safeX,safeX),-.8,.8));
    camera.panY=round(clamp(camera.panY+.48-.5-clamp(box.cy-.5,-safeY,safeY),-.8,.8));
    resized.camera=camera;
  }
  function diagnosis(scene, box=measure(scene)){
    if(box.empty){
      const allOff=!scene.parts.glass&&!scene.parts.liquid&&!scene.parts.cap;
      return {kind:'empty',text:allOff?'未显示商品，请开启瓶身或瓶盖':'商品已移出画面',canFit:!allOff};
    }
    if(box.cropped){
      return {kind:'crop',text:scene.composition?.index===3?'特写构图 · 保留局部裁切':'商品触及边缘，请确认裁切',canFit:true};
    }
    if(box.margin<.05)return {kind:'tight',text:'商品距边缘不足 5%',canFit:true};
    return {kind:'ok',text:'主体高度约 '+Math.round(box.height*100)+'%',canFit:false};
  }
  root.LSFraming={measure,fit,shots,shot,reframe,diagnosis,constrain,protect};
})(globalThis);
