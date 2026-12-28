'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {categories,identify,parse,fromLabel}=require('../desktop/recognition.js');

function object(w,h,depth,shape=()=>1){
  const width=w+22,height=h+30,mask=new Uint8Array(width*height);
  for(let row=0;row<h;row++){
    const span=Math.round(w*shape((row+.5)/h));
    const pos=(row+15)*width+11+Math.floor((w-span)/2);
    mask.fill(255,pos,pos+span)
  }
  return {width,height,mask,info:{half:[1,h/w,depth],color:[146,132,115],kind:1}}
}
const neck=y=>y<.29?.42:y<.36?.42+(y-.29)*8:1;
test('same material and bounds, different measured silhouettes',()=>{
  const plain=object(74,114,.6),bottle=object(74,114,.6,neck);
  assert.deepEqual(bottle.info,plain.info);
  assert.equal(identify(plain).id,'box');
  const result=identify({...bottle,name:'SOIR_07.glb'});
  assert.equal(result.source,'轮廓推测');assert.equal(result.id,'bottle');
  assert.equal(result.confidence,'待确认');
  assert.match(result.evidence,/瓶颈/);
});
test('minor stray pixels are ignored, neither the inputs nor another product are changed',()=>{
  const obj=object(74,114,.6,neck);obj.mask[0]=1;obj.mask[100]=255;
  const copy=structuredClone(obj);
  assert.equal(identify(obj).id,'bottle');
  assert.deepEqual(obj,copy);
  assert.equal(identify({...obj,override:'drink'}).id,'drink');
  assert.equal(identify(obj).id,'bottle');
});
test('jar, tapered tube, and thin rectangular device have distinct physical evidence',()=>{
  assert.equal(identify(object(104,74,.94,y=>y<.25?.87:1)).id,'jar');
  assert.equal(identify(object(60,126,.57,y=>y>.84?.56:1-y*.37)).id,'tube');
  assert.equal(identify(object(56,108,.1)).id,'device');
});
test('thin ring needs a real opening, solid circle is inconclusive',()=>{
  const obj=object(84,84,.12,y=>2*Math.sqrt(y*(1-y)));
  assert.equal(identify(obj).id,'other');
  for(let i=0;i<obj.mask.length;i++){
    if(Math.hypot(i%obj.width-52.5,Math.floor(i/obj.width)-56.5)<27)obj.mask[i]=0
  }
  assert.equal(identify(obj).id,'jewelry');
});
test('no guessed contents from proportions, blank, clipped, inconsistent or fragmented masks',()=>{
  const b=object(66,115,.54,neck);
  for(const bad of [null,{}, {info:b.info}, {...b,mask:null}, {...b,width:b.width+2},
    {...b,mask:new Uint8Array(b.mask.length)}, {...b,info:{half:[1,.6,.8]}},
    object(83,83,1),object(6,24,.7,neck),object(87,98,.58,y=>1-y)]){
    assert.equal(identify(bad).id,'other')
  }
  const bad=structuredClone(b);
  for(let y=0;y<bad.height;y++)bad.mask[y*bad.width+(bad.width>>1)]=0;
  assert.equal(identify(bad).id,'other');
  b.mask.copyWithin(0,15*b.width);assert.equal(identify(b).id,'other')
});
test('overrides, built-in sample and names are transparent and ordered',()=>{
  assert.equal(identify({sample:true,name:'phone.glb'}).id,'perfume');
  assert.equal(identify({sample:true,override:'other'}).id,'other');
  assert.equal(identify({name:'drink.glb',override:'perfume'}).source,'用户指定');
  assert.equal(identify({name:'无色模型.glb',override:'constructor'}).id,'other');
  assert.equal(identify({name:'d:/香水/model.glb'}).id,'other');
  for(const [name,id] of [['PerfumeBottle.glb','perfume'],['北方香水礼盒.glb','box'],
    ['提亮精华液.glb','skincare'],['可乐330ml.GLB','drink'],['奶油面霜罐.glb','jar'],
    ['牙膏软管.glb','tube'],['earbuds_23.glb','device'],['silverRing.glb','jewelry'],['bottle_2.glb','bottle']]){
    const r=identify({name});assert.equal(r.id,id,name);assert.equal(r.source,'文件名');
    assert.equal(r.confidence,'待确认')
  }
});
test('natural language corrections select a product, not an advertising aesthetic',()=>{
  for(const {id,label} of categories)assert.equal(parse(label),id,label);
  for(const [text,id] of [['我拍的是香水，想要暖调','perfume'],['这是护肤精华液','skincare'],
    ['这不是香水而是饮料','drink'],['这不是香水，是一罐啤酒','drink'],['按饮料来拍','drink'],
    ['这是香水礼盒，左侧留白','box'],['把它当成蓝牙耳机','device'],['我想拍一瓶香水','perfume'],
    ['这是耳机，拍成香水的感觉','device'],['这枚戒指','jewelry'],['改为软管','tube']]){
    assert.equal(parse(text),id,text)
  }
  for(const text of [null,'','不是香水','不要按香水来拍','别用香水风','不要香水，想要冷调',
    '想要珠宝质感','要像香水一样高级','请按香水广告风格来','把商品移到左边','换成咖啡色背景',
    '适合香水吗？','这是手机壳','用手机拍','手机竖版','瓶子移到右侧','是护肤品还是饮品？','换成冷调、左边留字、机位别动']){
    assert.equal(parse(text),null,String(text))
  }
});
test('OCR joins spaced characters, limits evidence and excludes generic label text',()=>{
  for(const [text,id] of [['香 水 100 ml','perfume'],['精 华 液','skincare'],['Eau  de\nParfum','perfume'],
    ['HYDRATING SERUM 30ML','skincare'],['BOTTLED SPARKLING WATER','drink'],['无 线 耳 机','device'],
    ['洗 面 奶\n成 分 水 香水','skincare'],['含 氟 牙 膏','tube']]){
    const r=fromLabel(text);assert.equal(r?.id,id,text);
    assert.equal(r.source,'包装文字');assert.equal(r.confidence,'待确认');
  }
  const label=fromLabel('private@example.org SERUM ingredients: aqua parfum');
  assert.equal(label.id,'skincare');assert.ok(!label.evidence.includes('example'));
  assert.match(label.evidence,/SERUM/);
  for(const text of ['water','BOX','INGREDIENTS: WATER, ALCOHOL, PARFUM','配 料 香 水',
    'SOIR 07','glass bottle','SERUM WITH EAU DE PARFUM','广告','other','',null])assert.equal(fromLabel(text),null)
});
