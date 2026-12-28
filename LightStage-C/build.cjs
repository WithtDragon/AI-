// Offline build. All runtime assets are local and bundled by value.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'src',name),'utf8');
function compile(desktop=false){
let html=read('shell.html');
const home=read('home.html');
const start=()=>read('../desktop/start.html').replace('<!--SAMPLE-->',()=>read('../desktop/sample.html'))
  .replace('<!--FLOW-->',()=>read('../desktop/flow.html').replace('@capture',()=>Buffer.from(
     require('./desktop/capture/build.cjs')(path.resolve(__dirname,'../LightStage-A'))).toString('base64')))
  .replace('<!--BRAND-->',()=>home.slice(0,home.indexOf('<div id="lobby"')))
  .replace('<!--COVER-->',()=>read('../desktop/cover.html'))
  .replace('<!--COACH-->',()=>read('../desktop/coach.html'));
const css=['start','sample','flow','mesh','motion','loupe','reel','transitions','coach','results','library','backdrops','lighting','dock','dual','rail','advisor','subject','review','picker'];
const js=['insight','silhouette','critique','review','selection','picker','advisor','sample','quick','backdrops','stage3d','dual','mesh','flow','flacon','motion','loupe','reel','transitions','director','recognition','recipes','subject','coach','results','library','start'];
const files={
 '/*STYLE*/':['studio','layout','desk','delivery','home',...(desktop?css.map(k=>'../desktop/'+k):[])].map(x=>read(x+'.css')).join('\n'),
 '<!--HOME-->':desktop?start():home,
 '<!--ICONS-->':'<!--\n'+read('../LICENSE-lucide.txt')+'\n-->\n'+read('icons.svg'),
 '/*SCENE*/':read('scene.js'),
 '/*OPTICS*/':read('optics.js'),
 '/*OTHER*/':['lettering','fallback','engine','framing','archive','delivery','showcase',...(desktop?js.map(k=>'../desktop/'+k):['home']),'desk','app'].map(k=>read(k+'.js')).join('\n;\n')
};
for(const [key,source] of Object.entries(files)){
 if(!html.includes(key))throw Error('Missing slot '+key);
 html=html.replace(key,()=>source);
}
html=html.replace(/@art\(([a-z0-9]+)\)/g,(_,name)=>{
 const b=fs.readFileSync(path.join(__dirname,'src','art',name+'.webp'));
 return 'data:image/webp;base64,'+b.toString('base64')
});
for(const item of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(item[1]);
return html
}
module.exports=compile;
if(require.main===module){
 const html=compile();
 fs.writeFileSync(path.join(__dirname,'index.html'),html);
 console.log('Built index.html, '+Buffer.byteLength(html)+' bytes');
}
