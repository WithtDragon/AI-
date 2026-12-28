/* Single source of truth for the four contact prints, shared by the build
   artwork generator and the editor. Never touch the current scene here. */
(function(root){
 'use strict';
 const looks=[0,1,3];
 const prints=[
  ['HERO','云雾白背景，正面展示瓶身和字标。',2],
  ['POSTER','冷色轮廓光，勾出玻璃侧边的厚度。',1],
  ['BANNER','主体靠右，为左侧的标题与文案留出空间。',3],
  ['DETAIL','靠近瓶身，观察字标、液面与玻璃的层次。',0]
 ];
 function print(i){
   const item=LSDelivery.list[i],look=prints[i][2];
   const s=LSDelivery.compose(LSScene.make(look),item,1920);
   s.name='AMBRE · '+item.title;
   return s
 }
 root.LSShowcase={looks,prints,print};
})(globalThis);
