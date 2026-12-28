// C owns the workspace, file dialogs and ZIP. B owns the camera and pixels.
(function(root){
 'use strict';
 const domain='https://sample.lightstage.invalid';
 const $=id=>document.getElementById(id),all=s=>Array.from(document.querySelectorAll('#bShop '+s));
 const views=[['01-正面',3.65],['02-斜侧',38],['03-侧面',90],['04-背面',180]];
 const setup=[
  ['bCamera','az','水平角度',0,359.9,.1,'°'],['bCamera','elev','俯仰角度',1.5,39,.1,'°'],['bCamera','zoom','缩放',.65,3.4,.005,'×'],
  ['bLight','key','灯位',-180,180,.5,'°'],['bLight','power','主灯强度',0,240,1,'%','optical'],
  ['bLight','fill','补光强度',0,180,1,'%','real'],['bLight','size','柔光箱尺寸',35,250,1,'%'],
  ['bLight','temp','色温',2700,9000,50,' K'],
  ['bMaterial','poly','塑料质感',0,100,1,'%','real'],
  ['bMaterial','rough','瓶壁粗糙度',.025,.31,.001,'','optical'],
  ['bMaterial','level','液面高度',-4.1,2.73,.001,'','optical'],
  ['bMaterial','ior','折射率',1,1.6,.001,'','optical']
 ];
 const mark=(b,x)=>b.setAttribute('aria-pressed',String(!!x));
 root.LSSample=function({notify,send,save,leave}){
   const shop=$('bShop'),gate=$('bGate'),mat=$('bMat'),mask=$('bMask');
   let frame=null,packet=null,waiting=null,timer=0,job=null,batch=false;
   const active=()=>!shop.hidden;
   const post=(type,data={})=>frame?.contentWindow.postMessage({type,...data},domain);
   const patch=delta=>{if(packet&&!batch)post('patch',{delta})};
   const control=()=>['bSave','bLoad','bPNG','bSet'].forEach(id=>$(id).disabled=!packet||batch);
   const freeze=on=>{
     batch=on;control();
     for(const el of all('.bStage,.bRail,.bInspector'))el.inert=on;
     $('bExit').disabled=on
   };
   function message(title,msg,problem=false){
     mask.hidden=false;$('bTask').textContent=title;$('bExplain').textContent=msg;
     mask.classList.toggle('problem',problem);$('bPick').hidden=!problem;
     for(const el of all('.bStage,.bRail,.bInspector'))el.inert=true
   }
   function release(){
     clearTimeout(timer);frame?.remove();frame=null;packet=null;send('sample-release');control()
   }
   function fail(msg){
     if(job){job.reject(Error(msg));return}
     release();message('样品暂时无法打开',msg,true)
   }
   function mount(pick=false){
     if(!root.chrome?.webview)return fail('请通过 LightStage.exe 运行');
     message('正在校验实拍样品','首次加载会读取花露水实拍数据并初始化图形设备。');
     send(pick?'sample-pick':'sample')
   }
   function load(next=null){
     if(batch)return;
     if(active()&&packet){if(next)restore(next);return}
     waiting=next;shop.hidden=false;
     for(const id of ['lobby','studioBar','studioMain'])$(id).inert=true;
     send('title:花露水 · 实物影棚');
     control();layout();mount()
   }
   $('launchB').onclick=()=>load();
   $('bPick').onclick=()=>mount(true);
   $('bExit').onclick=()=>{
     if(batch)return;
     release();waiting=null;shop.hidden=true;
     for(const id of ['lobby','studioBar','studioMain'])$(id).inert=false;
     leave()
   };
   root.chrome?.webview?.addEventListener('message',e=>{
     if(!active()||typeof e.data!=='string')return;
     if(e.data.startsWith('sample-error:'))return fail(e.data.slice(13)+' 请选择 b9fe369 版本的原始 ZIP 或 demo 文件夹内的 index.html。');
     if(e.data!=='sample-ready')return;
     message('正在载入 449,174 个高斯点','第一次打开需要编译着色器，请稍候。');
     frame=document.createElement('iframe');frame.title='花露水 · 三维预览';
     frame.src=domain+'/index.html';mat.append(frame);
     timer=setTimeout(()=>fail('载入超时，请确认本机图形设备支持 WebGL 2。'),90000)
   });
   function dim(){
     const [a,b]=$('bAspect').value.split(':').map(Number),k=Number($('bLong').value)/Math.max(a,b);
     return {w:Math.round(a*k),h:Math.round(b*k)}
   }
   function layout(){
     if(!active())return;
     const {w,h}=dim(),scale=Math.min(gate.clientWidth/w,gate.clientHeight/h);
     mat.style.width=Math.floor(w*scale)+'px';mat.style.height=Math.floor(h*scale)+'px';
     $('bDims').textContent=w+' × '+h+' px'
   }
   new ResizeObserver(layout).observe(gate);
   $('bAspect').onchange=$('bLong').onchange=layout;
   function restore(p){
     if(p.canvas?.length===2&&p.canvas.every(v=>Number.isInteger(v)&&v>=320&&v<=8192)){
       const [w,h]=p.canvas,L=Math.max(w,h);
       const option=Array.from($('bAspect').options).find(o=>{
         const [x,y]=o.value.split(':').map(Number);return Math.abs(x/y-w/h)<.002
       });
       if(!option)$('bAspect').add(new Option(w+':'+h,w+':'+h));
       $('bAspect').value=option?.value||w+':'+h;
       if(L<=3200){
         if(!Array.from($('bLong').options).some(o=>+o.value===L))$('bLong').add(new Option(String(L),String(L)));
         $('bLong').value=String(L)
       }
       layout()
     }
     post('load',{state:p})
   }
   const knobs=setup.map(([parent,key,label,min,max,step,unit,kind])=>{
      const div=document.createElement('div');
      div.innerHTML='<label for="b-'+key+'">'+label+'<output></output></label><input id="b-'+key+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'">';
      $(parent).append(div);
      const input=div.querySelector('input'),out=div.querySelector('output');
      function set(n){
        if(!Number.isFinite(n))return;
        input.value=n;input.style.setProperty('--v',(n-min)/(max-min)*100+'%');
        out.textContent=Number(n.toFixed(step<.1?3:1))+unit
      }
      input.oninput=()=>{set(input.valueAsNumber);patch({[key]:input.valueAsNumber})};
      return s=>{
        div.hidden=kind==='real'?!s.field:kind==='optical'?s.field:false;
        input.disabled=(key==='level'||key==='ior')&&!s.fluid;
        if(!input.matches(':active'))set(s[key])
      }
   });
   function sync(state){
     packet=state;const s=packet.parameters;
     $('bState').textContent=s.field?'实拍 3DGS':'光学近似';
     $('bTip').textContent=s.field?'实拍保留原始反光。补光为估算效果。':'可调整灯位、介质和分件。透明结构为近似值。';
     $('bLightTitle').textContent=s.field?'补光 · 近似':'棚内主灯';
     $('bComponents').hidden=s.field;
     $('bEnv').options[2].textContent=s.field?'深灰':'折射测试';
     $('bEnv').selectedIndex=s.room;$('bColor').value='#'+s.gel.toString(16).padStart(6,'0');
     for(const k of knobs)k(s);
     for(const b of all('[data-real]'))mark(b,Boolean(+b.dataset.real)===s.field);
     for(const b of all('[data-az]'))mark(b,Math.abs(s.az-(+b.dataset.az))<.11);
     for(const b of all('[data-enabled]'))b.checked=s[b.dataset.enabled];
     for(const b of all('[data-lamp]')){
       const k=b.dataset.lamp;
       mark(b,!s.field&&s.power===135&&s.key===(k==='left'?-56.5:64)&&s.gel===(k==='amber'?16749116:16777215))
     }
   }
   window.addEventListener('message',e=>{
     if(!frame||e.source!==frame.contentWindow||e.origin!==domain)return;
     const data=e.data;
     if(data.type==='error'){
       if(job||!packet)return fail(data.message);
       notify(data.message);return
     }
     if(data.type==='ready'){
       clearTimeout(timer);mask.hidden=true;sync(data.state);freeze(false);
       if(waiting){restore(waiting);waiting=null}
     }
     if(data.type==='state'&&!batch)sync(data.state);
     if(data.type==='photo'&&job)job.resolve(data);
     if(data.type==='shortcut')shortcut(data.key)
   });
   for(const b of all('[data-real]'))b.onclick=()=>patch({field:Boolean(+b.dataset.real)});
   for(const b of all('[data-az]'))b.onclick=()=>patch({az:+b.dataset.az});
   for(const b of all('[data-lamp]'))b.onclick=()=>{
     const k=b.dataset.lamp;patch({field:false,key:k==='left'?-56.5:64,gel:k==='amber'?16749116:16777215,gelMix:100,power:135,size:105,temp:6200})
   };
   $('bCenter').onclick=()=>patch({az:3.65,elev:25.4,zoom:1.075,x:0,y:-.014});
   $('bGrid').onclick=()=>{const g=$('bGridlines');g.hidden=!g.hidden;mark($('bGrid'),!g.hidden)};
   $('bColor').oninput=e=>patch({gel:parseInt(e.target.value.slice(1),16),gelMix:100});
   $('bEnv').onchange=e=>patch({room:e.target.selectedIndex});
   for(const b of all('[data-enabled]'))b.onchange=()=>patch({[b.dataset.enabled]:b.checked});
   const json=p=>new Blob([JSON.stringify(p,null,2)],{type:'application/json'});
   $('bLoad').onclick=()=>send('open');
   $('bSave').onclick=()=>{const {w,h}=dim();save(json({...packet,canvas:[w,h]}),'花露水.b.json')};
   function shortcut(k){
     if(!active())return;
     if(k==='s')$('bSave').click();if(k==='o')$('bLoad').click();
     if(k==='escape')$('bExit').click()
   }
   document.addEventListener('keydown',e=>{
     if(active()&&(e.key==='Escape'||(e.ctrlKey&&['s','o'].includes(e.key.toLowerCase())))){
       e.preventDefault();shortcut(e.key.toLowerCase())
     }
   });
   async function render(az){
     const {w,h}=dim();
     try{
       return await new Promise((resolve,reject)=>{
         job={resolve,reject,deadline:setTimeout(()=>reject(Error('渲染超时')),45000)};
         post('export',{w,h,az})
       })
     }finally{clearTimeout(job.deadline);job=null}
   }
   async function output(set){
     if(!packet||batch)return;
     const name='花露水-'+(packet.parameters.field?'实拍':'光学');
     try{
       freeze(true);
       if(set){
         const entries=[];
         for(const [label,az] of views){
           $('bState').textContent='渲染中 '+(entries.length/2+1)+' / 4';
           const {blob,state}=await render(az);
           entries.push({name:label+'.png',blob},{name:label+'.b.json',blob:json(state)})
         }
         save(await LSArchive.pack(entries),name+'-四视角.zip')
       }else{
         $('bState').textContent='渲染中';
         const {blob,state}=await render();
         save(blob,name+'-'+state.canvas.join('x')+'.png')
       }
     }catch(err){notify('未能导出 · '+err.message)}
     finally{freeze(false);if(packet)sync(packet)}
   }
   $('bSet').onclick=()=>output(true);$('bPNG').onclick=()=>output(false);
   return {active,load}
 }
})(globalThis);
