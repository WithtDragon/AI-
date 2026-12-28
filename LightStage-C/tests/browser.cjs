// node tests/browser.cjs <destination.html> creates a standalone, local test
// page. Open that page in a modern browser. It emits no downloads.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
if (!process.argv[2] || !process.argv[2].endsWith('.html'))throw Error('Specify a new HTML path');
async function selfTest(){
 let count=0,results=[];
 const ok=(value,label)=>{if(!value)throw Error('Failed '+label);results.push(label);count++};
 const status=msg=>{document.title=msg;console.info('LS_RESULT '+msg)};
 const q=sel=>document.querySelector(sel);
 let saved;
 download=(blob,name)=>{saved={blob,name}};
 const tick=(ms=12)=>new Promise(r=>setTimeout(r,ms));
 async function until(test){
   // Headless virtual timers can advance much faster than a CPU renderer.
   for(let i=0;i<1800000;i++){if(test())return;await tick(10)}
   throw Error('timeout '+test.toString())
 }
 try{
   const lobby=$('lobby'),initial=serial(s);
   const onHome=()=>!lobby.hidden&&lobby.getBoundingClientRect().height>0;
   const inStudio=()=>lobby.hidden&&$('gate').getBoundingClientRect().width>0;
   ok(onHome(),'open on home');
   lobby.dispatchEvent(new KeyboardEvent('keydown',{key:'l',bubbles:true}));
   ok(serial(s)===initial,'home ignores studio shortcuts');
   $('enterStudio').click();await tick();
   ok(inStudio()&&serial(s)===initial,'enter current scene');
   $('plus').click();const adjusted=serial(s);
   $('backHome').click();await tick();
   ok(onHome()&&s.camera.zoom===1.1,'return home without resetting camera');
   lobby.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}));
   $('enterStudio').click();await tick();
   ok(inStudio()&&serial(s)===adjusted,'resume after home ignores undo');
   $('backHome').click();await tick();
   $('nextLight').click();
   ok(onHome()&&serial(s)===adjusted&&$('useLight').dataset.look==='1','preview light without changing scene');
   q('#lobby [data-look="1"]').click();await tick();
   ok(inStudio()&&s.preset===1,'open gallery preset');
   $('undo').click();ok(serial(s)===adjusted,'undo gallery preset');
   $('undo').click();ok(s.camera.zoom===1&&serial(s)===initial,'restore initial scene');
   $('backHome').click();
   const rows=$$('#printList button');
   const track=$('collection'),distance=track.offsetHeight-track.firstElementChild.offsetHeight;
   if(distance){
     lobby.scrollTop=track.offsetTop+distance*.67;
     await until(()=>rows[2].getAttribute('aria-pressed')==='true');
   }else rows[2].click();
   ok(rows[2].getAttribute('aria-pressed')==='true'&&serial(s)===initial,'browse without editing');
   for(const [i,b] of rows.entries()){
     b.click();
     const y=lobby.scrollTop;
     ok(b.getAttribute('aria-pressed')==='true'&&$$('#photoStack img')[i].getAttribute('aria-hidden')==='false','show print '+i);
     $('editPrint').click();
     ok(inStudio()&&serial(read(s))===serial(read(LSShowcase.print(i))),'editable print '+i);
     $('undo').click();$('backHome').click();
     ok(onHome()&&Math.abs(y-lobby.scrollTop)<2&&serial(s)===initial&&b.getAttribute('aria-pressed')==='true','return to print '+i);
   }
   const sendScene=async text=>{
     const files=new DataTransfer();files.items.add(new File([text],'import.scene.json',{type:'application/json'}));
     $('file').files=files.files;await $('file').onchange({target:$('file')})
   };
   await sendScene('{');
   ok(onHome()&&serial(s)===initial&&!$('message').hidden,'invalid file stays on home');
   await sendScene(serial(make(4)));
   ok(inStudio()&&s.preset===4,'open JSON from home');
   $('undo').click();
   ok(serial(s)===initial,'undo imported scene');
   $('backHome').click();$('homePack').click();
   ok(inStudio()&&modal.open&&!!$('packSize')&&serial(s)===initial,'open contact sheet from home');
   close();
   back=[];ahead=[];desk.show('look');selected='key';redraw();
   await until(()=>$('status').textContent==='实时预览');
   ok($('mainView').width>620,'refined preview');
   $('channel').click();ok($('channel').textContent==='亮度'&&$('whites').textContent.includes('%'),'histogram');
   $('channel').click();
   q('[data-tray="shot"]').click();q('[data-shot="4"]').click();
   ok(!$('shots').hidden&&s.camera.panX>.1&&selected==='camera','space for ad copy');
   $('keep').click();$('takeName').value='机位 <01>'; $('ok').click();
   ok(q('[data-saved="0"] span').textContent==='机位 <01>'&&!$('saved').hidden,'saved take');
   $('backHome').click();
   ok(q('#homeTakes button span').textContent==='机位 <01>'&&$('resumeName').textContent===s.name,'project shelf');
   const bookmark=serial(read(s));
   $('resume').click();$('resetView').click();$('backHome').click();
   q('#homeTakes button').click();
   ok(inStudio()&&serial(read(s))===bookmark,'open saved take from home');
   desk.show('saved');
   const original=serial(read(s));$('resetView').click();q('[data-saved="0"]').click();
   ok(original===serial(read(s)),'restore take');
   q('.savedItem .remove').click();$('ok').click();
   ok(!q('.savedItem')&&original===serial(read(s)),'remove take');
   $('resetView').click();$('lock').click();q('[data-tray="shot"]').click();q('[data-shot="4"]').click();
   ok(s.camera.panX===0,'locked shots');
   $('lock').click();q('[data-tray="look"]').click();pick('key');back=[];ahead=[];
   $('plus').click();ok(s.camera.zoom===1.1,'zoom');$('undo').click();ok(s.camera.zoom===1,'undo');$('redo').click();ok(s.camera.zoom===1.1,'redo');
   $('resetView').click();$('lock').click();$('plus').click();ok(s.camera.zoom===1&&$('plus').disabled,'lock');
   $('snap').click();q('#strip [data-look="1"]').click();ok(s.preset===1&&s.locked&&snap.preset===0,'preset');
   $('compare').click();ok(comparing&&!$('reference').hidden,'compare');
   await until(()=>$('reference').width>620);ok($('reference').width>620,'reference preview');
   $('compare').click();$('swap').click();ok(s.preset===0&&snap.preset===1,'swap');
   $('lock').click();q('[data-switch="cap"]').click();ok(!s.parts.cap,'part toggle');
   q('[data-pick="camera"]').click();q('#inspector [data-view="90"]').click();ok(s.camera.yaw===90,'camera');
   q('[data-pick="fill"]').click();
   let el=q('[data-field="lamp.power"] input[type="range"]');el.value='66';el.dispatchEvent(new Event('input'));
   ok(light('fill').power===66,'lamp');
   q('[data-pick="liquid"]').click();q('[data-c="#80475b"]').click();ok(s.material.liquid==='#80475b','pigment');
   q('[data-pick="environment"]').click();$('alpha').click();ok(s.transparent,'transparent');
   $('ratio').value='9:16';$('ratio').dispatchEvent(new Event('change'));ok(s.width===900&&s.height===1600,'aspect');
   $('saveTop').click();ok(saved.name.endsWith('.scene.json')&&read(await saved.blob.text()).transparent,'json');
   saved=null;$('export').click();$('dims').value='1200';$('sample').value='1';$('ok').click();
   await until(()=>!!saved);const bitmap=await createImageBitmap(saved.blob);
   ok(bitmap.width===675&&bitmap.height===1200&&saved.blob.type==='image/png','portrait PNG');
   const cv=document.createElement('canvas');cv.width=bitmap.width;cv.height=bitmap.height;const ct=cv.getContext('2d',{willReadFrequently:true});ct.drawImage(bitmap,0,0);
   ok([[0,0],[0,1199],[674,0],[674,1199]].every(([x,y])=>ct.getImageData(x,y,1,1).data[3]===0)&&ct.getImageData(340,670,1,1).data[3]===255,'PNG alpha');
   $('export').click();$('ok').click();$('cancel').click();ok(!$('modal').open,'cancel');
   s=make();selected='key';snap=null;back=[];ahead=[];redraw();$('message').hidden=true;
   saved=null;$('export').click();
   const preview=$('proofView').getContext('2d',{willReadFrequently:true});
   ok(preview.getImageData(0,0,1,1).data[3]===255,'export proof');
   $('trans').click();ok(preview.getImageData(0,0,1,1).data[3]===0,'transparent proof');
   $('trans').click();$('ok').click();
   await until(()=>!!saved);const full=await createImageBitmap(saved.blob);
   ok(full.width===1600&&full.height===1200&&saved.blob.size>50000,'4-sample PNG');
   const clean=clone(s);
   const chooseRatio=r=>{$('ratio').value=r;$('ratio').dispatchEvent(new Event('change'))};
   chooseRatio('9:16');ok(Math.abs(LSFraming.measure(s).height-.68)<.025,'portrait size retention');
   desk.show('shot');q('[data-shot="4"]').click();
   const ad=serial(s.camera);
   chooseRatio('4:3');chooseRatio('9:16');ok(ad===serial(s.camera),'aspect and shot commute');
   $('fit').click();q('[data-place="left"]').click();
   ok(s.composition.anchor==='left'&&LSFraming.measure(s).cx<.5,'space on right');
   $('fitHeight').value='0.55';$('fitHeight').dispatchEvent(new Event('change'));
   ok(Math.abs(LSFraming.measure(s).height-.55)<.022,'target size');
   chooseRatio('4:3');const panControl=q('[data-field="camera.panX"] input[type="range"]');
   const beforePan=serial(read(s));
   panControl.value=80;panControl.dispatchEvent(new Event('input'));$('export').click();
   ok(!s.composition&&!$('ok').disabled&&!!q('.proofNote.ok')&&LSFraming.measure(s).margin>=.05,'pan stops before edge in export proof');$('cancel').click();
   const limited=serial(read(s));
   $('undo').click();ok(serial(read(s))===beforePan,'undo guarded pan');
   $('redo').click();ok(serial(read(s))===limited,'redo guarded pan');
   $('pan').click();$('fit').click();
   ok(!pan&&Math.abs(LSFraming.measure(s).cx-.5)<.02,'one click restores centre and orbit');
   for(let i=0;i<16;i++)$('plus').click();
   ok(LSFraming.measure(s).margin>=.05,'repeated zoom cannot crop');
   const maxZoom=s.camera.zoom;$('minus').click();
   ok(s.camera.zoom<maxZoom,'zoom immediately reverses at the limit');
   q('[data-shot="3"]').click();$('export').click();
   ok(!$('ok').disabled&&!!q('.proofNote.crop'),'intentional crop');$('cancel').click();
   s=clone(clean);redraw();$('pack').click();
   ok($$('[data-card]').length===4&&$$('[data-photo]:checked').length===4,'four photo layouts');
   $('copySide').value='right';$('copySide').dispatchEvent(new Event('change'));q('[data-edit="2"]').click();
   ok(s.camera.panX<0&&ratio()==='16:9','open layout for editing');$('undo').click();
   ok(serial(s)===serial(clean),'undo contact sheet edit');
   saved=null;$('pack').click();$('ok').click();$('cancel').click();
   ok(!saved&&!modal.open&&serial(s)===serial(clean),'cancel set');
   $('pack').click();$$('[data-photo]').forEach(n=>n.click());
   ok($('ok').disabled,'empty selection');
   for(const i of [0,1,2,3])q('[data-photo="'+i+'"]').click();
   $('packSize').value='1200';$('packSize').dispatchEvent(new Event('change'));
   $('packAA').value='1';$('ok').click();
   await until(()=>!!saved);
   ok(saved.name.endsWith('.zip')&&saved.blob.type==='application/zip'&&serial(s)===serial(clean),'batch export leaves source intact');
   const bytes=await saved.blob.arrayBuffer(),view=new DataView(bytes),utf8=new TextDecoder();
   let offset=0,files=0;const sizes=new Map();
   while(view.getUint32(offset,true)===0x04034b50){
     const len=view.getUint32(offset+18,true),namesize=view.getUint16(offset+26,true);
     const name=utf8.decode(new Uint8Array(bytes,offset+30,namesize));
     const start=offset+30+namesize+view.getUint16(offset+28,true);
     if(name.endsWith('.png')){
       sizes.set(name.slice(0,-4),[view.getUint32(start+16),view.getUint32(start+20)]);
     }else{
       const cfg=read(utf8.decode(new Uint8Array(bytes,start,len)));
       if(serial(sizes.get(name.slice(0,-11)))!==serial([cfg.width,cfg.height]))throw Error('scene/image mismatch');
     }
     offset=start+len;files++;
   }
   ok(files===8&&sizes.size===4&&view.getUint16(bytes.byteLength-12,true)===8,'ZIP dimensions and four reusable scenes');
   desk.show('look');pick('key');$('message').hidden=true;
   status('PASS '+count+' '+results.join(', '));$('disk').textContent='PASS '+count
 }catch(e){status('FAIL '+count+' '+e.stack);$('disk').textContent='FAIL '+count}
}
const code=app.replace('/* BROWSER_TEST */',()=> '('+selfTest.toString()+')();')
 .replace('LightStage.C.scene.v1','LightStage.Tests.'+Date.now());
if(code===app||!code.includes('LS_RESULT'))throw Error('Test insertion failed');
fs.writeFileSync(process.argv[2],code,{flag:'wx'});
