const test=require('node:test'),assert=require('node:assert/strict');
const {gain,request,patches,change}=require('../desktop/review.js');
const base={valid:true,items:[{id:'glare',cost:41,level:1},{id:'label',cost:6,level:0}]};
function proof(a,b={}){return {valid:true,items:[{...base.items[0],...a},{...base.items[1],...b}]}}
test('试片实测有改善才可采用',()=>{
 assert.equal(gain(base,base,'glare'),0);
 assert.equal(gain(base,proof({cost:40}),'glare'),0);
 assert.ok(gain(base,proof({cost:27}),'glare')>0);
 assert.equal(gain(base,{valid:false},'glare'),0)
});
test('拒绝用更差的字迹或不可测的证据换高光',()=>{
 for(const b of [{level:2},{level:1},{level:null},{level:0,cost:60}])
  assert.equal(gain(base,proof({level:0,cost:0},b),'glare'),0);
 assert.equal(gain(base,proof({level:null,cost:0}),'glare'),0)
});
test('只允许可见的灯光和机位参数，组合修改不可突破锁',()=>{
 const item={patches:[{zoom:85},{zoom:85},{power:55},{view:25,power:48},{look:'ice'},{x:NaN}]};
 const state={zoom:70,view:3,power:80};
 assert.deepEqual(patches(item,{...state,locked:true}),[{power:55}]);
 assert.deepEqual(patches(item,{...state,lightsLocked:true}),[{zoom:85}]);
 assert.deepEqual(patches(item,{...state,lightsLocked:true,locked:true}),[]);
 assert.deepEqual(patches(item,state),[{zoom:85},{power:55},{view:25,power:48}]);
 assert.deepEqual(patches(item,state,{}),[{power:55}]);
 assert.deepEqual(patches(item,state,null,'detail'),[{power:55}])
});
test('只在点评意图下进入审片，保留拍摄指令',()=>{
 assert.equal(request('帮我点评这张成片'),'all');
 assert.equal(request('瓶标清楚吗'),'label');
 assert.equal(request('这张照片有什么问题'),'all');
 assert.equal(request('看下瓶标'),'label');
 assert.equal(request('帮我看看商品反光'),'glare');
 assert.equal(request('背景协调吗'),'background');
 assert.equal(request('重心怎么样'),'balance');
 for(const q of ['背景换成深海','帮我看看灯光','左边留白','提升瓶标清晰度','看看背景，换成白色'])
  assert.equal(request(q),false)
});
test('保留转角方向，过滤显示相同的变化',()=>{
 assert.equal(change({view:350,zoom:51,x:.253},{view:-10,zoom:84,x:.254}),'缩放 51% → 84%')
});
