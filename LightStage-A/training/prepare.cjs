const fs=require("node:fs"), p=require("node:path");
require('../capture/features.js');
const root=process.argv[2],raw=fs.readFileSync(p.join(root,"train.bin")),count=raw.length/6401;
const data=new Float32Array(count*521);
for(let i=0;i<count;i++){
 const start=6401*i;
 data[521*i]=raw[start];
 data.set(ViewFeatures.features(raw.subarray(start+1,start+6401)),521*i+1);
}
fs.writeFileSync(p.join(root,"features.bin"),Buffer.from(data.buffer));
console.log(count,'projections encoded');
