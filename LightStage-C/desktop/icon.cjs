// Optional. From the project root run node desktop/icon.cjs with @napi-rs/canvas.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { createCanvas, Path2D } = require('@napi-rs/canvas');
const html = fs.readFileSync(path.join(__dirname, '../src/home.html'), 'utf8');
const blade = new Path2D(html.match(/id="petal">\s*<path d="([^"]+)"/)[1]);
const sizes = [16, 24, 32, 48, 64, 128, 256];

function image(n) {
  const canvas = createCanvas(n, n), g = canvas.getContext('2d');
  const base = g.createLinearGradient(0, 0, n, n);
  base.addColorStop(0, '#34241b');
  base.addColorStop(1, '#0e0c0c');
  g.fillStyle = base;
  g.beginPath();
  g.roundRect(0, 0, n, n, .215 * n);
  g.fill();
  const gold = g.createLinearGradient(0, 0, n * .7, n);
  gold.addColorStop(0, '#fff0cd');
  gold.addColorStop(.55, '#ffc079');
  gold.addColorStop(1, '#f5964e');
  g.fillStyle = gold;
  g.translate(n / 2, n / 2);
  g.scale(n / 48, n / 48);
  g.translate(-20, -20);
  for (let i = 0; i < 6; i++) {
    g.save();
    g.translate(20, 20);
    g.rotate(i * Math.PI / 3);
    g.translate(-20, -20);
    g.fill(blade);
    // Preserve the negative space between blades on low-DPI taskbars.
    g.strokeStyle = '#201810';
    g.lineWidth = Math.max(.68, 14 / n);
    g.stroke(blade);
    g.restore();
  }
  return n === 256 ? canvas.toBuffer('image/png') : dib(g.getImageData(0, 0, n, n).data, n);
}

// Small frames use a bottom-up BGRA bitmap followed by the DWORD-aligned AND mask.
function dib(pixels, n) {
  const stride = Math.ceil(n / 32) * 4, mask = 40 + n * n * 4;
  const data = Buffer.alloc(mask + stride * n);
  data.writeUInt32LE(40, 0);
  data.writeUInt32LE(n, 4);
  data.writeUInt32LE(n * 2, 8);
  data.writeUInt16LE(1, 12);
  data.writeUInt16LE(32, 14);
  data.writeUInt32LE(n * n * 4, 20);
  for (let y = 0, k = 40; y < n; y++) for (let x = 0; x < n; x++) {
    const i = ((n - y - 1) * n + x) * 4;
    data[k++] = pixels[i + 2];
    data[k++] = pixels[i + 1];
    data[k++] = pixels[i];
    data[k++] = pixels[i + 3];
    if (!pixels[i + 3]) data[mask + y * stride + (x >> 3)] |= 0x80 >> (x & 7);
  }
  return data;
}

const dir = Buffer.alloc(6 + sizes.length * 16);
dir.writeUInt16LE(1, 2);
dir.writeUInt16LE(sizes.length, 4);
let offset = dir.length;
const frames = sizes.map((n, index) => {
  const frame = image(n), k = 6 + 16 * index;
  dir[k] = dir[k + 1] = n === 256 ? 0 : n;
  dir.writeUInt16LE(1, k + 4);
  dir.writeUInt16LE(32, k + 6);
  dir.writeUInt32LE(frame.length, k + 8);
  dir.writeUInt32LE(offset, k + 12);
  offset += frame.length;
  return frame;
});
fs.writeFileSync(path.join(__dirname, 'LightStage.ico'), Buffer.concat([dir, ...frames]));
