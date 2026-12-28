// node tests/archive.cjs  (Node 20+, no packages or files required)
'use strict';
const assert=require('node:assert/strict');
require('../src/archive.js');
const {pack}=globalThis.LSArchive;
const entry=(name,data='123456789')=>({name,blob:new Blob([data])});
function crc(data){
  let c=-1;
  for(const x of data){
    c^=x;
    for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);
  }
  return ~c>>>0;
}
async function main(){
  assert.equal(crc(Buffer.from('123456789')),0xcbf43926);
  const binary=Buffer.alloc(1024*1024+11,0xa3);
  const items=[entry('样片 01.png',binary),entry('琥珀.scene.json','{"name":"香水"}'),entry('test.txt'),entry('空文件','')];
  const zip=await pack(items);
  assert.equal(zip.type,'application/zip');
  const b=Buffer.from(await zip.arrayBuffer()),end=b.length-22;
  const u16=i=>b.readUInt16LE(i),u32=i=>b.readUInt32LE(i);
  assert.equal(u32(end),0x06054b50);
  assert.equal(u16(end+8),items.length);
  assert.equal(u16(end+10),items.length);
  const central=u32(end+16);
  assert.equal(central+u32(end+12),end);
  let p=0,q=central;
  for(const {name,blob} of items){
    const n=Buffer.byteLength(name),contents=Buffer.from(await blob.arrayBuffer());
    assert.equal(u32(p),0x04034b50);
    assert.equal(u32(q),0x02014b50);
    assert.equal(u32(q+42),p);
    assert.equal(u16(p+6),0x800);
    assert.equal(u16(p+8),0);
    assert.equal(u32(p+14),crc(contents));
    assert.equal(u32(p+18),contents.length);
    assert.equal(u32(p+22),contents.length);
    assert.equal(u16(p+26),n);
    assert.deepEqual(b.subarray(p+4,p+30),b.subarray(q+6,q+32));
    assert.equal(b.toString('utf8',p+30,p+30+n),name);
    assert.equal(b.toString('utf8',q+46,q+46+n),name);
    p+=30+n;
    assert.deepEqual(b.subarray(p,p+contents.length),contents);
    p+=contents.length;q+=46+n;
  }
  assert.equal(p,central);assert.equal(q,end);
  for(const name of ['',null,'../a','..\\a','dir/a','/a','C:a','.', '..','foo.',' foo','a\0b','a\u202eb','a\ud800','?.png','NUL.txt','com1','aux','长'.repeat(86)]){
    await assert.rejects(pack([entry(name)]));
  }
  for(const pair of [['a','a'],['A.png','a.PNG'],['e\u0301','é']]){
    await assert.rejects(pack(pair.map(name=>entry(name))),/重复/);
  }
  await assert.rejects(pack([]));
  await assert.rejects(pack(Array.from({length:129},(_,i)=>entry(String(i)))));
  await assert.rejects(pack([{name:'a',blob:'not a blob'}]),/Blob/);
  // Simulate large metadata without allocating large test payloads.
  class Large extends Blob{get size(){return 96*1024*1024}}
  class TooLarge extends Large{get size(){return super.size+1}}
  await assert.rejects(pack([{name:'a',blob:new TooLarge()}]),/96 MiB/);
  await assert.rejects(pack(Array.from({length:6},(_,i)=>({name:String(i),blob:new Large()}))),/512 MiB/);
  console.log('PASS ZIP32 header offsets, UTF-8, CRC, binary/empty entries, invalid names, duplicates and limits');
}
main().catch(error=>{console.error(error);process.exitCode=1});
