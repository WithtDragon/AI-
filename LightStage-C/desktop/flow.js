// One in-memory shoot. Raw photo packages and the separately fitted 3DGS
// demo never share a model, camera or filesystem location.
(function(root){
 'use strict';
 const $=k=>document.getElementById(k);
 const titles={front:'正面',left:'左侧',right:'右侧',side:'侧面',back:'背面',oblique:'斜侧面',top:'顶部'};
 const err=m=>{throw Error(m)};
 function validate({meta:m,paths,receipt}){
   if(!m||m.schema!=='lightstage.capture/2'||m.status!=='ready_for_trial'||!Array.isArray(m.images)||
      m.images.length!==m.views_total||paths.length!==m.images.length||!Array.isArray(m.requested_details)||
      !['draft','shape','strict'].includes(m.mode)||typeof m.sample_only!=='boolean')err('素材包未就绪，请在拍摄助手中重新导出');
   const found=new Set();
   for(const v of m.images){
     if(!['front','side','back','top','oblique'].includes(v.view)||found.has(v.view)||!paths.includes(v.image_path)||
       !new RegExp('^images/view_[0-9]{2}_'+v.view+'\\.(png|jpg)$').test(v.image_path)||
       ![v.width,v.height].every(x=>Number.isInteger(x)&&x>0&&x<=3200)||v.holdout!==false||v.use_for_modeling!==true)
       err('图片路径、方向、尺寸或用途不符合交接约定');
     if(!['synthetic_blender','user_import'].includes(v.source)||(v.source==='user_import'&&
       ['camera_to_world','intrinsics','azimuth_deg','elevation_deg'].some(k=>v[k]!=null)))err('素材来源或拍摄参数有误');
     found.add(v.view)
   }
   if(!found.has('front'))err('建模需要正面照片，请返回拍摄助手补拍正面');
   if((m.mode==='shape'&&!found.has('side')&&!found.has('oblique'))||(m.mode==='strict'&&!found.has('side'))||
      !m.requested_details.every(s=>found.has(s))||m.sample_only!==m.images.some(v=>v.source==='synthetic_blender'))err('缺少约定视角或样品标记不符');
   const side=m.images.find(r=>r.view==='side');
   const known=side?.source==='synthetic_blender'&&side.pose_source==='known';
   const d=known?({90:'right','-90':'left',270:'left'})[side.azimuth_deg]:null;
   if(receipt&&(receipt.sample!==m.sample_only||receipt.direction!==(d||null)))err('A 与 B 对素材标记的判断不一致');
   return d||''
 }
 async function resource(path){
   const r=await fetch('/pipeline/'+path,{cache:'no-store'});
   if(!r.ok)err('无法读取本次任务的文件');
   return r.arrayBuffer()
 }
 function chunkURL(blob){
   return new Promise((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('读取素材失败'));reader.readAsDataURL(blob)
   })
 }
 root.LSFlow=function({send,save,notify,leave}){
   const flow=$('flow'),steps=Array.from(flow.querySelectorAll('[data-step]')),areas=['captureHost','assembly','meshRoom'].map($);
   let index=0,frame=null,transfer=null,offset=0,pack=null,photos={},mesh=null,current=null,urls=[],gpu=false,masks=false,busy=false;
   const active=()=>!flow.hidden;
   const working=()=>busy||mesh?.getState().busy;
   let modelReady=null,captureAdvice='';
   function guidance(){
     if(!$('flowError').hidden)return $('flowError').firstElementChild.textContent;
     if(busy)return [$('busyTitle').textContent,$('busyDesc').textContent].filter(Boolean).join('。');
     if(index===0)return captureAdvice||'请先选择一张完整的正面照片。选定拍摄目标后，我会根据当前照片给出下一步建议。';
     if(index===1){
       if(masks)return $('maskNote').textContent+' 请保留正面，勾选轮廓准确的视角，然后确认建模。';
       const dir=$('chooseSide').value;
       const views=Object.keys(photos).map(v=>titles[v]).join('、');
       const next=photos.side&&!dir?'请核对侧面拍摄方向。人从正面向左绕拍选左侧，向右绕拍选右侧。拿不准可跳过侧面。':
         gpu?'点击「检测主体」后复核分割图，重点看瓶口、瓶底和反光边缘。':
         '点击「生成草模并进入影棚」即可试拍。'+(!photos.side||dir==='skip'?'当前缺少可用的侧面，厚度将按正面宽度估计。':'请先确认左右侧无误。');
       return '已收到'+views+'。'+next
     }
     return '选择一个摄影方案，或直接告诉我用途、光线和拍摄角度。'
   }
   const post=s=>send('abc:'+s);
   // The outline builder reports completed source views and mesh rows. For
   // the GPU path only display percentages emitted by B's own snapshot.
   const paths={
     cpu:[['outline','主体轮廓'],['geometry','三维结构'],['colour','照片投色'],['normals','网格法线'],['encode','封装模型'],['inspect','检查模型']],
     gpu:[['weights','校验权重'],['segment','主体分割'],['review','轮廓复核'],['generate','三维生成'],['finish','投色与拟合'],['inspect','检查模型']]
   };
   let sequence=[],imageURLs=[];
   function endStages(){
     if(!sequence.length)return;
     sequence=[];$('flowBusy').classList.remove('hasStages');
     for(const key of ['stageStrip','stageTimeline']){$(key).replaceChildren();$(key).hidden=true}
     for(const url of imageURLs)URL.revokeObjectURL(url);
     imageURLs=[]
   }
   function beginStages(path,views){
     endStages();sequence=paths[path];
     $('flowBusy').classList.add('hasStages');
     for(const key of ['stageStrip','stageTimeline'])$(key).hidden=false;
     for(const [key,label] of sequence){
       const li=document.createElement('li');li.textContent=label;li.dataset.phase=key;$('stageTimeline').append(li)
     }
     for(const view of views){
       const blob=photos[view]||(['left','right'].includes(view)&&photos.side);
       if(!blob)continue;
       const item=document.createElement('figure'),pic=new Image(),label=document.createElement('figcaption');
       const url=URL.createObjectURL(blob);imageURLs.push(url);
       pic.src=url;pic.alt='';item.dataset.angle=view;label.textContent=titles[view];
       item.append(pic,label);$('stageStrip').append(item)
     }
   }
   function stage(key,title,desc,view){
     const n=sequence.findIndex(([id])=>id===key);
     for(const [i,step] of Array.from($('stageTimeline').children).entries()){
       step.classList.toggle('done',i<n);
       if(i===n)step.setAttribute('aria-current','step');else step.removeAttribute('aria-current')
     }
     for(const item of $('stageStrip').children)item.classList.toggle('reading',item.dataset.angle===view);
     lock(title,desc)
   }
   function onProgress({stage:key,count,total,view,stats}){
     const info={
       outline:['正在提取'+(titles[view]||'')+'轮廓','已处理 '+count+' / '+total+' 个视角'],
       geometry:['正在生成三维结构','已拟合 '+count+' / '+total+' 层截面'],
       colour:['正在投射照片颜色','已投色 '+count+' / '+total+' 层截面'],
       normals:['正在计算网格法线','连接相邻截面，封合模型顶部和底部'],
       encode:['正在写入 GLB',stats?stats.vertices.toLocaleString('zh-CN')+' 个顶点 · '+stats.triangles.toLocaleString('zh-CN')+' 个三角面':'']
     };
     stage(key,...info[key],view);
     return new Promise(resolve=>setTimeout(resolve,0))
   }
   function lock(title='',desc=''){
     busy=!!title;
     if(!busy)endStages();
     $('flowBusy').hidden=!busy;$('busyTitle').textContent=title;$('busyDesc').textContent=desc;
     $('steps').inert=busy;
     for(const b of $('steps').querySelectorAll('button:not(#flowCoach)'))b.inert=masks;
     for(const a of areas)a.inert=busy
   }
   function clearError(){$('flowError').hidden=true}
   $('flowError').querySelector('button').onclick=clearError;
   function failure(e){
     transfer=null;
     if(masks){masks=false;updateMode();drawPhotos()}
     lock();$('flowError').hidden=false;$('flowError').firstElementChild.textContent=e.message||String(e)
   }
   function show(i){
     index=i;clearError();flow.hidden=false;$('lobby').inert=true;
     for(const [k,b] of steps.entries()){
       areas[k].hidden=k!==i;b.disabled=k===1?!pack:k===2?!current:false;
       if(k===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')
     }
     $('glbOut').hidden=i!==2||!current;$('zipIn').hidden=i===2;
     send('title:'+['照片采集','三维建模','影棚出片'][i]);
     if(i===0&&!frame){
       frame=document.createElement('iframe');frame.title='拍摄助手';
       frame.id='captureFrame';frame.setAttribute('sandbox','allow-scripts allow-same-origin');
       const b=atob($('captureData').content.textContent);
       frame.srcdoc=new TextDecoder().decode(Uint8Array.from(b,s=>s.charCodeAt(0)));
       $('captureHost').append(frame)
     }
   }
   function open(){if(!working())show(index)}
   $('launchFlow').onclick=()=>{if(!working())show(0)};
   $('goLobby').onclick=()=>{
     if(working()||masks)return;
     flow.hidden=true;$('lobby').inert=false;leave();
     $('lobby').dataset.taskStep=String(index);
     const focus=$('start').hidden?($('launchRail').inert?$('railToggle'):$('launchFlow')):$('continueStudio');
     focus.focus({preventScroll:true});
     $('continueStudio').firstChild.textContent=['继续采集','继续建模','继续出片'][index];
     $('continueStudio').title='返回本次摄影任务';
   };
   for(const [k,b] of steps.entries())b.onclick=()=>{if(!working()&&!masks)show(k)};
   document.addEventListener('keydown',e=>{
     if(!active()||e.isComposing||document.querySelector('dialog[open]'))return;
     if(e.key==='Escape'&&!busy&&!masks){if(!$('flowError').hidden)clearError();else $('goLobby').click()}
     if(e.ctrlKey&&e.key.toLowerCase()==='s'){
       e.preventDefault();
       if(working()||masks)return;
       if(index===0)frame.contentWindow.postMessage({type:'capture-export',saveOnly:true},location.origin);
       else $(index===2?'glbOut':'keepZip').click()
     }
   });
   window.addEventListener('message',e=>{
     if(!frame||e.source!==frame.contentWindow||e.origin!==location.origin)return;
     const d=e.data;
     if(d?.type==='capture-ready')frame.dataset.ready='1';
     if(d?.type==='capture-advice'&&typeof d.text==='string')captureAdvice=d.text.slice(0,600);
     if(d?.type!=='capture-pack'||!(d.blob instanceof Blob)||!active()||index!==0||working())return;
     if(d.saveOnly)save(d.blob,d.name);else ingest(d.blob,d.name)
   });
   function ingest(blob,name){
     if(working()||masks)return;
     clearError();
     if(blob.size<22||blob.size>48*1024*1024)return failure(Error('请选择不超过 48 MiB 的 A 素材包'));
     transfer={blob,name};offset=0;lock('正在核对采集包','核对照片方向、来源与可用视角');
     post('zip:'+blob.size)
   }
   function clearFilm(){
     $('filmViews').replaceChildren();
     for(const url of urls)URL.revokeObjectURL(url);
     urls=[]
   }
   function card(blob,title,label,skip=false){
     const el=document.createElement('figure'),image=new Image(),p=document.createElement('div'),cap=document.createElement('figcaption');
     const url=URL.createObjectURL(blob);urls.push(url);image.src=url;image.alt=title;
     p.className='negative';p.append(image);el.classList.toggle('skip',skip);
     const left=document.createElement('span'),right=document.createElement('small');
     left.textContent=title;right.textContent=label;cap.append(left,right);el.append(p,cap);$('filmViews').append(el);
     return left
   }
   function drawPhotos(){
     clearFilm();
     const m=pack.meta,side=$('chooseSide').value;
     const omitted=[];
     for(const r of m.images){
       const use=['front','back'].includes(r.view)||r.view==='side'&&side!=='skip';
       const label=r.view==='side'&&['left','right'].includes(side)?titles[side]:titles[r.view];
       if(!use)omitted.push(label);
       card(photos[r.view],label,use?r.width+' × '+r.height:'已跳过',!use)
     }
     $('assetID').textContent=String(m.asset_id||'PRODUCT').slice(0,40)+'  /  V'+String(m.version??1).slice(0,8);
     $('flowTitle').textContent='确认拍摄视角';
     $('sourceNote').textContent=[m.sample_only?'A 合成示例，仅供联调':'导入照片',pack.receipt?'B 读取通过':'本机格式检查通过',
       omitted.length?'未使用'+omitted.join('、'):'已核对 '+m.images.length+' 个视角'].join('　·　')
   }
   function updateMode(){
     $('normalBuild').hidden=masks;$('maskBuild').hidden=!masks;$('undoMasks').hidden=!masks;
     $('gpuBuild').setAttribute('aria-pressed',String(gpu));$('cpuBuild').setAttribute('aria-pressed',String(!gpu));$('gpuOpts').hidden=!gpu;
     $('buildNote').textContent=gpu?'先检查分割轮廓，再运行本机混元模型。任务和分割图保存在 B 的 builds 目录。':
       '按照片轮廓估算直立瓶身，表面颜色来自当前照片。未拍区域靠估计，不模拟透明内腔。建议使用干净背景。';
     $('makeModel').disabled=!masks&&!!photos.side&&!$('chooseSide').value;
     $('makeModel').firstChild.textContent=masks?'确认并开始建模':gpu?'检测主体':'生成草模并进入影棚'
   }
   async function accept(d){
     if(!transfer)return;
     const side=validate(d),views={};
     for(const r of d.meta.images){
       const buf=await resource(r.image_path);
       const img=new Blob([buf],{type:r.image_path.endsWith('.jpg')?'image/jpeg':'image/png'});
       const bitmap=await createImageBitmap(img);
       const ok=bitmap.width===r.width&&bitmap.height===r.height;bitmap.close();
       if(!ok)err('图片实际尺寸与 A 包记录不一致');
       views[r.view]=img
     }
     photos=views;pack={...transfer,...d};transfer=null;
     if(mesh){mesh.destroy();mesh=null}current=null;
     $('chooseSide').value=side;$('sideChoice').hidden=!photos.side;
     $('gpuBuild').disabled=!!d.reason;gpu=!d.reason;$('gpuState').textContent=d.reason||'已找到 B 的本机环境。启动时将检查显卡和权重。';
     $('assembly').dataset.reader=d.receipt?'B':'native';
     masks=false;drawPhotos();updateMode();show(1);lock()
   }
   $('chooseSide').onchange=()=>{drawPhotos();updateMode()};
   $('gpuBuild').onclick=()=>{gpu=true;updateMode()};
   $('cpuBuild').onclick=()=>{gpu=false;updateMode()};
   $('keepZip').onclick=()=>{if(pack)save(pack.blob,'LightStage-capture.zip')};
   $('glbOut').onclick=()=>{if(current&&!working())save(new Blob([current.buf],{type:'model/gltf-binary'}),current.filename)};
   $('zipIn').onclick=()=>$('inputZip').click();
   $('inputZip').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)ingest(f,f.name)};
   $('openMesh').onclick=$('glbIn').onclick=()=>{if(!working()&&!masks)$('inputGLB').click()};
   $('inputGLB').onchange=async e=>{
     const f=e.target.files[0];e.target.value='';if(!f)return;
     if(!active())show(index);
     if(!/\.glb$/i.test(f.name)||f.size>128*1024*1024)return failure(Error('请打开 128 MiB 以内的 GLB 模型'));
     lock('正在载入模型',f.name);
     try{await studio(await f.arrayBuffer(),f.name,'外部模型.glb','external')}
     catch(x){failure(x)}
   };
   async function studio(buf,label,filename,kind,original=null,category=''){
     const prev=index;
     if(sequence.length){
       stage('inspect','正在检查模型','核对网格、颜色和渲染资源');
       await new Promise(resolve=>setTimeout(resolve,0))
     }
     show(2);
     try{
       if(!mesh)mesh=LSMesh($('meshRoom'),{notify,save});
       await mesh.load(buf,label);
       current={buf,filename,kind,original:['silhouette','hunyuan'].includes(kind)?photos.front:original};
       $('meshRoom').dataset.source=kind;show(2);lock()
     }catch(x){show(prev);throw x}
     try{modelReady?.(mesh,category)}catch(e){console.error(e);notify('模型已载入，摄影方案初始化失败')}
   }
   async function reopen(buffer,label,original=null,category=''){
     if(working()||masks)err('请等待当前任务结束或先取消分割复核');
     if(!(buffer instanceof ArrayBuffer)||!buffer.byteLength||buffer.byteLength>128*1024*1024)err('项目模型为空或超过 128 MiB');
     const inFlow=active();
     lock('正在打开本机项目',String(label));
     try{await studio(buffer,String(label),'LightStage-项目.glb','project',original instanceof Blob?original:null,category)}
     catch(e){
       lock();
       if(!inFlow){flow.hidden=true;$('lobby').inert=false;leave()}
       throw e
     }
   }
   async function maskReview(d){
     clearFilm();masks=true;
     try{
       for(const k of ['front','left','back','right'].filter(k=>d.views.includes(k))){
         const blob=new Blob([await resource('mask-'+k)],{type:'image/png'});
         const warn=d.problem.includes(k),item=card(blob,titles[k],warn?'请复核':'已分割');
         const box=document.createElement('input');box.type='checkbox';box.checked=!warn||k==='front';box.disabled=k==='front';box.value=k;
         box.setAttribute('aria-label',titles[k]);item.prepend(box)
       }
       $('sourceNote').textContent='B 任务　'+d.job;
       $('maskNote').textContent=d.problem.length?'请复核或重拍以下视角　'+d.problem.map(k=>titles[k]).join('、'):'未发现明显触边或重复。请检查瓶口与瓶底。';
       $('flowTitle').textContent='复核主体轮廓';updateMode();lock()
     }catch(e){post('confirm:cancel');throw e}
   }
   $('undoMasks').onclick=()=>{lock('正在取消');post('confirm:cancel')};
   $('makeModel').onclick=async()=>{
     if(working()||!pack)return;
     clearError();
     const dir=$('chooseSide').value||'skip';
     if(masks){
       const chosen=Array.from($('filmViews').querySelectorAll('input:checked'),e=>e.value);
       beginStages('gpu',chosen);
       stage('generate','混元正在生成模型','请保留当前窗口');post('confirm:'+chosen.join(','));return
     }
     const views={front:photos.front};
     if(photos.side&&dir!=='skip')views[dir]=photos.side;
     if(photos.back)views.back=photos.back;
     beginStages(gpu?'gpu':'cpu',Object.keys(views));
     if(gpu){
       stage('weights','正在启动本机建模','正在检查 B 的运行环境');
       post('model '+dir+' '+$('flowMode').value+' '+$('flowQuality').value);return
     }
     try{
       const {buffer,stats}=await LSQuick.build(views,{onProgress});
       $('buildNote').textContent=stats.note;
       await studio(buffer,(pack.meta.sample_only?'示例 · ':'')+'轮廓草模','LightStage-轮廓草模.glb','silhouette');
       notify(stats.views.length+' 个视角生成轮廓草模，未拍区域为估计')
     }catch(e){failure(e)}
   };
   root.chrome?.webview?.addEventListener('message',async e=>{
     try{
       if(typeof e.data!=='string')return;
       if(e.data==='abc-next'&&transfer){
         const part=transfer.blob.slice(offset,offset+384*1024);offset+=part.size;
         post('chunk:'+await chunkURL(part));return
       }
       if(!e.data.startsWith('abc:'))return;
       const d=JSON.parse(e.data.slice(4));
       if(d.kind==='error')return failure(Error(d.message));
       if(d.kind==='capture'){
         try{await accept(d)}
         catch(x){
           // A failed client-side check must never leave the previous photos
           // selected while the native side holds a different ZIP.
           post('clear');photos={};pack=null;clearFilm();show(0);throw x
         }
       }
       if(d.kind==='stage')stage(d.step,d.caption,Number.isFinite(d.progress)?'B 报告的任务进度 · '+d.progress+'%':'仅在本机处理');
       if(d.kind==='masks'){
         stage('review','载入分割结果','请确认各角度的商品轮廓');
         await maskReview(d)
       }
       if(d.kind==='cancel'||d.kind==='model'){
         masks=false;updateMode();drawPhotos();
         if(d.kind==='cancel')return lock();
         $('buildNote').textContent='本次任务已保存在 LightStage-B/outputs/GS7/builds/'+d.job+'/';
         await studio(await resource('output.glb'),'混元 · '+d.job,'Photo_color.glb','hunyuan')
       }
     }catch(x){failure(x)}
   });
   return {active,open,show,reopen,onModel(fn){modelReady=fn},
     context:()=>({index,mesh:current?mesh:null,glb:current?.buf,original:current?.original||null,
       working:!!working(),masks,guidance:guidance()})}
 }
})(globalThis);
