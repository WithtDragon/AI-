/* LightStage A. The sample project and the user's project are separate in-memory sessions. */
(function(ctx){
'use strict';
const $=id=>document.getElementById(id),icon=n=>'<svg aria-hidden="true"><use href="#i-'+n+'"/></svg>';
const {decide,names,modes}=CapturePlan, E=Examples;
const known={sample_known:'示例已知方向',user:'手动确认',appearance_estimate:'图像初判',paired_estimate:'两图对比初判',unresolved:'方向不确定'};
const demoURL=k=>'data:image/png;base64,'+E[k].data;
const shot=(k,desc='')=>'<img src="'+demoURL(k)+'" alt="'+(desc||E[k].name)+'">';
const currentHTML=(row)=>'<img src="'+row.item.url+'" alt="'+names[row.view]+'">';
const on=(id,fn)=>{$(id).onclick=fn;};
const dialog=$('dialog');
let serial=0,active=location.hash==='#mine'?'mine':'demo',plan,working=false,replaceId=null,msgTimer;
function fresh(demo){
  const seed=Array.from(crypto.getRandomValues(new Uint8Array(5)),x=>x.toString(16).padStart(2,'0')).join('');
  return {id:(demo?'soir07-':'capture-')+seed,version:0,items:[],selected:null,opts:{mode:'shape',back:false,top:false},demo,lastReady:null};
}
const sessions={mine:fresh(false),demo:fresh(true)};
const state=()=>sessions[active];
function flash(text,hold=false){
  clearTimeout(msgTimer);$('message').hidden=!text;$('message').textContent=text;
  if(!hold)msgTimer=setTimeout(()=>$('message').hidden=true,4200);
}
function close(){dialog.close();}
function open(title,body,css=''){
  dialog.className=css;$('dialogTitle').textContent=title;$('dialogBody').innerHTML=body;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
on('close',close);
dialog.addEventListener('click',e=>{
  const rect=dialog.getBoundingClientRect();
  if(e.target===dialog&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom))close();
});
function freeze(b){
  working=b;
  document.querySelector('main').inert=b;
  $('help').disabled=b;
}
const blobForCanvas=(c,type)=>new Promise((ok,err)=>c.toBlob(x=>x?ok(x):err(new Error('图像转换失败')),type,.965));
function scaled(img,width,height){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const c=canvas.getContext('2d',{willReadFrequently:true});
  c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.drawImage(img,0,0,width,height);
  return canvas;
}
async function readPic(file,example=null) {
  if(file.size>50*1024*1024)throw new Error('单张超过 50 MB，请先导出普通照片');
  if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error('请选 JPG、PNG 或 WebP 照片，HEIC 可先转成 JPG');
  const fingerprint=await CapturePack.digest(file);
  const reference=example||Object.keys(E).find(key=>E[key].hash===fingerprint)||null;
  const original=URL.createObjectURL(file);
  const img=new Image();img.src=original;
  try{
    await img.decode();
    const W=img.naturalWidth,H=img.naturalHeight;
    if(!W||!H||Math.max(W,H)>24000||W*H>80000000)throw new Error('尺寸过大或文件损坏，请使用普通照片');
    const f=256/Math.max(W,H),w=Math.max(4,Math.round(f*W)),h=Math.max(4,Math.round(f*H));
    const mini=scaled(img,w,h);
    const ev=BottleVision.describe(mini.getContext('2d').getImageData(0,0,w,h).data,w,h,W,H);
    // A known synthetic camera belongs only to its original pixels.
    if(example)ev.view=E[example].view;
    const factor=Math.min(1,3200/Math.max(W,H)),width=Math.max(1,Math.round(W*factor)),height=Math.max(1,Math.round(H*factor));
    const blob=reference?file:await blobForCanvas(scaled(img,width,height),file.type==='image/png'?'image/png':'image/jpeg');
    return {id:++serial,fingerprint,url:URL.createObjectURL(blob),blob,width,height,reference,example,ev,
      manual:null,ignored:false,override:false,prefer:false};
  }finally{URL.revokeObjectURL(original);}
}
async function fromExample(key){
  const bytes=Uint8Array.from(atob(E[key].data),c=>c.charCodeAt(0));
  return readPic(new Blob([bytes],{type:'image/png'}),key);
}
function dispose(item){URL.revokeObjectURL(item.url);}
function focusRow(session){
  const p=decide(session.items,session.opts);
  if(p.next.id&&['confirm','review'].includes(p.next.kind))session.selected=p.next.id;
}
function commit(session,refocus=true){
  session.version++;
  if(refocus)focusRow(session);
  if(state()===session){
    render();
    const eventData={session:active,...CapturePack.manifest(plan,session)};
    window.dispatchEvent(new CustomEvent('lightstage:capture-change',{detail:eventData}));
    // Hook for the team's modeling module. It is intentionally local and does not
    // send photos anywhere. Keep test images out of an automatic generation job.
    if(!plan.ready||session.demo||eventData.sample_only){session.lastReady=null;return;}
    const signature=JSON.stringify([plan.opts,plan.selected.map(r=>[r.item.fingerprint,r.view,r.source])]);
    if(session.lastReady===signature)return;
    session.lastReady=signature;
    const payload=CapturePack.bundle(plan,session);
    queueMicrotask(()=>{
      if(state()===session&&session.lastReady===signature)
        window.dispatchEvent(new CustomEvent('lightstage:capture-ready',{detail:payload}));
    });
  }
}
function pickRow(rowId){
  state().selected=rowId;render();
}
function install(session,item,id){
  const at=id?session.items.findIndex(x=>x.id===id):-1;
  if(at<0)session.items.push(item);
  else {dispose(session.items[at]);session.items.splice(at,1,item);}
  session.selected=item.id;
}
async function addDemo(key,id=null){
  if(working)return;
  const session=sessions.demo;
  try{
    freeze(true);const item=await fromExample(key);
    active='demo';install(session,item,id);commit(session);
  }catch(e){flash('示例加载失败，请重新打开完整页面。');console.error(e);}
  finally{freeze(false);}
}
async function importFiles(files,id=null){
  if(working||!files.length)return;
  if(files.length>12){flash('一次最多导入 12 张。建议先选最清楚的 1～2 张。');return;}
  const session=sessions.mine;
  if(session.items.length+files.length-(id?1:0)>24){flash('本次照片较多，请先移除重复或不用的照片。');return;}
  let successes=0,lastError='';
  try{
    freeze(true);
    for(let j=0;j<files.length;j++){
      flash('正在本机分析照片 '+(j+1)+' / '+files.length,true);
      try{
        const pic=await readPic(files[j]);install(session,pic,successes===0?id:null);successes++;
      }catch(e){lastError=e.name==='EncodingError'?'照片损坏或格式暂不支持':e.message;}
    }
    if(successes){active='mine';commit(session);}
    flash(lastError?(successes?'有照片未加入。':'')+lastError:'');
  }finally{freeze(false);}
}
function chooseFile(id=null,take=false){
  if(working)return;
  replaceId=id;
  const control=$(take?'take':'files');control.value='';
  if(!take)control.multiple=!id;
  control.click();
}
for(const name of ['files','take'])$(name).addEventListener('change',e=>{
  const files=Array.from(e.target.files||[]),id=replaceId;
  replaceId=null;e.target.value='';importFiles(files,id);
});
function addPicker(id=null,personal=false){
  if(state().demo&&!personal){
    open(id?'选择一张替换':'再试一个角度','<p>选一张示例，观察补拍建议如何变化。你可以只选一张。</p><div class="choiceGrid">'+
      Object.keys(E).map(k=>'<button class="choice" data-add="'+k+'">'+shot(k)+'<span>'+E[k].name+'</span></button>').join('')+
      '</div><button class="outlined" id="ownChoice">'+icon("upload")+'改用我的照片</button>');
    dialog.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{close();addDemo(b.dataset.add,id);});
    on('ownChoice',()=>{close();addPicker(null,true);});
  }else if(matchMedia('(pointer: coarse)').matches){
    open(id?'替换这张照片':'添加照片','<div class="dialogActions"><button class="primary" id="takeNow">'+icon('camera')+'拍照</button><button class="outlined" id="fromAlbum">'+icon('pic')+'从相册选取</button></div>');
    on('takeNow',()=>{close();chooseFile(id,true);});on('fromAlbum',()=>{close();chooseFile(id);});
  }else chooseFile(id);
}
const current=()=>plan.rows.find(r=>r.id===state().selected)||plan.rows[0];
const activeItem=id=>state().items.find(item=>item.id===id);
function remove(id){
  const session=state(),j=session.items.findIndex(f=>f.id===id);
  if(j<0)return;
  dispose(session.items[j]);session.items.splice(j,1);
  session.selected=session.items[Math.min(j,session.items.length-1)]?.id??null;commit(session);
}
function reset(){
  const isDemo=active==='demo';
  const clear=()=>{
    state().items.forEach(dispose);sessions[active]=fresh(isDemo);
    if(isDemo)addDemo('front');else commit(state());
  };
  if(isDemo||!state().items.length)return clear();
  open('清空本次照片？','<p>这会清除页面里的照片和方向选择，电脑或手机上的原文件会保留。</p><div class="dialogActions"><button class="outlined" id="cancel">取消</button><button class="primary" id="clear">清空</button></div>');
  on('clear',()=>{close();clear();});on('cancel',close);
}
function orientation(id){
  const row=plan.rows.find(r=>r.id===id);
  if(!row)return;
  const it=row.item;
  open('这张照片从哪里拍的？',
    '<div class="dialogRow"><img src="'+it.url+'" alt=""><div><strong>'+names[row.view]+'</strong><small>'+known[row.source]+'</small></div></div>'+
    '<p style="margin-top:13px">选择与照片最接近的方向。左右两边都算侧面，能同时看到正面和一侧时选斜侧面。</p>'+
    '<div class="choiceGrid">'+['front','side','oblique','back','top'].map(k=>'<button class="choice" aria-pressed="'+(k===row.view)+'" data-set="'+k+'">'+shot(k)+'<span>'+names[k]+'</span></button>').join('')+
    '<button class="choice" data-set="auto">'+icon('refresh')+(it.example?'恢复示例':'重新初判')+'</button></div>'+
    '<div class="dialogActions"><button class="outlined" id="ignore">'+(it.ignored?'重新纳入':'暂时不用')+'</button><button class="outlined" id="swap">替换这张</button></div>');
  dialog.querySelectorAll('[data-set]').forEach(b=>b.onclick=()=>{
    const v=b.dataset.set;it.manual=v==='auto'?null:v;it.ignored=false;
    close();commit(state());
  });
  on('ignore',()=>{it.ignored=!it.ignored;close();commit(state());});
  on('swap',()=>{close();addPicker(id);});
}
function enlarge(id){
  const row=plan.rows.find(r=>r.id===id);
  if(row)open(names[row.view]+'　'+row.item.width+' × '+row.item.height,currentHTML(row),'preview');
}
function review(id){
  const row=plan.rows.find(r=>r.id===id);if(!row)return;
  open('检查清晰度','<p>'+row.note+'。瓶盖、外轮廓和标签都够清楚时，可以保留这张。</p><img src="'+row.item.url+'" style="display:block;width:100%;max-height:45dvh;object-fit:contain;border-radius:9px;background:#e9e6e0" alt="待检查照片">'+
    '<div class="dialogActions"><button class="outlined" id="keep">仍然使用</button><button class="primary" id="swap">换一张</button></div>');
  on('keep',()=>{row.item.override=true;close();commit(state());});on('swap',()=>{close();addPicker(id);});
}

function render(){
  const s=state(),isDemo=s.demo;
  plan=decide(s.items,s.opts);
  const row=current(),focus=row?.item,n=plan.next;
  $('exampleBtn').setAttribute('aria-pressed',String(isDemo));$('myBtn').setAttribute('aria-pressed',String(!isDemo));
  $('myBtn').textContent='我的照片'+(sessions.mine.items.length?' '+sessions.mine.items.length:'');
  $('mode').value=s.opts.mode;$('back').checked=s.opts.back;$('top').checked=s.opts.top;
  ['pictureInner','badge','enlarge','reviewLine'].forEach(a=>$(a).hidden=!focus);
  $('empty').hidden=!!focus;
  $('stage').className='stage '+(focus?(focus.reference?'synthetic':'actual'):'');
  $('note').hidden=true;
  if(focus){
    if($('photo').getAttribute('src')!==focus.url)$('photo').src=focus.url;
    $('photo').alt=names[row.view]+'照片';
    $('badge').textContent=(isDemo?'示例 · SOIR 07':focus.reference?'合成样图':'我的照片')+'　'+(s.items.indexOf(focus)+1)+' / '+s.items.length;
    $('direction').textContent=names[row.view];$('source').textContent=known[row.source];
    $('pick').innerHTML=(row.status==='unconfirmed'?'选择方向':'修改方向')+icon('down');
    const notes={rejected:row.note,review:row.note,duplicate:'文件重复，只用一张',similar:row.note+'，只用一张',ignored:'已排除，不参与判断',spare:'备选照片，当前要求暂时用不到'};
    const note=notes[row.status];
    if(note){
      $('note').hidden=false;
      const canPrefer=row.status==='similar'&&row.view!=='unknown';
      const action=canPrefer?'优先用这张':row.status==='review'?'检查':row.status==='ignored'?'恢复':row.status==='rejected'?'替换':'';
      $('note').innerHTML=icon('info')+'<span>'+note+'</span>'+(action?'<button id="resolve">'+action+'</button>':'');
      if(action)on('resolve',()=>{
        if(canPrefer){s.items.forEach(f=>f.prefer=f.id===focus.id);commit(s);}
        else if(row.status==='review')review(row.id);
        else if(row.status==='ignored'){focus.ignored=false;commit(s);}
        else addPicker(row.id);
      });
    }
  }else $('photo').removeAttribute('src');
  $('stripTitle').textContent=(isDemo?'示例照片':'已导入')+' · '+s.items.length+' 张';
  $('restart').innerHTML=icon('refresh')+(isDemo?'重置示例':'清空');
  $('restart').hidden=!s.items.length&&!isDemo;
  $('thumbs').innerHTML=plan.rows.map(r=>{
    const valid=r.status==='valid',warning=!valid&&!['spare','ignored'].includes(r.status);
    return '<button class="thumb" data-row="'+r.id+'" aria-pressed="'+(r.id===row?.id)+'" aria-label="照片 '+(s.items.indexOf(r.item)+1)+' '+names[r.view]+' '+r.note+'"><span class="tile">'+currentHTML(r)+
      (valid||warning?'<i class="flag '+(warning?'warn':'')+'">'+icon(warning?'info':'done')+'</i>':'')+'</span>'+
      (r.status==='duplicate'?'重复':r.status==='similar'?'相近':r.status==='ignored'?'已排除':r.status==='rejected'?'需替换':r.status==='review'?'待检查':names[r.view])+'</button>';
  }).join('')+'<button class="addTile" id="addMore"><span class="tile">'+icon('plus')+'</span>'+(isDemo?'加示例':'添加')+'</button>';
  $('thumbs').querySelectorAll('[data-row]').forEach(b=>b.onclick=()=>pickRow(+b.dataset.row));
  const selected=$('thumbs').querySelector('[aria-pressed=true]');
  if(selected){
    const strip=$('thumbs').getBoundingClientRect(),tile=selected.getBoundingClientRect();
    if(tile.right>strip.right||tile.left<strip.left)$('thumbs').scrollLeft+=tile.left-strip.left;
  }
  on('addMore',()=>addPicker());
  const add=n.kind==='add'||n.kind==='replace',reviewing=n.kind==='review';
  $('guide').classList.toggle('ready',plan.ready);
  $('status').innerHTML=icon(plan.ready?'done':add?'camera':'info')+(plan.ready?'当前需求已满足':add?'下一步':'先确认 · 暂不用补拍');
  $('counter').textContent='已选用 '+plan.count+' 张';
  $('nextTitle').textContent=n.title;$('reason').textContent=n.reason;
  let art,headline;
  if(plan.ready){
    art=currentHTML(plan.selected[0]);headline='交接包 · '+plan.count+' 张照片';
  }else if(add){
    art=shot(n.view);headline=(n.view==='top'?'俯拍':names[n.view])+'示意';
  }else{
    art=currentHTML(plan.rows.find(r=>r.id===n.id));headline='第 '+(s.items.indexOf(activeItem(n.id))+1)+' 张照片';
  }
  $('illustration').innerHTML='<div class="target">'+art+'</div><div class="how"><h3>'+headline+'</h3><p>'+n.how+'</p></div>';
  let act,alt,perform,alternate;
  if(plan.ready){
    act=icon('box')+'导出建模素材';perform=download;
    alt='查看选用的照片';alternate=handoff;
  }else if(add){
    const verb=n.kind==='replace'?'更换':s.items.length?'补拍':'添加';
    const label=names[n.view]+(n.view==='top'?'图':'照片');
    act=icon(isDemo?'camera':'plus')+(isDemo?'模拟'+verb+names[n.view]:s.items.length?verb+label:'拍照或选择照片');
    perform=()=>isDemo?addDemo(n.view,n.id):addPicker(n.id);
    alt=isDemo?'试试其他角度':s.items.length?'添加其他照片':'先用示例试一下';
    alternate=()=>!isDemo&&!s.items.length?switchTab('demo'):addPicker();
  }else{
    act=(reviewing?'检查这张照片':'确认照片方向')+icon('next');
    perform=()=>reviewing?review(n.id):orientation(n.id);
    alt='暂时不用这张';alternate=()=>{activeItem(n.id).ignored=true;commit(s);};
  }
  $('action').innerHTML=act;on('action',perform);
  $('altAction').textContent=alt;on('altAction',alternate);
  $('checks').innerHTML=plan.requirements.map(x=>'<span class="check '+(x.hit?'yes':'')+'"><i>'+(x.hit?icon('done'):'')+'</i>'+
    (x.hit?names[x.hit.view]:x.label)+'</span>').join('');
  $('foot').textContent=isDemo?'示例使用已知方向的合成图。导入自己的照片后，系统会在本机初判。':'照片仅在本页临时保存。刷新前请导出，方向初判可手动修改。';
}
function handoff(){
  const s=state();
  const title=plan.ready?'建模要用的照片':'交接清单';
  const mixed=plan.selected.some(r=>r.item.reference)&&plan.selected.some(r=>!r.item.reference);
  const tip=plan.ready?'将导出 '+plan.count+' 张照片和 capture.json。':'等本次拍摄要求满足后再导出。';
  open(title,'<p>'+tip+' 选择方向或移除照片后，清单会同步更新。</p>'+
    '<div class="manifest">'+plan.rows.map((r,i)=>'<button class="dialogRow" style="width:100%;text-align:left" data-pic="'+r.id+'">'+currentHTML(r)+'<div>第 '+(i+1)+' 张 · '+names[r.view]+'<small>'+known[r.source]+'</small></div><span class="space"></span><strong class="'+(r.status==='valid'?'':'neutral')+'">'+
    (r.status==='valid'?'选用':r.status==='similar'?'同向或相近':r.status==='unconfirmed'?'待确认':r.status==='spare'?'备选':r.status==='duplicate'?'重复':r.status==='ignored'?'已排除':'待检查')+'</strong></button>').join('')+'</div>'+
    (s.demo||plan.selected.some(r=>r.item.reference)?'<p class="warnText">'+(mixed?'清单内同时有合成图和上传图。请核对是否为同一件产品。':'合成样图仅供联调，请另用实拍图验证。')+'</p>':'')+
    '<p>当前页面通过 ZIP 文件交接，尚未连接建模服务。</p>'+
    (plan.ready?'<button class="primary" id="savePackage">'+icon('box')+'导出 ZIP</button>':'<button class="primary" id="continue">继续检查</button>'));
  dialog.querySelectorAll('[data-pic]').forEach(b=>b.onclick=()=>{close();pickRow(+b.dataset.pic);});
  if(plan.ready)on('savePackage',()=>{close();download(true);});else on('continue',close);
}
async function download(confirmed=false){
  if(working||!plan.ready)return;
  if(confirmed!==true && plan.selected.some(r=>r.item.reference)&&plan.selected.some(r=>!r.item.reference))return handoff();
  freeze(true);
  try{
    const pkg=CapturePack.bundle(plan,state());
    const file=await pkg.asZip();
    const a=document.createElement('a');a.href=URL.createObjectURL(file);
    a.download='LightStage-'+pkg.capture.asset_id+'-v'+pkg.capture.version+'.zip';
    document.body.appendChild(a);a.click();a.remove();
    const revoke=a.href;setTimeout(()=>URL.revokeObjectURL(revoke),60000);
    flash('已生成 ZIP，包含 '+plan.count+' 张照片和 capture.json。');
  }catch(e){console.error(e);flash('导出失败，请重新尝试。');}
  finally{freeze(false);}
}
function help(){
  open('使用拍摄助手',
   '<h3>从手头的照片开始</h3><p>点“导入照片”，或把同一件产品的 1～2 张照片拖进窗口。尽量让产品直立居中，使用干净背景，避开强反光。示例和自己的照片分别保存。</p>'+
   '<h3>只补当前需要的角度</h3><p>常规瓶身采用正面加侧面，能看清厚度的斜侧面也可以。选择“正面与正侧面”会要求更标准的侧视图。建模端支持单张图时，可以选择“单图草模”。背面图案和盖顶按需勾选。</p>'+
   '<h3>确认初判</h3><p>对真实照片，本地模型依据轮廓和图像纹理估计大致方向。圆瓶、反光玻璃、遮挡和复杂背景容易误判。点“修改方向”可以校正。重复、失焦或未确认的照片不计入选用数。</p>'+
   '<h3>交给建模端</h3><p>满足输入要求后点“导出建模素材”。包里有选中的照片及 capture.json。照片会在本机转码，长边最多 3200 像素，原文件不变。未求解的相机参数留空。最终效果还需建模端验证。</p>'+
   '<p>建议使用 Chrome 或 Edge 打开。关闭或刷新页面会清除当前选择，文件不会自动上传。演示样图由 Blender 合成。</p>');
}
function switchTab(tab){
  if(working)return;
  active=tab;
  if(tab==='demo'&&!state().items.length)addDemo('front');
  else render();
}
on('help',help);on('import',()=>addPicker(null,true));on('emptyUpload',()=>addPicker());on('restart',reset);
on('myBtn',()=>switchTab('mine'));on('exampleBtn',()=>switchTab('demo'));
on('pick',()=>orientation(current().id));on('delete',()=>remove(current().id));on('enlarge',()=>enlarge(current().id));
on('handoff',handoff);
for(const name of ['back','top','mode'])$(name).onchange=()=>{
  state().opts[name]=name==='mode'?$(name).value:$(name).checked;commit(state());
};
let depth=0;
const fileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
window.addEventListener('dragenter',e=>{if(fileDrag(e)){e.preventDefault();depth++;if(!working&&!dialog.open)$('drop').hidden=false;}});
window.addEventListener('dragover',e=>{if(fileDrag(e))e.preventDefault();});
window.addEventListener('dragleave',()=>{depth=Math.max(0,depth-1);if(!depth)$('drop').hidden=true;});
window.addEventListener('drop',e=>{
  e.preventDefault();depth=0;$('drop').hidden=true;
  if(!working&&!dialog.open&&e.dataTransfer?.files.length)importFiles(Array.from(e.dataTransfer.files));
});
window.addEventListener('keydown',e=>{
  if(dialog.open||working||e.target.matches('input,select')||!plan?.rows.length)return;
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();const rows=plan.rows,i=rows.indexOf(current());
    pickRow(rows[(i+(e.key==='ArrowLeft'?-1:1)+rows.length)%rows.length].id);
  }
});
ctx.LightStageA=Object.freeze({
  getManifest(){return plan?CapturePack.manifest(plan,state()):null;},
  getHandoff(){if(working||!plan?.ready)return null;return CapturePack.bundle(plan,state());},
  getNext(){return plan?{...plan.next}:null;}
});
if(active==='demo')addDemo('front');else render();
})(globalThis);
