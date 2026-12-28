/* ZIP32, method 0 (STORE). PNGs are already compressed. Keep Blob payloads
   intact, reading one small slice at a time to compute each CRC. */
(function(root){
'use strict';
const limit=128,MiB=1024*1024,maxFile=96*MiB,maxTotal=512*MiB;
const utf8=new TextEncoder();
const table=Uint32Array.from({length:256},(_,i)=>{
  let n=i;
  for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
});
async function checksum(blob){
  let crc=0xffffffff;
  for(let offset=0;offset<blob.size;offset+=MiB){
    const bytes=new Uint8Array(await blob.slice(offset,offset+MiB).arrayBuffer());
    for(let i=0;i<bytes.length;i++)crc=(crc>>>8)^table[(crc^bytes[i])&255];
  }
  return (crc^0xffffffff)>>>0;
}
function entries(files){
  if(!Array.isArray(files)||!files.length||files.length>limit)throw Error('请打包 1 至 128 个文件');
  const names=new Set(),items=[];
  let total=0;
  for(const file of files){
    const {name,blob}=file||{};
    if(typeof name!=='string'||!name.length||name.length>255||/[\ud800-\udfff]/u.test(name))
      throw Error('文件名无效或过长');
    // Flat names only. Reject ambiguous names on case-insensitive systems.
    const key=name.normalize('NFKC').toUpperCase();
    const bytes=utf8.encode(name);
    if(bytes.length>255||key!==key.trim()||key.endsWith('.')||
       /[\\/:*?"<>|\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(key)||
       /^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9]|CONIN\$|CONOUT\$) *(?:\.|$)/u.test(key))
      throw Error('请使用不含路径和保留字符的有效文件名');
    if(names.has(key))throw Error('压缩包内的文件名重复');
    names.add(key);
    if(!(blob instanceof Blob))throw Error('文件数据必须为 Blob');
    if(blob.size>maxFile)throw Error('单个文件不能超过 96 MiB');
    total+=blob.size;
    if(total>maxTotal)throw Error('文件总大小不能超过 512 MiB');
    items.push({bytes,blob});
  }
  return items;
}
function header(central,bytes,size,crc,offset,time,date){
  const start=central?46:30,out=new Uint8Array(start+bytes.length),v=new DataView(out.buffer);
  v.setUint32(0,central?0x02014b50:0x04034b50,true);
  if(central){
    v.setUint16(4,20,true); // DOS ZIP 2.0
    v.setUint32(42,offset,true);
  }
  const p=central?6:4;
  v.setUint16(p,20,true);
  v.setUint16(p+2,0x0800,true); // UTF-8
  v.setUint16(p+6,time,true);
  v.setUint16(p+8,date,true);
  v.setUint32(p+10,crc,true);
  v.setUint32(p+14,size,true);
  v.setUint32(p+18,size,true);
  v.setUint16(p+22,bytes.length,true);
  out.set(bytes,start);
  return out;
}
async function pack(files){
  const items=entries(files),parts=[],directory=[];
  const now=new Date(),year=Math.max(1980,Math.min(2107,now.getFullYear()));
  const date=((year-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  const time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
  let offset=0,length=0;
  for(const {bytes,blob} of items){
    const crc=await checksum(blob);
    const local=header(false,bytes,blob.size,crc,offset,time,date);
    const central=header(true,bytes,blob.size,crc,offset,time,date);
    parts.push(local,blob);
    directory.push(central);
    offset+=local.length+blob.size;
    length+=central.length;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);
  v.setUint16(8,items.length,true);
  v.setUint16(10,items.length,true);
  v.setUint32(12,length,true);
  v.setUint32(16,offset,true);
  return new Blob([...parts,...directory,end],{type:'application/zip'});
}
root.LSArchive=Object.freeze({pack});
})(globalThis);
