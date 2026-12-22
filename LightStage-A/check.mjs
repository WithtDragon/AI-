/* Run with node check.mjs. Decision-level regression checks, no graphics dependencies. */
import assert from "node:assert/strict";
import "./capture/vision.js";
import "./capture/planner.js";
let seq=0;
function frame(view,extra={}){
 const id=++seq;
 return {id,fingerprint:String(id),ev:{quality:{},view,metrics:{clear:false}},...extra};
}
const front=frame('front'),side=frame('side'),oblique=frame('oblique'),back=frame('back'),top=frame('top');
const uncertain=frame('unknown'), copy=frame('front',{fingerprint:front.fingerprint});
const blurred=frame('front');blurred.ev.quality.soft='可能失焦';
const invalid=frame('front');invalid.ev.quality.reject='无轮廓';
let tests=0;
function check(items,expect,options){
 const p=CapturePlan.decide(items,options);
 assert.equal(p.next.kind==='add'?p.next.view:p.next.kind,expect);
 assert.equal(p.ready,expect==='ready');
 assert.equal(p.selected.length,new Set(p.selected.map(r=>r.item.fingerprint)).size);
 tests++;return p;
}
check([],'front');check([front],'side');check([side],'front');
check([front,copy],'side');check([front,frame('front')],'side');
check([front,back],'side');check([back],'front');check([oblique],'front');
check([front,side],'ready');check([side,front],'ready');check([front,oblique],'ready');
check([front,oblique],'side',{mode:'strict'});check([front],'ready',{mode:'draft'});
check([oblique],'ready',{mode:'draft'});check([front,side],'back',{back:true});
check([front,side,back],'top',{back:true,top:true});
assert.equal(check([front,side,oblique,back,top],'ready',{back:true,top:true}).count,4);
check([front,uncertain],'confirm');check([front,{...uncertain,manual:'side'}],'ready');
check([front,{...side,ignored:true}],'side');check([front,side,uncertain],'ready');
check([blurred],'review');check([invalid],'replace');
check([{...front,manual:'side'}],'front');
console.log(tests,'拍摄规则检查通过');
