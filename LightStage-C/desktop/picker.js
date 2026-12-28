// Review same-product proofs at a common resolution, without applying their settings.
(function(root){
'use strict';
const goals={balanced:'通用展示',hero:'电商主图',poster:'广告海报',label:'标签细节',detail:'局部特写'};
const intent={balanced:'兼顾主体大小、亮斑和轮廓。',hero:'优先看正面、主体大小和居中程度。',poster:'优先考虑文案空间和主体位置。',label:'比较局部细纹反差，字迹请放大核对。',detail:'允许局部裁切，检查细节和亮斑。'};
function goalFor(s,aspect=s?.aspect){
 if(s?.detail)return 'detail';
 if(Math.abs(s?.x||0)>.08||['9:16','16:9'].includes(aspect))return 'poster';
 return aspect==='1:1'?'hero':'balanced'
}
function request(text){
 const q=String(text||'').trim();
 if(/(?:挑|选)(?:一张|个|一个|一下)?(?:背景|模板|场景|灯光|机位|角度|布光|素材|风格)|(?:挑|选)(?:个|一个)?方案/.test(q))return false;
 if(!/(选片|挑片|挑图|选图|(?:挑|选)(?:主图|海报|特写|照片)|(?:选|挑)(?:出|一[个套张]|张|[两三几]张)|哪(?:一)?(?:张|套|个)(?:更|最|适合|比较|好|清|做|当|能|用|看|合适)|比较这[些几]|对比这[些几])/.test(q))return false;
 if(/(?:不要|不用|先不|别|取消|不想)(?:帮我)?[挑选]|框选|选中|选取|换成|调到|改成|改为|调低|调高|\d+\s*[°%]/.test(q))return false;
 if(/标签|瓶标|字标|印字|小字|文字|字迹|字最清|看清字/.test(q))return 'label';
 if(/主图|电商|商品页|白底|上架|正面/.test(q))return 'hero';
 if(/海报|横幅|留白|广告|文案|放字|留字/.test(q))return 'poster';
 if(/局部|特写|微距|细节/.test(q))return 'detail';
 return 'balanced'
}
const make=(tag,t)=>{const e=document.createElement(tag);if(t!=null)e.textContent=t;return e};
const markup=`
<div class="pkTop">
 <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" fill="none" stroke-linejoin="round"><rect x="2.5" y="5.5" width="13" height="16" rx="2"/><path d="M7 2.5h12a2 2 0 0 1 2 2v13m-15-4 2 2 4-5"/></svg>
 <h2 id="pkHeading">小光选片</h2><span id="pkContext"></span><div class="pkGrow"></div>
 <label for="pkGoal">拍摄用途</label><select id="pkGoal" disabled></select>
 <button type="button" id="pkClose" aria-label="关闭选片">×</button>
</div>
<div class="pkContent">
 <div class="pkWork">
  <div class="pkStage">
   <div class="pkFrame pkLeft"><div class="pkCaption"><b>A</b><span id="pkNameA">所选试片</span><small id="pkRoleA">已选</small></div><div class="pkView" id="pkViewA"></div></div>
   <div class="pkFrame pkRight"><div class="pkCaption"><b>B</b><span id="pkNameB">对照试片</span><button type="button" id="pkSwap" title="将对照图设为所选试片" disabled>选这张</button></div><div class="pkView" id="pkViewB"></div></div>
   <div class="pkWaiting" role="status"><strong id="pkWait">正在逐张试拍</strong><progress id="pkProgress"></progress></div>
  </div>
  <div id="pkStrip" role="group" aria-label="手选试片"></div>
 </div>
 <div class="pkPanel">
  <span class="pkKicker">小光的建议</span>
  <h3 id="pkVerdict" aria-live="polite">正在对比试片…</h3>
  <p id="pkWhy"></p>
  <button type="button" id="pkBest" hidden>回到推荐</button>
  <div class="pkReport"><div class="pkReportHead"><strong>实测对比</strong><span>A</span><span>B</span></div><div id="pkMetrics"></div></div>
  <div class="pkTip"><b id="pkTipTitle">所选试片</b><p id="pkTip"></p></div>
 </div>
</div>
<div class="pkFoot"><span id="pkStatus" role="status"></span><button type="button" id="pkCancel">取消</button><button type="button" id="pkUse" disabled>查看所选</button></div>`;
const names={size:'主体占比',shift:'中心偏移',front:'正面夹角',space:'侧边留白',edge:'弱轮廓',glare:'最大亮斑',label:'细纹反差'};
const fields={
 balanced:['size','edge','glare','label'],hero:['size','shift','front','glare'],
 poster:['space','size','edge','glare'],label:['label','front','glare','size'],detail:['size','glare','edge','label']
};
function metrics(frame){
 const m=frame?.stats,box=m?.bounds;
 if(!m?.valid||!box)return {};
 const {left,right,top,bottom}=box;
 const pct=x=>Math.round(100*x+1e-8)+'%';
 const reading=(id,unit)=>{
   const v=frame.items.find(x=>x.id===id)?.value;
   return Number.isFinite(v)?v+unit:'待核对'
 };
 const width=right-left,height=bottom-top;
 return {
   size:(width>height?'宽 ':'高 ')+pct(Math.max(width,height)),
   shift:pct(Math.max(Math.abs(left+right-1),Math.abs(top+bottom-1))/2),
   front:Number.isFinite(frame.state.view)?Math.round(Math.abs(((frame.state.view+540)%360)-180))+'°':'待核对',
   space:(Math.abs(left+right-1)<.01?'两侧 ':left>1-right?'左 ':'右 ')+pct(Math.max(left,1-right)),
   edge:reading('background','%'),glare:reading('glare','%'),label:reading('label','/255')
 }
}
const wait=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
function open(api){
 const {entries,chosen=0}=api;
 if(!entries?.length||document.getElementById('pickRoom'))return;
 const d=make('dialog');d.id='pickRoom';d.innerHTML=markup;d.setAttribute('aria-labelledby','pkHeading');
 const q=s=>d.querySelector(s),el=s=>q('#pk'+s);
 const goal=el('Goal'),strip=el('Strip'),progress=el('Progress'),use=el('Use');
 for(const [id,title] of Object.entries(goals))goal.add(new Option(title,id));
 goal.value=Object.hasOwn(goals,api.goal)?api.goal:'balanced';
 const records=entries.map(({title,state},index)=>({title,index,state}));
 let selected=chosen,reference=-1,ranked=null,manual=false,dead=false;
 const valid=()=>!dead&&d.open&&api.valid();
 function close(){
   dead=true;if(d.open)d.close();d.remove()
 }
 function fail(text){
   d.dataset.status='error';q('.pkWaiting').hidden=false;el('Wait').textContent=text;
   progress.hidden=true;el('Verdict').textContent='请重新打开选片';
   el('Status').textContent='没有修改原方案。';goal.disabled=true;use.disabled=true;el('Swap').disabled=true;
   for(const b of strip.children)b.disabled=true;el('Best').hidden=true
 }
 const isReady=i=>!!records[i]?.cv;
 const alternates=()=>ranked.rows.map(t=>t.index).filter(i=>i!==selected&&isReady(i));
 const row=i=>ranked.rows.find(t=>t.index===i);
 function show(){
   if(!ranked||!isReady(selected))return;
   const {best,reason}=ranked;
   if(reference===selected||!isReady(reference))reference=alternates()[0]??-1;
   const a=records[selected],b=records[reference],bestRow=row(best);
   d.dataset.chosen=String(selected);d.dataset.best=best==null?'':String(best);
   d.dataset.goal=goal.value;d.dataset.single=String(!b);
   el('ViewA').replaceChildren(a.cv);el('NameA').textContent=a.title;
   el('RoleA').textContent=selected===best?'小光推荐':selected===chosen?'原选择':'手动选择';
   if(b){el('ViewB').replaceChildren(b.cv);el('NameB').textContent=b.title}
   el('Swap').disabled=!b;
   el('Best').hidden=best==null||best===selected;
   el('Verdict').textContent=reason;
   el('Why').textContent=bestRow?.why||intent[goal.value];
   const left=metrics(a),right=metrics(b);
   el('Metrics').replaceChildren(...fields[goal.value].map(key=>{
     const line=make('div');line.append(make('span',names[key]),make('b',left[key]||'—'),make('span',right[key]||'—'));return line
   }));
   const info=row(selected);
   el('TipTitle').textContent='A · '+a.title;
   el('Tip').textContent=[selected!==best?info?.why:'',info?.note].filter(Boolean).join('')||intent[goal.value];
   for(const [i,t] of [...strip.children].entries()){
     t.setAttribute('aria-pressed',String(i===selected));
     t.dataset.badge=i===best?'推荐':i===reference?'对照':i===chosen?'原选':'';
     t.title=records[i].title+' · '+(row(i)?.why||'试片不可用');
     t.disabled=!isReady(i)
   }
   const missing=records.filter(r=>!r.cv).length;
   el('Status').textContent=(missing?missing+' 张未能渲染。':'')+api.hint;
   use.disabled=false;q('.pkPanel').scrollTop=0
 }
 function choose(i){
   if(d.dataset.status!=='ready'||!isReady(i))return;
   manual=true;
   if(i!==selected){
     reference=i===reference?selected:ranked.best!=null&&ranked.best!==i?ranked.best:selected;
     selected=i
   }
   show()
 }
 function rank(){
   ranked=LSSelection.rank(records,goal.value);
   if(!manual)selected=ranked.best??(isReady(chosen)?chosen:records.find(t=>t.cv).index);
   reference=ranked.best!=null&&selected!==ranked.best?ranked.best:
     !manual&&chosen!==selected&&isReady(chosen)?chosen:alternates()[0]??-1;
   show()
 }
 el('Swap').onclick=()=>choose(reference);
 el('Best').onclick=()=>{manual=false;rank()};
 el('Cancel').onclick=el('Close').onclick=close;
 d.oncancel=e=>{e.preventDefault();close()};
 d.onkeydown=e=>{
   e.stopPropagation();
   if(e.target===goal||e.altKey||e.metaKey||e.ctrlKey||!['ArrowLeft','ArrowRight'].includes(e.key)||d.dataset.status!=='ready')return;
   e.preventDefault();const options=records.filter(t=>t.cv).map(t=>t.index);
   const i=options[(options.indexOf(selected)+(e.key==='ArrowLeft'?-1:1)+options.length)%options.length];
   choose(i);strip.children[i].focus()
 };
 goal.onchange=()=>{if(d.dataset.status==='ready')rank()};
 use.onclick=()=>{
   if(!ranked||use.disabled)return;
   if(!valid()){fail('试片已变化，请关闭后重新选片。');return}
   try{api.apply(selected,ranked.best);close()}catch(e){fail(e.message||'选择未能生效。')}
 };
 el('Context').textContent=api.context;
 el('Status').textContent='用相同长边检查每张试片 · 素材留在本机';
 el('Use').textContent=api.useLabel;
 progress.max=records.length;progress.value=0;
 strip.style.setProperty('--pkCount',records.length);
 for(const r of records){
   const t=make('button');t.type='button';t.disabled=true;t.dataset.pick=r.index;
   t.append(make('canvas'),make('span',r.title));t.onclick=()=>choose(r.index);strip.append(t)
 }
 d.dataset.status='loading';
 d.addEventListener('close',()=>{dead=true;d.remove()},{once:true});
 document.body.append(d);d.showModal();
 (async()=>{
   await LSBackdrops.ready;
   // Yield between proofs so a close cancels all remaining renders.
   for(const [i,entry] of entries.entries()){
     el('Wait').textContent='正在比较试片　'+(i+1)+' / '+entries.length;
     await wait();
     if(dead||!d.open)return;
     if(!valid()){fail('画面已更新，请重新选片。');return}
     try{
       const cv=make('canvas'),k=480/Math.max(entry.width,entry.height);
       const width=cv.width=Math.max(1,Math.round(entry.width*k)),height=cv.height=Math.max(1,Math.round(entry.height*k));
       cv.setAttribute('aria-label',entry.title);
       const ctx=cv.getContext('2d',{willReadFrequently:true});
       const mask=await entry.proof(cv);
       if(dead||!d.open)return;
       const rgba=ctx.getImageData(0,0,width,height).data;
       const thumb=strip.children[i].firstChild;
       thumb.width=Math.round(width*.38);thumb.height=Math.round(height*.38);
       thumb.getContext('2d').drawImage(cv,0,0,thumb.width,thumb.height);
       // Measurements are independent of the comparison goal. Keep the small
       // observations, never a second full copy of every frame's pixel buffer.
       const input={width,height,mask,rgba,state:entry.state,goal:'balanced'};
       const insight=LSInsight.analyze(input);
       Object.assign(records[i],{cv,stats:insight.stats,items:LSCritique.review(input,insight).items})
     }catch(e){
       console.warn('LightStage proof',e);strip.children[i].lastChild.textContent='试片不可用'
     }
     progress.value=i+1
   }
   if(!valid()){fail('试片已过期，请重新选片。');return}
   if(!records.some(t=>t.cv)){fail('无法渲染试片，请先检查商品和背景。');return}
   q('.pkWaiting').hidden=true;goal.disabled=false;
   rank();d.dataset.status='ready'
 })().catch(e=>{if(!dead)fail(e.message||'暂时无法比较，请稍后重试。')});
 return d
}
root.LSPicker={open,request,goalFor,metrics};
if(typeof module==='object'&&module.exports)module.exports=root.LSPicker
})(globalThis);
