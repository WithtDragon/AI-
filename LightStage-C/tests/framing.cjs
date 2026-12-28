// Run from the project root with node tests/framing.cjs. No browser or packages.
'use strict';
const assert = require('node:assert/strict');
require('../src/scene.js');
require('../src/optics.js');
require('../src/framing.js');
require('../src/delivery.js');
const {make, read} = LSScene;
const {measure, diagnosis, fit, shot, reframe, constrain} = LSFraming;
const ratios = ['4:3', '3:4', '1:1', '16:9', '9:16', '3:2', '2:3'];
const copy = s => JSON.parse(JSON.stringify(s));
let checks = 0;
function test(label, run) {
  run();
  console.log('PASS', label);
  checks++;
}
function near(got, target, delta, label) {
  assert(Math.abs(got - target) <= delta,
    label + ' expected ' + target + ' ± ' + delta + ', got ' + got);
}
function frame(s, ratio, edge = 960) {
  const [a,b] = ratio.split(':').map(Number);
  const k = edge / Math.max(a,b);
  return {...copy(s), width:Math.round(a*k), height:Math.round(b*k)};
}
function resized(s, ratio, edge) {
  const before = copy(s);
  const out = frame(s, ratio, edge);
  reframe(s, out);
  assert.deepEqual(s, before, 'Resizing changed the starting scene');
  return out;
}
function camera(s, index) {
  return {...copy(s), composition:{mode:'shot',index}, camera:shot(index,s)};
}
function reload(s) {
  const loaded = read(JSON.stringify(s));
  assert.deepEqual(loaded, s, 'Scene JSON lost camera, composition, or other fields');
  return loaded;
}

test('35 compositions round-trip and match in either order, including ad space and close-ups', () => {
  // Start from a different ratio on every pass. Using the same output
  // dimensions in both paths checks that cached camera data stays independent.
  for (const ratio of ratios) {
    const before = frame(make(), ratio === '4:3' ? '9:16' : '4:3');
    for (let i = 0; i < 5; i++) {
      const id = ratio + ' / shot ' + i;
      const chosenFirst = resized(reload(camera(before,i)), ratio);
      const resizedFirst = reload(camera(resized(before,ratio),i));
      assert.deepEqual(chosenFirst, resizedFirst, id + ' composition depends on order');
      const box = measure(chosenFirst, 288);
      const report = diagnosis(chosenFirst,box);
      assert(!box.empty, id + ' is invisible');
      if (i === 3) {
        assert(box.cropped && report.kind === 'crop', id + ' lost intentional crop');
        assert.match(report.text, /特写/);
        continue;
      }
      assert.equal(report.kind, 'ok', id);
      assert(box.margin >= .05, id + ' violates safe margin');
      near(box.cy, .48, .015, id + ' vertical center');
      if (i === 4) {
        // Vertical ads can be width-limited but still need room for copy.
        assert(box.left > .22 && box.left > box.right, id + ' lost left copy space');
        near(box.right,.125,.018,id + ' right margin');
        near(box.height,.63,.04,id + ' height');
      } else {
        near(box.cx,.5,.015,id + ' horizontal center');
        near(box.height,i === 0 ? .74 : .69,.02,id + ' height');
      }
    }
  }
});

test('Automatic framing keeps the default product height within two percentage points', () => {
  const base = make();
  const original = measure(base,320);
  assert(original.height > .65 && original.height < .71);
  const raw = measure(frame(base,'9:16'),320);
  assert(original.height - raw.height > .15, 'Control case should reproduce the narrow-frame shrink');
  for (const r of ratios) {
    const next = resized(base,r);
    const box = measure(next,320);
    near(box.height,original.height,.02,r + ' height');
    near(box.cx,original.cx,.013,r + ' horizontal center');
    near(box.cy,original.cy,.013,r + ' vertical center');
    assert.equal(diagnosis(next,box).kind,'ok',r);
  }
});

test('Custom fit plans retain both the requested height and the chosen anchor', () => {
  for (const [height,anchor] of [[.50,'left'],[.70,'center'],[.82,'right']]) {
    const base = make();
    base.composition = {mode:'fit',height,anchor};
    base.camera = fit(base,height,anchor);
    const out = reload(resized(reload(base),'1:1'));
    const box = measure(out,320);
    near(box.height,height,.02,anchor + ' fit height');
    near(anchor === 'center' ? box.cx : box[anchor],anchor === 'center' ? .5 : .125,.016,anchor);
  }
});

test('Off-frame and partially cropped products can be recovered without changing orientation', () => {
  for (const [panX,panY,kind] of [[.8,0,'empty'],[-.8,0,'empty'],[0,.8,'crop'],
    [0,-.8,'crop'],[-.63,.57,'crop'],[.74,-.72,'empty'],[.45,0,'crop']]) {
    const s = make();
    Object.assign(s.camera,{panX,panY});
    const r = diagnosis(s);
    assert.equal(r.kind,kind,JSON.stringify({panX,panY}));
    assert(r.canFit);
    const restored = {...s,camera:fit(s)};
    for (const k of ['yaw','pitch','focal']) assert.equal(restored.camera[k],s.camera[k]);
    const box = measure(restored,320);
    assert.equal(diagnosis(restored,box).kind,'ok');
    near(box.cx,.5,.013,'recovered center');
    near(box.height,.7,.018,'recovered height');
  }
  const hidden = make();
  hidden.parts.glass = hidden.parts.liquid = hidden.parts.cap = false;
  const r = diagnosis(hidden);
  assert.equal(r.kind,'empty');
  assert.equal(r.canFit,false,'Hiding all parts is different from accidental pan');
});

test('A locked camera takes precedence over an automatic plan', () => {
  for (const source of [make(),camera(make(),4)]) {
    source.locked = true;
    for (const ratio of ratios) {
      const next = resized(reload(source),ratio);
      assert.deepEqual(next.camera,source.camera,ratio);
      assert(next.locked);
    }
  }
});

test('Manual close-ups keep their crop without a preset identifier', () => {
  const s = camera(make(),3);
  delete s.composition;
  const d = diagnosis(s);
  assert.equal(d.kind,'crop');
  assert.doesNotMatch(d.text,/特写/);
  assert.deepEqual(resized(s,'3:4').camera,s.camera);
});

test('Diagnosis distinguishes a small margin from an actual crop', () => {
  const s = make();
  s.camera.panX = .315;
  const box = measure(s,320);
  assert(!box.cropped && box.margin > 0 && box.margin < .05);
  const d = diagnosis(s,box);
  assert.equal(d.kind,'tight');
  assert(d.canFit);
});

test('Exporting at a different pixel count alone does not move the camera', () => {
  for (const s of [make(),camera(make(),4)]) {
    assert.deepEqual(resized(s,'4:3',3200).camera,s.camera);
  }
});

test('Panning and zooming at the limits leave the real rendered silhouette inside 5%',()=>{
  const poses=[[0,3,70],[89,65,120],[-129,-5,28],[160,36,96],[35,60,110]];
  for(const r of ratios)for(const [yaw,pitch,focal] of poses){
    for(const dir of [-1,1]){
      const s=frame(make(),r);
      const desired={...s.camera,yaw,pitch,focal,zoom:2.5,panX:dir*4,panY:-dir*3};
      const actual=constrain(s,desired);
      assert.equal(actual.yaw,yaw);assert.equal(actual.pitch,pitch);assert.equal(actual.focal,focal);
      s.camera=actual;
      assert.equal(constrain(s),actual,'Already safe camera must not drift');
      const rendered=measure(reload(s),216);
      assert(!rendered.empty&&rendered.margin>=.05,JSON.stringify({r,actual,rendered}));
    }
  }
});

test('Visible components stay in frame independently and explicit macro still permits cropping',()=>{
  for(const part of ['cap','liquid','glass'])for(const ratio of ['9:16','16:9']){
    const s=frame(make(),ratio);
    s.parts={glass:false,liquid:false,cap:false,label:false,[part]:true};
    Object.assign(s.camera,{yaw:42,pitch:12,zoom:2.5,focal:120,panX:.8,panY:-.8});
    s.camera=constrain(s);
    assert(measure(s,216).margin>=.05,part+' / '+ratio);
    const detail=camera(s,3);
    assert(!measure(detail,216).empty,'macro preset lost '+part);
    detail.camera=constrain(detail,{...detail.camera,panX:-.8,panY:.8,zoom:2.5});
    assert(!measure(detail,216).empty,'pan lost '+part+' in macro');
  }
  const detail=camera(make(),3);
  assert.equal(constrain(detail),detail.camera);
  assert(measure(detail).cropped);
  const next={...detail,camera:fit(detail)};
  assert(measure(next).margin>=.05,'one-click fit must exit the macro crop');
});

test('Recover the 0.10.1 viewport-click signature without losing the project',()=>{
  const broken=make(3);
  broken.name='保留自定义场景';broken.lights[0].power=57;
  broken.camera={focal:75,panX:null,panY:null,zoom:.5};
  const restored=LSScene.read(JSON.stringify(broken));
  assert.equal(restored.name,broken.name);
  assert.deepEqual(restored.lights,broken.lights);
  assert.equal(restored.camera.focal,75);
  assert(measure(restored).margin>.05);
  assert.throws(()=>LSScene.read({...broken,camera:{...broken.camera,zoom:1}}));
  assert.throws(()=>LSScene.read({...broken,camera:{...broken.camera,focal:300}}));
});
test('AMBRE lock flags survive reload and old scenes default to editable lights',()=>{
  const old=make();
  delete old.lightsLocked;
  assert.equal(read(old).lightsLocked,false);
  const s=read(old);
  s.lightsLocked=true;s.lights[0].azimuth=-79;s.lights[1].power=61;s.lights[2].on=false;s.exposure=-.4;
  const source=reload(s);
  LSScene.changePreset(s,1);
  assert.deepEqual(s.lights,source.lights);
  assert.equal(s.exposure,source.exposure);
  assert.deepEqual(s.environment,make(1).environment);
  const hero=LSDelivery.compose(s,LSDelivery.list[0],1200);
  assert.equal(hero.camera.yaw,0);
  assert.deepEqual(hero.lights,s.lights);
  assert.equal(hero.exposure,s.exposure);
  assert.equal(hero.lightsLocked,true);
  s.lightsLocked=false;
  LSScene.changePreset(s,2);
  assert.deepEqual(s.lights,make(2).lights);
  assert.equal(s.exposure,0);
});
test('A 37-degree locked shoot keeps four distinct safe formats and editable sidecars',()=>{
  const source=make();
  source.locked=source.lightsLocked=true;
  Object.assign(source.camera,{yaw:37,pitch:11,focal:81,panX:.25});
  source.camera=constrain(source);
  source.lights[0].power=102;source.lights[2].on=false;source.exposure=.6;
  const before=copy(source);
  const items=LSDelivery.formats(true);
  assert.deepEqual(items.map(item=>item.ratio.join(':')),['1:1','9:16','16:9','4:5']);
  assert.equal(LSDelivery.formats(false)[3].id,'macro');
  for(const item of items){
    const scene=reload(LSDelivery.compose(source,item,1200,'right'));
    assert.equal(scene.locked,true);
    assert.equal(scene.lightsLocked,true);
    assert.deepEqual(scene.lights,source.lights);
    assert.equal(scene.exposure,source.exposure);
    assert.deepEqual(scene.camera,constrain(scene,source.camera));
    assert.equal(scene.camera.yaw,37);
    assert.equal(scene.composition,undefined);
    assert(measure(scene,240).margin>=.05);
    scene.camera.yaw=-12;scene.lights[0].power=0;
    assert.deepEqual(source,before);
  }
  source.lightsLocked=false;
  assert.deepEqual(LSDelivery.compose(source,items[0],1600).lights,make(2).lights);
});
test('Locked takes and assistant proposals retain the chosen crop and independent lights',()=>{
  const source=camera(make(),3);
  source.locked=source.lightsLocked=true;
  source.lights[0].power=53;
  const target=LSFraming.protect(source,camera(make(4),4));
  assert.deepEqual(target.camera,source.camera);
  assert.deepEqual(target.composition,source.composition);
  assert.deepEqual(target.lights,source.lights);
  assert.deepEqual(target.environment,make(4).environment);
  assert(measure(target).cropped);
  target.camera.yaw=3;target.composition.index=1;target.lights[0].power=1;
  assert.equal(source.camera.yaw,-12);
  assert.equal(source.composition.index,3);
  assert.equal(source.lights[0].power,53);
});
console.log(checks + ' framing checks passed');
