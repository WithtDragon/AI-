// Standalone, offline Canvas 2D renderer for fast previews.
// Orthographic projection of the same rounded bottle, with layered glass,
// liquid, softbox highlights and a mirrored pass. Not a path tracer.
(function () {
  'use strict';
  const tau = Math.PI * 2, rad = Math.PI / 180;
  const sat = x => Math.min(1, Math.max(0, x));
  const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
  const mul = (v, x) => v.map(c => c * x);
  const rgb = hex => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const white = [255, 255, 255], black = [7, 5, 4];
  const gold = [221, 159, 78], silk = [255, 240, 199];
  let mirror, stamp, stampColor;
  // Reuse the main renderer's silk screen, if bundled. Its alpha is immutable.
  function labelStamp(color) {
    if (!stamp) {
      stamp = document.createElement('canvas');
      window.LSLabel(stamp);
    }
    if (stampColor !== color) {
      const ink = stamp.getContext('2d');
      ink.save();
      ink.globalCompositeOperation = 'source-in';
      ink.fillStyle = color;
      ink.fillRect(0, 0, stamp.width, stamp.height);
      ink.restore();
      stampColor = color;
    }
    return stamp;
  }
  window.drawFallback = function drawFallback(ctx, s, w, h, plate) {
    const env = s.environment, m = s.material, part = s.parts, cam = s.camera;
    const yaw = cam.yaw * rad, c = Math.cos(yaw), d = Math.sin(yaw);
    const p = cam.pitch * rad, cp = Math.cos(p), sp = Math.sin(p);
    const scale = h * .68 * Math.min(1, w / h / .8) * cam.zoom * cam.focal / 70 / 3.55;
    const x0 = (.5 + cam.panX) * w, y0 = (.48 - cam.panY) * h + 1.775 * scale * cp;
    const lights = s.lights.map(l => {
      const a = l.azimuth * rad - yaw, elev = l.elevation * rad;
      return { color: rgb(l.color), x: Math.sin(a), z: Math.cos(a),
        el: Math.sin(elev), size: l.size / 100, power: l.on ? l.power / 100 : 0 };
    });
    const total = lights.reduce((a, l) => a + l.power, 0);
    const dir = lights.reduce((a, l) => a + l.power * l.x, 0) / Math.max(total, .1);
    const tint = lights.reduce((a, l) => a.map((v, i) => v + l.color[i] * l.power), [0, 0, 0]);
    const tone = mix(white, mul(tint, 1 / Math.max(.01, total)), .48);
    const gain = Math.pow(2, s.exposure * .65);
    const lit = Math.min(1.6, .16 + env.brightness * .22 + .43 * Math.sqrt(total));
    const lamp = tone.map(v => v * lit);
    const channel = v => Math.round(255 * sat(v * gain / 255));
    const col = (a, alpha = 1) => 'rgba(' + a.map(channel).join(',') + ',' + sat(alpha) + ')';
    const material = a => a.map((v, i) => v * lamp[i] / 233);
    const liquid = material(rgb(m.liquid)), cap = material(rgb(m.cap));
    const shade = (.21 + .74 * (.11 + .445 * total)) * env.brightness;
    const glow = mul(rgb(env.glow), shade);
    const sky = mul(rgb(env.top), shade);
    const sand = mul(rgb(env.bottom), shade);
    const floor = mul(rgb(env.floor), shade);
    let g = ctx;
    const stops = (gradient, pairs) => {
      for (const [at, color, alpha] of pairs) gradient.addColorStop(sat(at), col(color, alpha));
      return gradient;
    };
    const line = (x, y, u, v, pairs) => stops(g.createLinearGradient(x, y, u, v), pairs);
    const vertical = (y, v, pairs) => line(0, y, 0, v, pairs);
    const horizontal = (x, u, pairs) => line(x, 0, u, 0, pairs);
    function rect(x, y, a, b, style) {
      g.fillStyle = style;
      g.fillRect(x, y, a, b);
    }
    function stroke(path, width, color) {
      g.lineWidth = width; g.strokeStyle = color; g.stroke(path);
    }
    function fill(path, style) {
      g.fillStyle = style; g.fill(path);
    }
    function halo(x, y, rx, ry, color, opacity, slope = 0) {
      g.save(); g.translate(x, y); g.rotate(slope); g.scale(rx, ry);
      const v = stops(g.createRadialGradient(0, 0, 0, 0, 0, 1),
        [[0, color, opacity], [.48, color, opacity * .48], [1, color, 0]]);
      rect(-1, -1, 2, 2, v);
      g.restore();
    }
    function streak(x, half, color, a, y = -4.5, ht = 6) {
      rect(x - half, y, half * 2, ht, horizontal(x - half, x + half, [
        [0, color, 0], [.38, color, a * .77], [.5, color, a], [.61, color, a * .76], [1, color, 0]
      ]));
    }
    // A projected rounded box is a convex polygon expanded by a disk.
    function rounded(points, r) {
      const cross = (a,b,v) => (b[0]-a[0])*(v[1]-a[1]) - (b[1]-a[1])*(v[0]-a[0]);
      points.sort((a,b) => a[0]-b[0] || a[1]-b[1]);
      const half = pts => {
        const q = [];
        for (const pt of pts) {
          while (q.length > 1 && cross(q[q.length-2], q[q.length-1], pt) <= 1e-7) q.pop();
          q.push(pt);
        }
        q.pop(); return q;
      };
      const poly = [...half(points), ...half(points.reverse())];
      const path = new Path2D(), n = poly.length;
      if (!r) {
        for (const point of poly) path.lineTo(...point);
        path.closePath(); return path;
      }
      const angles = poly.map(([x,y], i) => {
        const [u,v] = poly[(i+1)%n];
        return Math.atan2(x-u, v-y);
      });
      for (let i=0;i<n;i++) path.arc(...poly[i], r, angles[(i+n-1)%n], angles[i]);
      path.closePath(); return path;
    }
    function perfume(sn) {
      const xy = (x, y, z) => [x*c-z*d, -y*cp + (x*d+z*c)*sn];
      const box = (a, b, lo, hi, r) => {
        const pts = [];
        for (const u of [-1,1]) for (const v of [-1,1]) for (const y of [lo+r,hi-r])
          pts.push(xy(u*(a-r), y, v*(b-r)));
        return rounded(pts,r);
      };
      function surface(a, b, y, r, extendDown = false) {
        const path = new Path2D();
        const bounds = [];
        for (let i=0;i<4;i++) {
          const cx = i===0||i===3 ? a-r : -a+r, cz = i<2 ? b-r : -b+r;
          for (let j=0;j<=8;j++) {
            const t = (i+j/8)*tau/4;
            const pt = xy(cx+r*Math.cos(t), y, cz+r*Math.sin(t));
            if (extendDown) bounds.push(pt,[pt[0],2]);
            else path.lineTo(...pt);
          }
        }
        if (extendDown) return rounded(bounds, 0);
        path.closePath(); return path;
      }
      const hw = (a,b,r) => (a-r)*Math.abs(c)+(b-r)*Math.abs(d)+r;
      const w0 = hw(1.05,.48,.17), wl = hw(.947,.386,.108);
      const outer = box(1.05,.48,0,2.54,.17);
      const shoulder = surface(.91,.345,2.538,.10);
      const inner = box(.947,.386,.192,2.379,.108);
      const rough = sat(m.roughness);
      const glint = (1 - rough * .76) * (.44 + .28 * Math.min(2,total));
      const corner = Math.sign(c*d || 1) * (.913*Math.abs(c)-.352*Math.abs(d));
      const angle = sat(5*Math.min(Math.abs(c),Math.abs(d)));
      if (part.glass) {
        g.save(); g.clip(outer);
        rect(-2,-4,4,6,vertical(-2.55*cp,.03,[
          [0,lamp,.8],[.018,black,.9],[.049,glow,.78],[.074,black,.63],
          [.16,sand,.4],[.75,sky,.44],[.88,glow,.79],[.917,black,.88],
          [.936,lamp,.55],[.954,floor,.96],[.972,lamp,.75],[.99,black,.86],[1,black]
        ]));
        fill(shoulder,horizontal(-w0,w0,[[0,lamp,.8],[.2,floor,.64],[.47,lamp,.5],
          [.68,black,.65],[1,glow,.9]]));
        stroke(shoulder,.009,col(lamp,.5));
        rect(-w0,-4,w0*2,6,horizontal(-w0,w0,[
          [0,black],[.008,lamp,.93],[.017,black,.88],[.033,glow,.9],[.055,black,.83],
          [.08,lamp,.53],[.115,black,.45],[.22,black,.05],[.64,lamp,.05],
          [.88,black,.39],[.944,lamp,.7],[.96,black,.88],[.982,glow,.84],[.992,black,.9],[1,lamp,.93]
        ]));
        const base = surface(.906,.34,.095,.13);
        fill(base, horizontal(-w0,w0,[[0,black,.67],[.13,glow,.8],[.26,black,.82],[.65,glow,.6],[1,black,.9]]));
        stroke(base,.017,col(black,.8));
        stroke(surface(.927,.35,.119,.113),.011,col(lamp,.67));
        stroke(box(1.012,.442,.043,2.493,.155),.011,col(black,.86));
        stroke(box(.995,.425,.063,2.473,.15),.014,col(glow,.66));
        stroke(inner,.02,col(black,.74));
        g.restore();
      }
      if (part.liquid) {
        const amber = mix(mul(liquid,1.48),lamp,.35), core = mul(liquid,.21);
        g.save(); g.clip(inner);
        // Clip to the vertical extrusion of the projected liquid surface.
        const level = surface(.947,.386,2.19,.108);
        const top = -2.19*cp - Math.abs(sn)*(.9*Math.abs(d)+.35*Math.abs(c));
        g.clip(surface(.947,.386,2.19,.108,true));
        rect(-2,-4,4,6,vertical(top,-.175*cp,[
          [0,core],[.03,mul(liquid,.52)],[.12,mul(liquid,.8)],[.56,mul(liquid,.49)],
          [.81,liquid],[.952,amber],[1,core]
        ]));
        halo(dir*.4,-.47*cp,1.14,1.29,amber,.74,-dir*.6);
        halo(dir*.35,-.31*cp,.65,.15,mix(amber,silk,.4),.75);
        rect(-wl,-4,wl*2,6,horizontal(-wl,wl,[
          [0,black,.91],[.013,amber,.74],[.034,core,.96],[.069,black,.47],[.12,amber,.25],
          [.22,core,.2],[.4,liquid,.03],[.58,liquid,.08],[.79,core,.29],
          [.88,amber,.25],[.924,core,.91],[.965,black,.8],[.983,amber,.72],[1,black,.96]
        ]));
        if (angle>0) {
          const side = c*d > 0 ? wl : -wl;
          rect(Math.min(side,corner),-4,Math.abs(side-corner),6,col(core,.49*angle));
          streak(corner,.064,amber,.29*angle);
          streak(corner*.96,.017,core,.8*angle);
        }
        fill(level,vertical(top,top+Math.max(.05,2*(-2.19*cp-top)),[[0,core],[.54,amber,.92],[1,core,.91]]));
        stroke(level,.017,col(core,.96));
        stroke(surface(.943,.374,2.178,.1),.007,col(amber,.84));
        g.restore();
      }
      if (part.glass) {
        g.save();g.clip(outer);
        // Bottom and shoulder caustics, then direct softbox reflections.
        for(const sign of [-1,1]){
          const x = sign*(w0-.18);
          halo(x,-.182*cp,.213,.055,lamp,.64,sign*.38);
          halo(x,-2.423*cp,.185,.052,lamp,.61,-sign*.35);
          streak(sign*(w0-.026),.015,lamp,.53*glint);
        }
        for(const l of lights) {
          if(!l.power)continue;
          const a = glint*l.power;
          const lx = (Math.sign(l.x||1)*.75+l.x*.25)*w0;
          const width=.026+l.size*.057+rough*.055;
          streak(lx*.98,width*1.9,l.color,a*.46);
          streak(lx,width*.23,l.color,a*.94);
          streak(lx*.918,width*.135,l.color,a*.76);
          halo(lx*.9,(-1.87-l.el*.52)*cp,.19,.68,l.color,.31*a);
          halo(l.x*w0*.65,-2.44*cp,.43*l.size+.12,.09,l.color,.74*a);
          halo(-l.x*.62,-.16*cp,.36,.041,l.color,.63*a);
          if(l.z>0)halo(l.x*.98,-1.97*cp,.12+l.size*.38,.93,l.color,.108*a*l.z,-l.x*.24);
        }
        streak(corner,.023+rough*.09,lamp,.34*angle*glint);
        streak(corner-.015,.012,black,.53*angle);
        const diagonal=line(-1,-2.8,.44,-.06,[[0,lamp,0],[.18,lamp,.16],[.35,lamp,.03],
          [.56,lamp,.015],[.57,lamp,0],[1,black,.14]]);
        fill(outer,diagonal);
        fill(outer,col(lamp,rough*rough*.28));
        stroke(outer,.018,col(mul(black,.6),.92));stroke(outer,.007,col(lamp,.84*glint));
        g.restore();
      }
      if(part.label && c>.048 && (part.glass || part.liquid) && g===ctx) {
        const depth = part.glass ? .481 : .371;
        g.save();g.transform(c,d*sn,0,cp,-d*depth,c*depth*sn);
        g.fillStyle=col(material(silk));g.textAlign='center';g.textBaseline='middle';
        function label(text,y,size,gap,font){
          g.font=(size*1000)+'px '+font;
          g.save();g.translate(0,y);g.scale(.001,.001);
          const chars=Array.from(text), widths=chars.map(ch=>g.measureText(ch).width);
          let x=-(widths.reduce((a,b)=>a+b,0)+(chars.length-1)*gap*1000)*.5;
          chars.forEach((ch,i)=>{g.fillText(ch,x+widths[i]*.5,0);x+=widths[i]+gap*1000;});
          g.restore();
        }
        if (window.LSLabel) {
          g.imageSmoothingQuality = 'high';
          g.drawImage(labelStamp(g.fillStyle),-.86,-2.14,1.72,1.72);
        } else {
          label('AMBRE',-1.492,.257,.038,'"Times New Roman",serif');
          label('N° 07',-1.179,.103,.028,'Georgia,serif');
          label('EAU DE PARFUM',-.518,.059,.021,'Arial,sans-serif');
          rect(-.115,-1.332,.23,.0045,col(material(silk),.8));
        }
        g.restore();
      }
      function disc(r,y,paint) {
        const path=new Path2D();path.ellipse(0,-y*cp,r,Math.max(.002,Math.abs(sn)*r),0,0,tau);
        fill(path,paint);return path;
      }
      function barrel(r,lo,hi,metal,ribs) {
        const T=-hi*cp,B=-lo*cp;
        const top = new Path2D();
        top.ellipse(0,T,r,Math.max(.002,Math.abs(sn)*r),0,Math.PI,tau);
        top.ellipse(0,B,r,Math.max(.002,Math.abs(sn)*r),0,0,Math.PI);top.closePath();
        const spec=material(silk), brass=material(gold), brown=mul(brass,.24);
        const shine=horizontal(-r,r,metal?[
          [0,brown],[.04,brass],[.097,spec],[.126,brass],[.21,brown],[.27,brass],[.33,spec],
          [.41,brass],[.59,brown],[.76,brass],[.79,spec],[.83,brown],[.91,brass],[.973,spec],[1,brown]
        ]:[[0,mul(cap,.26)],[.055,cap],[.14,mix(cap,spec,.19)],[.31,cap],
          [.66,mul(cap,.31)],[.89,mix(cap,spec,.15)],[1,mul(cap,.41)]]);
        fill(top,shine);g.save();g.clip(top);
        for(const l of lights) {
          if(!l.power)continue;
          const x=Math.sign(l.x||1)*Math.sqrt(Math.max(0,(1-l.z)*.5))*r;
          streak(x,(.1+.16*l.size+rough*.45)*r,l.color,l.power*glint*(metal ? .63 : .46));
        }
        if(ribs) {
          const steps=84;
          for(let i=0;i<steps;i++) {
            const a=(i/steps-.5)*Math.PI + yaw%(Math.PI/steps);
            const dx=Math.max(.001,Math.cos(a)*r*Math.PI/steps),x=r*Math.sin(a);
            rect(x,T-r,dx*.71,B-T+2*r,col(black,.82));
            rect(x+dx*.68,T-r,dx*.15,B-T+2*r,col(spec,.23*glint));
          }
          rect(-r,T-r,2*r,B-T+2*r,vertical(T,B,[[0,black,.38],[.14,black,0],[.8,black,.05],[1,black,.58]]));
        }
        g.restore();
        const endY=sn>=0?hi:lo;
        const lid=disc(r,endY,metal?shine:line(-r,-endY*cp,r,-endY*cp+.1,
          [[0,mix(cap,spec,.26)],[.36,cap],[.85,mul(cap,.35)],[1,mix(cap,spec,.11)]]));
        stroke(lid,.009,col(spec,metal ? .54 : .25));
        if(!metal&&Math.abs(sn)>.03) {
          const ring=disc(r*.93,endY,col(black,.16));stroke(ring,.009,col(black,.87));
        }
      }
      if(part.cap) {
        barrel(.31,2.51,2.823,true,false);
        barrel(.377,2.535,2.591,true,false);
        barrel(.313,2.753,2.797,true,false);
        barrel(.527,2.814,2.843,true,false);
        barrel(.525,2.845,3.546,false,true);
        barrel(.523,3.519,3.55,false,false);
      }
    }
    g.save();g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;
    g.clearRect(0,0,w,h);
    const gx=(env.glowX+dir*.08)*w, foot=Math.min(h*.86,Math.max(h*.59,y0-.195*scale));
    if(!s.transparent) {
      rect(0,0,w,h,vertical(0,h,[[0,sky],[.42,mix(sky,sand,.38)],
        [foot/h,sand],[1,floor]]));
      halo(gx,foot*.76,w*.52,h*.58,glow,.67);
      halo(gx,foot*.96,w*.47,h*.24,glow,.36);
      rect(0,0,w,h,vertical(foot-h*.07,h,[[0,floor,0],[.23,floor,.58],[.64,floor,.91],[1,mul(floor,.5)]]));
      halo(gx,foot+h*.07,w*.49,h*.079,glow,.32);
      const vignette=stops(g.createRadialGradient(w*.5,h*.52,0,w*.5,h*.52,Math.hypot(w,h)*.56),
        [[0,black,0],[.44,black,.03],[1,black,.69]]);
      rect(0,0,w,h,vignette);
      if(plate?.length===3){
        g.fillStyle='rgb('+plate.join(',')+')';g.fillRect(0,0,w,h)
      }else if(plate)g.putImageData(new ImageData(plate,w,h),0,0);
      const showBase=part.glass||part.liquid;
      if(showBase)halo(x0-dir*scale*.82,y0,scale*2.15,scale*.16,black,.67,-.058*dir);
      if(env.reflection>.005 && y0<h+scale) {
        if(!mirror)mirror=document.createElement('canvas');
        const f=Math.min(.67,1280/Math.max(w,h));
        const mw=Math.max(1,Math.round(w*f)),mh=Math.max(1,Math.round(h*f));
        if(mirror.width!==mw||mirror.height!==mh){mirror.width=mw;mirror.height=mh;}
        g=mirror.getContext('2d');g.clearRect(0,0,mw,mh);g.save();
        g.scale(mw/w,mh/h);g.save();g.translate(x0,y0);g.scale(scale,-scale);
        perfume(-sp);g.restore();g.globalCompositeOperation='destination-in';
        rect(0,0,w,h,vertical(y0-scale*.1,y0+scale*2.4,[[0,white],[.26,white,.59],[1,white,0]]));
        g.restore();g=ctx;g.save();g.globalAlpha=sat(env.reflection);
        g.filter='blur('+Math.max(.65,scale*.008)+'px)';g.drawImage(mirror,0,0,w,h);g.restore();
      }
      if(showBase)halo(x0,y0,scale*1.19,scale*(.074+Math.abs(sp)*.58),black,.89);
    }
    g.translate(x0,y0);g.scale(scale,scale);perfume(sp);g.restore();
  };
})();
