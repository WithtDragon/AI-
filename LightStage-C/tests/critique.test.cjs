'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {analyze}=require('../desktop/insight.js');
const {review}=require('../desktop/critique.js');
const state={view:15,pitch:4,x:0,y:0,power:92,fill:43,rim:90,zoom:100};
function proof({w=160,h=160,box=[40,20,120,140],paint=90,back=210,region,goal,scene,transparent}={}){
  const rgba=new Uint8ClampedArray(w*h*4),mask=new Uint8Array(w*h);
  const [l,t,r,b]=box;
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
    const inside=x>=l&&x<r&&y>=t&&y<b;
    mask[i]=inside?1:0;
    const color=inside?(typeof paint==='function'?paint(x,y):paint):back;
    rgba.set(Array.isArray(color)?color:[color,color,color,inside||!transparent?255:0],4*i)
  }
  const input=Object.freeze({width:w,height:h,mask,rgba,state:Object.freeze({...state,...scene}),goal,region});
  return review(input,analyze(input))
}
const item=(opts,id)=>proof(opts).items.find(c=>c.id===id);
const patchGlare=(x,y)=>x>=65&&x<95&&y>=60&&y<90?255:105;
const region={left:.36,right:.62,top:.45,bottom:.7};
test('missing and undersized subjects never become good ratings',()=>{
  for(const result of [review(),proof({box:[1,1,3,3]})]){
    assert.equal(result.valid,false);
    assert.deepEqual(result.items.map(c=>c.id),['glare','label','background','balance']);
    assert.ok(result.items.every(c=>c.level===null&&c.value===null&&!c.patches.length))
  }
});
test('connected glare is distinguished from highlights, white packaging and background',()=>{
  const large=item({paint:patchGlare},'glare');
  assert.equal(large.level,2);assert.equal(large.value,9.4);
  assert.ok(large.patches.some(p=>p.power<state.power));
  const specks=item({back:255,paint:(x,y)=>x%3||y%3?80:255},'glare');
  assert.equal(specks.level,0);assert.ok(specks.cost<large.cost);
  assert.equal(item({paint:255},'glare').level,null);
  assert.equal(item({paint:[255,163,77,255]},'glare').value,0)
});
test('overlay points use frame coordinates and boxes use exclusive end pixels',()=>{
  const [g,l,,b]=proof({paint:patchGlare,region}).items;
  assert.deepEqual(g.area,{left:65/160,top:60/160,right:95/160,bottom:90/160});
  assert.deepEqual(l.area,{left:58/160,top:.45,right:99/160,bottom:.7});
  assert.ok(Math.abs(b.center.x-.5)<.001&&b.center.y<.5);
  assert.match(b.evidence,/高占 75%/);
  assert.equal(item({scene:{view:180}},'label').area,undefined);
  assert.equal(item({paint:100},'glare').area,undefined);
  const detail=item({goal:'detail',box:[60,40,160,160]},'balance');
  assert.deepEqual(detail.center,{x:110/160,y:100/160})
});
test('label estimates require visible texture and an adequate front view or selection',()=>{
  const texture=x=>x%4===0?19:110;
  const angled={paint:texture,scene:{view:186}};
  for(const opts of [angled,{paint:texture,goal:'detail'},{paint:x=>x},{paint:90},
    {paint:texture,region:{...region,right:.38}},{paint:texture,region:{...region,right:Infinity}},
    {paint:texture,region:{...region,left:0,right:.17}}]){
    assert.equal(item(opts,'label').level,null)
  }
  const good=item({...angled,region},'label');
  assert.equal(good.level,0);assert.equal(good.value,91);assert.match(good.evidence,/框选区/);
  const weak=item({paint:texture,region:{...region,top:.01,bottom:.02}},'label');
  assert.equal(weak.level,null);
  const faint=item({paint:x=>x%4===0?75:90},'label');
  assert.match(faint.evidence,/估测/);assert.equal(faint.level,2);assert.ok(faint.cost>good.cost);
  assert.ok(faint.patches[0].fill>state.fill)
});
test('label selection only reads its own ROI and pins the camera',()=>{
  const paint=(x,y)=>y<60?(x%4===0?10:170):patchGlare(x,y);
  const result=proof({region,paint,goal:'hero',box:[5,8,120,128]});
  assert.equal(result.items[1].level,null);
  assert.ok(result.items[0].patches.length);
  for(const p of result.items.flatMap(c=>c.patches))assert.ok(Object.keys(p).every(k=>['power','fill','rim'].includes(k)))
});
test('background separation incorporates colour and excludes transparent areas',()=>{
  const low=item({back:96},'background');
  assert.equal(low.level,2);assert.equal(low.value,100);assert.ok(low.patches[0].rim>state.rim);
  assert.equal(item({back:[252,49,10,255]},'background').level,0);
  assert.equal(item({transparent:true},'background').level,null)
});
test('small hero shot gets a measured improvement at a larger size',()=>{
  const params={goal:'hero',scene:{sample:true,view:-19,zoom:50},w:200,h:150};
  const a=item({...params,box:[85,45,115,105]},'balance');
  assert.ok(a.level>0&&a.patches[0].zoom>50);
 assert.ok(a.patches.some(p=>p.zoom>50&&p.zoom<a.patches[0].zoom),'retain a gentler option when the largest resize weakens another reading');
  const b=item({...params,box:[70,15,130,135],scene:{...params.scene,...a.patches[0]}},'balance');
  assert.ok(b.level===0&&a.cost>b.cost+30)
});
test('intentional copy space and close-up crop are preserved while main shots can recenter',()=>{
  const box=[80,20,140,140];
  const hero=item({goal:'hero',box},'balance');
  assert.ok(hero.level>0&&hero.patches[0].x<0);
  const poster=item({goal:'poster',box},'balance');
  assert.equal(poster.level,0);assert.match(poster.advice,/左/);
  const crop=[0,0,160,140];
  assert.equal(item({box:crop,goal:'detail'},'balance').level,0);
  assert.equal(item({box:crop,goal:'hero'},'balance').level,2);
});
test('absolute patches obey camera and lamp locks, sample limits, and never change inputs',()=>{
  for(const sample of [true,false])for(const locked of [true,false])for(const lightsLocked of [true,false]){
    const scene={locked,lightsLocked,sample,rim:147};
    const {items}=proof({paint:patchGlare,back:106,box:[10,30,110,110],scene,goal:'hero'});
    for(const c of items){
      assert.ok(c.cost>=0&&c.cost<=100&&[null,0,1,2].includes(c.level));
      if(locked&&lightsLocked)assert.deepEqual(c.patches,[]);
      for(const patch of c.patches)for(const [name,value] of Object.entries(patch)){
        assert.ok(Number.isFinite(value));
        if(['power','fill','rim'].includes(name)){
          assert.ok(!lightsLocked&&value>=0&&value<=(sample?150:name==='fill'?160:180))
        }else assert.ok(!locked&&['zoom','view','pitch','x','y'].includes(name))
      }
    }
  }
});
