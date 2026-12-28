/* All positions are world coordinates. Bottle base = origin, Y up, +Z front.
   Analytic intersections for metal. Rounded boxes use slab culling and signed
   distance refinement. Studio lighting is an artistic approximation. */
(function(root){
'use strict';
const {min,max,abs,sqrt,sin,cos,exp,pow,atan2}=Math, rad=Math.PI/180, INF=1e5;
const saturate=x=>max(0,min(1,x));
const mix=(a,b,t)=>a+(b-a)*t;
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
// Downsample the decal once per worker. Thin letters should remain legible
// both on a small live view and on a high resolution product shot.
const nextLevel=new WeakMap();
function decalLevel(src,span){
 while(src&&src.n>max(128,span*1.7)&&src.n%2===0){
   if(!nextLevel.has(src)){
     let n=src.n/2,data=new Uint8Array(n*n),d=src.data;
     for(let y=0;y<n;y++)for(let x=0;x<n;x++){
       let k=(y*src.n+x)*2;
       data[n*y+x]=(d[k]+d[k+1]+d[k+src.n]+d[k+src.n+1]+2)>>2;
     }
     nextLevel.set(src,{n,data});
   }
   src=nextLevel.get(src);
 }
 return src;
}
function scene(s,W,H,label,plate=null){
 const {camera:c,parts,material,environment:e}=s;
 // A solid is one RGB triplet. A photograph is already cropped, in display
 // space, with one RGBA texel per output pixel. Neither is part of scene JSON.
 if(s.transparent)plate=null;
 const texel=(x,y)=>plate.length===3?0:4*(min(H-1,max(0,y|0))*W+min(W-1,max(0,x|0)));
 const yaw=c.yaw*rad,tilt=c.pitch*rad,C=cos(yaw),S=sin(yaw),T=sin(tilt),U=cos(tilt);
 const ax=S*U,ay=T,az=C*U, foc=70/24,dist=5.36*foc/c.zoom/min(1,W/H/.8);
 const ox=dist*ax,oy=dist*ay+1.745,oz=dist*az,scale=24/c.focal/H;
 const decalSpan=1.72/(dist*scale);
 let decal;
 const cx=W*(.5+c.panX),cy=H*(.479-c.panY),exposure=pow(2,s.exposure*.65);
 const liquid=rgb(material.liquid),lid=rgb(material.cap),rough=material.roughness;
 const top=rgb(e.top),bottom=rgb(e.bottom),floor=rgb(e.floor),glow=rgb(e.glow);
 const lights=s.lights.map(l=>{
    let a=l.azimuth*rad,h=l.elevation*rad,co=rgb(l.color),p=l.on?l.power/100:0;
    return {a,h,x:sin(a)*cos(h),y:sin(h),z:cos(a)*cos(h),w:.03+.00138*l.size,hh:.13+.0035*l.size,co,p,sx:sin(a-yaw),sz:cos(a-yaw)}
 });
 let ambient=.11,keyX=0,energy=0,lightTint=[.06,.06,.06];
 for(let l of lights){
   const power=l.p*max(...l.co);
   ambient+=.445*power;energy+=power;keyX+=l.sx*power*(l.sz+.97);
   for(let j=0;j<3;j++)lightTint[j]+=l.co[j]*l.p*.5;
   l.flux=power;
 }
 const tint=lightTint.map(v=>v/(.06+.5*energy));
 const [red,green,blue]=tint.map(v=>.22+.78*v);
 const backFlux=lights.reduce((sum,l)=>sum+l.flux*max(0,-l.sz)*(.98-.52*l.y),0);
 const sweep=keyX/(.3+energy),gx=e.glowX+sweep*.19,shade=e.brightness*(.21+.74*ambient);
 // Outer and inner walls of the flacon.
 function box(x,y,z,u,v,w,X,Y,Z,R){
   let tx=(-X-x)/u,bx=(X-x)/u,ty=(-Y-y)/v,by=(Y-y)/v,tz=(-Z-z)/w,bz=(Z-z)/w;
   let t=max(min(tx,bx),min(ty,by),min(tz,bz),0),end=min(max(tx,bx),max(ty,by),max(tz,bz));
   if(t>end)return INF;
   for(let n=0;n<12;n++){
     let fx=abs(x+u*t)-X+R,fy=abs(y+v*t)-Y+R,fz=abs(z+w*t)-Z+R;
     let i=max(fx,0),j=max(fy,0),k=max(fz,0);
     let d=sqrt(i*i+j*j+k*k)-R;
     if(d<.00014)return t;
     // Tangent plane of the convex offset surface. A plain distance step
     // converges too slowly on the almost horizontal shoulder of the glass.
     let forward=-(i*(x+u*t<0?-u:u)+j*(y+v*t<0?-v:v)+k*(z+w*t<0?-w:w));
     if(forward<=1e-10)return INF;
     t+=d*(d+R)/forward;
     if(t>end)return INF;
   }
   return INF;
 }
 function cylinder(x,y,z,u,v,w,r,low,high){
   let a=u*u+w*w,b=x*u+z*w,q=b*b-a*(x*x+z*z-r*r);
   if(q<0)return INF;
   let d=sqrt(q),t=(-b-d)/a,m=(-b+d)/a,f=(low-y)/v,k=(high-y)/v;
   let near=max(t,min(f,k),0),far=min(m,max(f,k));
   return near<=far?near:INF;
 }
 // Evaluate softboxes and dark studio flags in a reflected direction.
 let lr=0,lg=0,lb=0;
 function studio(x,y,z,u,v,w,blur){
   const a=atan2(u,w);
   const strip=pow(max(0,1-abs(v-.67)*5.9),3)*.36;
   const edge=.032+.12*max(0,v)+strip+.048*cos(a*6+.4)*cos(a*6+.4);
   lr=edge*lightTint[0];lg=edge*lightTint[1];lb=edge*lightTint[2];
   for(let k=0;k<3;k++){
     let L=lights[k];if(!L.p)continue;
     let delta=a-L.a+.105*(x*cos(L.a)-z*sin(L.a));
     delta=abs(delta);if(delta>Math.PI)delta=6.283185307-delta;
     let P=delta/(L.w+.31*blur),Q=(v-L.y*.66+.112*(y-1.75))/(L.hh+.14+.16*blur);
     let d=P*P+Q*Q;
     if(d>45)continue;
     let rect=max(abs(P),abs(Q));
     let smooth=saturate(.5+(1-rect)/(.065+1.5*blur));
     let f=L.p*(1.4-.54*blur)*(.86*smooth*smooth*(3-2*smooth)+.31*exp(-d*.49)+.12*exp(-d*.095));
     lr+=L.co[0]*f;lg+=L.co[1]*f;lb+=L.co[2]*f;
   }
 }
 // Text is sampled in local 3D coordinates on the front surface.
 function ink(x,y){
   if(!decal||x<-.857||x>.857||y<.43||y>2.136)return 0;
   let X=clampSample((x/.86+1)*.5*decal.n-.5),Y=clampSample((2.14-y)/1.72*decal.n-.5);
   const ix=X|0,iy=Y|0;
   const idx=iy*decal.n+ix,d=decal.data,f=X-ix,g=Y-iy;
   return saturate(mix(mix(d[idx],d[idx+1],f),mix(d[idx+decal.n],d[idx+decal.n+1],f),g)/255*(decal.n<=256?1.19:1));
 }
 function clampSample(q){return max(0,min(decal.n-1.001,q))}
 let rr=0,gg=0,bb=0;
 function bottle(x,y,z,u,v,w,mirror){
   let t=INF,id=-1;
   if(parts.glass||parts.liquid){
     t=parts.glass?box(x,y-1.27,z,u,v,w,1.05,1.27,.48,.17):box(x,y-1.23,z,u,v,w,.932,.96,.37,.14);
     if(t<INF)id=0;
   }
   if(parts.cap){
     let tc=cylinder(x,y,z,u,v,w,.525,2.81,3.55);
     if(tc<t){t=tc;id=1}
     tc=cylinder(x,y,z,u,v,w,.31,2.51,2.823);
     if(tc<t){t=tc;id=2}
     tc=cylinder(x,y,z,u,v,w,.377,2.535,2.591);
     if(tc<t){t=tc;id=2}
     tc=cylinder(x,y,z,u,v,w,.527,2.814,2.841);
     if(tc<t){t=tc;id=3}
   }
   if(id===-1)return false;
   x+=t*u;y+=t*v;z+=t*w;
   let nx=0,ny=0,nz=0;
   if(id>0){
     let r=sqrt(x*x+z*z),theta=atan2(x,z),flute=1,cap=id===1;
     let high=cap?3.55:(id===3?2.841:r>.311?2.591:2.823);
     let low=cap?2.81:(id===3?2.814:r>.311?2.535:2.51);
     let rim=cap?.018:.006,side=cap?.525:id===3?.527:r>.311?.377:.31;
     let bevel=saturate((y-high+rim)/rim)-saturate((low+rim-y)/rim);
     if(r<side-rim && (abs(y-high)<.0001||abs(y-low)<.0001))ny=y>(low+high)*.5?1:-1;
     else{
       ny=bevel*.83;
       let q=theta;
       if(cap&&y>2.87&&y<3.515){
         const amp=saturate(H/570*c.zoom*c.focal/70*abs(cos(theta-yaw)));
         q+=.082*sin(88*theta)*amp;
         flute=1-amp*(.40+.36*cos(theta*88));
       }
       nx=sin(q)*sqrt(1-ny*ny);nz=cos(q)*sqrt(1-ny*ny);
     }
     let dot=u*nx+v*ny+w*nz;
     studio(x,y,z,u-2*dot*nx,v-2*dot*ny,w-2*dot*nz,cap?.33:.13);
     const fre=pow(1-abs(dot),4);
     let h=(cap?.22+.32*fre:.83+.13*fre)*flute;
     let f=(.3+.48*max(0,ny)+.22*max(0,nz))*ambient*flute;
     if(cap){
       let sheen=(.10*exp(-36*(sin(theta-yaw)+.56)**2)+.037*exp(-16*(sin(theta-yaw)-.68)**2))*flute*ambient*(1-abs(ny));
       rr=(lid[0]*f+sheen)*red+lr*h;gg=(lid[1]*f+sheen)*green+lg*h;bb=(lid[2]*f+sheen)*blue+lb*h;
     }else{
       let dark=y<2.602&&y>2.583||y>2.741&&y<2.752?.25:1;
       rr=(.55*f+lr*h)*dark;gg=(.37*f+lg*h*.82)*dark;bb=(.16*f+lb*h*.53)*dark;
     }
     return true;
   }
   let clear=parts.glass;
   let X=clear?1.05:.932,Y=clear?1.27:.96,Z=clear?.48:.37,R=clear?.17:.14,m=clear?1.27:1.23;
   let dx=max(0,abs(x)-(X-R)),dy=max(0,abs(y-m)-(Y-R)),dz=max(0,abs(z)-(Z-R));
   let inv=1/max(.0001,sqrt(dx*dx+dy*dy+dz*dz));
   nx=(x<0?-dx:dx)*inv;ny=(y<m?-dy:dy)*inv;nz=(z<0?-dz:dz)*inv;
   let d=-(nx*u+ny*v+nz*w),fres=.042+.958*pow(1-saturate(d),5);
   let ru=u+2*d*nx,rv=v+2*d*ny,rw=w+2*d*nz;
   studio(x,y,z,ru,rv,rw,rough);
   let a=lr,b=lg,g=lb;
   // Refraction through the front interface, followed by liquid attenuation.
   let eta=clear?1/1.51:1/1.36,bend=eta*d-sqrt(1-eta*eta*(1-d*d));
   let du=eta*u+bend*nx,dv=eta*v+bend*ny,dw=eta*w+bend*nz;
   let base=parts.liquid?box(x,y-1.23,z,du,dv,dw,.932,.96,.37,.14):INF;
   let filled=base<INF;
   let distGlass=min(((du>0?X:-X)-x)/du,((dv>0?Y:-Y)-(y-m))/dv,((dw>0?Z:-Z)-z)/dw);
   let exitX=x+du*distGlass,exitY=y+dv*distGlass,exitZ=z+dw*distGlass;
   let seam=min(abs(abs(exitX)-X)+abs(abs(exitZ)-Z),abs(abs(exitX)-X)+abs(abs(exitY-m)-Y),abs(abs(exitZ)-Z)+abs(abs(exitY-m)-Y));
   let curve=1-max(abs(nx),abs(nz),abs(ny));
   let side=nx*nx;
   let edge=curve*2.65+.85*exp(-seam*27);
   let fillX=abs(x+du*base),fillZ=abs(z+dw*base),fillY=y+dv*base;
   let band=abs(y-2.19-.012*pow(abs(x)/1.05,8));
   const line=(k,th,sharp)=>exp(-abs(k-th)*sharp);
   let tX=x-.36*nx+.18*du;
   let tr=saturate(.62-.12*y-.13*tX+.22*cos(5*tX+1.65*ny)*curve);
   let back=saturate(.52+.27*exitX-.17*exitY+edge*.23);
   let gas=.12+.55*back+.15*cos(6*exitX+6*exitY)+.20*edge;
   let caustic=.45*line(seam,.076,72)+.84*line(seam,.12,174)+.4*line(abs(y),.115,86);
   if(filled) {
     let stepOut=min(((du>0?.932:-.932)-x)/du,((dv>0?2.19:.27)-y)/dv,((dw>0?.37:-.37)-z)/dw);
     let path=max(0,stepOut-base);
     let thin=saturate(1.1-path);
     let border=min(.932-fillX,.37-fillZ);
     let topRim=exp(-abs(2.19-fillY)*68);
     // A back-lit amber reservoir. The longer the path, the more of
     // the short wavelengths it absorbs. Edge bands mimic the meniscus.
     const hotspot=exp(-2.45*(tX+sweep+.38-.17*fillY)**2-1.24*(fillY-.24)**2);
     let hot=(.41+.34*backFlux)*hotspot-.20*exp(-3.8*(tX-.68)**2);
     let richness=(.41+.72*(1-y/2.6)+hot+.22*thin-.32*edge)*(.16+.91*ambient);
     richness*=(1-.26*side)*(1-.56*topRim)*(.86+.14*saturate(border*26));
     const edgeShade=1-.43*line(fillX,.824,14)-.37*line(fillY,.384,25)-.32*line(fillY,2.077,15);
     richness*=edgeShade;
     let pooled=.42*line(fillY,.316,30)+.35*line(fillY,2.144,65)+.29*line(fillX,.892,52)+.18*line(fillZ,.338,60);
     let highlight=(.34*line(band,0,95)+.23*caustic+.19*thin*thin+.46*pooled+.10*hotspot*backFlux)*ambient;
     const opticalDepth=saturate(.82*path+.18*side+.16*fillY-.62*hotspot);
     rr=(liquid[0]*(richness*(1-.36*(1-liquid[0])*opticalDepth)+pooled*.40)+highlight)*red;
     gg=(liquid[1]*(richness*(1-.33*(1-liquid[1])*opticalDepth)+pooled*.45)+highlight*.89)*(.25+.75*green);
     bb=(liquid[2]*(richness*(1-.54*(1-liquid[2])*opticalDepth)+pooled*.62)+highlight*.55)*blue;
   }else{
     let shine=.25+.65*gas;
     // Under the stopper and at the heel the glass sees the studio flags.
     if(parts.cap)shine*=1-.64*exp(-6*x*x-17*(y-2.55)**2);
     shine*=1-.74*exp(-70*(y-.18)**2)+.22*exp(-32*(y-2.34)**2);
     caustic+=.44*line(y,.207+.012*cos(5*x),79)+.23*line(y,2.31+.024*cos(2.7*x),120);
     let clearStrip=.05+.78*(1-saturate(edge*.85));
     let light=.16+tr*.76+.33*clearStrip;
     rr=(mix(top[0],glow[0],light)*shine+caustic)*ambient;
     gg=(mix(top[1],glow[1],light)*shine+caustic*.85)*ambient;
     bb=(mix(top[2],glow[2],light)*shine+caustic*.65)*ambient;
     if(plate&&!mirror){
       // Approximate the transmitted view by projecting the refracted ray's
       // exit point into the photo. Keep the specular and caustic highlights.
       const exitZ=z+dw*distGlass,height=exitY-1.745;
       const k=1/(scale*max(.001,dist-ax*exitX-ay*height-az*exitZ));
       const index=texel(cx+(exitX*C-exitZ*S)*k,cy-(height*U-(exitX*S+exitZ*C)*T)*k);
       const opacity=.72*(1-rough);
       rr=mix(rr,plate[index]/255*shine+caustic*ambient,opacity);
       gg=mix(gg,plate[index+1]/255*shine+caustic*.85*ambient,opacity);
       bb=mix(bb,plate[index+2]/255*shine+caustic*.65*ambient,opacity)
     }
   }
   // Thin highlights on the polished base, shoulder and bevel seams.
   let cxT=abs(nx)>.998?abs(z)/.48:abs(x)/1.05;
   let glint=(line(cxT,.867,135)*.33+line(cxT,.927,245)*.41+line(y,.158,113)*.29+line(y,2.415,186)*.34+line(y,.048,124)*.38)*ambient;
   let reflect=(.15+1.23*fres+.75*min(1,edge))*(1-.66*rough);
   let through=(1-.88*fres)*(1-.48*saturate(edge))*(1-.27*rough);
   if(clear){
     let softbox=.18*exp(-88*(x+.751)**2-1.9*(y-1.98)**2)*abs(nz);
     glint+=softbox*ambient*(1-rough);
     through*=1-.65*line(cxT,.963,60)-.40*line(y,.079,66);
   }
   rr=rr*through+a*reflect+glint*red;
   gg=gg*through+b*reflect+glint*green;
   bb=bb*through+g*reflect+glint*blue;
   if(rough>.06){let frost=(rough-.06)*.23;rr+=frost;gg+=frost;bb+=frost;}
   if(parts.label&&nz>.985&&z>0&&!mirror){
     let alpha=ink(x,y);if(alpha>0){
       let tint=ambient*(.92+.09*cos(x*3.5))+.084;
       rr=mix(rr,1.08*tint*red,alpha);gg=mix(gg,1.07*tint*green,alpha);bb=mix(bb,1.02*tint*blue,alpha);
     }
   }
   return true;
 }
 function sample(i,j){
   let sx=(i-cx)*scale,sy=(cy-j)*scale;
   let u=sx*C-sy*S*T-ax,v=sy*U-ay,w=-sx*S-sy*C*T-az;
   let inv=1/sqrt(1+sx*sx+sy*sy);
   u=u*inv||1e-9;v=v*inv||1e-9;w=w*inv||1e-9;
   if(bottle(ox,oy,oz,u,v,w,false))return 1;
   if(s.transparent){rr=gg=bb=0;return 0}
   let br,bg,bl,py=j/H;
   if(plate){
     const index=texel(i,j);
     br=plate[index]/255;bg=plate[index+1]/255;bl=plate[index+2]/255
   }else{
     let px=i/W,x=(px-gx)*W/H,yy=py-.64;
     let smooth=saturate(.14+.84*py),backlight=exp(-x*x*3.7-yy*yy*4.5);
     let extra=exp(-((x-.35*yy)**2)*10-yy*yy*6)*.14;
     let bloom=saturate(.83*backlight+extra);
     let vignette=1-.45*saturate((px-.5)**2*1.95+(py-.55)**2*1.36);
     br=mix(mix(top[0],bottom[0],smooth),glow[0],bloom)*vignette*shade;
     bg=mix(mix(top[1],bottom[1],smooth),glow[1],bloom)*vignette*shade;
     bl=mix(mix(top[2],bottom[2],smooth),glow[2],bloom)*vignette*shade
   }
   if(v<0&&oy>0){
     let t=-oy/v,wx=ox+t*u,wz=oz+t*w,xf=wx*C-wz*S,zf=wz*C+wx*S;
     let depth=saturate((zf+5)/4.2);
     if(depth>0){
       depth=depth*depth*(3-2*depth);
       let soft=0;
       for(let l of lights){
         let x1=xf*l.sz-zf*l.sx,z1=zf*l.sz+xf*l.sx;
         soft+=l.flux*exp(-x1*x1*(.86+.34*l.y)-(z1+.98-.55*l.y)**2*(.11+.39*l.y*l.y));
       }
       let gapX=max(0,abs(wx)-.91),gapZ=max(0,abs(wz)-.37);
       const gap=gapX*gapX+gapZ*gapZ;
       let ao=.53*exp(-gap*8)+.46*exp(-gap*62);
       let vis=parts.glass||parts.liquid?max(.055,1-.16*soft-ao):1;
       if(plate){
         const shadow=mix(1,vis,depth);
         br*=shadow;bg*=shadow;bl*=shadow
       }else{
         let pool=exp(-.14*(xf-sweep*2)**2-.17*(zf+1.55)**2);
         let streak=exp(-6*(zf-.16)**2-1.1*(xf+sweep*.7)**2)*.26;
         let warm=(.52*pool+streak)*shade*vis,low=(1-.26*py)*shade*vis;
         if(parts.glass)warm+=.27*backFlux*shade*vis*exp(-5*(abs(wx)-1.13)**2-14*(wz-.43)**2);
         br=mix(br,floor[0]*low+glow[0]*warm,depth);
         bg=mix(bg,floor[1]*low+glow[1]*warm,depth);
         bl=mix(bl,floor[2]*low+glow[2]*warm,depth)
       }
       if(e.reflection>.01&&zf>-.98&&zf<9&&abs(xf)<2.4&&bottle(wx,.0001,wz,u,-v,w,true)){
          let f=e.reflection*vis*depth*exp(-max(0,zf)*.36);
          if(plate){rr=map(rr);gg=map(gg);bb=map(bb)}
          br=mix(br,rr,f);bg=mix(bg,gg,f);bl=mix(bl,bb,f);
       }
     }
   }
   rr=br;gg=bg;bb=bl;return plate?2:1;
 }
 const map=t=>{t=max(0,t*exposure);return t<.83?t:.83+.17*(1-exp(-5.88*(t-.83)))};
 function render(y0=0,y1=H,samples=1){
   decal=decalLevel(label,decalSpan*(samples===1?1:2.05));
   let buf=new Uint8ClampedArray(W*(y1-y0)*4),q=0;
   const offsets=samples===1?[[.5,.5]]:[[.375,.125],[.875,.375],[.125,.625],[.625,.875]];
   for(let y=y0;y<y1;y++)for(let x=0;x<W;x++){
      let r=0,g=0,b=0,alpha=0,background=0;
      for(let o of offsets){
        const hit=sample(x+o[0],y+o[1]);
        // 2 = display-referred backdrop. Preserve solid colors (including
        // pure white) and tone-map only the product at antialiased edges.
        if(hit===2){background++;alpha++;r+=rr;g+=gg;b+=bb}
        else{alpha+=hit;r+=map(rr);g+=map(gg);b+=map(bb)}
      }
      const seed=(Math.imul(x+1,374761393)+Math.imul(y+1,668265263))|0;
      const noise=background===offsets.length?0:((Math.imul(seed^(seed>>>13),1274126177)>>>23)/512-.5)*2.35;
      let m=alpha?255/alpha:0;
      buf[q++]=r*m+noise;buf[q++]=g*m+noise;buf[q++]=b*m+noise;buf[q++]=255*alpha/offsets.length;
   }
   return buf;
 }
 return render;
}
root.LSOptics=scene;
})(globalThis);
