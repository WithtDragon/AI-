// Local silhouette preview. No inference, network access or external resources.
// Align upright views by height, loft a closed shell, then bake their observed
// colours into vertices. The result has relative dimensions and no inner wall.
(function(root){
'use strict';
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
const titles={front:'正面',right:'右侧',left:'左侧',back:'背面'};
const linear=Float32Array.from({length:256},(_,i)=>{
  const s=i/255;
  return s<=.04045?s/12.92:Math.pow((s+.055)/1.055,2.4);
});
const median=a=>a.sort((x,y)=>x-y)[a.length>>1];
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
function fail(view,reason){
  throw new Error(titles[view]+'照片'+reason+'。请换用主体完整、背景干净的直立商品照或透明 PNG。');
}

async function pixels(source,view){
  // Also accept decoded RGBA in tests or from a local capture adapter.
  if(source.data&&Number.isInteger(source.width)&&Number.isInteger(source.height)&&
     source.data.BYTES_PER_ELEMENT===1&&source.data.length===4*source.width*source.height&&
     Math.max(source.width,source.height)<=2048)return source;
  if(!(source instanceof Blob)||!source.size||source.size>48*1024*1024)fail(view,'文件无效或过大');
  let image;
  try{image=await createImageBitmap(source)}
  catch(_){fail(view,'无法解码')}
  try{
    const scale=Math.min(1,1100/Math.max(image.width,image.height));
    const cv=document.createElement('canvas');
    cv.width=Math.max(1,Math.round(image.width*scale));
    cv.height=Math.max(1,Math.round(image.height*scale));
    const ctx=cv.getContext('2d',{willReadFrequently:true});
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,cv.width,cv.height);
    return ctx.getImageData(0,0,cv.width,cv.height);
  }finally{image.close()}
}

function silhouette({data,width:w,height:h},view){
  if(w<64||h<64)fail(view,'尺寸太小');
  const n=w*h,fg=new Uint8Array(n),border=[],channels=[[],[],[]];
  let transparent=0;
  for(let y=0;y<h;y+=3)for(let x=0;x<w;x+=3){
    if(x>w*.04&&x<w*.96&&y>h*.04&&y<h*.96)continue;
    const p=(y*w+x)*4;
    for(let c=0;c<3;c++)channels[c].push(data[p+c]);
    if(data[p+3]<40)transparent++;
    border.push(p);
  }
  const alpha=transparent>border.length*.7,[r,g,b]=channels.map(median);
  const distance=p=>Math.max(Math.abs(data[p]-r),Math.abs(data[p+1]-g),Math.abs(data[p+2]-b));
  const noise=alpha?0:median(border.map(distance));
  if(noise>29)fail(view,'背景变化过大');
  const threshold=clamp(15+noise*3.2,20,80);
  for(let p=0;p<n;p++)fg[p]=data[4*p+3]>=88&&(alpha||distance(4*p)>threshold)?1:0;

  // Keep only the dominant connected silhouette. Never bridge two distinct
  // products merely because their bounding boxes share the same scanlines.
  const queue=new Int32Array(n);
  let best=0,count=0,second=0;
  function grow(seed,flag){
    let end=1;queue[0]=seed;fg[seed]=flag;
    for(let i=0;i<end;i++){
      const cur=queue[i],x=cur%w,y=cur-x;
      const l=Math.max(0,x-1),u=Math.min(w-1,x+1);
      for(let row=Math.max(0,y-w);row<=Math.min(n-w,y+w);row+=w){
        for(let q=row+l;q<=row+u;q++){
          if(fg[q]===flag||!fg[q])continue;
          fg[q]=flag;queue[end++]=q;
        }
      }
    }
    return end;
  }
  for(let p=0;p<n;p++)if(fg[p]===1){
    const area=grow(p,2);
    if(area>count){second=count;count=area;best=p}
    else second=Math.max(second,area);
  }
  if(count<n*.014||count>n*.94)fail(view,'没有清晰的主体轮廓');
  if(second>count*.52)fail(view,'检测到多个分离的主体');
  grow(best,3);
  const left=new Float32Array(h).fill(w),right=new Float32Array(h).fill(-1);
  let touches=0;
  for(let k=0;k<count;k++){
    const p=queue[k],x=p%w,y=(p-x)/w;
    if(x===0||x===w-1||y===0||y===h-1)touches++;
    if(x<left[y])left[y]=x;
    if(x>right[y])right[y]=x;
  }
  if(touches>(w+h)*.12)fail(view,'可能裁掉了部分商品');
  let top=0,bottom=h-1;
  const minWidth=Math.max(3,Math.round(.009*w));
  while(top<bottom&&right[top]-left[top]<minWidth)top++;
  while(bottom>top&&right[bottom]-left[bottom]<minWidth)bottom--;
  const height=bottom-top+1;
  if(height<Math.max(30,h*.22))fail(view,'主体过小');
  const profile=a=>{
    const values=new Float32Array(h),rad=clamp(Math.round(height/320),1,4);
    for(let y=top;y<=bottom;y++){
      const tmp=[];
      for(let j=-rad;j<=rad;j++)tmp.push(a[clamp(y+j,top,bottom)]);
      values[y]=median(tmp);
    }
    const smooth=new Float32Array(h);
    for(let y=top;y<=bottom;y++){
      for(let j=-rad;j<=rad;j++)smooth[y]+=values[clamp(y+j,top,bottom)]*(rad+1-Math.abs(j))/((rad+1)**2);
    }
    return smooth;
  };
  const lo=profile(left),hi=profile(right);
  let maxX=0,minX=w;
  for(let i=top;i<=bottom;i++){
    minX=Math.min(minX,lo[i]);maxX=Math.max(maxX,hi[i]);
  }
  if(maxX-minX<16||maxX-minX>2.5*height||count<.21*height*(maxX-minX))
    fail(view,'不适合用连续截面估算');
  const center=(maxX+minX)*.5;
  return {height,alpha,scan(t){
    const y=top+t*(height-1),j=Math.floor(y),k=Math.min(j+1,bottom),dy=y-j;
    const mix=a=>a[j]*(1-dy)+a[k]*dy;
    const a=mix(lo),b=mix(hi);
    const mid=(mix(left)+mix(right))*.5,width=Math.max(0,(mix(right)-mix(left))*.5-1.4);
    return {radius:Math.max(2,b-a+1)/height,shift:(a+b-2*center)/height,
      // Horizontal projection, bilinear in linear light. Reuse the ring's
      // interpolation weights and avoid allocating per-pixel scratch arrays.
      paint(u,weight,dst,idx){
        const x=clamp(mid+u*width,0,w-1.01),ix=Math.floor(x),dx=x-ix;
        const p=4*(j*w+ix),q=4*(k*w+ix);
        for(let c=0;c<3;c++){
          const top=linear[data[p+c]]*(1-dx)+linear[data[p+4+c]]*dx;
          const bot=linear[data[q+c]]*(1-dx)+linear[data[q+4+c]]*dx;
          dst[idx+c]+=weight*(top*(1-dy)+bot*dy);
        }
      }};
  }};
}

// At +Z a camera's horizontal axis points along +X. From +X (right)
// the same camera looks along -X and its horizontal axis points along -Z.
async function loft(parts,progress){
  const {front,right,left,back}=parts;
  const rings=clamp(front.height,120,560),steps=448;
  const count=rings*steps+2;
  const pos=new Float32Array(count*3),norm=new Float32Array(count*3);
  const rgb=new Float32Array(count*3),indices=new Uint32Array((count-2)*6);
  const rays=[];
  // Spend more vertices on the front label than on unobserved surfaces.
  for(const [quarter,N] of [[-1,back?184:256],[1,64],[3,back?136:64],[5,64]]){
    for(let i=0;i<N;i++){
      const angle=(quarter+2*i/N)*Math.PI/4;
      rays.push([Math.sin(angle),Math.cos(angle)]);
    }
  }
  // Preserve the original double precision coordinates for the colour pass.
  // Reporting between passes gives the UI a chance to paint real milestones.
  const surface=new Float64Array(rings*steps*2);
  let maxX=0,maxZ=0;
  await progress('geometry',0,rings);
  for(let row=0;row<rings;row++){
    const t=row/(rings-1),f=front.scan(t),r=right?.scan(t),l=left?.scan(t);
    const rx=f.radius;
    const rz=r&&l?(r.radius+l.radius)*.5:r?.radius||l?.radius||rx*.78;
    const shiftZ=r&&l?(l.shift-r.shift)*.5:r?-r.shift:l?l.shift:0;
    // Only the two cross-section extents are observed. Estimate a round
    // section for near-equal extents, and soft shoulders for flatter shapes.
    const power=2+2.65*ease((Math.abs(rx-rz)/Math.max(rx,rz)-.06)/.35);
    maxX=Math.max(maxX,rx);maxZ=Math.max(maxZ,rz);
    for(let col=0;col<steps;col++){
      const [sx,sz]=rays[col];
      const scale=Math.pow(Math.abs(sx)**power+Math.abs(sz)**power,-1/power);
      const x=sx*scale,z=sz*scale;
      const p=3*(row*steps+col);
      pos[p]=f.shift+x*rx;pos[p+1]=1-2*t;pos[p+2]=shiftZ+z*rz;
      const j=2*(row*steps+col);surface[j]=x;surface[j+1]=z;
    }
    if((row+1)%128===0)await progress('geometry',row+1,rings);
  }
  await progress('colour',0,rings);
  for(let row=0;row<rings;row++){
    const t=row/(rings-1),f=front.scan(t),r=right?.scan(t),l=left?.scan(t),b=back?.scan(t);
    for(let col=0;col<steps;col++){
      const j=2*(row*steps+col),p=3*(row*steps+col);
      const x=surface[j],z=surface[j+1],sz=rays[col][1];
      const portrait=z>=0?f:b;
      const side=x>=0?r||l:l||r;
      const face=portrait?ease((Math.abs(sz)-.53)/.31):0;
      if(face>0)portrait.paint(z>=0?x:-x,face,rgb,p);
      if(face<1){
        // Blend into adjacent colours across an unobserved rear surface.
        // Never mirror the front label onto the rear or extrapolate a single
        // vertical sample over half the shell.
        const rear=b?0:ease((-sz-.52)/.35);
        const sideWeight=1-face-rear;
        if(sideWeight>0){
          if(side)side.paint((x>=0?-1:1)*z,sideWeight,rgb,p);
          else f.paint(Math.sign(x)*(.83-.11*z),sideWeight,rgb,p);
        }
        if(rear>0){
          const blend=ease(.5+.5*x);
          if(r||l){
            (r||l).paint(x*.76,rear*blend,rgb,p);
            (l||r).paint(x*.76,rear*(1-blend),rgb,p);
          }else{
            f.paint(.78+.09*x,rear*blend,rgb,p);
            f.paint(-.78+.09*x,rear*(1-blend),rgb,p);
          }
        }
      }
    }
    if((row+1)%96===0)await progress('colour',row+1,rings);
  }
  await progress('normals',0,rings);
  let cursor=0;
  for(let row=0;row<rings;row++)for(let col=0;col<steps;col++){
    const i=row*steps+col,next=row*steps+(col+1)%steps;
    const prev=row*steps+(col+steps-1)%steps;
    const up=row?i-steps:i,dn=row===rings-1?i:i+steps;
    const dx=pos[3*next]-pos[3*prev],dz=pos[3*next+2]-pos[3*prev+2];
    const vx=pos[3*up]-pos[3*dn],vy=pos[3*up+1]-pos[3*dn+1],vz=pos[3*up+2]-pos[3*dn+2];
    const nx=-dz*vy,ny=dz*vx-dx*vz,nz=dx*vy,k=1/Math.hypot(nx,ny,nz);
    norm[3*i]=nx*k;norm[3*i+1]=ny*k;norm[3*i+2]=nz*k;
    if(row<rings-1){
      indices[cursor++]=i;indices[cursor++]=dn;indices[cursor++]=next;
      indices[cursor++]=next;indices[cursor++]=dn;indices[cursor++]=next+steps;
    }
  }
  for(const bottom of [false,true]){
    const i=count-(bottom?1:2),offset=bottom?(rings-1)*steps:0;
    norm[3*i+1]=bottom?-1:1;
    for(let col=0;col<steps;col++){
      const a=offset+col,b=offset+(col+1)%steps;
      indices[cursor++]=i;indices[cursor++]=bottom?b:a;indices[cursor++]=bottom?a:b;
      for(let c=0;c<3;c++){
        pos[3*i+c]+=pos[3*a+c]/steps;
        rgb[3*i+c]+=rgb[3*a+c]/steps;
      }
    }
    pos[3*i+1]=bottom?-1:1;
  }
  return {pos,norm,rgb,indices,vertices:count,triangles:cursor/3,thickness:maxZ/maxX};
}

function encode({pos,norm,rgb,indices,vertices},stats){
  const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x);
  for(let i=0;i<pos.length;i++){
    min[i%3]=Math.min(min[i%3],pos[i]);max[i%3]=Math.max(max[i%3],pos[i]);
    rgb[i]=clamp(rgb[i]);
  }
  const arrays=[pos,norm,rgb,indices];
  let byteLength=0;
  const bufferViews=arrays.map((a,i)=>{
    const v={buffer:0,byteOffset:byteLength,byteLength:a.byteLength,target:i===3?34963:34962};
    byteLength+=v.byteLength;return v;
  });
  const accessors=arrays.map((a,i)=>i===3?
    {bufferView:i,count:a.length,componentType:5125,type:'SCALAR'}:
    {bufferView:i,count:vertices,componentType:5126,type:'VEC3',...(i===0?{min,max}:{})});
  const gltf={asset:{version:'2.0',generator:'LightStage C / silhouette preview'},scene:0,
    scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,COLOR_0:2},indices:3,material:0,mode:4}]}],
    materials:[{pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.72}}],
    buffers:[{byteLength}],bufferViews,accessors,extras:{lightStage:{source:'silhouette',metric:false,...stats}}};
  const json=new TextEncoder().encode(JSON.stringify(gltf)),size=(json.length+3)&~3;
  const buffer=new ArrayBuffer(28+size+byteLength),bytes=new Uint8Array(buffer);
  const header=new DataView(buffer),put=(i,x)=>header.setUint32(i,x,true);
  put(0,0x46546c67);put(4,2);put(8,buffer.byteLength);
  put(12,size);put(16,0x4e4f534a);bytes.set(json,20);bytes.fill(32,20+json.length,20+size);
  put(20+size,byteLength);put(24+size,0x004e4942);
  arrays.forEach((a,i)=>bytes.set(new Uint8Array(a.buffer),28+size+bufferViews[i].byteOffset));
  return buffer;
}

async function build(views,options={}){
  if(!views?.front)throw new Error('请先添加正面照片，再生成快速草模。');
  const parts={};
  async function progress(stage,count,total,view,stats){
    if(options.signal?.aborted)throw new Error('草模生成已取消。');
    if(options.onProgress)await options.onProgress({stage,count,total,view,stats})
  }
  const total=Object.keys(titles).filter(k=>views[k]).length;
  for(const view of Object.keys(titles)){
    if(!views[view])continue;
    await progress('outline',Object.keys(parts).length,total,view);
    parts[view]=silhouette(await pixels(views[view],view),view);
  }
  if(options.signal?.aborted)throw new Error('草模生成已取消。');
  const model=await loft(parts,progress);
  const {vertices,triangles,thickness}=model,used=Object.keys(parts);
  const note='已使用'+used.map(v=>titles[v]).join('、')+'。'+
    (parts.right||parts.left?'按侧面轮廓估算厚度。':'缺少侧面，厚度按宽度的 78% 估算。')+
    '草模仅估计外形和表面颜色，未拍到的区域由邻近颜色补全。';
  const stats={vertices,triangles,thickness,views:used,note};
  await progress('encode',0,1,null,stats);
  return {buffer:encode(model,stats),stats};
}
root.LSQuick={build};
})(globalThis);
