// Run with node tests/scene.cjs. No browser or npm packages required.
'use strict';
const assert = require('node:assert/strict');
require('../src/scene.js');
require('../src/optics.js');
const {make, presets, changePreset, read} = globalThis.LSScene;
const W = 104, H = 78;
// An opaque test decal exercises the same UV path without a canvas or fonts.
const decal = {n: 128, data: new Uint8Array(128 * 128).fill(255)};
const render = (s, samples=1) => globalThis.LSOptics(s, W, H, decal)(0, H, samples);
const mask = pixels => pixels.filter((_, i) => i % 4 === 3);
const count = pixels => mask(pixels).reduce((sum, a) => sum + a / 255, 0);
const difference = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0);
let checks = 0;
function test(name, run) {
  run();
  console.log('PASS', name);
  checks++;
}

test('All presets survive JSON round trips and render distinct images', () => {
  const images = [];
  for (let i = 0; i < presets.length; i++) {
    const s = make(i);
    const copy = read(JSON.stringify(s));
    assert.deepEqual(copy, s);
    const image = render(copy);
    assert.equal(image.length, W * H * 4);
    assert(mask(image).every(a => a === 255));
    assert(images.every(other => difference(image, other) > 1000));
    images.push(image);
  }
  assert(images.length >= 2);
});

test('Preset switches keep camera, product, export and lock settings', () => {
  const s = make();
  Object.assign(s, {locked: true, transparent: true, width: 1080, height: 1920});
  Object.assign(s.camera, {yaw: -62, pitch: 22, focal: 52, panX: .08});
  s.parts.cap = false;
  s.material.liquid = '#4411AA';
  const before = read(s);
  changePreset(s, 1);
  for (const key of ['camera','material','parts','locked','transparent','width','height'])
    assert.deepEqual(s[key], before[key]);
  assert.deepEqual(s.lights, make(1).lights);
  assert.deepEqual(s.environment, make(1).environment);
  s.lights[1].on = false;
  assert.deepEqual(read(JSON.stringify(s)), s);
  assert.equal(make(1).lights[1].on, true);
});

test('Invalid schema, duplicate lights, impossible camera and bad colors are rejected', () => {
  for (const mutate of [
    s => { s.schema = 'lightstage.capture/2'; },
    s => { s.lights[0].id = s.lights[1].id; },
    s => { s.camera.zoom = 0; },
    s => { s.camera.yaw = NaN; },
    s => { s.material.cap = '#XYZ000'; },
    s => { s.material.liquid = ['#ffeedd']; },
    s => { s.lights[1].on = 'false'; },
    s => { s.parts.glass = 'false'; },
  ]) {
    const s = make();
    mutate(s);
    assert.throws(() => read(s));
  }
});

test('Transparent background cuts out the product, including antialiased edges', () => {
  const s = make();
  s.transparent = true;
  const pixels = render(s, 4);
  const alpha = mask(pixels);
  assert.equal(alpha[0], 0);
  assert.equal(alpha[H / 2 * W + W / 2], 255);
  assert(alpha.some(a => a > 0 && a < 255));
  assert(count(pixels) > W * H * .05 && count(pixels) < W * H * .65);
  for (const part of Object.keys(s.parts)) s.parts[part] = false;
  assert.equal(count(render(s)), 0);
});

test('Switching off each lamp equals zero power and preserves the silhouette', () => {
  const s = make();
  s.transparent = true;
  const lit = render(s);
  for (let i = 0; i < s.lights.length; i++) {
    const off = read(s), dim = read(s);
    off.lights[i].on = false;
    dim.lights[i].power = 0;
    const dark = render(off);
    assert(difference(lit, dark) > 1000, off.lights[i].id);
    assert.deepEqual(mask(lit), mask(dark));
    assert.deepEqual(dark, render(dim));
  }
});

test('Front, side and rear views obey bottle depth and label orientation', () => {
  const s = make();
  s.transparent = true;
  s.camera.pitch = s.camera.yaw = 0;
  const front = render(s);
  s.parts.label = false;
  const blank = render(s);
  assert(difference(front, blank) > 1000);
  assert.deepEqual(mask(front), mask(blank));
  s.camera.yaw = 90;
  assert(count(render(s)) < count(front) * .8);
  s.camera.yaw = 180;
  const rear = render(s);
  s.parts.label = true;
  assert.deepEqual(render(s), rear);
});

test('Cap, glass and liquid switches have independent effects', () => {
  const s = make();
  s.transparent = true;
  const full = render(s);
  s.parts.cap = false;
  const body = render(s);
  assert(count(body) < count(full));
  s.parts.liquid = false;
  const glass = render(s);
  assert.deepEqual(mask(body), mask(glass));
  assert(difference(body, glass) > 1000);
  s.parts.liquid = true;
  s.parts.glass = false;
  const liquid = render(s);
  assert(count(liquid) > 0 && count(liquid) < count(body));
});

test('Irregular render strips match complete frames byte for byte', () => {
  for (const samples of [1,4]) for (const transparent of [false,true]) {
    const s = make(1);
    s.transparent = transparent;
    Object.assign(s.camera, {yaw: -37, pitch: 12, panX: .03});
    const draw = globalThis.LSOptics(s, W, H, decal);
    const pixels = new Uint8ClampedArray(W * H * 4);
    for (const [lo, hi] of [[17,52],[0,1],[52,H],[1,17]]) {
      const block = draw(lo, hi, samples);
      assert.equal(block.length, W * (hi - lo) * 4);
      pixels.set(block, W * lo * 4);
    }
    assert.deepEqual(pixels, render(s, samples));
  }
});
console.log(checks, 'scene and optics checks passed');
