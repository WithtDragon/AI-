'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../desktop/director.js');
const {profile,adapt}=require('../desktop/recipes.js');
const director=globalThis.LSDirector;
const object={kind:1,half:[.64,1,.49],color:[147,130,111]};
const neutral=look=>({look,light:-45,elevation:32,power:105,fill:70,rim:95,roughness:32,
 fillAngle:60,fillHeight:20,rimAngle:-135,rimHeight:35});
const base={...neutral('porcelain'),aspect:'5:6',size:1920,view:37,pitch:7,x:-.12,y:.03,zoom:88,
 detail:false,background:{id:'studio'}};
const ask=(id,q='',prev,info=object,live=base)=>
 adapt(director.recommend(info,live,neutral,q,prev?.prefs),{id},live);
const top=r=>r.plans[0].state;
const list={perfume:'gold',skincare:'ice',drink:'ocean',box:'ivory',jar:'dawn',
 tube:'ivory',device:'ice',jewelry:'gold',bottle:'ivory'};

test('商品种类同时影响方案顺序、灯位、光比与构图，保留五张独立试片',()=>{
 const signatures=new Set();
 for(const [id,style] of Object.entries(list)){
   const r=ask(id);
   assert.equal(profile(id).style,style);
   assert.equal(r.prefs.chosen,style);assert.equal(r.plans[0].id,style);
   assert.equal(r.plans[0].story,profile(id).reason);
   assert.equal(new Set(r.plans.map(item=>item.id)).size,5);
   assert.ok(r.plans.every(p=>p.light&&p.camera&&p.story&&p.id===p.state.look));
   assert.equal(r.prefs.lastFrame.view,top(r).view);
   const s=r.plans.find(p=>p.id==='gold').state;
   signatures.add([s.light,s.power,s.fill,s.rim,s.view,s.pitch,s.zoom].join('/'))
 }
 assert.equal(signatures.size,Object.keys(list).length);
 assert.ok(top(ask('jar')).pitch>top(ask('drink')).pitch);
 assert.ok(top(ask('skincare')).fill>top(ask('perfume')).fill)
});
test('明确风格和参数优先，负面指令排除被拒绝的方案',()=>{
 const q='冷调，左斜30度，俯拍12度，主灯角度-76度，灯高28度，补光强度56%，轮廓光强度88%，缩放92%，9:16';
 const r=ask('perfume',q);
 assert.equal(r.prefs.chosen,'ice');
 for(const {state:s} of r.plans){
   assert.deepEqual([s.view,s.pitch,s.light,s.elevation,s.fill,s.rim,s.zoom,s.aspect],
     [330,12,-76,28,56,88,92,'9:16'])
 }
 const next=ask('perfume','不要冰川冷调',r);
 assert.ok(!next.plans.some(p=>p.id==='ice'));
 const alt=ask('perfume','换一种风格',next);
 assert.notEqual(alt.prefs.chosen,next.prefs.chosen)
});
test('左侧文案、清晰标签和海报画幅可同时保留，细调亮度不改变构图',()=>{
 const a=ask('perfume','冰川冷调海报，标签清晰，左边留白');
 const b=ask('perfume','再亮一点',a);
 assert.equal(top(a).look,'ice');assert.equal(top(b).look,'ice');
 assert.equal(top(a).aspect,'9:16');assert.ok(top(a).x>0);assert.equal(top(a).view,0);
 for(const k of ['view','pitch','aspect','x','y','detail','zoom'])assert.equal(top(b)[k],top(a)[k],k);
 assert.equal(top(b).power,top(a).power+19);
 assert.equal(top(b).fill,top(a).fill+12)
});
test('保留实际试片的角度作为下一次相对转动的起点',()=>{
 const first=ask('perfume'),second=ask('perfume','向左转5度',first),third=ask('perfume','再向左转5度',second);
 assert.equal(top(first).view-top(second).view,5);
 assert.equal(top(second).view-top(third).view,5);
 const result=ask('device','主灯右转5度，保持机位');
 assert.equal(top(result).light,base.light+5);
 assert.equal(top(result).view,base.view)
});
test('主光、补光和轮廓光可以设到零，独立锁不允许偏移',()=>{
 const off=top(ask('box','功率0%，补光强度0%，轮廓光强度0%'));
 assert.deepEqual([off.power,off.fill,off.rim],[0,0,0]);
 for(const locked of [true,false]){
   const s=top(ask('drink','左斜20度，功率99%',null,object,{...base,locked,lightsLocked:!locked}));
   for(const key of locked?['view','pitch','x','y','zoom','detail']:
     ['light','elevation','power','fill','fillAngle','fillHeight','rim','rimAngle','rimHeight'])assert.equal(s[key],base[key]);
   assert.equal(locked?s.power:s.view,locked?99:340)
 }
});
test('无法识别的商品按形状与色调推荐，平薄模型限制初始环绕角度',()=>{
 const info={kind:0,half:[1,.4,.08],color:[19,22,24]};
 const result=ask('other','',null,info);
 assert.equal(top(result).look,'ivory');assert.equal(top(result).aspect,'16:9');
 assert.ok(result.plans.every(p=>p.state.view<=8));
 assert.equal(profile('__proto__').style,'ivory');
 assert.equal(top(ask('other','特写',null,info)).detail,true)
});
test('适配过程不改动底稿，也不会跨商品修改原来的偏好',()=>{
 const raw=director.recommend(object,base,neutral,'黑金，俯拍8度');
 const prior=JSON.stringify(raw);
 const a=adapt(raw,{id:'perfume'},base), b=adapt(raw,{id:'device'},base);
 top(a).background.id='ocean';a.prefs.avoid.push('gold');a.prefs.lastFrame.view=85;
 assert.equal(JSON.stringify(raw),prior);assert.equal(top(b).background.id,'studio');
 assert.ok(!b.prefs.avoid.includes('gold'));assert.notEqual(b.prefs.lastFrame.view,85)
});
test('连续提亮时商品参数不会压住亮度上限，反向调整立即生效',()=>{
 let r=ask('jewelry');
 for(let i=0;i<12;i++)r=ask('jewelry','再亮一点',r);
 assert.equal(top(r).power,180);assert.ok(top(r).fill>70&&top(r).fill<=160);
 assert.equal(top(ask('jewelry','补光强度160%')).fill,160);
 assert.ok(top(ask('jewelry','再暗一点',r)).power<180)
});
