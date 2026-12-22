/* LightStage / A. No DOM, coordinates, ranking by file name or assumed camera track.
   Input is a list of images with reviewable evidence. Decide on ONE next step. */
(function(ctx){
'use strict';
const names={front:'正面',side:'侧面',oblique:'斜侧面',back:'背面',top:'俯拍',unknown:'待确认'};
const modes={shape:'常规瓶身',draft:'单图草模',strict:'正面与正侧面'};
const directions={
  front:{title:'拍一张正面',how:'镜头与瓶身中部齐平，正对主标签。让瓶盖、瓶底都完整入镜。',reason:'需要看清正面轮廓、瓶身宽度和主标签。'},
  side:{title:'补一张侧面',how:'保持瓶子不动，手机移到左侧或右侧。镜头与瓶身中部齐平，拍全瓶盖和瓶底。',reason:'正面能看到宽和高，还看不出瓶身有多厚。左右任选一侧即可。'},
  back:{title:'补一张背面',how:'走到主标签的对面，正对背标拍一张，尽量避免反光挡住文字。',reason:'你选择了保留背面图案，需要一张能看清背标的照片。'},
  top:{title:'补一张俯拍',how:'手机移到瓶盖上方，朝下拍清盖顶和瓶肩。留一点空间，避免切掉边缘。',reason:'你选择了保留盖顶细节，需要看清盖顶图案和瓶肩形状。'}
};
function decide(items,options={}){
  const opts={mode:'shape',back:false,top:false,...options};
  if(!Object.prototype.hasOwnProperty.call(modes,opts.mode))opts.mode='shape';
  const rows=items.map(item=>{
    const ev=item.ev,qual=ev.quality;
    let status='valid',note='',view=item.manual||ev.view||'unknown';
    let source=item.manual?'user':(item.example?'sample_known':(view==='unknown'?'unresolved':'appearance_estimate'));
    if(item.ignored){status='ignored';note='已排除';}
    else if(qual.reject){status='rejected';note=qual.reject;}
    else if(qual.soft&&!item.override){status='review';note=qual.soft;}
    return {item,id:item.id,view,source,status,note,similarTo:null};
  });
  const readyFront=rows.find(r=>r.status==='valid'&&r.view==='front'&&r.item.ev.metrics.clear)
    ||rows.find(r=>r.status==='valid'&&r.view==='back'&&r.item.ev.metrics.clear&&['user','sample_known'].includes(r.source));
  // For the same upright bottle a much narrower silhouette may disambiguate a side and a back.
  if(readyFront){
    const ref=readyFront.item.ev;
    for(const row of rows){
      const v=row.item.ev;
      if(row.status!=='valid'||row.view!=='unknown'||row.item.manual||row.item.example||!v.metrics.clear||v.quality.tip)continue;
      const ratio=v.ratio/ref.ratio;
      if(!v.metrics.printing && ratio>.30 && ratio<.79 && v.probs[1]>=.34 && v.probs[0]<.09 && v.probs[4]<.09 && v.probs[2]<.19){
        row.view='side';row.source='paired_estimate';
      }
    }
  }
  // Exact repeats never add a view. A person may correct an appearance-based match.
  const order=rows.filter(r=>r.status==='valid').sort((a,b)=>{
    function orderOf(r){return (r.item.prefer?9:0)+(r.item.manual?4:0)+(r.view!=='unknown'?2:0)+(r.item.override?-1:0);}
    return orderOf(b)-orderOf(a);
  });
  const kept=[];
  for(const row of order){
    const a=row.item;
    for(const ref of kept){
      const b=ref.item,score=ctx.BottleVision.similarity(a.ev,b.ev);
      const exact=!!a.fingerprint&&a.fingerprint===b.fingerprint;
      const canMatch=(row.view===ref.view||row.view==='unknown'||ref.view==='unknown'||score>.975);
      const close=score>.895 && canMatch && !(row.view!==ref.view && (a.manual||b.manual));
      if(exact||close){
        row.status=exact?'duplicate':'similar';
        row.note=exact?'重复文件':'画面很接近';
        row.similarTo=ref.id;break;
      }
    }
    if(row.status==='valid')kept.push(row);
  }
  const candidate={};
  for(const row of kept){
    if(row.view==='unknown'){
      row.status='unconfirmed';row.note='请确认方向';continue;
    }
    if(candidate[row.view]){
      row.status='similar';row.note='已有相同方向';row.similarTo=candidate[row.view].id;continue;
    }
    candidate[row.view]=row;
  }
  const requirements=[];
  const need=(name,label,choices)=>requirements.push({name,label,choices,hit:choices.map(x=>candidate[x]).find(Boolean)||null});
  if(opts.mode==='draft')need('front','正面或斜侧',['front','oblique']);
  else{
    need('front','正面',['front']);
    need('side',opts.mode==='strict'?'正侧面':'侧面或斜侧',opts.mode==='strict'?['side']:['side','oblique']);
  }
  if(opts.back)need('back','背标',['back']);
  if(opts.top)need('top','盖顶',['top']);
  const needed=requirements.filter(x=>!x.hit);
  const selected=requirements.filter(x=>x.hit).map(x=>x.hit);
  const used=new Set(selected.map(x=>x.id));
  for(const row of rows)if(row.status==='valid'&&!used.has(row.id)){
    row.status='spare';row.note='备选视图';
  }
  const views=Object.keys(candidate),count=selected.length;
  let next;
  if(!needed.length){
    next={kind:'ready',title:opts.mode==='draft'?'可以试生成草模':'可以开始试建模',view:null,reason:
      opts.mode==='draft'?'已满足草模的输入约定。看不见的结构需要由建模端估计。':
      (candidate.side?'已有正面和侧面，宽高和厚度都有照片可参考。':'已有正面和斜侧面，能为瓶身深度提供参考。')+'当前要求已满足，不用继续拍。',
      how:'导出后把 ZIP 交给建模端。里面只包含选用的照片和交接文件。'};
  }else{
    const key=needed[0].name;
    const uncertain=rows.find(r=>r.status==='unconfirmed');
    const review=rows.find(r=>r.status==='review'&&(r.view==='unknown'||needed.some(x=>x.choices.includes(r.view))));
    const bad=rows.find(r=>r.status==='rejected'&&(r.view==='unknown'||needed.some(x=>x.choices.includes(r.view))));
    const similar=rows.some(r=>r.status==='duplicate'||r.status==='similar');
    if(uncertain){
      next={kind:'confirm',view:null,id:uncertain.id,title:'先确认这张的方向',reason:uncertain.item.ev.quality.tip||'从画面里还分不清朝向。先确认已有照片，可以少补拍一张。',how:'在照片下方选最符合的方向。斜侧面要能同时看到正面和一侧。'};
    }else if(review){
      next={kind:'review',view:review.view,id:review.id,title:'先检查这张照片',reason:review.note+'。放大看一下边缘和标签。',how:'清楚就保留，模糊时只需替换这一张。'};
    }else{
      const dir=directions[key];
      next={...dir,kind:bad?'replace':'add',view:key,id:bad&&bad.id};
      if(key==='front'){
        if(!items.length){
          next.title='从一张照片开始';
          next.reason='拍一张正面，或直接导入手头的 1～2 张照片。';
        }else if(candidate.oblique)next.reason='斜侧面已经能看到瓶身厚度。再拍正面，让主标签和外形更清楚。';
        else if(candidate.side)next.reason='侧面已有厚度信息。补正面就能看清瓶身宽度和主标签。';
        else if(opts.mode==='draft')next.reason='草模可以从一张清楚的正面或斜侧面开始。';
      }
      if(key==='side'&&candidate.back)next.reason='正反两面都有了，但同一方向的轮廓看不出厚度。补左侧或右侧一张即可。';
      if(key==='side'&&opts.mode==='strict'&&candidate.oblique)next.reason='当前选择了正面与正侧面。斜侧照片看得到部分厚度，按设定还需侧面正视图。';
      if(similar && !bad && key==='side'&&!candidate.back)next.reason='这几张的方向很接近，仍看不出瓶身厚度。左侧或右侧任选一边拍一张。';
      if(bad){
        next.reason=bad.note+'。'+next.reason;
        next.title='换一张'+(key==='top'?'俯拍图':names[key]+'照');
      }
    }
  }
  return {opts,rows,views,requirements,needed,selected,count,next,ready:!needed.length};
}
ctx.CapturePlan={names,modes,directions,decide};
})(globalThis);
