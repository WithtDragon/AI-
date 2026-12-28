// Inlined inside A's closure by build.cjs. All selection logic and file
// serialization remain A's. Save dialogs and advancement belong to the host.
function announce(){
  parent.postMessage({type:'capture-ready'},'*');
}
function captureFeedback(row){
  const badge=$('captureVerdict');
  const label={valid:row?.item.override?'手动保留':'符合要求',ignored:'已排除',review:'需复核',rejected:'需重拍',
    similar:'相近视角',duplicate:'重复照片',spare:'备选照片',unconfirmed:'方向待确认'}[row?.status];
  badge.textContent=label||'';badge.dataset.valid=String(row?.status==='valid');
  const used=plan.selected.map(r=>names[r.view]);
  const missing=plan.needed.map(r=>r.label);
  const summary=[];
  if(row)summary.push('当前照片 · '+names[row.view]+'，'+label+(row.note?'（'+row.note+'）':'')+'。');
  summary.push(used.length?'已选用'+used.join('、')+'。':'还没有选用照片。');
  if(plan.ready){
    summary.push('当前拍摄要求已满足，可以停拍。核对方向后点「送入建模」。');
    if(!used.includes(names.side))summary.push('没有正侧面时，瓶身厚度只能估计。');
  }else{
    summary.push('待补齐 · '+missing.join('、')+'。');
    summary.push(plan.next.title+'。'+plan.next.how);
  }
  if(parent!==window&&parent.origin===window.origin&&window.origin!=='null')
    parent.postMessage({type:'capture-advice',text:summary.join('\n')},window.origin);
}
async function deliver(saveOnly,confirmed=false){
  if(working)return;
  if(!plan?.ready){flash('请按提示补拍或确认照片方向。');return;}
  if(!confirmed&&plan.selected.some(r=>r.item.reference)&&plan.selected.some(r=>!r.item.reference))return handoff(saveOnly);
  freeze(true);
  try{
    const pkg=CapturePack.bundle(plan,state());
    const blob=await pkg.asZip();
    const name='LightStage-'+pkg.capture.asset_id+'-v'+pkg.capture.version+'.zip';
    if(!saveOnly&&blob.size>48*1024*1024){
      flash('输入包超过 48 MiB，请先降低照片分辨率，或保存 A 包。');return;
    }
    // srcdoc and its parent share the local app origin. Never transfer photos
    // to a different origin or to a detached page.
    if(parent===window||parent.origin!==window.origin)throw new Error('Missing desktop host');
    parent.postMessage({type:'capture-pack',blob,name,saveOnly},window.origin==='null'?'*':window.origin);
  }catch(error){
    console.error(error);
    flash('未能交接照片，请检查输入后重试。');
  }finally{freeze(false);}
}
window.addEventListener('message',event=>{
  if(event.source!==parent||event.origin!==window.origin||event.data?.type!=='capture-export')return;
  if(dialog.open)return;
  deliver(event.data.saveOnly===true);
});
