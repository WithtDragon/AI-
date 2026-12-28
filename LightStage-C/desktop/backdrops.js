// Desktop-only plate library. No file paths, image bytes or data URLs go into shot parameters.
(function(root){
 'use strict';
 const titles={gold:'黑金绸缎',ice:'冰川琉璃',dawn:'晨光木台',ivory:'象牙白廊',ocean:'深海光影'};
 const urls={gold:'@art(bggold)',ice:'@art(bgice)',dawn:'@art(bgdawn)',ivory:'@art(bgivory)',ocean:'@art(bgocean)'};
 const names=Object.keys(titles),loaded=new Map(),imports=new Map();
 const isPhoto=id=>names.includes(id);
 const limit=(v,lo,hi,def)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,Math.round(v))):def;
 function normalize(source){
   const b=source||{},id=[...names,'studio','custom','solid'].includes(b.id)?b.id:'auto';
   const clean={id,color:/^#[a-f0-9]{6}$/i.test(b.color)?b.color:'#ffffff',
     zoom:limit(b.zoom,100,200,100),x:limit(b.x,-100,100,0),y:limit(b.y,-100,100,0),
     blur:limit(b.blur,0,24,0),light:limit(b.light,40,150,100)};
   if(id==='custom'&&typeof b.key==='string'&&/^[a-z0-9_-]{1,72}$/i.test(b.key))clean.key=b.key;
   if(id==='auto'&&isPhoto(b.look))clean.look=b.look;
   return clean
 }
 function resolve(raw,look){
   const b=normalize(raw);
   const id=b.id==='auto'?(isPhoto(b.look||look)?b.look||look:'studio'):b.id;
   if(id==='custom'){
     const record=imports.get(b.key);
     return record?{id,image:record.image}:{id:'studio',image:null}
   }
   return {id,image:loaded.get(id)||null}
 }
 async function decode(src){
   const im=new Image();im.src=src;
   try{await im.decode()}catch{throw Error('无法读取图片，请使用完整的 JPG、PNG 或 WebP 文件。')}
   return im
 }
 const ready=Promise.all(names.map(async id=>loaded.set(id,await decode(urls[id]))));
 ready.catch(()=>console.warn('摄影背景解码失败'));
 const blob=bg=>bg?.id==='custom'?imports.get(bg.key)?.blob||null:null;
 async function restore(bg,file){
   const b=normalize(bg);
   if(b.id!=='custom')return;
   if(!b.key||!(file instanceof Blob)||file.size>20*1024*1024)throw Error('无效的自选背景图片');
   if(imports.has(b.key))return;
   const src=URL.createObjectURL(file);
   try{
     const im=await decode(src);
     if(im.naturalWidth*im.naturalHeight>32000000||Math.max(im.naturalHeight,im.naturalWidth)>12000)
       throw Error('背景尺寸过大，请使用 3200 万像素以内、长边不超过 12000 像素的图片。');
     // Keep the original blob in the local project. Bound GPU/canvas use for large photos.
     let image=im;
     const k=Math.min(1,3840/Math.max(im.naturalWidth,im.naturalHeight));
     if(k<1){
       const cv=document.createElement('canvas');
       cv.width=Math.max(1,Math.round(k*im.naturalWidth));cv.height=Math.max(1,Math.round(k*im.naturalHeight));
       const g=cv.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(im,0,0,cv.width,cv.height);
       image=await decode(cv.toDataURL('image/png'))
     }
     imports.set(b.key,{image,blob:file})
   }finally{URL.revokeObjectURL(src)}
 }
 async function importFile(file){
   if(!file||file.size>20*1024*1024)throw Error('请选择 20 MB 以内的图片。');
   const h=new Uint8Array(await file.slice(0,12).arrayBuffer());
   const kind=h[0]===255&&h[1]===216&&h[2]===255?'image/jpeg':
     h[0]===137&&h[1]===80&&h[2]===78&&h[3]===71?'image/png':
     String.fromCharCode(...h.slice(0,4),...h.slice(8,12))==='RIFFWEBP'?'image/webp':null;
   if(!kind)throw Error('仅支持 JPG、PNG 和 WebP 图片。');
   const b=normalize({id:'custom',key:crypto.randomUUID()});
   await restore(b,file.slice(0,file.size,kind));return b
 }
 const controls=[['zoom','缩放',100,200,'%'],['light','亮度',40,150,'%'],['x','左右',-100,100,''],['y','上下',-100,100,''],['blur','虚化',0,24,'']];
 function element(tag,text){
   const e=document.createElement(tag);if(text!==undefined)e.textContent=text;
   return e
 }
 function edit({initial,look,render,commit,info='更换背景会保留商品、机位和灯光。',sample=false}){
   if(document.getElementById('bgEditor'))return;
   const dialog=element('dialog');dialog.id='bgEditor';dialog.setAttribute('aria-labelledby','bgHeading');
   dialog.innerHTML='<div class="bgTitle"><h2 id="bgHeading">更换背景</h2><span id="bgCurrent"></span><div class="spacer"></div><button id="bgClose" aria-label="取消更换背景">×</button></div>'+
   '<div class="bgBody"><div class="bgStage"><div id="bgFrame"><span id="bgWait">正在试拍…</span><canvas id="bgProof" hidden></canvas></div><div class="bgDesc"><span id="bgInfo"></span><button id="bgCheck" aria-pressed="false">查看原背景</button></div></div>'+
   '<div class="bgPane"><div id="bgModes"><button data-plate="auto">跟随风格</button><button data-plate="studio">原布景</button><button data-plate="solid">纯色</button></div>'+
   '<div id="bgPhotos"></div><input id="bgFile" type="file" accept="image/png,image/jpeg,image/webp" hidden>'+
   '<div id="bgColors" hidden><label>自定颜色<input type="color" id="bgColor"></label></div>'+
   '<section id="bgModify"><div class="bgLabel">背景调整<button id="bgReset">重置</button></div><div id="bgControls"></div></section></div></div>'+
   '<div class="bgBottom"><span id="bgStatus" role="status"></span><button id="bgCancel">取消</button><button id="bgOk" disabled>应用背景</button></div>';
   const $=id=>dialog.querySelector('#bg'+id);
   let draft=normalize(initial),before=false,seq=0,running=false,working=false,closed=false;
   const temporary=new Set();
   function finish(ok){
     if(closed)return;
     closed=true;seq++;
     for(const key of temporary)if(!ok||draft.key!==key)imports.delete(key);
     dialog.close();dialog.remove()
   }
   dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false)});
   dialog.addEventListener('keydown',e=>e.stopPropagation());
   $('Close').onclick=$('Cancel').onclick=()=>finish(false);
   $('Ok').onclick=()=>{
     if(before||working||$('Ok').disabled)return;
     try{commit(normalize(draft));finish(true)}
     catch(e){$('Status').textContent=e.message}
   };
   function select(id){
     if(working)return;
     if(id==='custom')return $('File').click();
     draft=normalize({id,color:draft.color});refresh()
   }
   for(const id of names.concat('custom')){
     const b=element('button');b.dataset.plate=id;
     b.append(element('span',titles[id]||'＋ 本地图片'));
     if(isPhoto(id))b.style.backgroundImage='url("'+urls[id]+'")';
     $('Photos').append(b)
   }
   const buttons=[...dialog.querySelectorAll('[data-plate]')];
   for(const b of buttons)b.onclick=()=>select(b.dataset.plate);
   $('File').onchange=async e=>{
     const file=e.target.files[0];e.target.value='';if(!file||working)return;
     working=true;$('Status').textContent='正在读取本地图片…';$('Ok').disabled=true;
     try{
       const next=await importFile(file);
       if(closed){imports.delete(next.key);return}
       temporary.add(next.key);draft=next;working=false;refresh()
     }catch(err){
       working=false;$('Status').textContent=err.message;$('Ok').disabled=before||dialog.dataset.ready!=='1'
     }
   };
   for(const color of ['#ffffff','#f4ede3','#d5e1eb','#cdd3c1','#243749','#111111']){
     const b=element('button');b.style.background=color;b.title=color;b.setAttribute('aria-label',color);
     b.onclick=()=>{draft.color=color;refresh()};$('Colors').append(b)
   }
   $('Color').oninput=e=>{draft.color=e.target.value;refresh()};
   for(const [key,name,min,max,unit] of controls){
     const label=element('label',name),input=element('input'),out=element('output');
     input.type='range';input.min=min;input.max=max;input.id='bg_'+key;
     input.oninput=()=>{draft[key]=+input.value;refresh()};
     label.append(out,input);$('Controls').append(label)
   }
   $('Reset').onclick=()=>{
     draft=normalize({id:draft.id,key:draft.key,color:draft.color});refresh()
   };
   $('Check').onclick=()=>refresh(!before);
   async function pump(){
     if(running||closed)return;
     running=true;
     let id;
     do{
       await new Promise(r=>requestAnimationFrame(r));
       if(closed)break;
       id=seq;
       const cv=element('canvas');
       try{
         await ready;
         await render(before?normalize(initial):normalize(draft),cv);
         if(closed||id!==seq)continue;
         cv.id='bgProof';cv.setAttribute('aria-label','换景预览');$('Proof').replaceWith(cv);
         dialog.dataset.ready='1';$('Wait').hidden=true;$('Ok').disabled=before||working
       }catch(e){
         if(!closed&&id===seq){$('Status').textContent=e.message;$('Wait').hidden=true;dialog.dataset.ready='error'}
       }
     }while(!closed&&id!==seq);
     running=false
   }
   function refresh(original=false){
     before=original;seq++;dialog.dataset.ready='0';$('Ok').disabled=true;
     const infoPlate=resolve(draft,look);
     const chosen=titles[infoPlate.id]||({studio:'原布景',solid:'纯色',custom:'本地图片'})[infoPlate.id];
     $('Current').textContent=before?'调整前':(draft.id==='auto'?'自动 · ':'')+chosen;
     $('Check').setAttribute('aria-pressed',String(before));$('Check').textContent=before?'返回新背景':'查看原背景';
     for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.plate===draft.id));
     const custom=dialog.querySelector('[data-plate=custom] span');
     custom.textContent=draft.id==='custom'?'↻ 更换图片':'＋ 本地图片';
     $('Colors').hidden=draft.id!=='solid';
     $('Color').value=draft.color;
     $('Modify').hidden=['solid','studio'].includes(infoPlate.id);
     for(const [key,,,,unit] of controls){
       const input=$('_'+key);input.value=draft[key];input.previousElementSibling.textContent=draft[key]+unit
     }
     $('Status').textContent=draft.id==='custom'?(sample?'自选图片仅本次样瓶会话有效，导出 PNG 会保留背景。':'点「保存项目」可将图片存到本机项目。'):
       draft.id==='auto'?'切换摄影方案时自动匹配背景。':draft.id==='studio'?'保留影棚原有的背景与光影。':'背景已独立选择，切换风格也会保留。';
     $('Info').textContent=info;$('Wait').hidden=!$('Proof').hidden;
     pump()
   }
   document.body.append(dialog);dialog.showModal();refresh()
 }
 function request(text,current){
   const q=text.replace(/\s/g,'');
   if(!q.includes('背景'))return null;
   const keyed=[['auto',/自动|跟随|匹配风格/],['studio',/原布景|原背景|原来|原始/],
     ['solid',/纯白|白色|白底|纯黑|黑色|纯色/],['gold',/黑金|绸缎/],['ice',/冰川|冰雪|冰蓝|雪山|冷调/],
     ['dawn',/树影|晨光|自然|木台|暖阳|晨曦/],['ivory',/奶油|极简|白廊|米白|拱门/],['ocean',/深海|海底|海洋|水波/]];
   const hit=keyed.find(([,rx])=>rx.test(q));
   const b=hit?normalize({id:hit[0],color:/黑色|纯黑/.test(q)?'#111111':'#ffffff'}):normalize(current);
   let changed=!!hit;
   if(/虚化|模糊/.test(q)){b.blur=/取消|不要|去掉|清晰/.test(q)?0:b.blur+6;changed=true}
   if(/背景[^，。]{0,5}(暗|亮)/.test(q)){b.light+=q.includes('暗')?-15:15;changed=true}
   return changed?normalize(b):null
 }
 root.LSBackdrops={ready,normalize,resolve,blob,restore,edit,importFile,request,titles}
})(globalThis);
