'use strict';
const $=id=>document.getElementById(id);
const keys=['front','left','back','right'],label={front:'正面',left:'左侧',back:'背面',right:'右侧'};
const photos={},original={},dims={},slots={};let remote={phase:'loading'},busy=false,current='',delay=null,ignore='',offline=false;
const video=$('video'),canvas=$('crop');
function warn(msg=''){$('alert').textContent=msg;$('alert').hidden=!msg}
function preview(src){return new Promise((ok,bad)=>{const img=new Image();img.onload=()=>ok(img);img.onerror=()=>bad(Error('无法读取图片。请用 JPEG 或 PNG 重试。'));img.src=src})}
function fileUrl(f){return new Promise((ok,bad)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>bad(Error('无法读取文件'));r.readAsDataURL(f)})}
function raster(img,w,h,x=0,y=0){
 const scale=Math.min(2100/Math.max(w,h),1),c=document.createElement('canvas');
 c.width=Math.ceil(w*scale);c.height=Math.ceil(h*scale);
 const context=c.getContext('2d');context.imageSmoothingQuality='high';context.drawImage(img,x,y,w,h,0,0,c.width,c.height);return c.toDataURL('image/png')
}
function setPhoto(k,data,orig=true){
 if(orig)original[k]=data;photos[k]=data;
 const card=slots[k];card.size.classList.remove('warn');card.size.title='';card.image.src=data;card.image.hidden=false;card.drop.classList.add('filled');card.del.hidden=card.crop.hidden=false;
 card.image.onload=()=>{dims[k]=card.image.naturalWidth+'×'+card.image.naturalHeight;card.size.textContent=dims[k]};
 $('shot_'+k).classList.add('got');refresh()
}
function remove(k){
 delete photos[k];delete original[k];delete dims[k];const d=slots[k];
 d.drop.classList.remove('filled','mask');d.image.hidden=d.del.hidden=d.crop.hidden=d.incl.hidden=true;d.image.removeAttribute('src');d.pick.value='';d.size.textContent='';d.size.classList.remove('warn');d.size.title='';$('shot_'+k).classList.remove('got')
}
async function add(k,f){
 if(!f)return;
 let img=null,url='';
 try{
  if(f.size>52*1024*1024)throw Error('源文件超过 52 MB。请压缩后再试。');
  url=URL.createObjectURL(f);img=await preview(url);
  if(img.width*img.height>85000000||Math.min(img.width,img.height)<40)throw Error('照片过大或过小。请使用清晰的普通照片。');
  const data=img.width<=2100&&img.height<=2100&&['image/png','image/jpeg','image/webp','image/bmp'].includes(f.type)&&f.size<15800000?await fileUrl(f):raster(img,img.width,img.height);
  if(data.length>24000000)throw Error('照片过大，请压缩后再试。');
  setPhoto(k,data)
 }finally{if(url)URL.revokeObjectURL(url)}
}
async function receive(files,first){
 if(busy||['masks','prepare','generate','finish','done'].includes(remote.phase)&&ignore!==remote.job)return;
 busy=true;refresh();warn();
 try{
  const list=Array.from(files),order=first?[first,...keys.filter(k=>k!==first&&!photos[k])]:keys.filter(k=>!photos[k]);
  if(list.length>order.length)throw Error('可用位置不够。请先清空，或点一张图替换。');
  const assignment=list.map(f=>({f,k:keys.find(k=>new RegExp('^('+k+'|'+label[k]+')(\\.|_|-|$)','i').test(f.name))}));
  let useNames=!first&&assignment.every(a=>a.k&&order.includes(a.k))&&new Set(assignment.map(a=>a.k)).size===list.length;
  for(let i=0;i<list.length;i++)await add(useNames?assignment[i].k:order[i],list[i]);
  if(!useNames&&list.length>1)warn('照片按选择顺序放入，请确认各角度。拖动两张照片可以交换位置。')
 }catch(e){warn(e.message)}finally{busy=false;refresh()}
}
for(const k of keys){
 const el=document.createElement('div');el.className='slot';
 el.innerHTML='<div class="slotTop"><strong>'+label[k]+'<small class="'+(k==='front'?'req':'')+'">'+(k==='front'?'必选':'可选')+'</small></strong><button class="flat del" aria-label="删除'+label[k]+'" hidden>×</button></div>'+
 '<button class="drop" aria-label="选择'+label[k]+'"><svg><use href="#plus"/></svg><span>添加照片</span><img alt="'+label[k]+'" hidden></button><input id="'+k+'" type="file" accept="image/jpeg,image/png,image/webp,image/bmp" hidden>'+
 '<div class="slotBottom"><span></span><button class="flat" hidden>裁剪</button><label hidden><input type="checkbox" checked><b style="font-weight:400">使用</b></label></div>';
 $('cards').append(el);
 let d=sel=>el.querySelector(sel);
 const pick=$(k),drop=d('.drop'),image=d('img'),del=d('.del'),crop=d('.slotBottom button'),incl=d('.slotBottom label'),size=d('.slotBottom span'),check=d('label input');
 slots[k]={drop,pick,image,del,crop,incl,size,check};
 del.onclick=()=>{remove(k);warn();refresh()};crop.onclick=()=>cropStart(k).catch(e=>warn(e.message));
 drop.onclick=()=>pick.click();pick.onchange=()=>{receive(pick.files,k);pick.value=''};
 drop.ondragover=e=>{e.preventDefault();if(!drop.disabled)drop.classList.add('over')};drop.ondragleave=()=>drop.classList.remove('over');
 image.ondragstart=e=>{if(drop.disabled){e.preventDefault();return}e.dataTransfer.setData('text/x-ls-view',k)};
 drop.ondrop=e=>{
  e.preventDefault();drop.classList.remove('over');if(drop.disabled)return;
  const other=e.dataTransfer.getData('text/x-ls-view');
  if(keys.includes(other)&&photos[other]&&k!==other){
    const a=photos[k],b=original[k];original[k]=original[other];setPhoto(k,photos[other],false);
    if(a){original[other]=b;setPhoto(other,a,false)}else remove(other);warn();refresh()
  }else if(e.dataTransfer.files.length)receive(e.dataTransfer.files,k)
 };
 const b=document.createElement('button');b.id='shot_'+k;b.textContent=label[k];b.onclick=()=>{
  if(video.readyState<2||video.seeking||!video.videoWidth)return;video.pause();
  setPhoto(k,raster(video,video.videoWidth,video.videoHeight));warn()
 };$('shots').append(b);
}
$('batch').onclick=()=>$('multi').click();
$('multi').onchange=()=>{receive($('multi').files);$('multi').value=''};
$('clear').onclick=()=>{for(const k of keys)remove(k);warn();releaseVideo();refresh()};
$('help').onclick=()=>$('guide').showModal();
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
let movieUrl='';
function releaseVideo(){video.pause();if(movieUrl){video.removeAttribute('src');video.load();URL.revokeObjectURL(movieUrl);movieUrl=''}}
$('openVideo').onclick=()=>{if(movieUrl)$('pick').showModal();else $('movie').click()};
$('movie').onchange=()=>{
 const f=$('movie').files[0];if(!f)return;releaseVideo();warn();movieUrl=URL.createObjectURL(f);video.src=movieUrl;
 $('movie').value='';$('pick').showModal()
};
$('pick').onclose=()=>video.pause();video.onerror=()=>{if(!movieUrl)return;$('pick').close();warn('浏览器无法播放这个视频。可改用 H.264 的 MP4，或直接选择照片。');releaseVideo()};
video.ontimeupdate=video.onloadedmetadata=()=>{$('clock').textContent=video.currentTime.toFixed(2)+' / '+(video.duration||0).toFixed(2)+' 秒'};
$('prev').onclick=()=>{video.pause();video.currentTime=Math.max(0,video.currentTime-.1)};
$('next').onclick=()=>{video.pause();video.currentTime=Math.min(video.duration,video.currentTime+.1)};
let cropKey,source,anchor,rect;
async function cropStart(k){
 source=await preview(original[k]);cropKey=k;canvas.width=source.width;canvas.height=source.height;anchor=null;rect=null;$('confirmCrop').disabled=true;
 canvas.getContext('2d').drawImage(source,0,0);$('cropDialog').showModal()
}
function point(e){let b=canvas.getBoundingClientRect();return [Math.round(Math.max(0,Math.min(1,(e.clientX-b.left)/b.width))*canvas.width),Math.round(Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))*canvas.height)]}
canvas.onpointerdown=e=>{anchor=point(e);canvas.setPointerCapture(e.pointerId)};
canvas.onpointermove=e=>{
 if(!anchor)return;
 const [x,y]=point(e),[a,b]=anchor,w=Math.abs(a-x),h=Math.abs(b-y),ox=Math.min(a,x),oy=Math.min(b,y);
 const c=canvas.getContext('2d');c.clearRect(0,0,canvas.width,canvas.height);c.drawImage(source,0,0);
 c.fillStyle='#090d10a3';c.fillRect(0,0,canvas.width,canvas.height);c.clearRect(ox,oy,w,h);
 if(w*h>0)c.drawImage(source,ox,oy,w,h,ox,oy,w,h);
 c.lineWidth=Math.max(1,canvas.width/250);c.strokeStyle='#adf1e3';c.strokeRect(ox,oy,w,h);
 rect=[w,h,ox,oy];$('confirmCrop').disabled=Math.min(w,h)<50
};
canvas.onpointerup=canvas.onpointercancel=()=>anchor=null;
$('uncrop').onclick=()=>{setPhoto(cropKey,original[cropKey],false);$('cropDialog').close()};
$('confirmCrop').onclick=()=>{if(!rect)return;setPhoto(cropKey,raster(source,...rect),false);$('cropDialog').close()};
function showMasks(s){
 current=s.job;
 for(const k of keys){
  let d=slots[k],info=s.masks[k];if(!info){if(s.rejected?.[k]){d.del.hidden=d.crop.hidden=d.incl.hidden=true;d.size.textContent='已剔除';d.size.title=s.rejected[k];d.size.classList.add('warn')}else remove(k);continue}
  const bad=s.problem.includes(k);
  d.image.src=s.job+'/input/'+k+'.png';d.image.hidden=false;d.drop.classList.add('filled','mask');d.del.hidden=d.crop.hidden=true;
  d.incl.hidden=false;d.check.disabled=k==='front'||s.phase!=='masks';d.check.checked=s.views?s.views.includes(k):!bad||k==='front';
  d.incl.classList.toggle('warn',bad);d.incl.querySelector('b').textContent=bad?'需检查':'使用';
 }
}
function results(s){
 const a=s.summary,b=s.report;$('jobID').textContent=s.job;$('folder').textContent='outputs / GS7 / builds / '+s.job;
 $('viewCount').textContent=a.views.map(v=>label[v][0]).join(' · ');$('faces').textContent=a.faces.toLocaleString();
 $('secs').textContent=a.elapsed.toFixed(1)+' 秒';$('sealed').textContent=a.watertight?'封闭':'有开口';
 for(const [id,file] of Object.entries({preview:'Preview.html',optics:'Optical.html',raw:'Hunyuan_raw.glb',tinted:'Photo_color.glb',blend:'LightStage_Auto.blend'}))$(id).href=s.job+'/'+file;
 $('optics').hidden=!b.optical;$('blend').hidden=!b.blend;
 $('caution').textContent=(b.optical?'光学预览用照片与初模拟合喷雾瓶模板。内构、折射率和壁厚为估计值。':s.mode==='bottle'?'未完成瓶型拟合，已保留普通网格。':'')+'投色会带入原光影，文字和透明处可能失真。'+(a.watertight?'':'网格有开口，需修复。')+(b.blend_error||'')
}
function reset(all){
 ignore=remote.job||'';current='';remote={phase:'ready'};
 for(const k of keys){
  if(all||!photos[k])remove(k);else{
   let d=slots[k];d.drop.classList.remove('mask');d.incl.hidden=true;setPhoto(k,photos[k],false)
  }
 }
 if(all)releaseVideo();warn();refresh()
}
function refresh(){
 const s=remote,ph=s.phase,processing=['prepare','generate','finish'].includes(ph),done=ph==='done',masks=ph==='masks',locked=processing||busy||done||masks;
 $('local').classList.toggle('good',!offline&&!['loading','unavailable'].includes(ph));
 $('local').querySelector('span').textContent=offline?'连接中断':ph==='loading'?'校验模型':ph==='unavailable'?'模型不可用':'本机运行';
 if(s.masks&&s.job!==current)showMasks(s);
 if(done)results(s);
 $('result').hidden=!done;$('route').hidden=done;
 for(const k of keys){let d=slots[k];d.drop.disabled=d.del.disabled=d.crop.disabled=locked;
  d.pick.disabled=locked;if(!d.incl.hidden)d.check.disabled=!masks||k==='front'||busy}
 for(const id of ['batch','openVideo','quality','auto','fromA'])$(id).disabled=locked;
 if(!Object.keys(photos).length)$('captureNote').hidden=true;
 document.querySelector('fieldset').disabled=locked;
 $('clear').disabled=locked||!Object.keys(photos).length;
 $('go').disabled=offline||busy||['loading','unavailable'].includes(ph)||processing||!done&&!masks&&!photos.front;
 $('go').querySelector('span').textContent=done?'新建模型':processing?'正在处理…':masks?'开始建模':$('auto').checked?'检测并建模':'检测主体';
 $('edit').hidden=busy||!(masks||done||ph==='error');
 $('bar').hidden=!processing;$('bar').firstElementChild.style.width=(s.value||0)*100+'%';
 $('tip').classList.toggle('warn',!!s.problem?.length&&masks);
 $('tip').textContent=masks?(s.problem.length?'请核对 '+s.problem.map(k=>label[k]).join('、')+'。触边或比例异常的角度默认不选，重复和无效照片已剔除。':'检查主体是否完整。不合格的角度可取消勾选。'):done?'本次使用的产品轮廓，可在输出目录复查。':processing?'正在本机处理。请保留启动窗口。':photos.front?'可以裁剪或交换角度，正面文字尽量朝向相机。':'拖到对应位置，或一次选择 1–4 张照片。';
 $('status').classList.toggle('warn',ph==='error'||ph==='unavailable'||offline);
 $('status').textContent=offline?'请重新双击 LightStage_Build.cmd。':busy?'正在准备输入…':processing?s.caption+' · '+Math.round(s.seconds||0)+' 秒':ph==='ready'?photos.front?'已选 '+Object.keys(photos).length+' 个视角':'先添加一张正面照片':s.caption||'正在连接…';
}
async function post(path,data){
 busy=true;warn();refresh();
 try{
  const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const j=await res.json();if(!res.ok)throw Error(j.error||'建模请求失败，请检查照片。');remote=j;ignore=''
 }catch(e){warn(e.message)}finally{busy=false;refresh();schedule(450)}
}
$('go').onclick=()=>{
 if(remote.phase==='done'){reset(true);return}
 if(remote.phase==='masks'){
  const views=keys.filter(k=>remote.masks[k]&&slots[k].check.checked);
  post('infer',{job:remote.job,views});return
 }
 const files={};for(const k of keys)if(photos[k])files[k]=photos[k].split(',')[1];
 post('prepare',{photos:files,mode:document.querySelector('input[name=mode]:checked').value,quality:$('quality').value,auto:$('auto').checked})
};
$('edit').onclick=()=>reset(false);$('auto').onchange=refresh;
function schedule(ms){clearTimeout(delay);delay=setTimeout(poll,ms)}
async function poll(){
 if(busy){schedule(900);return}
 const prev=remote;
 try{
  const res=await fetch('status',{cache:'no-store'});if(!res.ok)throw Error('server');
  const s=await res.json();offline=false;
  if(!busy&&remote===prev&&(!s.job||s.job!==ignore)){
   const fresh=remote.phase!==s.phase||remote.job!==s.job;remote=s;refresh();
   if(fresh&&s.phase==='done')$('result').scrollIntoView({behavior:'smooth',block:'nearest'});
   if(fresh&&s.phase==='error'&&s.masks){const message=s.caption;reset(false);warn(message)}
  }
 }catch(e){offline=true;refresh()}
 schedule(offline?3500:['ready','done','error','masks','unavailable'].includes(remote.phase)?2800:850)
}
refresh();poll();
