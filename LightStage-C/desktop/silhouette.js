// Replay just the product with its live VAO, shader and camera. The blend
// operation writes zero for every surviving fragment, irrespective of colour.
(function(root){
  'use strict';
  function measure(gl,w,h,draw){
    if(!gl || gl.isContextLost())throw Error('取景设备暂不可用');
    const get=param=>gl.getParameter(param),limit=get(gl.MAX_RENDERBUFFER_SIZE);
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>limit||h>limit)
      throw RangeError('取景分析尺寸无效');
    const read=get(gl.READ_FRAMEBUFFER_BINDING),write=get(gl.DRAW_FRAMEBUFFER_BINDING);
    const buffer=get(gl.RENDERBUFFER_BINDING),viewport=get(gl.VIEWPORT),mask=get(gl.COLOR_WRITEMASK);
    const blend=[gl.BLEND_SRC_RGB,gl.BLEND_DST_RGB,gl.BLEND_SRC_ALPHA,gl.BLEND_DST_ALPHA].map(get);
    const equations=[gl.BLEND_EQUATION_RGB,gl.BLEND_EQUATION_ALPHA].map(get);
    const caps=[gl.DEPTH_TEST,gl.STENCIL_TEST,gl.SCISSOR_TEST,gl.SAMPLE_COVERAGE,gl.SAMPLE_ALPHA_TO_COVERAGE];
    const enabled=caps.filter(v=>gl.isEnabled(v)),blending=gl.isEnabled(gl.BLEND);
    const pack=get(gl.PIXEL_PACK_BUFFER_BINDING);
    const params=[gl.PACK_ALIGNMENT,gl.PACK_ROW_LENGTH,gl.PACK_SKIP_PIXELS,gl.PACK_SKIP_ROWS];
    const values=params.map(get);
    const pixels=new Uint8Array(w*h*4);
    pixels[0]=127; // detect a rejected read without consuming the caller's WebGL errors
    let fb,rb;
    try{
      fb=gl.createFramebuffer();
      rb=gl.createRenderbuffer();
      if(!fb||!rb)throw Error('无法创建取景分析缓冲区');
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,w,h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,rb);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
        throw Error('取景分析缓冲区不可用');
      gl.viewport(0,0,w,h);
      for(const v of enabled)gl.disable(v);
      gl.colorMask(true,true,true,true);
      gl.clearBufferfv(gl.COLOR,0,[1,1,1,1]);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ZERO,gl.ZERO);
      draw();
      if(pack)gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
      params.forEach((p,i)=>gl.pixelStorei(p,i===0?1:0));
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      if(gl.isContextLost()||pixels[0]===127)throw Error('无法读取商品轮廓');
    }finally{
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,read);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,write);
      gl.bindRenderbuffer(gl.RENDERBUFFER,buffer);
      gl.viewport(...viewport);
      gl.colorMask(...mask);
      gl.blendFuncSeparate(...blend);
      gl.blendEquationSeparate(...equations);
      if(!blending)gl.disable(gl.BLEND);
      for(const v of enabled)gl.enable(v);
      if(pack)gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pack);
      params.forEach((p,i)=>gl.pixelStorei(p,values[i]));
      if(rb)gl.deleteRenderbuffer(rb);
      if(fb)gl.deleteFramebuffer(fb);
    }
    const topDown=new Uint8Array(w*h);
    for(let y=0;y<h;y++){
      const row=(h-1-y)*w;
      for(let x=0;x<w;x++)topDown[y*w+x]=255-pixels[4*(row+x)];
    }
    return topDown;
  }
  root.LSSilhouette={measure};
})(globalThis);
