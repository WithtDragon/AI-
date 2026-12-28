// Offline photographic intent retrieval, composition constraints and parameter planning.
// No site, credentials, text, photos or model data leave this process.
(function(root){
 'use strict';
 const subjects=[
  ['gold','黑金奢华','黑金 高级黑 奢华 轻奢 奢侈品 黑色 暗黑 深色 暗调 金属 金色 神秘 珠宝 香水 丝绒 夜晚 戏剧感 轮廓光 镜面 质感 电影感 男士','深色台面衬出暖金边光，适合表现瓶肩和金属边缘。','强调轮廓，保留暗部层次',21],
  ['ice','冰川冷调','冰川 冷调 冷色 冷感 冰蓝 霜 冰晶 冰凉 冷白 玻璃 通透 清凉 清爽 科技 理性 极地 银色 透明 蓝色 夏季 护肤 冰块 干净','冷蓝背景和轮廓光勾出外缘，用正面补光保住印字。','蓝色轮廓配冷白补光',26],
  ['dawn','自然晨曦','自然 晨曦 清晨 晨光 早晨 暖光 暖调 暖色 日光 阳光 树影 木纹 木质 田园 森林 温柔 温暖 有机 植物 茶 柔和 温馨 文艺 咖啡 食品 户外 治愈','暖色斜光落在木色台面上，叶影留在背景，商品保持清晰。','柔和斜光带出表面纹理',18],
  ['ivory','极简高级','极简 简洁 米白 奶油 白底 浅色 白色 干净 高级灰 电商 详情页 商品主图 主图 产品目录 淘宝 京东 天猫 正面 简约 留白 商务 柔光 白棚 清晰','浅色几何背景减少干扰，宽柔光让包装和品牌字样更易辨认。','柔化亮斑，优先展示正面',4],
  ['ocean','深海秘境','深海 海洋 水下 水波 水纹 折射 波光 焦散 海底 海边 青蓝 水面 水光 水感 海水 海风 水滴 蓝绿色 浪花 潜水 补水 运动 饮料','青蓝色环境与水纹光斑营造水下氛围，边光把主体从背景分开。','侧逆光配青蓝环境色',32]
 ];
 const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
 function vector(text){
   const v=new Map();
   for(const word of text.split(/\s+/)){
     for(const n of [1,2,3])for(let i=0;i<=word.length-n;i++){
       const token=word.slice(i,i+n);
       v.set(token,(v.get(token)||0)+(n===1 ? .24:n===2?1:1.4))
     }
   }
   return v
 }
 const docs=subjects.map(row=>vector(row[2]));
 const weight=k=>1+Math.log(6/(1+docs.filter(v=>v.has(k)).length));
 function similarity(q,d){
   let sum=0,a=0,b=0;
   for(const [k,x] of q){const w=weight(k)**2;a+=w*x*x;sum+=w*x*(d.get(k)||0)}
   for(const [k,y] of d)b+=weight(k)**2*y*y;
   return sum/Math.sqrt(a*b||1)
 }
 function analyze(info){
   const [x,y,z]=info.half,ratio=y/Math.max(x,.002),deep=z/Math.max(x,.002),color=info.color;
   const [r,g,b]=color||[128,128,128];
   const shape=ratio>=1.5?'细长轮廓':ratio<=.82?'横向轮廓':'紧凑轮廓';
   const lum=r*.213+g*.715+b*.072;
   const tone=!color?'无原始颜色':lum<58?'偏暗':lum>206?'明亮':r-b>22?'暖色为主':b-r>22?'冷色为主':'中性色';
   const material=['无贴图','顶点投色','内嵌贴图'][info.kind]||'样瓶';
   return {ratio,deep,shape,lum,tone,material,summary:shape+' · 高宽比 '+ratio.toFixed(2)+' · '+tone+' · '+material}
 }
 // A product, format or editing instruction alone is not a request for a
 // different style. Keep these words as weak hints only for the first turn.
 const hints=new Set('香水 金属 玻璃 透明 质感 轮廓光 正面 主图 商品主图 电商 详情页 淘宝 京东 天猫 产品目录 留白 清晰 柔和 柔光 干净'.split(' '));
 const terms=subjects.map(row=>row[2].split(' ').filter(t=>t.length>1));
 function styleFor(text,initial){
   const q=vector(text);
   let best=0,style;
   subjects.forEach(([id,name],i)=>{
     const matches=terms[i].filter(t=>text.includes(t));
     if(!matches.length&&!text.includes(name))return;
     const direct=matches.filter(t=>!hints.has(t));
     if(!direct.length&&!initial)return;
     const score=(text.includes(name)?12:0)+(direct.length?4:0)+
       direct.reduce((s,t)=>s+t.length*.5,0)+similarity(q,docs[i])*2;
     if(score>best){best=score;style=id}
   });
   return style
 }
 const signed=a=>{const v=((a%360)+360)%360;return v>180?v-360:v};
 const framing=['view','pitch','aspect','zoom','detail','x','y'];
 function cameraOf(s){
   return Object.fromEntries(framing.filter(k=>s[k]!=null).map(k=>[k,s[k]]))
 }
 function intent(raw,prior={},reference=prior.lastFrame||prior){
   let text=String(raw||'').normalize('NFKC').replace(/[−–—]/g,'-').replace(/\s+/g,'').toLowerCase();
   // Small spoken angles such as “再往左转五度” / “右斜三十度”.
   text=text.replace(/([一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九])(?=度|°)/g,value=>{
     const digit=s=>s?'零一二三四五六七八九'.indexOf(s.replace('两','二')):0;
     const [tens,ones]=value.split('十');
     return ones==null?digit(tens):(digit(tens)||1)*10+digit(ones)
   });
   const reset=/重新开始|清空偏好|从头|恢复默认|重新推荐/;
   let matched=reset.test(text);
   if(matched){prior={};text=text.replace(reset,'')}
   const p={...prior},avoid=new Set(p.avoid||[]);
   const start=signed(reference.view??prior.view??0);
   let hold=/(?:机位|镜头|角度|相机|构图)(?:都)?(?:不动|不变|别动|保持|不要动|不要变)|(?:保持|保留|锁定|别动|不要动)(?:原来|当前|现在)?的?(?:机位|镜头|角度|相机|构图)|只(?:想|要)?(?:更换|换|调|改|调整)[^。!?,;]{0,8}(?:背景|灯|光)/.test(text);
   let relight=false,reframe=false;
   const adjust=step=>{p.bright=clamp((p.bright||0)+step,-10,10);relight=true};
   text=text.replace(/(?:不要|不想要|别用|别(?=再|往|向|朝|[左右]|转|动)|去掉|不喜欢|排除|不用|避免|不想用|不需要|取消)([^。!?,;但改换要想不]+)/g,(_,part)=>{
     if(/太暗|太黑|太深/.test(part))adjust(1);
     if(/太亮|过曝|反光|高光/.test(part))p.soft=true;
     if(/特写|太近|裁切/.test(part)){p.close=false;delete p.zoom}
     if(/[左右](?:旋?转|斜)|侧一点/.test(part))hold=true;
     else if(/侧面|斜|侧拍/.test(part)){p.front=true;p.view=0}
     if(/留白/.test(part))p.side=0;
     if(/轮廓光|勾边|边光/.test(part))p.rim=false;
     if(/柔光|柔化/.test(part))p.soft=false;
     subjects.forEach(([id,name],i)=>{
       if(part.includes(name)||terms[i].some(t=>!hints.has(t)&&part.includes(t))){
         avoid.add(id);if(p.style===id)delete p.style
       }
     });
     matched=true;return ' '
   });
   const requested=styleFor(text,!prior.chosen&&!prior.style)||(!prior.style&&/主图|商品目录/.test(text)?'ivory':null);
   if(requested){p.style=requested;avoid.delete(p.style);matched=true}
   else if(/(?:换一种|换个|另一种|换一款|下一种|换一组)(?:风格|方案|感觉|布光|$|[!?,;。])/.test(text)){
     if(prior.chosen)avoid.add(prior.chosen);
     delete p.style;matched=true
   }
   if(avoid.size>=subjects.length){avoid.clear();if(prior.chosen)avoid.add(prior.chosen)}
   p.avoid=[...avoid];
   // Consume named lamp controls before the camera handles a generic “角度”.
   // Resolve relative requests against the selected proof, not the generic style.
   text=text.replace(/(主灯|主光|补光灯?|轮廓光|轮廓灯|边光)(?:再|调|稍微|稍|更|太)?(亮|暗|强|弱|提亮|减弱|增强|调亮|调暗|提高|降低)(?!度)(?:一点点?|一些|点儿|点)?/g,(whole,name,verb)=>{
     const key=name.startsWith('主')?'power':name.startsWith('补')?'fill':'rimPower';
     const value=reference[key==='rimPower'?'rim':key]??p[key]??(key==='fill'?40:90);
     const step=(/暗|弱|降低/.test(verb)?-12:12)*(whole.includes('太')?-1:1);
     const offset=key==='power'?(p.bright||0)*19:0;
     p[key]=clamp(value+step-offset,0,key==='fill'?160:180);
     relight=matched=true;return ' '
   });
   const lighting=[
    ['power',/(?:主灯|主光)(?:强度|亮度|功率)?(?:调到|调成|到|为|至)?(\d+)%/,0,180],
     ['elevation',/(?:灯高|灯光高度|(?:主灯|主光|灯光)(?:仰角|高度|俯仰角?))(?:调到|到|为|至)?([+-]?\d+)/,0,85],
     ['lamp',/(?:主灯|主光|灯位|灯光)(?:角度|方向|方位角?)?(?:调到|到|为|至|旋转)?([+-]?\d+)/,-180,180],
     ['fill',/补光(?:强度|亮度)?(?:调到|到|为|至)?(\d+)/,0,160],
     ['rimPower',/轮廓光(?:强度|亮度)?(?:调到|到|为|至)?(\d+)/,0,180],
     ['roughness',/粗糙度(?:调到|到|为|至)?(\d+)/,0,100]
   ];
   for(const [key,rx,min,max] of lighting){
     text=text.replace(rx,(_,value)=>{p[key]=clamp(+value,min,max);relight=matched=true;return ' '})
   }
   // “往左转 15°” moves from the displayed shot. “左斜 15°” and “转到”
   // specify absolute bearings. Consume the phrase before parsing pan/label hints.
   let bearing;
   const turn=/(主灯|主光|灯位|灯光|补光灯?|轮廓灯|轮廓光|边光)?(?:再|稍微)?(?:往|向|朝)?([左右])(?:边)?(旋转|转动?|偏转|斜侧?|侧拍|侧面?|前方?|移动?|挪)(到|至|为|调到)?(\d+|一点点?|一些|一下|点)(?:度|°)?(打光|布光|来光|照射|光照)?/g;
   text=text.replace(turn,(whole,lamp,side,op,to,n,shine)=>{
     const move=/移|挪/.test(op);
     if(!lamp&&!shine&&(move||op==='侧'&&!/^\d/.test(n)))return whole;
     const relative=(op.includes('转')||move)&&!to;
     const amount=(side==='左'?-1:1)*Math.min(180,/^\d/.test(n)?+n:10);
     if(lamp||shine){
       const key=/^补/.test(lamp)?'fillAngle':/^轮廓|边光/.test(lamp)?'rimAngle':'lamp';
       const source=reference[key==='lamp'?'light':key]??p[key]??0;
       p[key]=signed((relative?source:0)+amount);
       relight=true
     }else bearing=signed((relative?(bearing??start):0)+amount);
     matched=true;return ' '
   });
   const nudge=text.match(/(?:^|[^左右])(?:稍微|稍稍|再|更)?(侧|斜|正)(?:一点点?|一些|一下|点儿?)/);
   if(nudge&&bearing==null){
     const target=nudge[1]==='正'?0:start<0?-90:90;
     bearing=start+clamp(target-start,-10,10)
   }
   const direction=text.match(/(?:从|主灯在|主光在)?([左右])(?:侧面?|边|方)?(?:打光|布光|来光|光照|主光|光|照射|打)|从([左右])(?:边|侧)?来/);
   if(direction){
     p.dir=(direction[1]||direction[2])==='左'?-1:1;
     if(p.lamp!=null)p.lamp=p.dir*(Math.abs(p.lamp)||45);
     text=text.replace(direction[0],' ');relight=matched=true
   }
   if(/太暗|亮一点|亮一些|更亮|提亮|补亮|加亮|亮点儿|亮点$|增加补光/.test(text)){adjust(1);matched=true}
   if(/太亮|暗一点|暗一些|更暗|压暗|调暗|降低亮度/.test(text)){adjust(-1);matched=true}
   if(/特写|微距|拉近|全身|全景|完整|拉远/.test(text))delete p.zoom;
   const checks=[
    [/主图|正方|方图|淘宝|天猫|京东/,{aspect:'1:1',front:p.front??(p.view==null&&p.pitch==null),close:false}],
    [/海报|竖屏|竖版|手机|抖音|短视频/,{aspect:'9:16'}],
    [/小红书|笔记封面/,{aspect:'3:4'}],
    [/横幅|横屏|横版|banner|宽屏/,{aspect:'16:9',side:p.side??1}],
    [/左[^,。]{0,4}留(?:白|出|空)|文案[^,。]{0,4}左|(?:主体|商品|瓶子)(?:往|向|放在|靠|移到|在)?右|右移/,{side:1}],
    [/右[^,。]{0,4}留(?:白|出|空)|文案[^,。]{0,4}右|(?:主体|商品|瓶子)(?:往|向|放在|靠|移到|在)?左|左移/,{side:-1}],
    [/居中|中间/,{side:0}],[/特写|局部|细节|放大|微距|拉近/,{close:true}],
    [/全身|全景|整体|完整|拉远/,{close:false}],
    [/斜侧|立体|斜拍|三分之四/,{view:34,front:false}],
    [/侧面|侧拍/,{view:85,front:false}],[/背面|背后/,{view:180,front:false}],
    [/正面|正视/,{front:true,view:0,pitch:0}],
    [/俯视|俯拍|从上往下/,{pitch:28}],[/仰拍|低机位|仰视/,{pitch:-5}],
    [/平视|平拍/,{pitch:0}],
    [/过曝|高光太|反光太|柔一点|柔和|柔光|压高光|减弱反光|反光强/,{soft:true}],
    [/轮廓光|边光|勾边/,{rim:true}]
   ];
   const label=/瓶标|字标|标签|看清字|logo|文字清晰/.test(text);
   if(label){
     p.readable=true;matched=true;
     if(bearing==null&&!hold){Object.assign(p,{front:true,view:0,pitch:0});reframe=true}
   }
   if(bearing!=null||hold){
     p.view=bearing??start;p.pitch=reference.pitch??p.pitch;p.front=false;matched=true
   }
   for(const [rx,patch] of checks)if(rx.test(text)){
     if('view' in patch&&(bearing!=null||hold))continue;
     if('soft' in patch||'rim' in patch)relight=true;
     else reframe=true;
     Object.assign(p,patch);matched=true
   }
   const ratio=text.match(/(1:1|9:16|16:9|3:4|4:5|5:6)/);
   if(ratio){p.aspect=ratio[1];reframe=matched=true}
   const numeric=[
    ['view',/(?:旋转|转到|机位|角度|侧转|侧拍|转动|镜头)(?:调到|到|为|至)?([+-]?\d+)/, -180,359],
    ['pitch',/(?:俯仰角?|俯拍|俯视|仰拍|仰视)(?:调到|到|为|至)?([+-]?\d+)/,-80,80],
    ['power',/(?:强度|功率|光强|亮度)(?:调到|到|为|至)?(\d+)/,0,180],
    ['zoom',/(?:缩放|放大到)(?:调到|到|为|至)?(\d+)/,30,350]
   ];
   for(const [key,rx,min,max] of numeric){
     const m=text.match(rx);if(!m)continue;
     p[key]=clamp(/^仰/.test(m[0])?-Math.abs(+m[1]):+m[1],min,max);
     if(key==='view')p.front=false;
     if(key==='power'){p.bright=0;relight=true}
     else reframe=true;
     matched=true
   }
   return {...p,matched,holdCamera:(hold||relight)&&bearing==null&&!reframe}
 }
 function recommend(info,base,defaults,text,previous,reference=previous?.lastFrame||base){
   const f=analyze(info),p=intent(text,previous,reference);
   const scores={gold:1,ice:.89,dawn:.84,ivory:.95,ocean:.75};
   if(f.ratio>1.48){scores.gold+=.64;scores.ice+=.38}
   if(f.deep<.48||f.ratio<.88)scores.ivory+=.8;
   if(f.tone==='暖色为主'){scores.dawn+=.51;scores.gold+=.2}
   if(f.tone==='冷色为主'){scores.ocean+=.62;scores.ice+=.52}
   if(f.tone==='偏暗'){scores.ivory+=.8;scores.ice+=.3}
   if(f.tone==='明亮'){scores.gold+=.36;scores.ocean+=.4}
   if(p.style)scores[p.style]+=5;
   const aspect=p.aspect||(f.ratio>1.5?'4:5':f.ratio<.78?'16:9':'1:1');
   const plans=subjects.map(([id,title,,story,light,view])=>{
     const state={...base,...defaults(id),look:id,clay:false,aspect,view:0,pitch:0,x:0,y:0};
     const side=p.side||0,wide=aspect==='16:9';
     state.view=p.front?0:((p.view??(f.deep<.4?6:view))+360)%360;
     state.pitch=p.pitch??(p.front?0:f.ratio<.8?14:4);
     state.zoom=p.zoom??(p.close?155:side?wide?87:73:100);
     state.detail=state.zoom>115;
     state.x=side*(wide ? .33:.19);state.y=p.close ? .1:0;
     if(p.holdCamera){
       Object.assign(state,cameraOf(reference));
       state.view=(state.view+360)%360
     }
     if(p.dir)state.light=p.dir*Math.abs(state.light);
     if(p.lamp!=null)state.light=p.lamp;
     if(p.fillAngle!=null)state.fillAngle=p.fillAngle;
     if(p.rimAngle!=null)state.rimAngle=p.rimAngle;
     state.elevation=p.elevation??state.elevation;
     const keyBase=p.power??(state.power-(p.soft?12:0));
     state.power=clamp(keyBase+(p.bright||0)*19,0,180);
     state.fill=p.fill??clamp(state.fill+(p.front||p.readable?19:0)+(f.lum<74?13:0)+(p.bright||0)*12,0,160);
     state.roughness=p.roughness??Math.min(100,state.roughness+(p.soft?24:0));
     state.rim=p.rimPower??Math.min(180,state.rim+(p.rim?30:0));
     if(state.power===0)light='主光已关闭，请检查剩余光线能否照亮商品';
     else if(p.lamp!=null||p.dir||p.fill!=null||p.rimPower!=null||p.elevation!=null){
       light=(state.light===0?'正面主光':(state.light<0?'左':'右')+(Math.abs(state.light)>90?'侧逆光':'侧主光'))+
         (state.fill?'配合补光，还原暗部细节':'，未开启补光');
     }else if(p.soft)light='柔化镜面高光，检查边缘与印字是否清晰';
     else if(id==='ocean')light='青蓝环境光搭配侧光，突出商品轮廓';
     const why=state.view===0?'正对商品，检查字标有没有被反光遮挡。':
       p.view!=null?'采用指定的拍摄方向，注意避开模型缺失的表面。':
       f.deep<.4?'模型较薄，小角度拍摄能保留更多正面信息。':
       f.ratio>1.48?'主体偏高，保留顶部和底部的空间，让轮廓更完整。':
       f.ratio<.8&&state.pitch>0?'主体横向展开，略俯拍能多看到上表面。':'小幅转动机位，让正面和侧面都有层次。';
     const camera=state.detail?'放大细节，允许裁切边缘。':side?
       (side>0?'主体靠右，给左侧文案留白。':'主体靠左，给右侧文案留白。'):why;
     return {id,title,story,light,camera,state,score:scores[id],excluded:!!p.avoid?.includes(id)}
   }).filter(plan=>!plan.excluded).sort((a,b)=>b.score-a.score);
   p.chosen=plans[0].id;
   p.lastFrame={...cameraOf(plans[0].state),power:plans[0].state.power,fill:plans[0].state.fill,rim:plans[0].state.rim,light:plans[0].state.light,fillAngle:plans[0].state.fillAngle,rimAngle:plans[0].state.rimAngle};
   // Repeated exposure nudges must not accumulate beyond the selected light's
   // end stops. Reversing the direction should always give visible feedback.
   if(p.bright){
     const reference=p.power??(defaults(p.chosen).power-(p.soft?12:0));
     p.bright=clamp(p.bright,Math.floor(-reference/19),Math.ceil((180-reference)/19))
   }
   return {plans,features:f,prefs:p}
 }
 root.LSDirector={analyze,intent,recommend}
})(globalThis);
