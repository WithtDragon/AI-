/* A small, local contact sheet. Each selected photograph gets its own
   compatible scene file, so opening it later reproduces that composition. */
(function(root){
  'use strict';
  const list=[
    {id:'hero',title:'方形主图',ratio:[1,1],shot:0,hint:'正面 · 云雾白'},
    {id:'portrait',title:'竖版海报',ratio:[9,16],shot:1,hint:'斜侧 · 当前布光'},
    {id:'banner',title:'广告横幅',ratio:[16,9],shot:4,hint:'当前布光'},
    {id:'macro',title:'瓶身特写',ratio:[1,1],shot:3,hint:'局部裁切 · 当前布光'}
  ];
  // A camera lock must not turn the square hero into an accidental close-up.
  // Use a distinct 4:5 placement instead of a second 1:1 frame.
  const lockedList=list.slice(0,3).map(item=>({...item,hint:'保留机位 · '+(item.id==='hero'?'云雾白':'当前布光')}));
  lockedList.push({id:'vertical',title:'竖版主图',ratio:[4,5],shot:null,hint:'保留机位 · 当前布光'});
  const formats=locked=>locked?lockedList:list;
  function compose(source,item,edge,copySide='left'){
    const x=LSScene.read(source);
    const [w,h]=item.ratio, k=edge/Math.max(w,h);
    x.width=Math.round(k*w);x.height=Math.round(k*h);
    if(item.id==='hero'){
      LSScene.changePreset(x,2);
      x.transparent=false;
    }
    if(x.locked)return LSFraming.protect(source,x);
    x.camera=LSFraming.shot(item.shot,x);
    x.composition={mode:'shot',index:item.shot};
    if(item.id==='banner'&&copySide==='right'){
      x.composition={mode:'fit',height:.63,anchor:'left'};
      x.camera=LSFraming.fit(x,.63,'left')
    }
    return x;
  }

  function open(api){
    const {scene,engine,dialog,close,notify,icon,begin,current,edit}=api;
    const $=id=>document.getElementById(id);
    const items=formats(scene.locked);
    const makeCards=items.map((item,i)=>
      '<div class="packCard" data-card="'+i+'">'+
      '<label><input type="checkbox" data-photo="'+i+'" checked>'+
      '<span class="miniPhoto"><canvas></canvas><b>'+item.ratio.join(':')+'</b></span>'+
      '<strong>'+item.title+'</strong><small class="caption"></small></label>'+
      '<div class="packInfo"><span></span><button data-edit="'+i+'" title="加载到当前工作台，可撤销">编辑'+icon('MoveDiagonal')+'</button></div></div>'
    ).join('');
    const framing=scene.locked?'机位已锁定，四种画幅沿用当前角度，仅在必要时调整缩放和偏移。':'各画幅自动构图，保留当前商品部件和材质。';
    const lighting=scene.lightsLocked?'三盏灯和曝光均已锁定。':'';
    const body='<p class="packIntro">'+framing+lighting+'</p>'+
      '<div id="contact">'+makeCards+'</div>'+
      '<div class="packSettings">'+
        '<label>长边<select id="packSize"><option value="1200">1200 px</option><option value="1600" selected>1600 px</option><option value="2048">2048 px</option><option value="3200">3200 px</option><option value="4096">4096 px</option></select></label>'+
        '<label>图像质量<select id="packAA"><option value="4">精细 · 4 次采样</option><option value="1">快速 · 1 次采样</option></select></label>'+
        (scene.locked?'<label>横幅留白<select id="copySide" disabled><option>沿用原构图</option></select></label>':
          '<label>横幅留白<select id="copySide"><option value="left">左侧留白</option><option value="right">右侧留白</option></select></label>')+
      '</div><p id="packNote" aria-live="polite"></p>';
    const modal=$('modal');
    modal.classList.add('batchModal');
    let cards=[],settings=[];
    dialog('一键套图',body,'生成套图',renderBatch);
    cards=Array.from(document.querySelectorAll('[data-card]'));
    function selection(){
      return cards.map((card,i)=>card.querySelector('input').checked?i:-1).filter(i=>i!==-1)
    }
    function summary(){
      const ids=selection(),bad=ids.some(i=>settings[i].empty);
      $('ok').disabled=bad||!ids.length;
      $('ok').textContent='生成 '+ids.length+' 张 · ZIP';
      $('packNote').textContent=bad?'选中的画面没有商品。请返回工作台开启部件或取消勾选空画面。':
        !ids.length?'请至少选择一张照片。':'每张 PNG 都附带可重新打开的场景文件。套图在本机生成，不改动工作台。';
      $('packNote').classList.toggle('error',bad||!ids.length);
    }
    function update(i,render){
      const item=items[i], card=cards[i], cv=card.querySelector('canvas');
      const x=compose(scene,item,+$('packSize').value,$('copySide').value);
      const report=LSFraming.diagnosis(x);
      settings[i]={scene:x,empty:report.kind==='empty'};
      if(render){
        const k=332/Math.max(x.width,x.height);
        cv.width=Math.round(x.width*k);cv.height=Math.round(x.height*k);
        engine.thumb(cv,x);
        cv.classList.toggle('alpha',x.transparent);
      }
      let caption=item.id==='banner'&&!x.locked?$('copySide').selectedOptions[0].textContent+' · '+item.hint:item.hint;
      if(item.id==='hero'&&x.background&&!['auto','studio'].includes(x.background.id))caption=caption.replace('云雾白','当前背景');
      if(x.locked)caption=caption.replace('保留机位','机位 '+x.camera.yaw+'°');
      if(x.transparent)caption=caption.replace('当前布光','透明背景');
      card.querySelector('.caption').textContent=settings[i].empty?'无可见商品':caption;
      card.querySelector('.packInfo span').textContent=x.width+' × '+x.height;
      card.classList.toggle('empty',settings[i].empty);
    }
    cards.forEach((card,i)=>{
      update(i,true);
      card.querySelector('input').onchange=summary;
      card.querySelector('button').onclick=()=>{close();edit(settings[i].scene);notify('已载入'+items[i].title+'，可按 Ctrl Z 撤销')}
    });
    $('packSize').onchange=()=>{cards.forEach((_,i)=>update(i,false));summary()};
    $('copySide').onchange=()=>{update(2,true);summary()};
    summary();

    async function renderBatch(){
      const ids=selection(),aa=+$('packAA').value;
      if(!ids.length||ids.some(i=>settings[i].empty))return;
      const token=begin();
      const photos=ids.map(i=>({x:settings[i].scene,item:items[i]}));
      modal.classList.remove('batchModal');
      $('dialogContent').innerHTML='<div class="body"><div class="row"><b id="working">正在准备</b><span id="percent">0%</span></div>'+
        '<progress id="progress" max="1" value="0"></progress><p id="detail"></p></div>'+
        '<div class="foot"><button class="secondary" id="cancel">取消生成</button></div>';
      $('cancel').onclick=close;
      const entries=[];
      try{
        for(let n=0;n<photos.length;n++){
          if(!current(token))return;
          const {x,item}=photos[n],stem=String(n+1).padStart(2,'0')+'-'+item.title+'-'+x.width+'x'+x.height;
          $('working').textContent=(n+1)+' / '+photos.length+'　'+item.title;
          $('detail').textContent=x.width+' × '+x.height+' px　PNG';
          const image=await new Promise((resolve,reject)=>{
            engine.renderFile(x,aa,p=>{
              if(!current(token))return;
              const percent=(n+p)/photos.length;
              $('percent').textContent=Math.floor(percent*100)+'%';
              $('progress').value=percent;
            },resolve,reject)
          });
          if(!current(token))return;
          entries.push({name:stem+'.png',blob:image});
          entries.push({name:stem+'.scene.json',blob:new Blob([JSON.stringify(x,null,2)],{type:'application/json'})})
        }
        $('working').textContent='正在打包';
        const archive=await LSArchive.pack(entries);
        if(!current(token))return;
        api.download(archive,api.safe(scene)+'_商品套图.zip');
        close();notify('已生成 '+photos.length+' 张商品图和配套场景')
      }catch{
        if(!current(token))return;
        close();notify('套图生成失败，请减少照片或调低尺寸后重试')
      }
    }
  }
  root.LSDelivery={list,formats,compose,open};
})(globalThis);
