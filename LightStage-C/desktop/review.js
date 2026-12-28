// The two renderers and the delivery room share this proofing session.
// One baseline, one changed setting at a time, and an explicit commit.
(function(root){
'use strict';
const categories={glare:'反光',label:'标签细节',background:'背景分离',balance:'视觉重心'};
const names={power:'主光',fill:'补光',rim:'轮廓光',zoom:'缩放',view:'转角',pitch:'俯仰',x:'水平',y:'垂直'};
const lamps=['power','fill','rim'];
const measure=(k,v)=>k==='view'||k==='pitch'?Math.round(k==='view'&&v>180?v-360:v)+'°':
  (k==='x'||k==='y'?Math.round(v*100):Math.round(v))+'%';
function change(a,b){
 return Object.keys(names).filter(k=>Number.isFinite(a[k])&&Number.isFinite(b[k])&&measure(k,a[k])!==measure(k,b[k]))
   .map(k=>names[k]+' '+measure(k,a[k])+' → '+measure(k,b[k])).join(' · ')
}
function patches(item,state,region,goal){
 const out=[];
 for(const patch of item.patches||[]){
   if(!patch||!Object.keys(patch).length)continue;
   if(Object.keys(patch).some(k=>!Object.hasOwn(names,k)||!Number.isFinite(patch[k])||
     (lamps.includes(k)?state.lightsLocked:state.locked||region||state.detail||goal==='detail')))continue;
   if(!change(state,{...state,...patch}))continue;
   if(!out.some(p=>JSON.stringify(p)===JSON.stringify(patch)))out.push(patch)
 }
 return out.slice(0,3)
}
// Reject missing evidence and new risks. Costs only compare the same issue
// across two real, identically sized renders. They are not a quality score.
function gain(before,after,id){
 if(!before?.valid||!after?.valid)return 0;
 let improvement=0;
 for(const old of before.items){
   const next=after.items.find(x=>x.id===old.id);
   if(!next||next.level===2&&old.level!==2)return 0;
   if(old.id===id){
     if(!old.level||next.level==null||next.level>old.level)return 0;
     improvement=old.cost-next.cost;
     if(next.level<old.level)improvement+=4
   }else if(old.level!=null){
     if(next.level==null&&(old.level>0||old.id==='label'||old.id==='glare'))return 0;
     if(next.level>old.level||next.cost-old.cost>17)return 0
   }
 }
 return improvement>=2?improvement:0
}
const clamp=x=>Math.min(1,Math.max(0,x));
const percent=x=>Math.round(x*100)+'%';
const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
const markup=`
 <div class="rvTop">
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3m8 0h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 6c.8 4.3 1.7 5.2 6 6-4.3.8-5.2 1.7-6 6-.8-4.3-1.7-5.2-6-6 4.3-.8 5.2-1.7 6-6Z"/></svg>
   <h2 id="rvTitle">小光 · 成片点评</h2><span id="rvContext"></span>
   <button type="button" aria-label="关闭点评，保留原图" id="rvClose">×</button>
 </div>
 <div class="rvBody">
  <div class="rvWorkspace">
   <div class="rvMeta"><b id="rvPhase">原方案</b><span id="rvSize"></span><div class="rvSpacer"></div>
    <button type="button" id="rvReset" hidden>清除选区</button>
    <button type="button" id="rvRegion" aria-pressed="false" disabled>框选标签</button></div>
   <div class="rvStage">
    <div id="rvPhoto" hidden>
      <canvas id="rvSource" aria-label="当前方案试片"></canvas>
      <canvas id="rvAfter" aria-label="调整后试片" hidden></canvas>
      <div class="rvRegionBox" hidden></div><div class="rvMark" hidden></div><div class="rvTarget" hidden></div>
      <div id="rvWipe" hidden><span>‹　›</span></div>
    </div>
    <span id="rvWait" role="status">正在渲染当前画面…</span>
   </div>
   <div class="rvFootnote" id="rvHint">本机分析 · 仅检查当前试片</div>
   <div class="rvCompare" hidden><button type="button" id="rvFullAfter">试片</button><input id="rvSlide" aria-label="拖动对比，向右显示更多试片" type="range" min="0" max="100" value="50"><button type="button" id="rvFullSource">原方案</button></div>
  </div>
  <div class="rvPanel">
   <div class="rvHeading"><strong>画面检查</strong><span id="rvSummary"></span></div>
   <div class="rvItems" role="group" aria-label="选择要检查的项目"></div>
   <div class="rvNote"><div id="rvFocus"></div><p id="rvAdvice"></p><p id="rvDelta"></p></div>
  </div>
 </div>
 <div class="rvBottom"><span id="rvMessage" role="status" aria-live="polite"></span>
  <button type="button" id="rvCancel">保留原方案</button>
  <button type="button" id="rvTry" disabled>试拍优化</button>
  <button type="button" id="rvApply" hidden>采用试片</button>
 </div>`;
function open(api){
 if(document.getElementById('xgReview'))return;
 const d=document.createElement('dialog');
 d.id='xgReview';d.setAttribute('aria-labelledby','rvTitle');d.innerHTML=markup;
 const q=s=>d.querySelector(s),el=id=>q('#rv'+id);
 const src=el('Source'),after=el('After'),photo=el('Photo'),box=q('.rvRegionBox');
 const base=JSON.parse(JSON.stringify(api.scene)),state=api.values(base),goal=api.goal||'balanced';
 const factor=600/Math.max(api.width,api.height),width=Math.max(1,Math.round(api.width*factor)),height=Math.max(1,Math.round(api.height*factor));
 const buttons=new Map();
 let original,region=null,selected=api.focus,trial=null,selecting=false,drag=null,epoch=0;
 const current=()=>original.items.find(v=>v.id===selected);
 const picks=()=>patches(current(),state,region,goal);
 const status=value=>{d.dataset.status=value};
 const live=()=>d.open&&api.valid();
 const message=text=>{el('Message').textContent=text};
 function finish(){
   epoch++;if(d.open)d.close();d.remove()
 }
 function error(e){
   if(!d.open)return;
   status('error');message(e.message||'无法完成点评，请重试。');
   el('Wait').hidden=true;
   for(const b of [el('Try'),el('Apply'),el('Region'),el('Reset'),...buttons.values()])b.disabled=true
 }
 function fit(){
   const stage=q('.rvStage'),k=Math.min(stage.clientWidth/width,stage.clientHeight/height);
   photo.style.width=Math.floor(width*k)+'px';photo.style.height=Math.floor(height*k)+'px'
 }
 function rect(node,r){
   node.hidden=!r;
   if(r)Object.assign(node.style,{left:r.left*100+'%',top:r.top*100+'%',width:(r.right-r.left)*100+'%',height:(r.bottom-r.top)*100+'%'})
 }
 function highlight(){
   const item=current(),show=!trial&&!selecting;
   rect(q('.rvMark'),show&&!region&&item.area);
   const dot=q('.rvTarget');dot.hidden=!(show&&item.center);
   if(!dot.hidden){dot.style.left=percent(item.center.x);dot.style.top=percent(item.center.y)}
   rect(box,region);
   el('Hint').textContent=selecting?'在原方案上按住拖动，框住要核对的文字':region?'金框内为自选区域 · 试拍保持机位不变':
     item.center?'十字标记为估算重心 · 不会出现在成片中':
     item.area?(selected==='label'?'虚线框为估测区域 · 可手动框选标签':'虚线框标出最大连片近白区'):
     '本机试片分析 · 导出前请放大核对细节'
 }
 function options(){
   const busy=['checking','trying'].includes(d.dataset.status);
   for(const b of buttons.values())b.disabled=busy;
   el('Region').disabled=!!trial||busy;
   el('Reset').hidden=!region||!!trial||selecting;
   el('Reset').disabled=busy;
   el('Region').setAttribute('aria-pressed',String(selecting));
   el('Region').textContent=selecting?'取消框选':region?'重新框选':'框选标签';
   photo.classList.toggle('rvSelect',selecting);
   el('Try').hidden=!!trial;el('Apply').hidden=!trial;
   el('Try').disabled=busy||selecting||!picks().length;
   el('Try').textContent=busy?'正在试拍…':picks().length?'试拍优化':'暂无可试调项'
 }
 function itemButton(id){
   const button=document.createElement('button');
   button.className='rvItem';button.type='button';button.dataset.id=id;
   button.innerHTML='<span><i></i><strong></strong><em></em></span><small></small>';
   button.querySelector('strong').textContent=categories[id];
   button.onclick=()=>{
     if(selected===id&&!trial&&!selecting)return;
     selected=id;selecting=false;drag=null;reset()
   };
   q('.rvItems').append(button);buttons.set(id,button);return button
 }
 function update(){
   for(const item of original.items){
     const b=buttons.get(item.id)||itemButton(item.id);
     b.dataset.level=item.level??'unknown';b.setAttribute('aria-pressed',String(selected===item.id));
     b.querySelector('em').textContent=item.title;b.querySelector('small').textContent=item.evidence
   }
   const n=original.items.filter(t=>t.level>0).length,maybe=original.items.filter(t=>t.level==null).length;
   el('Summary').textContent=[n?n+' 项建议':'无明显问题',maybe?maybe+' 项待核对':''].filter(Boolean).join(' · ');
   el('Focus').textContent=categories[selected]+'建议';
   el('Advice').textContent=current().advice;
   el('Delta').textContent='';
   highlight();options()
 }
 function reset(note){
   trial=null;status('ready');
   after.hidden=true;el('Wipe').hidden=true;q('.rvCompare').hidden=true;
   el('Hint').hidden=false;el('Phase').textContent='原方案';update();
   const locked=current().level>0&&!picks().length&&(state.locked||region||state.lightsLocked);
   message(note||(selecting?'框选时只检查原图。':locked?'已保留选区或锁定项，暂时没有可用调整。':
     picks().length?'先试拍，再决定是否采用。':'选择其他检查项，或框选标签核对细节。'))
 }
 function analyze(input){
   const insight=LSInsight.analyze(input);
   return {...LSCritique.review(input,insight),stats:insight.stats,input}
 }
 async function render(cv,scene){
   cv.width=width;cv.height=height;
   const ctx=cv.getContext('2d',{willReadFrequently:true});
   const mask=await api.proof(cv,scene);
   const rgba=ctx.getImageData(0,0,width,height).data;
   return analyze({width,height,mask,rgba,state:api.values(scene),goal,region})
 }
 function setRegion(r){
   region=r;selecting=false;drag=null;selected='label';
   original=analyze({...original.input,region});reset()
 }
 function point(e){
   const r=photo.getBoundingClientRect();
   return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)}
 }
 function area(a,b){
   return {left:Math.min(a.x,b.x),right:Math.max(a.x,b.x),top:Math.min(a.y,b.y),bottom:Math.max(a.y,b.y)}
 }
 function split(v){
   el('Slide').value=v;const k=+el('Slide').value;
   after.style.clipPath='inset(0 '+(100-k)+'% 0 0)';
   el('Wipe').style.left=k+'%';el('Wipe').hidden=k===0||k===100
 }
 photo.onpointerdown=e=>{
   if(e.button!==0||drag||(!trial&&!selecting))return;
   e.preventDefault();drag={...point(e),id:e.pointerId};
   if(e.isTrusted)photo.setPointerCapture(e.pointerId);
   if(trial)split(drag.x*100);else box.hidden=true
 };
 photo.onpointermove=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   if(trial)split(point(e).x*100);else rect(box,area(drag,point(e)))
 };
 photo.onpointerup=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const r=area(drag,point(e));drag=null;
   if(trial){split(point(e).x*100);return}
   if((r.right-r.left)*width<14||(r.bottom-r.top)*height<10){
     rect(box,region);message('选区太小，请拖出稍大的矩形。');return
   }
   setRegion(r)
 };
 photo.onpointercancel=photo.onlostpointercapture=()=>{if(drag){drag=null;rect(box,region)}};
 el('Region').onclick=()=>{selecting=!selecting;selected='label';reset()};
 el('Reset').onclick=()=>setRegion(null);
 el('Slide').oninput=e=>split(e.target.value);
 el('FullSource').onclick=()=>split(0);el('FullAfter').onclick=()=>split(100);

 function compare(best){
   trial=best;status('compared');options();highlight();
   after.width=width;after.height=height;after.getContext('2d').drawImage(best.image,0,0);after.hidden=false;
   el('Hint').hidden=true;q('.rvCompare').hidden=false;split(50);
   el('Phase').textContent='左侧试片 · 右侧原方案';
   const a=current(),b=best.result.items.find(i=>i.id===selected);
   el('Focus').textContent=categories[selected]+' · 实测变化';
   el('Advice').textContent=selected==='balance'?b.evidence:
     a.metric+' '+a.value+a.unit+' → '+b.value+b.unit+'。'+b.advice;
   el('Delta').textContent=best.desc;
   message('拖动对比。选择检查项可返回原方案。')
 }
 async function attempt(){
   const choices=picks();
   if(!choices.length||trial||selecting||el('Try').disabled)return;
   const run=++epoch;
   status('trying');options();
   try{
     let best=null;
     for(const [i,patch] of choices.entries()){
       message('正在试拍 '+(i+1)+' / '+choices.length+' · '+categories[selected]);
       await nextFrame();
       if(epoch!==run||!d.open)return;
       if(!live())throw Error('画面已变化，请关闭后重新点评。');
       const next=api.prepare(base,patch),desc=change(state,api.values(next));
       if(!desc)continue;
       const image=document.createElement('canvas'),result=await render(image,next);
       if(epoch!==run||!d.open)return;
       const delta=gain(original,result,selected);
       if(delta>(best?.delta||0))best={image,result,next,desc,delta}
     }
     if(!live())throw Error('画面已变化，请关闭后重新点评。');
     if(best)compare(best);
     else{
       status('unchanged');options();
       el('Try').disabled=true;el('Try').textContent='保留当前设置';
       message('试拍没有明显改善，或会影响其他细节。原方案已保留。')
     }
   }catch(e){if(epoch===run)error(e)}
 }
 el('Try').onclick=attempt;
 el('Apply').onclick=()=>{
   if(!trial||d.dataset.status!=='compared')return;
   try{
     if(!live())throw Error('画面已变化，请关闭后重新点评。');
     api.apply(trial.next,trial.desc);finish()
   }catch(e){error(e)}
 };
 el('Cancel').onclick=el('Close').onclick=finish;
 d.oncancel=e=>{e.preventDefault();finish()};
 d.onkeydown=e=>{
   e.stopPropagation();
   if(e.key==='Escape'&&selecting){e.preventDefault();selecting=false;drag=null;reset()}
 };
 el('Context').textContent=api.title||'当前画面';
 el('Size').textContent=width+' × '+height+' 试片';
 if(api.applyLabel)el('Apply').textContent=api.applyLabel;
 status('checking');document.body.append(d);d.showModal();
 const resize=new ResizeObserver(fit);resize.observe(q('.rvStage'));
 d.addEventListener('close',()=>{resize.disconnect();d.remove()},{once:true});
 (async()=>{
   try{
     await nextFrame();
     if(!d.open)return;
     if(!live())throw Error('请等取景稳定后重新点评。');
     original=await render(src,base);
     if(!d.open)return;
     if(!live())throw Error('商品或取景已变化，请重新点评。');
     if(!original.valid)throw Error('可见商品像素不足，请先将商品移回画面。');
     el('Wait').hidden=true;photo.hidden=false;fit();
     const rank=i=>(i.level??-1)*10+(patches(i,state,region,goal).length?1:0);
     if(!current())selected=[...original.items].sort((a,b)=>rank(b)-rank(a))[0].id;
     reset()
   }catch(e){error(e)}
 })();
 return d
}
function request(q){
 if(!/(点评|审片|检查|分析|诊断|评价|评一下|看[看下]|怎么样|清楚吗|清晰吗|协调吗|严重吗|看得清|看得见|有问题吗|有什么问题|哪里不好|哪里可以改进)/.test(q))return false;
 if(/换成|改成|调到|转到|加点|降低|升高|调高|调低|\d+\s*[°%]/.test(q))return false;
 if(/标签|瓶标|小字|字迹|字标|文字/.test(q))return 'label';
 if(/反光|过曝|亮斑/.test(q))return 'glare';
 if(/背景|轮廓|分离/.test(q))return 'background';
 if(/重心|平衡/.test(q))return 'balance';
 return /成片|审片|画面打分|审美|点评一下|点评这张|(?:点评|评价|评一下).*(?:图|照片|画面|试片)|(?:照片|试片|画面|这张图).*(?:哪里不好|有什么问题|哪里可以改进)/.test(q)?'all':false
}
root.LSReview={open,gain,patches,request,change};
if(typeof module==='object'&&module.exports)module.exports=root.LSReview
})(globalThis);
