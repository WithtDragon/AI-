(function(root){
root.LSLabel=function(canvas){
 const n=canvas.width=canvas.height=1024,ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.strokeStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
 function line(txt,y,size,tracking,font='Georgia, "Times New Roman", serif'){
    ctx.font=size+'px '+font;
    const widths=Array.from(txt,t=>ctx.measureText(t).width);
    let x=(n-widths.reduce((a,b)=>a+b,0)-tracking*(txt.length-1))*.5;
    Array.from(txt).forEach((t,k)=>{ctx.fillText(t,x+widths[k]/2,y);x+=widths[k]+tracking;});
 }
 ctx.save();ctx.translate(512,193);ctx.lineWidth=3;
 for(let a=0;a<12;a++){ctx.rotate(Math.PI/6);ctx.beginPath();ctx.moveTo(0,-12);ctx.lineTo(0,a%3===0?-70:a%2===0?-52:-41);ctx.stroke()}
 ctx.beginPath();ctx.arc(0,0,35,0,Math.PI*2);ctx.stroke();ctx.restore();
 line('A M B R E',390,153,-.8);
 line('N° 07',550,61,11);
 ctx.fillRect(455,658,114,2.5);
 line('EAU DE PARFUM',831,36,8,'Arial, sans-serif');
 line('50 ML',915,27,5,'Arial, sans-serif');
 const src=ctx.getImageData(0,0,n,n).data,data=new Uint8Array(n*n);
 for(let i=0;i<n*n;i++)data[i]=src[i*4+3];
 return {n,data}
};
})(globalThis);
