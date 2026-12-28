// Bundle the checked-out A client without changing its source, detector, or ZIP format.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const local=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
function edit(source,part,value){
  const next=source.replace(part,()=>value);
  if(next===source)throw new Error('LightStage-A changed. Review desktop/capture integration at '+String(part).slice(0,72));
  return next;
}
function adaptApp(script){
  script=edit(script,/act=icon\('box'\)\+'导出建模素材';perform=download;\s+alt='查看选用的照片';alternate=handoff;/,
    "act='送入建模'+icon('next');perform=()=>deliver(false);\n    alt='保存 A 包';alternate=()=>deliver(true);");
  script=edit(script,'on(\'handoff\',handoff);',"on('handoff',()=>handoff(false));");
  script=edit(script,'function handoff(){','function handoff(saveOnly){');
  script=edit(script,'当前页面通过 ZIP 文件交接，尚未连接建模服务。','仅选用的照片会打包。建模前请在下一步核对视角，斜侧面和俯拍只用作参考。');
  script=edit(script,"icon('box')+'导出 ZIP</button>'","(saveOnly?'保存 A 包':'送入建模')+'</button>'");
  script=edit(script,'close();download(true);','close();deliver(saveOnly,true);');
  script=edit(script,/async function download\([\s\S]*?(?=function help\(\)\{)/,local('handoff.js')+'\n');
  script=edit(script,"if(active==='demo')addDemo('front');else render();",
    "if(active==='demo')addDemo('front').then(announce);else {render();announce();}");
  script=edit(script,"$('foot').textContent=isDemo?", "captureFeedback(row);\n  $('foot').textContent=isDemo?");
  script=edit(script,'满足输入要求后点“导出建模素材”。','点“送入建模”后，在下一步核对照片方向。也可以点“保存 A 包”另存 ZIP。');
  script=edit(script,'建议使用 Chrome 或 Edge 打开。关闭或刷新页面会清除当前选择，文件不会自动上传。','退出前请保存 A 包。照片只在本机处理。');
  script=edit(script,'或把同一件产品的 1～2 张照片拖进窗口。','选择同一件产品的 1～2 张照片。');
  script=edit(script,'照片仅在本页临时保存。刷新前请导出，方向初判可手动修改。','照片仅在本次采集中保留，退出前请保存 A 包。');
  return script;
}
module.exports=function buildCapture(root){
  const read=file=>fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');
  let html=read('index.html');
  html=edit(html,'<link rel="stylesheet" href="capture/style.css">','<style>'+read('capture/style.css')+'\n'+local('desktop.css')+'</style>');
  html=edit(html,/<header>[\s\S]*?(?=<div class="controls">)/,
    '<main class="shell"><div class="intro"><h1>拍摄助手</h1><span class="privacy"><svg><use href="#i-lock"/></svg>仅在本机处理</span><div class="space"></div>'+
    '<button class="quiet" id="help"><svg><use href="#i-help"/></svg>拍摄指南</button>');
  html=edit(html,'可以选多张，也可以把照片拖到这里','选择同一件商品的照片，可一次导入多张');
  html=edit(html,'<small id="source"></small>', '<small id="source"></small><small id="captureVerdict" aria-live="polite"></small>');
  const order=['model','samples','features','vision','planner','pack','app'];
  for(const name of order){
    let script=read('capture/'+name+'.js');
    if(name==='app')script=adaptApp(script);
    if(name==='planner'){
      // Desktop B and the local loft both require an actual front view. The
      // standalone capture app also accepts a single oblique for draft mode.
      script=edit(script,"need('front','正面或斜侧',['front','oblique'])","need('front','正面',['front'])");
      script=edit(script,'草模可以从一张清楚的正面或斜侧面开始。','桌面建模需要一张清楚的正面照片。');
      script=edit(script,'已有正面和斜侧面，能为瓶身深度提供参考。','当前只使用正面估计厚度，斜侧面留作参考。');
      script=edit(script,'导出后把 ZIP 交给建模端。里面只包含选用的照片和交接文件。','核对照片方向后送入建模。需要在其他电脑继续时，可另存 A 包。');
    }
    new vm.Script(script,{filename:'capture/'+name+'.js'});
    if(/<\/script/i.test(script))throw new Error('Unexpected inline closing tag in A '+name);
    html=edit(html,'<script src="capture/'+name+'.js"></script>','<script>'+script+'</script>');
  }
  if(/<script\s+src=|<link\s+rel="stylesheet"/i.test(html))throw new Error('A has unbundled resources');
  return html;
};
