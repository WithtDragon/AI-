// Run with node tests/quick.cjs. No dependencies or GPU are required.
'use strict';
const assert=require('node:assert/strict');
require('../desktop/quick.js');
const {build}=globalThis.LSQuick;
function box(rx,rgb,alpha=true){
  const width=112,height=132,data=new Uint8ClampedArray(width*height*4);
  if(!alpha)data.fill(255);
  for(let y=12;y<height-12;y++)for(let x=width/2-rx;x<width/2+rx;x++)
    data.set([...rgb,255],(y*width+x)*4);
  return {width,height,data};
}
function inspect({buffer,stats}){
  const dv=new DataView(buffer),u=i=>dv.getUint32(i,true);
  assert.equal(u(0),0x46546c67);assert.equal(u(4),2);assert.equal(u(8),buffer.byteLength);
  assert.equal(u(16),0x4e4f534a);assert.equal(u(24+u(12)),0x004e4942);
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,u(12))));
  assert.deepEqual(doc.extras.lightStage.views,stats.views);
  assert.equal(doc.extras.lightStage.metric,false);
  assert.equal(doc.buffers[0].byteLength+28+u(12),buffer.byteLength);
  const [p,n,c,d]=doc.bufferViews.map((v,i)=>{
    const arr=new (i===3?Uint32Array:Float32Array)(buffer,28+u(12)+v.byteOffset,v.byteLength/4);
    assert.ok(arr.every(Number.isFinite));
    assert.equal(doc.accessors[i].count,i===3?arr.length:arr.length/3);
    return arr;
  });
  assert.equal(p.length,stats.vertices*3);assert.equal(d.length,stats.triangles*3);
  assert.equal(stats.triangles,2*stats.vertices-4);
  assert.ok(c.every(x=>x>=0&&x<=1));assert.ok(d.every(x=>x<stats.vertices));
  const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x);
  let front=0,back=0;
  for(let i=0;i<p.length;i+=3){
    assert.ok(Math.abs(Math.hypot(n[i],n[i+1],n[i+2])-1)<1e-5);
    if(p[i+2]>p[front+2])front=i;
    if(p[i+2]<p[back+2])back=i;
    for(let j=0;j<3;j++){
      min[j]=Math.min(min[j],p[i+j]);max[j]=Math.max(max[j],p[i+j]);
    }
  }
  assert.deepEqual(doc.accessors[0].min,min);assert.deepEqual(doc.accessors[0].max,max);
  assert.equal(min[1],-1);assert.equal(max[1],1);
  assert.ok(n[front+2]>.99);assert.ok(n[back+2]<-.99);
  assert.ok(c[front]>.98&&c[front+2]<.01);
  if(stats.views.includes('back'))assert.ok(c[back+2]>.98&&c[back]<.01);
  // Every directed edge of a closed manifold has exactly one reverse edge.
  const edges=new Set();
  for(let i=0;i<d.length;i+=3){
    for(let j=0;j<3;j++){
      const a=d[i+j],b=d[i+(j+1)%3],ab=a*stats.vertices+b,ba=b*stats.vertices+a;
      assert.notEqual(a,b);assert.ok(!edges.has(ab));
      if(!edges.delete(ba))edges.add(ab);
    }
  }
  assert.equal(edges.size,0);
}
(async()=>{
  const front=box(36,[255,0,0]),right=box(18,[0,255,0],false),back=box(36,[0,0,255]);
  const both=await build({front,right,back});inspect(both);
  assert.ok(Math.abs(both.stats.thickness-.5)<.001);
  const solo=await build({front});inspect(solo);
  assert.ok(Math.abs(solo.stats.thickness-.78)<.001);
  await assert.rejects(build({right}),/正面/);
  await assert.rejects(build({front:box(0,[])}),/轮廓/);
  await assert.rejects(build({front:box(0,[],false)}),/轮廓/);
  await assert.rejects(build({front,left:new Blob([])}),/左侧/);
  console.log('PASS local silhouette preview / alpha and clean background / GLB topology, colours, normals / invalid input');
})().catch(err=>{console.error(err);process.exitCode=1});
