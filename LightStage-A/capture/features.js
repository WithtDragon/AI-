/* Coarse bottle view features. This file is also used by the offline training script. */
(function(ctx) {
'use strict';
function features(g) {
  const f = new Float32Array(10*10*5+20);
  let border=0,sum=0;
  for(let i=0;i<80;i++)border+=g[i]+g[i+6320]+g[80*i]+g[80*i+79];
  border/=320;
  for(let y=1;y<79;y++)for(let x=1;x<79;x++){
    const i=80*y+x,j=5*((y>>3)*10+(x>>3)),dx=g[i+1]-g[i-1],dy=g[i+80]-g[i-80];
    const ax=Math.abs(dx),ay=Math.abs(dy),v=Math.max(0,Math.hypot(dx,dy)-7);
    const a=Math.min(180,Math.abs(g[i]-border));
    f[j]+=.16*a;
    if(v>0){
      if(ax>2.1*ay)f[j+1]+=v;
      else if(ay>2.1*ax)f[j+2]+=v;
      else f[j+3+(dx*dy<0?1:0)]+=v;
      f[500+(x>>3)]+=.1*v;
      f[510+(y>>3)]+=.1*v;
    }
  }
  for(let j=0;j<f.length;j++){sum+=f[j];}
  const adj=520/Math.max(sum,1500);
  for(let j=0;j<f.length;j++)f[j]=Math.sqrt(f[j]*adj);
  return f;
}
function classify(g,m) {
  let v=features(g);
  for(let j=0;j<v.length;j++) v[j]=Math.max(-3,Math.min(3,(v[j]-m.m[j])*m.r[j]));
  for (let l=0;l<m.layers.length;l++){
    const {w,b}=m.layers[l],z=new Float32Array(b);
    for(let j=0;j<v.length;j++){
      const a=v[j],st=j*z.length;
      if(!a)continue;
      for(let k=0;k<z.length;k++) z[k]+=a*w[st+k];
    }
    if(l<m.layers.length-1)for(let k=0;k<z.length;k++)z[k]=Math.max(0,z[k]);
    v=z;
  }
  const peak=Math.max(...v);
  const e=Array.from(v,x=>Math.exp((x-peak)/m.temperature)), s=e.reduce((a,b)=>a+b,0);
  return e.map(x=>x/s);
}
ctx.ViewFeatures={features,classify};
})(globalThis);
