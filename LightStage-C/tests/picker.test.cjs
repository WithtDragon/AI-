'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {request,goalFor,metrics}=require('../desktop/picker.js');
test('自然语言选片与设置单张试片分开',()=>{
 for(const [q,goal] of Object.entries({'帮我挑一张电商主图':'hero','哪张适合做海报':'poster','选图，瓶标哪个更清楚':'label','帮我选特写':'detail','比较这几张':'balanced','选片':'balanced'}))assert.equal(request(q),goal);
 for(const q of ['帮我挑一个背景','不要帮我选片','切换成自然晨曦','瓶标清楚吗','帮我选一套布光，主光调到 90%','为什么推荐这张','选一个方案','左侧留白','框选一张标签'])assert.equal(request(q),false,q)
});
test('根据当前构图预选用途，保留特写意图',()=>{
 assert.equal(goalFor({detail:true,aspect:'1:1'}),'detail');
 assert.equal(goalFor({aspect:'1:1'}),'hero');
 assert.equal(goalFor({x:-.25,aspect:'4:3'}),'poster');
 assert.equal(goalFor({},'9:16'),'poster');
 assert.equal(goalFor({}),'balanced')
});
test('面板中的测量数字对应试片，不把未知项当成零',()=>{
 const r=metrics({stats:{valid:true,bounds:{left:.32,top:.1,right:.85,bottom:.9}},items:[{id:'label',value:null},{id:'glare',value:0}],state:{view:335}});
 assert.deepEqual(r,{size:'高 80%',shift:'9%',front:'25°',space:'左 32%',edge:'待核对',glare:'0%',label:'待核对'});
 assert.deepEqual(metrics(null),{})
});
