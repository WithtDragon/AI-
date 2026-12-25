"use strict";
const DEG=Math.PI/180,clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),wrap=x=>((x%360)+360)%360;
const shape=JSON.parse(document.getElementById("parameters").textContent);
const initial=Object.freeze({az:6.5,elev:12,zoom:1,x:0,y:0,key:-36,power:100,size:100,temp:5700,mm:.81,rough:.112,density:100,haze:42,tubeX:0,tubeY:0,yaw:0,ior:shape.waterIor,level:shape.level,room:0,ink:true,stem:shape.stemVisible!==false,fluid:shape.fluid!==false});
function wb(k){
    const v=k*.01;
    const r=v<=66?1:Math.min(1,1.292937*Math.pow(v-60,-.13320476));
    const g=v<=66?.39008158*Math.log(v)-.63184144:1.12989*Math.pow(v-60,-.075515);
    const b=v>=66.?1:.5432068*Math.log(v-10)-1.19625;
    return [r,g,b].map(x=>Math.pow(clamp(x,0,1),1.53));
}
class OpticalStudio{
 constructor(canvas){this.canvas=canvas;}
 async connect(){const canvas=this.canvas;
   this.canvas=canvas;
   const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,premultipliedAlpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
   if(!gl)throw Error('此设备的浏览器没有启用 WebGL 2，请在浏览器设置中打开图形加速并重启。');
   this.gl=gl;
   function shader(type,txt){
     const sh=gl.createShader(type);gl.shaderSource(sh,txt);gl.compileShader(sh);
     if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;
   }
   console.log("compiling",Math.round(performance.now()));const v=shader(gl.VERTEX_SHADER,'#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.); }');
   const f=shader(gl.FRAGMENT_SHADER,document.getElementById("shader").textContent.trim());
   console.log("linking",Math.round(performance.now()));const prog=gl.createProgram();
   gl.attachShader(prog,v);gl.attachShader(prog,f);gl.linkProgram(prog);
   const parallel=gl.getExtension("KHR_parallel_shader_compile");if(parallel)while(!gl.getProgramParameter(prog,parallel.COMPLETION_STATUS_KHR))await new Promise(done=>setTimeout(done,25));
   if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
   console.log("linked",Math.round(performance.now()));gl.useProgram(prog);gl.deleteShader(v);gl.deleteShader(f);
   const u={};for(let i=0;i<gl.getProgramParameter(prog,gl.ACTIVE_UNIFORMS);i++){
     const name=gl.getActiveUniform(prog,i).name;u[name.split("[")[0]]=gl.getUniformLocation(prog,name);
   }
   this.u=u;
   const info=gl.getExtension("WEBGL_debug_renderer_info");this.gpu=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'WebGL2';
   let random=new Uint8Array(256*256),x=174311513;
   for(let i=0;i<random.length;i++){x=(Math.imul(x,1664525)+1013904223)>>>0;random[i]=x>>>24;}
   gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
   gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,256,0,gl.RED,gl.UNSIGNED_BYTE,random);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   gl.uniform1i(u.nse,2);gl.uniform1i(u.partCount,7);gl.uniform1i(u.boxCount,5);gl.uniform4i(u.limits,6,12,shape.stem.length-1,4);
   gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.disable(gl.DITHER);
 }
 async init(){
    await this.connect();
    const gl=this.gl;
    const lut=Uint8Array.from({length:256},(_,i)=>Math.round(255*Math.pow(i/255,2.2)));
    const tmp=document.createElement('canvas'),c=tmp.getContext('2d',{willReadFrequently:true});
    const images=['front','back','pump','slope'].map(id=>document.getElementById(id+'Tex'));
    await Promise.all(images.map(im=>im.decode()));
    images.forEach((im,i)=>{
       tmp.width=im.naturalWidth;tmp.height=im.naturalHeight;
       c.clearRect(0,0,tmp.width,tmp.height);c.drawImage(im,0,0);
       const data=c.getImageData(0,0,tmp.width,tmp.height).data;
       if(i<2)for(let j=0;j<data.length;j+=4){
           const a=data[j+3]/255;
           data[j]=lut[data[j]]*a;data[j+1]=lut[data[j+1]]*a;data[j+2]=lut[data[j+2]]*a;
       }
       const unit=[0,1,3,4][i];gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
       gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,tmp.width,tmp.height,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(data.buffer));
       gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
       gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
       gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,i>=2?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
       gl.generateMipmap(gl.TEXTURE_2D);
       gl.uniform1i(this.u[['frontArt','backArt','pumpAtlas','wallSlope'][i]],unit);
    });
    const er=gl.getError();if(er)throw Error("材质上传失败 0x"+er.toString(16));
 }
 resize(w,h){
   const c=this.canvas;
   if(c.width!==w||c.height!==h){c.width=w;c.height=h;this.gl.viewport(0,0,w,h);}
 }
 draw(cfg,shiftX=0,shiftY=0){
    const gl=this.gl,u=this.u,ww=this.canvas.width,hh=this.canvas.height;
    const az=wrap(cfg.az)*DEG,el=cfg.elev*DEG,s=Math.sin(az),c=Math.cos(az),ce=Math.cos(el),se=Math.sin(el);
    const p=[s*ce*16.65,-c*ce*16.65,se*16.65];
    const r=[c,s,0],l=Math.hypot(p[0],p[1],.29-p[2]),f=[-p[0]/l,-p[1]/l,(.29-p[2])/l],up=[s*f[2],-c*f[2],ce*16.65/l];
    const a=cfg.key*DEG;
    const foc=hh*49/36*cfg.zoom;
    gl.uniform2f(u.sz,ww,hh);
    gl.uniform2f(u.phase,shiftX-cfg.x*hh,shiftY+cfg.y*hh);
    gl.uniform3fv(u.eye,p);gl.uniform3fv(u.forward,f);gl.uniform3fv(u.rightV,r);gl.uniform3fv(u.upV,up);
    gl.uniform1f(u.focal,foc);
    gl.uniform1f(u.lodBase,Math.log2(16.1*286/foc)-.32);
    gl.uniform3f(u.keyPos,13.7*Math.sin(a),-13.7*Math.cos(a),8.2);
    const rgb=wb(cfg.temp),P=cfg.power*.01,W=cfg.size*.01,k=15.3*P/(.26+.74*W*W),b=9.28*P/(.28+.72*W);
    gl.uniform3fv(u.keyCol,rgb);
    gl.uniform3fv(u.lamps,[13.7*Math.sin(a),-13.7*Math.cos(a),8.2,7.8,5.4,2.35,-6.,7.5,4.8,-3.65,-10.4,2.25,5.65*Math.sin(a),-5.65*Math.cos(a),.08]);
    gl.uniform2fv(u.widths,[2.05*W,4.86*W,1.60,13,5.5,7.5,.716,10,.702*W,9.73]);
    gl.uniform3fv(u.radiance,[...rgb.map(x=>x*k),4.86,6.51,8.995,1.01,1.19,1.31,.84,1.23,1.41,...rgb.map(x=>x*b)]);
    gl.uniform1f(u.keyPower,cfg.power*.01);
    gl.uniform1f(u.spread,cfg.size*.01);
    gl.uniform4f(u.plastic,cfg.mm/(1000*shape.unit_m),cfg.rough,cfg.density*.01,cfg.haze*.01);
    gl.uniform1f(u.ior,cfg.ior);
    gl.uniform1f(u.level,cfg.level);
    gl.uniform1i(u.room,cfg.room);
    const yaw=(shape.nozzleAngle+cfg.yaw)*DEG;
    gl.uniform2f(u.sprayDirection,Math.sin(yaw),-Math.cos(yaw));
    const pts=shape.stem,z0=pts[0][2],span=z0-pts[pts.length-1][2],[A,B]=shape.outer;
    if(!this.line)this.line=new Float32Array(3*pts.length);
    for(let i=0;i<pts.length;i++){
       const p=pts[i],w=Math.pow(Math.max(0,(z0-p[2])/span),2.5);
       const x=p[0]/A+cfg.tubeX*.01*w,y=p[1]/B+cfg.tubeY*.01*w,s=Math.max(1,Math.hypot(x,y)/.78);
       this.line[i*3]=x*A/s;this.line[i*3+1]=y*B/s;this.line[i*3+2]=p[2];
    }
    gl.uniform3fv(u.strawPose,this.line);
    gl.uniform1f(u.showInk,+cfg.ink);gl.uniform1f(u.hasStem,+cfg.stem);gl.uniform1f(u.hasLiquid,+cfg.fluid);
    gl.drawArrays(gl.TRIANGLES,0,3);
 }
}
