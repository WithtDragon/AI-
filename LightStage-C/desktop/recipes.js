// Product-aware starting points for the five existing, locally rendered sets.
// LSDirector has already parsed the brief and applied per-style lighting.
(function(root){
 'use strict';
 // Camera values are yaw, pitch, zoom. Light corrections relative to the set
 // are key azimuth magnitude, elevation, key, fill and rim power.
 const presets={
   perfume:{
     order:['gold','ice','dawn','ivory','ocean'],camera:[24,4,96],light:[6,-7,-9,-9,13],
     reason:'深色台面衬托瓶肩，暖色边光描出玻璃厚度。',focus:'瓶肩和瓶盖的轮廓',
     aim:'让高光沿瓶侧延伸',frame:'兼顾正面字标和瓶身厚度'
   },
   skincare:{
     order:['ice','ivory','dawn','ocean','gold'],camera:[10,5,98],light:[-12,4,-13,16,-10],
     reason:'冷白色调突出清爽感，正面补光照顾包装小字。',focus:'包装正面的印字',
     aim:'平衡瓶身两侧亮度',frame:'尽量保留正面包装'
   },
   drink:{
     order:['ocean','ice','dawn','ivory','gold'],camera:[16,1,94],light:[11,-5,-3,6,16],
     reason:'青蓝背景带出清凉感，边光让饮品外轮廓更鲜明。',focus:'饮品外形与正面图案',
     aim:'勾出饮品外缘',frame:'给顶部和底部留出空间'
   },
   box:{
     order:['ivory','dawn','gold','ice','ocean'],camera:[24,13,95],light:[-5,8,-5,13,-19],
     reason:'浅色布景减少干扰，略微俯拍能交代包装的三个面。',focus:'包装棱线和正面图案',
     aim:'拉开相邻面的明暗',frame:'交代正面、侧面和顶面的关系'
   },
   jar:{
     order:['dawn','ivory','ice','gold','ocean'],camera:[14,21,98],light:[2,12,-8,7,-7],
     reason:'暖色斜光表现罐身弧度，稍高的机位能看见罐盖。',focus:'罐盖边沿与罐身弧线',
     aim:'保留罐身的明暗渐变',frame:'同时展示罐盖和正面'
   },
   tube:{
     order:['ivory','ice','dawn','ocean','gold'],camera:[7,2,97],light:[-10,2,-10,21,-15],
     reason:'浅色背景突出细长包装，充足补光让正面信息更易读。',focus:'软管正面的印刷信息',
     aim:'减轻管身两侧阴影',frame:'避免正面印字压缩过多'
   },
   device:{
     order:['ice','gold','ivory','dawn','ocean'],camera:[30,15,93],light:[-2,7,-3,-9,10],
     reason:'冷色反差突出边缘转折，斜侧机位适合展示厚度。',focus:'机身边缘与表面细节',
     aim:'突出机身的边缘转折',frame:'兼顾主体表面和侧边厚度'
   },
   jewelry:{
     order:['gold','ivory','ice','dawn','ocean'],camera:[18,27,105],light:[13,4,-19,-5,-9],
     reason:'暗色背景突出小件轮廓，收敛主光可减少刺眼的反光。',focus:'饰品轮廓和高光细节',
     aim:'保留细小反光的层次',frame:'让小件细节更突出'
   },
   bottle:{
     order:['ivory','ice','gold','dawn','ocean'],camera:[18,6,94],light:[5,-2,-8,9,6],
     reason:'浅色背景便于检查瓶形，适度侧光勾出两侧的弧线。',focus:'瓶口到瓶底的完整轮廓',
     aim:'刻画瓶身曲线',frame:'保留瓶口与瓶底的空间'
   },
   other:{
     order:['ivory','dawn','ice','gold','ocean'],camera:[18,8,96],light:[0,0,0,0,0],
     reason:'先用浅色布景检查整体比例，再按用途选择风格。',focus:'商品的整体比例',
     aim:'保留明暗层次',frame:'展示正面和侧面的关系'
   }
 };
 const sets={
   gold:{yaw:0,pitch:0,zoom:0,text:'深色台面配暖金边光'},
   ice:{yaw:3,pitch:-2,zoom:1,text:'冷蓝调让画面更清爽'},
   dawn:{yaw:-4,pitch:4,zoom:-3,text:'暖色斜光适合表现纹理'},
   ivory:{yaw:0,pitch:0,zoom:1,text:'浅色布景减少周围干扰'},
   ocean:{yaw:6,pitch:1,zoom:-4,text:'青蓝水纹营造清凉感'}
 };
 const get=id=>Object.prototype.hasOwnProperty.call(presets,id)?presets[id]:presets.other;
 const profile=id=>{const row=get(id);return {style:row.order[0],reason:row.reason}};
 const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,Math.round(n)));
 const cameraKeys=['view','pitch','zoom','detail','x','y'];
 const lampKeys=['light','power','elevation','fillAngle','fillHeight','fill','rimAngle','rimHeight','rim'];
 function copyKeys(out,source,keys){
   for(const k of keys)if(source[k]!=null)out[k]=source[k]
 }
 function compose(s,row,style,features,p,base){
   if(base.locked){
     copyKeys(s,base,cameraKeys);
     return '机位已锁定，保留当前构图。'
   }
   if(p.holdCamera)return '沿用当前机位和构图。';
   const set=sets[style],flat=features.deep<.32,wide=features.ratio<.82;
   const [yaw,pitch,zoom]=row.camera;
   const front=p.front||p.readable&&p.view==null;
   if(p.view==null&&!front&&!p.close){
     let v=yaw+set.yaw;
     if(style==='ivory'&&row!==presets.box)v=Math.round(v*.36);
     s.view=flat?Math.min(8,v):v
   }
   if(p.pitch==null&&!front&&!p.close){
     s.pitch=Math.max(0,pitch+set.pitch,wide&&row===presets.other?16:0)
   }
   if(!p.aspect&&!p.side&&!p.close){
     s.aspect=wide?(features.ratio<.59?'16:9':'1:1'):features.ratio>=1.36?'4:5':'1:1'
   }
   if(p.zoom==null&&!p.close&&!p.side){
     s.zoom=clamp(zoom+set.zoom,82,110);s.detail=false
   }
   if(s.detail)return '局部特写，请检查关键细节是否完整。';
   if(p.side)return p.side>0?'主体靠右，给左侧文案留白。':'主体靠左，给右侧文案留白。';
   if(s.view===0)return '正对商品，保留正面信息。';
   if(p.view!=null||p.pitch!=null)return '采用指定机位，检查重点区域是否完整。';
   if(flat)return '主体较薄，小角度拍摄能保留正面信息。';
   return (s.pitch>=12?'略俯拍，':'小角度侧拍，')+row.frame+'。'
 }
 function illuminate(s,row,p,base){
   if(base.lightsLocked){
     copyKeys(s,base,lampKeys);
     return '沿用已锁定的三灯参数'
   }
   const [azimuth,lift,key,fill,rim]=row.light;
   // Absolute requests (including 0) win. Brightness nudges are already in
   // the incoming state, so never repeat them or change the user's direction.
   if(p.lamp==null)s.light=(p.dir||Math.sign(s.light)||1)*clamp(Math.abs(s.light)+azimuth,12,160);
   if(p.elevation==null)s.elevation=clamp(s.elevation+lift,0,85);
   if(p.power==null&&s.power>0&&s.power<180)s.power=clamp(s.power+key,0,180);
   if(p.fill==null&&s.fill>0&&s.fill<160)s.fill=clamp(s.fill+fill,0,160);
   if(p.rimPower==null)s.rim=p.rim===false||s.rim===0?0:clamp(s.rim+rim,0,180);
   if(!s.power)return '主光已关闭，请检查暗部细节';
   const side=s.light===0?'正面':s.light<0?'左侧':'右侧';
   return side+(Math.abs(s.light)>90?'逆光':'主光')+'，'+(p.soft?'压低过强的反光':row.aim)
 }
 function adapt(result,product,base={}){
   const row=get(product?.id),prefs={...result.prefs},features={...result.features};
   prefs.avoid=[...(prefs.avoid||[])];
   const p=prefs,plans=result.plans.filter(a=>!a.excluded&&!p.avoid.includes(a.id)).map(plan=>{
     const state={...plan.state};
     if(state.background)state.background={...state.background};
     const item={...plan,state};
     if(!sets[plan.id])return item;
     item.camera=compose(state,row,plan.id,features,p,base);
     item.light=illuminate(state,row,p,base);
     item.story=plan.id===row.order[0]&&!base.locked&&!base.lightsLocked&&!p.matched?
       row.reason:sets[plan.id].text+'，留意'+row.focus+'。';
     // Director's scores already include colour and shape. Keep this ordering
     // for unidentified objects. Otherwise give category fit and requests priority.
     const rank=row.order.indexOf(plan.id);
     const bonus=row===presets.other?0:[3.1,1.5,1,.5,0][rank];
     item.score=(plan.score||0)+bonus+(p.style===plan.id?15:0);
     return item
   }).sort((a,b)=>b.score-a.score);
   if(plans.length){
     const first=plans[0];prefs.chosen=first.id;
     prefs.lastFrame={};
     copyKeys(prefs.lastFrame,first.state,[...cameraKeys,'aspect','light','fillAngle','rimAngle'])
   }
   return {...result,features,prefs,plans}
 }
 root.LSRecipes={profile,adapt};
 if(typeof module==='object'&&module.exports)module.exports=root.LSRecipes
})(globalThis);
