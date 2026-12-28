// AMBRE 07 opening object. The same object-space dimensions as the sample
// studio. One perspective ray per pixel, independent of the export renderer.
(function(root){
'use strict';
const vertex=`#version 300 es
void main(){
  gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
}`;
const fragment=`#version 300 es
precision highp float;
uniform vec2 size,aim,pose;
uniform vec3 glow,sky,fluid;
uniform float clockTime;
uniform sampler2D foil;
out vec4 color;
const vec3 body=vec3(1.05,1.27,.48);
const vec3 pool=vec3(.932,.96,.37);
const float miss=100.;
float sq(float a){return a*a;}
float sat(float a){return clamp(a,0.,1.);}
float stripe(float a,float width){return exp(-abs(a)/width);}
vec3 reciprocal(vec3 v){return mix(vec3(-1.),vec3(1.),step(vec3(0.),v))/max(vec3(1e-6),abs(v));}
float smallest(vec3 k){return min(k.x,min(k.y,k.z));}
float largest(vec3 k){return max(k.x,max(k.y,k.z));}
// Intersect the bounding slab. Refine the rounded corners by projecting
// each witness point onto the tangent plane of the convex offset surface.
float rounded(vec3 o,vec3 d,vec3 ext,float r,out vec3 n){
  n=vec3(0.);
  vec3 inv=reciprocal(d),lo=(-ext-o)*inv,hi=(ext-o)*inv;
  float a=max(0.,largest(min(lo,hi))),b=smallest(max(lo,hi));
  if(a>b)return miss;
  for(int k=0;k<8;++k){
    vec3 p=o+d*a,q=sign(p)*max(abs(p)-ext+r,0.);
    float len=length(q);
    if(len<r+.00008){n=q/max(.0001,len);return a;}
    float forward=-dot(d,q);
    if(forward<.00001)return miss;
    a+=(len-r)*len/forward;
    if(a>b)return miss;
  }
  return miss;
}
// Axis-aligned turned metal parts with rolled rims.
void cylinder(vec3 o,vec3 d,float r,float bottom,float top,float type,inout vec4 hit){
  float a=dot(d.xz,d.xz),b=dot(o.xz,d.xz),h=b*b-a*(dot(o.xz,o.xz)-r*r);
  if(h<0.)return;
  float v=sqrt(h);
  vec2 cap=(vec2(bottom,top)-o.y)*reciprocal(d).y;
  float t=max((-b-v)/a,min(cap.x,cap.y));
  if(t>=hit.x||t>min((-b+v)/a,max(cap.x,cap.y)))return;
  float y=o.y+d.y*t;
  float edgeY=(y-bottom<top-y)?-max(.00001,y-bottom):max(.00001,top-y);
  hit=vec4(t,type,length(o.xz+d.xz*t)-r,edgeY);
}
// Light strips, ceiling bounce, floor and two black flags in camera space.
vec3 studio(vec3 R,vec3 p,float rough){
  float x=atan(R.x,R.z),v=R.y+.103*(p.y-1.75);
  float a=x+.13*p.x+.16*aim.x;
  float left=abs(a+1.04+.18*aim.x-.085*v);
  float right=abs(a-1.16+.33*aim.x+.12*v);
  float strip=1.-smoothstep(.09,.145+rough,left);
  float soft=1.-smoothstep(.18,.24+rough,right);
  float rim=1.-smoothstep(.04,.09+rough,abs(abs(a)-2.42));
  float high=1.-smoothstep(.05,.12+rough,abs(v-.76+.12*aim.y));
  float boxes=(1.48*strip+1.08*soft+1.9*rim)*(1.-smoothstep(.42,.96,abs(v+.13*aim.y)));
  float env=.09+.17*R.y+.15*sq(sin(3.*a));
  return sky*(boxes+.88*high)+glow*(max(0.,env)+.53*stripe(v+.35,.085)+.19*stripe(v+.78,.02));
}
vec3 metal(vec3 p,vec3 d,vec4 h,mat3 eye){
  bool cap=h.y<1.5;
  float angle=atan(p.x,p.z),r=cap?.024:.007;
  float y=sign(h.w)*sat(1.-abs(h.w)/r);
  if(h.z<-.002)y=sign(h.w);
  float t=angle-pose.x,x=sin(t);
  float rib=angle*100.;
  float coverage=smoothstep(.5,1.8,.53*size.y/62.*max(cos(t),.0));
  if(!cap||p.y<2.89||p.y>3.525)coverage=0.;
  float q=angle+.067*sin(rib)*coverage;
  vec3 n=vec3(sin(q)*sqrt(max(0.,1.-y*y)),y,cos(q)*sqrt(max(0.,1.-y*y)));
  vec3 refl=studio(eye*reflect(d,n),p,cap?.14:.03);
  float shine=exp(-12.*sq(x+.52-.25*aim.x))+.58*exp(-55.*sq(x-.75-.16*aim.x));
  float edge=pow(1.-sat(dot(-d,n)),4.);
  if(cap){
    vec3 base=vec3(.038,.031,.032)+sky*(.142*shine+.11*edge+.085*max(n.y,0.));
    vec3 c=base+refl*(.075+.21*edge);
    c*=.86+coverage*(.25*cos(rib)+.105*sin(rib));
    return c+sky*(.21*stripe(p.y-3.531,.005)+.07*stripe(p.y-2.868,.003));
  }
  float dark=1.-.83*stripe(p.y-2.59,.01)-.72*stripe(p.y-2.737,.008)-.45*stripe(p.y-2.824,.004);
  return vec3(1.,.76,.41)*(.22+.42*shine+.15*edge+.94*refl)*dark;
}
vec3 glass(vec3 p,vec3 d,vec3 n,mat3 eye){
  vec3 through=refract(d,n,1./1.51);
  vec3 local=p-vec3(0.,1.27,0.),inv=reciprocal(through);
  float travel=smallest(max((-body-local)*inv,(body-local)*inv));
  vec3 back=p+through*travel;
  vec3 edges=body-abs(back-vec3(0.,1.27,0.));
  float seam=min(edges.x+edges.z,min(edges.x+edges.y,edges.y+edges.z));
  float edge=1.-largest(abs(n));
  float fresnel=.043+.957*pow(1.-sat(dot(-d,n)),5.);
  vec3 refl=studio(eye*reflect(d,n),p,.034);
  float side=abs(n.x),x=p.x,y=p.y;
  float dark=1.-.34*exp(-6.8*x*x-25.*sq(y-2.58));
  float stripeX=mix(abs(x)/1.05,abs(p.z)/.48,smoothstep(.95,.998,side));
  float tx=x+.16*through.x-.24*n.x;
  float sun=exp(-2.1*sq(tx-.30-.62*aim.x)-1.55*sq(y-.28+.27*aim.y));
  float wave=.5+.5*cos(8.*back.x+2.7*back.y+1.5*aim.x);
  float heel=stripe(y-.061,.019)+.71*stripe(y-.167-.013*cos(4.*x),.013);
  vec3 optical=glow*(.28+.22*wave+.14*sun+.1*sin(7.*y+3.*x)+.12*side);
  optical*=dark*(1.-.77*stripe(y-.18,.07)-.65*stripe(y-2.325,.07));
  vec3 wall;
  vec3 o=p-vec3(0.,1.23,0.);
  float entry=rounded(o,through,pool,.14,wall);
  if(entry<miss){
    float len=smallest(max((-pool-o)*inv,(pool-o)*inv))-entry;
    vec3 q=o+through*entry;
    float amp=.59+.48*sun+.19*sq(q.y)-.24*q.y-.19*side;
    float border=1.-.40*stripe(abs(q.x)-.83,.078)-.52*stripe(abs(q.y)-.85,.044);
    float thin=sat(1.-len*1.08);
    float glowLine=.38*stripe(abs(q.x)-.894,.028)+.55*stripe(abs(q.y)-.906,.024);
    vec3 deep=fluid*exp(-(1.-fluid)*(.61*len+.23*q.y));
    optical=deep*amp*border+glow*(glowLine+.19*thin+.37*sun*sun+.13*wave*side);
    // Focused rays from the thick base and the curved reservoir walls.
    float arc=q.y+.89-.035*cos(4.*q.x+aim.x);
    optical+=glow*(.28*stripe(arc,.05)+.15*stripe(abs(q.x)-.815-.033*q.y,.03))*(.3+sun);
    optical*=1.-.72*stripe(q.y-.956,.012);
    optical+=sky*.34*stripe(y-2.193-.016*pow(abs(x),8.),.009);
  }
  float caustic=.45*stripe(seam-.08,.017)+.65*stripe(seam-.12,.007)+.6*heel;
  float polish=.35*stripe(stripeX-.864,.011)+.39*stripe(stripeX-.939,.006)
              +.57*stripe(y-2.451,.009)+.26*stripe(y-2.326,.008)+.12*stripe(y-.244,.009);
  float sweep=-.78+.36*aim.x+.035*sin(clockTime*.67);
  float key=.32*exp(-92.*sq(tx-sweep-.08*y)-1.75*sq(y-1.88+.55*aim.y));
  float flank=exp(-29.*max(0.,seam));
  vec3 c=optical*(1.-.78*fresnel)*(1.-.9*edge)*(1.-.51*flank)
        +refl*(.116+.78*fresnel+.85*edge+.31*flank)
        +sky*(polish+caustic*.71+key*abs(n.z)+.033);
  vec2 uv=vec2(x/1.755+.5,.5-(y-1.27)/1.755);
  float ink=texture(foil,uv).a*step(.99,n.z);
  c=mix(c,mix(vec3(1.,.963,.864),sky,.12),ink);
  return c;
}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*size)/size.y;
  float s=sin(pose.x),c=cos(pose.x),t=sin(pose.y),u=cos(pose.y);
  mat3 cam=mat3(c,0.,-s,-s*t,u,-c*t,s*u,t,c*u);
  vec3 o=cam[2]*18.+vec3(0.,1.775,0.);
  vec3 d=cam*normalize(vec3(uv*3.91,-18.));
  vec3 n;
  float t0=rounded(o-vec3(0.,1.27,0.),d,body,.17,n);
  vec4 h=vec4(t0,0.,0.,0.);
  if(uv.y>.158){
    cylinder(o,d,.525,2.841,3.55,1.,h);
    cylinder(o,d,.31,2.51,2.821,2.,h);
    cylinder(o,d,.38,2.535,2.593,2.,h);
    cylinder(o,d,.527,2.813,2.844,2.,h);
  }
  if(h.x>=miss){color=vec4(0.);return;}
  vec3 p=o+d*h.x;
  vec3 rgb=h.y>0.?metal(p,d,h,transpose(cam)):glass(p,d,n,transpose(cam));
  color=vec4(clamp(rgb,0.,1.),1.);
}`;

function label(){
  const cv=document.createElement('canvas');
  cv.width=cv.height=1024;
  const g=cv.getContext('2d');
  g.textAlign='center';g.textBaseline='middle';g.strokeStyle=g.fillStyle='#fff';
  function line(value,y,px,gap,face='Georgia, serif'){
    g.font=px+'px '+face;
    const widths=Array.from(value,c=>g.measureText(c).width);
    let x=(cv.width-widths.reduce((a,b)=>a+b,0)-gap*(widths.length-1))*.5;
    Array.from(value,(c,k)=>{g.fillText(c,x+widths[k]*.5,y);x+=widths[k]+gap});
  }
  g.save();g.translate(512,172);g.lineWidth=5;
  for(let k=0;k<12;k++){
    g.rotate(Math.PI/6);g.beginPath();g.moveTo(0,-17);g.lineTo(0,k%3===0?-73:-46);g.stroke()
  }
  g.beginPath();g.arc(0,0,37,0,Math.PI*2);g.stroke();g.restore();
  line('AMBRE',388,172,38);line('N° 07',562,70,9);
  g.fillRect(445,663,134,4);line('EAU DE PARFUM',829,43,8,'Arial, sans-serif');
  line('50 ML',909,31,6,'Arial, sans-serif');
  return cv
}
const tones={
  0:[[1.,.748,.302],[1.,.919,.785],[.737,.365,.058]],
  1:[[.467,.808,1.],[.802,.957,1.],[.21,.523,.686]],
  3:[[1.,.549,.442],[1.,.897,.858],[.764,.257,.208]]
};
root.LSFlacon=function(canvas){
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,
    depth:false,stencil:false,preserveDrawingBuffer:true});
  if(!gl)throw Error('WebGL 2 unavailable');
  const program=gl.createProgram(),tex=gl.createTexture();
  let closed=false;
  function destroy(){
    if(closed)return;
    closed=true;gl.deleteTexture(tex);gl.deleteProgram(program)
  }
  const loc={};
  try{
    for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const sh=gl.createShader(kind);
      gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){
        const msg=gl.getShaderInfoLog(sh);gl.deleteShader(sh);throw Error(msg)
      }
      gl.attachShader(program,sh);gl.deleteShader(sh)
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    for(const name of ['size','aim','pose','clockTime','sky','glow','fluid','foil'])loc[name]=gl.getUniformLocation(program,name);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,label());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(loc.foil,0);
    if(gl.getError()!==gl.NO_ERROR)throw Error('Could not initialise the studio texture')
  }catch(e){destroy();throw e}
  function draw({yaw=0,pitch=0,lightX=0,lightY=0,look=0,time=0}={}){
    if(closed||gl.isContextLost())throw Error('Studio graphics context unavailable');
    const [glow,sky,fluid]=tones[look]||tones[0],{width:w,height:h}=canvas;
    gl.viewport(0,0,w,h);gl.useProgram(program);
    gl.uniform2f(loc.size,w,h);gl.uniform2f(loc.pose,yaw,pitch);gl.uniform2f(loc.aim,lightX,lightY);
    gl.uniform3fv(loc.glow,glow);gl.uniform3fv(loc.sky,sky);gl.uniform3fv(loc.fluid,fluid);
    gl.uniform1f(loc.clockTime,time);gl.drawArrays(gl.TRIANGLES,0,3)
  }
  return {draw,destroy}
}
})(globalThis);
