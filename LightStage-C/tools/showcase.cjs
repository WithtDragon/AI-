/* Optional rebuild of the homepage artwork. Normal builds use the checked-in
   WebPs. The stage backdrop is generated here, independent of the editor. */
const fs=require('node:fs'),path=require('node:path');
const {createCanvas,ImageData}=require('@napi-rs/canvas');
for (const name of ['scene','optics','lettering','framing','delivery','showcase'])require('../src/'+name+'.js');
const dir=path.join(__dirname,'../src/art');
fs.mkdirSync(dir,{recursive:true});
function save(cv,name,q=92){
 const b=cv.toBuffer('image/webp',q);fs.writeFileSync(path.join(dir,name+'.webp'),b);
 console.log(name,b.length)
}
function product(s,w,h,name){
 const label=LSLabel(createCanvas(16,16));
 const draw=LSOptics(s,w,h,label),data=draw(0,h,4);
 if(s.transparent){
   let t=h,l=w,r=0,b=0;
   for(let i=3;i<data.length;i+=4)if(data[i]>=128){
     const n=(i-3)/4,x=n%w,y=Math.floor(n/w);
     l=Math.min(x,l);t=Math.min(y,t);b=Math.max(y,b);r=Math.max(x,r)
   }
   console.log('visible bounds',l,t,r,b);
 }
 const cv=createCanvas(w,h);
 cv.getContext('2d').putImageData(new ImageData(data,w,h),0,0);
 save(cv,name,93)
}
if(process.argv[2]!=='stage'){
 LSShowcase.looks.forEach((k,i)=>{
   const s=LSScene.make(k);s.transparent=true;
   Object.assign(s.camera,{yaw:[-18,27,-6][i],pitch:5,zoom:1.36,panY:-.025});
   product(s,960,1200,'perfume'+k)
 });
 LSShowcase.prints.forEach((_,i)=>{
   const s=LSShowcase.print(i),k=1280/Math.max(s.width,s.height);
   product(s,Math.round(s.width*k),Math.round(s.height*k),'print'+i)
 })
}
if(process.argv[2]==='product')process.exit(0);
// A theatrical cyclorama with a diagonal fan of warm shafts and a grazing
// strip of light. Seeded grain and particles keep the scene reproducible.
let seed=33519;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const {sin,cos,exp,pow,abs,min,max}=Math;
const bell=x=>exp(-x*x),mix=(a,b,u)=>a+(b-a)*u;
function field(n,m){
 const a=Float32Array.from({length:n*m},()=>random()-.5);
 return (x,y)=>{
  const i=x|0,j=y|0,u=x-i,v=y-j;
  const p=j%m*n,q=(j+1)%m*n,k=i%n,l=(i+1)%n;
  return mix(mix(a[p+k],a[p+l],u),mix(a[q+k],a[q+l],u),v)
 }
}
const w=2160,h=1350,cv=createCanvas(w,h),ctx=cv.getContext('2d'),img=ctx.createImageData(w,h);
const cloud=field(80,80),rough=field(4096,512),slits=field(600,2);
for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++){
 const x=i/w,y=j/h;
 const vignette=bell((x-.68)/.52)*bell((y-.45)/.69);
 const smoke=cloud(x*6,y*5)*.5+cloud(x*12,y*11)*.36+cloud(x*28,y*26)*.23+cloud(x*75,y*61)*.12;
 const ray=(x-.93+.5*y)/(y+.86);
 const shimmer=slits(220+ray*180,0)*.19+slits(220+ray*45,0)*.4+slits(220+ray*17,0)*.36;
 const fan=(.53*bell((ray-.025)/.18)+.13*bell((ray+.18)/.046)+.15*bell((ray-.245)/.045)+.1*bell((ray+.12)/.01))*
        max(0,1+shimmer+smoke*.52)*bell((y-.04)/.76);
 const amber=bell((x-.701+.04*y)/(.13+.092*y))*bell((y-.63)/.425);
 const wall=.035*vignette+.10*bell((x-.72)/.45)+fan+.45*amber*(1+smoke*.48);
 const z=y-.786;
 const grit=rough(x*1060,abs(z)*1300)*.21+rough(x*290,abs(z)*615)*.23+rough(x*80,abs(z)*327)*.21+cloud(x*46,abs(z)*650)*.14;
 const streak=bell((x-.637)/.275)*bell((z-.006)/.019)+.55*bell((x-.48)/.098)*bell(z/.03);
 const floor=(.075+.76*streak+.47*bell((x-.68)/.316)*bell(z/.084)+.28*bell((x-.38-z*.4)/.1)*bell(z/.23))*(.9+grit);
 const f=min(1,max(0,.5+((y-.747)+smoke*.019)*15));
 const a=mix(wall,floor,f*f*(3-2*f))*(.33+.67*vignette);
 const grain=(random()+random()-1)*(6+8*min(1,a));
 img.data[k++]=12+255*(1-exp(-1.86*a))+grain;
 img.data[k++]=11+242*(1-exp(-1.17*pow(a,1.24)))+grain;
 img.data[k++]=10+208*(1-exp(-.74*pow(a,1.41)))+grain;
 img.data[k++]=255
}
ctx.putImageData(img,0,0);
ctx.globalCompositeOperation='lighter';
for(let i=0;i<2650;i++){
 let x=random(),y=random()*.78,r=(.3+pow(random(),9)*2.6);
 const a=(.05+random()*.51)*bell((x-.74+y*.25)/.38);
 ctx.fillStyle='rgba(255,213,157,'+a+')';
 ctx.beginPath();ctx.arc(x*w,y*h,r,0,Math.PI*2);ctx.fill();
 if(r>1.7){
  let g=ctx.createRadialGradient(x*w,y*h,0,x*w,y*h,r*3.6);
  g.addColorStop(0,'rgba(255,175,95,'+(a*.55)+')');g.addColorStop(1,'rgba(255,175,95,0)');
  ctx.fillStyle=g;ctx.fillRect(x*w-r*4,y*h-r*4,8*r,8*r)
 }
}
save(cv,'stage',88);
