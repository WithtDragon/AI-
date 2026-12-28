'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {analyze}=require('../desktop/insight.js');
const {review}=require('../desktop/critique.js');
const {rank}=require('../desktop/selection.js');

// Exercise the same observations as the two editors, without a DOM or GPU.
function proof(index,{box=[56,20,144,180],view=0,pitch=0,detail=false,
  paint=100,back=215,region,title='方案 '+index}={}){
 const width=200,height=200,rgba=new Uint8ClampedArray(width*height*4),mask=new Uint8Array(width*height);
 const [l,t,r,b]=box,state={view,pitch,detail};
 for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i++){
   const inside=x>=l&&x<r&&y>=t&&y<b;
   const v=inside?(typeof paint==='function'?paint(x,y):paint):back;
   mask[i]=inside?255:0;rgba.set([v,v,v,255],4*i)
 }
 const input={width,height,rgba,mask,state,region};
 const result=analyze(input);
 return {index,title,state,stats:result.stats,items:review(input,result).items}
}
const stripes=delta=>x=>x%4<2?100:100+delta;
test('no recommendation without readable proofs or valid product bounds',()=>{
 for(const input of [null,[],[null],[{stats:{valid:false}}],[proof(0,{box:[55,55,56,56]})],
    [{stats:{valid:true,bounds:{left:0,right:NaN,top:0,bottom:1}}}]]){
   const r=rank(input,'hero');
   assert.equal(r.best,null);assert.match(r.reason,/手选/);assert.ok(r.rows.every(x=>!x.eligible))
 }
 const only=rank([proof(1,{box:[0,0,2,3]}),proof(0)]);
 assert.equal(only.best,0);assert.match(only.reason,/仅/);
 assert.deepEqual(only.rows.map(x=>x.index),[0,1])
});
test('one set, different choices for product hero and copy space',()=>{
 const shots=[proof(3,{box:[110,35,184,165],view:27}),proof(9)];
 const hero=rank(shots,'hero'),poster=rank(shots,'poster');
 assert.equal(hero.best,9);assert.equal(poster.best,3);
 assert.match(poster.rows[0].why,/左侧留白 55%/);
 assert.equal(rank([proof(0,{box:[160,87,179,113]}),shots[0]],'poster').best,3);
 assert.match(rank([proof(7,{box:[15,35,90,165]}),shots[1]],'poster').rows[0].why,/右侧留白 55%/)
});
test('hero prefers the front even when yaw wraps and brightness is identical',()=>{
 const oblique=proof(1,{view:78}),front=proof(0,{view:359});
 assert.equal(rank([oblique,front],'hero').best,0);
 assert.match(rank([oblique,front],'hero').rows[0].why,/正面相差 1°/)
});
test('intentional detail crops do not win the main image by scale',()=>{
 const clipped=proof(4,{box:[35,0,170,200],detail:true}),full=proof(6);
 assert.equal(rank([full,clipped],'detail').best,4);
 assert.equal(rank([full,clipped],'hero').best,6);
 assert.equal(rank([clipped],'poster').best,null);
 assert.equal(rank([clipped],'balanced').rows[0].eligible,false);
 const before=[proof(0),proof(1,{view:45})],after=[proof(0,{box:[30,0,180,140]}),before[1]];
 assert.equal(rank(before,'hero').best,0);assert.equal(rank(after,'hero').best,1)
});
test('unreadable label is never rated as a strong label',()=>{
 const plain=proof(1),hidden=proof(2,{view:130,paint:stripes(145)});
 assert.equal(rank([plain,hidden],'label').best,null);
 const r=rank([hidden,proof(7,{paint:stripes(17)}),plain,proof(5,{paint:stripes(90)})],'label');
 assert.equal(r.best,5);assert.match(r.rows[0].why,/90\/255/);
 assert.equal(r.rows.filter(x=>x.eligible).length,2);assert.match(r.rows[0].note,/核对/)
});
test('dominant glare, shadow clipping and similar background edges lose to a clear product',()=>{
 const a=proof(2,{paint:(x,y)=>x>75&&x<125&&y>72&&y<128?255:100});
 const b=proof(1,{back:103}),c=proof(3,{paint:4}),d=proof(0);
 for(const shot of [a,b,c]){
   const r=rank([shot,d]);assert.equal(r.best,0);
   assert.match(r.rows[1].note,/亮斑|弱轮廓|近黑/)
 }
});
test('exact duplicates cannot win on title, order or identity, and close calls are disclosed',()=>{
 const a=proof(8),b={...a,index:3,title:'特别推荐'},c=proof(4,{view:1});
 const r=rank([a,b,c],'hero');assert.equal(r.best,null);assert.match(r.reason,/相同/);
 assert.deepEqual(r.rows.map(v=>v.index),[8,3,4]);
 const s=rank([c,a],'hero');assert.equal(s.best,8);assert.match(s.reason,/接近/)
});
test('sorting is deterministic, leaves input untouched and exposes evidence without scores',()=>{
 const arr=[proof(6,{box:[120,32,189,165]}),proof(3,{paint:stripes(99)}),proof(1,{paint:255}),proof(0)];
 const initial=structuredClone(arr);Object.freeze(arr);
 for(const target of ['hero','balanced','poster','label','detail','unknown']){
   const first=rank(arr,target);
   assert.deepEqual(rank(arr,target),first);
   for(const row of first.rows){
     assert.deepEqual(Object.keys(row).sort(),['eligible','index','note','why']);
     assert.ok(row.why.length<=55&&row.note.length<=40)
   }
 }
 assert.deepEqual(initial,arr);assert.deepEqual(rank(arr,'unknown'),rank(arr,'balanced'))
});
