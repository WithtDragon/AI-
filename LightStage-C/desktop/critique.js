// Four independent observations on a masked proof. cost ranks alternative
// renders of the same scene for one issue only. There is no aesthetic score.
(function(root){
'use strict';
const {abs,max,min,round}=Math;
const clamp=(x,a,b)=>max(a,min(b,x));
const one=n=>round(n*10)/10;
const finite=Number.isFinite;
const metrics={glare:['最大亮斑','%'],label:['局部边缘反差','/255'],background:['弱轮廓占比','%'],balance:['最小留白','%']};
function item(id,level,title,evidence,advice,value=null,cost=0,patches=[]){
  const [metric,unit]=metrics[id];
  return {id,level,title,evidence,advice,metric,value,unit,cost:one(clamp(cost,0,100)),
    patches:level>0?patches.filter(Boolean):[]}
}
function review(input={},result){
  const {width:w,height:h,rgba,mask,state:s={},goal,region}=input;
  const m=result?.stats;
  if(!m?.valid||!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8||
     mask?.length!==w*h||rgba?.length!==w*h*4){
    return {valid:false,items:Object.keys(metrics).map(id=>item(id,null,'等待取景','可见的商品像素不足。','请检查商品是否在画面内。'))}
  }
  const box=m.bounds,hero=goal==='hero',poster=goal==='poster',detail=s.detail||goal==='detail';
  const cameraAllowed=!s.locked&&!region&&!detail;
  const view=finite(s.view)?(s.view%360+540)%360-180:null;
  function lamp(k,d){
    if(s.lightsLocked||!finite(s[k]))return;
    const v=clamp(round(s[k]+d),0,s.sample?150:k==='fill'?160:180);
    if(abs(v-s[k])>=3)return {[k]:v}
  }
  // Use negative luminance outside the product, including transparent holes.
  const yMap=new Int16Array(w*h).fill(-1);
  let sx=0,sy=0,total=0;
  for(let i=0;i<w*h;i++){
    const k=i*4;
    if(!mask[i]||rgba[k+3]<64)continue;
    const v=(54*rgba[k]+183*rgba[k+1]+19*rgba[k+2]+128)>>8;
    yMap[i]=v;
    // Geometry dominates a limited contribution from contrasting details.
    const weight=1+abs(v-m.median)/255;
    sx+=(i%w+.5)*weight;sy+=(Math.floor(i/w)+.5)*weight;total+=weight
  }
  function glare(){
    const id='glare';
    if(m.count<180)return item(id,null,'反光样本不足','主体面积较小。','放大后检查亮斑。');
    if(m.median>=239||m.high>.43){
      return item(id,null,'核对白色区域','大面积浅色可能来自包装本色或强光。','对照实物检查白色区域的纹理。')
    }
    // A single contiguous near-white island is different from many tiny
    // specular points. Do not wrap a scan line at either image boundary.
    let largest=0,area;
    if(m.high>0){
      const seen=new Uint8Array(w*h),queue=new Int32Array(w*h);
      let count;
      function visit(j){
        if(!seen[j]&&yMap[j]>=248){queue[count++]=j;seen[j]=1}
      }
      for(let i=0;i<w*h;i++){
        if(seen[i]||yMap[i]<248)continue;
        count=0;visit(i);
        for(let k=0;k<count;k++){
          const j=queue[k],x=j%w;
          if(x>0)visit(j-1);
          if(x+1<w)visit(j+1);
          if(j>=w)visit(j-w);
          if(j+w<w*h)visit(j+w)
        }
        if(count>largest&&count>=.016*m.count){
          let left=w,right=0,top=h,bottom=0;
          for(let k=0;k<count;k++){
            const x=queue[k]%w,y=Math.floor(queue[k]/w);
            left=min(left,x);right=max(right,x+1);
            top=min(top,y);bottom=max(bottom,y+1)
          }
          area={left:left/w,top:top/h,right:right/w,bottom:bottom/h}
        }
        largest=max(count,largest)
      }
    }
    const p=largest*100/m.count,level=p>=7?2:p>=1.6?1:0;
    const turn=cameraAllowed&&!hero&&view!==null&&abs(view)<45?{view:view+(view<0?-8:8)}:null;
    const reading=item(id,level,level?'检查成片亮斑':'高光较分散',
      '最大连片近白区占商品 '+one(p)+'%。',
      level?'若亮斑遮住细节，可减弱主光。白色图案可保留。':'可保留细小的反光。',
      one(p),100*p/(p+5),[lamp('power',level===2?-24:-14),lamp('rim',-18),turn]);
    if(level&&area)reading.area=area;
    return reading
  }
  function label(){
    const id='label',name=region?'框选区':'正面估测区';
    let selection;
    const unknown=(reason)=>{
      const reading=item(id,null,'标签待核对',reason,region?'请放大核对字迹或重选文字区域。':'可手动框选商品上的文字。');
      if(selection)reading.area=selection;
      return reading
    };
    if(!region&&(view===null||abs(view)>58||abs(s.pitch)>38||m.crop||detail)){
      return unknown('当前视角难以定位正面标签。')
    }
    const bw=box.right-box.left,bh=box.bottom-box.top;
    const area=region||{left:box.left+.22*bw,right:box.right-.22*bw,top:box.top+.36*bh,bottom:box.top+.8*bh};
    if(![area.left,area.top,area.right,area.bottom].every(finite))return unknown('选区无效。');
    const l=max(0,round(area.left*w)),r=min(w,round(area.right*w));
    const t=max(0,round(area.top*h)),b=min(h,round(area.bottom*h));
    if(r>l&&b>t)selection={left:l/w,top:t/h,right:r/w,bottom:b/h};
    if(r-l<14||b-t<10)return unknown(name+'过小。');
    // Retain edges around local peaks/troughs only. A smooth lighting
    // gradient or a single outline is insufficient evidence of fine texture.
    const hist=new Uint32Array(256);
    let n=0,detailCount=0,ySum=0;
    for(let y=t+2;y<b-2;y++)for(let x=l+2;x<r-2;x++){
      const i=y*w+x,v=yMap[i];
      if(v<0)continue;
      let strength=0;
      for(const d of [1,w]){
        const a=yMap[i-d],c=yMap[i+d],aa=yMap[i-2*d],cc=yMap[i+2*d];
        if(min(a,c,aa,cc)<0)continue;
        const peak=max(min(v-min(a,aa),v-min(c,cc)),min(max(a,aa)-v,max(c,cc)-v));
        if(peak>=5)strength=max(strength,abs(v-a),abs(v-c))
      }
      n++;ySum+=v;
      if(strength>=4){hist[strength]++;detailCount++}
    }
    if(n<80||n<(r-l-4)*(b-t-4)*.42)return unknown(name+'内的商品像素不足。');
    if(detailCount<max(10,n*.004))return unknown(name+'缺少可测的细纹。');
    let k=Math.ceil(detailCount*.2),contrast=255;
    while(contrast>0&&(k-=hist[contrast])>0)contrast--;
    const level=contrast<18?2:contrast<40?1:0;
    const bright=ySum/n>154;
    const reading=item(id,level,level?'局部细纹偏淡':'局部细纹有反差',
      name+'边缘反差 '+contrast+'/255，未识别文字。',
      level?(bright?'试减弱主光，放大检查笔画。':'试加一点补光，放大检查笔画。'):'请放大核对小字是否可读。',
      contrast,100*max(0,50-contrast)/50,
      [bright?lamp('power',-16):lamp('fill',16),bright?lamp('fill',-12):lamp('power',14)]);
    reading.area=selection;
    return reading
  }
  function background(){
    const id='background';
    if(!finite(m.weakEdge))return item(id,null,'轮廓样本不足','可比较的侧边像素太少。','请检查背景是否透明或主体触边。');
    const p=m.weakEdge*100,bright=m.median>165,level=p>60?2:p>32?1:0;
    return item(id,level,level?'轮廓融入背景':'主体与背景可区分',
      '两侧有 '+one(p)+'% 的采样与背景颜色接近。',
      level?(bright?'试减弱边光或换深色背景。':'试加强轮廓光或换浅色背景。'):'可保留当前背景与边光。',
      one(p),p,[lamp('rim',bright?-22:22),lamp('rim',bright?18:-18)])
  }
  function balance(){
    const id='balance',margin=one(100*m.margin);
    const center={x:sx/total/w,y:sy/total/h};
    const span=(box.bottom-box.top>=box.right-box.left?'主体高占 ':'主体宽占 ')+round(100*m.occupancy)+'%';
    if(detail)return {...item(id,0,'保留特写构图',span+'，局部特写允许触边。','请确认要展示的细节完整。',margin),center};
    const dx=center.x-.5,dy=center.y-.5;
    const drift=max(abs(dx),abs(dy)),target=hero?.075:poster?.29:.21;
    const tight=m.margin<.042,small=m.occupancy<(hero?.67:poster?.44:.53);
    const title=tight?'主体靠近画边':small?'商品占比偏小':drift>target?'重心偏向一侧':poster?'保留海报留白':'重心位置合适';
    const level=m.crop||drift>target+.1?2:tight||small||drift>target?1:0;
    const lr=box.left>1-box.right?'左':'右';
    const evidence=span+'，重心在横向 '+round(center.x*100)+'%、纵向 '+round(center.y*100)+'%。';
    const advice=tight?'试着把主体移离画边。':small?'可放大主体，保留四周边距。':
      drift>target?'可让主体稍向中央移动。':poster?'可在'+lr+'侧安排文案。':'留白能容纳当前主体。';
    const patches=[];
    if(cameraAllowed){
      const frame=result.cards?.find(c=>c.id==='frame')?.patch;
      if(frame)patches.push(frame);
      // A full resize can soften lettering or blend an edge into the set.
      // Keep alternatives within the interval from the current to the ideal zoom.
      if(small&&!tight&&frame?.zoom>s.zoom){
        for(const step of [.8,.55]){
          const alt={...frame,zoom:round(s.zoom+step*(frame.zoom-s.zoom))};
          if(alt.zoom!==s.zoom&&alt.zoom!==frame.zoom)patches.push(alt)
        }
      }
      if(drift>target&&!poster){
        const scale=s.sample?1:2,limit=s.sample?.8:1,offset={};
        if(abs(dx)>.035&&finite(s.x))offset.x=round(clamp(s.x-scale*dx,-limit,limit)*1000)/1000;
        if(abs(dy)>.035&&finite(s.y))offset.y=round(clamp(s.y+scale*dy,-limit,limit)*1000)/1000;
        if(Object.keys(offset).length)patches.push(offset)
      }
    }
    const cost=max((.055-m.margin)*1000+(m.crop?25:0),(drift-target+.025)*420,
      ((hero?.72:poster?.48:.57)-m.occupancy)*220);
    return {...item(id,level,title,evidence,advice,margin,cost,patches),center}
  }
  return {valid:true,items:[glare(),label(),background(),balance()]}
}
root.LSCritique={review};
if(typeof module==='object'&&module.exports)module.exports=root.LSCritique;
})(globalThis);
