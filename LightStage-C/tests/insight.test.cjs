'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {analyze}=require('../desktop/insight.js');
const neutral={view:37,pitch:6,x:0,y:0,zoom:100,light:-38,elevation:30,power:92,fill:48,rim:90};
function proof({box=[28,14,72,86],subject=120,background=220,state,goal,bounds,maskValue=255}={}){
  const width=100,height=100;
  const rgba=new Uint8ClampedArray(4*width*height),mask=new Uint8Array(width*height);
  const [l,t,r,b]=box;
  for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i++){
    const inside=x>=l&&x<r&&y>=t&&y<b;
    const source=inside?subject:background;
    mask[i]=inside?maskValue:0;
    const value=typeof source==='function'?source(x,y):source;
    rgba.set(Array.isArray(value)?value:[value,value,value,255],4*i)
  }
  return {width,height,rgba,mask,state:Object.freeze({...neutral,...state}),goal,bounds}
}
const read=opts=>analyze(proof(opts)),light=opts=>read(opts).cards[0],angle=opts=>read(opts).cards[1],frame=opts=>read(opts).cards[2];
test('masked subject rather than backdrop drives near-black, near-white and brightness stats',()=>{
  for(const background of [0,255]){
    const {stats,cards}=read({background,maskValue:1});
    assert.equal(stats.count,44*72);assert.equal(stats.high,0);assert.equal(stats.low,0);
    assert.equal(stats.median,120);assert.equal(stats.occupancy,.72);
    assert.deepEqual(cards.map(c=>c.id),['light','angle','frame']);
    assert.ok(cards.every(c=>c.patch===null&&c.severity===0));
  }
});
test('identical camera settings, opposite lighting recommendations from actual pixels',()=>{
  const a=light({subject:255}),b=light({subject:7});
  assert.ok(a.patch.power<neutral.power&&b.patch.fill>neutral.fill);
  assert.match(a.reason,/100%/);assert.match(b.reason,/7\/255/);
  assert.ok(a.reason.includes(a.patch.power+'%'));assert.ok(b.reason.includes(b.patch.fill+'%'));
});
test('small glossy reflections and saturated amber do not trigger broad highlight warnings',()=>{
  assert.equal(light({subject:(x,y)=>x===41&&y<50?255:135}).patch,null);
  assert.equal(light({subject:[255,160,80,255]}).patch,null)
});
test('local glare suggests trying a small side angle, broad white does not',()=>{
  const glare=angle({subject:(x,y)=>x>=43&&x<57&&y>=45&&y<55?255:135});
  assert.deepEqual(glare.patch,{view:45});
  assert.equal(angle({subject:255}).patch,null)
});
test('measures both halves relative to the subject, not the screen centre',()=>{
  const c=light({box:[4,14,44,86],subject:x=>x<24?45:160});
  assert.match(c.title,/左/);assert.ok(c.patch.fill>neutral.fill);
  assert.match(c.reason,/45 和 160/)
});
test('side separation changes with background and disappears on a transparent plate',()=>{
  const m=read({background:124});assert.equal(m.stats.weakEdge,1);assert.ok(m.cards[0].patch.rim>neutral.rim);
  const a=read({background:[120,120,120,0]});
  assert.equal(a.stats.weakEdge,null);assert.equal(a.cards[0].patch,null);
  assert.equal(light({background:[255,90,0,255]}).patch,null);
  assert.equal(light({background:220,subject:224}).patch,null)
});
test('intentional low-key light is preserved unless the outline merges',()=>{
  const state={look:'gold'};
  assert.equal(light({subject:30,background:100,state:{look:'gold',fill:160,power:180}}).patch,null);
  assert.equal(light({subject:38,background:100,state}).patch,null);
  assert.ok(light({subject:38,background:31,state}).patch.rim>neutral.rim)
});
test('camera recommendations respect side, existing 37 degrees, and intent',()=>{
  assert.equal(angle({state:{view:323}}).patch,null);
  assert.deepEqual(angle({state:{view:270}}).patch,{view:-37});
  assert.deepEqual(angle({state:{view:90}}).patch,{view:37});
  assert.deepEqual(angle({state:{pitch:60}}).patch,{pitch:10});
  assert.deepEqual(angle({goal:'hero',state:{pitch:24}}).patch,{view:0,pitch:4});
  assert.equal(angle({state:{view:180}}).patch,null);
  assert.equal(angle({goal:'detail',state:{view:90}}).patch,null)
});
test('normal margins, cropped boundaries, full bounds and deliberate detail have distinct results',()=>{
  const box=[28,0,72,100];
  assert.ok(frame({box}).patch.zoom<100);
  assert.ok(frame({box,bounds:{left:.28,top:-.4,right:.72,bottom:1.4}}).patch.zoom<frame({box}).patch.zoom);
  assert.equal(frame({box,state:{detail:true}}).patch,null);
  assert.equal(frame({box,goal:'detail'}).patch,null);
  assert.equal(frame({box:[25,12,75,88]}).patch,null);
  assert.equal(frame({box:[40,36,60,64]}).patch.zoom,115)
});
test('poster copy space is retained, hero offset correction uses the renderer’s coordinate system',()=>{
  const opts={box:[51,18,85,82]};
  assert.equal(frame({...opts,goal:'poster'}).patch,null);
  const glb=frame({...opts,goal:'hero',state:{x:.36}});
  const sample=frame({...opts,goal:'hero',state:{sample:true,x:.18}});
  assert.ok(Math.abs(glb.patch.x)<.001&&Math.abs(sample.patch.x)<.001);
  assert.ok(frame({goal:'hero',box:[24,27,76,99]}).patch.y>0)
});
test('camera and lamp locks are independent and no patch survives a lock',()=>{
  for(const locked of [false,true])for(const lightsLocked of [false,true]){
    const {cards}=read({box:[25,0,65,99],subject:250,state:{view:90,locked,lightsLocked}});
    assert.deepEqual(cards.map(c=>c.locked),[lightsLocked,locked,locked]);
    for(const c of cards){
      assert.equal(c.patch===null,c.locked);
      if(c.locked)assert.equal(c.action,'')
    }
  }
});
test('recommendations stay within AMBRE and GLB limits',()=>{
  assert.equal(light({subject:5,state:{sample:true,fill:143}}).patch.fill,150);
  assert.equal(light({subject:5,state:{fill:149}}).patch.fill,160);
  assert.equal(light({subject:250,state:{power:0,fill:0,rim:0}}).patch,null);
  assert.equal(light({subject:5,state:{power:0,fill:0,rim:0}}).patch.power,20);
  assert.equal(frame({box:[40,35,60,65],state:{sample:true,zoom:145}}).patch.zoom,250)
});
test('empty and unreadable samples never trigger a change or fabricate measurements',()=>{
  for(const p of [{},proof({maskValue:0}),proof({box:[20,21,24,27]}),proof({subject:[10,10,10,0]})]){
    const {cards,stats}=analyze(p);
    assert.equal(stats.valid,false);assert.ok(cards.every(c=>!c.action&&c.patch===null));
    assert.equal(stats.high,undefined)
  }
});
