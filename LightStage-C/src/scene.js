(function (root) {
'use strict';
const presets=[
 ['琥珀暮光','#170e0b','#a36234','#351d11','#ffcc85',.38,'#ffe5c4','#ffe9d0','#ffb669',-46,88,30,96],
 ['冰川蓝调','#0c182c','#477398','#182b43','#c5f6ff',.66,'#e4f4ff','#89bfff','#97ebff',48,87,47,114],
 ['云雾白','#c0bcb7','#f6f2ef','#beb8b0','#fffef8',.45,'#fffcf6','#f9ffff','#ffffff',-42,99,66,73],
 ['玫瑰砂岩','#35171b','#b96d64','#572f2c','#ffcfad',.65,'#ffe4d0','#ffb891','#fff0eb',48,98,32,116],
 ['午夜黑金','#060709','#252425','#101113','#ad8555',.3,'#ffe7bf','#b2c8ef','#ffc568',-65,112,16,130]
];
function make(i=0) {
 const [title,top,bottom,floor,glow,glowX,a,b,c,az,p,q,r]=presets[i];
 const light=(id,color,power,azimuth,elevation,size)=>({id,color,power,azimuth,elevation,size,on:true});
 return {schema:'lightstage.studio/1',name:'琥珀之境',width:1600,height:1200,transparent:false,preset:i,
 camera:{yaw:15,pitch:7,focal:70,zoom:1,panX:0,panY:0},locked:false,lightsLocked:false,
 parts:{glass:true,cap:true,liquid:true,label:true},material:{liquid:'#b65110',cap:'#1a1717',roughness:.12},
 environment:{top,bottom,floor,glow,glowX,brightness:1,reflection:i===2?.19:.42},
 lights:[light('key',a,p,az,32,110),light('fill',b,q,az>0?-72:72,15,85),light('rim',c,r,az>0?-142:142,26,70)],exposure:0};
}
function changePreset(s,i){
 const p=make(i);
 s.preset=i;s.environment=p.environment;
 if(!s.lightsLocked){s.lights=p.lights;s.exposure=0}
}
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
// Scene files and history store only composition controls. Decoded photos
// live outside the scene and a custom key is meaningful only to its owner.
function background(raw={}){
 const looks=['gold','ice','dawn','ivory','ocean'];
 const value=(key,lo,hi,fallback)=>Number.isFinite(raw[key])?clamp(raw[key],lo,hi):fallback;
 const bg={
   id:['studio','auto','solid','custom',...looks].includes(raw.id)?raw.id:'studio',
   color:typeof raw.color==='string'&&/^#[0-9a-f]{6}$/i.test(raw.color)?raw.color:'#ffffff',
   zoom:value('zoom',100,200,100),x:value('x',-100,100,0),y:value('y',-100,100,0),
   blur:value('blur',0,24,0),light:value('light',40,150,100)
 };
 if(bg.id==='auto'&&looks.includes(raw.look))bg.look=raw.look;
 if(bg.id==='custom'&&typeof raw.key==='string'&&/^[\w-]{1,72}$/.test(raw.key))bg.key=raw.key;
 return bg;
}
function read(data){
 if(typeof data==='string')data=JSON.parse(data);
 if(data?.schema!=='lightstage.studio/1'||!Array.isArray(data.lights)||data.lights.length!==3)throw Error('请选择 LightStage C 的场景文件');
 const s=make();
 function num(obj,key,lo,hi){if(!Number.isFinite(obj?.[key])||obj[key]<lo||obj[key]>hi)throw Error('参数超出范围 · '+key);return obj[key];}
 function col(obj,key){if(typeof obj?.[key]!=='string'||!/^#[0-9a-f]{6}$/i.test(obj[key]))throw Error('颜色参数有误');return obj[key];}
 if(typeof data.name==='string')s.name=data.name.trim().slice(0,32)||s.name;
 s.preset=Number.isInteger(data.preset)&&presets[data.preset]?data.preset:0;
 if(data.background&&typeof data.background==='object')s.background=background(data.background);
 s.width=Math.round(num(data,'width',320,4096));s.height=Math.round(num(data,'height',320,4096));
 if(s.width/s.height<.45||s.width/s.height>2.3)throw Error('画幅不受支持');
 const plan=data.composition;
 if(plan?.mode==='shot' && Number.isInteger(plan.index) && plan.index>=0 && plan.index<5)
   s.composition={mode:'shot',index:plan.index};
 else if(plan?.mode==='fit' && ['left','center','right'].includes(plan.anchor))
   s.composition={mode:'fit',height:num(plan,'height',.50,.82),anchor:plan.anchor};
 // Versions 0.10.0–1 could save a viewport click as a missing orientation,
 // two null offsets and the minimum zoom. Recover only that exact signature.
 let camera=data.camera;
 if(camera?.zoom===.5&&camera.panX===null&&camera.panY===null&&
    !('yaw' in camera)&&!('pitch' in camera)){
   const focal=num(camera,'focal',28,120);
   camera={yaw:0,pitch:3,zoom:clamp(75/focal,.5,2.5),panX:0,panY:0,focal};
 }
 for(let [key,a,b] of [['yaw',-180,180],['pitch',-5,65],['zoom',.5,2.5],['panX',-.8,.8],['panY',-.8,.8],['focal',28,120]])s.camera[key]=num(camera,key,a,b);
 for(let key in s.parts){if(typeof data.parts?.[key]!=='boolean')throw Error('缺少部件参数');s.parts[key]=data.parts[key]}
 for(let l of s.lights){
   let orig=data.lights.find(x=>x?.id===l.id);l.color=col(orig,'color');
   if(typeof orig.on!=='boolean')throw Error('灯光开关有误');l.on=orig.on;
   for(let [k,a,b] of [['power',0,150],['elevation',0,90],['azimuth',-180,180],['size',20,220]])l[k]=num(orig,k,a,b);
 }
 for(let k of ['top','bottom','floor','glow'])s.environment[k]=col(data.environment,k);
 for(let [k,m] of [['glowX',1],['brightness',2],['reflection',1]])s.environment[k]=num(data.environment,k,0,m);
 s.exposure=num(data,'exposure',-2,2);s.locked=data.locked===true;s.lightsLocked=data.lightsLocked===true;s.transparent=data.transparent===true;
 s.material.liquid=col(data.material,'liquid');s.material.cap=col(data.material,'cap');s.material.roughness=num(data.material,'roughness',0,1);
 return s;
}
root.LSScene={make,presets,changePreset,clamp,read,background};
})(globalThis);
