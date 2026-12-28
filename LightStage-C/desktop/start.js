(function(root){
 'use strict';
 const $=id=>document.getElementById(id),all=s=>Array.from(document.querySelectorAll(s));
 const {looks,prints,print}=LSShowcase;
 const bridge=root.chrome?.webview;
 const send=x=>bridge?.postMessage(x);
 root.LSHome=function(api){
  const home=$('lobby'),cover=$('cover'),modal=$('modal');
  const rail=$('launchRail'),toggle=$('railToggle'),examples=$('examplesList');
  const railKey='LightStage.desktop.rail';
  function showRail(expanded,remember=true){
    const label=expanded?'收起侧栏':'展开侧栏';
    home.dataset.rail=expanded?'open':'closed';
    rail.inert=!expanded;
    toggle.setAttribute('aria-expanded',String(expanded));
    toggle.setAttribute('aria-label',label);
    toggle.title=label+' · Ctrl+B';
    if(remember){
      toggle.focus({preventScroll:true});
      try{localStorage.setItem(railKey,home.dataset.rail)}catch{}
    }
  }
  let expanded=true;
  try{expanded=localStorage.getItem(railKey)!=='closed'}catch{}
  showRail(expanded,false);
  toggle.onclick=()=>showRail(rail.inert);
  function showExamples(open){
    examples.hidden=!open;
    $('examplesToggle').setAttribute('aria-expanded',String(open))
  }
  $('examplesToggle').onclick=()=>{
    showExamples(examples.hidden);
    if(!examples.hidden)examples.lastElementChild.scrollIntoView({block:'nearest'})
  };
  const sample=LSSample({send,notify:api.notify,save:(b,n)=>save(b,n),leave:()=>{
    name();(home.hidden?$('backHome'):rail.inert?toggle:examples.hidden?$('examplesToggle'):$('launchB')).focus()
  }});
  let page='start',look=0,index=0,lastWheel=0;
  const fmt=i=>String(i+1).padStart(2,'0');
  const name=()=>send('title:'+(home.hidden?api.scene().name:'启动中心'));
  const flow=LSFlow({send,notify:api.notify,save,leave:name});
  const stage=LSSampleDual(api);
  function open(next){
    const entering=$('studioMain').hidden;
    home.hidden=true;
    $('studioBar').hidden=$('studioMain').hidden=false;
    document.body.classList.remove('inLobby');
    if(document.body.classList.contains('focus'))$('focus').click();
    api.enter(next);if(entering)stage.enter();name()
  }
  function go(next){
    if(next==='prints'&&page==='start'&&reel.frame())select(reel.frame()-1);
    page=next;
    if(page==='plans'||page==='prints')showExamples(true);
    all('#lobby .deskPage').forEach(p=>p.hidden=p.id!==page);
    all('[data-page]').forEach(b=>{
      if(b.dataset.page===page)b.setAttribute('aria-current','page');
      else b.removeAttribute('aria-current')
    });
    if(page==='plans')loadPlans();
  }
  function back(){
    stage.leave();
    api.leave();$('studioBar').hidden=$('studioMain').hidden=true;
    home.hidden=false;document.body.classList.add('inLobby');
    $('currentProject').querySelector('b').textContent=api.scene().name;
    $('currentProject').title='继续样瓶，保留原有布光 · '+api.scene().name;
    go(page);name();home.focus({preventScroll:true})
  }
  function preview(c,s,side){
    const k=side/Math.max(s.width,s.height);
    c.width=Math.round(s.width*k);c.height=Math.round(s.height*k);
    requestAnimationFrame(()=>{if(c.isConnected&&c.clientWidth)api.thumb(c,s)})
  }
  function loadPlans(){
    const s=api.scene(),list=$('homeTakes'),takes=api.takes();
    $('draftName').textContent=s.name;$('draftSize').textContent=s.width+' × '+s.height+' px　/　'+s.camera.focal+' mm';
    preview($('draft').firstElementChild,s,440);
    $('takeTotal').textContent=takes.length+' / 12';
    list.replaceChildren();
    if(!takes.length){
      const hint=document.createElement('p');hint.textContent='在工作台点击「收藏方案」，即可在这里找回喜欢的布光、材质和机位。';list.append(hint)
    }
    for(const {name,scene} of takes){
      const b=document.createElement('button'),c=document.createElement('canvas'),t=document.createElement('span');
      b.append(c,t);t.textContent=b.title=name;
      b.onclick=()=>{open(LSFraming.protect(api.scene(),LSScene.read(scene)));api.notify('已载入收藏，按 Ctrl Z 可撤销')};list.append(b);preview(c,scene,250)
    }
  }
  function select(i){
    index=(i+prints.length)%prints.length;
    const s=print(index),item=LSDelivery.list[index];
    $('proofTitle').textContent=item.title;$('proofNote').textContent=prints[index][1];
    $('proofIndex').textContent=fmt(index)+' / 04　'+prints[index][0];
    $('proofLight').textContent=LSScene.presets[s.preset][0];
    $('proofSize').textContent=s.width+' × '+s.height+' px';
    $('proofRatio').textContent=item.ratio.join(':');
    all('#lightbox img').forEach((p,n)=>p.setAttribute('aria-hidden',n!==index));
    all('#prints .film button').forEach((b,n)=>b.setAttribute('aria-pressed',n===index));
    $('lightbox').style.setProperty('--wash',['#5a5247','#163552','#552829','#663716'][index])
  }
  function light(d){
    look=(look+d+looks.length)%looks.length;
    const k=looks[look];
    cover.dataset.light=k;$('lightLabel').textContent=LSScene.presets[k][0]
  }
  function create(){
    api.dialog('新建项目','<input type="text" id="projectTitle" aria-label="项目名称" maxlength="32"><p class="muted">以当前展示的布光开始。新项目会占用当前自动保存位置，重要版本请先另存。</p>','创建',()=>{
      const title=$('projectTitle').value.trim();
      if(!title)return $('projectTitle').focus();
      const s=LSScene.make(looks[look]);s.name=title;api.close();open(s)
    });
    const input=$('projectTitle');input.value='未命名项目';input.select();
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('ok').click()}
  }
  function openFile(){if(bridge)send('open');else $('file').click()}
  $('newProject').onclick=create;$('openProject').onclick=$('open').onclick=openFile;
  const use=$('useLight');
  use.id='continueStudio';use.removeAttribute('data-look');use.title='照片采集、三维建模与出片';use.firstChild.textContent='从照片开始';
  use.onclick=()=>flow.open();
  $('currentProject').onclick=$('draft').onclick=$('resume').onclick=()=>open();
  const preset=cover.querySelector('[data-import]');
  preset.innerHTML=api.icon('Sun')+'样瓶工作台';
  preset.title='只更改当前项目的布光、背景与曝光';
  preset.onclick=()=>{
    const s=LSScene.read(api.scene());
    LSScene.changePreset(s,looks[look]);s.transparent=false;open(s);api.notify(s.lightsLocked?'灯光已锁定，仅切换布景':'已套用布光，按 Ctrl Z 可撤销')
  };
  $('backHome').title='返回启动中心';$('backHome').setAttribute('aria-label','返回启动中心');
  $('backHome').onclick=back;
  $('homePack').onclick=()=>{open();$('pack').click()};
  $('showHelp').onclick=()=>$('help').click();
  $('editPrint').onclick=()=>{open(print(index));api.notify('已载入样片，可按 Ctrl Z 恢复之前的项目')};
  $('previousPrint').onclick=()=>select(index-1);$('nextPrint').onclick=()=>select(index+1);
  const reel=LSReel({cover,home,icon:api.icon});
  $('seePrints').onclick=()=>go('prints');
  all('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));
  for(const tray of all('#lobby .film')){
    all('#lightbox img').forEach((img,i)=>{
      const b=document.createElement('button'),t=document.createElement('span'),copy=img.cloneNode(false);
      copy.alt='';t.textContent=LSDelivery.list[i].title;b.append(copy,t);
      b.onclick=()=>{go('prints');select(i)};
      tray.append(b)
    })
  }
  select(0);
  LSLoupe();
  LSMotion({cover,home,light,icon:api.icon,look:()=>look,reel});
  LSPageMotion(home);
  const projects=LSProjects({flow,notify:api.notify});
  LSCoach({flow,api,open,save,projects});
  function wheel(e){
    if(modal.open||Math.abs(e.deltaY)<3||e.ctrlKey||e.shiftKey)return;
    if(e.currentTarget===cover&&$('start').scrollHeight>$('start').clientHeight+2)return;
    e.preventDefault();const t=performance.now();
    if(t-lastWheel<330)return;
    lastWheel=t;
    const step=Math.sign(e.deltaY);
    if(page==='prints')select(index+step);
    else if(reel.frame()||e.currentTarget===$('reelDock'))reel.move(step);
    else light(step)
  }
  for(const p of [cover,$('proofArea'),$('reelDock')])p.addEventListener('wheel',wheel,{passive:false});
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||sample.active()||flow.active()||e.isComposing||e.repeat)return;
    const key=e.key.toLowerCase();
    if(!home.hidden&&e.ctrlKey&&!e.altKey&&!e.shiftKey&&key==='b'){e.preventDefault();toggle.click()}
    else if(e.ctrlKey&&key==='o'){e.preventDefault();openFile()}
    else if(e.ctrlKey&&key==='n'){e.preventDefault();create()}
    else if(key==='f1'){e.preventDefault();$('help').click()}
    else if(!home.hidden && ['arrowleft','arrowright'].includes(key)){
      const d=key==='arrowleft'?-1:1;
      if(page==='prints')select(index+d);
      if(page==='start'){
        if(reel.frame()||$('reelDock').contains(e.target))reel.move(d);
        else light(d)
      }
    }else if(!home.hidden&&key==='escape')go('start')
  });
  let pending=null,offset=0;
  function save(file,name){
    if(pending){api.notify('正在保存上一个文件');return}
    pending=file;offset=0;send('save:'+file.size+':'+name)
  }
  bridge?.addEventListener('message',e=>{
    if(typeof e.data!=='string')return;
    if(e.data==='next'&&pending){
      const reader=new FileReader(),part=pending.slice(offset,offset+384*1024);
      offset+=part.size;
      reader.onload=()=>send('part:'+reader.result.split(',')[1]);
      reader.onerror=()=>send('abort');
      reader.readAsDataURL(part)
    }
    if(e.data.startsWith('done:')){pending=null;api.notify(e.data.slice(5))}
    if(e.data.startsWith('notice:'))api.notify(e.data.slice(7));
    if(e.data.startsWith('scene:')){
      try{
        const packet=JSON.parse(e.data.slice(6));
        if(/^LightStage\.Capture190\/[12]$/.test(packet?.format))return sample.load(packet);
        if(sample.active()){api.notify('这里需要花露水的 Capture190 参数，请返回工作台打开普通场景');return}
        open(LSScene.read(packet));api.notify('已打开场景，按 Ctrl Z 可撤销')
      }
      catch(err){api.notify(err instanceof SyntaxError?'场景 JSON 格式无效':err.message)}
    }
  });
  let lastTitle='';
  new MutationObserver(()=>{const title=$('projectName').textContent;if(title!==lastTitle){lastTitle=title;name()}}).observe($('projectName'),{childList:true});
  root.LSDesktop={flush:api.flush,save:bridge?save:null};
  back();send('ready');
  return {open}
 }
})(globalThis);
