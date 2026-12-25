'use strict';
// WebGL2 renderer for the fitted 3D Gaussian field. All photographs are isolated in the proof pane.
class FieldRenderer {
  constructor(canvas,meta){
    this.cv=canvas; this.cfg=meta; this.frames=0;
    const gl=canvas.getContext('webgl2',{alpha:true,depth:false,stencil:false,antialias:false,
      premultipliedAlpha:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    if(!gl)throw new Error('当前浏览器未启用 WebGL 2，请在新版 Edge 或 Chrome 中启用图形加速后重试。');
    if(meta.knots.length>gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS))throw new Error('这台设备可用的纹理层数量不足。');
    this.gl=gl;
    const vert='#version 300 es\n'+
    'precision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DArray;\n'+
    'layout(location=0) in uint id;\n'+
    'uniform sampler2D center,covA,covB;\n'+
    'uniform sampler2DArray clr;\n'+
    'uniform vec3 r0,r1,r2,tr;\nuniform vec2 size,offset;\nuniform float focal,aa;\n'+
    'uniform int dots,ki[12];\nuniform float kw[12];\n'+
    'out vec2 uv;\nflat out vec4 rgba;\n'+
    'void main(){\n'+
    ' ivec2 idx=ivec2(int(id)&1023,int(id)>>10);\n'+
    ' vec4 pt=texelFetch(center,idx,0);\n'+
    ' vec3 q=vec3(dot(r0,pt.xyz),dot(r1,pt.xyz),dot(r2,pt.xyz))+tr;\n'+
    ' vec2 x=q.xy/q.z, pixel=x*focal+offset;\n'+
    ' gl_Position=vec4(3.,3.,0.,1.); uv=vec2(0.);rgba=vec4(0.);gl_PointSize=1.;\n'+
    ' if(q.z<.1 || pixel.x < -56. || pixel.y < -56. || pixel.x>size.x+56. || pixel.y>size.y+56.)return;\n'+
    ' if(dots==1){if(id%5u!=0u)return; gl_PointSize=clamp(aa*1.2,1.,3.4);}\n'+
    ' else{\n'+
    '   vec4 d=texelFetch(covA,idx,0);vec2 e=texelFetch(covB,idx,0).xy;\n'+
    '   mat3 cov=mat3(d.x,d.y,d.z,d.y,d.w,e.x,d.z,e.x,e.y);\n'+
    '   vec3 jx=(r0-x.x*r2)*(focal/q.z),jy=(r1-x.y*r2)*(focal/q.z);\n'+
    '   float ax=sqrt(max(.3,dot(jx,cov*jx)+.3));\n'+
    '   float b=dot(jx,cov*jy)/ax, ay=sqrt(max(.001,dot(jy,cov*jy)+.3-b*b));\n'+
    '   uv=vec2((gl_VertexID&1)==0?-3.28:3.28,(gl_VertexID&2)==0?-3.28:3.28);\n'+
    '   pixel+=vec2(ax*uv.x,b*uv.x+ay*uv.y);\n'+
    ' }\n'+
    ' vec3 c=vec3(0.);\n'+
    ' for(int j=0;j<12;j++){ if(kw[j]>0.) c+=kw[j]*texelFetch(clr,ivec3(idx,ki[j]),0).rgb; }\n'+
    ' c=c*1.28-.14;\n'+
    ' rgba=dots==1 ? vec4(c*.8+vec3(.105,.182,.19),.76) : vec4(c,pt.w);\n'+
    ' gl_Position=vec4((pixel/size*2.-1.)*vec2(1.,-1.),0.,1.);\n'+
    '}';
    const frag='#version 300 es\nprecision highp float;\nin vec2 uv;\nflat in vec4 rgba;\nout vec4 pix;\n'+
    'void main(){float a=min(.99,rgba.a*exp(-.5*dot(uv,uv))); if(a<1./255.)discard; pix=vec4(rgba.rgb*a,a);}';
    const shader=(type,src)=>{
      const s=gl.createShader(type); gl.shaderSource(s,src);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error('着色器编译失败 '+gl.getShaderInfoLog(s));
      return s;
    };
    let p=gl.createProgram();
    gl.attachShader(p,shader(gl.VERTEX_SHADER,vert));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,frag));
    gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
    this.p=p;gl.useProgram(p);
    this.u={};for(const id of ['center','covA','covB','clr','r0','r1','r2','tr','offset','size','focal','aa','dots','ki','kw'])this.u[id]=gl.getUniformLocation(p,id);
    this.order=new Uint32Array(meta.N);this.bins=new Uint32Array(65536);this.keys=new Uint16Array(meta.N);
    this.buffer=gl.createBuffer();this.va=gl.createVertexArray();
    gl.bindVertexArray(this.va);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,this.order.byteLength,gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);gl.vertexAttribIPointer(0,1,gl.UNSIGNED_INT,4,0);gl.vertexAttribDivisor(0,1);
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.DITHER);
    this.hdr=!!gl.getExtension('EXT_color_buffer_float');
    if(this.hdr){
      let comp=gl.createProgram();
      gl.attachShader(comp,shader(gl.VERTEX_SHADER,'#version 300 es\nvoid main(){ gl_Position=vec4(float(gl_VertexID==1?3:-1),float(gl_VertexID==2?3:-1),0.,1.);}'));
      gl.attachShader(comp,shader(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float;\nuniform highp sampler2D surface;\nout vec4 color;\nvoid main(){color=texelFetch(surface,ivec2(gl_FragCoord.xy),0);}'));
      gl.linkProgram(comp);this.comp=comp;
      gl.useProgram(comp);gl.uniform1i(gl.getUniformLocation(comp,'surface'),4);gl.useProgram(p);
      this.fbo=gl.createFramebuffer();this.renderbuf=gl.createTexture();
    }
  }
  async init(notify){
    let gl=this.gl,cfg=this.cfg;
    if(typeof DecompressionStream==='undefined')throw new Error('浏览器版本过低，请用新版 Edge 或 Chrome 离线打开。');
    let decode=async name=>{
      let inf=cfg[name],packed=new Uint8Array(inf.len),start=0;
      for(let key of inf.ids){
        let el=document.getElementById(key),s=el.textContent;
        if(typeof Uint8Array.fromBase64==='function'){
          let arr=Uint8Array.fromBase64(s);packed.set(arr,start);start+=arr.length;
        }else{
          let a=atob(s);for(let i=0;i<a.length;i++)packed[start++]=a.charCodeAt(i);
        }
        el.remove();
      }
      if(start!==inf.len)throw new Error('文件内容不完整，请核对文件大小。');
      let out=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      if(out.byteLength!==inf.bytes)throw new Error('模型数据长度异常。');
      return out;
    };
    const upload=(name,unit,format,internal,type,arr,layers=0)=>{
      const t=layers?gl.TEXTURE_2D_ARRAY:gl.TEXTURE_2D;
      gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(t,gl.createTexture());
      gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
      gl.texParameteri(t,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(t,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.texParameteri(t,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(t,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      if(layers)gl.texImage3D(t,0,internal,cfg.W,cfg.H,layers,0,format,type,arr);
      else gl.texImage2D(t,0,internal,cfg.W,cfg.H,0,format,type,arr);
      gl.uniform1i(this.u[name],unit);
      let code=gl.getError();if(code)throw new Error('显存资源分配失败，WebGL 错误 '+code);
    };
    this.xyz=new Float32Array(await decode('center'));
    upload('center',0,gl.RGBA,gl.RGBA32F,gl.FLOAT,this.xyz);notify(20);
    upload('covA',1,gl.RGBA,gl.RGBA32F,gl.FLOAT,new Float32Array(await decode('covA')));notify(32);
    upload('covB',2,gl.RG,gl.RG32F,gl.FLOAT,new Float32Array(await decode('covB')));notify(43);
    const bytes=new Uint8Array(await decode('color'));notify(73);
    const stride=cfg.W*cfg.H*3;
    for(let i=stride;i<bytes.length;i++)bytes[i]+=bytes[i-stride];
    upload('clr',3,gl.RGB,gl.RGB8,gl.UNSIGNED_BYTE,bytes,cfg.knots.length);
    notify(96);
  }
  size(w,h){
    const gl=this.gl;
    if(this.lastW===w&&this.lastH===h)return;
    this.lastW=this.cv.width=w;this.lastH=this.cv.height=h;
    if(this.hdr){
      gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.renderbuf);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.renderbuf,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)this.hdr=false;
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    gl.viewport(0,0,w,h);
  }
  weights(az,el){
    const list=this.cfg.knots.map(([a,b],i)=>{
      let dd=((az-a+900)%360-180)**2;
      return [dd+(.65*(el-b))**2,i];
    }).sort((x,y)=>x[0]-y[0]);
    let idx=new Int32Array(12),w=new Float32Array(12),total=0;
    let rate=-.5/(1.84**2+.30*list[0][0]);
    const floor=Math.exp((list[12][0]-list[0][0])*rate);
    for(let i=0;i<12;i++){
      let f=Math.exp((list[i][0]-list[0][0])*rate)-floor;
      if(f<=.00001)continue;w[i]=f;idx[i]=list[i][1];total+=f;
    }
    if(total<1e-9){idx[0]=list[0][1];w[0]=1.;total=1;}
    for(let i=0;i<12;i++)w[i]/=total;
    this.gl.uniform1iv(this.u.ki,idx);this.gl.uniform1fv(this.u.kw,w);
  }
  sort(r){
    if(this.dir&&this.dir.every((a,i)=>Math.abs(a-r[i])<1e-8))return;
    this.dir=r.slice();
    const a=this.xyz,order=this.order,count=this.bins,idx=this.keys,n=order.length;
    // Back-to-front, stable counting sort on the view-axis depth.
    count.fill(0);
    const sx=-r[0]*6210,sy=-r[1]*6210,sz=-r[2]*6210;
    for(let i=0,j=0;i<n;i++,j+=4){
      const val=(a[j]*sx+a[j+1]*sy+a[j+2]*sz+32768)|0;
      idx[i]=val; count[val]++;
    }
    for(let j=0,acc=0;j<count.length;j++){const c=count[j];count[j]=acc;acc+=c;}
    for(let i=0;i<n;i++)order[count[idx[i]]++]=i;
    const gl=this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,order);
  }
  paint(c,w,h,dots=false,ref=false,aa=1){
    const gl=this.gl,u=this.u;
    this.size(w,h);
    gl.useProgram(this.p);gl.bindVertexArray(this.va);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.hdr?this.fbo:null);
    gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    if(ref)gl.clearColor(.084,.097,.11,1);else gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT);this.sort(c.r[2]);
    this.weights(c.az,c.el);
    for(let i=0;i<3;i++)gl.uniform3fv(u['r'+i],c.r[i]);
    gl.uniform3fv(u.tr,c.t);gl.uniform2f(u.size,w,h);
    gl.uniform2f(u.offset,c.cx+.5,c.cy+.5);gl.uniform1f(u.focal,c.f);gl.uniform1f(u.aa,aa);
    gl.uniform1i(u.dots,dots?1:0);
    gl.drawArraysInstanced(dots?gl.POINTS:gl.TRIANGLE_STRIP,0,dots?1:4,this.cfg.N);
    if(this.hdr){
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.BLEND);
      gl.useProgram(this.comp);gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    this.frames++;
    if(this.frames===1){let code=gl.getError();if(code)throw new Error('绘制出错 '+code);}
  }
}
function orbitCamera(az,el,w,h,z=1,panX=0,panY=0){
  let a=az*Math.PI/180,e=el*Math.PI/180,c=Math.cos(a),d=Math.sin(a),g=Math.cos(e),s=Math.sin(e);
  return {az,el,r:[[c,d,0],[d*s,-c*s,-g],[-d*g,c*g,-s]],t:[0,0,16],
    f:h*1.385*z,cx:w/2+panX,cy:h*.531+panY};
}
