/* The home screen owns its scrollport. No wheel/touch interception or
   animation loop is needed while idle. Scene changes go through app.js. */
(function(root){
 'use strict';
 root.LSHome=function(api){
  const $=id=>document.getElementById(id),home=$('lobby');
  const all=q=>Array.from(home.querySelectorAll(q));
  const {prints,looks,print}=LSShowcase,{read,clamp,presets}=LSScene;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const cover=$('cover'),collection=$('collection'),pin=collection.firstElementChild;
  const menu=all('.destinations button'),photos=all('#photoStack img');
  const placements=LSDelivery.list;
  let light=0,active=-1,frameId=0,returnFocus=null,returnTop=0;
  const progress=home.querySelector('.readout'),ruler=home.querySelector('.ruler');
  const two=n=>String(n).padStart(2,'0');

  function cycle(d){
    light=(light+d+looks.length)%looks.length;
    const k=looks[light];
    cover.dataset.light=k;$('useLight').dataset.look=k;
    $('lightLabel').textContent=presets[k][0];$('lightNumber').textContent=two(light+1)
  }
  $('prevLight').onclick=()=>cycle(-1);$('nextLight').onclick=()=>cycle(1);
  $('useLight').onclick=()=>{
    const next=read(api.scene());
    LSScene.changePreset(next,looks[light]);next.transparent=false;
    open(next);api.notify(next.lightsLocked?'灯光已锁定，仅更换布景':'已应用'+presets[next.preset][0]+'布光，保留当前机位和材质，可撤销')
  };
  for(const b of all('[data-import]'))b.onclick=()=>$('file').click();

  const warm=['#7b6650','#235780','#9d4d42','#ad5217'];
  const rows=placements.map((item,i)=>{
    const row=document.createElement('button');
    row.innerHTML='<span>'+two(i+1)+'</span><strong>'+item.title+'</strong><em>'+prints[i][0]+'</em><b>'+item.ratio.join(':')+'</b>';
    row.setAttribute('aria-controls','photoStack');
    row.onclick=()=>go('collection',i,true);
    $('printList').append(row);
    const wash=document.createElement('div');
    wash.style.background='radial-gradient(ellipse at 75% 45%, '+warm[i]+', transparent 68%)';
    $('washes').append(wash);
    return row
  });
  const washes=all('#washes div');
  function select(i){
    if(i===active)return;
    active=i;
    rows.forEach((b,n)=>{
      b.setAttribute('aria-pressed',n===i);
      photos[n].setAttribute('aria-hidden',n!==i);
      washes[n].classList.toggle('lit',n===i)
    });
    const [a,b]=placements[i].ratio,k=1920/Math.max(a,b);
    $('printDescription').textContent=prints[i][1];
    $('printDimensions').textContent=Math.round(a*k)+' × '+Math.round(b*k)+' PX';
    $('editPrint').setAttribute('aria-label','编辑样片 · '+placements[i].title)
  }
  select(0);
  $('editPrint').onclick=()=>{open(print(active));api.notify('已载入样片，按 Ctrl Z 可恢复之前的场景')};

  // Read positions before writing styles, including after viewport changes.
  function paint(){
    frameId=0;if(home.hidden)return;
    const y=home.scrollTop,h=home.clientHeight,start=collection.offsetTop;
    const length=collection.offsetHeight-pin.offsetHeight;
    const p=length?clamp((y-start)/length,0,1):active/(photos.length-1);
    const tab=y+h*.4>=$('projects').offsetTop?2:y+h*.45>=start?1:0;
    const total=Math.max(1,home.scrollHeight-h);
    progress.style.transform='scaleX('+clamp(y/total,0,1)+')';
    ruler.style.transform='scaleX('+p+')';
    home.classList.toggle('away',y>32);
    for(const [i,b] of menu.entries()){
      if(i===tab)b.setAttribute('aria-current','location');else b.removeAttribute('aria-current')
    }
    if(y<start+h){
      const t=reduced.matches?0:clamp(y/start,0,1);
      cover.style.setProperty('--rise',(t*13).toFixed(3)+'%');
      cover.style.setProperty('--pull',(1+t*.13).toFixed(4))
    }
    const page=p*photos.length;
    if(length)select(Math.min(photos.length-1,Math.floor(page)));
    const zoom=reduced.matches||!length?1:1+.045*(page-active);
    $('photoStack').style.setProperty('--dolly',zoom.toFixed(4))
  }
  function schedule(){if(!home.hidden&&!frameId)frameId=requestAnimationFrame(paint)}
  function go(place,i=0,immediate=false){
    const distance=Math.max(0,collection.offsetHeight-pin.offsetHeight);
    if(place==='collection'&&!distance){
      select(i);paint();
      if(immediate&&home.scrollTop>=collection.offsetTop-1&&home.scrollTop<collection.offsetTop+pin.offsetHeight/2)return
    }
    const top=$(place).offsetTop+(place==='collection'&&i?(i+.5)*distance/photos.length:0);
    const instant=immediate||reduced.matches;
    home.scrollTo({top,behavior:instant?'instant':'smooth'});
    if(instant)paint();
  }
  all('[data-go]').forEach(b=>b.onclick=()=>{
    go(b.dataset.go);
    const target={cover:'useLight',collection:null,projects:'resume'}[b.dataset.go];
    (target?$(target):rows[0]).focus({preventScroll:true})
  });
  home.addEventListener('scroll',schedule,{passive:true});
  // Preserve the same plate or project when rotating the screen or resizing
  // the application. The pinned section changes height with the viewport.
  home.style.overflowAnchor='none';
  let previous={start:collection.offsetTop,end:$('projects').offsetTop};
  function resize(){
    if(home.hidden)return;
    const start=collection.offsetTop,end=$('projects').offsetTop;
    if(previous.start&&(start!==previous.start||end!==previous.end)){
      const y=home.scrollTop;
      if(y>=previous.end-1)home.scrollTop=end+Math.max(0,y-previous.end);
      else if(y>=previous.start)home.scrollTop=start+(y-previous.start)*(end-start)/(previous.end-previous.start);
      else home.scrollTop=y*start/previous.start
    }
    previous={start,end};paint()
  }
  new ResizeObserver(resize).observe(home);
  reduced.addEventListener('change',resize);

  // Render local thumbnails only near the project section. Names imported
  // from user JSON always enter the page as text.
  const pending=new WeakMap();
  const previews=new IntersectionObserver(entries=>{
    for(const item of entries){
      const c=item.target;
      if(!item.isIntersecting||home.hidden||!c.isConnected||!pending.has(c))continue;
      previews.unobserve(c);api.thumb(c,pending.get(c));pending.delete(c)
    }
  },{root:home,rootMargin:'260px'});
  function thumbnail(c,s,max){
    const k=max/Math.max(s.width,s.height);
    c.width=Math.round(s.width*k);c.height=Math.round(s.height*k);
    pending.set(c,s);previews.observe(c)
  }
  function projects(){
    previews.disconnect();
    const s=read(api.scene()),list=$('homeTakes'),takes=api.takes();
    $('resumeName').textContent=s.name;
    $('resumeSize').textContent=s.width+' × '+s.height+' px　/　'+s.camera.focal+' mm'+(s.transparent?'　/　透明背景':'');
    thumbnail($('latest').firstElementChild,s,560);
    list.replaceChildren();$('takeTotal').textContent=two(takes.length);
    if(!takes.length){
      const hint=document.createElement('p');
      hint.textContent='在工作台点击「收藏方案」，就能在这里找回喜欢的布光和机位。';
      list.append(hint)
    }
    for(const {name,scene} of takes){
      const b=document.createElement('button'),c=document.createElement('canvas'),t=document.createElement('span');
      t.textContent=b.title=name;b.append(c,t);
      b.onclick=()=>{open(LSFraming.protect(api.scene(),read(scene)));api.notify('已载入收藏，可按 Ctrl Z 撤销')};
      list.append(b);thumbnail(c,scene,300)
    }
  }
  function studio(next){
    if(!home.hidden){
      returnTop=home.scrollTop;
      returnFocus=home.contains(document.activeElement)?document.activeElement:null;
      home.hidden=true;$('studioBar').hidden=$('studioMain').hidden=false;
      document.body.classList.remove('inLobby');
      window.scrollTo(0,0);$('backHome').focus({preventScroll:true})
    }
    api.enter(next)
  }
  function lobby(){
    api.leave();
    $('studioBar').hidden=$('studioMain').hidden=true;
    document.body.classList.add('inLobby');home.hidden=false;
    projects();home.scrollTop=returnTop;resize();
    (returnFocus?.isConnected?returnFocus:home).focus({preventScroll:true})
  }
  // Hash deep-links also work for a self-contained file opened via file://.
  function visit(hash){
    if(location.hash===hash)return;
    try{history.pushState(null,'',hash)}catch{location.hash=hash}
  }
  function open(next){
    if(!home.hidden)visit('#studio');
    studio(next)
  }
  function route(){
    if(location.hash==='#studio'){
      if(!home.hidden)studio();
    }else{
      if(home.hidden)lobby();
      if(location.hash==='#gallery')go('collection',0,true);
      if(location.hash==='#projects')go('projects',0,true)
    }
  }
  $('enterStudio').onclick=$('latest').onclick=$('resume').onclick=()=>open();
  $('homePack').onclick=()=>{open();$('pack').click()};
  $('backHome').onclick=()=>{visit('#home');lobby()};
  window.addEventListener('hashchange',()=>{
    if($('modal').open)api.close();
    if(document.body.classList.contains('focus'))$('focus').click();
    route()
  });
  if(location.hash!=='#studio'){projects();home.focus({preventScroll:true});paint()}
  route();
  return {open}
 }
})(globalThis);
