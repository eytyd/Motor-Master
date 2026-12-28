// SPDX-License-Identifier: GPL-3.0-only
// Symmetric winding cavities in mm. The mouth is at y=0, x=0 is the centre
// line. Polygons are for rendering only: area and fit use exact lines/arcs.
(function(root){
  'use strict'
  const absent=v=>v==null||typeof v==='string'&&!v.trim()
  function number(v,fallback){
    if(absent(v))return fallback
    return ['string','number'].includes(typeof v)?Number(v):NaN
  }
  const positive=v=>Number.isFinite(v)&&v>0
  const bad=error=>({ok:false,error})
  function geometry(cfg={}){
    const shape=cfg?.shape
    if(!['rect','trap','u'].includes(shape))return bad('请选择矩形槽、梯形槽或圆底槽。')
    const top=number(cfg.top),height=number(cfg.height),bottom=shape==='trap'?number(cfg.bottom):top
    const liner=number(cfg.liner,0),wedge=number(cfg.wedge,0),layers=number(cfg.layers,1)
    const separator=layers===2?number(cfg.separator,0):0,opening=number(cfg.opening,null)
    if(![top,bottom,height].every(positive))return bad('请填写大于 0 的槽宽和槽高。')
    if(![1,2].includes(layers))return bad('槽内层数应为 1 或 2。')
    if(![liner,wedge,separator].every(v=>Number.isFinite(v)&&v>=0))
      return bad('槽壁绝缘厚度、槽楔高度及层间绝缘厚度须为非负数。')
    if(opening!==null&&!positive(opening))return bad('净槽口宽度须大于 0，无穿口要求时可留空。')
    const u=shape==='u',radius=top/2,arcY=height-radius
    if(u&&arcY<0)return bad('圆底槽总高应至少等于槽宽的一半。')
    const y0=wedge+liner,y1=height-liner
    if(y0>=y1)return bad('槽楔和上下槽绝缘已占满槽高。')
    if(separator>=y1-y0)return bad('层间绝缘已占满剩余槽高。')
    const slope=(bottom-top)/(2*height),normal=Math.hypot(1,slope)
    // Offsetting a line by t normally consumes t*sqrt(1+slope²) horizontally.
    function half(y,t){
      if(!u)return radius+slope*y-normal*t
      if(y<=arcY)return radius-t
      if(y>=height-t)return 0
      return Math.sqrt((height-t-y)*(radius-t+y-arcY))
    }
    if(u?radius<=liner:Math.min(half(y0,liner),half(y1,liner))<=0)
      return bad('槽壁绝缘过厚，净槽宽不足。')
    // Area below a horizontal cut in a circle, measured down from its centre.
    function cap(y,r){
      const d=Math.max(0,Math.min(r,y-arcY))
      return r*r*Math.acos(d/r)-d*Math.sqrt((r-d)*(r+d))
    }
    function area(a,b,t){
      if(a===b)return 0
      if(!u)return (b-a)*(half(a,t)+half(b,t))
      const r=radius-t
      return 2*r*Math.max(0,Math.min(arcY,b)-a)+cap(a,r)-cap(b,r)
    }
    function polygon(a,b,t){
      if(a===b)return []
      const pts=[[half(a,t),a]]
      if(u&&b>arcY){
        const r=radius-t
        if(a<arcY)pts.push([r,arcY])
        const start=Math.asin(Math.min(1,Math.max(0,a-arcY)/r))
        const end=Math.asin(Math.min(1,(b-arcY)/r))
        for(let j=1;j<24;j++){
          const angle=start+(end-start)*j/24
          pts.push([r*Math.cos(angle),arcY+r*Math.sin(angle)])
        }
      }
      pts.push([half(b,t),b])
      return pts.concat(pts.slice().reverse().map(([x,y])=>[-x,y]))
    }
    const gross=area(0,height,0),wedgeArea=area(0,wedge,0)
    const cavity=area(y0,y1,liner),linerArea=liner?Math.max(0,gross-wedgeArea-cavity):0
    let regions=[{y0,y1}],split=[],separatorArea=0
    if(layers===2){
      // Balance the two usable areas, even for a tapered slot with a separator.
      let lo=y0,hi=y1-separator
      for(let i=0;i<54;i++){
        const cut=(lo+hi)/2
        if(area(y0,cut,liner)<area(cut+separator,y1,liner))lo=cut
        else hi=cut
      }
      const a=(lo+hi)/2,b=a+separator
      regions=[{y0,y1:a},{y0:b,y1}]
      separatorArea=area(a,b,liner)
      split=polygon(a,b,liner)
    }
    const net=cavity-separatorArea
    if(!positive(gross)||!positive(net)||!Number.isFinite(linerArea)||regions.some(z=>z.y0>=z.y1))
      return bad('无法计算有效槽面积，请核对尺寸和单位。')
    const inputs={shape,top,bottom,height,liner,wedge,separator,layers,opening}
    return {ok:true,cfg:inputs,...inputs,gross,net,linerArea,wedgeArea,separatorArea,
      regions,outer:polygon(0,height,0),wedgePoly:polygon(0,wedge,0),inner:polygon(y0,y1,liner),split}
  }
  const MAX_ROWS=4096,MAX_PREVIEW=300
  const floor=x=>Math.floor(x+1e-10)
  function pack(g,wire,count,preview=false){
    const positions=[]
    function fail(reason){return {ok:false,capacity:0,reason,pattern:'',positions}}
    if(!g?.ok)return fail(g?.error||'请先核对槽型和绝缘。')
    if(!Number.isSafeInteger(count)||count<1)return fail('每槽实际线股总数须为正整数。')
    if(count%g.layers)return fail('双层槽的线股须能在两层均分。')
    const round=wire?.d!=null
    const width=number(round?wire.d:wire?.w),height=number(round?wire.d:wire?.h)
    const r=round?width/2:number(wire?.r,0)
    if(!positive(width)||!positive(height)||!Number.isFinite(r)||r<0||r*2>Math.min(width,height)+1e-12*Math.min(width,height))
      return fail('请核对含漆导线的外形尺寸及圆角半径。')
    if(g.opening!==null&&Math.min(width,height)>g.opening*(1+1e-12))
      return fail('含漆导线的最小外形尺寸超过净槽口宽度。')
    const u=g.shape==='u'
    const slope=(g.bottom-g.top)/(2*g.height),normal=Math.hypot(1,slope),arcY=g.height-g.top/2
    const radius=g.top/2-g.liner-r
    const modes=round?[
      ['圆线直排',width,height,width,height,false],
      ['圆线横向错排',width,height,width,height*Math.sqrt(3)/2,true],
      ['圆线纵向错排',width,height,width*Math.sqrt(3),height/2,true]
    ]:[
      ['扁线宽边横排',Math.max(width,height),Math.min(width,height)],
      ['扁线宽边竖排',Math.min(width,height),Math.max(width,height)]
    ]
    // Each pattern uses independent lattices for the two layers. The narrowest
    // layer limits the equal-turn capacity; all flat wires share one orientation.
    function fit(region,[,w,h,dx=w,dy=h,stagger],draw,layer){
      const available=region.y1-region.y0
      if(available<h*(1-1e-12)||u&&radius < -1e-12*w)return {qty:0}
      const n=1+floor((available-h)/dy)
      if(!Number.isSafeInteger(n)||n<=0)return {qty:0}
      const constant=!u&&!slope
      const steps=constant?n:Math.min(n,MAX_ROWS)
      const start=slope>0?region.y1-h/2:region.y0+h/2
      const step=slope>0?-dy:dy
      // A round-cornered rectangle is a smaller sharp box dilated by a disc
      // of radius r. Inset the slot walls by r and fit all four box corners.
      // Each side is monotone, so placing row 1 at the wider end is optimal
      // for a fixed pitch/offset. No tessellation enters the containment test.
      const hw=w/2-r,hh=h/2-r
      function reach(y){
        if(!u)return g.top/2+slope*y-Math.abs(slope)*hh-normal*(g.liner+r)-hw
        const v=Math.max(0,y+hh-arcY)
        return Math.sqrt(Math.max(0,(radius-v)*(radius+v)))-hw
      }
      // For a staggered pattern test centre, half-pitch and quarter-pitch
      // horizontal translations. Successive rows differ by half a pitch.
      let centre=0,offset=0,quarter=0
      const rows=constant?Math.min(n,stagger?2:1):steps
      for(let i=0;i<rows;i++){
        const limit=reach(start+i*step)
        if(limit < -1e-10*dx)break
        const a=Math.max(0,limit/dx)
        const times=constant?(stagger?Math.floor((n+1-i)/2):n):1
        if(!stagger){centre+=(floor(2*a)+1)*times;continue}
        const c=(2*floor(a)+1)*times
        const f=2*floor(a+.5)*times
        centre+=i%2?f:c
        offset+=i%2?c:f
        quarter+=(1+floor(a-.25)+floor(a+.25))*times
      }
      const qty=Math.max(centre,offset,quarter)
      if(!Number.isSafeInteger(qty))return {qty:0}
      if(draw&&qty){
        const phase=qty===centre?0:qty===offset ? .5 : .25
        let left=Math.min(count,MAX_PREVIEW,capacity)/g.layers
        for(let i=0;i<steps&&left;i++){
          const y=start+i*step
          const a=Math.max(0,reach(y)/dx)
          const shift=stagger?(phase+(i%2)*.5)%1:0
          const min=stagger?-floor(a+shift):0,max=stagger?floor(a-shift):floor(2*a)
          const take=Math.min(left,max-min+1)
          const first=min+Math.floor((max-min+1-take)/2)
          for(let j=0;j<take;j++){
            const x=stagger?(first+j+shift)*dx:(j-(take-1)/2)*dx
            positions.push({x,y,w,h,r,layer})
          }
          left-=take
        }
      }
      return {qty,capped:steps<n}
    }
    let capacity=0,best,capped=false
    for(const mode of modes){
      const layers=g.regions.map(region=>fit(region,mode))
      const min=Math.min(...layers.map(z=>z.qty))
      if(min>capacity){
        capacity=min
        best=mode
        capped=layers.some(v=>v.capped)
      }
    }
    capacity*=g.layers
    if(!Number.isSafeInteger(capacity))return fail('线股数超出试算范围，请核对尺寸。')
    if(preview&&best)g.regions.forEach((region,i)=>fit(region,best,true,i+1))
    const ok=count<=capacity
    const reason=ok?'':capped?'超出排布试算行数，请核对线径和槽尺寸。':
      capacity?'按当前槽型和绝缘试排，最多排入 '+capacity+' 股，少于所需的 '+count+' 股。':
      '含漆导线无法在净槽内按所需层数排布。'
    return {ok,capacity,pattern:best?best[0]:'',positions,reason,capped}
  }
  root.MMSlotGeometry={geometry,pack}
  if(typeof module!=='undefined'&&module.exports)module.exports=root.MMSlotGeometry
})(globalThis)
