// Rays in bottle-local coordinates, as in form.py. Normal always points
// out of the bounded ellipsoid/cylinder, including when querying from inside.
bool extent(vec3 o,vec3 d,vec2 r,float lo,float hi,vec2 tilt,out vec2 interval){
    vec2 p=o.xy/r,v=d.xy/r;
    float a=max(1.e-11,dot(v,v)),b=dot(p,v);
    float det=a-sq(p.x*v.y-p.y*v.x);
    if(det<0.)return false;
    float h=sqrt(det);
    float l=(-b-h)/a,rr=(-b+h)/a;
    float dz=d.z-dot(d.xy,tilt),z=o.z-dot(o.xy,tilt);
    if(abs(dz)<1.e-7){
        if(z<lo||z>hi)return false;
    }else{
        vec2 tb=(vec2(lo,hi)-z)/dz;
        l=max(l,min(tb.x,tb.y));rr=min(rr,max(tb.x,tb.y));
    }
    interval=vec2(l,rr);
    return rr>max(TINY,l);
}
float surface(vec3 o,vec3 d,vec2 r,float lo,float hi,vec2 fillet,vec2 tilt,bool leave,out vec3 norm){
    vec2 t; norm=UP;
    if(!extent(o,d,r,lo,hi,tilt,t))return BIG;
    float hit=leave?t.y:t.x;
    if(hit< -max(fillet.x,fillet.y)*1.65)return BIG;
    vec3 topN=normalize(vec3(-tilt,1.));
    for(int iter=0;iter<limits.x;iter++){
        vec3 q=o+hit*d;
        vec2 v=q.xy/r;
        float w=length(v);
        vec2 grad=v/(max(w,1.e-6)*r);
        float scale=1./max(length(grad),.001);
        float wall=(w-1.)*scale;
        float z=q.z-dot(q.xy,tilt);
        bool upper=z>.5*(lo+hi);
        float cap=(upper?z-hi:lo-z)*topN.z;
        float fil=upper?fillet.y:fillet.x;
        vec2 vecD=vec2(wall,cap)+fil;
        vec2 quad=max(vecD,vec2(0.));
        float sdf=length(quad)+min(max(vecD.x,vecD.y),0.)-fil;
        vec3 sideN=vec3(grad*scale,0.);
        vec3 faceN=upper?topN:-topN;
        if(quad.x+quad.y>.00001)norm=normalize(sideN*quad.x+faceN*quad.y);
        else norm=wall>cap?sideN:faceN;
        if(abs(sdf)<.000024)return hit>TINY?hit:BIG;
        float k=dot(norm,d);
        if((leave?k:-k)<.000028)return BIG;
        hit-=sdf/k;
        if(hit<t.x-.0002||hit>t.y+.0002)return BIG;
    }
    return BIG;
}
float wallHit(vec3 o,vec3 d,bool inner,bool leave,out vec3 n){
    vec2 r=inner?R-THICK:R;
    float t=surface(o,d,r,inner?BASE:-5.,inner?INZ:TOP,inner?vec2(.120,.132):vec2(ROUNDV.x,.185),vec2(0.),leave,n);
    if(t<BIG){
        vec3 q=o+t*d;
        float ang=atan(q.x/r.x,-q.y/r.y);
        float z=q.z;
        // Molded wall slope. Perturbations belong to the bottle, in object space.
        float uz=(z+4.74)/(TOP-.21+4.74);
        vec3 grad=textureLod(wallSlope,vec2(ang/TAU+.5,(.5+55.*uz)/56.),0.).rgb-.5;
        float wav=grad.r*.102*1.04+.0021*cos(29.*ang+.68*z)+.00172*cos(5.*ang+1.27*z);
        vec3 dn=vec3(-n.y,n.x,0.)*wav;
        dn.z=grad.g*.082*.78+.00254*cos(8.*z+ang);
        float neck=smoothstep(TOP-.47,TOP-.115,z);
        dn+=neck*vec3(.013*sin(7.*ang),.018*cos(4.*ang),.043*cos(6.*ang+10.*z));
        if(inner)dn=dn*.82+vec3(0.,0.,.002*sin(17.*ang-2.*z));
        // Push-up in the bottom redirects internal rays towards the table.
        if(z< -4.59&&n.z<-.17){
            vec2 slope=-.18*q.xy*(1.+.14*sin(8.*ang));
            n=normalize(n+vec3(slope,0.)*(-n.z));
        }
        vec3 nn=normalize(n-dn*(1.-abs(n.z)));
        if(abs(dot(nn,d))>.045)n=nn;
    }
    return t;
}
vec4 paint(vec3 p,vec3 n,vec3 d){
    if(showInk<.001||p.z>ART.z||p.z<ART.y)return vec4(0.);
    float t=atan(p.x/R.x,-p.y/R.y);
    bool front=abs(t)<PI*.5;
    float u=(front?t:t-sign(t)*PI)/ART.x+.5;
    if(u<0.||u>1.)return vec4(0.);
    vec2 uv=vec2(u,(ART.z-p.z)/(ART.z-ART.y));
    float face=max(.10,abs(dot(d,n)));
    float lod=max(0.,lodBase-.63*log2(face));
    vec4 c=front?textureLod(frontArt,uv,lod):textureLod(backArt,uv,lod);
    // Packed premultiplied linear colour in the RGBA8 atlas.
    c.rgb=clamp(c.rgb/max(.001,c.a),0.,1.);
    c.a*=showInk;
    vec3 illum=diffuse(p,n);
    if(dot(n,d)>0.)illum=mix(illum,moldColor(vec3(.18,.368,.398))*(.54+.405*keyPower),.85);
    if(dot(n,d)>0.&&c.a>.025){
        // Diffuse light through the ink carrier can also be seen from its reverse.
        c.rgb=mix(c.rgb,moldColor(vec3(.163,.519,.631)),.21);
        c.a*=.875;
        c.rgb*=mix(vec3(1.),vec3(1.16,1.016,.80),AQUA*CUSTOM);
    }else{
        vec3 standard=mix(vec3(.583,.745,.821),vec3(.819),CUSTOM);
        float pale=smoothstep(.36,.86,min(c.r,min(c.g,c.b)));
        vec3 printGain=mix(vec3(.55,1.14,1.35),vec3(.486,.955,1.188),pale);
        printGain*=mix(vec3(1.),mix(vec3(1.04,.795,.83),vec3(1.09,.819,.805),pale),CUSTOM);
        c.rgb*=mix(standard,printGain,AQUA);
    }
    c.rgb=c.rgb*illum+.018*pow(max(0.,dot(reflect(d,n),normalize(keyPos-p))),21.);
    return c;
}
float iorOf(int state){
    if(state==1)return WALLIOR;
    if(state==3)return ior;
    return 1.;
}
float fresnel(float i,float j,float c){
    float f=sq((i-j)/(i+j));
    return f+(1.-f)*fifth(1.-c);
}
float meniscus(vec3 p){
    float edge=max(0.,1.-length(p.xy/(R-THICK)));
    return level+MEN*exp(-edge/.015);
}
float meniscusHit(vec3 p,vec3 d,float wallT,out vec3 n){
    n=UP;
    if(hasLiquid<.5||abs(d.z)<.000001)return BIG;
    float t=(level-p.z)/d.z;
    if(t< -MEN/abs(d.z)||t>wallT+MEN/abs(d.z))return BIG;
    for(int k=0;k<limits.w;k++){
        vec3 q=p+t*d;
        float nearWall=meniscus(q)-level;
        vec2 grad=safeUnit(q.xy/(R-THICK))/(R-THICK)*(nearWall/.015);
        n=normalize(vec3(-grad,1.));
        float denom=d.z-dot(grad,d.xy);
        if(abs(denom)<.0001)return BIG;
        t-=(q.z-level-nearWall)/denom;
    }
    if(t<TINY||t>wallT||abs((p+t*d).z-meniscus(p+t*d))>.0005)return BIG;
    return t;
}
float capsule(vec3 p,vec3 d,vec3 x,vec3 y,float r,out vec3 n){
    vec3 a=y-x,b=p-x;
    float aa=dot(a,a),ad=dot(a,d),ab=dot(a,b);
    float A=aa-ad*ad,B=aa*dot(d,b)-ad*ab,C=aa*(dot(b,b)-r*r)-ab*ab;
    float h=B*B-A*C;
    n=UP;
    if(h<0.)return BIG;
    float t=(-B-sqrt(max(0.,h)))/max(.0000001,A);
    float seg=(ab+ad*t)/aa;
    if(seg>0.&&seg<1.){n=normalize(b+t*d-a*seg);return t>TINY?t:BIG;}
    vec3 q=seg<=0.?b:b-a;
    float m=dot(q,d),det=m*m-dot(q,q)+r*r;
    if(det<0.)return BIG;
    t=-m-sqrt(det);
    n=normalize(q+t*d);
    return t>TINY?t:BIG;
}
float tubeHit(vec3 p,vec3 d,float r,float lo,float hi,float fil,vec2 angle,out vec3 n){
    vec2 t;n=UP;
    if(!extent(p,d,vec2(r),lo,hi,angle,t)||t.x<TINY)return BIG;
    vec3 q=p+d*t.x;
    float z=q.z-dot(q.xy,angle);
    float bottom=lo-z,top=z-hi;
    float yr=length(q.xy)-r;
    vec3 flank=vec3(safeUnit(q.xy),0.);
    vec3 axis=(top>bottom?1.:-1.)*normalize(vec3(-angle,1.));
    float cap=max(top,bottom);
    vec2 e=max(vec2(yr,cap)+fil,vec2(0.));
    n=normalize(e.x*flank+e.y*axis);
    float k=dot(n,-d);
    if(k<.012)return BIG;
    float mov=(length(e)-fil)/k;
    if(t.x+mov>=t.y)return BIG;
    return t.x+mov;
}
uniform vec3 strawPose[NT];
uniform vec2 sprayDirection;
float straw(vec3 p,vec3 d,float endT,out vec3 N,out bool adaptor){
    N=UP;adaptor=false;
    float t=BIG;
    float z0=min(p.z,p.z+endT*d.z),z1=max(p.z,p.z+endT*d.z);
    for(int i=0;i<limits.z;i++){
        vec3 x=strawPose[i],y=strawPose[i+1];
        if(z0>x.z+TR||z1<y.z-TR)continue;
        vec3 n;
        float hit=capsule(p,d,x,y,TR,n);
        if(hit<t){t=hit;N=n;}
    }
    if(z1>2.04){
        vec3 n;
        float hit=tubeHit(p,d,.106,2.065,2.655,.019,vec2(0.),n);
        if(hit<t){t=hit;N=n;adaptor=true;}
        hit=tubeHit(p,d,.154,2.594,3.128,.018,vec2(0.),n);
        if(hit<t){t=hit;N=n;adaptor=true;}
    }
    return t;
}
vec3 transport(vec3 from,inout vec3 d,float initial,vec3 norm,out vec3 origin,out vec3 weight){
    origin=from;weight=vec3(0.);
    vec3 p=from+initial*d;
    vec3 att=vec3(1.),lit=vec3(0.);
    int state=0; bool traversed=false;
    for(int bounce=0;bounce<limits.y;bounce++){
        int after=1;
        float t=0.;
        bool outer=state==0;
        bool men=false;
        if(state==1){
            vec3 outN,inN;
            float front=wallHit(p,d,false,true,outN);
            float inside=wallHit(p,d,true,false,inN);
            if(front<=inside){
                norm=outN;after=0;t=front;outer=true;
            }else{
                norm=inN; t=inside;
                after=hasLiquid>.5&&(p+t*d).z<meniscus(p+t*d)?3:2;
            }
        }else if(state>1){
            t=wallHit(p,d,true,true,norm);
            if(t>=BIG)break;
            vec3 liquidN;
            float ht=meniscusHit(p,d,t,liquidN);
            if(ht<t){
                t=ht;norm=liquidN;after=state==2?3:2;men=true;
                traversed=false;
            }
            if(!traversed&&hasStem>.5){
                vec3 tubeN;bool thick;
                float m=straw(p,d,t,tubeN,thick);
                if(m<t){
                    vec3 q=p+m*d;
                    bool wet=state==3;
                    vec3 factor=wet?exp(-m*LIQ_COEF):vec3(1.);
                    float a=thick?.697:(wet?.195:.538);
                    float edge=pow(1.-sat(-dot(d,tubeN)),1.47);
                    a=mix(a,wet?.603:.79,edge);
                    vec3 tint=moldColor(wet?vec3(.195,.449,.489):vec3(.188,.456,.533))*diffuse(q,tubeN)*.81;
                    tint*=.66+.37*sat(dot(tubeN,normalize(vec3(-.79,-.84,.2))));
                    float seam=1.-smoothstep(.008,.018,abs(q.z-2.112));
                    tint+=.057*softbox(q,reflect(d,tubeN),.103);
                    tint+=seam*COOL*.133;
                    tint*=.92+.12*cos(12.*q.z)*float(thick);
                    lit+=att*factor*a*tint;
                    att*=1.-a;
                    traversed=true;
                }
            }
        }
        if(t>=BIG)break;
        p+=t*d;
        if(state==1){
            vec3 transWall=exp(-t*WALL_COEF*plastic.z*mix(vec3(1.),vec3(1.57,1.108,1.39),AQUA));
            vec3 haze=moldColor(vec3(.016,.086,.097))*(1.-exp(-t*(1.47+plastic.y*9.)))*(.99-.37*smoothstep(4.27,4.74,-p.z));
            float ae=1.+.37*dot(normalize(keyPos-p),norm)*sat(keyPower);
            lit+=att*haze*ae*mix(vec3(1.),mix(vec3(.165,.59,.99),vec3(.075,.91,.619),smoothstep(4.,4.72,-p.z)),AQUA);
            att*=transWall;
        }
        if(state==3){
            lit+=att*moldColor(vec3(.003,.012,.016))*mix(vec3(1.),mix(vec3(1.35,2.27,2.58),vec3(1.26,2.075,2.08),CUSTOM),AQUA)*(1.-exp(-t))*(.68+.48*keyPower);
            att*=exp(-t*LIQ_COEF*mix(vec3(1.),vec3(1.58,1.013,1.045),AQUA));
        }
        vec3 n=dot(norm,d)>0.?-norm:norm;
        float v=clamp(-dot(d,n),0.,1.);
        float i=iorOf(state),j=iorOf(after);
        vec3 trans=refract(d,n,i/j);
        vec3 refl=reflect(d,n);
        if(outer){
            vec4 c=paint(p,norm,d);
            lit+=att*c.rgb*c.a;
            att*=1.-c.a;
        }
        if(max(att.x,max(att.y,att.z))<.001)break;
        if(dot(trans,trans)<.001){
            float base=smoothstep(4.17,4.72,-p.z);
            float c=sat(dot(refl,normalize(keyPos-p)));
            float back=sat(dot(refl,normalize(vec3(7.8,5.4,2.35)-p)));
            lit+=att*base*mix(vec3(1.),vec3(.225,1.51,.622),AQUA)*moldColor(vec3(.002,.146,.16))*(.097+3.07*pow(c,32.)*keyPower+3.79*pow(back,27.));
            d=refl;
            att*=.991;
        }else{
            float angle=i>j?max(0.,-dot(n,trans)):v;
            float F=fresnel(i,j,angle);
            if(outer&&state==0){
                float phi=atan(p.x/R.x,-p.y/R.y);
                float pattern=grain(vec2(phi*120.,p.z*152.));
                float r=(.006+1.56*sq(plastic.y))*(.67+.66*pattern)+.029*smoothstep(2.34,2.9,p.z);
                lit+=att*F*specular(p,refl,r)*mix(vec3(1.),vec3(.66,.85,.98),AQUA);
                float base=smoothstep(4.08,4.72,-p.z);
                float rim=pow(1.-v,2.);
                vec3 direct=ward(p);
                float wallFront=sat(dot(n,normalize(keyPos-p)));
                lit+=att*mix(vec3(1.),vec3(.185,.665,.91),AQUA)*moldColor(vec3(.045,.142,.163))*(.071+.16*rim)*(.35+wallFront*direct)*(.58+plastic.y*3.5);
                float sparkle=pow(sat(dot(refl,normalize(keyPos-p))),96.);
                // Diffuse component from light entering the thick molded foot.
                lit+=att*base*AQUA*vec3(.0002,.0042,.0012)*(.6+.32*keyPower);
                lit+=att*moldColor(vec3(.148,.324,.393))*base*direct*(.183*rim+sparkle);
            }
            else if(men)lit+=att*(F*.82*specular(p,refl,.039)+moldColor(vec3(.004,.028,.033))*(.25+keyPower*.47));
            else {
                float caustic=smoothstep(3.82,4.76,-p.z);
                lit+=att*F*(.072*COOL+.19*softbox(p,refl,.038));
                lit+=att*caustic*moldColor(vec3(.001,.021,.025))*(.43+.97*sat(dot(n,normalize(keyPos-p))))*(.62+.32*keyPower);
            }
            att*=1.-F;
            state=after;
            d=trans;
        }
        p+=d*.00041;
        if(state==0){
            origin=p;weight=att;return lit;
        }
    }
    return lit+att*moldColor(vec3(.006,.052,.067));
}
