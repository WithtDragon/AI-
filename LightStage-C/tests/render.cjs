const fs=require('fs'),path=require('path'),{PNG}=require('pngjs'),{createCanvas}=require('@napi-rs/canvas');
require('../src/scene.js');require('../src/optics.js');require('../src/lettering.js');
const label=LSLabel(createCanvas(16,16));
const width=Number(process.argv[2]||800),height=Math.round(width*.75);
const dst=path.resolve(process.argv[3]||'renders');fs.mkdirSync(dst,{recursive:true});
const examples=process.argv.slice(4);
for(let x of examples.length?examples:['0']){
 let i=+x.slice(0,1),s=LSScene.make(i);
 const yaw=x.split('_')[1];if(yaw!==undefined)s.camera.yaw=Number(yaw);
 let img=new PNG({width,height});
 console.time(x);
 img.data=Buffer.from(LSOptics(s,width,height,label)(0,height,Number(process.env.SPP||1)));
 console.timeEnd(x);
 fs.writeFileSync(path.join(dst,'look'+x+'.png'),PNG.sync.write(img));
}
