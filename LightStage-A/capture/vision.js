/* Browser-side analysis. Only coarse view names are predicted. No camera pose is inferred. */
(function(ctx){
'use strict';
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
function quantile(a,p){const v=a.slice().sort((x,y)=>x-y);return v[Math.min(v.length-1,Math.floor(p*v.length))];}
const median=a=>quantile(a,.5);
function resizeGray(g,w,h,cx,cy,side,bg) {
  const out=new Float32Array(6400);
  for(let y=0;y<80;y++)for(let x=0;x<80;x++){
    const u=cx+((x+.5)/80-.5)*side-.5,v=cy+((y+.5)/80-.5)*side-.5;
    const ix=Math.floor(u),iy=Math.floor(v), i=iy*w+ix,dx=u-ix,dy=v-iy;
    out[y*80+x]= ix<0||iy<0||ix>=w-1||iy>=h-1 ? bg :
       (1-dy)*(g[i]*(1-dx)+g[i+1]*dx)+dy*(g[i+w]*(1-dx)+g[i+w+1]*dx);
  }
  return out;
}
function blur80(g) {
  const a=new Float32Array(g);
  for(let y=1;y<79;y++)for(let x=1;x<79;x++){
    const j=y*80+x;
    a[j]=(4*g[j]+2*(g[j-1]+g[j+1]+g[j-80]+g[j+80])+g[j-81]+g[j-79]+g[j+81]+g[j+79])/16;
  }
  return a;
}
function describe(pix,w,h,originalWidth,originalHeight) {
  const N=w*h, g=new Float32Array(N),edge=[],border=[],red=[],green=[],blue=[];
  let tr=0,black=0,white=0;
  const pad=Math.max(2,Math.round(.045*Math.min(w,h)));
  for(let i=0;i<N;i++){
    const j=i*4,a=pix[j+3]/255,x=i%w,y=Math.floor(i/w);
    const v=(.299*pix[j]+.587*pix[j+1]+.114*pix[j+2])*a+236*(1-a);
    g[i]=v;
    if(a<.1)tr++;
    if(v<6)black++;
    if(v>249)white++;
    if(x<pad||x>=w-pad||y<pad||y>=h-pad){
      border.push(v);red.push(pix[j]);green.push(pix[j+1]);blue.push(pix[j+2]);
    }
  }
  const hasAlpha=tr/N>.08;
  const bg=median(border),medR=median(red),medG=median(green),medB=median(blue);
  const noise=hasAlpha?0:median(border.map(v=>Math.abs(v-bg)));
  const cutoff=clamp(12+noise*3.5,15,72);
  const xs=new Int32Array(w),ys=new Int32Array(h);
  const foreground=new Uint8Array(N);
  let area=0,pressed=0;
  for(let i=0;i<N;i++){
    const j=i*4;
    const active=hasAlpha ? pix[j+3]>=112 :
      Math.max(Math.abs(pix[j]-medR),Math.abs(pix[j+1]-medG),Math.abs(pix[j+2]-medB))>cutoff;
    if(active){
      const x=i%w,y=Math.floor(i/w);
      foreground[i]=1;area++;xs[x]++;ys[y]++;
      if(x===0||y===0||x===w-1||y===h-1)pressed++;
    }
  }
  function ends(a,other){
    const t=Math.max(2,Math.floor(.038*other));
    let b=0,e=a.length-1;
    while(b<e && (a[b]<t||a[b+1]<t))b++;
    while(e>b && (a[e]<t||a[e-1]<t))e--;
    return [b,e];
  }
  let [x0,x1]=ends(xs,h), [y0,y1]=ends(ys,w);
  const fill=area/N;
  const touches=pressed/(2*w+2*h-4);
  const clear=area>0 && fill>.023 && fill<.83 && noise<18 && touches<.11 && x1-x0>7 && y1-y0>7;
  if(!clear){
    x0=Math.floor(.08*w);x1=w-x0-1;y0=Math.floor(.08*h);y1=h-y0-1;
  }
  const bw=x1-x0+1,bh=y1-y0+1,cx=x0+bw/2,cy=y0+bh/2,L=Math.max(bw,bh);
  let lap=0,grad=0,n=0;
  for(let y=Math.max(1,y0);y<Math.min(h-1,y1+1);y++)for(let x=Math.max(1,x0);x<Math.min(w-1,x1+1);x++){
    const i=y*w+x;
    if(clear && !foreground[i])continue;
    const mag=Math.hypot(g[i+1]-g[i-1],g[i+w]-g[i-w]);
    const d=4*g[i]-g[i+1]-g[i-1]-g[i+w]-g[i-w];
    grad+=mag*mag;lap+=d*d;edge.push(mag);n++;
  }
  const contrast=quantile(g,.995)-quantile(g,.005), sharp=Math.sqrt(lap/Math.max(1,n)),edgeRatio=lap/(grad+1);
  const p95=edge.length?quantile(edge,.95):0;
  const thumb=resizeGray(g,w,h,cx,cy,L/.9,bg);
  const small=blur80(thumb);
  const probs=ctx.BottleModel.labels.map(()=>0);
  const reps=[small,blur80(small),blur80(resizeGray(g,w,h,cx,cy,L/.85,bg))];
  for(const arr of reps){
    const mirror=new Float32Array(6400);
    for(let i=0;i<arr.length;i++)mirror[i]=arr[(i-i%80)+79-i%80];
    for(const sim of [arr,mirror]){
      const prob=ctx.ViewFeatures.classify(sim,ctx.BottleModel);
      prob.forEach((v,j)=>probs[j]+=v/(2*reps.length));
    }
  }
  const order=probs.map((_,i)=>i).sort((a,b)=>probs[b]-probs[a]);
  const best=order[0],name=ctx.BottleModel.labels[best],score=probs[best],margin=score-probs[order[1]];
  let reject='',soft='',tip='';
  if(black/N>.991)reject='画面过暗，看不清主体';
  else if(white/N>.991)reject='画面过亮，轮廓丢失';
  else if(contrast<12||n<10||p95<1.2)reject='没有检测到清楚的轮廓';
  else if(Math.min(originalWidth,originalHeight)<120)reject='分辨率太低，请使用原图';
  else if(Math.min(originalWidth,originalHeight)<260)soft='照片尺寸偏小';
  else if(sharp<2.8 || edgeRatio<.024 || p95<5.5)soft='画面可能失焦';
  else if(hasAlpha&&touches>.055)soft='产品可能超出画面';
  else if(fill<.04 && noise<6)soft='主体可能太小';
  if(!clear)tip='背景较复杂或主体不完整';
  else if(L/Math.max(w,h)<.38)tip='主体占比偏小';
  // A few short, alternating dark/light transitions near the middle of the body
  // support a front-label guess. This is not OCR and is deliberately inconclusive
  // for an unprinted bottle or a label viewed through glass.
  let runs=[], textRows=0;
  for(let y=Math.floor(y0+.39*bh);y<y0+.81*bh;y++) {
    let hi=-1,lo=256,sign=0,count=0;
    for(let x=Math.floor(cx-.224*bw);x<cx+.224*bw;x++){
      const val=g[y*w+x]; hi=Math.max(hi,val);lo=Math.min(lo,val);
      if(hi-val>=26 && sign!==-1){sign=-1;lo=val;count++;}
      else if(val-lo>=26 && sign!==1){sign=1;hi=val;count++;}
    }
    if(count>=6)textRows++;
    runs.push(count);
  }
  const strokes=Math.max(0,...runs);
  const printing=strokes>=7 && textRows>=2;
  const ratio=bw/bh;
  const need={front:.71,side:.80,oblique:.78,back:.91,top:.81};
  let guess=name,automatic=score>=need[name] && margin>=.32;
  if(name==='front'&&!printing)automatic=false;
  if(name==='back'&&printing)automatic=false;
  if(printing && probs[0]>.38 && probs[2]<.18 && probs[1]<.15 && probs[4]<.15){
    guess='front';automatic=true;
  }
  if(name==='side'&&printing)automatic=false;
  automatic=clear && !reject && !soft && !tip && automatic;
  return {thumb:small,ratio,quality:{reject,soft,tip},name:guess,score:probs[ctx.BottleModel.labels.indexOf(guess)],automatic,
    view:automatic?guess:'unknown',probs,metrics:{contrast,sharp,edgeRatio,p95,clear,fill,noise,touches,printing,strokes,textRows}};
}
function similarity(a,b){
  if(!a.thumb||!b.thumb)return 0;
  const l=a.thumb,r=b.thumb;
  let sx=0,sy=0,sxx=0,syy=0,sxy=0;
  for(let i=0;i<l.length;i++){
    sx+=l[i];sy+=r[i];sxx+=l[i]*l[i];syy+=r[i]*r[i];sxy+=l[i]*r[i];
  }
  const m=l.length;
  const cor=(sxy-sx*sy/m)/Math.sqrt(Math.max(1,(sxx-sx*sx/m)*(syy-sy*sy/m)));
  return cor*Math.exp(-.22*Math.abs(Math.log(a.ratio/b.ratio)));
}
ctx.BottleVision={describe,similarity};
})(globalThis);
