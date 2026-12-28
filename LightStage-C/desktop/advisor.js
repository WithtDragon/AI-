// LightStage desktop. One scoped live meter per workspace, never a change to the image pipeline.
(function(root){
'use strict';
const contexts=new WeakMap();
const makeCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const size=(canvas,edge)=>{
  const k=edge/Math.max(canvas.width,canvas.height,1);
  return [Math.max(1,Math.round(canvas.width*k)),Math.max(1,Math.round(canvas.height*k))]
};
const glyph=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true">'+path+'</svg>';
const icon=glyph('<path d="M10.5 3.5C9.5 10 8 11.5 2 12.5c6 1 7.5 2.5 8.5 9 1-6.5 2.5-8 8.5-9-6-1-7.5-2.5-8.5-9Z"/><path d="M19 2v6m-3-3h6"/>');
const category=['布光','角度','构图'];
const ids=['light','angle','frame'];
const markup='<div class="xgBar"><button type="button" class="xgToggle" title="收起或展开实时建议" aria-expanded="true">'+icon+'<b>小光</b><span>看图</span>'+glyph('<path d="m6 14 6-6 6 6"/>')+'</button>'+
 '<div class="xgTypes" role="group" aria-label="建议类型">'+category.map((name,i)=>'<button type="button" data-xg-tab="'+i+'"><i></i>'+name+'</button>').join('')+'</div>'+
 '<span class="xgInfo"></span><select class="xgGoal" title="选择拍摄目标" aria-label="拍摄目标"><option value="balanced">通用展示</option><option value="hero">电商主图</option><option value="poster">广告海报</option><option value="detail">局部特写</option></select>'+
 '<button type="button" class="xgReview" title="检查反光、标签细节、背景与重心" aria-label="成片点评">成片点评</button>'+
 '<button type="button" class="xgRefresh" aria-label="重新分析取景" title="重新分析取景">'+glyph('<path d="M3.5 10A8.5 8.5 0 1 1 5 17M3 4v6h6"/>')+'</button></div>'+
 '<div class="xgBody"><div class="xgCopy" role="status" aria-live="polite"><b></b><span></span></div>'+
 '<button type="button" class="xgTry" hidden></button>'+
 '<div class="xgDecision" hidden><button type="button" class="xgOrigin">按住看原图</button><button type="button" class="xgReject">取消</button><button type="button" class="xgKeep">采用</button></div></div>';
function pixels(canvas,width,height){
 const thumb=makeCanvas(width,height).getContext('2d',{willReadFrequently:true});
 thumb.drawImage(canvas,0,0,width,height);
 return thumb.getImageData(0,0,width,height).data
}
// A lighting trial keeps the lens fixed. Use exactly the same mask and
// downsampling for both readings. Report the observed change, not a prediction.
function proofReading(source,layer,next,card){
 if(card.id!=='light')return '';
 const {input,result}=source;
 if(['view','pitch','zoom','x','y'].some(k=>input.state[k]!==next[k]))return '';
 const rgba=pixels(layer,input.width,input.height);
 const a=result.stats,b=LSInsight.analyze({...input,state:next,rgba}).stats;
 if(!b.valid)return '';
 const pct=v=>Math.round(1000*v)/10+'%';
 if(a.high>.04)return '近白 '+pct(a.high)+' → '+pct(b.high);
 if(card.patch.rim!=null&&a.weakEdge!=null&&b.weakEdge!=null)return '弱轮廓占比 '+pct(a.weakEdge)+' → '+pct(b.weakEdge);
 if(Math.abs(a.left-a.right)>55)return '两侧亮度差 '+Math.abs(a.left-a.right)+' → '+Math.abs(b.left-b.right);
 return '亮度中位数 '+a.median+' → '+b.median
}
function mount(api){
 const {host,canvas}=api;
 if(!host||!canvas||!canvas.closest('.dsPair')&&!host.querySelector('#looks'))return;
 contexts.get(host)?.destroy();
 const meter=document.createElement('div');
 meter.className='xgMeter';meter.setAttribute('role','region');meter.setAttribute('aria-label','小光实时摄影建议');
 meter.innerHTML=markup;
 const pair=canvas.closest('.dsPair');
 if(pair){pair.classList.add('xgHost');pair.append(meter)}
 else host.querySelector('#looks').before(meter);
 const q=key=>meter.querySelector('.xg'+key);
 const goal=q('Goal'),info=q('Info'),attempt=q('Try'),choice=q('Decision'),toggle=q('Toggle');
 const buttons=[...meter.querySelectorAll('[data-xg-tab]')],title=q('Copy').firstElementChild,reason=q('Copy').lastElementChild;
 if(!api.draft && document.getElementById('studioCoach')){
   const idea=document.createElement('button');
   idea.className='xgRecipe';idea.type='button';idea.id='sampleRecipe';
   idea.textContent='香水 · 黑金奢华 ↗';idea.title='查看适合当前商品的方案，告诉小光你的要求';
   idea.onclick=()=>document.getElementById('studioCoach').click();
   q('Info').before(idea)
 }
 const controller=new AbortController();
 function on(el,event,listener,opts={}){el.addEventListener(event,listener,{...opts,signal:controller.signal})}
 let selected=-1,manual=false,paused=false,revision=0,current=null,trial=null,timeout=0,closed=false;
 function visible(){return !closed&&canvas.isConnected&&canvas.offsetWidth>1&&canvas.offsetHeight>1&&
    pair?.dataset.view!=='set'&&!document.hidden&&!paused}
 function hash(){return JSON.stringify(api.read())}
 const stale=()=>!current||hash()!==current.key;
 function label(a,b){title.textContent=a;reason.textContent=b;reason.title=b}
 function clearResult(){
   current=null;attempt.hidden=true;info.textContent='';
   for(const b of buttons){b.removeAttribute('data-level');b.setAttribute('aria-pressed','false')}
 }
 function stop(){
   if(trial){trial.layer?.remove();trial=null;canvas.classList.remove('xgBehind')}
   q('Origin').setAttribute('aria-pressed','false');
   choice.hidden=true;goal.disabled=false;buttons.forEach(b=>b.disabled=false);delete meter.dataset.trial
 }
 function pending(){
   stop();clearResult();meter.dataset.status='pending';label('正在看图','操作结束后，会根据相机画面更新建议。')
 }
 function select(i){
   selected=i;
   if(!current)return;
   const {cards,stats}=current.result,card=cards[i];
   for(const [k,b] of buttons.entries()){
     b.setAttribute('aria-pressed',String(k===i));
     b.dataset.level=cards[k].locked?'lock':String(cards[k].severity);
     b.title=cards[k].title+' · '+cards[k].reason
   }
   label(card.title,card.reason);
   info.textContent=stats.valid?'主体'+(stats.bounds.bottom-stats.bounds.top>=stats.bounds.right-stats.bounds.left?'高':'宽')+'占 '+Math.round(stats.occupancy*100)+'%':'';
   attempt.hidden=!card.patch;attempt.textContent=card.action||'试调';attempt.title='先对比，采用后才修改工作台';
   meter.dataset.category=card.id;meter.dataset.status=stats.valid?'ready':'empty'
 }
 function choose(){
   if(!current)return;
   const {cards}=current.result;
   let best=goal.value==='poster'?2:0;
   const rank=card=>card.severity*10+(card.patch?2:0)-(card.locked?1:0);
   for(let i=0;i<cards.length;i++)if(rank(cards[i])>rank(cards[best]))best=i;
   select(manual&&selected>=0?selected:best)
 }
 function fail(msg){
   stop();clearResult();meter.dataset.status='unavailable';
   label('等待取景',msg||'暂时读不到商品轮廓。请等待画面稳定后再刷新。')
 }
 function schedule(delay=440,force=false){
   if(closed||paused)return;
   if(!force&&current&&!stale()&&!api.blocked())return;
   if(current&&stale())manual=false;
   clearTimeout(timeout);const token=++revision;
   if(current||meter.dataset.status!=='pending')pending();
   if(!visible())return;
   const run=()=>{
     if(token!==revision||!visible())return;
     if(api.blocked()){fail('完成当前试调或对比后，再查看新建议。');return}
     if(document.querySelector('dialog[open]')||!api.ready()){
         timeout=setTimeout(run,450);return
     }
     try{
       const scene=api.read(),key=JSON.stringify(scene),state=api.values(scene);
       const [width,height]=size(canvas,176),mask=api.mask(scene,width,height);
       const rgba=pixels(canvas,width,height);
       const input={state,width,height,rgba,mask,goal:goal.value};
       const result=LSInsight.analyze(input);
       if(token!==revision)return;
       if(key!==hash()){schedule(330,true);return}
       current={key,scene,result,input};choose()
     }catch(e){console.warn('LightStage meter',e);fail()}
   };
   timeout=setTimeout(run,delay)
 }
 function revert(){
   ++revision;stop();
   if(stale())schedule(150,true);else select(selected)
 }
 const describe=(state,next)=>{
   const map={power:'主光',fill:'补光',rim:'轮廓光',zoom:'缩放',view:'转角',pitch:'俯仰',x:'水平',y:'垂直'};
   const fmt=(key,v)=>key==='view'||key==='pitch'?Math.round(key==='view'&&v>180?v-360:v)+'°':key==='x'||key==='y'?Math.round(100*v)+'%':Math.round(v)+'%';
   return Object.keys(map).filter(k=>state[k]!=null&&next[k]!=null&&fmt(k,state[k])!==fmt(k,next[k])).map(k=>map[k]+' '+fmt(k,state[k])+' → '+fmt(k,next[k])).join(' · ')
 };
 async function preview(){
   if(!visible()||stale()||api.blocked()){schedule(60,true);return}
   const card=current.result.cards[selected];
   if(!card?.patch||trial)return;
   const source=current,token=++revision;
   try{
     const next=api.prepare(source.scene,card.patch);
     const summary=describe(source.input.state,api.values(next));
     if(!summary){label('已到可调边界','为保护当前取景，暂时保留原设置。');attempt.hidden=true;return}
     const layer=makeCanvas(...size(canvas,700));
     trial={next,layer,summary};meter.dataset.trial='rendering';
     goal.disabled=true;buttons.forEach(b=>b.disabled=true);attempt.hidden=true;
     label('正在试拍',summary);
     await api.paint(layer,next);
     if(token!==revision||closed)return;
     if(stale()||!visible()||api.blocked()){revert();return}
     const reading=proofReading(source,layer,api.values(next),card);
     layer.className='xgProof';layer.setAttribute('aria-hidden','true');
     canvas.after(layer);canvas.classList.add('xgBehind');choice.hidden=false;meter.dataset.trial='ready';
     label('仅预览',[summary,reading].filter(Boolean).join(' · '));
   }catch(e){
     if(token!==revision)return;
     stop();label('试调未应用',e.message||'请稍后重试。');attempt.hidden=false
   }
 }
 function commit(){
   if(!trial||meter.dataset.trial!=='ready')return;
   if(stale()||api.blocked()){revert();return}
   const {next,summary}=trial;
   ++revision;stop();
   try{
     api.apply(next,summary);
     manual=false;schedule(520,true);
   }catch(e){fail(e.message||'未能应用试调，请稍后刷新。')}
 }
 function inspect(focus,reply){
   if(paused)fold(false);
   if(trial)revert();
   if(api.blocked()||!visible()||!canvas.width||!canvas.height){
     const msg=api.blocked()?'先完成试调或对比，再点评成片。':'请等相机画面稳定后再点评。';
     if(reply)reply(msg);else label('等待取景',msg);
     schedule(80,true);return
   }
   // Live analysis is debounced. The user's click can arrive after a drag
   // but before the meter has caught up. Render from the current scene.
   const scene=api.read(),key=JSON.stringify(scene);
   const [width,height]=api.draft?scene.aspect.split(':').map(Number):[scene.width,scene.height];
   const dialog=LSReview.open({
     scene,values:api.values,prepare:api.prepare,proof:api.proof,
     width,height,goal:goal.value,focus,
     title:'工作台 · '+goal.selectedOptions[0].textContent,
     valid:()=>!closed&&canvas.isConnected&&!api.blocked()&&hash()===key,
     apply(next,summary){
       api.apply(next,summary);manual=false;schedule(520,true)
     }
   });
   if(dialog&&reply)reply('已打开当前画面的点评。选一项试拍，再拖动分界线比较。')
 }
 q('Review').onclick=()=>inspect();
 function fold(value){
   if(paused===value)return;
   paused=value;meter.dataset.folded=String(value);toggle.setAttribute('aria-expanded',String(!value));
   if(paused){++revision;clearTimeout(timeout);stop();clearResult();info.textContent='已暂停 · 点小光继续';meter.dataset.status='paused'}
   else schedule(60,true)
 }
 toggle.onclick=()=>fold(!paused);
 q('Refresh').onclick=()=>{manual=false;schedule(40,true)};
 buttons.forEach((b,i)=>b.onclick=()=>{manual=true;select(i)});
 goal.onchange=()=>{
   manual=false;
   if(stale()){schedule(50,true);return}
   current.input.goal=goal.value;current.result=LSInsight.analyze(current.input);choose()
 };
 attempt.onclick=preview;q('Reject').onclick=revert;q('Keep').onclick=commit;
 const original=q('Origin');
 function compare(on){if(trial?.layer){trial.layer.style.opacity=on?'0':'1';canvas.classList.toggle('xgBehind',!on);original.setAttribute('aria-pressed',String(on))}}
 on(original,'pointerdown',e=>{if(e.button!==0)return;if(e.isTrusted)original.setPointerCapture(e.pointerId);compare(true)});
 for(const event of ['pointerup','pointercancel','lostpointercapture','blur','keyup'])on(original,event,()=>compare(false));
 on(original,'keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();compare(true)}});
 on(window,'blur',()=>compare(false));
 on(document,'keydown',e=>{
   if(!trial)return;
   if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();revert()}
   else if(!meter.contains(e.target)&&!['Shift','Control','Alt','Tab'].includes(e.key))revert()
 },{capture:true});
 const outside=e=>{if(trial&&!meter.contains(e.target))revert()};
 on(document,'pointerdown',outside,{capture:true});
 on(document,'wheel',outside,{capture:true,passive:true});
 on(canvas,'refined',()=>schedule(290));
 on(canvas,'ls-motion',()=>schedule(530));
 on(document,'visibilitychange',()=>schedule(300,true));
 // The meter can wrap by one line when a small window is resized. A new
 // canvas size alone must not cause an endless analyse / relayout cycle.
 const observe=new ResizeObserver(()=>{if(!visible()){++revision;stop();clearResult()}else if(!current||stale())schedule(360)});observe.observe(canvas);
 const attr=new MutationObserver(()=>schedule(380,true));
 if(pair)attr.observe(pair,{attributes:true,attributeFilter:['data-view','data-enter']});
 if(api.draft)attr.observe(api.draft,{attributes:true,attributeFilter:['data-preview']});
 if(api.split)attr.observe(api.split,{attributes:true,attributeFilter:['hidden']});
 function ask(text,reply){
   const focus=LSReview.request(text);
   if(focus){inspect(focus,reply);return true}
   if(!/(?:看[看下]|检查|点评|诊断|分析|建议|怎么样|如何|怎样|怎么|合适吗|好不好|优化|有没有问题)/.test(text))return false;
   if(/\d+|调成|转到|帮我换|换成|推荐.*(?:风格|模板)|试试/.test(text))return false;
   if(!/画面|取景|构图|机位|角度|布光|灯光|曝光|高光|照片|商品|怎么拍|建议|点评/.test(text))return false;
   if(paused)fold(false);
   if(trial)revert();
   if(stale()){schedule(80,true);reply('等画面稳定后，请看取景器下方的小光建议。');return true}
   const key=/机位|角度/.test(text)?1:/构图|留白/.test(text)?2:/灯光|布光|曝光|高光/.test(text)?0:-1;
   if(key>=0){manual=true;select(key)}
   const cards=current.result.cards;
   reply((key<0?cards:[cards[key]]).map(c=>category[ids.indexOf(c.id)]+' · '+c.reason).join('\n'));return true
 }
 function destroy(){closed=true;++revision;stop();clearTimeout(timeout);controller.abort();observe.disconnect();attr.disconnect();meter.remove();pair?.classList.remove('xgHost');contexts.delete(host)}
 contexts.set(host,{destroy,ask});schedule(550,true);return destroy
}
function product({host,mesh,apply,blocked}){
 if(!host||!mesh)return;
 const canvas=host.querySelector('.mxMat canvas');
 return mount({host,canvas,draft:host.querySelector('.adSmart'),blocked,
   read:mesh.snapshot,values:s=>s,
   ready:()=>host.dataset.ready==='1'&&!mesh.getState?.()?.busy,
   // Replay and sample in the same task, even on non-preserved WebGL buffers.
   mask:(scene,w,h)=>mesh.meterMask(w,h),proof:(cv,state)=>mesh.reviewProof(cv,state),
   prepare:(s,patch)=>mesh.framed({...s,...patch},canvas.width,canvas.height),
   async paint(layer,next){
     const blob=await mesh.render(next,layer.width,layer.height);
     const image=await createImageBitmap(blob);
     try{layer.getContext('2d').drawImage(image,0,0)}finally{image.close()}
   },
   apply
 })
}
function sampleValues(s){
 const c=s.camera, [key,fill,rim]=s.lights,level=l=>l.on?l.power:0;
 return {sample:true,view:c.yaw,pitch:c.pitch,x:c.panX,y:c.panY,zoom:Math.round(c.zoom*100),
   detail:s.composition?.mode==='shot'&&s.composition.index===3,
   power:level(key),fill:level(fill),rim:level(rim),light:key.azimuth,elevation:key.elevation,
   locked:!!s.locked,lightsLocked:!!s.lightsLocked,look:s.background?.look||['dawn','ice','ivory','dawn','gold'][s.preset]}
}
function samplePatch(s,patch){
 const next=JSON.parse(JSON.stringify(s));
 if(!s.lightsLocked)for(const [i,key] of ['power','fill','rim'].entries()){
   if(!Number.isFinite(patch[key]))continue;
   const lamp=next.lights[i];lamp.power=Math.max(0,Math.min(150,patch[key]));
   if(lamp.power>0)lamp.on=true
 }
 if(!s.locked){
   let changed=false;
   for(const [key,target] of Object.entries({view:'yaw',pitch:'pitch',x:'panX',y:'panY',zoom:'zoom'})){
     if(!Number.isFinite(patch[key]))continue;
     changed=true;next.camera[target]=key==='zoom'?patch.zoom/100:patch[key]
   }
   if(changed){
     delete next.composition;
     if(LSFraming.constrain)next.camera=LSFraming.constrain(next,next.camera)
   }
 }
 return LSScene.read(next)
}
function sampleProof(thumb,cv,scene){
 thumb(cv,scene);
 const w=cv.width,h=cv.height,raw=LSOptics({...scene,transparent:true},w,h)();
 const mask=new Uint8Array(w*h);
 for(let i=0;i<mask.length;i++)mask[i]=raw[i*4+3]>=128?255:0;
 return mask
}
function sample({scene,thumb,apply,blocked}){
 const host=document.getElementById('center'),canvas=document.getElementById('mainView');
 return mount({host,canvas,read:scene,values:sampleValues,blocked,split:document.getElementById('split'),
   ready:()=>!document.getElementById('status').parentElement.classList.contains('busy'),
   mask(s,w,h){
     if(document.getElementById('status').textContent.includes('兼容预览'))throw Error('兼容预览不提供精确轮廓');
     const raw=LSOptics({...s,transparent:true},w,h)(),mask=new Uint8Array(w*h);
     for(let i=0;i<mask.length;i++)mask[i]=raw[i*4+3]>=128?255:0;
     return mask
   },
   prepare:samplePatch,paint:thumb,proof:(cv,state)=>sampleProof(thumb,cv,state),apply
 })
}
root.LSAdvisor={product,sample,sampleProof,sampleValues,samplePatch,dispose:host=>contexts.get(host)?.destroy(),
 ask:(host,message,reply)=>contexts.get(host)?.ask(message,reply)||false};
})(globalThis);
