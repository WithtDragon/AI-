// Windows x64 build. No browser, local server, or Node process runs with the app.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const compile=require('../build.cjs');
if(process.platform!=='win32')throw Error('Run the desktop build on Windows.');
const qa=process.argv.includes('--test');
const root=path.resolve(__dirname,'..'),dist=path.join(root,'dist');
const dest=path.join(dist,qa?'qa-x64':'win-x64');
const sdk=process.env.LIGHTSTAGE_WEBVIEW2_SDK||path.join(__dirname,'sdk');
const csc=path.join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const libs=['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll'];
fs.mkdirSync(dest,{recursive:true});
for(const lib of libs){
 const candidates=[lib,'lib/net462/'+lib,'lib/net45/'+lib,'runtimes/win-x64/native/'+lib,'build/native/x64/'+lib];
 const from=candidates.map(p=>path.join(sdk,p)).find(f=>fs.existsSync(f));
 if(!from)throw Error('Missing '+lib+' in '+sdk+'. See desktop/README.md for WebView2 SDK setup.');
 fs.copyFileSync(from,path.join(dest,lib))
}
const ui=path.join(dist,'desktop.ui'),exe=path.join(dest,qa?'LightStage.Tests.exe':'LightStage.exe');
let html=compile(true).replace('虚拟摄影棚 0.4','虚拟摄影棚 0.15.0');
if(qa){
 // Sample the parsed lobby before any of the application scripts can cover it up.
 html=html.replace('<header id="studioBar"',`<script>
   window.lobbyHiddenAtParse=getComputedStyle(document.getElementById('lobby')).visibility==='hidden';
 </script><header id="studioBar"`);
}
fs.writeFileSync(ui,html);
const opts=['/nologo','/utf8output','/codepage:65001','/platform:x64','/optimize+','/target:'+(qa?'exe':'winexe'),
 '/out:'+exe,'/resource:'+ui+',LightStage.UI','/win32icon:LightStage.ico','/win32manifest:app.manifest',
 ...libs.slice(0,2).map(f=>'/reference:'+path.join(dest,f)),'App.cs','SampleAssets.cs','Workflow.cs',
 '/r:System.Web.Extensions.dll','/resource:pipeline.py,LightStage.Pipeline',
 '/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/resource:bridge.js,LightStage.Bridge'];
// Local OCR uses Windows' installed recognition languages. Other systems keep
// the name and silhouette path without a model download or runtime prompts.
opts.push('LabelReader.cs');
const fx=path.dirname(csc),metadata=path.join(process.env.WINDIR,'System32','WinMetadata');
const labelRefs=['Foundation','Storage','Graphics','Media','Globalization'].map(ns=>path.join(metadata,'Windows.'+ns+'.winmd'));
for(const lib of ['System.Runtime.WindowsRuntime','System.Runtime','System.Runtime.InteropServices.WindowsRuntime','System.Threading.Tasks']){
 const gac=path.join(process.env.WINDIR,'Microsoft.NET','assembly','GAC_MSIL',lib);
 const dir=fs.existsSync(gac)?fs.readdirSync(gac).find(d=>d.startsWith('v4.0_')):null;
 labelRefs.push(dir?path.join(gac,dir,lib+'.dll'):path.join(fx,lib+'.dll'))
}
if(labelRefs.every(f=>fs.existsSync(f))){
 opts.push('/define:LABEL_OCR',...labelRefs.map(f=>'/r:'+f));console.log('Local Windows OCR included')
}else console.log('No WinRT metadata. Using product silhouette and name.');
if(qa)opts.push('/define:QA','Checks.cs');
execFileSync(csc,opts,{cwd:__dirname,stdio:'inherit',windowsHide:true});
console.log(exe);
if(process.argv.includes('--run')&&!qa){
 const p=require('node:child_process').spawn(exe,[],{cwd:dest,detached:true,stdio:'ignore'});p.unref()
}
