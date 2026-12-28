// Offline GLB stills. B's exports use one indexed primitive, with vertex colour
// or an embedded UV atlas. Never follow model-supplied URIs or run viewer HTML.
(function(root){
'use strict';
const limit=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const valid=(condition,why='GLB 数据不完整或格式不正确')=>{if(!condition)throw Error(why)};
const integer=x=>Number.isSafeInteger(x)&&x>=0;
function imageDimensions(bytes,mime){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(mime==='image/png'&&bytes.length>=33&&d.getUint32(0)===0x89504e47&&d.getUint32(4)===0x0d0a1a0a&&d.getUint32(12)===0x49484452)
  return [d.getUint32(16),d.getUint32(20)];
 if(mime==='image/jpeg'&&bytes.length>=11&&d.getUint16(0)===0xffd8){
  for(let p=2;p+9<bytes.length;){
   if(bytes[p++]!==255)break;
   while(bytes[p]===255)p++;
   const tag=bytes[p++];
   if(p+7>=bytes.length||tag===218||tag===217)break;
   if([192,193,194].includes(tag))return [d.getUint16(p+5),d.getUint16(p+3)];
   const len=d.getUint16(p);if(len<2)break;p+=len
  }
 }
 throw Error('仅支持内嵌 PNG 或 JPEG 贴图')
}
function parse(buffer){
 valid(buffer instanceof ArrayBuffer&&buffer.byteLength>=36&&buffer.byteLength<=128*1024*1024,'请选择不超过 128 MiB 的 GLB 2.0 文件');
 const d=new DataView(buffer),u=k=>d.getUint32(k,true);
 valid(u(0)===0x46546c67&&u(4)===2&&u(8)===buffer.byteLength&&u(16)===0x4e4f534a,'请打开 B 输出的 GLB 2.0 模型');
 const len=u(12),base=len+28;
 valid(len>0&&len<=2**21&&len%4===0&&base<=buffer.byteLength&&u(base-4)===0x004e4942&&u(base-8)===buffer.byteLength-base);
 const json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,20,len)));
 valid(json?.asset?.version==='2.0'&&json.buffers?.length===1&&json.meshes?.length===1&&json.meshes[0].primitives?.length===1,
  '请提供单网格、单图元的 GLB，例如 B 的 Photo_color.glb');
 const src=json.buffers[0],p=json.meshes[0].primitives[0],a=p.attributes;
 valid(integer(src.byteLength)&&base+src.byteLength<=buffer.byteLength&&buffer.byteLength-base-src.byteLength<=3);
 valid(!('uri' in src)&&(!json.images||Array.isArray(json.images)&&json.images.every(im=>!('uri' in im))),'只支持内嵌模型和贴图，请勿引用外部文件');
 valid(a&&integer(a.POSITION)&&integer(p.indices)&&(p.mode??4)===4&&!p.targets&&!p.extensions&&!json.extensionsRequired?.length&&!json.skins?.length&&!json.animations?.length,
  '仅支持未压缩、无动画的索引三角网格');
 const nodes=json.nodes||[],unit=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
 const same=(v,u)=>v===undefined||Array.isArray(v)&&v.length===u.length&&v.every((x,i)=>x===u[i]);
 valid(Array.isArray(nodes)&&nodes.filter(n=>n.mesh!==undefined).length<=1&&nodes.every(n=>
   (n.mesh===undefined||n.mesh===0)&&same(n.matrix,unit)&&same(n.translation,[0,0,0])&&same(n.rotation,[0,0,0,1])&&same(n.scale,[1,1,1])),
   '请先将变换应用到网格，并导出单个静态物体');
 function block(id){
  valid(integer(id));const v=json.bufferViews?.[id],offset=v?.byteOffset??0;
  valid(v&&v.buffer===0&&integer(v.byteLength)&&integer(offset)&&offset+v.byteLength<=src.byteLength&&!v.extensions);
  return {start:base+offset,size:v.byteLength,stride:v.byteStride}
 }
 function read(key,types,allowed,count){
  const id=key==='indices'?p.indices:a[key],ac=json.accessors?.[id];
  valid(integer(id)&&ac&&!ac.sparse&&types.includes(ac.type)&&allowed.includes(ac.componentType),'不支持的网格数据 · '+key);
  const ix=key==='indices',n=ac.count,axes=ac.type==='SCALAR'?1:Number(ac.type[3]);
  valid(integer(n)&&n>0&&n<=(ix?12000000:2000000)&&(!count||count===n),'网格过大或属性数量不一致');
  const v=block(ac.bufferView),delta=ac.byteOffset??0;
  const T=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[ac.componentType];
  const bytes=T.BYTES_PER_ELEMENT,stride=v.stride??bytes*axes;
  valid(integer(delta)&&integer(stride)&&stride>=axes*bytes&&stride<=252&&stride%bytes===0&&(v.start+delta)%bytes===0&&delta+stride*(n-1)+axes*bytes<=v.size);
  const data=new T(buffer,v.start+delta,(n-1)*stride/bytes+axes);
  if(ix){valid(!ac.normalized&&axes===1&&stride===bytes&&n%3===0);return data}
  const linear=T===Float32Array,k=linear?1:1/(bytes===1?255:65535);
  const channels=key==='COLOR_0'?3:axes,out=new Float32Array(n*channels);
  for(let i=0,h=0;i<n;i++){
   const off=i*(stride/bytes);
   for(let j=0;j<channels;j++){
    let val=data[off+j]*k;
    valid(Number.isFinite(val)&&Math.abs(val)<=1e8,'网格坐标或颜色异常');
    if(key==='COLOR_0'){
     val=limit(val,0,1);
     // Trimesh stores the projected photo's sRGB bytes directly. The local
     // silhouette preview writes float linear colours instead.
     if(linear)val=val<=.0031308?12.92*val:1.055*val**(1/2.4)-.055
    }
    out[h++]=val
   }
  }
  return out
 }
 const pos=read('POSITION',['VEC3'],[5126]),n=pos.length/3,idx=read('indices',['SCALAR'],[5121,5123,5125]);
 for(let i=0;i<idx.length;i++)valid(idx[i]<n,'三角面索引越界');
 const low=[Infinity,Infinity,Infinity],high=low.map(x=>-x);
 for(let i=0;i<pos.length;i++){const j=i%3;low[j]=Math.min(low[j],pos[i]);high[j]=Math.max(high[j],pos[i])}
 const mid=high.map((x,j)=>(x+low[j])/2),ext=high.map((x,j)=>(x-low[j])/2),span=Math.max(...ext);
 valid(span>1e-9&&ext.filter(x=>x>1e-9).length>=2,'模型缺少有效表面');
 for(let i=0;i<pos.length;i++)pos[i]=(pos[i]-mid[i%3])/span;
 const norm=a.NORMAL!==undefined?read('NORMAL',['VEC3'],[5126],n):new Float32Array(pos.length);
 if(a.NORMAL===undefined){
  for(let i=0;i<idx.length;i+=3){
   const x=3*idx[i],y=3*idx[i+1],z=3*idx[i+2];
   for(let j=0;j<3;j++){
    const u=(j+1)%3,v=(j+2)%3;
    const cross=(pos[y+u]-pos[x+u])*(pos[z+v]-pos[x+v])-(pos[y+v]-pos[x+v])*(pos[z+u]-pos[x+u]);
    norm[x+j]+=cross;norm[y+j]+=cross;norm[z+j]+=cross
   }
  }
 }
 const rgb=a.COLOR_0!==undefined?read('COLOR_0',['VEC3','VEC4'],[5126,5121,5123],n):null;
 let uv=null,map=null;
 const mat=json.materials?.[p.material]?.pbrMetallicRoughness;
 if(mat?.baseColorTexture||json.images?.length){
  const t=mat?.baseColorTexture||{index:0},im=json.images?.[json.textures?.[t.index]?.source??0];
  valid(im&&integer(t.index)&&(t.texCoord??0)===0&&a.TEXCOORD_0!==undefined,'请使用带内嵌 UV 贴图的 GLB');
  uv=read('TEXCOORD_0',['VEC2'],[5126,5121,5123],n);
  const v=block(im.bufferView),data=new Uint8Array(buffer,v.start,v.size);
  const [w,h]=imageDimensions(data,im.mimeType);
  valid(w>0&&h>0&&w<=8192&&h<=8192&&w*h<=16777216,'贴图过大，请先缩小到 4096 × 4096 以内');
  map=new Blob([data],{type:im.mimeType})
 }
 return {pos,norm,rgb,uv,map,idx,half:ext.map(v=>v/span)}
}

// Sample triangle centroids, weighted by their surface area. The UV atlas may
// contain large unused margins, so only sample coordinates belonging to faces.
function surfaceColor(src,image){
 const {pos,idx,uv,rgb}=src;
 if(!image&&!rgb)return null;
 let pixels=null;
 if(image){
  const cv=document.createElement('canvas');cv.width=cv.height=256;
  const ctx=cv.getContext('2d');ctx.drawImage(image,0,0,256,256);
  pixels=ctx.getImageData(0,0,256,256).data
 }
 const sum=[0,0,0],step=3*Math.ceil(idx.length/(3*4096));
 let area=0;
 for(let i=0;i<idx.length;i+=step){
  const ia=idx[i],ib=idx[i+1],ic=idx[i+2],a=ia*3,b=ib*3,c=ic*3;
  const x=pos[b]-pos[a],y=pos[b+1]-pos[a+1],z=pos[b+2]-pos[a+2];
  const u=pos[c]-pos[a],v=pos[c+1]-pos[a+1],w=pos[c+2]-pos[a+2];
  const weight=Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u);
  if(!weight)continue;
  if(pixels){
   const coord=k=>limit(Math.floor((uv[2*ia+k]+uv[2*ib+k]+uv[2*ic+k])*256/3),0,255);
   const px=4*(coord(0)+256*coord(1));
   if(pixels[px+3]<16)continue;
   for(let k=0;k<3;k++)sum[k]+=pixels[px+k]*weight
  }else{
   for(let k=0;k<3;k++)sum[k]+=(rgb[a+k]+rgb[b+k]+rgb[c+k])*85*weight
  }
  area+=weight
 }
 return area?sum.map(x=>limit(Math.round(x/area),0,255)):null
}

// Per-frame studio light and backdrop. The soft contact shadow is a stylised
// footprint; baked highlights in a source photograph cannot be removed here.
const vertex=`
layout(location=0) in vec3 p;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 colour;
layout(location=3) in vec2 uv;
uniform mat3 rot;
uniform vec4 frame;
uniform float mirrorBase;
out vec3 N,C;
out vec2 T;
out float heightAbove;
void main(){
 vec3 q=rot*p;
 heightAbove=q.y+mirrorBase;
 if(mirrorBase>0.)q.y=-mirrorBase-heightAbove;
 gl_Position=vec4(q.xy*frame.xy+frame.zw,-q.z*.44,1.);
 N=rot*normal; C=colour; T=uv;
}`;
const fragment=`
in vec3 N,C;
in vec2 T;
in float heightAbove;
uniform sampler2D atlas;
uniform int kind,stage;
uniform vec3 lamp,fillLamp,rimLamp,accent,finish;
uniform float brightness,mirrorBase;
out vec4 result;
void main(){
 vec3 n=dot(N,N)>0.00000001?normalize(N):vec3(0.,0.,1.);
 if(n.z<0.)n=-n;
 float d=max(0.,dot(lamp,n));
 vec3 h=lamp+vec3(0.,0.,1.);
 h*=inversesqrt(max(dot(h,h),.000001));
 float gloss=1.-finish.z;
 float spec=pow(max(0.,dot(n,h)),8.+100.*gloss*gloss)*(.32+1.36*gloss);
 // Broad fill preserves the texture's baked illumination. An independently
 // placed strip light brightens the facing edge and a glancing specular band.
 float fillDiffuse=clamp(.36+.64*dot(n,fillLamp),0.,1.);
 float fillEnergy=finish.y*(.67+.48*fillDiffuse);
 float edge=pow(max(0.,1.-abs(n.z)),2.);
 float rimDiffuse=clamp(.20+.80*dot(n,rimLamp),0.,1.);
 float rim=edge*finish.x*(.17+.97*rimDiffuse);
 float bounce=rimDiffuse*rimDiffuse*finish.x;
 vec3 rimH=rimLamp+vec3(0.,0.,1.);
 rimH*=inversesqrt(max(dot(rimH,rimH),.000001));
 float strip=pow(max(0.,dot(n,rimH)),9.+32.*gloss)*finish.x;
 vec3 albedo=kind==2?texture(atlas,T).rgb:(kind==1?C:vec3(.84,.84,.84));
 vec3 c;
 if(stage>0){
  // A broad key and a narrow rim retain some of the original albedo on
  // projected photos, while allowing rear lights to pick out one side.
  float side=pow(max(0.,dot(vec3(abs(n.x),n.y,n.z),normalize(vec3(.97,.13,.15)))),6.);
  float top=smoothstep(.2,1.,n.y);
  vec3 tint=mix(vec3(1.),accent,stage==4?.12:.48);
  float base=(kind==0?.30:.64)*fillEnergy;
  float key=(kind==0?.68:.38)*(stage==4?.45+.55*d:.13+.87*d)*brightness;
  c=albedo*(base+key*tint+top*.14*brightness);
  c+=tint*(.14*spec+.09*top)*brightness;
  c+=accent*(.19*rim+.06*bounce+side*finish.x*(.27+.91*rimDiffuse)*(stage==1?.32:.19)+.105*strip);
  c-=max(vec3(0.),c-.88)*.55;
 }else if(kind==0){
  c=albedo*(.28*fillEnergy+.15*n.y+.16*bounce+.68*d*brightness)+.2*spec*brightness+accent*(.11*rim+.07*bounce+.11*strip);
 }else{
  c=albedo*(.74*fillEnergy+.08*n.y+brightness*(.35*d+.052)+.06*bounce)+.055*spec*brightness+accent*(.095*rim+.075*strip);
 }
 float alpha=mirrorBase>0.?.41*(1.-smoothstep(.0,.58,heightAbove)):1.;
 result=vec4(c,alpha);
}`;
const sheetV=`
out vec2 xy;
void main(){
 xy=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 gl_Position=vec4(xy,.99,1.);
}`;
const sheetF=`
in vec2 xy;
uniform vec4 frame;
uniform vec3 air,halo,floorTint,lamp;
uniform vec2 foot;
uniform float brightness;
uniform int stage;
uniform int sheetKind;
uniform highp sampler2D photo;
uniform vec3 paper;
uniform vec4 crop;
uniform vec3 kernel;
uniform float sheetExposure;
out vec4 result;
float bell(float x){return exp(-x*x);}
float seed(vec2 p){
 vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
 a+=dot(a,a.yzx+33.33);
 return fract((a.x+a.y)*a.z);
}
float cellNoise(vec2 p){
 vec2 i=floor(p),q=fract(p);
 q=q*q*(3.-2.*q);
 return mix(mix(seed(i),seed(i+vec2(1,0)),q.x),mix(seed(i+vec2(0,1)),seed(i+1.),q.x),q.y);
}
float leaves(vec2 q){
 q+=vec2(q.y*.39,-q.x*.61);
 return smoothstep(.38,.72,.69*cellNoise(q*vec2(6.,13.))+.31*cellNoise(q*vec2(17.,23.)));
}
float caustic(vec2 q){
 q+=.28*vec2(sin(q.y*2.+q.x),cos(q.x*2.-q.y));
 float wave=sin(q.x*1.7)+sin(q.y*1.6)+.64*cos(2.6*q.x+1.1*q.y);
 return bell(5.2*wave)*.7+bell(1.8*wave)*.3;
}
vec3 studioSheet(vec2 p,vec2 f){
 float ramp=smoothstep(-1.2,.85,xy.y);
 vec3 c=mix(floorTint,air,ramp);
 float spot=length((xy-vec2(-lamp.x*.6,.08))*vec2(.74,.92));
 c=mix(c,halo,exp(-spot*spot*1.42)*(.66+.17*brightness));
 float table=1.-smoothstep(.13,.26,f.y);
 vec2 q=xy;
 float side=lamp.x<0.?-1.:1.;
 q.x*=side;
 if(stage==1){
  // Black lacquer floor below two warm vertical soft boxes.
  float pillars=bell((abs(q.x)-.74+.042*q.y)*12.);
  float crown=bell((q.y-.97)*1.9)*bell(q.x*1.65);
  vec3 wall=air+halo*(.11*crown+.12*pillars+.22*bell(spot*1.7));
  vec3 tableCol=floorTint+halo*(.18*bell(f.y*6.)+.11*pillars+.045*bell(p.x*1.7));
  c=mix(wall,tableCol,table);
  c+=halo*.11*bell((f.y-.19)*67.);
 }else if(stage==2){
  // Irregular triangular panes and frosted highlights, outside the silhouette.
  vec2 k=(q+vec2(.37*q.y,.0))*vec2(3.6,2.4);
  vec2 tile=floor(k),u=fract(k);
  float triangle=step(u.x,u.y);
  float pane=seed(tile+triangle*8.1);
  float edge=bell(55.*abs(u.x-u.y))+bell(55.*min(u.x,1.-u.x));
  float weight=smoothstep(.25,1.05,abs(q.x)+.42*abs(q.y));
  c+=halo*(.22*(pane-.5)+.12*edge)*weight;
  c+=halo*.14*bell((q.x+.37*q.y-.5)*4.);
  c=mix(c,mix(floorTint,halo,.34+.18*bell(f.x)),table*.77);
 }else if(stage==3){
  // A warm gobo on the back wall and fine tangential grain on the tabletop.
  float branch=leaves(q+vec2(lamp.y*.37,.0));
  float window=bell((q.x-.45*q.y-.14)*1.5);
  float shadow=branch*smoothstep(.0,1.24,abs(q.x)+.52*abs(q.y));
  vec3 wall=c*(1.-.38*shadow)+halo*.18*window;
  float grain=cellNoise(f*vec2(3.,48.))*.062+cellNoise(f*vec2(7.,150.))*.042;
  vec3 wood=floorTint+halo*(grain+.22*window-.1*shadow);
  c=mix(wall,wood,1.-smoothstep(.17,.19,f.y));
 }else if(stage==4){
  // Broad diffuse light on a sculpted plaster cyclorama.
  float arch=length(vec2(q.x-.37,max(q.y-.08,0.))/.72);
  float cut=1.-smoothstep(.99,1.005,arch);
  c*=.92+.08*cut-.072*bell((arch-.98)*14.)*cut;
  c+=halo*.031*smoothstep(-.3,.65,q.x-q.y*.52);
  c=mix(c,mix(floorTint,halo,.26+.29*bell(f.x*.65)),1.-smoothstep(.17,.18,f.y));
 }else if(stage==5){
  // A still underwater caustic field on a blue sweep, with overhead shafts.
  float shaft=cellNoise(vec2((q.x-.32*q.y)*10.,.8));
  float ripple=caustic(q*vec2(5.2,8.3));
  float water=caustic(vec2(f.x*2.8,f.y*14.));
  c*=.68+.11*q.y;
  c+=halo*((.23*shaft+.12*ripple)*smoothstep(-.54,1.,q.y));
  c=mix(c,floorTint+halo*(.11+.28*water+.08*shaft),table*.88);
 }
 if(stage>0)c*=.89+.095*brightness+.035*lamp.y;
 return c;
}
vec3 photoSheet(){
 // Browser images upload top row first. Convert NDC to top-left UVs before
 // the cover crop, so moving down the source is positive in the UI.
 vec2 uv=(xy*vec2(.5,-.5)+.5)*crop.xy+crop.zw;
 vec4 color=textureLod(photo,uv,kernel.z);
 if(kernel.x>0.){
  // A Gaussian stencil at the matching mip level. Trilinear filtering
  // smooths fine edges without a radius-dependent loop on large exports.
  vec2 dx=vec2(kernel.x,0.),dy=vec2(0.,kernel.y);
  color*=.25;
  color+=.125*(textureLod(photo,uv+dx,kernel.z)+textureLod(photo,uv-dx,kernel.z)
              +textureLod(photo,uv+dy,kernel.z)+textureLod(photo,uv-dy,kernel.z));
  color+=.0625*(textureLod(photo,uv+dx+dy,kernel.z)+textureLod(photo,uv-dx-dy,kernel.z)
               +textureLod(photo,uv+dx-dy,kernel.z)+textureLod(photo,uv-dx+dy,kernel.z));
 }
 return color.rgb+(1.-color.a)*paper;
}
void main(){
 vec2 p=(xy-frame.zw)/frame.xy;
 vec2 f=vec2(p.x/max(foot.x,.01),p.y+foot.y);
 vec3 c;
 if(sheetKind==2)c=photoSheet();
 else if(sheetKind==1)c=paper;
 else c=studioSheet(p,f);
 c*=sheetExposure;
 float a=exp(-2.*(f.x*f.x+pow(abs(f.y)/.115,2.)));
 float b=exp(-1.76*dot(vec2(f.x+lamp.x*.9,(f.y-.044)/.141),vec2(f.x+lamp.x*.9,(f.y-.044)/.141)));
 float contact=exp(-1.8*(f.x*f.x+pow(abs(f.y)/.036,2.)));
 c*=1.-min(.8,.25*a+.26*contact+.15*b*brightness);
 float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
 result=vec4(c+(sheetKind==0?(noise-.5)/255.:0.),1.);
}`;
// Freeze a reference to the requested photograph when enqueuing a frame.
// Never silently substitute a procedural backdrop for an unavailable photo.
function background(raw){
 // GLB frames always carry their own lighting look, including queued exports.
 const {look,...config}=root.LSBackdrops.normalize(raw);
 return config
}
function resolveSheet(state,look){
 const config=background(state.background),{id,image}=root.LSBackdrops.resolve(config,look.id);
 const expected=config.id==='auto'?(look.stage?look.id:'studio'):config.id;
 valid(id===expected,'背景尚未就绪，请等待加载完成或重新选择背景');
 const kind=id==='studio'?0:id==='solid'?1:2;
 if(kind===2)valid(image?.complete&&image.naturalWidth&&image.naturalHeight,'背景照片未加载，请重新选择');
 return {config,id,kind,image,source:image&&(image.currentSrc||image.src)}
}
// The vertex shader uses an orthographic projection. Project the half extents
// through the same matrix for both the interaction limits and the render pass.
// In normal framing the widest/tallest dimension occupies 80% at zoom 100,
// or 92% at zoom 115. Only explicit detail shots can cross the safe inset.
const maxZoom=115;
function cameraFrame(s,half,w,h){
 const rad=Math.PI/180,t=s.view*rad,r=s.pitch*rad;
 const a=Math.cos(t),b=Math.sin(t),c=Math.cos(r),d=Math.sin(r);
 const [X,Y,Z]=half,W=Math.abs(a)*X+Math.abs(b)*Z,H=c*Y+Math.abs(d)*(Math.abs(b)*X+Math.abs(a)*Z);
 const detail=s.detail===true&&s.zoom>maxZoom;
 const zoom=limit(s.zoom,30,detail?350:maxZoom);
 const k=.80*zoom/100*Math.min(w/Math.max(.01,W),h/Math.max(.01,H));
 function shift(value,radius){
   // In a close-up the frame may crop the product, but not lose its centre.
   const travel=detail&&radius>.92?Math.min(.65,radius-.92):Math.max(0,.92-radius);
   return travel<1e-8?0:limit(value,-travel,travel)
 }
 return {a,b,c,d,H,k,zoom,detail,x:shift(s.x,k*W/w),y:shift(s.y,k*H/h)}
}
function contain(shot,half,w,h){
 const {zoom,x,y,detail}=cameraFrame(shot,half,w,h);
 Object.assign(shot,{zoom,x,y,detail});
 return shot
}
// Lock flags belong to the live workspace. Applying an old plan must never
// silently toggle them. Re-frame for the destination aspect *after* merging.
const cameraKeys=['view','pitch','zoom','x','y','detail'];
const lampKeys=['light','power','elevation','fillAngle','fillHeight','fill','rimAngle','rimHeight','rim'];
function protectedShot(live,change){
 const out={...change,locked:!!live.locked,lightsLocked:!!live.lightsLocked};
 if(live.locked)for(const key of cameraKeys)out[key]=live[key];
 if(live.lightsLocked)for(const key of lampKeys)out[key]=live[key];
 return out
}
function studio(canvas){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true});
 valid(gl,'模型出片需要 WebGL 2，请打开图形加速后重试');
 function shader(vert,frag){
  const pg=gl.createProgram();
  for(const [type,code] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
   const sh=gl.createShader(type);
   gl.shaderSource(sh,'#version 300 es\nprecision highp float;\n'+code);gl.compileShader(sh);
   valid(gl.getShaderParameter(sh,gl.COMPILE_STATUS),'着色器编译失败 · '+gl.getShaderInfoLog(sh));
   gl.attachShader(pg,sh);gl.deleteShader(sh)
  }
  gl.linkProgram(pg);valid(gl.getProgramParameter(pg,gl.LINK_STATUS),'着色器链接失败');
  const locations={};
  return {pg,loc:k=>locations[k]??(locations[k]=gl.getUniformLocation(pg,k))}
 }
 const bg=shader(sheetV,sheetF),mesh=shader(vertex,fragment);
 // Keep the live photo plus one alternate while comparing/exporting. Model
 // atlases are never cached here, and are rebound after every sheet pass.
 const textures=new Map(),maxSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
 function evict(image){
  gl.deleteTexture(textures.get(image).texture);textures.delete(image)
 }
 function clearSheets(){for(const image of textures.keys())evict(image)}
 function bindPhoto({image,source}){
  valid(image.complete&&image.naturalWidth&&image.naturalHeight&&(image.currentSrc||image.src)===source,
        '背景照片已变更，请重新渲染');
  const cached=textures.get(image);
  if(cached&&cached.source===source){
   gl.bindTexture(gl.TEXTURE_2D,cached.texture);
   textures.delete(image);textures.set(image,cached);
   return
  }
  valid(Math.max(image.naturalWidth,image.naturalHeight)<=maxSize,'背景照片超过显卡尺寸上限，请缩小后再导入');
  if(cached)evict(image);
  if(textures.size>=2)evict(textures.keys().next().value);
  const texture=gl.createTexture();
  valid(texture,'无法分配背景纹理，请缩小照片');
  try{
   gl.bindTexture(gl.TEXTURE_2D,texture);
   gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
   for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   gl.generateMipmap(gl.TEXTURE_2D);
   valid(gl.getError()===gl.NO_ERROR,'背景纹理上传失败，请缩小照片或释放显存');
   textures.set(image,{source,texture})
  }catch(e){gl.deleteTexture(texture);throw e}
  finally{gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)}
 }
 function configureSheet(back,sheet,w,h){
  const {kind,config,image}=sheet;
  gl.uniform1i(back('sheetKind'),kind);gl.uniform1i(back('photo'),0);
  gl.uniform1f(back('sheetExposure'),kind===2?config.light/100:1);
  const rgb=parseInt(config.color.slice(1),16);
  gl.uniform3f(back('paper'),(rgb>>16)/255,((rgb>>8)&255)/255,(rgb&255)/255);
  if(kind!==2){gl.bindTexture(gl.TEXTURE_2D,model.tex);return}
  bindPhoto(sheet);
  const iw=image.naturalWidth,ih=image.naturalHeight;
  const scale=Math.max(w/iw,h/ih)*config.zoom/100;
  const u=w/(iw*scale),v=h/(ih*scale);
  gl.uniform4f(back('crop'),u,v,(1-u)*(config.x+100)/200,(1-v)*(config.y+100)/200);
  // Radius in source texels, specified against a 1000px long edge. A
  // thumbnail and its full-resolution export therefore blur the same area.
  const radius=config.blur*Math.max(w,h)*.001/scale;
  const lod=Math.log2(Math.max(1,1/scale,radius*1.15));
  gl.uniform3f(back('kernel'),1.26*radius/iw,1.26*radius/ih,lod)
 }
 let model=null;
 function release(m){
  if(!m)return;
  for(const buf of m.buffers)gl.deleteBuffer(buf);
  gl.deleteVertexArray(m.vao);gl.deleteTexture(m.tex)
 }
 function set(src,img){
  valid(!gl.isContextLost(),'图形设备已断开，请重新载入模型');
  const color=surfaceColor(src,img);
  const m={vao:gl.createVertexArray(),buffers:[],tex:gl.createTexture(),count:src.idx.length,half:src.half,
   kind:img?2:src.rgb?1:0,type:src.idx instanceof Uint32Array?gl.UNSIGNED_INT:src.idx instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_BYTE};
  function upload(arr,target){
   const b=gl.createBuffer();m.buffers.push(b);gl.bindBuffer(target,b);gl.bufferData(target,arr,gl.STATIC_DRAW)
  }
  try{
   gl.bindVertexArray(m.vao);
   [src.pos,src.norm,src.rgb,src.uv].forEach((arr,i)=>{
    if(!arr)return;
    upload(arr,gl.ARRAY_BUFFER);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===3?2:3,gl.FLOAT,false,0,0)
   });
   upload(src.idx,gl.ELEMENT_ARRAY_BUFFER);
   gl.bindTexture(gl.TEXTURE_2D,m.tex);
   if(img){
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D)
   }else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
   valid(gl.getError()===gl.NO_ERROR,'未能上传网格，请使用更小的模型')
  }catch(e){release(m);throw e}
  release(model);clearSheets();model=m;
  return {triangles:m.count/3,kind:m.kind,half:m.half,color}
 }
 function draw(s,look,w,h,sheet=resolveSheet(s,look),meter=null){
  if(!model)return;
  if(canvas.width!==w)canvas.width=w;
  if(canvas.height!==h)canvas.height=h;
  valid(gl.drawingBufferWidth===w&&gl.drawingBufferHeight===h&&!gl.isContextLost(),'显存不足，请减小输出尺寸');
  gl.viewport(0,0,w,h);
  const rad=Math.PI/180,[X,Y,Z]=model.half;
  const {a,b,c,d,H,k,x,y}=cameraFrame(s,model.half,w,h);
  function direction(angle,lift){
   const span=Math.cos(lift*rad);
   return [span*Math.sin(angle*rad),Math.sin(lift*rad),span*Math.cos(angle*rad)]
  }
  const lamp=direction(s.light,s.elevation);
  function setup(p){
   gl.useProgram(p.pg);gl.uniform4f(p.loc('frame'),k/w,k/h,x,y);
   gl.uniform3fv(p.loc('lamp'),lamp);gl.uniform1f(p.loc('brightness'),s.power*.01);
   gl.uniform1i(p.loc('stage'),look.stage);
   return p.loc
  }
  gl.bindVertexArray(null);gl.disable(gl.DEPTH_TEST);const back=setup(bg);
  configureSheet(back,sheet,w,h);
  ['air','halo','floorTint'].forEach((key,i)=>gl.uniform3fv(back(key),look.rgb[i]));
  const mirror=sheet.id==='gold'||(sheet.id==='studio'&&look.stage===1);
  const floor=mirror?H:Math.min(H,Y*c+.014);
  gl.uniform2f(back('foot'),Math.hypot(a*X,b*Z)*1.46,floor);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
  const m=setup(mesh);gl.uniformMatrix3fv(m('rot'),false,[a,-b*d,b*c,0,c,d,-b,-a*d,a*c]);
  gl.uniform1i(m('kind'),s.clay?0:model.kind);gl.uniform3fv(m('accent'),look.rgb[1]);
  gl.uniform3f(m('finish'),s.rim*.01,s.fill*.01,s.roughness*.01);
  gl.uniform3fv(m('fillLamp'),direction(s.fillAngle,s.fillHeight));
  gl.uniform3fv(m('rimLamp'),direction(s.rimAngle,s.rimHeight));
  gl.bindTexture(gl.TEXTURE_2D,model.tex);gl.bindVertexArray(model.vao);
  // A depth prepass prevents rear surfaces from leaking into the reflection.
  if(mirror&&floor>0&&y-floor*k/h>-1.){
   gl.uniform1f(m('mirrorBase'),floor);
   gl.colorMask(false,false,false,false);
   gl.drawElements(gl.TRIANGLES,model.count,model.type,0);
   gl.colorMask(true,true,true,true);gl.depthFunc(gl.EQUAL);
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   gl.drawElements(gl.TRIANGLES,model.count,model.type,0);
   gl.disable(gl.BLEND);gl.depthFunc(gl.LESS);gl.clear(gl.DEPTH_BUFFER_BIT)
  }
  gl.uniform1f(m('mirrorBase'),0);
  gl.drawElements(gl.TRIANGLES,model.count,model.type,0);
  // Only sample actual product fragments. Skip the reflected and depth-only passes.
  if(meter)meter.mask=LSSilhouette.measure(gl,meter.w,meter.h,
    ()=>gl.drawElements(gl.TRIANGLES,model.count,model.type,0));
  valid(gl.getError()===gl.NO_ERROR,'图形设备未能完成绘制，请调低分辨率')
 }
 return {set,draw,destroy(){
  release(model);clearSheets();model=null;gl.deleteProgram(bg.pg);gl.deleteProgram(mesh.pg);
  gl.getExtension('WEBGL_lose_context')?.loseContext()
 }}
}

// Fill azimuth, fill elevation, rim azimuth and rim elevation in degrees.
const lightRig={
 porcelain:[60,24,-140,38], amber:[-54,19,137,29], lagoon:[48,22,-137,33], ink:[-53,17,143,36],
 gold:[48,20,-141,35], ice:[36,17,132,24], dawn:[-44,15,143,27],
 ivory:[58,31,-143,42], ocean:[-39,24,149,46]
};
const looks=[
 ['porcelain','雾白','edf0f1','ffffff','c5c9cf',-44,98],
 ['amber','琥珀','503735','f9c990','88563f',58,113],
 ['lagoon','青瓷','162e3b','9accc7','2d525e',-64,109],
 ['ink','墨黑','131319','555967','1e1e25',42,118],
 ['gold','黑金奢华','090808','ffc169','141111',-59,116,1,54,142,86,33],
 ['ice','冰川冷调','295074','b8f2ff','83b9d5',-112,119,2,24,136,116,36],
 ['dawn','自然晨曦','a98157','ffe3b2','a97447',63,109,3,29,66,102,59],
 ['ivory','极简高级','e6ded2','fffdf4','e7decf',-34,96,4,48,48,101,72],
 ['ocean','深海秘境','03162e','47d7dc','062342',78,114,5,61,157,92,39]
].map(([id,title,sky,tint,base,light,power,stage=0,elevation=32,rim=100,fill=100,roughness=50])=>({
 id,title,stage,lighting:{look:id,light,power,elevation,rim,fill,roughness,
  fillAngle:lightRig[id][0],fillHeight:lightRig[id][1],rimAngle:lightRig[id][2],rimHeight:lightRig[id][3]},
 air:'#'+sky,halo:'#'+tint,floor:'#'+base,
 rgb:[sky,tint,base].map(hex=>hex.match(/../g).map(x=>parseInt(x,16)/255))
}));
function defaults(id){
 const v=looks.find(q=>q.id===id);
 valid(v,'未找到影棚预设');
 return {...v.lighting}
}
const aspects=['5:6','4:5','1:1','3:4','9:16','16:9'],sizes=[960,1200,1920,2560,3200];
const options=values=>values.map(v=>'<option>'+v+'</option>').join('');
const slider=(key,title,min,max)=>'<label>'+title+'<output data-value="'+key+'"></output><input data-m="'+key+'" type="range" min="'+min+'" max="'+max+'"></label>';
const styleButton=v=>'<button data-look="'+v.id+'" style="--from:'+v.air+';--glow:'+v.halo+';--to:'+v.floor+'"><i></i>'+v.title+'</button>';
const rigLamps=[
 {name:'主光',angle:'light',lift:'elevation',power:'power',max:180,hue:'#ffbf74'},
 {name:'补光',angle:'fillAngle',lift:'fillHeight',power:'fill',max:160,hue:'#8bd9ff'},
 {name:'轮廓光',angle:'rimAngle',lift:'rimHeight',power:'rim',max:180,hue:'#d5afff'}
];
const dialPins=rigLamps.map(({angle,name,hue},i)=>`
 <g data-dial="${angle}" style="color:${hue}" role="slider" tabindex="0" aria-label="${name}方位角" aria-valuemin="-180" aria-valuemax="180">
  <title>${i+1} · ${name}　拖动或使用方向键调节</title>
  <circle r="14" fill="transparent" stroke="none"/>
  <circle class="mxDialDisk" r="10.8" fill="currentColor" stroke="#15161b" stroke-width="1.5"/>
  <text text-anchor="middle" y="4.3" stroke="none" fill="#171819" font-size="13" font-weight="700">${i+1}</text>
 </g>`).join('');
const rigTabs=rigLamps.map(({name,angle,hue},i)=>`
 <button type="button" data-rig-tab="${angle}" aria-pressed="${i===0}" style="--rigTint:${hue}"><i>${i+1}</i>${name}</button>`).join('');
const rigControls=rigLamps.map(({angle,lift,power,max,name},i)=>`
 <div data-rig-params="${angle}" ${i?'hidden':''}>
  ${slider(angle,name+'方向',-180,180)}${slider(lift,name+'仰角',0,85)}${slider(power,name+'强度',0,max)}
 </div>`).join('');
const markup=`
<div class="mxRail">
 <h3>影棚预设</h3>
 <div class="mxStyles mxBasics">${looks.filter(v=>!v.stage).map(styleButton).join('')}</div>
 <h3 class="mxArtTitle">主题布景</h3>
 <div class="mxStyles mxThemes">${looks.filter(v=>v.stage).map(styleButton).join('')}</div>
 <div class="mxMeta">
  <h3>模型信息</h3><b data-m="file">未载入</b>
  <div data-m="tri"></div><div data-m="kind"></div>
  <button data-m="clay" aria-pressed="false">查看白模</button>
  <p>投色包含拍摄时的光影。棚灯与接触阴影为近似效果。</p>
 </div>
</div>
<div class="mxCenter">
 <div class="mxBar"><span data-m="status" role="status">等待模型</span><span data-m="dims"></span>
  <button data-m="aim" aria-pressed="false" title="拖动三盏灯的俯视点位，仅在预览中显示">灯位图</button>
  <button data-m="grid" aria-pressed="false">构图线</button></div>
 <div class="mxGate">
  <div class="mxMat"><canvas tabindex="0" aria-label="旋转模型，可用方向键"></canvas><div class="mxGrid" hidden></div></div>
  <div class="mxAim" role="group" aria-label="灯位俯视图，拖动数字调整方位，底部为相机" hidden>
   <svg viewBox="0 0 146 164" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
    <circle cx="73" cy="73" r="58" stroke-opacity=".48"/>
    <circle cx="73" cy="73" r="36" stroke-opacity=".18"/>
    <path d="M7 73h132M73 7v131" stroke-dasharray="2 5" stroke-opacity=".4"/>
    <path d="M64 148h18v10H64zM68 148v-6h10v6" stroke="#fff4db" fill="#191a1d" stroke-width="1.5"/>
    ${rigLamps.map(({hue,angle})=>'<line data-ray="'+angle+'" x1="73" y1="73" stroke="'+hue+'" stroke-opacity=".6" stroke-width="1.6"/>').join('')}
    <circle cx="73" cy="73" r="4.5" fill="#f9e8ca" stroke="none"/>
    ${dialPins}
   </svg>
   <span data-m="bearing"></span>
  </div>
 </div>
 <div class="mxBar mxFoot"><div data-m="gesture">拖动旋转　滚轮缩放　右键平移</div>
  <button data-m="closeup" aria-pressed="false" title="放大商品细节，允许局部裁切。按 C 恢复居中">局部特写</button>
  <button data-m="reset" title="恢复正面机位、居中并重置缩放">复位机位</button></div>
</div>
<div class="mxRight">
 <div class="mxPanel">
  <h3>相机机位</h3>
  <div class="mxViews"><button data-view="0">正面</button><button data-view="315">左斜</button><button data-view="45">右斜</button><button data-view="90">正侧</button><button data-view="180">背面</button></div>
  ${slider('view','环绕角度',-180,180)}${slider('pitch','俯仰',-80,80)}${slider('zoom','缩放',30,maxZoom)}
  <h3>棚内布光</h3>
  <div class="mxLightTabs" role="group" aria-label="选择要调整的灯光">${rigTabs}</div>
  ${rigControls}
  <details class="mxFine">
   <summary>商品表面</summary>
   ${slider('roughness','表面粗糙度',0,100)}
   <p>仅调整附加高光。原照片里的反光仍会保留。</p>
  </details>
 </div>
 <div class="mxOutput">
  <div><label>画幅<select data-m="aspect">${options(aspects)}</select></label>
  <label>长边像素<select data-m="size">${options(sizes)}</select></label></div>
  <div class="mxSave"><button data-m="set" title="方形主图、竖版海报、广告横幅、瓶身特写" class="secondary">一键套图</button>
   <button data-m="png" class="primary" disabled>导出 PNG</button></div>
 </div>
</div>`;
root.LSMesh=function(mount,{save,notify}){
 const el=document.createElement('div');
 el.className='lsMesh';el.innerHTML=markup;el.dataset.ready='0';mount.replaceChildren(el);
 const all=q=>Array.from(el.querySelectorAll(q)),at=id=>el.querySelector('[data-m="'+id+'"]');
 const cv=el.querySelector('canvas'),mat=el.querySelector('.mxMat'),gate=el.querySelector('.mxGate');
 const aim=el.querySelector('.mxAim');
 // Give the diagram its own space so a narrow portrait or a short,
 // wide package can never sit beneath a floating control.
 const rail=el.querySelector('.mxRail');
 rail.prepend(aim);
 aim.insertAdjacentHTML('afterbegin','<div class="mxAimHead">灯位俯视图<button type="button" aria-label="关闭灯位图" title="关闭灯位图">×</button></div>');
 aim.insertAdjacentHTML('beforeend','<div class="mxAimHint">拖动数字调整灯位</div><div class="mxQuickLights">'+rigLamps.map(({angle,hue,name},i)=>
   '<button type="button" data-quick-lamp="'+angle+'" style="--rigTint:'+hue+'"><i>'+(i+1)+'</i>'+name+'<output></output></button>').join('')+'</div>');
 const centered={zoom:100,x:0,y:0,detail:false};
 const reset={view:0,pitch:0,...centered};
 const s={...reset,...defaults('porcelain'),locked:false,lightsLocked:false,background:background({id:'auto'}),clay:false,ready:false,triangles:0};
 let renderer=null,dead=false,busy=false,frame=0,drag=null,generation=0,dual=null;
 let pending=0,queue=Promise.resolve(),priorFrame=null;
 const btn=at('png'),status=at('status'),mark=(b,flag)=>b.setAttribute('aria-pressed',String(flag));
 const look=()=>looks.find(v=>v.id===s.look);
 const wrap=v=>((Math.round(v)%360)+360)%360;
 function resetOutput(){at('aspect').value='5:6';at('size').value='1920'}
 resetOutput();
 const dial=aim.querySelector('svg'),tabs=all('[data-rig-tab]'),panels=all('[data-rig-params]');
 const handles=rigLamps.map(lamp=>({...lamp,pin:dial.querySelector('[data-dial="'+lamp.angle+'"]'),
   ray:dial.querySelector('[data-ray="'+lamp.angle+'"]')}));
 let selectedLamp='light',movingLamp=null;
 function drawAim(){
   if(aim.hidden)return;
   // +Z faces the camera at the bottom of the dial. Put co-located
   // handles on concentric rings so that all three remain reachable.
   const used=[];
   for(const {name,angle,power,lift,hue,pin,ray} of handles){
     const theta=s[angle]*Math.PI/180;
     let x,y;
     for(const radius of [58,36,14]){
       x=73+radius*Math.sin(theta);y=73+radius*Math.cos(theta);
       if(used.every(p=>Math.hypot(p.x-x,p.y-y)>21.5))break
     }
     used.push({x,y});
     ray.setAttribute('x2',x);ray.setAttribute('y2',y);
     ray.setAttribute('opacity',s[power]===0?'.14':'1');
     pin.setAttribute('transform','translate('+x+' '+y+')');
     pin.setAttribute('aria-valuenow',s[angle]);
     pin.setAttribute('aria-disabled',String(s.lightsLocked));
     pin.setAttribute('aria-valuetext',s[angle]+'°，仰角 '+s[lift]+'°，强度 '+s[power]+'%');
     pin.classList.toggle('mxDarkLamp',s[power]===0);
     pin.classList.toggle('mxDialSelected',selectedLamp===angle);
     if(angle===selectedLamp){
       at('bearing').textContent=name+' '+s[angle]+'°';
       at('bearing').style.color=hue
     }
   }
   for(const [i,b] of all('[data-quick-lamp]').entries()){
     mark(b,b.dataset.quickLamp===selectedLamp);
     b.querySelector('output').textContent=s[rigLamps[i].power]+'%'
   }
 }
 function chooseLamp(key){
   selectedLamp=key;
   dual?.choose(['light','fillAngle','rimAngle'].indexOf(key),false);
   for(const b of tabs)mark(b,b.dataset.rigTab===key);
   for(const panel of panels)panel.hidden=panel.dataset.rigParams!==key;
   drawAim()
 }
 for(const b of tabs)b.onclick=()=>chooseLamp(b.dataset.rigTab);
 for(const b of all('[data-quick-lamp]'))b.onclick=()=>chooseLamp(b.dataset.quickLamp);
 for(const {angle,pin} of handles){
   pin.onfocus=()=>chooseLamp(angle);
   pin.onpointerdown=e=>{
     if(!e.isPrimary||e.button!==0||busy||movingLamp||s.lightsLocked)return;
     e.preventDefault();e.stopPropagation();chooseLamp(angle);
     if(e.isTrusted)dial.setPointerCapture(e.pointerId);
     movingLamp={angle,id:e.pointerId}
   };
   pin.onkeydown=e=>{
     const step=e.shiftKey?10:1;
     const index=['ArrowUp','ArrowRight','ArrowDown','ArrowLeft','Home','End'].indexOf(e.key);
     if(index<0)return;
     e.preventDefault();e.stopPropagation();
     const value=index===4?-180:index===5?180:s[angle]+(index<2?step:-step);
     set({[angle]:limit(value,-180,180)})
   }
 }
 dial.onpointermove=e=>{
   if(!movingLamp||movingLamp.id!==e.pointerId)return;
   const matrix=dial.getScreenCTM();if(!matrix)return;
   const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
   if(Math.hypot(p.x-73,p.y-73)<6)return;
   set({[movingLamp.angle]:Math.round(Math.atan2(p.x-73,p.y-73)*180/Math.PI)})
 };
 dial.onpointerup=dial.onpointercancel=dial.onlostpointercapture=e=>{
   if(movingLamp?.id===e.pointerId)movingLamp=null
 };
 function dimensions(){
  const [x,y]=at('aspect').value.split(':').map(Number),k=Number(at('size').value)/Math.max(x,y);
  return {width:Math.round(x*k),height:Math.round(y*k)}
 }
 function refresh(){
   for(const b of all('.mxViews [data-view],[data-m=closeup],[data-m=reset],.dsFit'))b.disabled=s.locked;
   at('gesture').textContent=s.locked?'机位已锁定 · L 解锁':'拖动旋转　滚轮缩放　右键平移';
   at('set').title=s.locked?'保留机位，导出方图、竖版海报、广告横幅与 4:5 主图':'方形主图、竖版海报、广告横幅、瓶身特写';
   el.dataset.locked=String(s.locked);el.dataset.lightsLocked=String(s.lightsLocked);
   aim.querySelector('.mxAimHint').textContent=s.lightsLocked?'灯光已锁定 · Shift + L 解锁':'拖动数字调整灯位';
   if(!s.detail)priorFrame=null;
   mark(at('closeup'),s.detail);
   at('closeup').textContent=s.detail?'返回全貌':'局部特写';
   at('closeup').title=s.detail?'退出特写，保留当前角度和光线':'放大商品细节，允许局部裁切。按 C 恢复居中';
  at('zoom').max=s.detail?350:maxZoom;
  for(const e of all('.mxPanel input[type=range][data-m]')){
   const k=e.dataset.m;
   e.disabled=(s.locked&&cameraKeys.includes(k))||(s.lightsLocked&&lampKeys.includes(k));
    const v=k==='view'&&(s.view>180||s.view===180&&e.value==='-180')?s.view-360:s[k];
    e.value=v;e.style.setProperty('--pct',((v-e.min)/(e.max-e.min)*100)+'%');
    el.querySelector('[data-value="'+k+'"]').textContent=v+(['view','pitch','light','elevation','fillAngle','fillHeight','rimAngle','rimHeight'].includes(k)?'°':'%')
  }
  for(const b of all('.mxViews [data-view]'))mark(b,+b.dataset.view===s.view);
  for(const b of all('.mxStyles [data-look]'))mark(b,b.dataset.look===s.look);
  mark(at('clay'),s.clay);at('clay').textContent=s.clay?'恢复投色':'查看白模';
  const {width,height}=dimensions();at('dims').textContent=width+' × '+height+' px';
  el.dataset.view=s.view;el.dataset.look=s.look;cv.dispatchEvent(new Event('ls-motion'));drawAim();dual?.update()
 }
 function update(){
  if(dead||busy||frame)return;
  frame=requestAnimationFrame(()=>{
   frame=0;
   if(dead||busy||!s.ready||!gate.clientHeight||!gate.clientWidth)return;
   const {width:w,height:h}=dimensions(),k=Math.min(gate.clientWidth/w,gate.clientHeight/h);
   mat.style.width=w*k+'px';mat.style.height=h*k+'px';
   const f=Math.min(k*Math.min(2,devicePixelRatio),1);
   try{
    renderer.draw(s,look(),Math.max(1,Math.round(w*f)),Math.max(1,Math.round(h*f)));
    status.textContent=s.detail?'特写预览':'实时预览';cv.dispatchEvent(new Event('refined'))
   }catch(err){status.textContent=err.message}
  })
 }
 const set=(patch,restore=false)=>{
   if(busy||dead)return;
   if(!restore)patch=protectedShot(s,patch);
   Object.assign(s,patch);
   const {width,height}=dimensions();
   if(s.ready){
     contain(s,s.half,width,height);
     if(['x','y','zoom'].some(key=>key in patch&&Math.abs(s[key]-patch[key])>1e-6))dual?.boundary()
   }
   refresh();update()
 };
 dual=LSDual({
   camera:gate,bar:el.querySelector('.mxCenter>.mxBar'),notify,
   read:()=>({state:s,look:look()}),
   fit:()=>s.locked?notify('机位已锁定，按 L 解锁后居中'):set(centered),
   protect:(key,on)=>{
     if(dead||busy||!s.ready)return;
     if(key==='locked')drag=null;
     if(key==='lightsLocked')movingLamp=null;
     s[key]=on;refresh()
   },
   write:(i,k,v)=>set({[k]:v}),
   select:i=>{if(i<3)chooseLamp(['light','fillAngle','rimAngle'][i])}
 });
 const sliders=all('.mxPanel input[type=range][data-m]');
 const keys=['look','clay','detail','x','y','locked','lightsLocked',...sliders.map(e=>e.dataset.m)];
 function snapshot(){
   const shot={aspect:at('aspect').value,size:Number(at('size').value),background:{...s.background}};
   for(const key of keys)shot[key]=s[key];
   return shot
 }
 function stateWith(patch={}){
   const next=snapshot();
   if(patch.look!==undefined&&patch.look!==s.look)Object.assign(next,defaults(patch.look));
   if(patch.background!==undefined)next.background=background(patch.background);
   // Legacy projects may have an accidental extreme zoom and no detail flag.
   if(patch.detail!==undefined||Number.isFinite(patch.zoom))next.detail=patch.detail===true;
   for(const entry of sliders){
     const key=entry.dataset.m,v=patch[key];
     const max=key==='zoom'?(next.detail?350:maxZoom):+entry.max;
     if(Number.isFinite(v))next[key]=key==='view'?wrap(v):limit(Math.round(v),+entry.min,max)
   }
   for(const key of ['x','y'])if(Number.isFinite(patch[key]))next[key]=limit(patch[key],-1,1);
   if(typeof patch.clay==='boolean')next.clay=patch.clay;
   if(aspects.includes(patch.aspect))next.aspect=patch.aspect;
   if(sizes.includes(+patch.size))next.size=+patch.size;
   return next
 }
 function apply(patch,{restore=false}={}){
   valid(!dead&&s.ready&&!busy,'请等待模型载入或出片完成');
   const {aspect,size,...state}=stateWith(patch);
   if(restore){
     state.locked=patch.locked===true;
     state.lightsLocked=patch.lightsLocked===true
   }
   resolveSheet(state,looks.find(v=>v.id===state.look));
   at('aspect').value=aspect;at('size').value=String(size);
   set(state,restore);return snapshot()
 }
 function setBackground(patch){
   return apply({background:{...s.background,...patch}}).background
 }
 function analyze(){
   if(!s.ready||dead)return null;
   return {half:[...s.half],kind:s.kind,triangles:s.triangles,color:s.color?[...s.color]:null}
 }
 const ro=new ResizeObserver(update);ro.observe(gate);
 for(const k of ['aspect','size'])at(k).onchange=()=>set({});
 for(const b of all('.mxStyles [data-look]'))b.onclick=()=>set({...defaults(b.dataset.look),...(s.detail?centered:{})});
 for(const b of all('.mxViews [data-view]'))b.onclick=()=>{set({view:+b.dataset.view,pitch:0});dual?.choose(3,false)};
 for(const e of sliders)e.oninput=()=>{
   const k=e.dataset.m;
   if(k==='view')dual?.choose(3,false);
   set({[k]:k==='view'?wrap(+e.value):+e.value})
 };
 at('reset').onclick=()=>set(reset);
 at('closeup').onclick=()=>{
   if(!s.ready||busy||dead)return;
   if(s.detail){set(priorFrame||centered);return}
   priorFrame={x:s.x,y:s.y,zoom:s.zoom,detail:false};
   set({x:0,y:0,zoom:155,detail:true})
 };
 at('clay').onclick=()=>set({clay:!s.clay});
 at('grid').onclick=()=>{const g=el.querySelector('.mxGrid');g.hidden=!g.hidden;mark(at('grid'),!g.hidden)};
 at('aim').onclick=()=>{
   aim.hidden=!aim.hidden;mark(at('aim'),!aim.hidden);
   if(!aim.hidden){rail.scrollTop=0;drawAim()}
 };
 aim.querySelector('.mxAimHead button').onclick=()=>{at('aim').click();at('aim').focus()};
 cv.oncontextmenu=e=>e.preventDefault();
 cv.addEventListener('wheel',e=>{
  e.preventDefault();
  if(s.locked)return;
  const delta=limit(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?cv.clientHeight:1),-160,160);
  set({zoom:Math.round(s.zoom*Math.exp(-delta*.001))})
 },{passive:false});
 cv.onpointerdown=e=>{
  if(s.locked||busy||drag||![0,2].includes(e.button))return;
  if(e.isTrusted)cv.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,view:s.view,pitch:s.pitch,pan:e.button===2||e.shiftKey,u:e.clientX,v:e.clientY}
 };
 cv.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const x=e.clientX-drag.u,y=e.clientY-drag.v;
  if(drag.pan){
   // Start each move from the last constrained position. Reversing at an
   // edge works immediately, even if the pointer went far past the canvas.
   drag.u=e.clientX;drag.v=e.clientY;
   set({x:s.x+2*x/Math.max(1,cv.clientWidth),y:s.y-2*y/Math.max(1,cv.clientHeight)})
  }else{
   set({view:wrap(drag.view-x*.55),pitch:limit(Math.round(drag.pitch+y*.45),-80,80)})
  }
 };
 cv.onpointerup=cv.onlostpointercapture=cv.onpointercancel=e=>{if(drag?.id===e.pointerId)drag=null};
 cv.onkeydown=e=>{
  if(!e.key.startsWith('Arrow'))return;
  e.preventDefault();e.stopPropagation();
  set({view:wrap(s.view+(e.key==='ArrowRight'?5:e.key==='ArrowLeft'?-5:0)),
   pitch:limit(s.pitch+(e.key==='ArrowUp'?3:e.key==='ArrowDown'?-3:0),-80,80)})
 };
 cv.addEventListener('webglcontextlost',()=>{if(!dead){status.textContent='图形设备连接中断，请重新进入影棚';btn.disabled=true}});
 async function renderPNG(state,style,w,h,sheet=resolveSheet(state,style)){
   // toBlob snapshots the bitmap at the call, before encoding starts. Restore
   // the live frame in the same JS task, including the failure path.
   const width=cv.width,height=cv.height;
   let encoding;
   try{
     renderer.draw(state,style,w,h,sheet);
     encoding=new Promise(resolve=>cv.toBlob(resolve,'image/png'))
   }finally{
     if(!dead&&s.ready)renderer.draw(s,look(),width,height)
   }
   const blob=await encoding;
   valid(blob&&blob.size>64,'未能编码图片，请降低分辨率');
   return blob
 }
 function framed(state,w,h,reference=false){
   const next=stateWith(state);
   return contain(reference?next:protectedShot(s,next),s.half,w,h)
 }
 async function render(state,w,h,reference=false){
   valid(!dead&&s.ready&&el.dataset.ready==='1'&&!busy,'请等待模型载入或出片完成');
   valid(integer(w)&&integer(h)&&w>0&&h>0&&w<=4096&&h<=4096,'画面尺寸需在 1 到 4096 像素之间');
   const shot=framed(state,w,h,reference),style=looks.find(v=>v.id===shot.look),token=generation;
   const sheet=resolveSheet(shot,style);
   pending++;
   const task=queue.then(async()=>{
     valid(!dead&&generation===token,'模型已更换');
     const png=await renderPNG(shot,style,w,h,sheet);
     valid(!dead&&generation===token,'模型已更换');
     return png
   });
   queue=task.catch(()=>{});
   try{return await task}finally{pending--}
 }
 // Reuse C's original delivery ratios and shot names. Keep the GLB camera
 // and the interactive preview intact during batch output.
 at('set').onclick=async()=>{
   if(dead||busy||!s.ready)return;
   busy=true;el.inert=true;
   const items=[],edge=Number(at('size').value),settings=[];
   try{
     await queue;
     for(const [i,item] of LSDelivery.formats(s.locked).entries()){
       status.textContent='套图 '+(i+1)+' / 4';
       const [a,b]=item.ratio,k=edge/Math.max(a,b),w=Math.round(a*k),h=Math.round(b*k);
       const hero=item.id==='hero',style=hero?looks[0]:look();
       const shot={...s,...reset,...(hero?style.lighting:{})};
       if(item.id==='portrait')shot.view=32;
       if(item.id==='banner'){shot.view=16;shot.x=.37;shot.zoom=86}
       if(item.id==='macro'){shot.view=8;shot.zoom=169;shot.y=.30;shot.detail=true}
       Object.assign(shot,protectedShot(s,shot));
       contain(shot,s.half,w,h);
       const name='0'+(i+1)+'-'+item.title+'-'+w+'x'+h+'.png';
       items.push({name,blob:await renderPNG(shot,style,w,h)});
       const {key,...backdrop}=shot.background;
       settings.push({file:name,width:w,height:h,view:shot.view,pitch:shot.pitch,zoom:shot.zoom,x:shot.x,y:shot.y,detail:shot.detail,
         locked:s.locked,lightsLocked:s.lightsLocked,look:style.id,light:shot.light,power:shot.power,clay:shot.clay,background:backdrop,
         elevation:shot.elevation,rim:shot.rim,fill:shot.fill,roughness:shot.roughness,
         fillAngle:shot.fillAngle,fillHeight:shot.fillHeight,rimAngle:shot.rimAngle,rimHeight:shot.rimHeight})
     }
     items.push({name:'shots.json',blob:new Blob([JSON.stringify({format:'LightStage.Shots/1',shots:settings},null,2)],{type:'application/json'})});
     if(!dead)await save(await LSArchive.pack(items),'LightStage-商品套图.zip')
   }catch(e){if(!dead)notify(e.message)}
   finally{busy=false;if(!dead){el.inert=false;update()}}
 };
 btn.onclick=async()=>{
  if(dead||busy||!s.ready)return;
  busy=true;el.inert=true;btn.disabled=true;status.textContent='正在渲染';
  delete el.dataset.exported;
  try{
   await queue;
   const {width:w,height:h}=dimensions(),blob=await renderPNG(s,look(),w,h);
   if(!dead){
    const size=w+'x'+h;
    await save(blob,'商品-'+look().title+'-'+s.view+'度-'+size+'.png');el.dataset.exported=size
   }
  }catch(e){if(!dead)notify(e.message)}
  finally{busy=false;if(!dead){el.inert=false;btn.disabled=false;update()}}
 };
 refresh();
 async function load(buffer,name){
  valid(!busy&&!pending&&!dead,'请等待当前出片完成后再载入模型');
  const token=++generation;status.textContent='解析网格';btn.disabled=true;el.dataset.ready='0';
  let image;
  try{
   const src=parse(buffer);
   if(src.map)image=await createImageBitmap(src.map);
   valid(!dead&&token===generation,'已取消模型载入');
   if(!renderer)renderer=studio(cv);
   const info=renderer.set(src,image);
   const label=String(name||'商品.glb').split(/[\\/]/).pop();
   // New models start in a neutral studio. Reopened projects apply their saved snapshot after load.
   Object.assign(s,reset,defaults('porcelain'),info,{ready:true,name:label,clay:false,locked:false,lightsLocked:false,background:background({id:'auto'})});
   resetOutput();drag=null;
   aim.hidden=true;mark(at('aim'),false);
   el.querySelector('.mxGrid').hidden=true;mark(at('grid'),false);
   at('file').textContent=at('file').title=label;
   at('tri').textContent=info.triangles.toLocaleString('zh-CN')+' 个三角面';
   at('kind').textContent=['原始网格','顶点投色','内嵌 UV 贴图'][info.kind];at('clay').hidden=info.kind===0;
   delete el.dataset.exported;refresh();
   renderer.draw(s,look(),400,480);
   dual.load(src,image);dual.begin();
   el.dataset.ready='1';status.textContent='实时预览';btn.disabled=false;update()
  }catch(e){
   if(!dead&&token===generation){
    el.dataset.ready=s.ready?'1':'0';status.textContent=s.ready?'已保留原模型':'无法打开模型';btn.disabled=!s.ready
   }
   throw e
  }finally{image?.close()}
 }
 function destroy(){
  if(dead)return;dead=true;generation++;s.ready=false;
  cancelAnimationFrame(frame);ro.disconnect();LSAdvisor.dispose(el);dual?.destroy();renderer?.destroy();el.remove()
 }

 // Use a straight-on outline once per imported product. Do not let a manual
 // tilt, locked detail crop or floor reflection change its estimated category.
 function productOutline(){
   const width=176,height=176,meter={w:width,h:height};
   const w=cv.width,h=cv.height;
   try{
     renderer.draw({...s,view:0,pitch:0,detail:false,zoom:100,x:0,y:0},look(),width,height,undefined,meter);
     return {width,height,mask:meter.mask}
   }finally{renderer.draw(s,look(),w,h)}
 }
 // Capture the shaded frame and its exact product silhouette in one WebGL
 // pass. Restore the working canvas before yielding to the compositor.
 function reviewProof(layer,state){
   valid(!dead&&s.ready&&!busy,'请等当前出片完成再点评');
   const width=cv.width,height=cv.height,w=layer.width,h=layer.height;
   const shot=framed(state,w,h),style=looks.find(v=>v.id===shot.look),meter={w,h};
   try{
     renderer.draw(shot,style,w,h,undefined,meter);
     layer.getContext('2d',{willReadFrequently:true}).drawImage(cv,0,0);
     return meter.mask
   }finally{renderer.draw(s,look(),width,height)}
 }
 function meterMask(w,h){
   if(!renderer||!cv.isConnected||!cv.width||!cv.height)throw Error('摄影棚正在渲染');
   const meter={w,h};
   renderer.draw(s,look(),cv.width,cv.height,undefined,meter);
   if(!meter.mask)throw Error('暂时未能读取商品轮廓');
   return meter.mask
 }
 return {load,destroy,snapshot,apply,setBackground,defaults,analyze,render,framed,meterMask,productOutline,reviewProof,
   getState:()=>({...s,...analyze(),...snapshot(),...dimensions(),busy:busy||pending>0})}
}
if(typeof module==='object'&&module.exports)module.exports={cameraFrame,contain,protectedShot};
})(globalThis);
