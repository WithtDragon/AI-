// Discrete external spray-head parts. The tinted sleeve is a local transmission approximation.
uniform int partCount;
const vec4 SHELL[3]=vec4[3](vec4(.411,TOP-.03,3.117,.01),vec4(.455,3.093,3.119,.008),vec4(COLLAR,3.127,LOCKZ,.018));
const vec4 INSIDE[7]=vec4[7](vec4(.376,3.835,3.945,.022),vec4(.278,3.948,4.297,.018),vec4(.137,4.301,4.448,.009),
     vec4(.17,4.451,4.647,.013),vec4(min(.254,TIP*.710),4.644,4.869,.025),vec4(.074,min(.254,TIP*.710)+.001,min(.333,TIP*.877)-.017,.003),vec4(.037,min(.333,TIP*.877)-.015,min(.333,TIP*.877),.003));
const float KIND[7]=float[7](1.,3.,4.,5.,5.,6.,7.);
vec3 observedTint(vec3 p,float sharp){
    float theta=atan(p.x,-p.y);
    vec2 uv=vec2(theta/TAU+.5,(5.10-p.z)/2.1);
    vec3 tex=textureLod(pumpAtlas,uv,max(0.,lodBase-1.5+sharp)).rgb;
    return pow(max(tex,.005),vec3(2.12));
}
vec3 head(vec3 p,vec3 d,float i,vec3 n){
    vec3 r=reflect(d,n);
    float f=sat(-dot(n,d));
    float edge=1.-f;
    vec3 c;
    vec3 light=diffuse(p,n);
    float gloss=.064+.038*plastic.w;
    float micro=grain(vec2(atan(p.x,-p.y)*125.,p.z*56.));
    float keyEdge=sat(.5+.5*dot(normalize(keyPos-p),n));
    float shade=.4+.78*keyEdge;
    if(i==1.){
        float angle=atan(p.x,-p.y);
        float rib=(sin(104.*angle)-.21*sin(208.*angle));
        float k=smoothstep(3.128,3.184,p.z)*(1.-smoothstep(3.897,3.95,p.z));
        float z=(p.z-3.238)*TAU/.205+.12*sin(angle*5.);
        vec3 nn=normalize(n+.153*rib*k*vec3(n.y,-n.x,.0));
        float thread=pow(max(0.,cos(z)),4.);
        float ridges=1.-.093*thread*k+.064*cos(104.*angle)*k+.046*sin(z)*k;
        vec3 scanned=observedTint(p,.1);
        vec3 inside=scanned*vec3(.91,.963,1.032)*mix(vec3(1.),vec3(.76,1.205,1.21),AQUA)*ridges;
        c=inside*(.45+.62*diffuse(p,nn))*shade*(.99-.19*edge);
        c+=.009*capColor(vec3(.27,.82,.91))*softbox(p,reflect(d,nn),.038+.041*plastic.w)*(.71+.29*rib);
        c+=capColor(vec3(.039,.113,.137))*smoothstep(.04,.42,abs(n.z));
        c+=capColor(vec3(.028,.069,.089))*exp(-2570.*sq(p.z-3.948));
        c+=.049*inside*(1.+cos(121.*p.z+angle));
        c*=.947+.08*rib*k;
        c*=.74+.26*smoothstep(3.11,3.205,p.z);
        gloss=.089+plastic.w*.077;
    }else if(i==2.){
        c=vec3(.016,.273,.337)*(.31+.71*light)*(.88-.58*edge);
        gloss=.044;
    }else if(i==3.){
        c=vec3(.013,.266,.331)*(.42+.66*light)*shade+vec3(.016,.076,.086)*edge;
        c*=.86+.14*sin(42.*p.z);
    }else if(i==4.){
        c=vec3(.28,.693,.743)*(.38+.54*light)*shade;
    }else if(i==5.){
        c=vec3(.008,.411,.51)*(.38+.52*light)*shade;
        c+=.025*COOL*fifth(edge);
    }else if(i==6.){
        c=vec3(.025,.514,.556)*light;
    }else{
        c=vec3(.013,.088,.103)*light;
    }
    float edgeOcclusion= .92+.08*sin(p.z*7.);
    c*=edgeOcclusion*(.963+.074*micro);
    return (i==1.?c:capColor(c))+((i==1.?.015:.030)+.235*fifth(edge))*specular(p,r,gloss);
}
vec3 pumpRay(vec3 p,vec3 d,float body,out bool hit){
    vec2 bounds;hit=false;
    if(!extent(p,d,vec2(COLLAR+.012),TOP-.01,5.10,vec2(0.),bounds)||bounds.x>=body)return vec3(0.);
    float t=body,id=0.;vec3 n=UP;
    for(int i=0;i<partCount-4;i++){
        vec4 a=SHELL[i];vec3 dn;
        if(i==2){
            float tMid=-dot(p.xy,d.xy)/max(1.e-6,dot(d.xy,d.xy));
            a.x+=clamp((3.53-(p.z+tMid*d.z))*.017,-.0078,.0083);
        }
        float z=tubeHit(p,d,a.x,a.y,a.z,a.w,vec2(0.),dn);
        if(z<t){t=z;n=dn;id=i==2?1.:2.;}
    }
    vec3 baseN,topN;
    float skirt=tubeHit(p,d,RING,3.973,RINGZ,.012,vec2(0.),baseN);
    float cover=tubeHit(p,d,TIP,4.196,5.,.023,sprayDirection*.19,topN);
    bool shell=skirt<cover;
    float sleeve=min(skirt,cover);
    if(sleeve>=t){
        if(id<.1)return vec3(0.);
        hit=true;
        return head(p+t*d,d,id,n);
    }
    hit=true;
    vec3 q=p+sleeve*d;
    vec3 nh=shell?baseN:topN;
    float v=sat(-dot(d,nh));
    vec3 inside=refract(d,nh,1./1.493);
    vec3 off=q+inside*(.031/max(.55,-dot(nh,inside)));
    // Thin molded cover; parallel local inner surface.
    vec3 di=normalize(mix(d,inside,.061));
    vec3 glow=specular(q,reflect(d,nh),.018+.078*plastic.w);
    float f=fresnel(1.,1.493,v);
    vec3 color=glow*f*.82;
    vec3 original=observedTint(q,-.1);
    vec3 phaseTint=original*(.53+.56*diffuse(q,nh)+.12*(1.-v));
    vec3 tint=exp(-mix(vec3(1.08,.19,.095),vec3(1.055)-.97*CAP_HUE,CUSTOM)/max(.4,v));
    vec3 milk=(.051+.088*(1.-v))*capColor(vec3(.035,.571,.713))*diffuse(q,nh)*(.48+1.16*plastic.w);
    float h=BIG;float target=0.;
    vec3 l=vec3(sprayDirection,0.),s=vec3(sprayDirection.y,-sprayDirection.x,0.);
    mat3 Q=mat3(s,UP,l);
    vec3 o=transpose(Q)*(off-vec3(0.,0.,4.754));
    vec3 ray=transpose(Q)*di;
    for(int i=0;i<partCount;i++){
        vec4 a=INSIDE[i];vec3 dn;
        bool nozzle=i>=5;
        float t2=tubeHit(nozzle?o:off,nozzle?ray:di,a.x,a.y,a.z,a.w,vec2(0.),dn);
        if(t2<h){h=t2;target=KIND[i];n=nozzle?Q*dn:dn;}
    }
    vec3 through;
    if(target>0.)through=head(off+h*di,di,target,n);
    else{
        vec3 vn;
        float inner=tubeHit(off,di,R.y,-5.,TOP,.025,vec2(0.),vn);
        if(inner<BIG)through=capColor(vec3(.017,.169,.214))*diffuse(off+inner*di,vn);
        else through=studioWall(off,di,1.)*tint;
    }
    float rim=pow(1.-v,2.4);
    float wrapLight=.5+.48*dot(nh,normalize(keyPos-q));
    float join=smoothstep(3.966,4.068,q.z);
    float haze=clamp((shell?.148:.071)+.504*plastic.w+.157*(1.-v),.015,.93);
    vec3 insideColor=mix(through,phaseTint,haze);
    color+=rim*capColor(vec3(.073,.177,.186))*(.8+.2*wrapLight);
    float ztop=5.-(q.z-dot(q.xy,sprayDirection)*.19);
    float edges=exp(-sq((ztop-.027)*40.))+exp(-sq((q.z-4.27)*63.))+.52*exp(-sq((q.z-4.005)*67.));
    color+=capColor(vec3(.062,.124,.143))*(.56+.44*wrapLight)*edges;
    color+=capColor(vec3(.031,.085,.114))*pow(1.-v,1.28);
    color+=vec3(.011,.028,.037)*(grain(vec2(atan(q.x,-q.y)*101.,q.z*79.))-.5);
    vec3 shellLight=mix(milk+tint*insideColor,phaseTint,(shell?.19:.24)+.406*plastic.w);
    float scatter=.053+.152*plastic.w+.098*pow(1.-v,1.2);
    shellLight+=original*scatter*(.65+.35*wrapLight);
    return color+(1.-f)*shellLight*(.77+.23*join)*mix(vec3(1.),mix(mix(vec3(.68,.881,.861),vec3(.58,.807,.80),CUSTOM),vec3(1.125,1.16,1.21),join),AQUA);
}
vec3 scene(vec3 d){
    vec3 n;
    float hit=wallHit(eye,d,false,false,n);
    bool top;
    vec3 c=pumpRay(eye,d,hit,top);
    if(top)return c;
    vec3 o=eye,weight=vec3(1.);
    vec3 lit=vec3(0.);
    if(hit<BIG)lit=transport(eye,d,hit,n,o,weight);
    return lit+weight*roomRay(o,d,hit<BIG?.73:.88);
}
vec3 film(vec3 x){
    x=max(x,vec3(0.));
    x*=1.21;
    vec3 m=x*(1.+.273*x)/(1.+.946*x);
    m=mix(m,vec3(dot(m,vec3(.22,.69,.09))),.021);
    m=pow(m,vec3(1.066));
    return mix(12.92*m,1.055*pow(m,vec3(1./2.4))-.055,step(vec3(.00313),m));
}
void main(){
   vec2 pixel=gl_FragCoord.xy+phase-.5*sz;
   vec3 d=normalize(forward*focal+pixel.x*rightV+pixel.y*upV);
   vec3 c=scene(d);
   float vignette=1.-.116*sat(dot(pixel,pixel)/sq(sz.y*.76));
   vec3 mapped=film(c*vignette*1.091);
   frag=vec4(mapped+vec3((flick(gl_FragCoord.xy)-.5)/284.),1.);
}
