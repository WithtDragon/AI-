'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
require('../desktop/recognition.js');
require('../desktop/director.js');
const {brief,choose,make,scan,saved}=require('../desktop/subject.js');
test('商品品类和拍摄要求分开解析，保留未加标点的后半句',()=>{
 const q=brief('这是精华液想拍冷调海报，左边留字');
 assert.equal(q.id,'skincare');assert.match(q.q,/冷调海报,左侧留白/);
 const change=brief('不是饮料，是香水，不要冰川，拍主图');
 assert.equal(change.id,'perfume');assert.equal(change.q,'不要冰川,拍主图');
 assert.equal(brief('希望有香水广告的感觉').id,null)
});
test('左边留字时可以指定保留机位，继续降低补光不移动商品',()=>{
 const origin={view:37,pitch:6,fill:47,zoom:91};
 const p=LSDirector.intent(brief('换成冷调、左边留字、机位别动').q,{},origin);
 assert.equal(p.style,'ice');assert.equal(p.view,37);assert.equal(p.side,1);
 const u=LSDirector.intent(brief('再把补光弱一点').q,p,origin);
 assert.equal(u.fill,35);assert.equal(u.holdCamera,true);assert.equal(u.style,'ice');
 assert.equal(u.bright,undefined);assert.equal(LSDirector.intent('主光调到80%',p,origin).power,80);
 assert.equal(brief('只调整构图，灯光不变').keepLight,true)
});
test('自动推断、用户更正和重新导入隔离',()=>{
 const mesh={getState:()=>({name:'serum01.glb'}),productOutline:()=>({}),analyze:()=>({half:[.4,.8,.2]})};
 const first=scan(mesh);assert.equal(first.current.id,'skincare');
 choose(first,'drink');assert.equal(saved(mesh),'drink');assert.equal(first.current.confidence,'已确认');
 const second=scan(mesh);assert.equal(second.current.id,'skincare');assert.equal(saved(mesh),'');
 const restored=scan(mesh,'drink');assert.equal(restored.current.id,'drink');choose(restored,'');assert.equal(restored.current.id,'skincare');
 const other=make(LSRecognition.identify({sample:true}));assert.equal(other.current.id,'perfume')
});
test('推荐理由和编辑指令分开处理',()=>{
 assert.equal(brief('为什么推荐这个风格').why,true);
 assert.equal(brief('换成冷调，主体大一点').changeSize,10);
 assert.equal(brief('恢复自动识别').id,'');
 assert.equal(brief('左边留标题，补光弱一点').q,'左侧留白,补光弱一点');
 assert.equal(brief('为什么推荐这个风格').id,null)
});