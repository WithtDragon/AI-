// Rank comparable proofs of one product. The ordering uses only observations
// from the current crop. No rerender, scene mutation or stored aesthetic score.
(function(root){
'use strict';
const {abs,min,max,round}=Math;
const finite=Number.isFinite;
const unit=v=>finite(v)&&v>=0&&v<=1;
const cap=v=>max(0,min(1,v));
const percent=v=>round(v*100+1e-8)+'%';
const goals=['balanced','hero','poster','label','detail'];
const pct10=v=>round(v*10)/10+'%';
function evaluate(entry,order,goal){
 const {index=order,stats:m,state,items,title}=entry||{};
 const name=typeof title==='string'&&title.trim()?title.trim().slice(0,14):'方案 '+(order+1);
 const skip=(why,note='请核对原图或重新生成预览。')=>({
   order,name,loss:Infinity,row:{index,why,note,eligible:false}
 });
 const b=m?.bounds;
 if(!m?.valid||!b||![b.left,b.top,b.right,b.bottom].every(unit)||
     b.right<=b.left||b.bottom<=b.top||finite(m.count)&&m.count<64)
   return skip('可见的商品像素不足，暂不参与选片。');
 const item=id=>Array.isArray(items)?items.find(t=>t?.id===id):null;
 function reading(id,limit){
   const a=item(id);
   if(!a||a.level===null||!finite(a.value)||a.value<0||a.value>limit)return null;
   return a.value
 }
 const wide=b.right-b.left,tall=b.bottom-b.top,span=max(wide,tall);
 const margin=min(b.left,1-b.right,b.top,1-b.bottom);
 const crop=m.crop===true||margin<=0;
 const size='主体'+(wide>tall?'宽':'高')+'占 '+percent(span);
 const detail=goal==='detail',label=goal==='label';
 // For a full-product request a subject touching the edge needs inspection.
 // Detail shots may intentionally touch the edge. A measured label ROI can
 // still be compared in a crop if the user selected it in the review.
 if(crop&&!detail&&!label)return skip(size+'，商品触边。','请确认商品完整，或切换到局部特写。');
 const contrast=reading('label',255),glare=reading('glare',100);
 const weak=reading('background',100)??(unit(m.weakEdge)?m.weakEdge*100:null);
 if(label&&contrast===null)return skip('缺少可比较的标签细纹。','可在成片点评中框选文字并放大核对。');
 const yaw=finite(state?.view)?abs((state.view%360+540)%360-180):null;
 const pitch=finite(state?.pitch)?min(90,abs(state.pitch)):null;
 const cx=(b.left+b.right)/2,cy=(b.top+b.bottom)/2;
 const offset=max(abs(cx-.5),abs(cy-.5));
 const side=max(b.left,1-b.right),sideName=b.left>1-b.right?'左':'右';
 const edgeText=weak===null?'背景分离度待核对':'弱轮廓占 '+pct10(weak);
 const lightText=glare===null?'高光待核对':'最大亮斑占 '+pct10(glare);
 const roomText=abs(b.left+b.right-1)<.01?'左右各留约 '+percent(side):sideName+'侧留白 '+percent(side);
 const centerText='主体中心偏移 '+percent(offset);
 const labelText=contrast===null?'标签细节待核对':'局部细纹反差 '+round(contrast)+'/255';
 const angleText=yaw===null?size:'与正面相差 '+round(yaw)+'°';

 // Missing observations have a small uncertainty cost. A broad pale area
 // is ambiguous (paper, paint, or glare), so never treat it as zero glare.
 const edge=weak===null?.34:weak/100;
 const light=glare===null?.28:cap(glare/10);
 const shade=unit(m.low)?cap((m.low-.28)/.56):0;
 const fine=contrast===null?.48:1-cap(contrast/100);
 const front=yaw===null?.4:cap(yaw/70);
 const tilt=pitch===null?.25:cap(pitch/42);
 const risk=23*light+19*edge+14*shade;
 let loss=risk,why;
 if(!detail&&!label)loss+=17*cap((.052-margin)/.052);
 switch(goal){
 case 'hero':
   loss+=32*cap(abs(span-.8)/.42)+22*cap(offset/.22)+19*front+7*tilt+5*fine;
   why=[size,centerText,yaw===null?edgeText:angleText];break;
 case 'poster':
   // Prefer usable space on one side without rewarding a tiny product.
   loss+=32*cap(abs(span-.65)/.32)+25*cap((.43-side)/.29)+
     10*cap((.18-abs(cx-.5))/.18)+14*cap((abs(cy-.5)-.1)/.18);
   why=[roomText,size,edgeText];break;
 case 'label':
   loss+=57*fine+15*front+7*tilt+17*cap((.72-span)/.46);
   why=[labelText,angleText,lightText];break;
 case 'detail':
   loss+=47*cap((.98-span)/.45)+7*cap((offset-.18)/.27);
   why=[size,lightText,crop?'局部触边':edgeText];break;
 default:
   loss+=26*cap(abs(span-.72)/.47)+15*cap((offset-.06)/.23)+5*fine;
   why=[size,edgeText,lightText]
 }
 let note='';
 if(glare!==null&&glare>=1.6)note=lightText+'，请核对亮部细节。';
 else if(shade>.45)note='商品近黑区域占 '+percent(m.low)+'，请核对暗部。';
 else if(weak!==null&&weak>32)note=edgeText+'，请留意背景是否遮住边缘。';
 else if(label)note=contrast<18?'细纹偏淡，请放大核对文字。':'仅测局部纹理，实际字迹请放大核对。';
 else if(crop)note='局部特写允许触边，请确认关键细节完整。';
 else if(margin<.04)note='最小边距仅 '+percent(margin)+'，请核对裁切。';
 else if(glare===null)note='亮斑范围无法确认，请核对浅色细节。';
 else if(weak===null)note='轮廓样本不足，请核对商品边缘。';
 else if(goal==='poster')note='留白按商品外框估算，请核对文案可读性。';
 else if(!detail&&contrast===null)note='标签细节未测出，可手动框选核对。';
 return {order,name,loss,row:{index,why:why.join('，')+'。',note,eligible:true}}
}
function rank(entries,goal){
 if(!goals.includes(goal))goal='balanced';
 const all=Array.isArray(entries)?entries.map((entry,i)=>evaluate(entry,i,goal)):[];
 all.sort((a,b)=>a.loss-b.loss||a.order-b.order);
 const rows=all.map(x=>x.row),valid=all.filter(x=>x.row.eligible);
 const [first,second]=valid;
 if(!first)return {best:null,reason:goal==='label'?'缺少可测的标签细节，请放大核对后手选。':'当前没有可比较的试片，请检查构图后手选。',rows};
 if(!second)return {best:first.row.index,reason:'仅「'+first.name+'」可评估，请核对后选用。',rows};
 // Do not attribute a win to the order of equal measurements, e.g. when
 // the active workspace is already an exact copy of a suggested plan.
 const gap=second.loss-first.loss;
 if(gap<1e-6)return {best:null,reason:'前两张的实测表现相同，请按风格手选。',rows};
 const reason=gap<3?'前两张表现接近，可先看「'+first.name+'」。':'建议先看「'+first.name+'」。';
 return {best:first.row.index,reason,rows}
}
root.LSSelection={rank};
if(typeof module==='object'&&module.exports)module.exports=root.LSSelection
})(globalThis);
