// SPDX-License-Identifier: GPL-3.0-only
// A single winding cavity in mm, plotted without changing its aspect ratio.
(function(root){
 'use strict'
 const ink='#173c54',dim='#537084',guide='#a6bccb'
 const copper='#e88742',enamel='#713f2c',liner='#238f84',wedge='#6c859c',divider='#8771b1',cavity='#e8eff4'
 const finite=Number.isFinite
 const px=v=>Number(v.toFixed(4))
 const size=v=>String(Number(v.toPrecision(6)))
 const line=(d,color,width=1)=>'<path d="'+d+'" stroke="'+color+'" stroke-width="'+width+'" fill="none" stroke-linecap="round"/>'
 function text(x,y,value,fill=ink,weight=600,anchor='middle'){
   return '<text x="'+px(x)+'" y="'+px(y)+'" dy=".34em" text-anchor="'+anchor+'" font-weight="'+weight+'" fill="'+fill+'">'+value+'</text>'
 }
 function rect(x,y,w,h,r,fill){
   return '<rect x="'+px(x)+'" y="'+px(y)+'" width="'+px(w)+'" height="'+px(h)+'" rx="'+px(r)+'" fill="'+fill+'"/>'
 }
 function render(g,wire,packing){
   if(!g?.ok||!g.cfg)return ''
   const {shape,top,bottom,height,layers}=g.cfg
   const trap=shape==='trap',u=shape==='u',base=trap?bottom:top
   if(![top,base,height].every(v=>finite(v)&&v>0))return ''
   const width=Math.max(top,base),scale=Math.min(238/width,176/height)
   if(!finite(scale))return ''
   const cx=146,cy=128,half=width*scale/2,y0=cy-height*scale/2,y1=cy+height*scale/2
   const X=x=>px(cx+x*scale),Y=y=>px(y0+y*scale)
   function polygon(points,fill,outline='none'){
     if(!Array.isArray(points)||points.length<3||!points.every(p=>Array.isArray(p)&&finite(p[0])&&finite(p[1])))return ''
     const coords=points.map(([x,y])=>X(x)+','+Y(y)).join(' ')
     return '<polygon points="'+coords+'" fill="'+fill+'" stroke="'+outline+'" stroke-linejoin="round"/>'
   }
   // Extension lines and slashes stay a fixed screen size, even in thin slots.
   function horizontal(w,y,sign,label,from=y){
     const a=X(-w/2),b=X(w/2),d=px(y+13*sign),edge=px(y+17*sign)
     return line('M'+a+' '+px(from)+'V'+edge+'M'+b+' '+px(from)+'V'+edge,guide)+
       line('M'+px(a-5)+' '+d+'H'+px(b+5)+'M'+a+' '+d+'m-3 3l6 -6M'+b+' '+d+'m-3 3l6 -6',dim)+
       text(cx,y+26*sign,label+' '+size(w)+' mm')
   }
   const right=px(cx+half+13),end=px(right+4)
   let dims=horizontal(top,y0,-1,trap?'上宽':'槽宽')
   if(u){
     dims+=line('M'+cx+' '+px(y1+1)+'v14',dim)+text(cx,y1+26,'圆底 R '+size(top/2)+' mm')
   }else if(trap){
     dims+=horizontal(base,y1,1,'底宽')
   }else if(g.cfg.liner>0){
     dims+=horizontal(top-2*g.cfg.liner,y1,1,'净宽',Y(height-g.cfg.liner))
   }
   dims+=line('M'+X(top/2)+' '+px(y0)+'H'+end+'M'+X(u?0:base/2)+' '+px(y1)+'H'+end,guide)+
     line('M'+right+' '+px(y0-5)+'V'+px(y1+5)+'M'+right+' '+px(y0)+'m-3 3l6 -6M'+right+' '+px(y1)+'m-3 3l6 -6',dim)+
     '<g transform="translate('+px(right+14)+' '+cy+') rotate(-90)">'+text(0,0,'槽高 '+size(height)+' mm')+'</g>'

   const coat=finite(wire?.coat)&&wire.coat>0?wire.coat:0
   const positions=wire&&Array.isArray(packing?.positions)?packing.positions:[]
   let conductors='',shown=0
   for(const {x,y,w,h,r} of positions){
     if(![x,y,w,h,r].every(finite)||w<=2*coat||h<=2*coat||r<0)continue
     // Use the actual orientation returned by packing. An inward offset
     // removes one paint thickness from each side and from the radius.
     const left=x-w/2,upper=y-h/2
     if(coat)conductors+=rect(X(left),Y(upper),w*scale,h*scale,r*scale,enamel)
     conductors+=rect(X(left+coat),Y(upper+coat),(w-2*coat)*scale,(h-2*coat)*scale,Math.max(0,r-coat)*scale,copper)
     shown++
   }
   const hasLiner=g.cfg.liner>0,hasWedge=g.wedgePoly?.length>2,hasDivider=g.split?.length>2
   const items=[shown?[copper,'裸铜']:[cavity,'槽腔'],shown&&coat&&[enamel,'漆层'],hasLiner&&[liner,'槽绝缘'],
     hasDivider&&[divider,'层间'],hasWedge&&[wedge,'槽楔']].filter(Boolean)
   const itemWidth=([,s])=>s.length*13+16
   let sx=(320-items.reduce((sum,item)=>sum+itemWidth(item),0)-(items.length-1)*17)/2
   const legend=items.map(item=>{
     const [color,s]=item
     const swatch=rect(sx,286,11,11,2,color)+text(sx+16,291.5,s,dim,500,'start')
     sx+=itemWidth(item)+17
     return swatch
   }).join('')
   const count=Number.isSafeInteger(packing?.count)&&packing.count>0?packing.count:shown
   const incomplete=packing&&packing.ok===false
   const title=(trap?'梯形槽':u?'圆底槽':'矩形槽')+' · '+(layers===2?'双层':'单层')
   const caption=(incomplete?'试排未通过':title)+(shown<count?' · 显示 '+shown+' / '+count+' 根':shown?' · '+shown+' 根':'')
   return '<svg id="slotDiagram" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+caption+'" width="320" height="310" viewBox="0 0 320 310" style="max-width:100%;height:auto" font-family="Segoe UI,Microsoft YaHei UI,sans-serif" font-size="13">'+
     '<title>'+caption+'</title>'+rect(0,0,320,310,12,'#f8fafc')+
     polygon(g.outer,hasLiner?liner:cavity)+polygon(g.inner,cavity)+polygon(g.wedgePoly,wedge)+polygon(g.split,divider)+
     conductors+polygon(g.outer,'none',ink)+dims+text(160,265,caption,incomplete?'#a5430d':ink)+legend+'</svg>'
 }
 root.MMSlotDiagram={render}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMSlotDiagram
})(globalThis)
