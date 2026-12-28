#if QA
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;

namespace LightStage {
  internal sealed partial class Studio {
    // The test target embeds the production interface. Only its profile and
    // the destination picker are replaced by private test paths in App.cs.
    async Task<bool> Probe(string body) {
      var task=core.ExecuteScriptAsync("(()=>{const $=id=>document.getElementById(id);"+body+"})()");
      if(await Task.WhenAny(task,Task.Delay(10000))!=task)
        throw new TimeoutException("WebView2 did not return: "+body);
      string result=await task;
      if(result!="true"&&result!="false")throw new InvalidOperationException("UI script failed: "+body);
      return result=="true";
    }

    async Task CheckUI(string label,string action,string condition,int timeoutMs=15000) {
      if(action.Length>0)await Probe(action+";return true");
      var clock=Stopwatch.StartNew();
      while(!await Probe("return Boolean("+condition+")")) {
        if(clock.ElapsedMilliseconds>(label=="live sample"?75000:timeoutMs)){
          string why=await core.ExecuteScriptAsync("['flowError','busyTitle','bExplain','message','caProduct','caStyle','caProgress','caLight','caAngles','adThumbs','adMessages','rrWait','rrInfo','xgReview','pickRoom'].map(k=>document.getElementById(k)?.textContent).join(' ')+[...document.querySelectorAll('dialog[open],.lsMesh,.dsPair,.adSmart,#adThumbs,#caChoices')].map(e=>[e.id,JSON.stringify(e.dataset),e.dataset.failure,e.querySelector('.lpState')?.textContent]).join(' ')+[...document.querySelectorAll('button.unavailable')].map(e=>e.title).join(' ')+document.getElementById('captureFrame')?.contentDocument?.body?.innerText.slice(0,300)");
          throw new TimeoutException(label+" "+why);
        }
        await Task.Delay(80);
      }
      Console.WriteLine("OK "+label);
    }

    async Task CheckWrite(string file,string action) {
      DateTime before=File.GetLastWriteTimeUtc(file);
      await Probe(action+";return true");
      var clock=Stopwatch.StartNew();
      while(clock.ElapsedMilliseconds<(file.EndsWith(".zip")?75000:25000)) {
        await Task.Delay(100);
        var info=new FileInfo(file);
        if(transfers==0&&info.Exists&&info.Length>0&&info.LastWriteTimeUtc!=before) {
          Console.WriteLine("OK "+info.Name+" "+info.Length+" bytes");
          return;
        }
      }
      string state=await core.ExecuteScriptAsync("['message','rrState','rrInfo','flowError'].map(k=>document.getElementById(k)?.textContent).join(' ')");
      throw new TimeoutException("Save failed: "+file+" / "+state);
    }

    async Task Preview(string file){
      await Task.Delay(360);
      using(var f=File.Create(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,file+".png")))
        await core.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,f);
    }
    async Task MotionTest(){
      if(!await Probe("return window.lobbyHiddenAtParse===true"))
        throw new InvalidOperationException("The lobby was visible before startup.");
      Console.WriteLine("OK no lobby before intro");
      if(!await Probe("return document.documentElement.dataset.motion==='off' ? !$('lsIntro') : !!document.elementFromPoint(18,18)?.closest('#lsIntro')"))
        throw new InvalidOperationException("Unexpected first screen.");
      await Preview("intro");
      if(await Probe("return document.documentElement.dataset.motion==='off'"))await Probe("$('motionSwitch').click();return true");
      await CheckUI("live cover","","!$('lsIntro')&&getComputedStyle($('lobby')).visibility==='visible'&&$('cover').dataset.renderer==='webgl'");
      await Task.Delay(810);await Preview("motion");
      string area="const c=$('cover'),r=c.getBoundingClientRect();";
      await CheckUI("pointer",area+"c.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,isPrimary:true,pointerType:'mouse',clientX:r.left+r.width*.74,clientY:r.top+r.height*.55}))",
        "!document.querySelector('#cover .reticle').hidden&&document.querySelector('#cover .reticle b').textContent.includes('°')");
      await Preview("follow");
      await CheckUI("swipe",area+"for(const type of ['pointerdown','pointerup'])c.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:true,pointerId:22,pointerType:'touch',clientX:r.left+r.width*.74-(type==='pointerup'?125:0),clientY:r.top+r.height*.55}))","$('cover').dataset.light==='1'&&document.querySelector('#cover .reticle').hidden");
      await Task.Delay(600);await Preview("ice");
      await CheckUI("pink","$('lightStops').lastElementChild.click()","$('cover').dataset.light==='3'");
      await CheckUI("replay","$('repeatIntro').click()","!!$('lsIntro')");
      await CheckUI("skip","document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))","!$('lsIntro')&&getComputedStyle($('lobby')).visibility==='visible'");
      await CheckUI("motion off","$('motionSwitch').click()","document.documentElement.dataset.motion==='off'&&$('repeatIntro').hidden");
      var initial=Size;Size=MinimumSize;
      await Preview("still");
      await CheckUI("compact controls","","document.querySelector('.openActions button:last-of-type').getBoundingClientRect().right<document.querySelector('#cover .artwork').getBoundingClientRect().left+15&&document.querySelector('.openActions').getBoundingClientRect().bottom<document.querySelector('#cover .lightSet').getBoundingClientRect().top");
      Size=initial;
      await CheckUI("motion on","$('motionSwitch').click();$('lightStops').firstElementChild.click()","document.documentElement.dataset.motion==='on'&&$('cover').dataset.light==='0'");
      await CheckUI("single frame autoplay","","$('cover').dataset.frame==='1'&&$('shotName').textContent==='方形主图'&&document.querySelectorAll('#reelArt .current').length===1&&!document.querySelector('#start .film')");
      await CheckUI("pause reel","$('reelPause').click()","$('start').classList.contains('paused')");
      await Task.Delay(510);await Preview("hero");
      await CheckUI("portrait reel","$('reelNext').click()","$('cover').dataset.frame==='2'&&$('shotMeta').textContent.includes('9:16')");
      await Task.Delay(490);await Preview("poster");
      Size=MinimumSize;
      await CheckUI("swipe reel",area+"for(const type of ['pointerdown','pointerup'])c.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:true,pointerId:26,pointerType:'touch',clientX:r.left+r.width*.74-(type==='pointerup'?123:0),clientY:r.top+r.height*.5}))","$('cover').dataset.frame==='3'");
      await Task.Delay(470);await Preview("banner");
      await CheckUI("compact reel","","$('shotNote').getBoundingClientRect().bottom<$('seePrints').getBoundingClientRect().top&&$('reelTrack').offsetWidth>60&&$('currentProject').getBoundingClientRect().right<=innerWidth");
      Size=initial;
      await CheckUI("detail reel","$('reelTrack').lastElementChild.click()","$('cover').dataset.frame==='4'&&$('shotName').textContent==='瓶身特写'");
      await Task.Delay(455);await Preview("detail");
      await CheckUI("static reel","$('motionSwitch').click();$('reelPrev').click()","$('cover').dataset.frame==='3'&&$('reelPause').hidden&&!document.querySelector('#reelArt .current img').getAnimations().length");
      await CheckUI("static wrap","$('reelNext').click();$('reelNext').click()","$('cover').dataset.frame==='0'&&$('liveAgain').hidden");
      await CheckUI("resume paused reel","$('reelPrev').click();$('motionSwitch').click()","$('cover').dataset.frame==='4'&&$('start').classList.contains('paused')&&!$('reelPause').hidden");
      await CheckUI("open matching proof","$('seePrints').click()","!$('prints').hidden&&$('proofTitle').textContent==='瓶身特写'");
      await CheckUI("return from proof","document.querySelector('[data-page=start]').click();$('liveAgain').click()","$('cover').dataset.frame==='0'&&!$('start').hidden&&!document.querySelector('#cover .lightSet').hidden");
      await CheckUI("continue reel","$('reelPause').click()","!$('start').classList.contains('paused')");
      await CheckUI("proof","document.querySelector('[data-page=prints]').click();$('nextPrint').click()","!$('prints').hidden&&$('proofTitle').textContent==='方形主图'&&document.querySelector('#lightbox img[aria-hidden=false]')?.naturalWidth>0");
      await Task.Delay(430);
      await CheckUI("magnify","const b=$('lightbox'),r=b.getBoundingClientRect(); b.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,isPrimary:true,pointerType:'mouse',clientX:r.left+r.width*.5,clientY:r.top+r.height*.5}))","!$('proofLoupe').hidden");
      await Preview("loupe");
      await CheckUI("finger loupe","const b=$('lightbox'),r=b.getBoundingClientRect();b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,isPrimary:true,pointerId:23,pointerType:'touch',clientX:r.left+r.width*.48,clientY:r.top+r.height*.58}))","!$('proofSpot').hidden&&!$('proofLoupe').hidden");
      await CheckUI("finger released","$('lightbox').dispatchEvent(new PointerEvent('pointerup',{bubbles:true,isPrimary:true,pointerId:23,pointerType:'touch'}))","$('proofLoupe').hidden&&$('proofSpot').hidden");
      await CheckUI("hide lens","$('proofLoupeToggle').click()","$('proofLoupe').hidden");
      await CheckUI("home","$('proofLoupeToggle').click();document.querySelector('[data-page=start]').click()","!$('start').hidden");
    }
    // Coach tests use the real desktop renderer, IndexedDB profile and host save pipeline.
    const string PlansReady="$('adThumbs')?.dataset.ready==='1'&&document.querySelectorAll('#adThumbs button.hasPhoto canvas').length===5";
    const string ChoicesReady="$('coachRoom').open&&$('coachRoom').dataset.preview==='ready'&&$('caChoices').dataset.ready==='1'&&$('caPreview').width>100&&!$('caApply').disabled";
    const string PlateReady="$('bgEditor')?.dataset.ready==='1'&&!$('bgOk').disabled&&$('bgProof').width>100";
    const string IceCamera="document.querySelector('.lsMesh').dataset.look==='ice'&&document.querySelector('.lsMesh').dataset.view==='0'&&document.querySelector('.lsMesh [data-m=aspect]').value==='9:16'";
    const string CoachLayout="(()=>{const list=$('caChoices').getBoundingClientRect(),actions=$('caActions').getBoundingClientRect(),room=$('coachRoom').getBoundingClientRect();return list.height>0&&actions.height>0&&list.bottom<=actions.top+1&&actions.bottom<=room.bottom+1&&actions.right<=room.right+1&&[...$('caChoices').children].every(b=>b.getBoundingClientRect().bottom<=actions.top+1)})()";

    async Task CheckCompactCoach(string label){
      var normal=Size;
      try{
        Size=MinimumSize;
        await Task.Delay(250);
        await CheckUI(label+" compact controls","",CoachLayout);
      }finally{Size=normal;}
    }

    // Preserve the order of the original thumbnails. The recommendation
    // may legitimately be index zero or absent for equivalent candidates.
    const string PickerReady="$('pickRoom')?.open&&$('pickRoom').dataset.status==='ready'&&"+
      "[...$('pkStrip').querySelectorAll('button[data-pick]')].every((b,i)=>b.dataset.pick===String(i)&&b.offsetWidth>0)";
    const string ManualPick="const buttons=[...$('pkStrip').querySelectorAll('button[data-pick]')];"+
      "const choice=buttons.find(b=>!b.disabled&&b.dataset.pick!==window.pickBefore&&b.dataset.pick!==$('pickRoom').dataset.best&&b.dataset.pick!==$('pickRoom').dataset.chosen);"+
      "window.pickTarget=choice.dataset.pick;choice.click()";
    const string ManualReady=PickerReady+"&&$('pickRoom').dataset.chosen===window.pickTarget&&!$('pkUse').disabled";
    async Task PickFromCoach(){
      await CheckUI("ask for an ecommerce pick",
        "window.pickBefore=String([...$('caChoices').children].findIndex(b=>b.getAttribute('aria-pressed')==='true'));"+
        "window.pickSource=$('caPreview').toDataURL();$('caInput').value='帮我挑一张电商主图';$('caBrief').requestSubmit()",
        PickerReady+"&&$('pkGoal').value==='hero'&&$('pkStrip').querySelectorAll('button[data-pick]').length===5&&$('caPick').offsetWidth>0",45000);
      await Preview("pick-sample");
      await CheckUI("change pick goal without replacing the source proof",
        "$('pkGoal').value='poster';$('pkGoal').dispatchEvent(new Event('change',{bubbles:true}))",
        PickerReady+"&&$('pkGoal').value==='poster'&&$('caPreview').toDataURL()===window.pickSource");
      await CheckUI("choose a different sample manually",ManualPick,ManualReady);
      await CheckUI("sample pick changes only the coach preview","$('pkUse').click()",
        ChoicesReady+"&&!$('pickRoom')?.open&&!$('lobby').hidden&&$('studioMain').hidden&&"+
        "$('caChoices').children[window.pickTarget].getAttribute('aria-pressed')==='true'&&$('caPreview').toDataURL()!==window.pickSource",40000);
      await CheckUI("restore selected sample","$('caChoices').children[window.pickBefore].click()",
        ChoicesReady+"&&$('caPreview').toDataURL()===window.pickSource",40000);
    }
    async Task PickFromResults(){
      const string ready=PickerReady+"&&$('pkStrip').querySelectorAll('button[data-pick]').length===6";
      const string unchanged="!$('pickRoom')?.open&&$('resultRoom').open&&window.pickBatch()===window.pickChecked&&"+IceCamera;
      const string original="document.querySelector('[data-rr-thumb]').getAttribute('aria-pressed')==='true'&&$('rrAfter').src===window.pickURL";
      await CheckUI("pick from six delivery previews",
        "window.pickBatch=()=>JSON.stringify([$('rrFormat').value,$('rrTotal').textContent,...[...document.querySelectorAll('[data-rr-plan],[data-rr-format]')].map(b=>b.checked)]);"+
        "window.pickChecked=window.pickBatch();window.pickBefore='0';window.pickURL=$('rrAfter').src;window.pickSplit=$('rrSplit').value;$('rrPick').click()",ready,45000);
      await Preview("pick-results");
      await CheckUI("browse delivery picks without changing the batch",ManualPick,ManualReady+"&&"+original+"&&window.pickBatch()===window.pickChecked");
      await CheckUI("cancel delivery pick restores the original","$('pkCancel').click()",unchanged+"&&"+original+"&&!$('rrPick').disabled&&$('rrSplit').value===window.pickSplit");
      await CheckUI("reopen delivery picker","$('rrPick').click()",ready,45000);
      await CheckUI("select another delivery variant",ManualPick,ManualReady);
      await CheckUI("use delivery pick without changing export checks","$('pkUse').click()",
        unchanged+"&&$('rrSplit').value==='0'&&(()=>{const b=document.querySelectorAll('[data-rr-thumb]')[window.pickTarget];return b.getAttribute('aria-pressed')==='true'&&$('rrAfter').src===b.querySelector('img').src&&$('rrAfter').src!==window.pickURL})()");
      await CheckUI("return to first delivery proof","document.querySelector('[data-rr-thumb]').click();$('rrSolo').click();$('rrSplit').value=window.pickSplit;$('rrSplit').dispatchEvent(new Event('input'))",unchanged+"&&"+original);
    }

    async Task CoachDemo(){
      await CheckUI("sample assistant","$('homeCoach').click()",ChoicesReady+"&&$('caProduct').textContent.includes('AMBRE')",40000);
      await CheckUI("known perfume suggests dark gold", "", "$('caKind').dataset.kind==='perfume'&&$('caStyle').textContent==='黑金奢华'&&$('caSource').textContent.includes('内置')");
      // Render known lettering in the isolated QA profile, then send the same
      // grayscale proof the product scanner uses to the desktop host.
      await CheckUI("Windows label reader or offline fallback",
        "const target={productOutline:()=>({}),getState:()=>({name:'unknown.glb'}),analyze:()=>({half:[1,1,1]})},subject=LSSubject.scan(target);"+
        "const label=document.createElement('canvas');label.width=780;label.height=340;const g=label.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,780,340);g.fillStyle='#111';g.font='68px Arial';g.fillText('EAU DE PARFUM',25,165);"+
        "label.toBlob(blob=>LSSubject.refine(target,subject,blob,()=>window.qaLabelCategory=subject.current.id))",
        "['perfume','other'].includes(window.qaLabelCategory)",15000);
      Console.WriteLine("Label OCR result "+await core.ExecuteScriptAsync("window.qaLabelCategory"));
      await Preview("coach-demo");
      await CheckCompactCoach("demo");
      await CheckUI("sample brief","$('caInput').value='冷调竖版海报，瓶标要清楚';$('caBrief').requestSubmit()",
        ChoicesReady+"&&$('caStyle').textContent==='冰川冷调'&&$('caAngles').textContent.includes('9:16')",40000);
      await CheckUI("review selected coach proof by request","window.rvOldShot=$('caPreview').toDataURL();$('caInput').value='瓶标清楚吗';$('caBrief').requestSubmit()",
        "$('xgReview')?.dataset.status==='ready'&&document.querySelector('.rvItem[data-id=label]').getAttribute('aria-pressed')==='true'&&$('rvSource').height===600&&$('rvSource').width===338",30000);
      await CheckUI("keep selected coach proof","$('rvCancel').click()",ChoicesReady+"&&!$('xgReview')&&$('caPreview').toDataURL()===window.rvOldShot");
      await CheckUI("select alternate shot","document.querySelector('#caChoices [data-style=ocean]').click()",
        ChoicesReady+"&&$('caStyle').textContent==='深海秘境'&&!$('caHold').hidden",40000);
      await CheckUI("adjust selected shot","window.qaShot=$('caPreview').toDataURL();$('caInput').value='再亮一点';$('caBrief').requestSubmit()",
        ChoicesReady+"&&$('caStyle').textContent==='深海秘境'&&$('caAngles').textContent.includes('9:16')&&$('caOlder').toDataURL()===window.qaShot&&$('caPreview').toDataURL()!==window.qaShot",40000);
      await CheckUI("hold previous shot","$('caHold').dispatchEvent(new KeyboardEvent('keydown',{key:' '}))",
        "!$('caOlder').hidden&&$('caHold').getAttribute('aria-pressed')==='true'&&$('caOlder').offsetHeight>0");
      await CheckUI("release previous shot","$('caHold').dispatchEvent(new KeyboardEvent('keyup',{key:' '}))",
        "$('caOlder').hidden&&$('caHold').getAttribute('aria-pressed')==='false'&&$('caOlder').offsetHeight===0");
      await CheckUI("sample backdrop editor","window.qaBefore=$('caPreview').toDataURL();$('caBackdrop').click()",PlateReady,30000);
      await CheckUI("sample switch plate","document.querySelector('[data-plate=dawn]').click()",PlateReady+"&&$('bgCurrent').textContent.includes('晨光')",30000);
      await Preview("plate-sample");
      await CheckUI("sample apply plate","$('bgOk').click()",ChoicesReady+"&&!$('bgEditor')&&$('caPreview').toDataURL()!==window.qaBefore&&$('caStyle').textContent==='深海秘境'",35000);
      await CheckUI("background voice brief","$('caInput').value='背景换成深海';$('caBrief').requestSubmit()",ChoicesReady+"&&$('caPreview').toDataURL()===window.qaBefore",35000);
      await PickFromCoach();
      await CheckUI("dismiss sample","$('caClose').click()","!$('coachRoom').open&&!$('lobby').hidden&&!$('caChoices').childElementCount");
      await CheckUI("template collection","$('homeTemplates').click()",
        "$('coachRoom').open&&$('caCatalog')?.dataset.ready==='1'&&!$('caCatalog').hidden&&document.querySelectorAll('#caCards button').length===5",40000);
      if(!await Probe("return [...document.querySelectorAll('#caCards button')].every(b=>{const c=b.querySelector('canvas,img');return c&&Math.min(c.naturalWidth||c.width,c.naturalHeight||c.height)>32})"))
        throw new InvalidDataException("A template has no rendered preview.");
      await Preview("coach-templates");
      await CheckUI("open first template","document.querySelector('#caCards button').click()",ChoicesReady+"&&!$('caDesign').hidden&&$('caCatalog').hidden&&$('caHold').hidden&&!$('caOlder')",40000);
      await CheckUI("leave template","$('caClose').click()","!$('coachRoom').open&&!$('lobby').hidden");
    }

    async Task RailCheck(){
      const string opened="!$('launchRail').inert&&$('railToggle').getAttribute('aria-expanded')==='true'&&$('start').getBoundingClientRect().left>180";
      const string closed="$('launchRail').inert&&$('railToggle').getAttribute('aria-expanded')==='false'&&$('start').getBoundingClientRect().left<1&&getComputedStyle($('launchRail')).visibility==='hidden'&&localStorage.getItem('LightStage.desktop.rail')==='closed'";
      const string ctrl="document.dispatchEvent(new KeyboardEvent('keydown',{key:'b',ctrlKey:true,bubbles:true,cancelable:true}))";
      await CheckUI("single capture action","if(!$('examplesList').hidden)$('examplesToggle').click()",opened+"&&$('launchFlow').offsetWidth===0&&$('continueStudio').offsetWidth>0&&$('examplesList').hidden");
      await Preview("home-rail");
      await CheckUI("hide entire rail","$('railToggle').click()",closed);
      await Preview("home-hidden");
      await CheckUI("reopen rail by keyboard",ctrl,opened+"&&localStorage.getItem('LightStage.desktop.rail')==='open'");
      await CheckUI("examples group","$('examplesToggle').click()","$('examplesToggle').getAttribute('aria-expanded')==='true'&&$('launchB').offsetWidth>0&&$('newProject').offsetWidth>0");
      await Preview("home-examples");
      await CheckUI("open plans from group","document.querySelector('[data-page=plans]').click()","!$('plans').hidden&&$('launchFlow').offsetWidth>0");
      await CheckUI("hide on secondary page",ctrl,"$('plans').getBoundingClientRect().left<1&&$('railToggle').getBoundingClientRect().right<document.querySelector('#plans h2').getBoundingClientRect().left");
      await CheckUI("back home while collapsed","document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))",closed+"&&!$('start').hidden");
      await CheckUI("restore by button","$('railToggle').click();$('examplesToggle').click()",opened+"&&$('examplesList').hidden");
    }
    async Task CameraClicks(){
      const string fields="const val=k=>+document.querySelector('#inspector [data-field=\"camera.'+k+'\"] input[type=number]').value;";
      const string pose="['focal','yaw','pitch','zoom','panX','panY'].map(val)";
      const string done="$('status').textContent==='实时预览'&&$('compositionAlert').hidden";
      await CheckUI("AMBRE first shot 75mm","document.querySelector('[data-tray=shot]').click();$('shots').children[0].click()",
        "(()=>{"+fields+"return "+done+"&&val('focal')===75&&val('pitch')===3&&$('ratio').value==='4:3'})()");
      // A pointer release in WebView2 generates a click even after a drag.
      // Test real bubbling on both canvases, the divider and the tool strip.
      await Probe(fields+"window.qaPose=JSON.stringify("+pose+");$('mainView').click();return true");
      await Task.Delay(800);
      await Preview("camera-click");
      Console.WriteLine("AMBRE click "+await core.ExecuteScriptAsync("(()=>{const $=id=>document.getElementById(id);"+fields+"return [window.qaPose,"+pose+",$('occupancy').textContent]})()"));
      string stable="(()=>{"+fields+"return "+done+"&&JSON.stringify("+pose+")==window.qaPose})()";
      await CheckUI("click preserves shot","",stable,2200);
      await CheckUI("controls preserve camera","const pair=document.querySelector('#center .dsPair');pair.querySelector('.dsWorld canvas').click();pair.querySelector('.dsDivider').click();$('pan').click();$('orbit').click();",stable);
      await CheckUI("intentional camera preset","document.querySelector('#inspector .quick button[data-view=\"90\"]').click()",
        "(()=>{"+fields+"return val('yaw')===90&&val('pitch')===5&&"+done+"})()");
      await CheckUI("AMBRE restore after preset","$('shots').children[0].click()",stable);
      await CheckUI("50 percent click still renders product",fields+
        "const range=document.querySelector('#inspector [data-field=\"camera.zoom\"] input[type=range]');range.value='50';range.dispatchEvent(new Event('input',{bubbles:true}));$('mainView').click()",
        "(()=>{"+fields+"return "+done+"&&val('zoom')===50&&val('pitch')===3&&$('occupancy').textContent.includes('主体高度')})()");
      await Preview("camera-50");
      await CheckUI("drag release does not fire an extra camera preset","const frame=$('frame');for(const [type,x] of [['pointerdown',10],['pointermove',58],['pointerup',58]])frame.dispatchEvent(new PointerEvent(type,{pointerId:90,button:0,bubbles:true,clientX:x,clientY:44}));$('mainView').click()",
        "(()=>{"+fields+"return "+done+"&&val('zoom')===50&&val('pitch')===3&&val('yaw')===-19&&$('occupancy').textContent.includes('主体高度')})()");
      await ReviewCheck(true);
      await CheckUI("restore after drag","$('shots').children[0].click()",stable);
    }

    void VerifyLockedShots(string file,string name,bool sample,int count) {
      int n=0,png=0;
      using(var zip=System.IO.Compression.ZipFile.OpenRead(file)){
        foreach(var item in zip.Entries){
          if(item.Name.EndsWith(".png"))png++;
          if(!item.Name.EndsWith(".json"))continue;
          using(var reader=new StreamReader(item.Open())){
            var text=reader.ReadToEnd();
            n+=System.Text.RegularExpressions.Regex.Matches(text,"\""+(sample?"yaw":"view")+"\"\\s*:\\s*37\\s*[,}]").Count;
            if(!text.Contains("\"locked\": true")||!text.Contains("\"lightsLocked\": true"))
              throw new InvalidDataException("Missing lock flags in "+name);
          }
        }
      }
      if(n!=count||png!=count)throw new InvalidDataException(name+" expected "+count+" locked views, got "+n+" / "+png);
      File.Copy(file,Path.Combine(Path.GetDirectoryName(file),name+".zip"),true);
      Console.WriteLine("OK "+name+" "+count+" compositions at 37 degrees");
    }
    async Task GuardCheck(bool sample){
      string name=sample?"AMBRE":"GLB",scope=sample?"#center":".lsMesh";
      string setup="const box=document.querySelector('"+scope+"'),q=s=>box.querySelector(s),cam=q('[data-protect=locked]'),lights=q('[data-protect=lightsLocked]'),dial=q('.dsPower'),guide=q('.dsGuides'),pair=q('.dsPair');";
      Func<string,string> test=expr=>"(()=>{"+setup+"return "+expr+"})()";
      string archive=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"check.zip");
      if(!sample){
        await CheckUI("assistant relative camera from 37","$('adText').value='往左转15度';$('adQuery').requestSubmit()",test("box.dataset.view==='22'&&!$('adDecision').hidden"));
        await CheckUI("assistant continues from 22","$('adText').value='再往左转5度';$('adQuery').requestSubmit()",test("box.dataset.view==='17'"));
        await CheckUI("assistant explicit angle and readable label","$('adText').value='右斜30度，瓶标要清楚';$('adQuery').requestSubmit()",test("box.dataset.view==='30'"));
        await CheckUI("cancel angle changes","$('adCancel').click()",test("box.dataset.view==='37'&&$('adDecision').hidden"));
      }
      await CheckUI(name+" disable guides",setup+"window.qaFrame=+pair.dataset.draw;guide.click()",
        test("guide.getAttribute('aria-pressed')==='false'&&+pair.dataset.draw>window.qaFrame"));
      await CheckUI(name+" protect framing and lights",setup+"guide.click();cam.click();lights.click()",
        test("cam.getAttribute('aria-pressed')==='true'&&lights.getAttribute('aria-pressed')==='true'&&dial.disabled&&+dial.value===37&&q('.dsFlip').disabled"));
      await CheckUI(name+" locked keyboard",setup+"q('[data-pin=\"3\"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));q('.dsFlip').click()",
        test("dial.disabled&&+dial.value===37&&guide.getAttribute('aria-pressed')==='true'"));
      await Task.Delay(2100);
      await Preview(sample?"locked-sample":"locked-glb");
      if(sample){
        await CheckWrite(archive,"$('pack').click();$('packSize').value='1200';$('packSize').onchange();$('packAA').value='1';$('ok').click()");
        VerifyLockedShots(archive,"locked-ambre-set",true,4);
      }else{
        await CheckUI("locked assistant rejects reframe and power",setup+"window.qaLockedPower=q('[data-m=power]').value;$('adText').value='主光改到70度，侧拍60度';$('adQuery').requestSubmit()",
          test("box.dataset.view==='37'&&q('[data-m=power]').value===window.qaLockedPower&&$('adDecision').hidden&&$('adMessages').textContent.includes('机位已锁定')"));
        await CheckUI("locked thumbnails ready","",PlansReady,30000);
        await CheckWrite(archive,setup+"q('[data-m=size]').value='960';q('[data-m=size]').onchange();q('[data-m=set]').click()");
        VerifyLockedShots(archive,"locked-mesh-set",false,4);
        await CheckUI("locked proof center","$('adResults').click()","$('resultRoom')?.dataset.ready==='1'&&$('rrNote').textContent.includes('机位已锁定')",45000);
        await CheckWrite(archive,"document.querySelector('[data-rr-format=vertical]').click();document.querySelector('[data-rr-format=portrait]').click();$('rrZIP').click()");
        VerifyLockedShots(archive,"locked-results",false,3);
        await CheckUI("close locked results","$('rrBack').click();document.querySelector('.lsMesh [data-m=size]').value='1920';document.querySelector('.lsMesh [data-m=size]').onchange()","!$('resultRoom')?.open");
      }
      await CheckUI(name+" independent lamp lock",setup+"cam.click();q('[data-pin=\"0\"]').click();q('[data-lamp-axis=\"2\"]').click()",
        test("cam.getAttribute('aria-pressed')==='false'&&lights.getAttribute('aria-pressed')==='true'&&dial.disabled&&+dial.max==="+(sample?"90":"85")));
      await CheckUI(name+" lamp inclination live",setup+"lights.click();window.qaElev=+dial.value;dial.value=26;dial.oninput()",
        test("!dial.disabled&&q('[data-lamp-axis=\"2\"] span').textContent==='26°'"));
      await Task.Delay(1800);
      await Preview(sample?"lamp-sample":"lamp-glb");
      await CheckUI(name+" restore rig",setup+"dial.value=window.qaElev;dial.oninput();q('[data-lamp-axis=\"0\"]').click();q('[data-pin=\"3\"]').click()",
        test("!dial.disabled&&+dial.value===37&&!q('.dsFlip').disabled"));
    }

    async Task ReviewCheck(bool sample){
      // Reuse the existing small AMBRE shot and the reconstructed GLB at 37 degrees.
      string name=sample?"AMBRE":"GLB",scope=sample?"#center":".lsMesh";
      string setup="const meter=document.querySelector('"+scope+" .xgMeter'),goal=meter.querySelector('.xgGoal'),"+
        "review=meter.querySelector('button.xgReview'),dialog=$('xgReview'),item=k=>dialog?.querySelector('button.rvItem[data-id='+k+']');"+
        "const pose=()=>JSON.stringify([...document.querySelectorAll('"+(sample?"#inspector [data-field^=\"camera.\"] input[type=number],#left [data-power]":".lsMesh input[data-m]")+"')].map(e=>e.value??e.textContent));";
      Func<string,string> test=expr=>"(()=>{"+setup+"return "+expr+"})()";
      const string ready="dialog?.open&&dialog.dataset.status==='ready'";
      const string intact="pose()===window.qaReviewPose";
      const string imageCheck="const c=document.createElement('canvas');c.width=60;c.height=45;const g=c.getContext('2d',{willReadFrequently:true});"+
        "function pixels(v){g.clearRect(0,0,60,45);g.drawImage(v,0,0,60,45);return g.getImageData(0,0,60,45).data}"+
        "function painted(d){let lo=765,hi=0;for(let i=0;i<d.length;i+=4){if(!d[i+3])continue;const v=d[i]+d[i+1]+d[i+2];lo=Math.min(lo,v);hi=Math.max(hi,v)}return hi-lo>50}";
      await CheckUI(name+" review available","",test("meter.dataset.status==='ready'&&review?.offsetWidth>0&&!review.disabled"),30000);
      await CheckUI(name+" rendered proof and four assessments",setup+"window.qaReviewPose=pose();goal.value='hero';goal.onchange();review.click()",
        test(ready+"&&dialog.querySelectorAll('button.rvItem').length===4&&['glare','label','background','balance'].every(k=>item(k)?.offsetWidth>0&&item(k).textContent.trim())"+
          "&&$('rvSource').width>64&&$('rvPhoto').offsetWidth>64&&"+intact+"&&(()=>{"+imageCheck+"return painted(pixels($('rvSource')))})()"),30000);
      if(!sample){
        await CheckUI("GLB select label details",setup+"item('label').click()","$('rvRegion').offsetWidth>0&&!$('rvRegion').disabled");
        await CheckUI("GLB draw a label region","$('rvRegion').click();const photo=$('rvPhoto'),r=photo.getBoundingClientRect();"+
          "for(const [type,x,y] of [['pointerdown',.43,.44],['pointermove',.57,.6],['pointerup',.57,.6]])"+
          "photo.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:true,pointerId:92,button:0,buttons:type==='pointerup'?0:1,clientX:r.left+x*r.width,clientY:r.top+y*r.height}))",
          test(ready+"&&dialog.querySelector('.rvRegionBox:not([hidden])')?.offsetWidth>8&&!$('rvReset').disabled"));
        await Preview("review-glb-label");
        await CheckUI("GLB return to automatic estimate","$('rvReset').click()",test(ready+"&&!dialog.querySelector('.rvRegionBox:not([hidden])')"));
        await CheckUI("GLB dismiss review without edits","$('rvCancel').click()",test("!dialog?.open&&"+intact));
        return;
      }
      await CheckUI("AMBRE small hero can be reframed",setup+"item('balance').click()","$('rvTry').offsetWidth>0&&!$('rvTry').disabled");
      await CheckUI("AMBRE trial keeps the original camera","$('rvTry').click()",test("dialog?.open&&dialog.dataset.status==='compared'&&!$('rvApply').disabled&&$('rvSlide').offsetWidth>0&&"+intact),40000);
      // Check the actual proof images independently of their CSS clipping.
      await CheckUI("AMBRE distinct proof pixels at matching resolution","",
        "(()=>{const a=$('rvSource'),b=$('rvAfter');if(a.width!==b.width||a.height!==b.height)return false;"+
        imageCheck+"const p=pixels(a),q=pixels(b);return painted(q)&&p.some((v,i)=>i%4!==3&&Math.abs(v-q[i])>20)})()");
      const string slide="const slider=$('rvSlide'),move=n=>{slider.value=n;slider.dispatchEvent(new Event('input',{bubbles:true}))};";
      await CheckUI("AMBRE proof slider moves the divider",slide+"move(25);window.qaClip=getComputedStyle($('rvAfter')).clipPath;move(75)",
        test("getComputedStyle($('rvAfter')).clipPath!==window.qaClip&&"+intact));
      await Preview("review-ambre-comparison");
      await CheckUI("AMBRE apply improved composition once","$('rvApply').click()",
        test("!dialog?.open&&parseInt($('percentage').textContent)>50&&!$('undo').disabled&&meter.dataset.status==='ready'"),30000);
      await CheckUI("AMBRE one undo restores pre-review pose","$('undo').click()",
        test(intact+"&&meter.dataset.status==='ready'&&$('status').textContent==='实时预览'"),30000);
      await CheckUI("AMBRE return to balanced advice",setup+"goal.value='balanced';goal.onchange()",test("goal.value==='balanced'"));
    }
    async Task InsightCheck(bool sample){
      string name=sample?"AMBRE":"GLB",scope=sample?"#center":".lsMesh";
      string setup="const box=document.querySelector('"+scope+"'),meter=box.querySelector('.xgMeter'),m=s=>meter.querySelector(s),goal=m('.xgGoal'),proof=box.querySelector('.xgProof'),camera="+
        (sample?"+document.querySelector('#inspector [data-field=\"camera.yaw\"] input').value;":"+box.dataset.view;");
      Func<string,string> test=expr=>"(()=>{"+setup+"return "+expr+"})()";
      await CheckUI(name+" live advice after 37 degrees","",test("meter.dataset.status==='ready'&&meter.offsetHeight>0&&meter.querySelectorAll('[data-xg-tab]').length===3&&camera===37"),30000);
      await CheckUI(name+" hero angle advice",setup+"goal.value='hero';goal.onchange();m('[data-xg-tab=\"1\"]').click()",test("meter.dataset.category==='angle'&&!m('.xgTry').hidden&&m('.xgCopy').textContent.includes('37')"));
      await CheckUI(name+" non-destructive preview",setup+"m('.xgTry').click()",test("meter.dataset.trial==='ready'&&proof&&proof.width>32&&camera===37"),30000);
      await Preview(sample?"advisor-sample":"advisor-glb");
      await CheckUI(name+" cancel leaves original intact",setup+"m('.xgReject').click()",test("!proof&&camera===37&&!m('.xgTry').hidden"));
      await CheckUI(name+" second preview",setup+"m('.xgTry').click()",test("meter.dataset.trial==='ready'&&proof&&camera===37"),30000);
      await CheckUI(name+" apply angle once",setup+"m('.xgKeep').click()",test("meter.dataset.status==='ready'&&camera===0&&!proof"),30000);
      await CheckUI(name+" undo angle",sample?"$('undo').click()":"$('adUndo').click()",test("meter.dataset.status==='ready'&&camera===37&&!proof"),30000);
      if(!sample)await ReviewCheck(false);
      await CheckUI(name+" pause live advice",setup+"goal.value='balanced';goal.onchange();m('.xgToggle').click()",test("meter.dataset.status==='paused'&&camera===37"));
      await CheckUI(name+" resume live advice",setup+"m('.xgToggle').click()",test("meter.dataset.status==='ready'&&camera===37"),30000);
    }
    async Task BearingCheck(bool sample){
      string name=sample?"AMBRE":"GLB",scope=sample?"#center":".lsMesh";
      var rig="const pair=document.querySelector('"+scope+" .dsPair'),q=s=>pair.querySelector(s),p=q('[data-pin=\"3\"]'),range=q('.dsPower'),stops=q('.dsStops');";
      var angle=sample?"+document.querySelector('#inspector [data-field=\"camera.yaw\"] input').value":"+document.querySelector('.lsMesh [data-m=view]').value";
      var ready=sample?"$('status').textContent==='实时预览'&&$('compositionAlert').hidden":"true";
      Func<string,string> state=expr=>"(()=>{"+rig+"const a="+angle+";return !stops.hidden&&"+ready+"&&"+expr+"})()";
      await CheckUI(name+" select camera",rig+"p.click()",state("range.min==='-180'&&range.max==='180'"));
      await CheckUI(name+" front position",rig+"stops.firstElementChild.click()",state("a===0&&+range.value===0"));
      await Task.Delay(260);
      await CheckUI(name+" continuous drag",rig+
        "window.qaCameraX=p.getBoundingClientRect().x;const w=q('.dsWorld').clientWidth;for(const [type,r] of [['pointerdown',0],['pointermove',.1],['pointerup',.1]])p.dispatchEvent(new PointerEvent(type,{pointerId:87,button:0,bubbles:true,clientX:100+w*r,clientY:152}));p.dispatchEvent(new MouseEvent('click',{detail:1,bubbles:true}))",
        state("a>0&&a<60&&p.getBoundingClientRect().x>window.qaCameraX+4"));
      await CheckUI(name+" precise bearing",rig+"range.value='37';range.oninput()",state("a===37&&q('.dsName').textContent.includes('右37°')"));
      await Preview(sample?"angle-37":"angle-37-glb");
      if(!sample){
        string folder=AppDomain.CurrentDomain.BaseDirectory;
        string path=Path.Combine(folder,"check.png");
        await CheckWrite(path,"document.querySelector('.lsMesh [data-m=png]').click()");
        File.Copy(path,Path.Combine(folder,"angle-37-output.png"),true);
        await CheckUI("GLB keeps 37 degrees after export","",state("a===37&&+range.value===37"));
      }
      await GuardCheck(sample);
      await InsightCheck(sample);
      await CheckUI(name+" mirrored side",rig+"q('.dsFlip').click()",state("a===-37&&+range.value===-37&&p.getBoundingClientRect().x<window.qaCameraX"));
      await CheckUI(name+" one-degree nudge",rig+"p.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}))",state("a===-38&&+range.value===-38"));
      await CheckUI(name+" left 60 preset",rig+"q('[data-bearing=\"60\"]').click()",state("a===-60&&+range.value===-60"));
      await CheckUI(name+" switch to zoom",rig+"q('.dsMetric').click()",state("a===-60&&+range.min>0&&q('.dsMetric').textContent==='缩放'"));
      await CheckUI(name+" right diagonal preset","document.querySelector('"+(sample?"#inspector .anglePresets":".lsMesh .mxViews")+" [data-view=\"45\"]').click()",state("a===45"));
      await CheckUI(name+" right 30 preset",rig+"q('[data-bearing=\"30\"]').click()",state("a===30&&+range.value===30"));
      if(!sample)await CheckUI("restore GLB camera",rig+"stops.firstElementChild.click()",state("a===0&&+range.value===0"));
    }
    async Task DualCheck(bool sample){
      string name=sample?"AMBRE":"GLB",scope=sample?"#center":".lsMesh";
      string pair="document.querySelector('"+scope+" .dsPair')";
      string setup="const pair="+pair+",q=s=>pair?.querySelector(s),set=q('.dsWorld canvas'),photo=q('"+(sample?"#mainView":".mxMat canvas")+"');";
      string check="(()=>{"+setup+
        "if(pair?.dataset.view!=='dual'||pair.dataset.enter!=='done'||!(+pair.dataset.draw>0)||pair.dataset.failure||!set||!photo)return false;"+
        "const b=pair.getBoundingClientRect(),a=set.getBoundingClientRect(),c=photo.getBoundingClientRect();"+
        "return [a,c].every(r=>r.width>45&&r.height>45&&r.left>=b.left-2&&r.right<=b.right+2&&r.right<=innerWidth+2)&&a.right<=c.left+2"+
        "&&pair.querySelectorAll('.dsSet [data-pin]').length===4&&[...pair.querySelectorAll('.dsSet [data-pin]')].every(p=>p.offsetWidth>0)})()";
      await CheckUI(name+" dual layout","",check,35000);
      // Downsample both actual drawing buffers. A blank WebGL context or an unpainted
      // camera canvas must not pass merely because its CSS box has the expected size.
      string painted="(()=>{"+setup+"const c=document.createElement('canvas');c.width=48;c.height=36;const g=c.getContext('2d',{willReadFrequently:true});"+
        "return [set,photo].every(v=>{g.clearRect(0,0,48,36);g.drawImage(v,0,0,48,36);const d=g.getImageData(0,0,48,36).data;"+
        "let lo=765,hi=0;for(let i=0;i<d.length;i+=4){const k=d[i]+d[i+1]+d[i+2];lo=Math.min(lo,k);hi=Math.max(hi,k)}return hi-lo>50})})()";
      await Preview(sample?"dual-sample":"dual-mesh");
      Console.WriteLine("Viewport pixels "+await core.ExecuteScriptAsync("(()=>{"+setup+"return [set,photo].map(v=>{const c=document.createElement('canvas');c.width=48;c.height=36;const g=c.getContext('2d');g.drawImage(v,0,0,48,36);const d=Array.from(g.getImageData(0,0,48,36).data).filter((x,i)=>i%4!==3);return [v.width,v.height,Math.min(...d),Math.max(...d),v.getContext('webgl2')?.getError()]})})()"));
      await CheckUI(name+" real set and camera pixels","",painted,7500);
      if(!sample&&await Probe(setup+"return q('.dsReplay').offsetWidth>0")){
        await CheckUI("replay entrance",setup+"q('.dsReplay').click()",pair+".dataset.enter==='playing'");
        if(Environment.GetEnvironmentVariable("LIGHTSTAGE_TEST_FRAMES")=="1"){
          var clock=Stopwatch.StartNew();
          string frames=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"entry-frames");
          Directory.CreateDirectory(frames);
          for(int i=0;i<36&&clock.ElapsedMilliseconds<2270;i++){
            string nameFrame=clock.ElapsedMilliseconds.ToString("D5")+".png";
            using(var f=File.Create(Path.Combine(frames,nameFrame)))await core.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,f);
            await Task.Delay(34);
          }
        }
        await CheckUI("complete entrance","",check);
      }
      await CheckUI(name+" resize split",setup+"q('.dsDivider').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}))",
        pair+".querySelector('.dsDivider').getAttribute('aria-valuenow')==='50'");
      await CheckUI(name+" restore split",setup+"q('.dsDivider').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))",check+"&&"+pair+".querySelector('.dsDivider').getAttribute('aria-valuenow')==='52'");
      foreach(string mode in new[]{"set","camera","dual"}){
        string selector="document.querySelector('"+scope+" [data-ds-view="+mode+"]')";
        await CheckUI(name+" switch "+mode,selector+".click()",
          mode=="dual"?check:pair+".dataset.view==='"+mode+"'&&"+selector+".getAttribute('aria-pressed')==='true'&&"+pair+".querySelector('"+(mode=="set"?".dsWorld":".dsCamera")+"').offsetWidth>0");
        if(mode=="set")await Preview(sample?"ambre-set":"studio-set");
      }
      string boundary="const target="+(sample?"q('#frame')":"photo")+";"+
        "function pan(t,x,y){target.dispatchEvent(new PointerEvent(t,{pointerId:94,bubbles:true,button:2,buttons:2,clientX:x,clientY:y}))}"+
        "function wheel(y){target.dispatchEvent(new WheelEvent('wheel',{deltaY:y,bubbles:true,cancelable:true}))}";
      string zoom=sample?"parseInt($('percentage').textContent)":"+document.querySelector('.lsMesh [data-m=zoom]').value";
      string trigger=sample?"$('fit')":"document.querySelector('.lsMesh .dsFit')";
      await CheckUI(name+" oversized pan protected",setup+boundary+
        "pan('pointerdown',4,9);pan('pointermove',5000,5000);pan('pointermove',4990,4990);pan('pointerup',4990,4990)",
        pair+".classList.contains('dsConstrained')");
      await Preview(sample?"safe-pan-sample":"safe-pan");
      await CheckUI(name+" guard on zoom",setup+boundary+"for(let i=0;i<9;i++)wheel(-900);window.qaStopsAt="+zoom,
        "window.qaStopsAt>100&&window.qaStopsAt<="+(sample?"160":"115")+"&&"+pair+".classList.contains('dsConstrained')");
      await CheckUI(name+" reverse zoom responds immediately",setup+boundary+"wheel(100)",zoom+"<window.qaStopsAt");
      await CheckUI(name+" keyboard recenter",setup+"photo.dispatchEvent(new KeyboardEvent('keydown',{key:'c',code:'KeyC',bubbles:true,cancelable:true}))",
        sample?"$('fit').offsetWidth>0&&Math.abs("+zoom+"-100)<12":zoom+"===100");
      await CheckUI(name+" fit button",setup+boundary+"wheel(100);"+trigger+".click()",zoom+"==="+(sample?"parseInt(document.querySelector('[data-field$=zoom] input').value)":"100"));
      await CheckUI(name+" high orbit keeps controls clear",setup+
        "window.qaDraw=+pair.dataset.draw;for(let i=0;i<7;i++)set.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',shiftKey:true,bubbles:true}))",
        "(()=>{"+setup+"if(+pair.dataset.draw===window.qaDraw)return false;const rects=[...pair.querySelectorAll('.dsPin')].map(p=>p.getBoundingClientRect());return rects.every((p,i)=>rects.every((b,j)=>i===j||Math.hypot(p.x-b.x,p.y-b.y)>=25))})()");
      await Preview(sample?"high-orbit-sample":"high-orbit");
      await CheckUI(name+" restore set",setup+"q('.dsHome').click()",check);
      await BearingCheck(sample);
      if(sample)return;
      string read="const read=key=>+document.querySelector('.lsMesh [data-m='+key+']').value;";
      const string macro="document.querySelector('.lsMesh [data-m=closeup]')";
      await CheckUI("enter deliberate close-up",macro+".click()",zoom+"===155&&"+macro+".getAttribute('aria-pressed')==='true'");
      await CheckUI("return from close-up",macro+".click()",zoom+"===100&&"+macro+".getAttribute('aria-pressed')==='false'");
      await CheckUI("recenter clears close-up",macro+".click();"+trigger+".click()",zoom+"===100&&"+macro+".getAttribute('aria-pressed')==='false'");
      string keyEvent=".dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))";
      string pin=pair+".querySelectorAll('[data-pin]')[1]";
      await CheckUI("set pin moves fill only",read+"window.qaFillAz=read('fillAngle');window.qaKeyAz=read('light');"+pin+keyEvent,
        "(()=>{"+read+"return read('fillAngle')===window.qaFillAz+3&&read('light')===window.qaKeyAz})()");
      await CheckUI("set pin restore",pin+keyEvent.Replace("ArrowRight","ArrowLeft"),"(()=>{"+read+"return read('fillAngle')===window.qaFillAz})()");
      await CheckUI("three-lamp top view","document.querySelector('.lsMesh [data-m=aim]').click()",
        "document.querySelector('.lsMesh .mxAim').offsetWidth>0&&document.querySelectorAll('.lsMesh .mxAim [data-dial]').length===3");
      const string separate="document.querySelector('.lsMesh .mxRail .mxAim').getBoundingClientRect().right<document.querySelector('.lsMesh .dsPair').getBoundingClientRect().left";
      await CheckUI("lighting diagram clear of both canvases","",separate);
      await Preview("map-smart");
      string dial="document.querySelector('.lsMesh [data-dial=rimAngle]')";
      await CheckUI("dial changes rim",read+"window.qaRimAz=read('rimAngle');"+dial+keyEvent,
        "(()=>{"+read+"return read('rimAngle')===window.qaRimAz+1&&+"+dial+".getAttribute('aria-valuenow')===read('rimAngle')&&read('fillAngle')===window.qaFillAz})()");
      await CheckUI("dial restore",dial+keyEvent.Replace("ArrowRight","ArrowLeft")+";document.querySelector('.lsMesh [data-m=aim]').click()",
        "(()=>{"+read+"return read('rimAngle')===window.qaRimAz&&document.querySelector('.lsMesh .mxAim').hidden})()");
    }

    async Task InlineCheck(){
      const string fill="+document.querySelector('.lsMesh [data-m=fill]').value";
      const string key="+document.querySelector('.lsMesh [data-m=light]').value";
      const string live="!$('coachRoom').open&&document.querySelector('.adSmart')?.dataset.preview==='1'";
      const string restored="document.querySelector('.adSmart')?.dataset.preview==='0'&&"+fill+"===window.qaBeforeFill&&"+key+"===window.qaBeforeKey";
      await CheckUI("inline assistant previews lighting","window.qaBeforeFill="+fill+";window.qaBeforeKey="+key+";$('adText').value='把主灯移到左边，补光亮一点';$('adQuery').requestSubmit()",
        live+"&&"+fill+"===window.qaBeforeFill+12&&"+key+"<0&&$('adMessages').textContent.includes('把主灯移到左边')");
      await Preview("dual-assistant");
      await CheckUI("cancel inline suggestion","$('adCancel').click()",restored);
      await CheckUI("second inline suggestion","$('adText').value='补光亮一点';$('adQuery').requestSubmit()",live+"&&"+fill+"===window.qaBeforeFill+12");
      await CheckUI("accept inline suggestion","$('adAccept').click()","document.querySelector('.adSmart').dataset.preview==='0'&&!$('adUndo').disabled&&"+PlansReady,40000);
      await CheckUI("undo inline suggestion","$('adUndo').click()",restored+"&&$('adUndo').disabled&&"+PlansReady,40000);
    }

    async Task CoachCheck(string folder){
      await CheckUI("model recommendations","",PlansReady+"&&$('meshRoom').dataset.mode==='smart'",45000);
      if(!await Probe("const cs=[...document.querySelectorAll('#adThumbs canvas')];return cs.length===5&&cs.every(c=>Math.min(c.width,c.height)>32)&&new Set(cs.map(c=>c.toDataURL())).size===5"))
        throw new InvalidDataException("Expected five distinct rendered previews.");
      await DualCheck(false);
      await Preview("coach-workspace");
      await InlineCheck();
      await CheckUI("product kind is visible","", "$('adKind')?.offsetWidth>40&&!!$('adKind').dataset.kind&&$('adModel').title.length>3");
      await CheckUI("correct by chat and regenerate plans","window.kindStart=document.querySelector('.lsMesh').dataset.view;$('adText').value='这是精华液';$('adQuery').requestSubmit()",
        PlansReady+"&&$('adKind').dataset.kind==='skincare'&&$('adThumbs').firstElementChild.dataset.style==='ice'&&document.querySelector('.lsMesh').dataset.view===window.kindStart&&$('adDecision').hidden",40000);
      await CheckUI("explain current product", "$('adText').value='为什么推荐这个风格';$('adQuery').requestSubmit()",
        "$('adMessages').lastElementChild.textContent.includes('护肤品')&&$('adMessages').lastElementChild.textContent.includes('冰川冷调')");
      await CheckUI("use product recommendation with live draft","$('adFirst').click()",
        "!$('adDecision').hidden&&document.querySelector('.lsMesh').dataset.look==='ice'&&$('adKind').disabled");
      await CheckUI("refine draft while retaining angle","window.kindAngle=document.querySelector('.lsMesh').dataset.view;window.kindFill=+document.querySelector('.lsMesh [data-m=fill]').value;$('adText').value='机位不动，补光弱一点';$('adQuery').requestSubmit()",
        "document.querySelector('.lsMesh').dataset.view===window.kindAngle&&+document.querySelector('.lsMesh [data-m=fill]').value===window.kindFill-12");
      await CheckUI("discard whole product draft","$('adCancel').click()","$('adDecision').hidden&&!$('adKind').disabled&&document.querySelector('.lsMesh').dataset.view===window.kindStart");
      await CheckUI("open product plan assistant","$('adPlan').click()",ChoicesReady,40000);
      await CheckUI("semantic product fallback and manual correction","","$('caKind').value==='skincare'&&$('caSource').textContent==='用户指定'");
      await CheckUI("category changes lighting and composition","window.kindImage=$('caPreview').toDataURL();window.oldLight=$('caLight').textContent;window.oldAngle=$('caAngles').textContent;$('caKind').value='drink';$('caKind').onchange()",
        ChoicesReady+"&&$('caPreview').toDataURL()!==window.kindImage&&$('caStyle').textContent==='深海秘境'&&$('caLight').textContent!==window.oldLight&&$('caAngles').textContent!==window.oldAngle",40000);
      await CheckUI("mixed category negative style and copy space","$('caInput').value='不是饮料，是精华液，不要黑金，冷调海报，左边留字';$('caBrief').requestSubmit()",
        "$('coachRoom').dataset.preview==='ready'&&$('caChoices').dataset.ready==='1'&&$('caKind').dataset.kind==='skincare'&&$('caStyle').textContent==='冰川冷调'&&$('caAngles').textContent.includes('左侧留白')&&!document.querySelector('#caChoices [data-style=gold]')",40000);
      await CheckUI("reduce only fill on the chosen proof","window.lampNumbers=()=>Array.from($('caLight').textContent.matchAll(/([0-9]+)%/g),m=>Number(m[1]));window.stageLamps=lampNumbers();window.stageFrame=$('caAngles').textContent;$('caInput').value='机位不动，补光弱一点';$('caBrief').requestSubmit()",
        "$('coachRoom').dataset.preview==='ready'&&$('caChoices').dataset.ready==='1'&&$('caAngles').textContent===window.stageFrame&&lampNumbers()[0]===stageLamps[0]&&lampNumbers()[1]===stageLamps[1]-12&&lampNumbers()[2]===stageLamps[2]",40000);
      await Preview("subject-dialog");
      await CheckUI("reset brief keeps product","$('caForget').click()",ChoicesReady+"&&$('caKind').dataset.kind==='skincare'&&$('caChoices').children.length===5",40000);
      await CheckUI("product brief","$('caInput').value='冰川冷调，9:16 海报，正面拍清楚瓶标';$('caBrief').requestSubmit()",
        ChoicesReady+"&&$('caProduct').textContent.includes('当前商品')&&$('caStyle').textContent==='冰川冷调'",40000);
      await CheckUI("retain brief and brighten",
        "window.qaPower=Number($('caLight').textContent.match(/主光\\s*([0-9]+)/)[1]);$('caInput').value='亮一点';$('caBrief').requestSubmit()",
        ChoicesReady+"&&$('caStyle').textContent==='冰川冷调'&&$('caAngles').textContent.includes('9:16')&&Number($('caLight').textContent.match(/主光\\s*([0-9]+)/)[1])>window.qaPower&&document.querySelector('.lsMesh').dataset.look==='porcelain'",40000);
      await Preview("coach-plans");
      await CheckCompactCoach("model");
      await CheckUI("apply recommendation","$('caApply').click()","!$('coachRoom').open&&"+IceCamera+"&&"+PlansReady,40000);
      await CheckUI("professional mode","$('adPro').click()","$('meshRoom').dataset.mode==='pro'&&document.querySelector('.mxPanel').offsetWidth>0");
      await Preview("ice-dual");
      await CheckUI("lighting guide","document.querySelector('.lsMesh [data-m=aim]').click()","!document.querySelector('.lsMesh .mxAim').hidden");
      await Preview("coach-pro");
      await CheckUI("hide lighting guide","document.querySelector('.lsMesh [data-m=aim]').click()","document.querySelector('.lsMesh .mxAim').hidden");
      await CheckUI("mesh plate editor","$('adBackdrop').click()",PlateReady+"&&$('bgCurrent').textContent.includes('冰川')",30000);
      await CheckUI("mesh styled plate","window.qaSubject=$('bgProof').toDataURL();document.querySelector('[data-plate=dawn]').click()",PlateReady+"&&$('bgProof').toDataURL()!==window.qaSubject",30000);
      await CheckUI("mesh slider adjustment","window.qaPlain=$('bgProof').toDataURL();for(const [id,v] of [['zoom',117],['x',32],['blur',4],['light',87]]){const c=$('bg_'+id);c.value=v;c.dispatchEvent(new Event('input'))}",PlateReady+"&&$('bgProof').toDataURL()!==window.qaPlain",30000);
      await Preview("plate-mesh");
      await CheckUI("review initial plate","$('bgCheck').click()","$('bgEditor').dataset.ready==='1'&&$('bgOk').disabled&&$('bgProof').toDataURL()===window.qaSubject");
      await CheckUI("return to draft","$('bgCheck').click()",PlateReady);
      await CheckUI("solid white plate","document.querySelector('[data-plate=solid]').click()",PlateReady+"&&$('bgProof').getContext('2d').getImageData(3,3,1,1).data[0]>=250");
      await CheckUI("cancel backdrop","$('bgCancel').click()","!$('bgEditor')&&"+IceCamera);
      await CheckUI("cancel preserved image","$('adBackdrop').click()",PlateReady+"&&$('bgProof').toDataURL()===window.qaSubject");
      await CheckUI("import PNG plate","const c=document.createElement('canvas');c.width=210;c.height=310;const g=c.getContext('2d');g.fillStyle='#168b62';g.fillRect(0,0,210,310);g.fillStyle='#2e3857';g.fillRect(0,155,210,155);c.toBlob(blob=>{const d=new DataTransfer();d.items.add(new File([blob],'test.png',{type:'image/png'}));$('bgFile').files=d.files;$('bgFile').dispatchEvent(new Event('change'))})",
        PlateReady+"&&$('bgCurrent').textContent==='本地图片'&&Math.abs($('bgProof').getContext('2d').getImageData(2,2,1,1).data[1]-139)<4",30000);
      await CheckUI("commit local plate","window.qaCustom=$('bgProof').toDataURL();$('bgOk').click()","!$('bgEditor')&&"+IceCamera+"&&"+PlansReady,40000);
      await CheckUI("save local project","$('adSave').click()","$('lsProjectSave')?.open");
      await CheckUI("snapshot committed","$('lsProjectName').value='SOIR QA';$('lsProjectConfirm').click()","!$('lsProjectSave')?.open",30000);
      await CheckUI("undo local backdrop","$('adUndo').click()",IceCamera+"&&"+PlansReady,40000);
      await CheckUI("proof center","$('adResults').click()","$('resultRoom')?.dataset.ready==='1'&&$('rrBeforeTag').textContent==='原图'&&$('rrBefore').naturalWidth>0&&$('rrAfter').naturalWidth>0",45000);
      await CheckUI("review delivery proof","window.rvOldURL=$('rrAfter').src;$('rrReview').click()","$('xgReview')?.dataset.status==='ready'&&$('rvApply').textContent==='用于此图'&&$('rvContext').textContent.includes('成片中心')",30000);
      await CheckUI("keep delivery selection","$('rvCancel').click()","!$('xgReview')&&$('resultRoom').open&&$('rrAfter').src===window.rvOldURL&&!$('rrReview').disabled&&$('rrReviewUndo').hidden");
      await PickFromResults();
      await CheckUI("split original and final","$('rrSplit').value='32';$('rrSplit').dispatchEvent(new Event('input'))","$('rrSheet').style.getPropertyValue('--splitAt')==='32%'&&!$('rrSheet').hidden");
      await Preview("coach-outputs");
      await CheckUI("compare six previews","$('rrCompare').click()","!$('rrGrid').hidden&&document.querySelectorAll('#rrGrid img').length===6&&[...$('rrGrid').querySelectorAll('img')].every(i=>i.naturalWidth>0)");
      await Preview("coach-compare");
      await CheckUI("queue two aspect ratios","$('rrSolo').click();$('rrSize').value='960';$('rrSize').onchange();document.querySelector('[data-rr-format=hero]').click()","$('rrTotal').textContent==='2 张'&&$('rrDims').textContent.includes('540 × 960')");
      string archive=Path.Combine(folder,"check.zip");
      await CheckWrite(archive,"$('rrZIP').click()");
      await CheckUI("queue saved","","$('rrInfo').textContent.includes('已保存')&&$('resultRoom').dataset.busy==='0'");
      using(var zip=System.IO.Compression.ZipFile.OpenRead(archive)){
        var manifest=zip.GetEntry("shots.json");
        if(manifest==null||zip.Entries.Count!=3)throw new InvalidDataException("Incomplete result archive");
        using(var reader=new StreamReader(manifest.Open())){
          if(!reader.ReadToEnd().Contains("LightStage.Results/1"))throw new InvalidDataException("Missing results schema");
        }
        bool square=false,portrait=false;
        foreach(var entry in zip.Entries)if(entry.Name.EndsWith(".png")){
          using(var stream=entry.Open())using(var bytes=new MemoryStream()){
            stream.CopyTo(bytes);bytes.Position=0;
            using(var image=Image.FromStream(bytes)){
              if(image.RawFormat.Guid!=System.Drawing.Imaging.ImageFormat.Png.Guid)throw new InvalidDataException("Not a PNG");
              square|=image.Width==960&&image.Height==960;
              portrait|=image.Width==540&&image.Height==960;
            }
          }
        }
        if(!square||!portrait)throw new InvalidDataException("Wrong result dimensions");
      }
      File.Copy(archive,Path.Combine(folder,"coach-set.zip"),true);
      await CheckUI("close proofs","$('rrBack').click()","!$('resultRoom')?.open&&"+IceCamera);
      await CheckUI("undo recommendation","$('adUndo').click()","document.querySelector('.lsMesh').dataset.look==='porcelain'&&document.querySelector('.lsMesh [data-m=aspect]').value==='5:6'&&$('adUndo').disabled");
    }

    async Task ReopenProject(){
      await CheckUI("studio home","$('goLobby').click()","$('flow').hidden");
      await CheckUI("saved project library","$('localProjects').click()","$('lsProjectLibrary')?.dataset.ready==='1'&&document.querySelector('[data-project-open]')?.textContent.includes('SOIR QA')");
      await Preview("coach-library");
      await CheckUI("restore saved model and camera","document.querySelector('[data-project-open]').click()",
        "!$('lsProjectLibrary')?.open&&!$('flow').hidden&&$('flowBusy').hidden&&$('meshRoom').dataset.source==='project'&&"+PlansReady+"&&"+IceCamera,45000);
      await CheckUI("restored corrected product kind","","$('adKind').value==='skincare'&&$('adFirst').textContent==='冰川冷调'");
      await CheckUI("reopen plate from project","$('adBackdrop').click()",PlateReady+"&&$('bgCurrent').textContent==='本地图片'&&$('bgProof').toDataURL()===window.qaCustom",30000);
      await CheckUI("dismiss restored plate","$('bgCancel').click()","!$('bgEditor')");
      Console.WriteLine("PASS coach / five GLB plans / proof comparison / two-format ZIP / project round trip");
    }
    async Task Shoot(string folder,string png){
      string photo="$('captureFrame').contentDocument.getElementById('action')";
      await Preview("abc-home");
      await CheckUI("A sample ready","$('launchFlow').click()","$('captureFrame')?.dataset.ready==='1'&&"+photo+".textContent.includes('模拟补拍侧面')");
      await Preview("abc-camera");
      await CheckUI("capture coach","$('flowCoach').click()","$('coachRoom').open&&!$('caGuide').hidden&&$('caStatus').textContent.length>0");
      await CheckUI("resume capture","$('caContinue').click()","!$('coachRoom').open&&!$('captureHost').hidden");
      await CheckUI("A side added",photo+".click()","$('captureFrame').contentDocument.querySelector('#guide.ready')&&"+photo+".textContent.includes('送入建模')");
      await CheckUI("A selected photo passed","","!!$('captureFrame').contentDocument.querySelector('#captureVerdict[data-valid=true]')?.textContent.trim()");
      await CheckWrite(Path.Combine(folder,"check.zip"),"$('captureFrame').contentDocument.getElementById('altAction').click()");
      File.Copy(Path.Combine(folder,"check.zip"),Path.Combine(folder,"a-capture.zip"),true);
      await CheckUI("B handoff",photo+".click()","!$('assembly').hidden&&$('flowBusy').hidden&&$('chooseSide').value==='right'&&$('filmViews').children.length===2");
      Console.WriteLine(await core.ExecuteScriptAsync("document.getElementById('sourceNote').textContent+' '+document.getElementById('gpuState').textContent"));
      await Preview("abc-build");
      // Capture actual DOM transitions. Several stages finish before a screenshot can be taken.
      const string observeStages="const line=$('stageTimeline'),seen=window.qaStages=[];"+
        "window.qaStageObserver=new MutationObserver(()=>{const key=line.querySelector('li[data-phase][aria-current=step]')?.dataset.phase;"+
        "if(key&&key!==seen[seen.length-1])seen.push(key)});"+
        "window.qaStageObserver.observe(line,{subtree:true,attributes:true,attributeFilter:['aria-current']});";
      await CheckUI("C photo-based mesh",observeStages+"$('cpuBuild').click();$('makeModel').click()","$('meshRoom').dataset.source==='silhouette'&&document.querySelector('.lsMesh')?.dataset.ready==='1'&&!$('meshRoom').hidden",45000);
      var stages=await core.ExecuteScriptAsync("window.qaStageObserver.disconnect();window.qaStages.join(',')");
      Console.WriteLine("CPU stages "+stages);
      if(stages!="\"outline,geometry,colour,normals,encode,inspect\"")throw new InvalidDataException("CPU stage order: "+stages);
      await CoachCheck(folder);
      await Preview("abc-mesh");
      await CheckWrite(Path.Combine(folder,"check.glb"),"$('glbOut').click()");
      await CheckWrite(png,"document.querySelector('.lsMesh [data-m=png]').click()");
      File.Copy(png,Path.Combine(folder,"shoot-front.png"),true);
      await CheckWrite(png,"document.querySelector('.lsMesh [data-look=amber]').click();document.querySelector('.lsMesh .mxViews [data-view=\"45\"]').click();const v=document.querySelector('.lsMesh [data-m=view]');v.value='38';v.oninput();const a=document.querySelector('.lsMesh [data-m=aspect]');a.value='9:16';a.onchange();document.querySelector('.lsMesh [data-m=png]').click()");
      File.Copy(png,Path.Combine(folder,"shoot-amber.png"),true);
      using(var img=Image.FromFile(png))if(img.Width!=1080||img.Height!=1920)throw new InvalidDataException("Incorrect mesh size");
      await CheckWrite(Path.Combine(folder,"check.zip"),"document.querySelector('.lsMesh [data-m=set]').click()");
      File.Copy(Path.Combine(folder,"check.zip"),Path.Combine(folder,"product-set.zip"),true);
      await CheckUI("C set retains framing","","document.querySelector('.lsMesh').dataset.view==='38'&&document.querySelector('.lsMesh').dataset.look==='amber'");
      await CheckUI("A preserved","document.querySelector('[data-step=\"0\"]').click()","!$('captureHost').hidden&&"+photo+".textContent.includes('送入建模')");
      await CheckUI("C preserved","document.querySelector('[data-step=\"2\"]').click()","!$('meshRoom').hidden&&document.querySelector('.lsMesh [data-m=aspect]').value==='9:16'");
      await ReopenProject();
      // Feed the actual exported bytes back through the file controls. This
      // also exercises re-opening an independent B result without regeneration.
      string importer="(async()=>{let f=document.getElementById(id),d=new DataTransfer();d.items.add(new File([await (await fetch('/pipeline/qa')).blob()],file));f.files=d.files;f.dispatchEvent(new Event('change'))})()";
      payloads["qa"]=File.ReadAllBytes(Path.Combine(folder,"check.glb"));
      const string observeSkip="window.qaSkip=false;window.qaObserveEntry=new MutationObserver(()=>{const pair=document.querySelector('.lsMesh .dsPair[data-enter=playing]');"+
        "if(pair&&$('meshRoom').dataset.source==='external'){const button=pair.querySelector('.dsEntry button');if(button){window.qaSkip=true;button.click()}}});"+
        "window.qaObserveEntry.observe($('meshRoom'),{subtree:true,attributes:true,attributeFilter:['data-source','data-enter']});";
      await CheckUI("open GLB",observeSkip+"const id='inputGLB',file='test.glb';"+importer,"$('meshRoom').dataset.source==='external'&&$('flowBusy').hidden&&"+PlansReady,45000);
      await CheckUI("skip set entrance or respect reduced motion","","document.querySelector('.lsMesh .dsPair')?.dataset.enter==='done'&&(window.qaSkip||document.documentElement.dataset.motion!=='on'||matchMedia('(prefers-reduced-motion: reduce)').matches)");
      await Probe("window.qaObserveEntry.disconnect();return true");
      await CheckUI("external GLB uses reference, not unrelated capture","$('adResults').click()",
        "$('resultRoom')?.dataset.ready==='1'&&$('rrBeforeTag').textContent==='雾白基准'&&$('rrBefore').naturalWidth>0&&$('rrAfter').naturalWidth>0",45000);
      await Preview("coach-no-original");
      await CheckUI("close reference comparison","$('rrBack').click()","!$('resultRoom')?.open");
      await CheckWrite(png,"document.querySelector('.lsMesh [data-m=aspect]').value='5:6';document.querySelector('.lsMesh [data-m=png]').click()");
      File.Copy(png,Path.Combine(folder,"reopened.png"),true);
      payloads["qa"]=File.ReadAllBytes(Path.Combine(folder,"a-capture.zip"));
      await CheckUI("open A archive","const id='inputZip',file='test.zip';"+importer,"!$('assembly').hidden&&$('flowBusy').hidden&&$('chooseSide').value==='right'");
      payloads["qa"]=new byte[36];
      await CheckUI("reject broken archive","const id='inputZip',file='broken.zip';"+importer,"!$('flowError').hidden&&!$('assembly').hidden&&$('flowBusy').hidden");
      payloads.Remove("qa");
      await CheckUI("return from C","$('goLobby').click()","$('flow').hidden&&!$('lobby').inert");
      Console.WriteLine("PASS A to B to C / capture / mesh / PNG / retain");
    }
    async void RunTest() {
      try {
        string folder=AppDomain.CurrentDomain.BaseDirectory;
        string scene=Path.Combine(folder,"check.json"),png=Path.Combine(folder,"check.png");
        await CheckUI("launch center","","!$('lobby').hidden&&!$('start').hidden&&$('studioMain').hidden");
        if(Environment.GetEnvironmentVariable("LIGHTSTAGE_TEST_TAP_ONLY")=="1"){
          await CheckUI("intro finished","","!$('lsIntro')");
          await RailCheck();
          await CheckUI("enter studio","$('currentProject').click()","document.querySelector('#center .dsPair').dataset.enter==='done'");
          await BearingCheck(true);await CameraClicks();closing=true;Close();return;
        }
        bool coachOnly=Environment.GetEnvironmentVariable("LIGHTSTAGE_TEST_COACH_ONLY")=="1";
        if(coachOnly)await CheckUI("intro finished","","!$('lsIntro')");
        else await MotionTest();
        await RailCheck();
        await CoachDemo();
        await Shoot(folder,png);
        await CheckUI("sample workspace","$('currentProject').click()","$('lobby').hidden&&!$('studioMain').hidden");
        await DualCheck(true);
        await CameraClicks();
        await CheckUI("leave sample workspace","$('backHome').click()","!$('lobby').hidden&&$('studioMain').hidden");
        if(coachOnly){closing=true;Close();return;}
        if(!String.IsNullOrEmpty(Environment.GetEnvironmentVariable("LIGHTSTAGE_TEST_SAMPLE"))){
          await CheckUI("live sample","$('launchB').click()","!$('bShop').hidden&&$('bMask').hidden&&$('bState').textContent.includes('3DGS')");
          await CheckUI("sample resolution","$('bLong').value='960';$('bLong').onchange()","$('bDims').textContent==='800 × 960 px'");
          await Task.Delay(500);
          Console.WriteLine("Viewport "+await core.ExecuteScriptAsync("[innerWidth,innerHeight,devicePixelRatio]"));
          await CheckUI("toolbar alignment","","[...document.querySelectorAll('#bShop .bBar,#bShop .bInfo,#bShop .bHelp')].every(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1)");
          using(var f=File.Create(Path.Combine(folder,"studio-preview.png")))await core.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,f);
          await CheckWrite(png,"$('bPNG').click()");File.Copy(png,Path.Combine(folder,"b-real.png"),true);
          await CheckUI("relight","document.querySelector('[data-lamp=amber]').click()","$('bState').textContent==='光学近似'&&$('b-key').value==='64'");
          await CheckWrite(scene,"$('bSave').click()");File.Copy(scene,Path.Combine(folder,"b-amber.json"),true);
          await CheckWrite(png,"$('bPNG').click()");File.Copy(png,Path.Combine(folder,"b-amber.png"),true);
          await CheckUI("real capture","document.querySelector('[data-real=\"1\"]').click()","$('bState').textContent.includes('3DGS')");
          OpenFile(scene);
          await CheckUI("restore B JSON","","$('bState').textContent==='光学近似'&&$('b-power').value==='135'");
          await CheckWrite(Path.Combine(folder,"check.zip"),"$('bSet').click()");
          File.Copy(Path.Combine(folder,"check.zip"),Path.Combine(folder,"b-set.zip"),true);
          string original=Environment.GetEnvironmentVariable("LIGHTSTAGE_TEST_PRESET");
          if(!String.IsNullOrEmpty(original)){
            OpenFile(original);
            await CheckUI("B left light preset","","$('b-key').value==='-56.5'&&$('bState').textContent==='光学近似'");
            await CheckUI("vertical framing","$('bLong').value='1920';$('bAspect').value='9:16';$('bAspect').onchange()","$('bDims').textContent==='1080 × 1920 px'");
            await CheckWrite(png,"$('bPNG').click()");
            using(var image=Image.FromFile(png)){
              if(image.Width!=1080||image.Height!=1920)throw new InvalidDataException("Wrong sample dimensions");
            }
            File.Copy(png,Path.Combine(folder,"b-portrait.png"),true);
            await CheckWrite(scene,"$('bSave').click()");File.Copy(scene,Path.Combine(folder,"b-portrait.json"),true);
          }
          await CheckUI("leave real sample","$('bExit').click()","$('bShop').hidden&&!$('lobby').hidden");
          Console.WriteLine("PASS B-C live rendering and export");
        }
        await CheckUI("open gallery","document.querySelector('[data-page=prints]').click()","!$('prints').hidden&&$('proofRatio').textContent==='1:1'");
        await CheckUI("select portrait","$('nextPrint').click()","$('proofRatio').textContent==='9:16'");
        await CheckUI("render portrait","$('editPrint').click()",
          "$('lobby').hidden&&!$('studioMain').hidden&&$('mainView').height>0&&$('status').textContent==='实时预览'&&$('ratio').value==='9:16'");
        await CheckWrite(scene,"$('saveTop').click()");
        if(!File.ReadAllText(scene).Contains("lightstage.studio/1"))throw new InvalidDataException("Scene schema missing");

        // Load a different composition first so a failed import cannot pass.
        await CheckUI("switch composition","$('backHome').click();$('previousPrint').click();$('editPrint').click()",
          "$('ratio').value==='1:1'");
        OpenFile(scene);
        await CheckUI("native JSON import","","$('ratio').value==='9:16'&&$('projectName').textContent===LSShowcase.print(1).name");
        await CheckWrite(png,"$('export').click();$('dims').value='1200';$('sample').value='1';$('ok').click()");
        using(var image=Image.FromFile(png)) {
          if(image.RawFormat.Guid!=System.Drawing.Imaging.ImageFormat.Png.Guid||image.Width!=675||image.Height!=1200)
            throw new InvalidDataException("Unexpected PNG image or dimensions");
        }
        await CheckWrite(Path.Combine(folder,"check.zip"),"$('pack').click();$('packSize').value='1200';$('packSize').onchange();$('packAA').value='1';$('ok').click()");
        await CheckUI("return to launch center","$('backHome').click()",
          "!$('lobby').hidden&&!$('prints').hidden&&$('studioMain').hidden&&window.LSDesktop.flush()===true");
        await CheckUI("new project","$('newProject').click();$('projectTitle').value='New Studio';$('ok').click()","$('projectName').textContent==='New Studio'&&$('lobby').hidden");
        await CheckUI("resume project","$('backHome').click();document.querySelector('[data-page=plans]').click();$('resume').click()","$('projectName').textContent==='New Studio'&&$('lobby').hidden");
        Console.WriteLine("PASS LightStage desktop / native JSON round trip / PNG 675x1200 / ZIP / resume");
        closing=true;
        Close();
      } catch(Exception ex){ Fail(ex.ToString()); }
    }
  }
}
#endif
