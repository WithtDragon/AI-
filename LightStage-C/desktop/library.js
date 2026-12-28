/* Explicit GLB project saves. Keep large models separate so browsing the
   eight preview records never deserializes every mesh or source photo. */
(function(root){
 'use strict';
 const NAME='LightStage.LocalProjects',LIMIT=8;
 const element=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el};
 function checkBackground(state,blob){
   if(state.background?.id==='custom'&&(!(blob instanceof Blob)||!blob.size))
     throw Error('缺少自选背景图片，请重新选择图片后保存项目。')
 }
 function connect(){
   return new Promise((resolve,reject)=>{
     const r=indexedDB.open(NAME,1);
     r.onupgradeneeded=()=>{
       r.result.createObjectStore('cards',{keyPath:'id',autoIncrement:true});
       r.result.createObjectStore('models')
     };
     r.onsuccess=()=>resolve(r.result);
     r.onerror=()=>reject(r.error);
     r.onblocked=()=>reject(Error('请关闭其他版本的影棚后重试'))
   })
 }
 async function transaction(stores,mode,run){
   const db=await connect();
   try{
     return await new Promise((resolve,reject)=>{
       const tx=db.transaction(stores,mode);
       let result,reason;
       tx.oncomplete=()=>resolve(result);
       tx.onabort=()=>reject(reason||tx.error||Error('本机存储操作已中止'));
       function abort(error){reason=error;tx.abort()}
       try{run(name=>tx.objectStore(name),data=>{result=data},abort)}
       catch(e){abort(e)}
     })
   }finally{db.close()}
 }
 const list=()=>transaction(['cards'],'readonly',(store,finish)=>{
   const req=store('cards').getAll();req.onsuccess=()=>finish(req.result.sort((a,b)=>b.time-a.time||b.id-a.id))
 });
 const payload=id=>transaction(['models'],'readonly',(store,finish)=>{
   const req=store('models').get(id);req.onsuccess=()=>finish(req.result)
 });
 const remove=id=>transaction(['cards','models'],'readwrite',store=>{
   store('cards').delete(id);store('models').delete(id)
 });
 function write(meta,model){
   return transaction(['cards','models'],'readwrite',(store,finish,abort)=>{
     const cards=store('cards'),count=cards.count();
     count.onsuccess=()=>{
       if(count.result>=LIMIT)return abort(Error('本机已保存 8 个项目。请在最近项目中手动删除不再使用的项目。'));
       const added=cards.add(meta);
       added.onsuccess=()=>{
         try{store('models').add(model,added.result);finish(added.result)}
         catch(e){abort(e)}
       }
     }
   })
 }
 function explain(err){
   if(err.name==='QuotaExceededError')return '可用存储空间不足。请先保存 GLB 文件，再清理不需要的本机项目。';
   if(['SecurityError','InvalidStateError','NotAllowedError'].includes(err.name))return '本机项目存储不可用，请检查 WebView2 的本地数据权限。';
   return err.message||'无法访问本机项目，请重试'
 }
 function popup(id,title){
   const d=element('dialog');d.id=id;d.className='lsProjects';d.setAttribute('aria-labelledby',id+'Title');
   const box=element('div'),header=element('div'),titleEl=element('h2',title),back=element('button','×');
   const body=element('div'),status=element('div'),foot=element('div');
   header.className='lpHeader';titleEl.id=id+'Title';back.className='lpExit';back.setAttribute('aria-label','关闭');
   body.className='lpBody';foot.className='lpFoot';status.className='lpState';status.setAttribute('role','status');
   header.append(titleEl,back);box.append(header,body,status,foot);d.append(box);
   const dismiss=()=>{if(!box.inert)d.close()};
   back.onclick=dismiss;
   d.onkeydown=e=>{
     e.stopPropagation();
     if(e.key==='Escape'){e.preventDefault();dismiss()}
   };
   d.oncancel=e=>{if(box.inert)e.preventDefault()};
   const urls=[];
   function clear(){for(const url of urls)URL.revokeObjectURL(url);urls.length=0}
   function image(blob){
     const img=element('img');img.alt='';img.draggable=false;
     const url=URL.createObjectURL(blob);urls.push(url);img.src=url;return img
   }
   function busy(flag,text=''){
     box.inert=flag;d.dataset.ready=flag?'0':'1';
     d.setAttribute('aria-busy',String(flag));status.classList.remove('error');status.textContent=text
   }
   function failed(error){busy(false,explain(error));status.classList.add('error')}
   d.onclose=()=>{clear();d.remove()};
   document.body.append(d);d.showModal();
   return {d,body,foot,header,status,back,box,busy,failed,dismiss,image,clear}
 }
 function button(text,id,action,style=''){
   const b=element('button',text);b.id=id;b.onclick=action;b.className=style;return b
 }
 root.LSProjects=function({flow,notify}){
   function save(){
     if(document.querySelector('dialog.lsProjects[open]'))return;
     const ctx=flow.context(),mesh=ctx?.mesh;
     if(!mesh||!ctx.glb?.byteLength){notify('请先在影棚生成或打开商品模型');return}
     const state=mesh.snapshot(),name=mesh.getState().name||'摄影项目';
     const {d,body,foot,busy,failed,dismiss,box}=popup('lsProjectSave','保存本机项目');
     const caption=element('label','项目名称'),field=element('input');
     const note=element('p','将保存当前模型、机位、布光和背景设置'+(state.background?.id==='custom'?'、自选背景图片':'')+(ctx.original?'、关联的原图':'')+'。每次保存都新增一份快照，最多保留 8 份。');
     caption.htmlFor=field.id='lsProjectName';field.maxLength=48;field.autocomplete='off';
     field.value=name.replace(/\.glb$/i,'').slice(0,48);field.placeholder='输入项目名称';
     const confirm=button('保存项目','lsProjectConfirm',async()=>{
       if(box.inert)return;
       const title=field.value.trim();
       if(!title){failed(Error('请输入项目名称'));field.focus();return}
       busy(true,'正在生成当前机位预览…');
       try{
         // The image belongs to this snapshot, independent of the live texture cache.
         const background=state.background?root.LSBackdrops.blob(state.background):null;
         checkBackground(state,background);
         const [a,b]=state.aspect.split(':').map(Number),k=440/Math.max(a,b);
         const preview=await mesh.render(state,Math.round(a*k),Math.round(b*k));
         if(!d.open)return;
         busy(true,'正在写入本机项目…');
         const glb=new Blob([ctx.glb],{type:'model/gltf-binary'});
         await write({title,preview,state,category:LSSubject.saved(mesh),time:Date.now(),size:glb.size},
           {glb,original:ctx.original instanceof Blob?ctx.original:null,background});
         d.close();notify('已保存本机项目 · '+title)
       }catch(e){failed(e)}
     },'primary');
     field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();confirm.click()}};
     body.append(caption,field,note);foot.append(button('取消','lsProjectCancel',dismiss,'secondary'),confirm);
     busy(false);field.focus();field.select();return d
   }
   function open(){
     if(document.querySelector('dialog.lsProjects[open]'))return;
     const ui=popup('lsProjectLibrary','最近项目');
     const {d,body,foot,header,busy,failed,dismiss,box}=ui;
     const count=element('span');count.className='lpCount';header.insertBefore(count,ui.back);
     const grid=element('div');grid.className='lpGrid';
     const check=element('div');check.className='lpCheck';check.hidden=true;
     const back=button('返回','lsProjectBack',dismiss,'secondary');
     const help=element('p','项目保存在这台电脑上。打开项目会替换影棚中的当前模型。');
     body.append(grid,check);foot.append(help,back);
     async function reopen(meta){
       if(box.inert)return;
       busy(true,'正在打开 '+meta.title+'…');
       try{
         const obj=await payload(meta.id);
         if(!obj?.glb)throw Error('该项目已删除或缺少模型，请重新打开最近项目');
         // Older snapshots have no background field and use the model's default.
         checkBackground(meta.state,obj.background);
         if(meta.state.background)await root.LSBackdrops.restore(meta.state.background,obj.background||null);
         const buffer=await obj.glb.arrayBuffer();
         if(!d.open)return;
         await flow.reopen(buffer,meta.title,obj.original||null,meta.category);
         flow.context().mesh.apply(meta.state,{restore:true});
         d.close();notify('已打开 · '+meta.title)
       }catch(e){failed(e)}
     }
     function confirmDelete(meta,from){
       if(box.inert)return;
       busy(false);grid.hidden=true;check.hidden=false;foot.hidden=true;
       const ask=element('h3','删除「'+meta.title+'」？'),detail=element('p','将永久删除这份快照中的模型、拍摄设置和关联照片。已导出的文件不会受到影响。');
       const cancel=button('保留项目','lsProjectKeep',()=>{
         check.hidden=true;grid.hidden=false;foot.hidden=false;busy(false);from.focus()
       },'secondary');
       const erase=button('确认删除','lsProjectRemove',async()=>{
         if(box.inert)return;
         busy(true,'正在删除这份快照…');
         try{await remove(meta.id);await render()}
         catch(e){failed(e)}
       },'secondary');
       check.replaceChildren(ask,detail,cancel,erase);cancel.focus()
     }
     async function render(){
       busy(true,'正在读取本机项目…');
       try{
         const records=await list();
         if(!d.open)return;
         grid.replaceChildren();ui.clear();check.hidden=true;foot.hidden=false;grid.hidden=false;
         count.textContent=records.length+' / '+LIMIT;
         if(!records.length){
           const empty=element('div');empty.className='lpEmpty';
           const start=id=>{d.close();document.getElementById(id).click()};
           empty.append(element('h3','还没有保存的项目'),element('p','在商品影棚中保存项目，即可在这里继续上次的拍摄。'),
             button('从照片开始','lsProjectCapture',()=>start('launchFlow'),'primary'),
             button('打开 GLB','lsProjectImport',()=>start('openMesh'),'secondary'));
           grid.append(empty)
         }
         for(const meta of records){
           const card=element('div'),launch=element('button'),title=element('b',meta.title),stamp=element('small');
           launch.dataset.projectOpen=meta.id;launch.title='打开 · '+meta.title;launch.onclick=()=>reopen(meta);
           stamp.textContent=new Date(meta.time).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
           const info=element('div');info.className='lpMeta';
           const erase=element('button','删除');erase.dataset.projectDelete=meta.id;
           erase.setAttribute('aria-label','删除 '+meta.title);erase.onclick=()=>confirmDelete(meta,erase);
           launch.append(ui.image(meta.preview),title);info.append(stamp,erase);
           card.append(launch,info);grid.append(card)
         }
         busy(false);back.focus()
       }catch(e){failed(e)}
     }
     render();return d
   }
   return {save,open}
 }
})(globalThis);
