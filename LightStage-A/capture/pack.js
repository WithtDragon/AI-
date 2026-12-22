/* Local hand-off. No requests are sent to a server. ZIP entries use fixed safe paths. */
(function(ctx){
'use strict';
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  let v=i;
  for(let k=0;k<8;k++)v=(v&1)?(0xedb88320^(v>>>1)):(v>>>1);
  return v>>>0;
});
function crc32(u8){
  let s=0xffffffff;
  for(const v of u8)s=(s>>>8)^crcTable[(s^v)&255];
  return (s^0xffffffff)>>>0;
}
async function digest(blob){
  const bytes=await blob.arrayBuffer();
  if(!ctx.crypto?.subtle)return 'crc-'+blob.size+'-'+crc32(new Uint8Array(bytes)).toString(16);
  const hash=await ctx.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}
function header(size){
  const data=new Uint8Array(size),view=new DataView(data.buffer);
  return {data,u16:(k,n)=>view.setUint16(k,n,true),u32:(k,n)=>view.setUint32(k,n,true)};
}
async function zip(entries){
  let index=[],parts=[],off=0,dirSize=0;
  const d=new Date(),dt=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate(),hr=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1);
  for(const {path,blob} of entries){
    const name=new TextEncoder().encode(path),data=new Uint8Array(await blob.arrayBuffer()),crc=crc32(data),len=data.length;
    const h=header(30);
    h.u32(0,0x04034b50);h.u16(4,20);h.u16(6,0x0800);h.u16(10,hr);h.u16(12,dt);
    h.u32(14,crc);h.u32(18,len);h.u32(22,len);h.u16(26,name.length);
    parts.push(h.data,name,blob);
    const c=header(46);
    c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(12,hr);c.u16(14,dt);
    c.u32(16,crc);c.u32(20,len);c.u32(24,len);c.u16(28,name.length);c.u32(42,off);
    off+=30+name.length+len;index.push(c.data,name);dirSize+=46+name.length;
  }
  const end=header(22);
  end.u32(0,0x06054b50);end.u16(8,entries.length);end.u16(10,entries.length);end.u32(12,dirSize);end.u32(16,off);
  return new Blob(parts.concat(index,end.data),{type:'application/zip'});
}
function manifest(plan,session){
  const images=plan.selected.map((r,i)=>{
    const f=r.item,ex=f.reference?ctx.Examples[f.reference]:null;
    const pose=ex?.view===r.view?ex.pose:null;
    const id='view_'+String(i+1).padStart(2,'0');
    return {id,image_path:'images/'+id+'_'+r.view+(f.blob.type==='image/png'?'.png':'.jpg'),
      width:f.width,height:f.height,group:'geometry',view:r.view,view_source:r.source,
      source:ex?'synthetic_blender':'user_import',reference_view:ex?.view??null,
      pose_source:pose?.camera_to_world?'known':(pose?'known_direction':ex?'manual_conflict':'not_solved'),
      camera_to_world:pose?.camera_to_world??null,intrinsics:pose?.intrinsics??null,
      azimuth_deg:pose?.azimuth_deg??null,elevation_deg:pose?.elevation_deg??null,
      quality_override:!!f.override,holdout:false,use_for_modeling:true};
  });
  return {
    schema:'lightstage.capture/2',asset_id:session.id,version:session.version,
    task:'few_view_product',sample_only:images.some(i=>i.source==='synthetic_blender'),
    mode:plan.opts.mode,requested_details:['back','top'].filter(k=>plan.opts[k]),status:plan.ready?'ready_for_trial':'needs_review',
    physical_scale_known:false,views_total:images.length,
    coordinates:{handedness:'right',world_up:'+Y',world_front:'+Z',world_right:'+X',unit:'m',world_origin:'bottle_base_center',
      matrix_layout:'row arrays, column vectors',camera_axes:['right','down','forward']},
    images,unselected_count:plan.rows.length-images.length,notes:['view is a coarse observation, not a calibrated pose.','A ready status indicates input rules only.']
  };
}
function bundle(plan,session){
  if(!plan.ready)throw new Error('照片还需要检查');
  const data=manifest(plan,session);
  const files=plan.selected.map((r,i)=>({path:data.images[i].image_path,blob:r.item.blob}));
  const entries=[{path:'capture.json',blob:new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'})},...files];
  return {capture:data,files,asZip:()=>zip(entries)};
}
ctx.CapturePack={digest,manifest,bundle};
})(globalThis);
