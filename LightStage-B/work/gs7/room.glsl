#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 frag;
uniform vec2 sz;
uniform vec3 eye, forward, rightV, upV;
uniform float focal;
uniform vec3 keyPos, keyCol;
uniform float keyPower, spread;
uniform int room;
uniform ivec4 limits;
uniform int boxCount;
uniform vec3 lamps[5],radiance[5];
uniform vec2 widths[5];
uniform float ior, level, showInk, hasLiquid, hasStem;
uniform sampler2D frontArt,backArt,nse,pumpAtlas,wallSlope;
uniform float lodBase;
uniform vec2 phase;
uniform vec4 plastic; // side thickness, roughness, absorption, cap haze
#define THICK plastic.x
const float PI=3.141592653589793;
const float TAU=6.283185307179586, BIG=1.e4, TINY=0.00017;
const vec3 UP=vec3(0.,0.,1.);
const vec3 COOL=vec3(.81,.942,1.);
const vec3 WARM=vec3(1.,.91,.8);
// !dimensions!
vec3 moldColor(vec3 original){
    return mix(original,BODY_HUE*max(original.r,max(original.g,original.b)),CUSTOM);
}
vec3 capColor(vec3 original){
    return mix(original,CAP_HUE*max(original.r,max(original.g,original.b)),CUSTOM);
}
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float fifth(float x){return x*x*x*x*x;}
vec2 safeUnit(vec2 v){return v*inversesqrt(max(dot(v,v),1.e-12));}
float grain(vec2 p){return textureLod(nse,p*(1./256.),0.).r;}
float flick(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 ward(vec3 p){
   vec3 v=keyPos-p;
   float falloff=min(2.1,256./max(dot(v,v),1.));
   return keyCol*keyPower*falloff;
}
vec3 diffuse(vec3 p,vec3 n){
   float nl=dot(normalize(keyPos-p),n);
   float kd=max(0.,(nl+spread*.095)/(1.+spread*.095));
   float rc=sat(dot(n,normalize(vec3(7.8,5.4,4.4)-p)));
   float fill=sat(dot(n,normalize(vec3(-6.,7.5,4.8)-p)));
   return vec3(.214+.074*n.z)+.052*WARM+COOL*(.38*rc+.189*fill)+1.31*kd*ward(p);
}
float boxbeam(vec3 p,vec3 d,vec3 lamp,vec2 size,float gloss){
    vec3 v=lamp-p;
    vec3 z=normalize(lamp-vec3(0.,0.,-.75));
    float vn=dot(z,d);
    if(vn<.025)return 0.;
    vec3 r=p+dot(v,z)/vn*d-lamp;
    vec3 ax=normalize(cross(z,UP));
    vec2 u=abs(vec2(dot(ax,r),dot(cross(z,ax),r)));
    vec2 w=.5*size;
    float s=.075+gloss*length(v);
    vec2 f=1.-smoothstep(max(vec2(0.),w-s),w+s,u);
    return f.x*f.y*min(1.,w.x/s)*min(1.,w.y/s);
}
vec3 softbox(vec3 p,vec3 d,float gloss){
    vec3 col=vec3(0.);
    for(int i=0;i<boxCount;i++)col+=radiance[i]*boxbeam(p,d,lamps[i],widths[i],gloss);
    return col;
}
// Upright panels in world space. A physically separate far wall is intersected by exit rays.
vec3 studioWall(vec3 p,vec3 d,float lens){
    vec2 n=safeUnit(d.xy);
    float b=dot(n,p.xy);
    float dist=max(0.,sqrt(max(0.,b*b+31.*31.-dot(p.xy,p.xy)))-b);
    vec3 pos=p+d*dist/max(.002,length(d.xy));
    float a=atan(pos.x,pos.y);
    float strip=abs(fract(a*(2./PI)+.5)-.5);
    float horizon=1.-smoothstep(0.,29.,abs(pos.z-1.6));
    float sun=sat(.17+.83*dot(normalize(pos.xy),-normalize(keyPos.xy)));
    float q=.009+.012*lens;
    float light=.38+.36*horizon+.27*sun*keyPower;
    float wallRim=.9+.1*sin(13.*a+2.)+.09*cos(.33*pos.z);
    if(room==2){
        float band=abs(fract(a*30./PI+.37)-.5);
        float bars=smoothstep(.139-lens*.023,.155+lens*.023,band);
        float horizonLine=1.-smoothstep(.045,.13,abs(fract(pos.z/4.1)-.5));
        vec3 board=mix(vec3(.032,.049,.066),vec3(.94,.933,.872),bars);
        return mix(board,vec3(.83,.212,.076),.68*horizonLine)*(.86+.15*horizon);
    }
    if(room==1){
        vec3 c=vec3(.75,.773,.786)*(.76+.30*sun+.08*keyPower)*(.65+.35*horizon);
        return c*(.86+.14*sin(2.*a))+.085*keyCol;
    }
    float panel=smoothstep(.163-q,.163+q,strip);
    float oak=smoothstep(.164-q,.164+q,strip)*(1.-smoothstep(.206-q,.206+q,strip));
    vec3 matte=mix(vec3(.017,.022,.026),vec3(.219,.241,.256),panel);
    matte=mix(matte,vec3(.132,.100,.078),oak);
    float line=1.-smoothstep(.001,.007+q,abs(strip-.141));
    float glint=pow(max(0.,cos(a+.26)),18.);
    matte+=vec3(.041,.030,.021)*line+glint*COOL*.011;
    return matte*light*wallRim*(.89+.115*keyCol);
}
// Analytic attenuated soft shadow of a finite, partially transmitting upright.
float footprint(vec2 q,vec2 light,float base,float h,float width,float blur){
    float farthest=length(light);
    vec2 e=-light/farthest;
    float t=dot(q,e),crossD=abs(dot(q,vec2(e.y,-e.x)));
    float lo=farthest*base/(13.2-base),hi=farthest*h/(13.2-h);
    float z=clamp(t,lo,hi),magnify=1.+z/farthest;
    float w=width*magnify;
    float pen=blur*(.052+.119*z);
    float sd=length(vec2(t-z,crossD))-w;
    return 1.-smoothstep(-pen,pen,sd);
}
vec3 table(vec3 x,vec3 d,float lens){
    vec2 uv=x.xy;
    float rad=length(uv/R);
    float r2=dot(x.xy,x.xy);
    vec3 albedo;
    if(room==0){
        vec2 w=mat2(.905,.425,-.425,.905)*uv;
        w.y+=.058*grain(w*vec2(.48,.72))+.026*sin(w.x*1.8+w.y*.7);
        float base=grain(w*vec2(.66,4.81));
        float fibers=grain(w*vec2(3.74,22.3)+base*.4);
        float pits=grain(w*vec2(5.43,64.8));
        float k=.170+.251*base+.233*fibers+.19*mix(pits,.5,.76*lens);
        albedo=mix(vec3(.187,.114,.061),vec3(.505,.331,.186),k);
        albedo+=.060*(grain(w*.385)-.5)*WARM;
    }else if(room==1) albedo=vec3(.736,.748,.758);
    else{
        float m=min(abs(fract(uv.x/2.+.5)-.5),abs(fract(uv.y/2.+.5)-.5));
        albedo=mix(vec3(.186,.249,.28),vec3(.706,.721,.714),smoothstep(.003,.022+.013*lens,m));
    }
    float s=footprint(uv,keyPos.xy,0.,8.,.946,spread);
    float h=footprint(uv,keyPos.xy,8.,9.9,.48,spread);
    vec3 k=ward(x)*1.47*sat(normalize(keyPos-x).z);
    vec3 shade=vec3(1.)-max(s*vec3(.968,.861,.81),h*vec3(.95,.873,.86));
    vec3 fill=vec3(.30,.313,.342)+.175*exp(-.014*dot(uv-vec2(5.,4.),uv-vec2(5.,4.)))*COOL;
    float contact=(1.-.41*exp(-1.91*max(0.,rad-.82)))*(1.-.31*exp(-15.*max(0.,rad-1.)));
    vec3 c=albedo*(fill+k*shade)*contact;
    vec2 dir=-normalize(keyPos.xy);
    float along=dot(uv,dir),perp=dot(uv,vec2(-dir.y,dir.x));
    float path=max(0.,along);
    // Low-cost projection of transmitted light, not a caustic solver.
    float wash=exp(-.33*sq(path-2.63)-sq(perp/(.26+.21*spread)))*smoothstep(.55,1.72,along);
    c+=wash*.257*k*moldColor(vec3(.12,.79,.90))/(1.+.64*spread);
    float shine=pow(max(0.,dot(reflect(d,UP),normalize(keyPos-x))),23.);
    c+=.11*k*shine*(1.-s);
    // Fresnel response of the lacquered table to the reflection of the foot.
    vec2 toCam=-safeUnit(d.xy);float side=abs(dot(uv,vec2(toCam.y,-toCam.x)));
    float reach=dot(uv,toCam);
    float broad=.18+.128*max(reach,0.);
    float nearFoot=(1.-smoothstep(.87-broad,.87+broad,side))*exp(-.93*max(0.,reach-.7))*smoothstep(.48,.94,reach);
    c=mix(c,moldColor(vec3(.037,.175,.202)),.195*nearFoot);
    c*=1.-.145*exp(-sq((rad-.942)*10.));
    return c;
}
vec3 roomRay(vec3 p,vec3 d,float lens){
    if(d.z>=-.00001)return studioWall(p,d,lens);
    float t=(-5.-p.z)/d.z;
    if(t<0.)return studioWall(p,d,lens);
    vec3 q=p+t*d;
    float bound=max(abs(q.x)-12.4,max(q.y-11.7,-12.8-q.y));
    float width=.035+.285*lens;
    if(bound>width)return studioWall(p,d,lens);
    vec3 desk=table(q,d,lens);
    if(bound< -width)return desk;
    return mix(desk,studioWall(p,d,lens),smoothstep(-width,width,bound));
}
vec3 specular(vec3 p,vec3 dir,float r){
    vec3 env=mix(vec3(.334,.221,.161),vec3(.178,.202,.209),smoothstep(-.37,.22,dir.z));
    float strip=smoothstep(.85,.921,max(abs(dir.x),abs(dir.y)));
    env+=.26*COOL*pow(sat(dot(dir,normalize(vec3(-.64,-.69,.22)))),26.);
    if(room==0)env*=1.-.65*strip;
    if(room==1)env+=vec3(.28);
    float area=boxbeam(p,dir,vec3(3.7,6.45,-1.18),vec2(1.6,5.1),.12+r);
    return softbox(p,dir,r)+env+.94*area*vec3(.37,.94,1.);
}
