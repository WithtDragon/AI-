/* GLB proofing and local export. Previews and full-resolution jobs share the
   same camera function and are serialized on the studio's own renderer. */
(function(root){
 'use strict';
 const $node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 const pad=i=>String(i).padStart(2,'0'),MiB=1024*1024;
 function compose(plan,format,edge){
   const [a,b]=format.ratio,k=edge/Math.max(a,b);
   const w=Math.round(a*k),h=Math.round(b*k);
   const state={...plan.state,aspect:a+':'+b,size:edge};
   if(format.id!=='current'&&!state.locked){
     Object.assign(state,{x:0,y:0,zoom:100,pitch:0,view:0,detail:format.id==='macro'});
     if(format.id==='portrait')Object.assign(state,{view:32,zoom:94});
     if(format.id==='banner')Object.assign(state,{view:16,x:.32,zoom:81});
     if(format.id==='macro')Object.assign(state,{view:8,y:.22,zoom:172})
   }
   return {state,w,h}
 }
 // Only portable camera, lighting and backdrop controls belong in shots.json.
 // The photo and its local lookup key stay in the project library.
 function exportSettings(state){
   const data={};
   for(const key of ['aspect','size','look','clay','detail','x','y','view','pitch','zoom','light','power','elevation','rim','fill','fillAngle','fillHeight','rimAngle','rimHeight','roughness','locked','lightsLocked'])
     data[key]=state[key];
   if(state.background){
     const {id,color,zoom,x,y,blur,light}=state.background;
     data.background={id,color,zoom,x,y,blur,light}
   }
   return data
 }
 const body=[
  '<div class="rrTop"><button id="rrBack" autofocus><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 12H4m7 7-7-7 7-7"/></svg>返回影棚</button>',
  '<h2 id="rrTitle">成片中心</h2><div class="rrTabs" role="group" aria-label="成片视图"><button id="rrSolo">原图对比</button><button id="rrCompare">并排选片</button></div>',
  '<span id="rrFile"></span><button type="button" id="rrPick" title="比较当前画幅的摄影方案" disabled>小光选片</button></div>',
  '<div class="rrBody"><div class="rrWorkspace">',
  '<div class="rrTools"><b id="rrFocus"></b><small id="rrDims"></small><label><span>预览画幅</span><select id="rrFormat" aria-label="预览画幅"></select></label>',
  '<button id="rrReview" disabled aria-describedby="rrHint" title="点评当前方案和画幅。采用后仅用于本次选片，不会修改工作台。"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8ZM19 2v6m-3-3h6"/></svg>小光点评</button></div>',
  '<div class="rrStage"><div class="rrGate"><div id="rrSheet">',
  '<img id="rrAfter" alt="成片预览" draggable="false"><img id="rrBefore" alt="" draggable="false">',
  '<div class="rrDivider"><i>‹　›</i></div><span id="rrBeforeTag">原图</span><span class="rrRightTag">成片</span>',
  '<input type="range" id="rrSplit" min="0" max="100" value="45" aria-label="左右拖动对比原图和成片"></div></div>',
  '<div id="rrGrid" hidden></div><span id="rrWait" role="status">正在生成预览</span></div>',
  '<div class="rrStripTop"><b>摄影方案</b><span id="rrHint" role="status">点击查看，勾选加入批量导出</span><button id="rrReviewUndo" title="恢复此方案在当前画幅下的初始设置" hidden>撤销此图调整</button><button id="rrAllPlans">全选方案</button></div>',
  '<div id="rrPlans"></div></div>',
  '<div class="rrSide"><div class="rrSettings"><div class="rrLabel"><h3>输出设置</h3><span>PNG</span></div>',
  '<label class="rrEdge">长边<select id="rrSize" aria-label="长边像素"></select></label>',
  '<div class="rrLabel"><h3>批量画幅</h3><button id="rrAllFormats">全选画幅</button></div><div id="rrFormats"></div>',
  '<p id="rrNote">点击画幅名称查看构图。勾选的画幅和方案将组合打包。</p></div>',
  '<div class="rrFooter"><div id="rrQueue" role="status"><div><b id="rrState">渲染队列</b><span id="rrTotal"></span></div>',
  '<progress max="1" value="0" hidden></progress><small id="rrInfo"></small></div>',
  '<button id="rrPNG" class="secondary">导出当前 PNG</button><button id="rrZIP" class="primary">批量导出 ZIP</button>',
  '<button id="rrCancel" class="secondary" hidden>取消渲染</button></div></div></div>'
 ].join('');
 root.LSResults=function({mesh,original,plans=[],save,close,pickGoal}){
   const existing=document.querySelector('#resultRoom[open]');if(existing)return existing;
   const first=mesh.snapshot(),source=original instanceof Blob&&original.size>0;
   // Suggestions can predate a backdrop edit. Keep the current selection for all
   // previews and exports. In auto mode the renderer resolves it per look.
   const variants=[{title:'当前方案',state:first},...plans.slice(0,5).map(p=>({
     title:String(p.title),state:{...first,...p.state,background:first.background,locked:first.locked,lightsLocked:first.lightsLocked}
   }))];
   const reference={state:{...first,...mesh.defaults?.('porcelain'),background:{id:'studio'}}};
   const formats=[{id:'current',title:'工作台画幅',ratio:first.aspect.split(':').map(Number)},...LSDelivery.formats(first.locked)];
   const d=$node('dialog');d.id='resultRoom';d.setAttribute('aria-labelledby','rrTitle');d.innerHTML=body;
   const $=id=>d.querySelector('#rr'+id),q=s=>d.querySelector(s);
   const stage=q('.rrStage'),gate=q('.rrGate'),sheet=$('Sheet'),progress=q('progress');
   const after=$('After'),before=$('Before'),size=$('Size'),format=$('Format');
   const originalURL=source?URL.createObjectURL(original):null,bridge=root.chrome?.webview;
   let awaitingHost=false;
   function saved(e){
     if(!awaitingHost||closed||typeof e.data!=='string'||!e.data.startsWith('done:'))return;
     awaitingHost=false;reviewControls();
     $('Info').textContent=e.data.slice(5)
   }
   let closed=false,chosen=0,grid=false,job=null,serial=0,pipeline=Promise.resolve(),cache=new Map();
   const active=()=>formats.find(item=>item.id===format.value);
   const planChecks=[],formatChecks=[],thumbs=[],cards=[],labels=[];
   // A correction belongs to one plan and one placement (even two 1:1 shots
   // can have different cameras). It lives only as long as this proof room.
   const edits=new Map(),key=(i,target)=>i+'/'+target.id;
   let reviewDialog=null,picker=null,pendingPick=pickGoal;
   function shot(i,target,edge){
     const out=compose(i<0?reference:variants[i],target,edge);
     const edit=edits.get(key(i,target));
     if(edit)out.state={...edit.state,aspect:out.state.aspect,size:edge};
     return out
   }
   function canReview(){
     return !closed&&d.open&&!job&&!awaitingHost&&d.dataset.ready==='1'&&!!root.LSReview?.open&&!!mesh.reviewProof
   }
   function reviewControls(){
     const edit=edits.get(key(chosen,active())),edited=!!edit;
     d.dataset.reviewed=edited?'1':'0';
     const busy=!canReview()||!!reviewDialog?.open||!!picker?.open;
     $('Review').disabled=$('ReviewUndo').disabled=busy;
     $('Pick').disabled=busy||variants.length<2;
     $('ReviewUndo').hidden=!edited;
     const hint=edited?'本图已调整，退出即复原':edits.size?edits.size+' 张已调整，仅本次选片有效':'点击查看，勾选加入批量导出';
     $('Hint').title=edited?[edit.summary,'只用于本次选片中的这张图，工作台保持不变。'].filter(Boolean).join(' · '):hint;
     if($('Hint').textContent!==hint)$('Hint').textContent=hint;
     q('.rrRightTag').textContent=edited?'成片 · 已调整':'成片'
   }
   function pick(goal){
     if(!canReview()||picker?.open||reviewDialog?.open||variants.length<2)return;
     const target=active(),chosenAtOpen=chosen,id=serial,edge=+size.value;
     const entries=variants.map((p,i)=>{
       const {state,w,h}=shot(i,target,edge),scene=mesh.framed(state,w,h);
       const title=p.title+(edits.has(key(i,target))?' · 已调整':'');
       return {title,width:w,height:h,state:scene,proof:cv=>mesh.reviewProof(cv,scene)}
     });
     const auto={hero:'hero',portrait:'poster',banner:'poster',vertical:'hero',macro:'detail'};
     const opened=LSPicker.open({
       entries,chosen,goal:goal||auto[target.id]||LSPicker.goalFor(entries[chosen].state),
       context:'成片中心 · '+target.title+' · '+target.ratio.join(':'),
       useLabel:'查看所选成片',hint:'只切换当前预览，保留批量导出勾选。',
       valid:()=>canReview()&&serial===id&&target===active()&&edge===+size.value&&chosen===chosenAtOpen,
       apply(i){
         chosen=i;setMode(false);
         // Once a shot is explicitly chosen, show its entire render. The
         // original-photo wipe remains available through the regular slider.
         $('Split').value='0';split();
       }
     });
     if(opened){
       picker=opened;reviewControls();
       opened.addEventListener('close',()=>{
         if(picker!==opened)return;
         picker=null;if(!closed){reviewControls();if(canReview())$('Pick').focus()}
       },{once:true})
     }
   }
   $('Pick').onclick=()=>pick();
   $('Review').onclick=()=>{
     if(!canReview()||reviewDialog?.open)return;
     const i=chosen,target=active(),id=serial,edge=+size.value;
     const {state,w,h}=shot(i,target,edge),scene=mesh.framed(state,w,h);
     const goal=scene.detail?'detail':({hero:'hero',vertical:'hero',portrait:'poster',banner:'poster',macro:'detail'})[target.id]||'balanced';
     const valid=()=>canReview()&&serial===id&&i===chosen&&target===active()&&+size.value===edge;
     const prepare=(s,patch)=>mesh.framed({...s,...patch},w,h);
     const opened=root.LSReview.open({
       scene,values:s=>s,prepare,proof:(cv,s)=>mesh.reviewProof(cv,s),width:w,height:h,goal,valid,
       title:'成片中心 · '+variants[i].title+' · '+target.title,applyLabel:'用于此图',
       apply:(next,summary)=>{
         if(!valid())return;
         edits.set(key(i,target),{state:prepare(scene,next),summary});
         preview()
       }
     });
     if(opened?.open&&opened.addEventListener){
       reviewDialog=opened;reviewControls();
       opened.addEventListener('close',()=>{
         if(reviewDialog!==opened)return;
         reviewDialog=null;
         if(!closed){reviewControls();if(canReview())$('Review').focus()}
       },{once:true})
     }
   };
   $('ReviewUndo').onclick=()=>{
     if(!canReview()||reviewDialog?.open)return;
     if(edits.delete(key(chosen,active())))preview()
   };
   const checked=arr=>arr.flatMap((box,i)=>box.checked?[i]:[]);
   const all=(a)=>a.every(el=>el.checked);
   function updateSummary(){
     if(job)return;
     const p=checked(planChecks).length,f=checked(formatChecks).length;
     $('AllPlans').textContent=all(planChecks)?'清空方案':'全选方案';
     $('AllFormats').textContent=all(formatChecks)?'清空画幅':'全选画幅';
     $('Total').textContent=p*f+' 张';
     $('State').textContent='渲染队列';
     $('Info').textContent=p*f?p+' 个方案 × '+f+' 个画幅，附构图参数':'至少各勾选一个方案和画幅';
     $('ZIP').disabled=!p||!f;
     $('ZIP').textContent='批量导出 ZIP'+(p*f?'　·　'+p*f+' 张':'');
     $('PNG').disabled=false
   }
   function check(label,i,type,collection){
     const box=$node('input');box.type='checkbox';box.checked=i===0;box.setAttribute('data-rr-'+type,i);
     box.setAttribute('aria-label','打包 '+label);box.onchange=updateSummary;collection.push(box);return box
   }
   function toggle(collection){const flag=!all(collection);for(const c of collection)c.checked=flag;updateSummary()}
   $('AllPlans').onclick=()=>toggle(planChecks);
   $('AllFormats').onclick=()=>toggle(formatChecks);
   $('File').textContent=mesh.getState().name||'当前商品';
   if(!source){
     $('Solo').textContent='基准对比';
     $('BeforeTag').textContent=mesh.defaults?'雾白基准':'初始方案';
     $('Split').setAttribute('aria-label','左右拖动对比参考渲染和成片');
     $('Note').textContent='未关联原图，左侧使用同机位参考渲染。勾选方案和画幅可组合打包。'
   }
   if(first.locked||first.lightsLocked){
     $('Note').textContent=(first.locked?'机位已锁定，各画幅仅适配安全边距。':'')+
       (first.lightsLocked?'沿用工作台的三灯设置。':'')+(source?'':'左侧为雾白基准。')
   }
   before.alt=$('BeforeTag').textContent;
   for(const edge of [960,1200,1920,2560,3200])size.add(new Option(edge+' px',String(edge)));
   size.value=String(first.size);if(!size.value)size.value='1920';
   for(const [i,item] of formats.entries()){
     format.add(new Option(item.title+'　'+item.ratio.join(':'),item.id));
     const row=$node('div'),view=$node('button'),tick=check(item.title,i,'format',formatChecks);
     tick.setAttribute('data-rr-format',item.id);
     view.dataset.rrView=item.id;
     view.append($node('span',item.title),$node('small'));
     view.onclick=()=>{format.value=item.id;preview()};
     row.append(tick,view);$('Formats').append(row);labels.push(view)
   }
   for(const [i,p] of variants.entries()){
     const slot=$node('div'),btn=$node('button'),card=$node('button');
     for(const [b,type] of [[btn,'thumb'],[card,'proof']]){
       const img=$node('img');img.alt='';img.draggable=false;
       b.setAttribute('data-rr-'+type,i);b.append(img,$node('span',p.title));b.title=p.title;
       b.onclick=()=>{chosen=i;if(type==='proof')setMode(false);else select()}
     }
     slot.append(btn,check(p.title,i,'plan',planChecks));$('Plans').append(slot);thumbs.push(btn);
     $('Grid').append(card);cards.push(card)
   }
   $('Grid').style.setProperty('--columns',variants.length>4?3:Math.min(2,variants.length));
   function split(){
     sheet.style.setProperty('--splitAt',$('Split').value+'%');
     $('BeforeTag').hidden=+$('Split').value<23;q('.rrRightTag').hidden=+$('Split').value>77
   }
   $('Split').oninput=split;
   function fit(){
     if(grid||closed)return;
     const [a,b]=active().ratio,k=Math.min(gate.clientWidth/a,gate.clientHeight/b);
     sheet.style.width=Math.floor(k*a)+'px';sheet.style.height=Math.floor(k*b)+'px'
   }
   const ro=new ResizeObserver(fit);
   function setMode(isGrid){
     grid=isGrid;
     $('Solo').setAttribute('aria-pressed',String(!grid));$('Compare').setAttribute('aria-pressed',String(grid));
     gate.hidden=grid;$('Grid').hidden=!grid;fit();select()
   }
   $('Solo').onclick=()=>setMode(false);$('Compare').onclick=()=>setMode(true);
   function dimensions(){
     const {w,h}=compose(variants[chosen],active(),+size.value);
     $('Dims').textContent=w+' × '+h+' px';
     labels.forEach((view,i)=>{
       const out=compose(variants[chosen],formats[i],+size.value);
       view.lastChild.textContent=out.w+' × '+out.h;
       view.setAttribute('aria-pressed',String(active()===formats[i]))
     });
     updateSummary()
   }
   function select(){
     reviewControls();
     $('Focus').textContent=$('Focus').title=variants[chosen].title;
     [cards,thumbs].forEach(group=>group.forEach((button,i)=>{
       button.setAttribute('aria-pressed',String(i===chosen));
       button.lastChild.textContent=variants[i].title+(edits.has(key(i,active()))?' · 已调整':'')
     }));
     labels.forEach((button,i)=>button.firstChild.textContent=formats[i].title+(edits.has(key(chosen,formats[i]))?' · 已调整':''));
     if(cache.has(chosen)&&after.src!==cache.get(chosen))after.src=cache.get(chosen);
     sheet.hidden=!cache.has(chosen)||(!source&&!cache.has(-1));
     $('Wait').hidden=grid||!sheet.hidden;
     if(!sheet.hidden)fit()
   }
   function clear(){
     for(const url of cache.values())URL.revokeObjectURL(url);
     cache.clear()
   }
   function preview(){
     if(closed||job)return;
     const id=++serial,target=active(),stale=()=>closed||id!==serial;
     d.dataset.ready='0';$('Wait').textContent='正在生成预览';clear();
     for(const button of [...thumbs,...cards])button.firstChild.removeAttribute('src');
     dimensions();select();
     // Always finish the current WebGL draw before starting any newer request.
     pipeline=pipeline.then(async()=>{
       const order=[chosen,...(source?[]:[-1]),...variants.map((_,i)=>i).filter(i=>i!==chosen)];
       for(const i of order){
         if(stale())return;
         const {state,w,h}=shot(i,target,Math.min(900,+size.value));
         const blob=await mesh.render(state,w,h,i===-1);
         if(stale())return;
         const url=URL.createObjectURL(blob);cache.set(i,url);
         if(i===-1)before.src=url;
         else thumbs[i].firstChild.src=cards[i].firstChild.src=url;
         select()
       }
       if(stale())return;
       const decoded=[before,...thumbs.map(b=>b.firstChild)];
       await Promise.all(decoded.map(image=>image.decode()));
       if(!stale()){
         d.dataset.ready='1';reviewControls();
         if(pendingPick){const requested=pendingPick;pendingPick=null;pick(requested)}
       }
     }).catch(err=>{
       if(stale())return;
       d.dataset.ready='error';$('Wait').hidden=false;$('Wait').textContent=err.message||'预览生成失败'
     })
   }
   format.onchange=preview;size.onchange=dimensions;
   function lock(busy){
     for(const el of [q('.rrWorkspace'),q('.rrSettings'),q('.rrTabs')])el.inert=busy;
     $('Back').disabled=busy;$('Cancel').hidden=!busy;$('PNG').hidden=$('ZIP').hidden=busy;
     progress.hidden=!busy;d.dataset.busy=busy?'1':'0';reviewControls();
     if(busy){$('Cancel').disabled=false;$('Cancel').textContent='取消渲染';$('Cancel').focus()}
   }
   function cancel(){
     if(!job)return;
     job.stop=true;$('Cancel').disabled=true;$('Cancel').textContent='正在停止…';
     $('Info').textContent='等待当前操作结束，不会保存半成品'
   }
   $('Cancel').onclick=cancel;
   async function output(zip){
     if(job||closed||reviewDialog?.open||picker?.open)return;
     if(awaitingHost){$('Info').textContent='请等待上一个文件保存完毕';return}
     const ids=zip?checked(planChecks):[chosen],frames=zip?checked(formatChecks):[formats.indexOf(active())];
     if(!ids.length||!frames.length)return;
     const queue=ids.flatMap(i=>frames.map(j=>({plan:variants[i],target:formats[j],...shot(i,formats[j],+size.value)})));
     const ticket=job={stop:false},files=[],shots=[];
     const halted=()=>ticket.stop||closed;
     // The host accepts one ZIP with a maximum total payload of 512 MiB.
     // Keep headroom for the GLB, browser surfaces and archive bookkeeping.
     let bytes=0,outcome='已取消渲染';
     const incomplete=d.dataset.ready!=='1';
     ++serial;lock(true);
     progress.max=queue.length;progress.value=0;
     $('State').textContent='准备渲染';$('Info').textContent='等待预览释放画布';$('Total').textContent='0 / '+queue.length;
     try{
       await pipeline;
       for(const [i,entry] of queue.entries()){
         if(halted())return;
         const {plan,target,state,w,h}=entry;
         $('State').textContent='正在渲染';
         $('Info').textContent=plan.title+' · '+target.title+' · '+w+' × '+h;
         await new Promise(resolve=>setTimeout(resolve,16));
         if(halted())return;
         const blob=await mesh.render(state,w,h);
         if(halted())return;
         bytes+=blob.size;
         if(bytes>240*MiB)throw Error('本批图片超过 240 MiB，请分批导出或调低长边');
         const name=pad(i+1)+'-'+target.title+'-'+w+'x'+h+'.png';
         files.push({name,blob});shots.push({file:name,plan:plan.title,format:target.id,width:w,height:h,state:exportSettings(mesh.framed(state,w,h))});
         progress.value=i+1;$('Total').textContent=(i+1)+' / '+queue.length
       }
       if(halted())return;
       let data=files[0].blob,filename='LightStage-'+queue[0].w+'x'+queue[0].h+'.png';
       if(zip){
         $('State').textContent='正在打包';$('Info').textContent='核对 '+shots.length+' 张图片和构图参数';
         files.push({name:'shots.json',blob:new Blob([JSON.stringify({format:'LightStage.Results/1',shots},null,2)],{type:'application/json'})});
         data=await LSArchive.pack(files);filename='LightStage-成片-'+shots.length+'张.zip'
       }
       if(halted())return;
       awaitingHost=!!bridge;
       await save(data,filename);
       outcome='已渲染 '+shots.length+' 张，已请求保存'+(zip?' ZIP':' PNG')
     }catch(err){awaitingHost=false;outcome=err.message||'导出失败，请降低长边后重试'}
     finally{
       job=null;
       if(!closed){
         lock(false);updateSummary();
         if(incomplete)preview();
         $('Info').textContent=outcome;
         $(zip?'ZIP':'PNG').focus()
       }
     }
   }
   $('PNG').onclick=()=>output(false);$('ZIP').onclick=()=>output(true);
   $('Back').onclick=()=>d.close();
   d.onkeydown=e=>{
     e.stopPropagation();
     if(e.key==='Escape'){e.preventDefault();if(job)cancel();else d.close()}
     if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();if(!e.repeat)output(false)}
   };
   d.oncancel=e=>{if(job){e.preventDefault();cancel()}};
   d.onclose=()=>{
     closed=true;serial++;if(job)job.stop=true;
     if(reviewDialog?.open)reviewDialog.close();
     if(picker?.open)picker.close();
     edits.clear();
     bridge?.removeEventListener('message',saved);
     ro.disconnect();clear();if(originalURL)URL.revokeObjectURL(originalURL);
     d.remove();close?.()
   };
   document.body.append(d);d.showModal();ro.observe(gate);
   bridge?.addEventListener('message',saved);
   if(source)before.src=originalURL;
   split();setMode(false);lock(false);preview();
   return d
 }
})(globalThis);
