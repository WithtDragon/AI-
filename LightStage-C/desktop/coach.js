// One coach, scoped to the active product. Only an explicit confirmation applies a shot.
(function(root){
 'use strict';
 const $=id=>document.getElementById(id),node=(tag,text,cls='')=>{
   const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e
 };
 const card=$('coachRoom');
 const nextPaint=()=>new Promise(r=>requestAnimationFrame(r));
 const swatches={gold:4,ice:1,dawn:0,ivory:2,ocean:1};
 const defaults=id=>{
   const scene=LSScene.make(swatches[id]),[key,fill,rim]=scene.lights;
   return {look:id,light:key.azimuth,power:key.power,fill:fill.power,rim:rim.power,elevation:key.elevation,roughness:26,fillAngle:fill.azimuth,fillHeight:fill.elevation,rimAngle:rim.azimuth,rimHeight:rim.elevation}
 };
 function demoScene(original,s){
   const scene=LSScene.read(original);LSScene.changePreset(scene,swatches[s.look]);
   const [a,b]=s.aspect.split(':').map(Number),k=s.size/Math.max(a,b);
   scene.width=Math.round(k*a);scene.height=Math.round(k*b);scene.transparent=false;
   scene.background=LSBackdrops.normalize({...s.background,look:s.look});
   delete scene.composition;
   if(!scene.locked)Object.assign(scene.camera,{yaw:s.view>180?s.view-360:s.view,pitch:Math.max(-5,Math.min(65,s.pitch)),zoom:Math.min(2.5,Math.max(.5,s.zoom/100)),panX:s.x,panY:s.y});
   const [main,fill,rim]=scene.lights;
   Object.assign(main,{azimuth:s.light,elevation:s.elevation,power:Math.min(150,s.power),size:Math.min(220,92+s.roughness*1.4)});
   fill.power=Math.min(s.fill,150);rim.power=Math.min(150,s.rim);
   for(const [lamp,key] of [[fill,'fill'],[rim,'rim']]){
     if(Number.isFinite(s[key+'Angle']))lamp.azimuth=s[key+'Angle'];
     if(Number.isFinite(s[key+'Height']))lamp.elevation=s[key+'Height']
   }
   if(s.look==='ocean'){
     Object.assign(scene.environment,{top:'#041623',bottom:'#127885',floor:'#083341',glow:'#53dadb',reflection:.62});
     main.color='#b1ffff';rim.color='#55deee';main.azimuth=s.light
   }
   if(s.look==='dawn')Object.assign(scene.environment,{top:'#745344',bottom:'#ecbc85',floor:'#825433',glow:'#ffdaa6'});
   return LSFraming.protect(original,LSScene.read(scene))
 }
 function dims(state,edge){
   const [x,y]=state.aspect.split(':').map(Number),k=edge/Math.max(x,y);
   return [Math.round(k*x),Math.round(k*y)]
 }
 function meter(cv){
   const w=Math.round(cv.width*.48),h=Math.round(cv.height*.6);
   const d=cv.getContext('2d').getImageData((cv.width-w)>>1,(cv.height-h)>>1,w,h).data;
   let lo=0,hi=0;
   for(let i=0;i<d.length;i+=4){
     const y=.213*d[i]+.715*d[i+1]+.072*d[i+2];if(y>250)hi++;if(y<10)lo++
   }
   const high=100*hi/(w*h),low=100*lo/(w*h);
   return {summary:'试片中部 · 近白 '+high.toFixed(1)+'%  /  近黑 '+low.toFixed(1)+'%',
     suggestion:high>6?'压高光':low>28?'亮一点':''}
 }
 function lights(s){
   return (s.light<0?'左侧':s.light>0?'右侧':'正前')+Math.abs(s.light)+'° · 灯高 '+s.elevation+'° · 主光 '+s.power+'% · 补光 '+s.fill+'%'
 }
 function angle(s){
   return (s.view===0?'正面':'转角 '+(s.view>180?s.view-360:s.view)+'°')+' · 俯仰 '+s.pitch+'° · '+s.aspect
 }
 // The in-studio conversation edits the live shot, including changes made by hand.
 // Only a style request replaces the rig. A small correction must not reframe it.
 const lightKeys=['light','power','fill','rim','elevation','rimAngle','rimHeight','fillAngle','fillHeight','roughness'];
 const cameraKeys=['aspect','view','pitch','zoom','x','y','detail'];
 const dockLamps={
   主灯:['light','elevation','power'],补光:['fillAngle','fillHeight','fill'],轮廓光:['rimAngle','rimHeight','rim']
 };
 function dockPlan(text,shot,ctx){
   const edits={},lamps=[];
   let raw=text.normalize('NFKC').replace(/\s/g,'').replace(/[−—]/g,'-');
   raw=raw.split(/[,。;!、]/).filter(part=>{
     if(!part.includes('背景'))return true;
     const background=LSBackdrops.request(part,edits.background||shot.background);
     if(!background)return true;
     edits.background=background;return false
   }).join(',');
   // Resolve named lamp commands before passing the rest to the general director.
   // In particular, “补光亮一点” must not be read as a global exposure adjustment.
   raw=raw.replace(/(关掉|关闭|开启|打开)(主灯|主光|补光灯?|轮廓灯|轮廓光|边光)/g,(_,action,name)=>{
     const power=lamp(name)[2];
     lamps.push(s=>{edits[power]=action.startsWith('关')?0:s[power]||ctx.defaults(s.look)[power]});
     return ' '
   });
   raw=raw.replace(/(主灯|主光|补光灯?|轮廓灯|轮廓光|边光)再?(?:往|向|移到|移动到|调整到|调到|调至|放到|放在|移向|调|在|到|放|为|至)?(正前|正后|左后|右后|左|右)(?:侧|边|方|面)?(?:移动?|挪|旋?转动?)?(?:一点)?(\d+)?度?/g,(whole,name,side,amount)=>{
     const [dir]=lamp(name);
     const sign=side.includes('左')?-1:1;
     const deg=amount?+amount:side==='正前'?0:side==='正后'?180:side.includes('后')?135:45;
     const relative=/挪|转|[左右]边?一点|[左右]边?移/.test(whole);
     lamps.push(s=>{edits[dir]=sign*(relative?(amount?+amount:15):deg)+(relative?s[dir]:0)});
     return ' '
   });
   function lamp(name){return dockLamps[/^主/.test(name)?'主灯':/^补/.test(name)?'补光':'轮廓光']}
   raw=raw.replace(/(主灯|主光|补光灯?|轮廓灯|轮廓光|边光)(?:再|稍微)?(方位角?|角度|方向|仰角|高度|强度|光强|亮度|功率)?(?:调到|调成|调整到|到|调至|调为|设为|为|至|调)?([+-]?\d+)(%|度|°)?/g,(_,name,type,num,unit)=>{
     const [dir,height,power]=lamp(name);
     const key=/仰角|高度/.test(type)?height:/方向|角度|方位/.test(type)||/度|°/.test(unit)||(!type&&!unit&&power==='power')?dir:power;
     lamps.push(()=>{edits[key]=+num});return ' '
   });
   raw=raw.replace(/(主灯|主光|补光灯?|轮廓灯|轮廓光|边光)(?:再|稍微|调|稍|更|太)?(亮|暗|强|弱|提亮|减弱|增强|调亮|调暗|提高|降低|抬高|升高|降下|关掉|关闭)(?:一点|一些|点儿|点)?/g,(whole,name,action)=>{
     const [,height,power]=lamp(name);
     const lift=/抬高|升高|降下/.test(action),key=lift?height:power;
     const step=(/暗|弱|降低|降下/.test(action)?-1:1)*(whole.includes('太')?-1:1)*(lift?10:12);
     lamps.push(s=>{edits[key]=action.startsWith('关')?0:s[key]+step});return ' '
   });
   const brief=LSSubject.brief(raw);
   const baseResult=LSDirector.recommend(ctx.info,shot,ctx.defaults,raw,{chosen:shot.look});
   const result=LSRecipes.adapt(baseResult,ctx.subject.current,shot),p=result.prefs;
   const suggest=/推荐|建议|换一种|换个|换一款|另一种|重新开始|恢复默认/.test(raw)||p.avoid?.includes(shot.look);
   const plan=result.plans[0],style=!!p.style||suggest;
   if(style&&(plan.id!==shot.look||suggest)){
     Object.assign(edits,ctx.defaults(plan.id));edits.clay=false;
     for(const k of lightKeys)if(plan.state[k]!=null)edits[k]=plan.state[k]
     if(shot.detail&&!p.holdCamera)Object.assign(edits,{detail:false,x:0,y:0,zoom:100})
   }
   if(suggest){
     for(const k of cameraKeys)if(plan.state[k]!=null)edits[k]=plan.state[k]
   }
   const base={...shot,...edits};
   if(p.aspect)edits.aspect=p.aspect;
   if(p.view!=null)edits.view=p.view;
   if(p.pitch!=null)edits.pitch=p.pitch;
   if(p.zoom!=null)edits.zoom=p.zoom;
   if(p.side!=null)edits.x=plan.state.x;
   if(p.close!=null)Object.assign(edits,{zoom:p.zoom??plan.state.zoom,y:plan.state.y});
   else if(p.side&&p.zoom==null)edits.zoom=Math.min(shot.zoom,plan.state.zoom);
   if(edits.zoom!=null)edits.detail=edits.zoom>115;
   if(p.dir)edits.light=p.dir*(Math.abs(base.light)||45);
   if(p.lamp!=null)edits.light=p.lamp;
   if(p.elevation!=null)edits.elevation=p.elevation;
   if(p.soft){edits.roughness=base.roughness+19;edits.power=base.power-12}
   if(p.readable)edits.fill=Math.min(160,base.fill+19);
   if(p.bright){edits.power=base.power+19*p.bright;edits.fill=base.fill+12*p.bright}
   if(p.rim!=null)edits.rim=p.rim?base.rim+24:0;
   for(const [prop,key] of [['fill','fill'],['power','power'],['rimPower','rim'],['roughness','roughness']]){
     if(p[prop]!=null)edits[key]=p[prop]
   }
   for(const apply of lamps)apply(base);
   if(brief.changeSize){edits.zoom=Math.min(shot.detail?350:115,Math.max(30,shot.zoom+brief.changeSize));edits.detail=edits.zoom>115}
   if(brief.keepLight)for(const k of lightKeys)edits[k]=shot[k];
   if(p.holdCamera)for(const k of cameraKeys)edits[k]=shot[k];
   return {edits,plan,style}
 }
 function describeEdits(before,now,plan){
   const list=[];
   const style=before.look!==now.look;
   if(style)list.push(plan.title,'主灯 '+now.light+'°','主光 '+now.power+'%','补光 '+now.fill+'%','轮廓光 '+now.rim+'%');
   const bg=now.background;
   if(JSON.stringify(before.background)!==JSON.stringify(bg)){
     const name=LSBackdrops.titles[bg.id]||{auto:'跟随风格',custom:'本地图片',solid:'纯色',studio:'原布景'}[bg.id];
     list.push('背景 · '+name+(bg.blur?'，虚化 '+bg.blur:'')+(bg.light!==100?'，亮度 '+bg.light+'%':''))
   }
   for(const [k,label,unit] of [
     ['aspect','画幅',''],['view','转角','°'],['pitch','俯仰','°'],['zoom','缩放','%'],
     ['light','主灯方向','°'],['fillAngle','补光方向','°'],['rimAngle','轮廓光方向','°'],
     ['elevation','主灯仰角','°'],['fillHeight','补光仰角','°'],['rimHeight','轮廓光仰角','°'],
     ['power','主光','%'],['fill','补光','%'],['rim','轮廓光','%'],['roughness','粗糙度','%']
   ]){
     if(style&&!['aspect','view','pitch','zoom'].includes(k))continue;
     const show=v=>k==='view'&&v>180?v-360:v;
     if(before[k]!==now[k])list.push(label+' '+show(before[k])+unit+' → '+show(now[k])+unit)
   }
   if(before.x!==now.x)list.push(now.x>0?'主体靠右':now.x<0?'主体靠左':'主体居中');
   if(before.y!==now.y)list.push(now.y>before.y?'主体上移':'主体下移');
   if(before.clay!==now.clay)list.push(now.clay?'显示白模':'恢复商品颜色');
   return list
 }
 root.LSCoach=function({flow,api,open,save,projects}){
   let session=null,glb=null,preferences={},history=[],lastText='',token=0,selected=0,display=null,guide=false;
   const room=$('meshRoom'),home=$('lobby'),hold=$('caHold');
   let watch=null,draft=null;
   const sample=LSSubject.make(LSRecognition.identify({sample:true}));
   let activeSubject=sample,preflight=null;
   function focusSubject(subject){
     if(subject===activeSubject)return;
     activeSubject.memory={preferences,lastText};
     preferences=subject.memory?.preferences||{};lastText=subject.memory?.lastText||'';
     activeSubject=subject
   }
   function presentIdentity(ctx){
     const subject=ctx.subject,p=subject.current;
     if(ctx.mesh&&session?.subject===subject&&$('adKind')){
       LSSubject.select($('adKind'),subject,id=>setSubject(session,id,true));
       $('adKind').disabled=!!draft;
       $('adModel').textContent=(subject.scanning?'正在核对包装':p.source)+' · '+LSDirector.analyze(ctx.info).shape;
       $('adModel').title=p.evidence
     }
     if(display?.subject===subject&&card.open&&!guide){
       LSSubject.select($('caKind'),subject,id=>{setSubject(display,id,true);advise('')});
       $('caSource').textContent=subject.scanning?'核对包装中':p.source;
       $('caEvidence').textContent=p.evidence
     }
     if(subject===sample&&$('sampleRecipe')){
       const top=LSRecipes.profile(p.id).style;
       $('sampleRecipe').textContent=p.label+' · '+({gold:'黑金奢华',ice:'冰川冷调',dawn:'自然晨曦',ivory:'极简高级',ocean:'深海秘境'})[top]+' ↗'
     }
   }
   function setSubject(ctx,id,announce=false){
     const subject=ctx.subject;
     LSSubject.choose(subject,id);
     focusSubject(subject);
     if(!preferences.style)delete preferences.chosen;
     presentIdentity(ctx);
     if(ctx.mesh&&subject===session?.subject){
       session.result=recommend(session);refreshStudio();
       if(announce)say(LSSubject.summary(subject.current,session.result.plans[0]))
     }
     if(announce&&ctx===display)message(id?'按'+subject.current.label+'重新试光。':'已恢复自动识别。');
   }
   function explain(ctx,write){
     const p=ctx.subject.current,plan=ctx.result?.plans[ctx===display?selected:0];
     write(p.label+' · '+p.source+'。'+p.evidence+(plan?'\n'+plan.title+' · '+plan.story+'\n'+plan.light+'。'+plan.camera:''))
   }
   function compare(active){
     const older=$('caOlder');
     if(!older)return;
     older.hidden=!active;
     hold.setAttribute('aria-pressed',String(active));
     hold.textContent=active?'上一张 · 松开返回':'按住看上一张'
   }
   hold.onpointerdown=e=>{
     if(!e.isPrimary||e.button!==0)return;
     hold.setPointerCapture(e.pointerId);compare(true)
   };
   hold.onpointerup=hold.onpointercancel=hold.onlostpointercapture=hold.onblur=()=>compare(false);
   hold.onkeydown=hold.onkeyup=e=>{
     if(e.key===' '||e.key==='Enter'){e.preventDefault();compare(e.type==='keydown')}
   };
   hold.oncontextmenu=e=>e.preventDefault();
   function resetCompare(){
     compare(false);hold.hidden=true;$('caOlder')?.remove()
   }
   const demo=()=>({
     subject:sample,asset:LSScene.read(api.scene()),base:{size:1920,background:LSBackdrops.normalize(api.scene().background)},defaults,mesh:null,
     info:{half:[.55,1,.35],kind:3,color:api.scene().material.liquid.slice(1).match(/../g).map(h=>parseInt(h,16))}
   });
   function recommend(ctx,msg='',prior=preferences){
     const state={...(ctx.mesh?ctx.mesh.snapshot():ctx.base)};
     state.background=LSBackdrops.normalize(ctx.background||state.background);
     const current=ctx===display?ctx.result?.plans[selected]?.state:null;
     const reference=current||(ctx.mesh?state:{view:ctx.asset.camera.yaw,pitch:ctx.asset.camera.pitch,
       x:ctx.asset.camera.panX,y:ctx.asset.camera.panY,zoom:Math.round(ctx.asset.camera.zoom*100)});
     const product=ctx.subject.current,brief=LSSubject.brief(msg);
     const query=brief.changeSize?msg.replace(/(?:主体|商品|产品|瓶子)(?:再|稍微)?(?:放大|缩小|大|小)一(?:点|些)/g,'')+'，机位不动':msg;
     const baseResult=LSDirector.recommend(ctx.info,state,ctx.defaults,query,prior,reference);
     const result=LSRecipes.adapt(baseResult,product,state);
     for(const p of result.plans){
       if(brief.changeSize){
         p.state.zoom=Math.max(30,Math.min(reference.detail?350:115,reference.zoom+brief.changeSize));
         p.state.detail=p.state.zoom>115;result.prefs.zoom=p.state.zoom;result.prefs.matched=true
       }
       if(brief.keepLight){
         for(const k of lightKeys)if(reference[k]!=null)p.state[k]=reference[k];
         p.light='保留当前灯光';result.prefs.matched=true
       }
     }
     if(ctx.mesh)for(const p of result.plans){
       p.state=ctx.mesh.framed(p.state,...dims(p.state,p.state.size));
       if(state.locked)p.camera='机位已锁定，保留当前构图。';
       if(state.lightsLocked)p.light='沿用已锁定的三灯参数'
     }
     if(!ctx.mesh)for(const p of result.plans){
       p.scene=demoScene(ctx.asset,p.state);
       if(brief.keepLight){
         const priorScene=current?ctx.result.plans[selected].scene:ctx.asset;
         p.scene.lights=priorScene.lights.map(l=>({...l}));p.scene.exposure=priorScene.exposure
       }
       const [key,fill,rim]=p.scene.lights;
       Object.assign(p.state,{light:key.azimuth,elevation:key.elevation,power:key.on?key.power:0,fill:fill.on?fill.power:0,rim:rim.on?rim.power:0,
         zoom:Math.round(p.scene.camera.zoom*100),view:p.scene.camera.yaw,pitch:p.scene.camera.pitch,x:p.scene.camera.panX,y:p.scene.camera.panY});
       if(ctx.asset.locked)p.camera='机位已锁定，保留当前构图。';
       if(ctx.asset.lightsLocked)p.light='沿用已锁定的三灯参数';
     }
     return result
   }
   async function paint(ctx,p,cv,edge){
     await LSBackdrops.ready;
     const [w,h]=dims(p.state,edge);
     if(!ctx.mesh){await nextPaint();cv.width=w;cv.height=h;api.thumb(cv,p.scene);return}
     const blob=await ctx.mesh.render(p.state,w,h);
     const bitmap=await createImageBitmap(blob);
     try{cv.width=w;cv.height=h;cv.getContext('2d').drawImage(bitmap,0,0)}finally{bitmap.close()}
   }
   function message(text,user=false){
     const list=$('caMessages');list.append(node('div',text,user?'caAsk':'caReply'));
     if(list.children.length>12)list.firstChild.remove();
     list.scrollTop=list.scrollHeight
   }
   function chips(list){
     $('caChips').replaceChildren(...list.map(txt=>{
       const b=node('button',txt);b.type='button';b.onclick=()=>send(txt);return b
     }))
   }
   // A review opened from the coach belongs to this proof only. Return
   // changes to its thumbnail, never to the editor without a second consent.
   function reviewPlan(focus){
     const ctx=display,idx=selected,p=ctx?.result?.plans[idx];
     if(!p||card.dataset.preview!=='ready'){message('等试片生成后再点「成片点评」。');return}
     const [width,height]=dims(p.state,p.state.size);
     const goal=p.state.detail?'detail':p.state.aspect==='1:1'?'hero':Math.abs(p.state.x)>.05?'poster':'balanced';
     LSReview.open({
       scene:ctx.mesh?p.state:p.scene,width,height,goal,focus,
       title:'摄影助理 · '+p.title,applyLabel:'更新试片',
       values:ctx.mesh?s=>s:LSAdvisor.sampleValues,
       prepare:ctx.mesh?(s,patch)=>ctx.mesh.framed({...s,...patch},width,height):LSAdvisor.samplePatch,
       proof:(cv,s)=>ctx.mesh?ctx.mesh.reviewProof(cv,s):LSAdvisor.sampleProof(api.thumb,cv,s),
       valid:()=>card.open&&ctx===display&&selected===idx&&p===ctx.result.plans[idx],
       apply(next,summary){
         if(ctx.mesh)p.state=next;
         else{
           p.scene=next;const v=LSAdvisor.sampleValues(next);
           for(const k of ['view','pitch','zoom','x','y','power','rim','fill'])p.state[k]=v[k]
         }
         const icon=$('caChoices').children[idx]?.querySelector('canvas');
         if(icon)paint(ctx,p,icon,190).catch(()=>{});
         showPlan(idx);message('已更新「'+p.title+'」试片。'+summary+'。工作台保持原样。')
       }
     })
   }
   function pickPlans(goal){
     const ctx=display,result=ctx?.result,plans=result?.plans||[];
     if(!card.open||guide||!plans.length)return;
     const chosen=selected;
     const entries=plans.map(p=>{
       const [width,height]=dims(p.state,p.state.size);
       const state=ctx.mesh?p.state:LSAdvisor.sampleValues(p.scene);
       return {title:p.title,state,width,height,proof:cv=>ctx.mesh?
         ctx.mesh.reviewProof(cv,p.state):LSAdvisor.sampleProof(api.thumb,cv,p.scene)}
     });
     const pick=LSPicker.open({
       entries,chosen,goal:goal||LSPicker.goalFor(entries[chosen].state,plans[chosen].state.aspect),
       context:'摄影助理 · 风格试片',useLabel:'预览所选方案',hint:'只切换助理试片，应用后才会修改工作台。',
       valid:()=>card.open&&display===ctx&&ctx.result===result&&selected===chosen,
       apply(i,best){
         const p=plans[i];
         preferences.style=preferences.chosen=p.id;
         if(i!==selected||card.dataset.preview==='error')showPlan(i);
         message('已选「'+p.title+'」'+(i===best?'，与本次选片建议一致':'')+'。可以接着调整，或应用到工作台。')
       }
     });
     return pick
   }
   $('caPick').onclick=()=>pickPlans();
   function showPlan(i){
     resetCompare();
     selected=i;
     const ctx=display,p=ctx.result.plans[i],s=p.state;
     $('caIndex').textContent=(i===0?'首选':'备选')+'　/　0'+(i+1);
     $('caStyle').textContent=p.title;$('caReason').textContent=p.story;
     $('caLight').textContent=lights(s)+' · 轮廓光 '+s.rim+'%';
     $('caAngles').textContent=angle(s)+' · '+s.zoom+'%'+(s.x>.05?' · 左侧留白':s.x<-.05?' · 右侧留白':'');
     $('caAngles').title=p.camera; $('caLight').title=p.light;
     card.querySelector('.caExplain').scrollTop=0;
     for(const [n,e] of Array.from($('caChoices').children).entries())e.setAttribute('aria-pressed',String(n===i));
     const id=++token,cv=node('canvas');$('caApply').disabled=true;$('caMeter').textContent='';
     $('caProgress').hidden=false;$('caProgress').textContent='正在用当前商品试光…';$('caPreview').hidden=true;
     card.dataset.preview='pending';
     paint(ctx,p,cv,ctx.mesh?540:352).then(()=>{
       if(id!==token||!card.open)return;
       const prev=$('caPreview');
       cv.id='caPreview';cv.setAttribute('aria-label',p.title+'试片');prev.replaceWith(cv);
       if(prev.width>1&&ctx.hasPreview){
         prev.id='caOlder';hold.before(prev);hold.hidden=false
       }
       ctx.hasPreview=true;
       const {summary,suggestion}=meter(cv);
       $('caProgress').hidden=true;$('caApply').disabled=false;$('caMeter').textContent=summary;
       if(suggestion){
         const change=node('button','试试'+suggestion+' ↗');
         change.onclick=()=>send(suggestion);$('caMeter').append(change)
       }
       const review=node('button','成片点评 ↗');review.id='caReview';review.type='button';
       review.onclick=()=>reviewPlan();$('caMeter').append(review);
       card.dataset.preview='ready'
     }).catch(err=>{if(id===token){$('caProgress').textContent=err.message;card.dataset.preview='error'}})
   }
   async function choices(ctx,container,edge,studio=false,first=0){
     const snapshot=ctx.result,buttons=snapshot.plans.map((p,i)=>{
       const b=node('button'),cv=node('canvas');b.dataset.style=p.id;b.title=(studio?'应用':'预览')+p.title;
       cv.width=1;cv.height=1;b.append(cv,node('span',p.title));
       b.onclick=()=>{
         if(studio)return applyMesh(p);
         preferences.style=preferences.chosen=p.id;
         if(i!==selected||card.dataset.preview==='error')showPlan(i)
       };
       return b
     });
     container.replaceChildren(...buttons);container.dataset.ready='0';
     if(!studio)showPlan(first);
     for(const [i,p] of snapshot.plans.entries()){
       await nextPaint();
       if(ctx.result!==snapshot||!buttons[i].isConnected||(!studio&&!card.open))return;
       const cv=buttons[i].firstChild;
       try{await paint(ctx,p,cv,edge);buttons[i].classList.add('hasPhoto')}
       catch(err){buttons[i].title=err.message;buttons[i].classList.add('unavailable')}
     }
     if(ctx.result===snapshot&&buttons[0].isConnected)container.dataset.ready='1'
   }
   function assignBackground(ctx,bg){
     ctx.background=LSBackdrops.normalize(bg);
     ctx.result={...ctx.result,plans:ctx.result.plans.map(p=>{
       const state={...p.state,background:ctx.background};
       return ctx.mesh?{...p,state}:{...p,state,scene:demoScene(ctx.asset,state)}
     })}
   }
   function changeProof(bg){
     assignBackground(display,bg);
     const p=display.result.plans[selected];
     preferences.style=preferences.chosen=p.id;
     message('已更换试片背景，保留「'+p.title+'」的机位和灯光。');
     choices(display,$('caChoices'),190,false,selected)
   }
   function advise(text){
     const info=flow.context(),q=text.trim();
     if(guide&&(/合格|角度够|还缺|还需要|怎么拍|拍哪里|拍几张|补拍|能停|可以停|下一步|建模|主体分割|草模|进度|采集/.test(q))){
       message(info.guidance||'请先查看当前选中的视角，再决定是否补拍。');return
     }
     const old=display.result?.plans[selected]?.state;
     let request=q;
     if(!guide&&old&&q.includes('背景')){
       let bg;
       request=q.split(',').filter(part=>{
         if(!part.includes('背景'))return true;
         const change=LSBackdrops.request(part,bg||old.background);
         if(!change)return true;
         bg=change;return false
       }).join(',');
       if(bg&&!request)return changeProof(bg);
       if(bg)display.background=LSBackdrops.normalize(bg)
     }
     const result=recommend(display,request),{plans,prefs}=result,p=plans[0];
     if(guide&&q)preflight={prefs,text:q,category:preflight?.category};
     if(q&&!prefs.matched&&!/推荐|适合|怎么拍|建议|拍摄|方案|恢复默认|清空偏好|重新推荐|重新开始/.test(q)){
       if(!guide&&!$('caChoices').children.length)advise('');
       message('我还不能确定你想要的画面。可以说用途、光线或角度，例如“电商白底，正面，亮一点”或“左边留白，机位 25 度”。');return
     }
     display.result=result;preferences=prefs;
     if(q)lastText=q;
     if(q&&old&&old.look===p.id&&!guide){
       const edits=[];
       for(const [k,label,unit] of [['power','主光','%'],['fill','补光','%'],['light','灯位','°'],['elevation','灯高','°'],['view','转角','°'],['pitch','俯仰','°'],['zoom','缩放','%'],['aspect','画幅',''],['rim','轮廓光','%'],['roughness','粗糙度','%']]){
         if(old[k]!==p.state[k])edits.push(label+' '+old[k]+unit+' → '+p.state[k]+unit)
       }
       if(old.x!==p.state.x)edits.push(p.state.x>0?'主体右移':p.state.x<0?'主体左移':'主体居中');
       message('保留「'+p.title+'」'+(edits.length?'，试片已调整。'+ '\n'+edits.join('，')+'。':'，当前试片已是这组设置。')+'\n'+(old.power!==p.state.power?'对照瓶肩和字标，检查亮部有没有失去细节。':p.camera))
     }else message((guide?'已记下拍摄方向，建模后再用你的商品试光。\n':q?'按你的要求试拍。\n':'')+'建议先试「'+p.title+'」。'+p.story+'\n'+p.light+'。'+p.camera+'\n'+angle(p.state)+'。');
     if(guide){$('caGuidePlan').textContent='建模后建议 · '+p.title+'　'+p.state.aspect;return}
     const locks=display.mesh?display.mesh.snapshot():display.asset;
     $('caNotice').textContent=lockNote(locks)||(display.mesh?'试片不改动工作台，确认后可撤销。':'当前为 AMBRE 样瓶，模型完成后将换成你的商品。');
     choices(display,$('caChoices'),190)
   }
   function send(text){
     const q=text.trim();if(!q)return;
     $('caInput').value='';message(q,true);
     const picking=LSPicker.request(q);
     if(picking&&!guide&&display?.result){pickPlans(picking);return}
     const check=LSReview.request(q);
     if(check&&!guide&&display){reviewPlan(check);return}
     const brief=LSSubject.brief(q);
     if(guide&&brief.id!=null)preflight={...preflight,category:brief.id};
     if(!guide&&display){
       if(brief.id!=null)setSubject(display,brief.id,true);
       if(brief.question||brief.why){explain(display,answer=>message(answer));return}
       const host=display.mesh?room.querySelector('.lsMesh'):$('center');
       if(!brief.rec&&brief.id==null&&host?.offsetWidth&&LSAdvisor.ask(host,q,answer=>message(answer)))return
     }
     advise(brief.q)
   }
   function dismiss(){
     token++;card.close()
   }
   async function catalog(){
     if(card.open)return;
     display=flow.context().mesh===glb&&session?{...session}:demo();
     const ctx=display,id=++token;
     const {plans}=recommend(ctx,'',{});
     $('caDesk').hidden=true;$('caCatalog').hidden=false;
     $('caCatalog').dataset.ready='0';$('coachHeading').textContent='摄影模板';
     $('caProduct').textContent=ctx.mesh?'当前商品 · '+ctx.mesh.getState().name:'体验样瓶 · AMBRE 07';
     $('caCatalogNote').textContent='五种方案使用同一件商品试光。选一张预览，再告诉小光你想怎么调整。';
     const buttons=plans.map(p=>{
       const b=node('button'),cv=node('canvas');
       b.dataset.template=p.id;b.append(cv,node('strong',p.title),node('span',p.light));
       b.onclick=()=>{if(!card.open)return;preferences={};lastText='';assistant(false,p.title,true)};
       return b
     });
     $('caCards').replaceChildren(...buttons);card.showModal();
     for(const [i,p] of plans.entries()){
       await nextPaint();if(id!==token||!card.open)return;
       try{await paint(ctx,p,buttons[i].firstChild,ctx.mesh?386:278)}
       catch(e){buttons[i].lastChild.textContent='预览不可用 · '+e.message}
     }
     if(token===id)$('caCatalog').dataset.ready='1'
   }
   function assistant(amb=false,question='',fromCatalog=false){
     if((card.open&&!fromCatalog)||$('resultRoom')?.open)return;
     token++;selected=0;$('caCatalog').hidden=true;$('caDesk').hidden=false;
     $('coachHeading').textContent='小光 · 摄影助理';$('caCards').replaceChildren();
     const ctx=flow.context();guide=flow.active()&&ctx.index!==2;
     display=(!amb&&!guide&&ctx.mesh&&ctx.mesh===glb&&session)?{...session}:demo();
     if(!guide)focusSubject(display.subject);
     display.result=null;
     $('caIdentity').hidden=guide;
     $('caDesign').hidden=guide;$('caGuide').hidden=!guide;
     $('caProduct').textContent=guide?(ctx.index?'三维重建':'智能采集'):display.mesh?'当前商品 · '+glb.getState().name:'体验样瓶 · AMBRE 07';
     $('caFeatures').textContent=LSDirector.analyze(display.info).summary;
     $('caMessages').replaceChildren();$('caInput').value='';
     $('caApply').textContent=display.mesh?'应用到工作台':'应用到样瓶';
     $('caStart').hidden=!!display.mesh||home.hidden;
     if(!card.open)card.showModal();
     if(guide){
       $('caStage').textContent=ctx.index?'02　/　三维重建':'01　/　智能采集';
       $('caTask').textContent=ctx.index?'检查拍摄视角':'下一步怎么拍？';
       $('caStatus').textContent=ctx.guidance||'请检查当前拍摄任务。';
       $('caContinue').textContent=ctx.index?'回到建模':'继续采集';
       $('caGuidePlan').textContent=lastText?'已记下 · '+lastText:'你可以提前告诉我成片的用途、风格和画幅。';
       message(ctx.guidance||'我会结合采集反馈告诉你下一步。');
       chips(ctx.index?['下一步做什么','黑金竖版海报','极简白底主图']:['还缺哪些角度','可以停拍吗','冰川冷调海报'])
     }else{
       presentIdentity(display);
       if(question)message('你可以继续调整，或告诉我商品的实际品类。');
       chips(['黑金轻奢','冰川冷调海报','自然晨曦','白底主图','深海水波','瓶标清晰','柔一点','左侧留白','亮一点']);
       if(question)send(question);
       else{if(lastText)message('沿用拍摄偏好 · '+lastText,true);advise('')}
     }
     $('caInput').focus({preventScroll:true})
   }
   $('caClose').onclick=$('caContinue').onclick=dismiss;
   $('caBrief').onsubmit=e=>{e.preventDefault();send($('caInput').value)};
   $('caInput').onkeydown=e=>{
     if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send(e.target.value)}
   };
   card.addEventListener('keydown',e=>e.stopPropagation());
   card.addEventListener('close',()=>{if(card.open)return;token++;resetCompare();$('caChoices').replaceChildren();$('caCards').replaceChildren();display=null});
   $('caForget').onclick=()=>{preferences={};lastText='';$('caMessages').replaceChildren();$('caInput').value='';advise('')};
   $('caStart').onclick=()=>{dismiss();$('launchFlow').click()};
   $('caBackdrop').onclick=()=>{
     const ctx=display,p=ctx.result?.plans[selected];if(!p)return;
     LSBackdrops.edit({initial:p.state.background,look:p.id,sample:!ctx.mesh,
       info:'先换试片背景，确认方案后再同步到工作台。',
       render:(background,cv)=>{
         const state={...p.state,background};
         return paint(ctx,{state,scene:ctx.mesh?null:demoScene(ctx.asset,state)},cv,ctx.mesh?850:490)
       },commit:changeProof})
   };
   $('caApply').onclick=()=>{
     const p=display.result.plans[selected];preferences.style=preferences.chosen=p.id;
     if(display.mesh){
       session.result=display.result;
       if(!flow.active())flow.show(2);
       applyMesh(p);refreshStudio()
     }else{open(p.scene);api.notify('已应用样瓶方案，按 Ctrl Z 可撤销')}
     dismiss()
   };
   $('homeCoach').onclick=()=>assistant();$('flowCoach').onclick=()=>assistant();
   $('homeTemplates').onclick=catalog;
   $('caDescribe').onclick=()=>assistant(false,'',true);
   $('localProjects').onclick=()=>projects.open();
   const inside=node('button','摄影助理','secondary');inside.id='studioCoach';
   inside.onclick=()=>assistant(true);$('saveTop').before(inside);
   const sampleBG=node('button','背景','secondary');sampleBG.id='studioBackdrop';
   inside.after(sampleBG);
   sampleBG.onclick=()=>{
     const scene=LSScene.read(api.scene()),look=scene.background?.look||['dawn','ice','ivory','dawn','gold'][scene.preset];
     LSBackdrops.edit({initial:scene.background||{id:'studio'},look,sample:true,
       render:(bg,cv)=>{
         const k=500/Math.max(scene.width,scene.height);
         cv.width=Math.round(scene.width*k);cv.height=Math.round(scene.height*k);
         api.thumb(cv,{...scene,transparent:false,background:{...bg,look}})
       },
       commit:bg=>{open({...scene,transparent:false,background:{...bg,look}});api.notify('已更新样瓶背景，按 Ctrl Z 可撤销')}
     })
   };

   function syncUndo(){
     $('adUndo').disabled=!!draft||!history.length;$('adHistory').disabled=!!draft||!history.length;
     $('adHistory').replaceChildren(node('option','历史方案 · '+history.length),...history.map((item,i)=>node('option',(i+1)+'　'+item.name+' · '+item.state.aspect)))
   }
   function say(text,fromUser=false){
     const list=$('adMessages');
     list.append(node('div',text,fromUser?'adRequest':'adAnswer'));
     if(list.children.length>16)list.firstChild.remove();
     list.scrollTop=list.scrollHeight
   }
   function previewControls(){
     const pending=!!draft;
     room.querySelector('.adSmart').dataset.preview=pending?'1':'0';
     $('adStatus').textContent=pending?'试调中':'本机';
     $('adKind').disabled=pending;
     $('adDecision').hidden=!pending;$('adIdeas').hidden=pending;
     $('adText').placeholder=pending?'继续调整，或确认本次试调':'例如「冷调，左侧留字」';
     for(const b of room.querySelectorAll('#adSave,#adResults,#adBackdrop,[data-m=set],[data-m=png]')){
       b.disabled=pending
     }
     syncUndo()
   }
   function keepManualAdjustments(current){
     if(!draft)return;
     // Manual camera or lamp moves during a preview remain in the undo base.
     for(const k of Object.keys(current)){
       if(JSON.stringify(draft.preview[k])!==JSON.stringify(current[k]))draft.base[k]=current[k]
     }
   }
   function discard(){
     if(!draft)return true;
     keepManualAdjustments(glb.snapshot());
     try{glb.apply(draft.base)}catch(e){api.notify(e.message);return false}
     draft=null;previewControls();say('已取消试调。');return true
   }
   function accept(){
     if(!draft)return;
     const now=glb.snapshot();
     keepManualAdjustments(now);
     const changed=JSON.stringify(draft.base)!==JSON.stringify(now);
     if(changed){
       history.unshift({state:draft.base,name:draft.name});history.length=Math.min(10,history.length)
     }
     if(draft.style){
       preferences={style:now.look,chosen:now.look};lastText='';
       session.result=recommend(session)
     }
     draft=null;previewControls();say(changed?'已应用，可在底栏撤销。':'当前参数和试调前相同。');refreshStudio()
   }
   function lockNote(state){
     return [state.locked?'机位已锁定，按 L 解锁。':'',state.lightsLocked?'灯光已锁定，按 Shift + L 解锁。':''].join('')
   }
   function openResults(pickGoal){
     if($('resultRoom')?.open||!glb||glb!==flow.context().mesh||draft)return;
     LSResults({mesh:glb,original:flow.context().original,save,notify:api.notify,
       plans:session.result.plans,pickGoal,close:()=>{if($('adResults'))$('adResults').focus()}})
   }
   function tryShot(text,proposal=null){
     const q=text.trim();
     if(!q||glb!==flow.context().mesh)return;
     say(q,true);
     const picking=LSPicker.request(q);
     if(picking){
       if(draft)say('先确认或取消当前试调，再让小光比较各个方案。');
       else openResults(picking);
       return
     }
     if(LSReview.request(q)){
       if(draft)say('请先确认或取消试调，再点评当前画面。');
       else LSAdvisor.ask(room.querySelector('.lsMesh'),q,say);
       return
     }
     const brief=LSSubject.brief(q);
     focusSubject(session.subject);
     if(brief.id!=null){
       if(draft){say('先确认或取消当前试调，再更改商品品类。');return}
       setSubject(session,brief.id,true);
       if(!brief.q)return
     }
     if(brief.question||brief.why){explain(session,say);return}
     try{
       if(!draft&&!brief.rec&&brief.id==null&&LSAdvisor.ask(room.querySelector('.lsMesh'),q,say))return;
       const before=glb.snapshot();
       keepManualAdjustments(before);
       const {edits,plan,style}=proposal?{edits:proposal.state,plan:proposal,style:true}:dockPlan(brief.q,before,session);
       if(!Object.keys(edits).length){
         say(style?'当前已是「'+plan.title+'」。':'可以说「补光亮一点」「主灯左移」或「背景换成深海」。');
         return
       }
       const preview=glb.apply(edits),list=describeEdits(before,preview,plan);
       if(!list.length){say(lockNote(before)||'当前已是这个设置，或已达到可调范围。');return}
       if(!draft)draft={name:$('adActive').textContent,base:before};
       draft.preview=preview;
       if(style)draft.style=preview.look;
       previewControls();
       const hint=lockNote(before)||(preview.look!==before.look?plan.light+'。':before.fill!==preview.fill?'留意暗部细节与字标清晰度。':'');
       say((hint?hint+'\n':'')+list.join(' · '))
     }catch(e){say(e.message)}
   }
   function applyMesh(plan){
     if(!glb||glb!==flow.context().mesh||!discard())return;
     const prev=glb.snapshot();
     try{
       const applied=glb.apply(plan.state);
       preferences.style=preferences.chosen=plan.id;
       history.unshift({state:prev,name:lookTitle(prev)});history.length=Math.min(history.length,10);
       $('adActive').textContent=plan.title;
       say(lockNote(applied)||plan.camera+' '+plan.light+'。');$('adDetails').textContent=angle(applied);
       syncUndo();highlight()
     }catch(e){api.notify(e.message)}
   }
   function lookTitle(state){
     const match=session.result.plans.find(p=>p.id===state.look);
     return match?.title||room.querySelector('.mxStyles button[data-look="'+state.look+'"]')?.textContent||'手动布光'
   }
   function highlight(){
     const id=glb.snapshot().look;
     for(const b of $('adThumbs').children)b.setAttribute('aria-pressed',String(b.dataset.style===id))
   }
   function refreshStudio(){
     assignBackground(session,glb.snapshot().background);
     const {plans,features}=session.result;
     presentIdentity(session);
     $('adFirst').textContent=plans[0].title;
     $('adFirst').onclick=()=>tryShot('试试推荐的「'+plans[0].title+'」',plans[0]);
     choices(session,$('adThumbs'),176,true);highlight()
   }
   function bind(mesh,category){
     watch?.disconnect();
     glb=mesh;history=[];draft=null;
     const subject=LSSubject.scan(mesh,category||preflight?.category);
     session={mesh,info:mesh.analyze(),defaults:mesh.defaults,subject};
     focusSubject(subject);
     if(preflight){
       preferences=preflight.prefs||{};lastText=preflight.text||'';preflight=null
     }
     const rec=recommend(session);session.result=rec;preferences=rec.prefs;
     room.querySelectorAll('.adToolbar,.adStrip,.adSmart').forEach(el=>el.remove());
     const el=room.querySelector('.lsMesh');
     room.classList.add('hasDirector');room.dataset.mode='smart';
     const head=node('div',null,'adToolbar');
     head.innerHTML='<div class="adModes"><button id="adSmart">智能</button><button id="adPro">专业</button></div><select id="adKind" aria-label="商品品类"></select><span id="adModel"></span><div class="spacer"></div><button id="adSave">保存项目</button><button id="adResults">成片中心　↗</button>';
     const smart=node('div',null,'adSmart');
     smart.innerHTML='<div class="adCap"><svg viewBox="0 0 40 40" aria-hidden="true"><use href="#iris"/></svg><b>小光 · 摄影助理</b><small id="adStatus"></small></div>'+
       '<div class="adScene"><span id="adActive">雾白</span><span id="adDetails"></span></div>'+
       '<div id="adMessages" role="log" aria-live="polite"><p id="adAdvice"></p></div>'+
       '<div class="adWrite"><div id="adIdeas"><button id="adFirst"></button><button>亮一点</button><button>主灯左移</button></div>'+
       '<div id="adDecision" hidden><button id="adCancel">取消</button><button id="adAccept">确认试调</button></div>'+
       '<form id="adQuery"><textarea maxlength="360" id="adText" rows="1" aria-label="输入拍摄要求"></textarea><button type="submit" aria-label="发送给小光" title="发送 · Enter">↑</button></form></div>';
     $('meshRoom').querySelector('.mxRight').prepend(smart);room.prepend(head);
     const foot=node('div',null,'adStrip');
     foot.innerHTML='<button id="adPlan">摄影方案<br><small>更换风格 ↗</small></button><div id="adThumbs"></div><div class="adTrail"><button id="adUndo">↶　撤销方案</button><select id="adHistory" aria-label="历史方案"></select></div>';
     room.append(foot);
     function mode(pro){
       if(pro&&!discard())return;
       room.dataset.mode=pro?'pro':'smart';
       $('adPro').setAttribute('aria-pressed',String(pro));$('adSmart').setAttribute('aria-pressed',String(!pro))
     }
     mode(false);$('adPro').onclick=()=>mode(true);$('adSmart').onclick=()=>mode(false);
     $('adResults').onclick=()=>openResults();
     $('adSave').onclick=()=>projects.save();
     const change=node('button','背景');change.id='adBackdrop';
     $('adSave').before(change);
     change.onclick=()=>{
       const shot=mesh.snapshot();
       LSBackdrops.edit({initial:shot.background,look:shot.look,
         render:(background,cv)=>paint(session,{state:{...shot,background}},cv,850),
         commit:background=>{
           mesh.apply({background});
           history.unshift({state:shot,name:$('adActive').textContent});history.length=Math.min(10,history.length);
           syncUndo();refreshStudio()
         }
       })
     };
     $('adAccept').onclick=accept;$('adCancel').onclick=discard;
     for(const b of $('adIdeas').querySelectorAll('button:not(#adFirst)'))b.onclick=()=>tryShot(b.textContent);
     $('adText').onkeydown=e=>{
       if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('adQuery').requestSubmit()}
       if(e.key==='Escape'&&draft&&!e.isComposing){e.stopPropagation();discard()}
     };
     $('adQuery').onsubmit=e=>{
       e.preventDefault();tryShot($('adText').value);$('adText').value='';$('adText').focus({preventScroll:true})
     };
     $('adPlan').onclick=()=>{if(discard())assistant()};
     function undo(i){
       const entry=history[i];if(!entry)return;
       mesh.apply(entry.state);history.splice(0,i+1);syncUndo();refreshStudio();
       $('adActive').textContent=entry.name;say(lockNote(mesh.snapshot())||'已恢复之前的布光和构图。');$('adDetails').textContent=angle(mesh.snapshot())
     }
     $('adUndo').onclick=()=>undo(0);
     $('adHistory').onchange=e=>undo(e.target.selectedIndex-1);
     function welcome(plan){
       const el=$('adAdvice');
       if(el)el.textContent=LSSubject.summary(subject.current,plan)+'\n'+plan.light+'。'+plan.camera
     }
     welcome(rec.plans[0]);
     LSSubject.refine(mesh,subject,flow.context().original,()=>{
       if(session?.subject!==subject)return;
       presentIdentity(session);
       if(subject.manual||draft||card.open||$('adMessages').children.length>1)return;
       if(subject.current.source==='包装文字'){
         session.result=recommend(session);refreshStudio();welcome(session.result.plans[0])
       }
     });
     $('adDetails').textContent=angle(mesh.snapshot());
     previewControls();refreshStudio();
     let lockState=JSON.stringify([mesh.snapshot().locked,mesh.snapshot().lightsLocked]);
     watch=new MutationObserver(()=>{
       if(!el.isConnected)return watch.disconnect();
       const state=mesh.snapshot();highlight();
       const locks=JSON.stringify([state.locked,state.lightsLocked]);
       if(!draft&&locks!==lockState){
         lockState=locks;session.result=recommend(session);refreshStudio()
       }else if(!draft&&JSON.stringify(session.background)!==JSON.stringify(state.background))refreshStudio();
       $('adActive').textContent=lookTitle(state);
       $('adDetails').textContent=angle(state);
       $('adDetails').title=lights(state)
     });
     watch.observe(el,{attributeFilter:['data-look']});
     watch.observe(room,{childList:true});
     LSAdvisor.product({
       host:el,mesh,blocked:()=>!!draft||mesh!==glb,
       apply(next,summary){
         if(draft||mesh!==glb||mesh!==flow.context().mesh)throw Error('当前商品已更换，请重新试调');
         const before=mesh.snapshot();
         const applied=mesh.apply(next);
         history.unshift({state:before,name:lookTitle(before)});
         history.length=Math.min(10,history.length);
         syncUndo();refreshStudio();$('adDetails').textContent=angle(applied);
         say('已采用看图建议 · '+summary+'。可在底栏撤销。')
       }
     })
   }
   $('steps').addEventListener('click',e=>{
     if(draft&&e.target.closest('button')&&!discard())e.stopPropagation()
   },true);
   flow.onModel(bind);
   return {assistant}
 }
})(globalThis);
