// node tests/mesh-framing.cjs — the orthographic GLB camera needs no GPU here.
'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {cameraFrame,contain,protectedShot}=require('../desktop/mesh.js');
require('../desktop/director.js');

const bottle=[.649,1,.39],wide=[1,.28,.34];
const dimensions=[[1600,1920],[960,1200],[512,512],[900,1200],[675,1200],[1200,675]];
const origin={view:0,pitch:0,zoom:100,x:0,y:0};

test('机位、三灯独立锁定，历史方案不能改变当前锁定开关',()=>{
  const camera={view:37,pitch:7,x:.07,y:.05,zoom:104,detail:false};
  const lamps={light:-44,elevation:31,power:117,fillAngle:64,fillHeight:20,fill:55,rimAngle:164,rimHeight:40,rim:111};
  const preset={...origin,detail:true,light:46,power:90,fill:13,rim:8,look:'gold',background:{id:'ice'}};
  for(const locked of [true,false])for(const lightsLocked of [true,false]){
    const live=Object.freeze({...camera,...lamps,locked,lightsLocked});
    const next=protectedShot(live,Object.freeze({...preset,locked:!locked,lightsLocked:!lightsLocked}));
    assert.deepEqual(next,{...preset,...(locked?camera:{}),...(lightsLocked?lamps:{}),locked,lightsLocked});
  }
});

test('锁定 37° 后在各种画幅中仅限制越界位移，不自动切换特写',()=>{
  const live={view:37,pitch:12,x:.32,y:-.41,zoom:104,detail:false,locked:true};
  for(const [w,h] of dimensions){
    const shot=contain(protectedShot(live,{...origin,zoom:167,detail:true}),bottle,w,h);
    assert.equal(shot.view,37);assert.equal(shot.pitch,12);
    assert.equal(shot.zoom,104);assert.equal(shot.detail,false);
    assert.ok(Math.abs(shot.x)<=.32&&Math.abs(shot.y)<=.41);
  }
});

test('普通取景在不同商品、画幅、机位和过量拖动下保持四周至少 4% 边距',()=>{
  for(const half of [bottle,wide,[1,1,1],[1,.43,0]]){
    for(const [w,h] of dimensions){
      for(const view of [0,32,90,119,180,237,270,355]){
        for(const pitch of [-80,-15,0,40,80]){
          for(const zoom of [30,100,115,350]){
            const raw={view,pitch,zoom,x:5,y:-3};
            const shot=contain({...raw},half,w,h);
            const {a,b,c,d,k,x,y}=cameraFrame(raw,half,w,h);
            assert.equal(shot.x,x);assert.equal(shot.y,y);
            assert.deepEqual(contain({...shot},half,w,h),shot);
            for(let i=0;i<8;i++){
              const [px,py,pz]=half.map((v,j)=>i&(1<<j)?v:-v);
              const u=(a*px-b*pz)*k/w+x;
              const v=(-b*d*px+c*py-a*d*pz)*k/h+y;
              assert.ok(Math.max(Math.abs(u),Math.abs(v))<=.92+1e-10);
            }
          }
        }
      }
    }
  }
});

test('未标记特写的旧项目恢复安全缩放，横幅仍可留白',()=>{
  const legacy=contain({...origin,x:1,y:-1,zoom:350},wide,675,1200);
  assert.equal(legacy.detail,false);
  assert.equal(legacy.zoom,115);
  assert.equal(legacy.x,0);
  const ad=contain({...origin,x:.37,zoom:86,view:16},bottle,1920,1080);
  assert.equal(ad.x,.37);
  const edge=contain({...origin,x:20},wide,675,1200);
  const reversed=contain({...edge,x:edge.x-2/675},wide,675,1200);
  assert.ok(reversed.x<edge.x);
});

test('明确请求特写可裁边，中心始终在画面内并可以恢复全景',()=>{
  const ask=(text,prefs)=>globalThis.LSDirector.recommend(
    {half:bottle,kind:1,color:[141,136,130]},origin,
    look=>({look,power:100,fill:80,light:-45,rim:80,roughness:35}),text,prefs);
  const close=ask('瓶身特写');
  const detail=contain({...close.plans[0].state,x:1,y:-1},bottle,1600,1920);
  assert.equal(detail.detail,true);
  assert.equal(detail.zoom,155);
  assert.ok(Math.max(Math.abs(detail.x),Math.abs(detail.y))<=.65);
  const full=ask('全景，商品完整',close.prefs).plans[0].state;
  assert.equal(full.detail,false);
  assert.equal(full.zoom,100);
  assert.equal(contain({...detail,zoom:100},bottle,1600,1920).detail,false);
});
