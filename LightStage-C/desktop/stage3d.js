// Working view of the set. All geometry lives in a separate, non-exported WebGL context.
(function(root){
'use strict';
const tau=Math.PI*2,rad=tau/360;
const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],O=[0,0,0];
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const sub=(a,b)=>add(a,mul(b,-1)),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>mul(a,1/(Math.hypot(...a)||1));
const rotate=(basis,p)=>add(add(mul(basis[0],p[0]),mul(basis[1],p[1])),mul(basis[2],p[2]));
const basis=[X,Y,Z],ring=(a,r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
const color=s=>typeof s==='string'?s.replace('#','').match(/../g).map(h=>parseInt(h,16)/255):s;
const clamp=(a,b,c)=>Math.max(b,Math.min(a,c));
const vertex=`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
layout(location=3) in vec2 uv;
layout(location=4) in float surface;
uniform mat3 basis,view;
uniform vec3 shift,eye;
uniform vec2 lens;
out vec3 P,N,C;
out vec2 T;
flat out int mat;
void main(){
 P=basis*position+shift;
 N=basis*normal;
 C=color;
 T=uv;
 mat=int(surface);
 if(mat==10){
  // The light guide begins just inside the diffuser lip. Its width grows
  // with world-space distance even as the stand telescopes or tilts.
  float d=.237+uv.y*length(basis[2]);
  P+=N*(.36+.198*d-1.);
  N=normal.x*basis[0]/dot(basis[0],basis[0])+normal.y*basis[1]/dot(basis[1],basis[1])
    +.198*normalize(basis[2]);
 }
 vec3 v=view*(P-eye);
 gl_Position=vec4(lens*v.xy,-v.z*1.02-.61,-v.z);
}`;
const fragment=`#version 300 es
precision highp float;
precision highp int;
in vec3 P,N,C;
in vec2 T;
flat in int mat;
uniform vec3 eye,accent,paper;
uniform vec3 lightPos[3];
uniform vec3 tripods[3];
uniform vec3 cameraRight,cameraAxis;
uniform vec3 lightRGB[3];
uniform vec3 emitter;
uniform vec3 power;
uniform vec2 baseSize,aperture;
uniform float start,lux,photoLight,gloss,arc,subjectY;
uniform int objectKind,photoMode,guide;
uniform vec4 crop;
uniform vec4 cutaway;
uniform sampler2D photo;
out vec4 result;
float gauss(vec2 d){return exp(-dot(d,d));}
float line(float d,float thickness){
 float edge=max(fwidth(d)*.55,.0001);
 return 1.-smoothstep(max(0.,thickness-edge),thickness+edge,abs(d));
}
float polarRing(float r,float v){return line(r-v,.008);}
// Contact at the three actual feet. Fade out along each leg instead of
// painting a black circle around the centre of the stand.
float standShadow(vec2 p,float extent){
 if(dot(p,p)>.95)return 0.;
 vec2 leg=vec2(.44395,.89605);
 float s=.15*gauss(p*2.7);
 for(int k=0;k<3;k++){
  vec2 q=p-leg*extent;
  s+=.60*gauss(q*12.)+.18*gauss(q*6.);
  vec2 edge=p-leg*clamp(dot(p,leg),0.,extent);
  s+=.25*gauss(edge*14.);
  leg=mat2(-.5,-.866025,.866025,-.5)*leg;
 }
 return min(.87,s);
}
// Align the dial with the camera rail. A signed sweep keeps a small left turn
// from highlighting almost an entire revolution.
vec3 dial(vec2 p,float r,float turn){
 vec2 q=vec2(dot(p,cameraRight.xz),dot(p,cameraAxis.xz));
 float k=abs(fract(turn-arc*.5+.5)-.5);
 float swept=(1.-smoothstep(abs(arc)*.5,abs(arc)*.5+.0015,k))*smoothstep(0.,.004,abs(arc));
 float tick5=line((fract(turn*72.+.5)-.5)*.249,.006);
 float tick15=line((fract(turn*24.+.5)-.5)*.746,.010);
 float tick45=line((fract(turn*8.+.5)-.5)*2.238,.016);
 float track=.41*line(r-2.85,.011)+.14*polarRing(r,3.03);
 track+=.35*tick5*line(r-2.886,.031)+.44*tick15*line(r-2.915,.056);
 track+=.50*tick45*line(r-2.956,.105);
 float progress=swept*(.79*line(r-2.85,.021)+.22*line(r-2.926,.078));
 float zero=length(p-vec2(0.,2.85));
 float mark=length(q-vec2(0.,2.85));
 float pointer=(1.-smoothstep(.0,.024,abs(q.x)-.68*(q.y-3.035)))*line(q.y-3.116,.077);
 float ray=line(q.x,.009)*line(q.y-1.85,.93)*line(fract(q.y*6.)-.5,.295);
 vec3 gold=vec3(1.,.68,.28);
 return start*(vec3(.74,.65,.54)*track+gold*(progress+.51*ray+.36*gauss(vec2(mark*3.2,0.)))
  +vec3(1.,.86,.62)*(pointer+line(mark,.061)+line(zero-.064,.013)));
}
vec3 floorColor(){
 vec2 p=P.xz;
 float r=length(p);
 vec2 seam=abs(fract(p*.5+.5)-.5);
 float grid=max(line(seam.x,.0013),line(seam.y,.0013));
 float turn=atan(p.x,p.y)/6.283185;
 float thin=line(fract(turn*72.+.5)-.5,.023);
 float major=line(fract(turn*12.+.5)-.5,.012);
 float track=.54*polarRing(r,2.33)+.33*polarRing(r,2.52);
 track+=thin*.56*line(r-2.36,.032)+major*line(r-2.411,.081);
 vec3 floorTint=vec3(.151,.162,.186)-grid*.048+vec3(.47,.36,.213)*track*(guide==3?.10:1.);
 vec3 bounce=mix(vec3(1.),accent,.34);
 floorTint+=.106*gauss(p*.37)*bounce;
 float ao=.36*gauss(p*.89)+.46*(1.-smoothstep(.72,1.09,r));
 // Brushed floor with wide pools of bounced light and a narrow brass reflection.
 floorTint+=vec3(.52,.29,.08)*.48*gauss(vec2((r-.82)*7.,0.));
 for(int i=0;i<3;i++){
  vec2 axis=normalize(lightPos[i].xz);
  vec2 q=vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)));
  vec2 floorDelta=p-tripods[i].xz;
  ao+=standShadow(floorDelta,.47);
  // A low, diffused shadow of each stand and lamp falls away from centre.
  float depth=dot(floorDelta,axis);
  float lateral=dot(floorDelta,vec2(-axis.y,axis.x));
  float umbra=gauss(vec2(lateral*10.,(depth-.46)*1.68));
  float penumbra=gauss(vec2(lateral*2.7,(depth-1.15)*2.38));
  ao+=.19*umbra+.25*penumbra;
  ao+=.16*power[i]*gauss((q+vec2(.55,0.))*vec2(.92,1.28));
  float pool=gauss((q-vec2(.8,0.))*vec2(.52,1.04));
  float shine=gauss((q-vec2(1.61,0.))*vec2(1.46,2.92));
  floorTint+=lightRGB[i]*power[i]*(.092*pool+.059*shine);
 }
 vec2 local=vec2(dot(p,cameraRight.xz),dot(p,cameraAxis.xz));
 ao+=standShadow(local-vec2(0.,2.85),.56);
 ao+=.21*gauss((local-vec2(.21,3.39))*vec2(3.48,2.05));
 vec3 floorOut=floorTint*max(.10,1.-ao)*(.35+.65*start)*(.24+.76*gauss(.162*p));
 if(guide==3)floorOut+=dial(p,r,turn);
 return floorOut;
}
vec3 lit(vec3 n,vec3 v,vec3 c,float metal){
 vec3 r=reflect(-v,n);
 float nv=max(0.,dot(n,v));
 float diffuse=.60+.20*n.y+.15*n.x;
 float rim=pow(1.-nv,3.);
 float strip=pow(max(0.,dot(r,normalize(vec3(-.8,.47,.38)))),8.);
 vec3 env=vec3(.82,.89,1.)*(.105*rim+.23*strip+.08*max(0.,r.y));
 env+=vec3(1.,.85,.64)*pow(max(0.,dot(r,normalize(vec3(.9,.3,.24)))),21.)*.56;
 vec3 outColor=diffuse*c+env*(.5+metal);
 for(int i=0;i<3;i++){
  vec3 l=normalize(lightPos[i]-P);
  outColor+=lightRGB[i]*power[i]*(c*.20*max(0.,dot(n,l))+
     (.06+.48*metal)*pow(max(0.,dot(r,l)),11.+metal*62.));
 }
 return outColor*(.46+.54*start);
}
void main(){
 vec3 n=length(N)>.000001?normalize(N):vec3(0.,1.,0.);
 vec3 v=normalize(eye-P);
 if(objectKind==0&&mat==10){
  if(!gl_FrontFacing)discard;
  // A soft volume wrapped around the actual axis. Taper the overlay towards
  // the far end and when looking directly through a light at the product.
  vec3 axis=normalize(lightPos[guide]-vec3(0.,subjectY,0.));
  float incidence=abs(dot(n,v));
  float contour=exp(-150.*(incidence-.16)*(incidence-.16));
  float side=1.-smoothstep(.55,1.,abs(dot(v,axis)));
  float falloff=(1.-smoothstep(.22,.99,T.y))*smoothstep(0.,.05,T.y);
  float alpha=(.15+.10*incidence+.22*contour)*smoothstep(.01,.27,incidence);
  if(cutaway.z>0.){
   vec2 d=abs(gl_FragCoord.xy-cutaway.xy)-cutaway.zw;
   alpha*=smoothstep(-.12,.48,length(max(d,vec2(0.)))/cutaway.w);
  }
  result=vec4(mix(emitter,vec3(1.),.16),alpha*lux*falloff*side);
  return;
 }
 if(dot(n,v)<0.)n=-n;
 vec3 c;
 if(objectKind>0){
  vec3 albedo=objectKind==3?texture(photo,T).rgb:(objectKind==2||objectKind==4?C:vec3(.76));
  c=albedo*(.36+.31*start+.067*n.y);
  for(int i=0;i<3;i++){
   vec3 l=normalize(lightPos[i]-P);
   float spec=pow(max(0.,dot(n,normalize(l+v))),12.+gloss*85.);
   float nd=max(0.,dot(n,l));
   c+=power[i]*lightRGB[i]*(albedo*nd*.205+(.12+gloss*.17)*spec);
  }
  c+=vec3(.15)*pow(1.-max(0.,dot(n,v)),3.);
  if(objectKind==4){
   // Reflections of the two vertical scrims on the sample bottle.
   vec3 h=reflect(-v,n);
   float stripe=exp(-280.*pow(abs(abs(h.x)-.59),2.))*smoothstep(.36,.7,abs(h.z));
   c+=start*(vec3(.36,.29,.18)*stripe+vec3(.16,.12,.08)*max(0.,h.y));
  }
  c*=.76+.24*smoothstep(.81,.97,P.y);
 }else if(mat==1)c=floorColor();
 else if(mat==2){
  float spot=gauss((T-vec2(.49,.59))*vec2(3.14,2.32));
  c=mix(vec3(.14,.15,.17),paper,.33)+.27*mix(accent,vec3(1.),.42)*spot;
  if(photoMode==1)c=paper;
  if(photoMode==2)c=texture(photo,crop.zw+T*crop.xy).rgb*photoLight;
  vec3 light=vec3(.53+.32*spot);
  for(int i=0;i<3;i++){
   vec2 shift=vec2(.5-.085*dot(lightPos[i],cameraRight),.56-.073*(lightPos[i].y-2.4));
   light+=lightRGB[i]*power[i]*.29*gauss((T-shift)*vec2(5.,2.6));
  }
  c*=mix(.25,.88,start)*light;
  c*=.74+.26*smoothstep(.0,.09,T.y);
  c=mix(c,vec3(.21,.215,.23)*start,smoothstep(.79,1.,T.y)*.76);
  // The lower edge of the curved backdrop crosses the back of the track.
  if(guide==3)c+=dial(P.xz,length(P.xz),atan(P.x,P.z)/6.283185)*(1.-smoothstep(.05,.11,P.y));
 }else if(mat==3){
  float radius=length(P.xz);
  c=lit(n,v,C,.13);
  c=mix(c,accent,.065);
  c+=.058*gauss(P.xz*1.65);
  vec2 q=P.xz/max(baseSize,vec2(.075));
  c*=1.-.74*gauss(q*.87)-.17*gauss((q+lightPos[0].xz*.24)*.61);
  c+=vec3(.15,.115,.078)*line(radius-.854,.007);
  if(guide>=0&&guide<3){
   vec3 L=lightPos[guide],aim=normalize(vec3(0.,subjectY,0.)-L);
   vec3 offset=P-L;
   float d=dot(aim,offset);
   vec3 across=normalize(vec3(L.z,0.,-L.x)),up=cross(across,aim);
   vec2 uv=vec2(dot(across,offset),dot(up,offset))/aperture;
   float spread=length(uv)/max(.01,.36+.198*d);
   float pool=1.-smoothstep(.64,1.,spread);
   c+=lightRGB[guide]*sqrt(power[guide])*(.12*pool+.14*line(spread-.86,.014));
  }
 }else if(mat==8){
  // Fine flutes run around the recessed drum, with a polished base and lip.
  float phi=atan(P.x,P.z),freq=84.,groove=sin(freq*phi);
  float strength=1.-smoothstep(.52,3.4,fwidth(phi)*freq);
  vec3 tangent=vec3(n.z,0.,-n.x);
  c=lit(normalize(n+strength*.18*groove*tangent),v,C,.55);
  c*=.90+strength*.10*cos(phi*freq);
  c*=.58+.42*smoothstep(.14,.36,P.y);
  c+=vec3(.27,.155,.044)*start*smoothstep(.44,.677,P.y);
 }else if(mat==9){
  float s=abs(fract((P.x+P.z)*.92)-.5);
  float strips=abs(fract((P.x+P.z)*4.6)-.5);
  c=vec3(.116,.122,.137)-.04*line(strips,.037);
  c+=vec3(.28,.22,.155)*line(s,.009)*smoothstep(.18,.43,P.y);
  c*=.56+.44*start;
  c+=vec3(.16,.123,.088)*exp(-P.y*1.8);
 }else if(mat==4)c=C*(.23+.77*start);
 else if(mat==5){
  vec2 uv=abs(T-.5);
  float rim=smoothstep(.42,.50,max(uv.x,uv.y));
  float seam=line(max(uv.x,uv.y)-.458,.005);
  c=C*(.17+emitter*lux*(1.15-.41*length(uv)-.15*rim-.09*seam));
 }else if(mat==6)c=lit(n,v,C,1.);
 else if(mat==7)c=lit(n,v,C,.08)+C*lux*.82;
 else if(mat==11){
  // The black flags are stretched over rods. Narrow facets along the ribs
  // catch light, while broad panels have a gentle satin falloff.
  float tension=sin(3.14159*T.x);
  float seam=1.-smoothstep(.01,.06,min(T.x,1.-T.x));
  vec3 cloth=lit(n,v,C,.04);
  c=cloth*(.76+.18*T.y+.18*seam-.16*tension*sin(3.14159*T.y));
  c+=vec3(.055,.061,.068)*pow(1.-clamp(dot(n,v),0.,1.),2.);
  c+=emitter*lux*(.10*(1.-smoothstep(0.,.31,T.y))+.04*seam);
 }else if(mat==12){
  vec3 h=reflect(-v,n);
  float glint=gauss((h.xy-vec2(.24,.05))*vec2(2.,4.));
  c=lit(n,v,C,.31)+vec3(.17,.37,.44)*glint;
 }
 else c=lit(n,v,C,0.);
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
 c-=max(vec3(0.),c-.89)*.52;
 float opacity=1.;
 if(cutaway.z>0.){
  // Smoothly reveal the subject through foreground equipment only. Keep
  // the outer box edge visible for orientation while orbiting the set.
  vec2 d=abs(gl_FragCoord.xy-cutaway.xy)-cutaway.zw;
  float edge=length(max(d,vec2(0.)))+min(max(d.x,d.y),0.);
  float softness=max(3.,cutaway.w*.36);
  float overlap=1.-smoothstep(-softness*.4,softness,edge);
  float front=smoothstep(.18,1.42,13.-length(eye-P));
  opacity-=(mat==5?.84:.92)*overlap*front;
 }
 result=vec4(c+(grain-.5)*(mat==1?.017:.006),opacity);
}`;

// Small mesh builder for the permanent parts of the room and movable rigs.
function build(fn){
 const data=[];
 function vertex(p,n,c,t,m){data.push(...p,...n,...c,...t,m)}
 function quad(a,b,c,d,tint,m=0,ns,uv){
  const n=unit(cross(sub(b,a),sub(d,a))),rgb=color(tint),p=[a,b,c,d];
  const st=uv||[[0,0],[1,0],[1,1],[0,1]];
  for(const i of [0,1,2,0,2,3])vertex(p[i],ns?ns[i]:n,rgb,st[i],m)
 }
 function box(p,size,tint,m=0){
  for(let k=0;k<3;k++){
   const i=(k+1)%3,j=(k+2)%3;
   for(const dir of [-1,1]){
    const pt=(x,y)=>{const q=p.slice();q[k]+=dir*size[k]/2;q[i]+=x*size[i]/2;q[j]+=y*size[j]/2;return q};
    quad(pt(-1,-1),pt(1,-1),pt(1,1),pt(-1,1),tint,m)
   }
  }
 }
 function tube(a,b,r,tint,m=0,r2=r,segments=12){
  const w=unit(sub(b,a)),u=unit(cross(w,Math.abs(w[1])>.92?X:Y)),v=cross(w,u);
  const normal=i=>add(mul(u,Math.cos(tau*i/segments)),mul(v,Math.sin(tau*i/segments)));
  for(let i=0;i<segments;i++){
   const p=normal(i),q=normal(i+1),ap=add(a,mul(p,r)),aq=add(a,mul(q,r));
   const bp=add(b,mul(p,r2)),bq=add(b,mul(q,r2));
   quad(ap,aq,bq,bp,tint,m,[p,q,q,p]);
   quad(a,aq,ap,a,tint,m,[w,w,w,w]);quad(b,bp,bq,b,tint,m,[w,w,w,w])
  }
 }
 fn({quad,box,tube});
 return new Float32Array(data)
}
const rubber='15161b',steel='53565c',trim='c49659',dark='272a30';
function room({quad,box}){
 quad([-15,0,-15],[15,0,-15],[15,0,15],[-15,0,15],dark,1);
 // Keep the sound baffles outside the inspection camera's orbit.
 for(const side of [-1,1])for(const axis of [0,2]){
  const wall=(y,h,t,d,c,m)=>{
   const a=[0,y,0],size=[30,h,30];a[axis]=side*d;size[axis]=t;box(a,size,c,m)
  };
  wall(4.5,9,.08,15,dark,9);
  wall(.19,.38,.2,14.88,rubber);
  wall(.399,.038,.21,14.88,'c2995f',4);
  wall(5.05,.26,.3,14.77,dark);
  wall(4.86,.057,.3,14.77,'b5aa98',4)
 }
}
function sweep({quad,tube,box}){
 const w=3.12,z=-3.64,top=4.27;
 const path=[[top,z,0],[1.07,z,.78]];
 for(let i=1;i<=22;i++){
  const f=i/22,a=f*Math.PI/2;
  path.push([1.07*(1-Math.sin(a))+.002,z+1.07*(1-Math.cos(a)),.78+.22*f])
 }
 for(let i=1;i<path.length;i++){
  const [a,b,t]=path[i-1],[c,d,u]=path[i];
  quad([-w,a,b],[w,a,b],[w,c,d],[-w,c,d],dark,2,null,[[0,t],[1,t],[1,u],[0,u]])
 }
 // Paper roll, geared spindles and the two telescopic support columns.
 tube([-w,top,z-.065],[w,top,z-.065],.081,'55565c',0,.081,28);
 tube([-w-.26,top,z-.065],[w+.26,top,z-.065],.042,steel,6);
 for(const k of [-1,1]){
  const x=(w+.20)*k;
  turned(quad,[x,0,z-.065],Y,[
    [0,.29],[.069,.29,rubber],[.085,.27,steel,6],[.085,.072,dark],
    [.21,.072,dark],[.225,.058,trim,6],[1.76,.058,dark,6],
    [1.76,.077,rubber],[1.84,.077,rubber],[1.86,.071,trim,6],[1.86,.038,steel],
    [3.08,.038,steel,6],[3.08,.057,steel],[3.18,.057,dark],[3.18,.028,trim],
    [top,.028,'8a8a8b',6],[top+.048,.033,steel,6],[top+.048,0,rubber]
  ]);
  box([x,top,z-.065],[.11,.18,.16],rubber);
  tube([k*(w+.02),top,z-.065],[k*(w+.087),top,z-.065],.089,trim,6);
  tube([k*(w+.08),top,z-.065],[k*(w+.144),top,z-.065],.098,rubber);
  box([x+k*.055,1.79,z-.065],[.11,.046,.051],trim,6);
  tube([x,3.135,z-.065],[x+k*.104,3.135,z-.065],.023,steel,6,.031,8);
  box([x+k*.123,3.135,z-.065],[.05,.089,.07],rubber);
  // Side brackets hold the roll above the curved sweep.
  box([x,top-.13,z-.068],[.115,.24,.12],dark);
  tube([x,top-.13,z],[x,top-.13,z+.041],.039,trim,6,.031,8);
  if(k===1){
   for(const off of [-.051,.051])
    tube([x+.15+off,top,z-.063],[x+.15+off,1.27,z-.063],.009,'c8ac7b',6,.009,5);
   tube([x+.05,top,z-.065],[x+.226,top,z-.065],.065,rubber);
   box([x+.15,1.27,z-.063],[.131,.087,.04],trim,6)
  }
 }
}
function dais({quad}){
 turned(quad,O,Y,[
   [0,.749],[.025,.767,rubber],[.064,.767,rubber],[.074,.803,dark,6],
   [.096,.815,trim,6],[.116,.816,'b98a52',6],[.123,.804,steel,6],[.14,.804,rubber],
   [.155,.808,dark,6],[.604,.808,'303338',8],[.615,.807,dark,6],
   [.625,.782,rubber],[.653,.782,'ffd18e',4],[.658,.808,trim,6],
   [.66,.862,rubber],[.682,.878,'3a3937',6],[.752,.878,'25272c',6],
   [.757,.881,trim,6],[.779,.881,'c7a06a',6],[.797,.875,'f3ce98',6],
   [.808,.861,'8e8a86',3],[.81,.851,'918b82',3],[.81,0,'8c8782',3]
 ],112)
}
// Revolve a profile in the rig's existing batch. Each stop specifies distance,
// radius and finish of the preceding band. Flat shoulders share no buried caps.
function turned(quad,p,axis,stops,count=12){
 const w=unit(axis),u=unit(cross(w,Math.abs(w[1])>.92?X:Y)),v=cross(w,u);
 const normals=Array.from({length:count},(_,k)=>add(mul(u,Math.cos(tau*k/count)),mul(v,Math.sin(tau*k/count))));
 let prev;
 for(const [d,r,c,m=0] of stops){
  const center=add(p,mul(w,d)),points=normals.map(n=>add(center,mul(n,r)));
  if(prev){
   const run=d-prev.d,rise=prev.r-r;
   const ns=normals.map(n=>unit(add(mul(n,run),mul(w,rise))));
   for(let k=0;k<count;k++){
    const j=(k+1)%count;
    quad(prev.points[k],prev.points[j],points[j],points[k],c,m,[ns[k],ns[j],ns[j],ns[k]])
   }
  }
  prev={d,r,points}
 }
}
function stand({quad,tube},camera=false){
 const size=camera?.56:.47,hinge=camera?.95:.39,pivot=camera?.092:.047;
 for(let i=0;i<3;i++){
  const a=i*tau/3+.46,A=ring(a,size,.061),B=ring(a,pivot,hinge),dir=sub(B,A);
  const length=Math.hypot(...dir),r=camera?.043:.028;
  turned(quad,A,dir,[
   [0,r],[length*.36,.85*r,'696d71',6],[length*.37,1.29*r,rubber],
   [length*.395,1.29*r,trim,6],[length*.46,1.29*r,rubber],
   [length*.48,1.13*r,steel,6],[length*.92,1.13*r,'30343b'],
   [length*.94,1.33*r,steel,6],[length,1.33*r,rubber],[length,0,dark]
  ],8);
  // A folding spreader actually contacts its leg, even on the taller tripod.
  const link=add(A,mul(dir,.5));
  tube(ring(a,.014,hinge*.35),link,.014,'737677',6,.014,6);
  tube(ring(a,size,0),ring(a,size,.066),r*1.56,rubber,0,r*1.2,9);
  const tangent=[Math.cos(a),0,-Math.sin(a)];
  tube(add(B,mul(tangent,-1.38*r)),add(B,mul(tangent,1.38*r)),r*.72,steel,6,r*.72,8)
 }
 const hub=camera?.128:.083;
 turned(quad,O,Y,[
  [.072,0],[.072,.048,rubber],[hinge*.31,.048,dark],[hinge*.31,.066,steel,6],
  [hinge*.4,.066,rubber],[hinge*.4,.044,steel,6],[hinge-.058,.044,steel,6],
  [hinge-.041,hub,dark],[hinge+.037,hub,rubber],[hinge+.048,hub*.94,'80858c',6],
  [hinge+.059,.046,dark],[1.058,.046,dark],[1.069,.067,steel,6],
  [1.09,.067,trim,6],[1.15,.067,rubber],[1.16,.034,steel,6],
  ...(camera?[[1.27,.034,steel,6],[1.287,.09,dark],[1.32,.09,rubber],[1.32,0,dark]]:
    [[1.57,.034,'9a9ea2',6],[1.575,.048,steel,6],[1.63,.048,dark],[1.636,.023,steel,6],
     [1.86,.023,'a0a3a4',6],[1.867,.046,trim,6],[1.94,.046,rubber],[1.94,0,steel]])
 ]);
 tube([0,1.12,0],[.097,1.12,.035],.018,steel,6,.018,8);
 tube([.096,1.12,.035],[.137,1.12,.05],.038,rubber,0,.046,8)
}
// Static mesh. Geometry and normals follow the selected head's basis on the GPU.
function beam({quad}){
 const point=(i,z)=>[Math.cos(tau*i/40),Math.sin(tau*i/40),z];
 for(let i=0;i<40;i++){
  const a=point(i,0),b=point(i+1,0);
  quad(a,point(i,-1),point(i+1,-1),b,'ffffff',10,[a,a,b,b],[[0,0],[0,1],[1,1],[1,0]])
 }
}
function softbox({quad,box,tube}){
 // Rounded black flag, recessed diffusion cloth and a champagne piping seam.
 function frame(x,y,z,r){
  return Array.from({length:16},(_,k)=>{
   const corner=k>>2,t=corner*Math.PI/2+(k%4)*Math.PI/6;
   return [(corner===0||corner===3?1:-1)*(x-r)+Math.cos(t)*r,
    (corner<2?1:-1)*(y-r)+Math.sin(t)*r,z]
  })
 }
 const cloth=frame(.525,.718,-.185,.089),inside=frame(.53,.723,-.237,.092);
 const lip=frame(.555,.748,-.237,.117),piping=frame(.56,.753,-.207,.122);
 const seam=frame(.56,.753,-.193,.122),skirt=frame(.56,.753,-.108,.122);
 const shoulder=frame(.471,.642,-.011,.144),mount=frame(.168,.168,.197,.16);
 const mid=[0,0,-.185],tc=p=>[.5+p[0]/1.05,.5+p[1]/1.436];
 for(let i=0;i<16;i++){
  const j=(i+1)%16,band=(a,b,c,m)=>quad(a[i],a[j],b[j],b[i],c,m);
  const panel=i%4===3?'383c44':i%4===1?'24272e':'2f3238';
  quad(cloth[i],cloth[j],mid,mid,'fff8eb',5,[Z,Z,Z,Z],[tc(cloth[i]),tc(cloth[j]),tc(mid),tc(mid)]);
  band(cloth,inside,'b7b8b6',5);band(inside,lip,rubber);band(lip,piping,'3e4248');
  band(piping,seam,'d5ae7b',6);band(seam,skirt,dark);
  band(skirt,shoulder,panel,11);band(shoulder,mount,panel,11);
  if(i%4===1){
   tube(skirt[i],shoulder[i],.013,steel,6,.013,5);
   tube(shoulder[i],mount[i],.013,steel,6,.008,5)
  }
 }
 // Flash head, bayonet, cooling fins and a recessed exposure display.
 const sections=[[.17,0],[.17,.19,rubber],[.196,.217,dark],[.225,.217,steel,6],
  [.227,.184,rubber],[.24,.184,trim,6],[.244,.164,steel,6],[.358,.164,dark]];
 for(let i=0;i<4;i++){
  const d=.358+i*.028;
  sections.push([d,.149,rubber],[d+.014,.149,rubber],[d+.014,.164,steel,6],[d+.028,.164,dark])
 }
 sections.push([.521,.164,dark],[.537,.15,steel,6],[.537,.137,dark],[.532,.132,rubber],[.532,0,rubber]);
 turned(quad,O,Z,sections,20);
 box([0,.045,.537],[.202,.079,.008],'10151b');
 box([0,.045,.543],[.175,.049,.005],'29343e',4);
 for(let i=0;i<5;i++)box([-.07+i*.033,.045,.547],[.023,.031,.004],i<4?'f3b865':'645b50',7);
 tube([0,-.059,.532],[0,-.059,.558],.043,'939292',6,.038,12);
 tube([0,-.059,.558],[0,-.059,.562],.026,dark,0,.026,10);
 for(const k of [-1,1]){
  box([k*.083,-.054,.54],[.039,.022,.011],steel,6);
  tube([k*.218,-.20,.28],[k*.218,0,.317],.026,steel,6,.038,8);
  turned(quad,[0,0,.317],[k,0,0],[
   [.14,.061],[.203,.061,rubber],[.203,.073,steel,6],[.231,.073,dark],
   [.24,.061,trim,6],[.274,.061,rubber],[.274,.023,dark],[.278,.023,steel,6],[.278,0,steel,6]
  ])
 }
 tube([-.218,-.20,.28],[.218,-.20,.28],.027,steel,6);
 // Rear power lead and strain relief. Return the cable to the yoke so it
 // rotates with the source even when the lamp is raised.
 tube([.095,-.098,.53],[.095,-.098,.588],.024,steel,6,.018,8);
 const lead=[[.095,-.098,.577],[.095,-.121,.631],[.089,-.235,.65],
  [.075,-.316,.604],[.06,-.32,.496],[.038,-.24,.36],[.019,-.20,.28]];
 for(let k=1;k<lead.length;k++)tube(lead[k-1],lead[k],.012,rubber,0,.012,5)
}
function camera({quad,box,tube}){
 turned(quad,O,Y,[
  [1.252,0],[1.259,.077,rubber],[1.29,.11,dark],[1.306,.11,trim,6],[1.31,.124,steel,6],
  [1.373,.124,dark],[1.394,.099,steel,6],[1.394,0,dark]
 ],16);
 tube([-.162,1.344,0],[.162,1.344,0],.053,steel,6);
 tube([.135,1.344,0],[.338,1.25,.34],.016,steel,6,.016,8);
 tube([.306,1.265,.29],[.414,1.21,.46],.03,rubber,0,.038,8);
 box([0,1.41,0],[.415,.047,.196],steel,6);
 box([0,1.584,0],[.59,.307,.238],dark);
 box([0,1.714,0],[.592,.052,.249],'41444b',6);
 box([.219,1.585,-.018],[.166,.32,.25],rubber);
 turned(quad,[.223,1.425,-.122],Y,[
  [0,0],[0,.076,rubber],[.017,.09,dark],[.257,.09,rubber],[.277,.086,steel,6],
  [.303,.069,dark],[.303,.043,rubber],[.319,.043,steel,6],[.319,0,steel,6]
 ]);
 // Eyepiece, hot shoe, thumb wheel and shutter controls.
 box([-.042,1.776,0],[.195,.103,.21],rubber);
 box([-.042,1.834,0],[.106,.013,.102],steel,6);
 box([-.042,1.771,.118],[.159,.094,.08],dark);
 box([-.042,1.771,.159],[.116,.063,.018],rubber);
 box([-.042,1.771,.17],[.082,.039,.008],'20364a',6);
 for(const k of [-1,1]){
  turned(quad,[k*.204,1.735,.025],Y,[
   [0,.065],[.017,.065,steel,6],[.051,.065,rubber],[.054,.061,steel,6],[.054,0,dark]
  ]);
  box([k*.204,1.791,.067],[.008,.005,.029],'d5c7af',4);
  tube([.222,1.587+k*.087,.119],[.222,1.587+k*.087,.14],.02,steel,6,.02,8)
 }
 tube([.222,1.587,.118],[.222,1.587,.147],.045,steel,6);
 tube([.222,1.587,.147],[.222,1.587,.151],.03,rubber);
 box([-.035,1.584,.133],[.394,.247,.038],rubber);
 // Small focus reticle and exposure marks, without implying a second live image.
 box([-.035,1.584,.155],[.356,.207,.009],'455e72',4);
 box([-.035,1.502,.161],[.356,.037,.005],'253342',4);
 for(const k of [-1,1]){
  box([-.035,1.6+k*.037,.163],[.087,.009,.005],'c5d9de',4);
  box([-.035+k*.043,1.6,.163],[.009,.074,.005],'c5d9de',4);
  box([-.035+k*.107,1.502,.165],[.096,.009,.005],'deb779',4)
 }
 // Zoom ring, focus ring, flared hood and a recessed multi-coated front element.
 turned(quad,[-.04,1.585,0],[0,0,-1],[
  [.11,.121],[.141,.121,steel,6],[.145,.143,trim,6],[.166,.143,dark],
  [.17,.153,steel,6],[.245,.153,rubber],[.251,.143,steel,6],
  [.299,.143,dark],[.307,.149,trim,6],[.319,.149,trim,6],
  [.323,.143,dark],[.351,.143,dark],[.358,.157,steel,6],[.43,.157,rubber],
  [.436,.148,steel,6],[.47,.148,dark],[.488,.17,dark],[.521,.174,rubber],
  [.526,.168,steel,6],[.526,.154,dark],[.503,.147,rubber],[.503,.135,steel,6],
  [.494,.127,rubber],[.494,.111,'243748',6],[.499,.084,'385164',12],
  [.501,.053,'1d3043',12],[.502,0,'111b2b',12]
 ],24);
 for(let i=0;i<28;i++){
  const a=i*tau/28,x=Math.cos(a),y=Math.sin(a);
  for(const [r,z] of [[.153,-.207],[.157,-.395]])
   box([-.04+x*r,1.585+y*r,z],[.008,.008,.066],dark)
 }
}
root.LSStage3D=function(canvas){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true});
 if(!gl)throw Error('三维棚景需要 WebGL 2');
 const prog=gl.createProgram();
 for(const [type,text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const sh=gl.createShader(type);
  gl.shaderSource(sh,text);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
  gl.attachShader(prog,sh);gl.deleteShader(sh)
 }
 gl.linkProgram(prog);
 if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
 gl.useProgram(prog);gl.enable(gl.DEPTH_TEST);
 const locs=new Map(),loc=k=>{
  if(!locs.has(k))locs.set(k,gl.getUniformLocation(prog,k));
  return locs.get(k)
 };
 const f=(k,x)=>gl.uniform1f(loc(k),x),i=(k,x)=>gl.uniform1i(loc(k),x);
 const put=(k,a)=>gl.uniform3fv(loc(k),a),matrix=(k,a)=>gl.uniformMatrix3fv(loc(k),false,a.flat());
 function bind(data,target=gl.ARRAY_BUFFER){
  const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);return b
 }
 function attr(index,n,stride=0,offset=0){
  gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,n,gl.FLOAT,false,stride,offset)
 }
 function make(fn){
  const data=build(fn),vao=gl.createVertexArray();
  gl.bindVertexArray(vao);const buf=bind(data);
  attr(0,3,48,0);attr(1,3,48,12);attr(2,3,48,24);attr(3,2,48,36);attr(4,1,48,44);
  return {vao,buffers:[buf],count:data.length/12}
 }
 const objects=[room,sweep,dais,stand,softbox,camera,g=>stand(g,true),beam].map(make);
 function release(m){
  if(!m)return;
  for(const b of m.buffers)gl.deleteBuffer(b);
  gl.deleteVertexArray(m.vao);
  if(m.tex)gl.deleteTexture(m.tex)
 }
 function texture(img){
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  if(img)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
  else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  for(const coord of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,coord,gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  return t
 }
 const blanco=texture(null);
 let item=null,plate=null,lastImage=null;
 function load(src,img){
  const m={vao:gl.createVertexArray(),buffers:[],half:src.half,kind:src.sample?4:img?3:src.rgb?2:1};
  try{
   gl.bindVertexArray(m.vao);
   [src.pos,src.norm,src.rgb,src.uv].forEach((data,k)=>{
    if(!data)return;
    m.buffers.push(bind(data instanceof Float32Array?data:new Float32Array(data)));attr(k,k===3?2:3)
   });
   const ix=ArrayBuffer.isView(src.idx)?src.idx:new Uint32Array(src.idx);
   m.buffers.push(bind(ix,gl.ELEMENT_ARRAY_BUFFER));
   m.type=ix instanceof Uint32Array?gl.UNSIGNED_INT:ix instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_BYTE;
   m.count=ix.length;
   if(img)m.tex=texture(img);
   if(gl.getError()!==gl.NO_ERROR)throw Error('影棚预览资源不足')
  }catch(err){release(m);throw err}
  release(item);item=m
 }
 function show(j,s=O,b=basis){
  matrix('basis',b);put('shift',s);const m=objects[j];
  gl.bindVertexArray(m.vao);gl.drawArrays(gl.TRIANGLES,0,m.count)
 }
 function backdrop(state,look){
  const lib=root.LSBackdrops,config=lib?.normalize(state.background)||{};
  const {image,id}=lib?.resolve(config,look.id||state.look)||{};
  if(image!==lastImage){
   if(plate)gl.deleteTexture(plate);
   plate=image?texture(image):null;lastImage=image
  }
  gl.bindTexture(gl.TEXTURE_2D,plate||blanco);
  i('photoMode',image?2:id==='solid'?1:0);
  put('paper',id==='solid'?color(config.color):look.rgb?.[0]||[.58,.6,.63]);
  if(!image)return;
  const scale=Math.max(1.47/image.naturalWidth,1/image.naturalHeight)*config.zoom*.01;
  const u=1.47/(scale*image.naturalWidth),v=1/(scale*image.naturalHeight);
  gl.uniform4f(loc('crop'),u,v,(1-u)*(100+config.x)/200,(1-v)*(100+config.y)/200);
  f('photoLight',config.light*.01)
 }
 function draw(state,look={},orbit={}){
  const {yaw=21,pitch=25,zoom=1,progress=1,selected=0,guides=true}=orbit;
  const w=canvas.width,h=canvas.height;
  const az=yaw*rad,el=pitch*rad,t=clamp(progress,0,1);
  const forward=ring(az,Math.cos(el),Math.sin(el)),right=[Math.cos(az),0,-Math.sin(az)],up=cross(forward,right);
  const eye=add([0,1.37,0],mul(forward,13));
  const focal=13*Math.min(w/6.78,h/6.29)*zoom;
  const project=p=>{
   const a=sub(p,eye),k=focal/(-dot(forward,a));
   return {x:.5+dot(a,right)*k/w,y:.5-dot(a,up)*k/h}
  };
  gl.viewport(0,0,w,h);
  gl.clearColor(.087,.09,.102,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform2f(loc('lens'),2*focal/w,2*focal/h);
  matrix('view',[X,Y,Z].map(a=>[dot(a,right),dot(a,up),dot(a,forward)]));
  put('eye',eye);
  // The inspection camera is independent. A positive shooting angle moves
  // the shooting camera towards +X, matching both output renderers.
  const bearing=(state.view??0)*rad;
  const axis=ring(bearing,1,0),side=[axis[2],0,-axis[0]];
  const cameraBasis=[side,Y,axis];
  const guide=guides&&selected>=0&&selected<=3?selected:-1;
  const subjectY=.81+.74*(item?.half[1]||1);
  i('guide',guide);f('arc',Math.atan2(axis[0],axis[2])/tau);f('subjectY',subjectY);
  put('cameraRight',side);put('cameraAxis',axis);
  // AMBRE stores angles in the room. GLB lighting is relative to the lens.
  const lightOrigin=item?.kind===4?0:bearing;
  const key=state.light??-44,heights=[state.elevation??32,state.fillHeight??21,state.rimHeight??44];
  const angles=[key,state.fillAngle??(key<0?63:-63),state.rimAngle??(key<0?-143:143)];
  const powers=[state.power??100,state.fill??90,state.rim??105];
  const fades=powers.map((power,j)=>{
   const n=clamp((t-.06-.20*j)/.32,0,1);
   return power*.01*n*n*(3-2*n)
  });
  const rigs=angles.map((angle,j)=>{
   const a=angle*rad+lightOrigin,r=2.24,elev=heights[j],y=1.58+elev*.024;
   const tilt=Math.atan2(y-subjectY,r),z=ring(a,Math.cos(tilt),Math.sin(tilt)),x=[Math.cos(a),0,-Math.sin(a)];
   const head=[x,cross(z,x),z],p=ring(a,r,y);
   const foot=add(p,rotate(head,[0,-.20,.28]));
   const height=j===1?.87:1,width=j===2?.64:height;
   return {p,head,foot,tip:y+.70*Math.cos(tilt),a,r,width,height}
  });
  if(guide>=0&&guide<3)gl.uniform2f(loc('aperture'),rigs[guide].width,rigs[guide].height);
  const tint=look.rgb?.[1]||[1,.84,.62];
  put('accent',tint);put('lightPos[0]',rigs.flatMap(r=>r.p));put('tripods[0]',rigs.flatMap(r=>r.foot));
  const colors=state.lightColors||[tint.map(k=>.58+.42*k),[.78,.89,1],tint.map(k=>.43+.57*k)];
  put('lightRGB[0]',colors.flat());
  put('power',fades);f('start',.20+.80*Math.min(1,t*1.25));
  gl.uniform2f(loc('baseSize'),.74*(item?.half[0]||.5),.74*(item?.half[2]||.46));
  gl.uniform4f(loc('cutaway'),0,0,0,0);
  i('objectKind',0);gl.bindTexture(gl.TEXTURE_2D,blanco);
  show(0);
  if(dot(eye,axis)>-3.35){backdrop(state,look);show(1,O,cameraBasis)}
  show(2);
  const pins=rigs.map(({a,r,tip})=>{
   const pin=project(ring(a,r,tip));
   pin.ring=Array.from({length:72},(_,k)=>project(ring(k*tau/72+lightOrigin,r,tip)));
   return pin
  });
  const y=subjectY;
  // A telescopic head follows the virtual lens. Compress the travel at extreme
  // elevations so that even a near-vertical packshot remains inside the set.
  const cameraY=clamp(y+1.62*Math.sin((state.pitch||0)*rad),.82,3.16);
  const lean=Math.atan2(cameraY-y,2.85),s=Math.sin(lean),c=Math.cos(lean);
  const cam=ring(bearing,2.85,cameraY);
  const head=[side,add(mul(Y,c),mul(axis,-s)),
    mul(add(mul(axis,c),mul(Y,s)),clamp(.72+.0028*(state.zoom||100),.79,1.55))];
  const lensPin=project(add(cam,mul(head[1],.21)));
  lensPin.ring=Array.from({length:360},(_,k)=>project(ring(k*rad,2.85-.21*s,cameraY+.21*c)));
  pins.push(lensPin);
  const center=project([0,y,0]);
  let subject=null;
  if(item){
   // Keep the product stationary on its plinth as the lens moves around it.
   const orientation=basis.map(v=>mul(v,.74));
   matrix('basis',orientation);
   put('shift',[0,y,0]);f('gloss',1-(state.roughness??50)/100);
   i('objectKind',state.clay?1:item.kind);
   gl.bindTexture(gl.TEXTURE_2D,item.tex||blanco);gl.bindVertexArray(item.vao);
   gl.drawElements(gl.TRIANGLES,item.count,item.type,0);
   const [x0,y0,z0]=item.half;
   let left=1,rightBound=0,top=1,bottom=0;
   for(const x of [-x0,x0])for(const dy of [-y0,y0])for(const z of [-z0,z0]){
     const pt=project(add([0,y,0],rotate(orientation,[x,dy,z])));
     left=Math.min(left,pt.x);rightBound=Math.max(rightBound,pt.x);
     top=Math.min(top,pt.y);bottom=Math.max(bottom,pt.y)
   }
   subject={left,right:rightBound,top,bottom};
  gl.uniform4f(loc('cutaway'),(left+rightBound)*.5*w,(1-(top+bottom)*.5)*h,Math.max(2,w*(rightBound-left)*.52),Math.max(2,h*(bottom-top)*.52))
  }
  i('objectKind',0);
  function hardware(){
   rigs.forEach(({p,head,foot,width,height},j)=>{
    show(3,[foot[0],0,foot[2]],[X,mul(Y,foot[1]/1.94),Z]);
    f('lux',Math.sqrt(fades[j]));put('emitter',colors[j]);
    show(4,p,[mul(head[0],width),mul(head[1],height),head[2]])
   });
   show(6,[cam[0],0,cam[2]],[side,mul(Y,(cameraY-.265)/1.32),axis]);
   show(5,sub(cam,mul(head[1],1.585)),head)
  }
  // Resolve the nearest faces first, so several layers of fabric, brackets
  // and stand tubing don't accumulate opacity over the product.
  gl.colorMask(false,false,false,false);hardware();
  gl.colorMask(true,true,true,true);gl.depthFunc(gl.EQUAL);
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  hardware();gl.depthFunc(gl.LESS);
  if(guide>=0&&guide<3&&fades[guide]>0){
   const {p,head,width,height}=rigs[guide],length=Math.hypot(p[0],p[1]-y,p[2]);
   f('lux',Math.sqrt(fades[guide]));put('emitter',colors[guide]);
   gl.depthMask(false);
   show(7,sub(p,mul(head[2],.237)),[mul(head[0],width),mul(head[1],height),mul(head[2],length+.58)]);
   gl.depthMask(true)
  }
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
  return {pins,center,subject}
 }
 function destroy(){
  release(item);objects.forEach(release);
  if(plate)gl.deleteTexture(plate);gl.deleteTexture(blanco);
  gl.deleteProgram(prog);gl.getExtension('WEBGL_lose_context')?.loseContext()
 }
 return {load,draw,destroy}
}
})(globalThis);
