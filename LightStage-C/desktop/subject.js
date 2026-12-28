// Classification is scoped to the loaded asset. Raw recognized text is never a command.
(function(root){
 'use strict';
 const store=new WeakMap(),pending=new Map();
 const bridge=root.chrome?.webview;
 let next=0;
 bridge?.addEventListener('message',e=>{
   if(typeof e.data!=='string'||!e.data.startsWith('label:'))return;
   const end=e.data.indexOf(':',6);if(end<0)return;
   const id=Number(e.data.slice(6,end)),resolve=pending.get(id);
   if(resolve)resolve(LSRecognition.fromLabel(e.data.slice(end+1)))
 });
 function readLabel(bitmap){
   const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
   const canvas=document.createElement('canvas'),w=canvas.width=Math.round(bitmap.width*scale),h=canvas.height=Math.round(bitmap.height*scale);
   if(Math.min(w,h)<24)return null;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});
   ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(bitmap,0,0,w,h);
   const d=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
   for(let i=0,j=0;i<gray.length;i++,j+=4)gray[i]=(54*d[j]+183*d[j+1]+19*d[j+2])>>8;
   const chunks=[];
   for(let i=0;i<gray.length;i+=16384)chunks.push(String.fromCharCode(...gray.subarray(i,i+16384)));
   const id=++next;
   return new Promise(resolve=>{
     const done=value=>{pending.delete(id);clearTimeout(timer);resolve(value)};
     const timer=setTimeout(()=>done(null),6500);
     pending.set(id,done);
     try{bridge.postMessage('label:'+id+':'+w+':'+h+':'+btoa(chunks.join('')))}
     catch{done(null)}
   })
 }
 function make(auto,override){
   const subject={auto,manual:'',scanning:false};
   choose(subject,override);return subject
 }
 function choose(subject,id){
   subject.manual=LSRecognition.categories.some(c=>c.id===id)?id:'';
   subject.current=subject.manual?LSRecognition.identify({override:id}):subject.auto
 }
 function scan(mesh,saved){
   let silhouette={};
   try{silhouette=mesh.productOutline()}catch{/* Devices without an offscreen pass still support manual selection. */}
   const subject=make(LSRecognition.identify({name:mesh.getState().name,info:mesh.analyze(),...silhouette}),saved);
   store.set(mesh,subject);
   return subject
 }
 async function refine(mesh,subject,original,callback){
   if(!bridge||subject.manual||!original&&!mesh.analyze()?.kind)return;
   subject.scanning=true;
   try{
     // Prefer the original photograph to avoid reading a background or a reflected label.
     const input=original||await mesh.render({...mesh.snapshot(),...mesh.defaults('ivory'),
       look:'ivory',background:{id:'studio'},clay:false,view:0,pitch:0,x:0,y:0,zoom:108,detail:false,aspect:'1:1'},900,900,true);
     if(store.get(mesh)!==subject||subject.manual)return;
     const bitmap=await createImageBitmap(input);
     let hint;
     try{hint=await readLabel(bitmap)}finally{bitmap.close()}
     if(!hint||store.get(mesh)!==subject)return;
     // An explicit, conflicting file name should be resolved by the photographer.
     if(subject.auto.source==='文件名'&&subject.auto.id!==hint.id&&subject.auto.id!=='bottle'){
       subject.auto={...subject.auto,evidence:'文件名与包装文字不一致，包装可能是'+hint.label+'。请手动选定品类。'}
     }else subject.auto=hint;
     if(!subject.manual)subject.current=subject.auto
   }catch{/* Windows language packs, an original photo and readable lettering are optional. */}
   finally{
     subject.scanning=false;
     if(store.get(mesh)===subject)callback(subject)
   }
 }
 function select(el,subject,fn){
   if(!el.options.length){
     for(const c of [{id:'',label:'恢复自动识别'},...LSRecognition.categories])el.add(new Option(c.label,c.id))
   }
   const p=subject.current;
   el.value=subject.manual;
   el.options[0].text=subject.manual?'恢复自动识别':p.label+(p.confidence==='已确认'?'':' · 待确认');
   el.title=p.source+' · '+p.evidence+' 点击更换品类。';
   el.dataset.kind=p.id;
   el.onchange=()=>fn(el.value)
 }
 // Decode intent separately from recognition. Only user text can change preferences.
 function brief(raw){
   let q=String(raw||'').normalize('NFKC').trim().replace(/[、；。;]+/g,',');
   const auto=/恢复自动识别|重新识别|自动判断品类/.test(q);
   const id=auto?'':LSRecognition.parse(q);
   // Keep the request after a category statement, even without punctuation.
   if(id)q=q.split(',').map(part=>part.replace(/(.+?)(希望|我想|想要|想做|帮我|做成|拍成|换成|改成|搭配|拍一|来一|做一|用冷|用暖|拍冷|拍暖|拍竖|拍横|拍主图|拍海报|主图|海报)(.*)$/,(all,who,verb,rest)=>LSRecognition.parse(who)?who+','+verb+rest:all)).join(',');
   const question=/(?:是什么|哪一类|识别.{0,5}(?:商品|产品|品类)|认出来|什么商品|什么产品|什么品类|为什么推荐|为啥推荐|适合什么|怎么拍好|什么风格适合)/.test(q)&&!auto;
   if(id!=null||auto){
     q=q.split(',').filter(t=>!/^(?:这|它|那|我)?(?:个|款|瓶|件)?(?:产品|商品)?(?:并非|不是)/.test(t)&&
       !/恢复自动识别|重新识别|自动判断品类/.test(t)&&!LSRecognition.parse(t)).join(',');
   }
   q=q.replace(/([左右])(?:侧|边|面)?(?:给我|帮我)?留(?:点|个|出|一些|一块)?(?:位置放|地方放)?(?:文字|文案|字|标题|空间)/g,'$1侧留白')
     .replace(/(?:再|稍微|更)?冷一(?:点|些)|(?:换|改|转)成?冷色系/g,'冷调')
     .replace(/(?:再|稍微|更)?暖一(?:点|些)|(?:换|改|转)成?暖色系/g,'暖调')
     .replace(/(?:减少|减弱|压低|压一压|压一下)(?:一点)?(?:反光|高光)/g,'压高光')
     .replace(/(?:封面|广告)竖图/g,'竖版海报').replace(/(?:产品|主体|商品)(?:再)?大一点/g,'主体放大一点')
     .replace(/不要改变机位|不要改机位|角度不改|保留视角/g,'机位不动');
   const keepLight=/(?:保留|保持|别动|不改|不动|不调整|不要动)(?:之前|当前|原来)?的?(?:灯光|布光|光线|灯位)|(?:光线|灯光|布光|灯位)(?:不改|不要改|不动|不变|别动)|只(?:改变?|调整?|换)(?:角度|机位|构图|镜头|画幅)/.test(q);
   const changeSize=q.match(/(?:主体|商品|产品|瓶子)(?:再|稍微)?(放大|缩小|大|小)一(?:点|些)/);
   const rec=/重新推荐|推荐(?:一套|一个|方案|一下|风格|拍摄|合适)|试试推荐|帮我搭配|换一款方案|按推荐|来一套/.test(q);
   const why=/(?:为什么|为啥|依据|理由|怎么判断)/.test(q);
   return {id,q,question,why,keepLight,rec,changeSize:changeSize?(/大/.test(changeSize[1])?10:-10):0}
 }
 function summary(p,plan){
   return (p.confidence==='已确认'?'按'+p.label+'拍摄。':p.id==='other'?'品类待确认，先按外形试拍。':'初步判断为'+p.label+'，可改选。')+
     '建议「'+plan.title+'」。'+plan.story
 }
 root.LSSubject={make,choose,scan,refine,select,brief,summary,saved:mesh=>store.get(mesh)?.manual||''};
 if(typeof module==='object'&&module.exports)module.exports=root.LSSubject
})(globalThis);