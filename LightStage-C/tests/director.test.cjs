// Run with node tests/director.test.cjs. No browser, model weights or network.
'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
require('../desktop/director.js');
const {analyze,intent,recommend}=globalThis.LSDirector;

// Representative proportions and sampled sRGB of the SOIR demonstration mesh.
const bottle=Object.freeze({half:Object.freeze([.649,1,.39]),color:Object.freeze([146,132,115]),kind:1,triangles:501760});
const base=Object.freeze({aspect:'5:6',size:1920,view:72,pitch:38,zoom:164,x:-.07,y:.3,clay:true,look:'porcelain'});
const styles=['gold','ice','dawn','ivory','ocean'];
// Identical light levels isolate the planner's own increments from the shader presets.
const defaults=look=>({look,light:-48,power:100,elevation:32,fill:80,rim:90,roughness:50});
const ask=(text,prior,info=bottle)=>recommend(info,base,defaults,text,prior?.prefs);
const shot=result=>result.plans[0].state;

test('使用实际模型信息，兼容无贴图、平面和暗色物体',()=>{
  const scanned=analyze(bottle);
  assert.equal(scanned.shape,'细长轮廓');
  assert.equal(scanned.tone,'暖色为主');
  assert.equal(scanned.material,'顶点投色');
  assert.equal(analyze({half:[1,.7,0],kind:0,color:null}).tone,'无原始颜色');
  const flat=ask('',null,{half:[1,.42,.08],kind:2,color:[20,25,20]});
  assert.equal(flat.features.material,'内嵌贴图');
  assert.equal(flat.features.tone,'偏暗');
  assert.equal(shot(flat).aspect,'16:9');
  assert.ok(shot(flat).fill>defaults('ivory').fill);
});

for(const [id,text] of [
  ['gold','香水瓶，想要黑金奢华、暗调和金色轮廓光'],
  ['ice','想给这瓶香水拍一张冷调海报，瓶标要清楚'],
  ['dawn','清晨暖光，木纹桌面，绿色树影'],
  ['ivory','白底电商主图，简单干净，正面展示'],
  ['ocean','想做深海水纹，青蓝轮廓，16:9 广告横幅']
]){
  test('首选场景 '+id+' · '+text,()=>{
    const r=ask(text);
    assert.equal(r.prefs.chosen,id);
    assert.equal(r.plans[0].id,id);
    assert.deepEqual(r.plans.map(p=>p.id).sort(),[...styles].sort());
    for(const p of r.plans){
      assert.equal(p.state.look,p.id);
      assert.equal(p.state.size,base.size);
      assert.equal(p.state.clay,false);
      assert.ok(p.camera&&p.story&&p.light);
      assert.ok(r.plans[0].score>=p.score);
    }
  })
}
test('标签可读、竖版海报和补光约束同时生效',()=>{
  const r=ask('给玻璃瓶做冷调海报，瓶标要看清楚');
  for(const {state:s} of r.plans){
    assert.equal(s.aspect,'9:16');assert.equal(s.view,0);assert.equal(s.pitch,0);
    assert.ok(s.fill>80);
  }
});
test('构图方向与灯光方向相互独立',()=>{
  const left=shot(ask('广告横幅，左侧留白，从左边打光'));
  const right=shot(ask('广告横幅，右侧留白，从右边打光'));
  assert.equal(left.aspect,'16:9');
  assert.ok(left.x>0&&left.light<0);
  assert.ok(right.x<0&&right.light>0);
  assert.equal(shot(ask('广告横幅，商品居中')).x,0);
});
test('平台比例和明确指定的画幅',()=>{
  assert.equal(shot(ask('淘宝商品主图')).aspect,'1:1');
  assert.equal(shot(ask('小红书竖版封面')).aspect,'3:4');
  assert.equal(shot(ask('抖音竖屏海报')).aspect,'9:16');
  assert.equal(shot(ask('小红书海报，比例４：５')).aspect,'4:5');
});
test('明确数值、极限值和角度取模',()=>{
  const s=shot(ask('机位-12度，俯拍89度，主灯-145度，光强200%，缩放400%'));
  assert.equal(s.view,348);assert.equal(s.pitch,80);assert.equal(s.light,-145);
  assert.equal(shot(ask('主灯-220度')).light,-180);
  assert.equal(shot(ask('主灯225度')).light,180);
  assert.equal(s.power,180);assert.equal(s.zoom,350);
  assert.equal(shot(ask('强度０％')).power,0);
});
test('高光柔化、轮廓光与补光可叠加',()=>{
  const s=shot(ask('减弱反光，增加补光，勾边'));
  assert.ok(s.roughness>50&&s.fill>80&&s.rim>90);
});
test('追问沿用风格、画幅和灯位，换一种与重置各自生效',()=>{
  const first=ask('深海秘境，左侧留白，横幅，主灯方向-60度');
  Object.freeze(first.prefs);Object.freeze(first.prefs.avoid);
  const next=ask('再亮一点',first);
  assert.equal(next.prefs.chosen,'ocean');
  assert.equal(shot(next).aspect,'16:9');assert.equal(shot(next).light,-60);
  assert.ok(shot(next).power>shot(first).power);
  const other=ask('换一种',next);
  assert.ok(other.plans.every(p=>p.id!=='ocean'));
  const reset=ask('恢复默认',other);
  assert.deepEqual(reset.plans,ask('').plans);
  assert.equal(intent('你好').matched,false);
});
test('单项排除不会反向选中被拒风格',()=>{
  const r=ask('不要黑金，改成冰川冷调',ask('黑金奢华'));
  assert.equal(r.prefs.chosen,'ice');
  assert.ok(r.plans.every(p=>p.id!=='gold'));
});

// Regression cases for overlapping words, punctuation and retained turns.
test('灯光角度不应替换机位角度',()=>{
  const s=shot(ask('主灯角度-70，俯拍20度，旋转11度'));
  assert.equal(s.light,-70);assert.equal(s.view,11);assert.equal(s.pitch,20);
  const old=ask('黑金，机位26度');
  assert.equal(shot(ask('灯光角度-40度',old)).view,26);
});
test('右侧补光方向覆盖上一轮的左向主灯',()=>{
  const s=shot(ask('换到右侧光',ask('主灯-45度')));
  assert.ok(s.light>0,'期待右侧光，实际主灯角度 '+s.light);
});
test('拉远可覆盖上一轮的绝对缩放',()=>{
  const s=shot(ask('拉远',ask('缩放150')));
  assert.ok(s.zoom<150,'期待低于 150%，实际缩放 '+s.zoom);
});
test('换风格时明说的目标优先于随机替换',()=>{
  const r=ask('换一种冰川冷调',ask('深海秘境'));
  assert.equal(r.prefs.chosen,'ice');
});
test('顿号和连词可以串联多个排除项',()=>{
  const r=ask('不要黑金、冰川和深海，极简米白即可');
  assert.equal(r.prefs.chosen,'ivory');
  assert.deepEqual(r.plans.filter(p=>['gold','ice','ocean'].includes(p.id)).map(p=>p.id),[]);
});
test('左右侧打光均能识别',()=>{
  assert.equal(intent('左侧打光').dir,-1);
  assert.equal(intent('右侧打光').dir,1);
});
test('明确仰拍角度覆盖默认低机位',()=>{
  assert.equal(shot(ask('仰拍10度')).pitch,-10);
});
test('全角数字、冒号和排版负号可以组合',()=>{
  const s=shot(ask('４：５，缩放１２０%，机位−12°，俯仰５度'));
  assert.equal(s.aspect,'4:5');assert.equal(s.view,348);assert.equal(s.pitch,5);assert.equal(s.zoom,120);
});
test('连续提亮可累计，触顶后调暗立即生效',()=>{
  let r=ask('深海，机位27度，俯拍12度，主灯-39度');
  for(const n of [119,138,157,176,180,180,180]){
    r=ask('再亮一点',r);
    assert.equal(shot(r).power,n);
    assert.equal(shot(r).look,'ocean');
  }
  assert.ok(shot(ask('暗一点',r)).power<180);
  assert.equal(shot(ask('光强80%',r)).power,80);
});
test('追问主图、柔光或标签只改变相关设置',()=>{
  const a=ask('冰川冷调，机位27度，俯拍12度，主灯-39度');
  const b=ask('改成电商主图',a),c=ask('柔光，亮一点',b),d=ask('瓶标清晰',c);
  for(const r of [b,c,d]){
    const v=shot(r);
    assert.equal(v.look,'ice');assert.equal(v.light,-39);assert.equal(v.aspect,'1:1');
    assert.equal(v.view,r===d?0:27);assert.equal(v.pitch,r===d?0:12)
  }
  assert.equal(shot(ask('白底主图',d)).look,'ivory');
});
test('灯光数值可同时指定且不会串到相机参数',()=>{
  const a=ask('黑金，机位26，俯拍9度，主灯仰角42，主光角度-58，轮廓光强度125%，补光强度32%，粗糙度70%，主光强度85%');
  const s=shot(a);
  assert.deepEqual([s.view,s.pitch,s.light,s.elevation,s.rim,s.fill,s.roughness,s.power],[26,9,-58,42,125,32,70,85]);
  const b=shot(ask('左侧面打光',a));
  assert.equal(b.view,26);assert.equal(b.light,-58);
});
test('多轮示例保留机位、尺寸与灯光风格，并为文案移动商品',()=>{
  const r=ask('再亮一点，瓶子往右移动，左边给我留出广告文案的位置',ask('给香水瓶拍一张偏冷色的小红书海报，瓶标要清楚'));
  assert.equal(shot(r).aspect,'3:4');assert.equal(shot(r).view,0);
  assert.equal(shot(r).look,'ice');assert.ok(shot(r).x>0);assert.ok(shot(r).power>100);
});
test('机位、配色与参考素材变化会影响建议',()=>{
  const cool=ask('',null,{half:[1,1,.8],kind:1,color:[60,120,185]});
  const warm=ask('',null,{half:[1,1,.8],kind:1,color:[178,90,47]});
  assert.equal(shot(cool).look,'ice');assert.equal(shot(warm).look,'dawn');
  const thin=ask('',null,{half:[1,1,.06],kind:0,color:null});
  assert.equal(shot(thin).view,6);assert.equal(shot(thin).look,'ivory');
});
test('可以重新启用上一轮排除的风格，追问不会修改冻结的旧偏好',()=>{
  const a=ask('不要冰川冷调，也不要黑金，选深海秘境');
  assert.ok(!a.plans.some(p=>['ice','gold'].includes(p.id)));
  Object.freeze(a.prefs);Object.freeze(a.prefs.avoid);
  const b=ask('换成冰川冷调',a);
  assert.equal(shot(b).look,'ice');assert.ok(!b.plans.some(p=>p.id==='gold'));
});

const live=Object.freeze({...base,view:37,pitch:7,detail:false,zoom:93,light:-48,fillAngle:54,rimAngle:132});
const fromStudio=(text,ref=live)=>recommend(bottle,ref,defaults,text,{chosen:'gold'});
test('相机左右微调使用当前机位，穿过正面和背面时角度连续',()=>{
  for(const [text,start,end] of [
    ['往左转 15°',37,22],['再往左转5度',37,32],['再向右转十度',37,47],
    ['往左转十五度',5,350],['向右旋转１２°',355,7],['往左转５度',181,176],
    ['稍微侧一点',0,10],['再侧一点',37,47],['再侧一点',323,313],
    ['稍微侧一点',87,90],['再正一点',355,0],['再正一点',37,27]
  ]){
    const r=fromStudio(text,{...live,view:start});
    assert.equal(r.prefs.matched,true,text);assert.equal(shot(r).view,end,text);
    assert.equal(shot(r).pitch,live.pitch,text)
  }
});
test('绝对左右斜角优先于瓶标正面建议，俯拍和补光仍可叠加',()=>{
  for(const [text,target] of [
    ['右斜30°，瓶标要清楚',30],['瓶标要清楚，左斜三十度',330],
    ['左侧45度，标签清晰',315],['往右转到60度，正面瓶标清晰',60]
  ]){
    const r=fromStudio(text);
    assert.equal(shot(r).view,target,text);assert.equal(shot(r).pitch,live.pitch,text);
    assert.ok(shot(r).fill>defaults('gold').fill)
  }
  const a=fromStudio('右斜30°，瓶标要清楚，俯拍12度，补光强度54%');
  assert.deepEqual([shot(a).view,shot(a).pitch,shot(a).fill],[30,12,54])
});
test('相对转角跟随上一张和手动选中的试片，连续追问不复用上一次的增量',()=>{
  const a=ask('黑金，侧拍37度，俯拍8度');
  Object.freeze(a.prefs);Object.freeze(a.prefs.lastFrame);
  const b=ask('再往左转5度',a),c=ask('再往左转5度',b),d=ask('亮一点',c);
  assert.deepEqual([a,b,c,d].map(r=>shot(r).view),[37,32,27,27]);
  const selected={...live,view:315,pitch:20};
  const e=recommend(bottle,base,defaults,'再向右转5度',d.prefs,selected);
  assert.equal(shot(e).view,320);assert.equal(shot(e).pitch,20)
});
test('独立调灯和仅换背景保留当前拍摄角度、画幅、缩放和留白',()=>{
  const camera=s=>[s.view,s.pitch,s.zoom,s.x,s.y,s.aspect,s.detail];
  for(const text of ['镜头不动，只换黑金背景','只调整灯光','主灯往右转15度','再亮一点','左侧面打光','机位保持不动，主光角度-68度']){
    const r=fromStudio(text);
    assert.equal(r.prefs.matched,true,text);
    for(const {state} of r.plans)assert.deepEqual(camera(state),camera(live),text)
  }
  const m=fromStudio('主灯往左转15度，补光往右转十度，轮廓光往左移6度');
  assert.deepEqual([shot(m).light,shot(m).fillAngle,shot(m).rimAngle],[-63,64,126]);
  const b=fromStudio('主灯往右转12度，瓶子往左转5度，左边留白');
  assert.deepEqual([shot(b).light,shot(b).view],[-36,32]);assert.ok(shot(b).x>0)
});
test('拒绝转动不会触发机位调整，平移和左侧打光不触发环绕',()=>{
  for(const text of ['不要往左转15度','别再向右转五度','不要右斜30度']){
    assert.equal(shot(fromStudio(text)).view,37,text)
  }
  assert.equal(shot(fromStudio('不要往左转，往右转10度')).view,47);
  assert.equal(shot(fromStudio('右侧30度打光')).light,30);
  assert.equal(shot(fromStudio('右侧30度打光')).view,37);
  assert.equal(intent('瓶子往右移一点').view,undefined);
  assert.equal(intent('瓶子往右移一点').side,1);
  assert.equal(intent('瓶子往左转10度').side,undefined)
});
