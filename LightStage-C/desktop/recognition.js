// Product hints for offline studio planning. A silhouette establishes shape,
// not the contents of a container. Never infer material or brand from colour.
(function(root){
 'use strict';
 const categories=Object.freeze([
   ['perfume','香水'],['skincare','护肤品'],['drink','饮品'],['box','盒装商品'],
   ['jar','罐装商品'],['tube','软管'],['device','数码产品'],['jewelry','珠宝首饰'],
   ['bottle','瓶装商品'],['other','其他商品']
 ].map(([id,label])=>Object.freeze({id,label})));
 const labels=new Map(categories.map(({id,label})=>[id,label]));
 const normal=s=>typeof s==='string'?s.slice(0,640).normalize('NFKC').trim().toLowerCase():'';

 // Specific packages first: e.g. a perfume gift box is photographed as a box.
 const lexicon=[
   ['box',/礼盒|包装盒|纸盒|盒装商品|盒装|彩盒|纸箱|包装箱|盒子|\b(?:gift ?box|packaging|box|carton)\b/],
   ['tube',/软管|挤压管|牙膏|管装|\b(?:squeeze ?tube|tube|toothpaste)\b/],
   ['jar',/面霜罐|膏霜罐|玻璃罐|罐装商品|圆罐|罐子|\b(?:cream ?jar|jar)\b/],
   ['perfume',/香水瓶?|香氛|古龙水|花露水|\b(?:perfumes?|parfum|fragrance|cologne|eau de toilette)\b/],
   ['skincare',/护肤(?:品|精华液?)?|精华液?|化妆水|保湿霜|面霜|乳液|爽肤水|洁面乳?|精油|防晒霜?|眼霜|洗面奶|沐浴露|洗发水|\b(?:skin ?care|serum|cream|lotion|cleanser|toner|moisturizer|shampoo)\b/],
   ['drink',/饮品|饮料|易拉罐|可乐|苏打水|气泡水|果汁|奶茶|矿泉水|纯净水|牛奶|啤酒|红酒|葡萄酒|威士忌|咖啡(?!色|杯|豆|机)|茶饮|\b(?:drink|beverage|cola|juice|beer|wine|coffee|soda|milk|water)\b/],
   ['device',/数码产品|数码设备|电子产品|智能手表|耳机|手机(?!壳|屏|端|拍|竖|横)|平板电脑|充电宝|移动电源|音箱|蓝牙音响|键盘|鼠标|笔记本电脑|\b(?:device|smartphone|phone|iphone|tablet|smart ?watch|earbuds?|earphones?|headphones?|power ?bank|speaker|laptop|keyboard|mouse)\b/],
   ['jewelry',/珠宝(?:首饰)?|首饰|饰品|戒指|指环|项链|手链|耳环|耳钉|手镯|吊坠|\b(?:jewell?ery|ring|necklace|bracelet|earrings?|pendant)\b/],
   ['bottle',/瓶装商品|玻璃瓶|塑料瓶|喷雾瓶|水瓶|瓶装|瓶子|瓶型|\bbottles?\b/],
   ['other',/其他商品|其它商品|通用商品|\bother\b/]
 ];
 function keyword(text){
   const term=text.replace(/[_./-]+/g,' ');
   for(const [id,rx] of lexicon){
     const match=rx.exec(term);
     if(match)return {id,word:match[0],before:term.slice(0,match.index).trim(),after:term.slice(match.index+match[0].length).trim()}
   }
   return null
 }

 // OCR output can include ingredient lists, usage instructions, URLs and
 // contact information. Return only a short, allow-listed product term.
 const printed=[
   ['perfume',/香水|古龙水|花露水|\b(?:eau de (?:parfum|toilette|cologne)|perfume|parfum|cologne)\b/],
   ['skincare',/精华液|精华乳|精华霜|爽肤水|化妆水|保湿霜|面霜|眼霜|防晒霜|洗面奶|洗发水|沐浴露|乳液|\b(?:serum|face cream|hand cream|moisturizer|cleanser|toner|lotion|sunscreen|shampoo|skin ?care)\b/],
   ['drink',/饮料|矿泉水|纯净水|苏打水|气泡水|果汁|可乐|牛奶|啤酒|葡萄酒|威士忌|茶饮|\b(?:mineral water|sparkling water|energy drink|soft drink|cola|juice|beer|wine|whisky|whiskey)\b/],
   ['device',/耳机|智能手表|移动电源|蓝牙音箱|平板电脑|\b(?:earbuds?|earphones?|headphones?|smartwatch|smartphone|power bank)\b/],
   ['jewelry',/珠宝首饰|戒指|项链|手链|耳环|耳钉|手镯|吊坠|\b(?:necklace|bracelet|earrings?|pendant)\b/],
   ['tube',/牙膏|\btoothpaste\b/]
 ];
 function fromLabel(text){
   const label=normal(text).replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g,'$1')
     .replace(/\s+/g,' ').split(/(?:全?成分|配料|配方|使用方法|使用说明|注意事项|生产商|制造商|\b(?:ingredients?|directions|warnings?|contains|inci)\b)/)[0];
   let result=null;
   for(const [id,rx] of printed){
     const match=label.match(rx);
     if(!match)continue;
     if(result)return null;  // Multiple conflicting products or an ambiguous label.
     result={id,label:labels.get(id),source:'包装文字',confidence:'待确认',
       evidence:'读到「'+match[0].toUpperCase()+'」，请核对品类。'}
   }
   return result
 }

 // Only accept declarations, direct instructions to classify, or a standalone
 // subject. A moodboard reference, negation, or a question is not a correction.
 function parse(text){
   const value=normal(text)
     .replace(/而是|其实是|实际是|应该是|正确的是|改成了/g,'，是')
     .replace(/(?:不是|并非)([^,，。;；!?！？是]+)是/g,'，是');
   let result=null;
   for(const chunk of value.split(/[,，。;；!！\n]+/)){
     let part=chunk.trim();
     if(!part||/不是|并非|不要|不想|不按|别把|别当|别用|别按|不属于|不像|不需要|排除|误认|[?？]|[吗么]$|是否|还是|或者|好像|类似|像|参考|模仿/.test(part))continue;
     const directive=part.match(/^(?:请|麻烦)?(?:把|将)?(?:这个|这件|这款|这个商品|这款产品|商品|产品|它|模型)?(?:当成|当作|当做|识别为|归类为|归为|按|算作|改为)(.+)$/);
     const declaration=part.match(/^(?:我(?:们)?(?:要?拍的|卖的|的)?|这(?:个|款|瓶|件|盒|罐|台|支|管|枚|次)?|当前|实际|真正|本|的|商品|品类|产品|类型|类别|模型|它|其实){0,7}(?:就是|属于|是|为|:|叫做)(.+)$/);
     if(directive||declaration){
       part=(directive||declaration)[1].split(/(?:想要|希望|做成|拍成|调成|换成|搭配|背景|风格用|灯光|帮我|拍一)/)[0]
     }
     const found=keyword(part);if(!found)continue;
     const {id,before,after}=found;
     if(/^(?:的)?(?:广告感|风|广告风|效果|质感|灯光|感觉|光影|色调|样式|风格|氛围|背景|广告片|般|一样|同款|那种)/.test(after))continue;
     if(!directive&&!declaration){
       if(/(?:按照?|用|换|模仿|做成|拍成|来自|适合|级|偏|需要|增加|减少|更有|接近|风格|要有|想要|背景|选择|变成|有点|不|别|再|移动|保留)/.test(before))continue;
       if(!/^(?:瓶|罐|套装|产品)?(?:拍|做|出|生成|用|想|要|的?(?:主图|海报|广告图|产品图|商品图)|$)/.test(after))continue
     }
     result=id
   }
   return result
 }

 // Keep the dominant four-connected object. Ignore isolated raster specks,
 // but decline multi-object, clipped or tiny masks instead of inventing a type.
 function silhouette(mask,w,h){
   if(!Number.isInteger(w)||!Number.isInteger(h)||w<12||h<12||w*h>1048576||mask?.length!==w*h)return;
   const n=w*h,pixels=new Uint8Array(n),queue=new Uint32Array(n);
   let total=0,best=0,biggest;
   for(let i=0;i<n;i++)if(mask[i]>0){pixels[i]=1;total++}
   if(total<96)return;
   let end;
   function add(i){if(pixels[i]){pixels[i]=0;queue[end++]=i}}
   for(let i=0;i<n;i++){
     if(!pixels[i])continue;
     end=0;add(i);
     for(let j=0;j<end;j++){
       const k=queue[j],x=k%w;
       if(x)add(k-1);if(x<w-1)add(k+1);
       if(k>=w)add(k-w);if(k<n-w)add(k+w)
     }
     if(end>best){best=end;biggest=queue.slice(0,end)}
   }
   if(best<.8*total)return;
   const left=new Uint32Array(h).fill(w),right=new Uint32Array(h);
   let minX=w,maxX=0,minY=h,maxY=0;
   for(const i of biggest){
     const x=i%w,y=Math.floor(i/w);
     minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
     left[y]=Math.min(left[y],x);right[y]=Math.max(right[y],x)
   }
   const W=maxX-minX+1,H=maxY-minY+1;
   if(!minX||!minY||maxX===w-1||maxY===h-1||W<9||H<14)return;
   let centerError=0,outer=0;
   const rows=[];
   for(let y=minY;y<=maxY;y++){
     rows.push((right[y]-left[y]+1)/W);
     outer+=right[y]-left[y]+1;
     centerError+=Math.abs(right[y]+left[y]-minX-maxX)*.5/W
   }
   const band=(from,to)=>{
     const values=rows.slice(Math.floor(H*from),Math.ceil(H*to)).sort((a,b)=>a-b);
     return values[values.length>>1]
   };
   return {ratio:H/W,symmetry:centerError/H,solid:best/outer,fill:best/(W*H),band}
 }
 function shape({mask,width,height,info}){
   const cut=silhouette(mask,width,height);
   if(!cut||cut.symmetry>.075)return;
   const {band,ratio,fill,solid}=cut;
   const [x,y,z]=Array.from(info?.half||[]);
   const valid=Number.isFinite(x)&&Number.isFinite(y)&&x>0&&y>0;
   const depth=valid&&Number.isFinite(z)&&z>0?z/x:null;
   if(valid&&Math.abs(Math.log(ratio*x/y))>.32)return;
   const top=band(.04,.13),neck=band(.13,.24),middle=band(.4,.6);
   const lower=band(.67,.83),base=band(.87,.95);
   if(solid<.93){
     if(solid<.74&&solid>.18&&ratio>.86&&ratio<1.16&&depth&&depth<.34&&top<.78&&base<.78&&middle>.9)
       return ['jewelry','正面接近圆形，中央有较大镂空，模型较薄。'];
     return
   }
   if(ratio>=1.04&&ratio<6.5&&middle>.83&&lower>.86&&base>.8&&Math.min(top,neck)<.69&&
      Math.max(top,neck)<.83&&(!depth||depth>.21))
     return ['bottle','上窄下宽，瓶颈与主体分明。仅凭轮廓无法判断内容物。'];
   if(ratio>1.55&&ratio<6.2&&top>.9&&middle>.62&&lower<middle-.045&&base<.74&&base>.33&&(!depth||depth<.87))
     return ['tube','上部较宽，向下逐渐收窄，底端接近管盖形状。'];
   if(!depth)return;
   if(ratio>.36&&ratio<1.15&&depth>.73&&depth<1.29&&middle>.87&&lower>.87&&base>.8&&
       (Math.abs(neck-middle)>.055||Math.abs(top-middle)>.07)&&top>.68)
     return ['jar','模型矮宽，宽度与进深接近，上缘有盖状台阶。'];
   if(fill>.93&&ratio>1.3&&ratio<2.42&&depth<.18&&top>.85&&base>.85)
     return ['device','正面呈长方形，进深不足宽度的 18%，接近薄型设备。'];
   if(fill>.96&&depth>=.16&&depth<.81&&ratio>.36&&ratio<2.85&&top>.91&&base>.91)
     return ['box','轮廓接近矩形，上下等宽，模型进深小于正面宽度。']
 }
 function identify(input={}){
   const options=input||{};
   const {sample,override,name}=options;
   const result=(id,source,confidence,evidence)=>({id,label:labels.get(id),source,confidence,evidence});
   if(labels.has(override))return result(override,'用户指定','已确认','按你指定的品类推荐，可随时改选。');
   if(sample===true)return result('perfume','内置样品','已确认','当前是 AMBRE 香水样瓶。');
   const basename=typeof name==='string'?name.split(/[\\/]/).pop().replace(/([a-z])(?=[A-Z])/g,'$1 '):'';
   const file=normal(basename).replace(/\.(glb|gltf|obj|png|jpe?g|webp)$/i,'').replace(/([a-z])(?=\d)|([0-9])(?=[a-z])/g,'$& ');
   const named=keyword(file);
   if(named&&named.id!=='other')return result(named.id,'文件名','待确认','名称中有「'+named.word+'」，请核对品类。');
   const match=shape(options);
   if(match)return result(match[0],'轮廓推测','待确认',match[1]);
   return result('other','信息不足','未识别','无法可靠判断品类。可以手动选择，或告诉我这是什么商品。')
 }
 root.LSRecognition={categories,identify,parse,fromLabel};
 if(typeof module==='object'&&module.exports)module.exports=root.LSRecognition
})(globalThis);
