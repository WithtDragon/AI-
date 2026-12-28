// The live camera supplies a small RGBA proof and its aligned silhouette.
// No file access, model weights, OCR, network calls, or changes to the scene.
(function(root){
'use strict';
const {abs,max,min,round}=Math;
const clamp=(v,lo,hi)=>min(hi,max(lo,v));
const number=(v,d)=>Number.isFinite(v)?v:d;
const signed=a=>((a%360)+540)%360-180;
const pct=r=>round(100*r)+'%';
const fine=r=>round(1000*r)/10+'%';
const bearing=a=>a===0?'正面':abs(a)===180?'背面':(a<0?'左':'右')+abs(a)+'°';
const lum=(p,k)=>(54*p[k]+183*p[k+1]+19*p[k+2]+128)>>8;
function percentile(hist,n,q){
  if(!n)return null;
  let k=Math.ceil(n*q);
  for(let i=0;i<hist.length;i++)if((k-=hist[i])<=0)return i;
  return null
}
// Compare a point just inside the silhouette to a nearby exterior point.
// RGB distance keeps similarly bright but contrasting colours distinguishable.
// Use row ends to avoid interpreting the floor reflection as a second product.
function measure({width:w,height:h,rgba,mask,bounds}){
  const empty={valid:false,count:0,coverage:0};
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8||
     rgba?.length!==4*w*h||mask?.length!==w*h)return empty;
  let l=w,r=-1,t=h,b=-1,n=0,low=0,high=0;
  const hist=new Uint32Array(256),left=new Uint32Array(256),right=new Uint32Array(256);
  const edges=new Uint32Array(256);
  const has=i=>mask[i]>0&&rgba[i*4+3]>=64;
  for(let y=0;y<h;y++){
    for(let x=0,i=y*w;x<w;x++,i++){
      if(!has(i))continue;
      n++;const v=lum(rgba,i*4);
      hist[v]++;if(v<=12)low++;if(v>=248)high++;
      l=min(l,x);r=max(r,x);t=min(t,y);b=max(b,y)
    }
  }
  const coverage=n/(w*h);
  if(n<64||r-l<4||b-t<4)return {...empty,count:n,coverage};
  const cx=(l+r)/2,cy=(t+b)/2;
  const dx=(r-l+1)*.21,dy=(b-t+1)*.21;
  let nl=0,nr=0,samples=0,weak=0,core=0,glare=0;
  const gap=clamp(round(min(w,h)*.015),1,6);
  function edge(i,d){
    const inside=i+d*(gap-1),out=i-d*gap;
    if(!has(inside)||mask[out]>0||rgba[4*out+3]<200)return;
    let sum=0;
    for(let j=0;j<3;j++)sum+=(rgba[4*inside+j]-rgba[4*out+j])**2;
    const delta=round(Math.sqrt(sum/3));
    if(delta<22)weak++;
    samples++;edges[delta]++
  }
  for(let y=t;y<=b;y++){
    let from=w,to=-1;
    for(let x=l,i=y*w+l;x<=r;x++,i++){
      if(!has(i))continue;
      from=min(from,x);to=max(to,x);
      const value=lum(rgba,4*i);
      if(x<cx){left[value]++;nl++}
      if(x>cx){right[value]++;nr++}
      if(abs(x-cx)<=dx&&abs(y-cy)<=dy){core++;if(value>=248)glare++}
    }
    if(to-from<gap*2)continue;
    if(from>=gap)edge(y*w+from,1);
    if(to+gap<w)edge(y*w+to,-1)
  }
  const box={left:l/w,right:(r+1)/w,top:t/h,bottom:(b+1)/h};
  const margin=min(box.left,box.top,1-box.right,1-box.bottom);
  const crop=l===0||r===w-1||t===0||b===h-1;
  const full=bounds&&['left','right','top','bottom'].every(k=>Number.isFinite(bounds[k]))&&
    bounds.left<bounds.right&&bounds.top<bounds.bottom?bounds:null;
  const visible=max(box.right-box.left,box.bottom-box.top);
  return {valid:true,count:n,coverage,bounds:box,crop,margin,occupancy:visible,
    fullSpan:crop&&full?max(visible,full.right-full.left,full.bottom-full.top):visible,
    high:high/n,low:low/n,median:percentile(hist,n,.5),p10:percentile(hist,n,.1),p90:percentile(hist,n,.9),
    left:percentile(left,nl,.5),right:percentile(right,nr,.5),
    coreHigh:core>=32?glare/core:null,edgeContrast:samples>=12?percentile(edges,samples,.5):null,
    weakEdge:samples>=12?weak/samples:null}
}
function card(id,title,reason,action='',patch=null,severity=0){
  return {id,title,reason,action,patch,severity,locked:false}
}
function lighting(s,m,goal){
  const id='light',dark=['gold','ink','ocean'].includes(s.look);
  const weak=m.weakEdge!=null&&m.weakEdge>.52;
  const lamps={power:['主光',s.sample?150:180],fill:['补光',s.sample?150:160],rim:['轮廓光',s.sample?150:180]};
  function adjust(title,evidence,delta,keys,severity){
    for(const key of keys){
      const [name,limit]=lamps[key],value=s[key];
      if(!Number.isFinite(value))continue;
      const next=clamp(round(value+delta),0,limit);
      if(abs(next-value)<4)continue;
      return card(id,title,evidence+'。试将'+name+'从 '+value+'% 调到 '+next+'%。',
        (delta>0?'提高':'降低')+name,{[key]:next},severity)
    }
    return card(id,title,evidence+'。当前灯光可调空间有限，可换一套布光对比。','',null,severity)
  }
  const bright=m.high>(goal==='hero'?.045:.065);
  if(bright){
    const strong=m.high>.18;
    const key=m.high>.12&&s.rim>s.power*1.6?['rim','power','fill']:['power','rim','fill'];
    return adjust('检查高光细节','主体近白面积占 '+fine(m.high),strong?-24:-14,key,strong?3:2)
  }
  if(m.low>.38&&m.p90<70||m.median<33&&m.p90<55){
    if(dark&&weak)return adjust('暗部轮廓偏弱',pct(m.weakEdge)+' 的侧边采样与背景接近',18,['rim','fill'],2);
    if(!dark||m.p90<32||m.low>.65){
      const keys=s.power===0?['power','fill']:['fill','power'];
      return adjust('查看暗部细节','主体亮度中位数为 '+m.median+'/255，暗色材质可保留',20,keys,m.low>.65?3:2)
    }
  }
  if(m.left!=null&&m.right!=null&&abs(m.left-m.right)>(dark?86:56)&&min(m.left,m.right)<84){
    const shade=m.left<m.right?'左':'右';
    return adjust(shade+'侧偏暗','左右亮度中位数为 '+m.left+' 和 '+m.right+'，明暗对比可作风格保留',14,['fill'],1)
  }
  if(weak){
    const evidence=pct(m.weakEdge)+' 的侧边采样与背景接近';
    if(m.median>180)return card(id,'浅色边缘不明显',evidence+'。试用稍深的背景，先保留现有灯光。','',null,1);
    return adjust('轮廓融入背景',evidence,16,['rim'],2)
  }
  if(m.high>.004)return card(id,'保留高光质感','主体近白面积占 '+fine(m.high)+'。若是玻璃或金属反光，可以保留这些亮点。');
  if(dark&&m.median<60)return card(id,'保留低调布光','主体亮度中位数为 '+m.median+'/255。拍深色产品时可保留暗调。');
  return card(id,'暂不改光','主体近白占 '+fine(m.high)+'，近黑占 '+fine(m.low)+'。可先保留当前布光。')
}
function angle(s,m,goal){
  const id='angle',a=round(signed(number(s.view,0))),pitch=round(number(s.pitch,0)),side=a<0?-1:1;
  const desc=bearing(a)+'，'+(pitch<0?'仰拍 ':pitch>0?'俯拍 ':'平视 ')+abs(pitch)+'°';
  if(!Number.isFinite(s.view)||!Number.isFinite(s.pitch))return card(id,'机位信息不足','请切回相机画面后再查看建议。');
  const hero=goal==='hero';
  if(hero&&(abs(a)>12||abs(pitch)>13)){
    const patch={};if(abs(a)>12)patch.view=0;if(abs(pitch)>13)patch.pitch=4;
    return card(id,'突出商品正面','当前'+desc+'。主图可试'+bearing(patch.view??a)+(patch.pitch!=null?'、俯拍 4°':'')+'，减少正面透视压缩。','试主图角度',patch,2)
  }
  if(goal==='detail'||s.detail)return card(id,'保留细节视角','当前'+desc+'。特写以选中的局部为准，暂不转动相机。');
  if(abs(pitch)>37&&abs(a)<125){
    return card(id,'降低俯仰幅度','当前'+desc+'。如需多展示正面，可将俯仰调到 10°。','试俯拍 10°',{pitch:10},1)
  }
  if(abs(a)>61&&abs(a)<119){
    return card(id,'试拍斜侧面','当前'+bearing(a)+'。若要兼顾正面和厚度，可转到'+bearing(side*37)+'。','试斜侧面',{view:side*37},1)
  }
  if(m.coreHigh>.105&&m.coreHigh>2.3*m.high&&abs(a)<50&&!hero){
    const view=a+side*8;
    return card(id,'换角度看反光','主体中央区域近白占 '+fine(m.coreHigh)+'。从'+bearing(a)+'转到'+bearing(view)+'，对比亮斑位置。','试转 8°',{view},2)
  }
  if(!hero&&abs(a)<9&&abs(pitch)<26){
    return card(id,'试出侧面厚度','当前'+desc+'。若希望带出侧面，可试'+bearing(side*28)+'，俯仰保持不变。','试斜 28°',{view:side*28},1)
  }
  if(abs(a)>118)return card(id,'保留背面机位','当前'+desc+'。如要检查正面细节，可切到主图目标。');
  return card(id,'保留当前机位','当前'+desc+'。'+(abs(a)>12?'斜侧角度可以同时交代正面与厚度。':'较正的视角有利于展示商品正面。'))
}
function framing(s,m,goal){
  const id='frame',b=m.bounds,hero=goal==='hero',poster=goal==='poster';
  const width=b.right-b.left,height=b.bottom-b.top;
  const cx=(b.left+b.right)/2,cy=(b.top+b.bottom)/2;
  const span=(height>=width?'高度':'宽度')+'占画幅'+pct(m.occupancy);
  if(s.detail||goal==='detail')return card(id,'保留局部构图',span+'。'+(m.crop?'特写允许触边，请确认关键细节完整。':'拍细节时可按需要保留局部留白。'));
  const tight=m.margin<.042,small=m.occupancy<(hero?.67:poster?.44:.53);
  const drift=hero&&(abs(cx-.5)>.07||abs(cy-.5)>.085);
  if(tight||small||drift){
    const zoom=clamp(number(s.zoom,100),s.sample?50:30,s.sample?250:115),unit=s.sample?1:2,limit=s.sample?.8:1;
    const target=tight?min(.79,m.occupancy*.96):hero?.8:poster?.63:.72;
    const resized=small||m.crop||tight&&m.occupancy>.85;
    const next=resized?clamp(round(zoom*target/m.fullSpan),s.sample?50:30,s.sample?250:115):zoom;
    const scale=next/zoom,patch={};
    if(resized&&next!==zoom)patch.zoom=next;
    function shift(key,center,size,sign){
      const v=number(s[key],0),o=(s.sample&&key==='y'?.479:.5)+sign*v/unit;
      const predicted=o+(center-o)*scale;
      const pad=min(.5,.085+size*scale*.5);
      const aim=hero?.5:clamp(predicted,pad,1-pad);
      const next=clamp(round((v+sign*unit*(aim-predicted))*1000)/1000,-limit,limit);
      if(abs(next-v)>.008)patch[key]=next
    }
    shift('x',cx,width,1);shift('y',cy,height,-1);
    const title=tight?'给边缘留空间':small?'主体偏小':'主图略偏离中心';
    const evidence=tight?(m.crop?'主体已触边':'最小留白为 '+fine(m.margin)):small?span:
      '主体中心距画面中心约 '+pct(max(abs(cx-.5),abs(cy-.5)));
    const ops=[];
    if(patch.zoom!=null)ops.push('将缩放调到 '+patch.zoom+'%');
    if(patch.x!=null||patch.y!=null)ops.push(hero?'把主体移向中心':'平移主体留出边距');
    if(!ops.length)return card(id,title,evidence+'。可切换画幅后再检查。','',null,1);
    return card(id,title,evidence+'。建议'+ops.join('，并')+'。',tight?'调整边距':small?'放大主体':'试居中',patch,m.crop?3:2)
  }
  if(poster){
    const l=b.left,r=1-b.right;
    return card(id,'保留海报留白','左侧留白 '+pct(l)+'，右侧 '+pct(r)+'。'+(abs(l-r)<.08?'适合居中排版。':'可在'+(l>r?'左':'右')+'侧尝试放置文案。'))
  }
  return card(id,'构图留白合适',span+'，最小留白 '+fine(m.margin)+'。暂不调整取景。')
}
function analyze(input={}){
  const stats=measure(input),state=input.state||{},goal=input.goal||'balanced';
  if(!stats.valid)return {stats,cards:['light','angle','frame'].map(id=>card(id,'等待清晰取景','可测的主体像素不足。请检查商品是否可见，再刷新画面。'))};
  const cards=[lighting,angle,framing].map(fn=>{
    const c=fn(state,stats,goal);
    if(!c.patch){c.patch=null;return c}
    if(c.id==='light'?state.lightsLocked:state.locked){
      c.locked=true;c.patch=null;c.action='';
      c.reason+=c.id==='light'?'灯光已锁，按 Shift + L 解锁。':'机位已锁，按 L 解锁。'
    }
    return c
  });
  return {stats,cards}
}
root.LSInsight={analyze};
if(typeof module==='object'&&module.exports)module.exports=root.LSInsight;
})(globalThis);
