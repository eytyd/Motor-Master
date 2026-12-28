// SPDX-License-Identifier: GPL-3.0-only
// Slot fill is a local cross-section check. Never write a suggested size into
// the winding, and never use a branch count to divide the slot conductor count.
(function(root){
 'use strict'
 const G=root.MMSlotGeometry||require('./slot-geometry.js')
 const library=root.MMWireSizes||require('./wire-sizes.js')
 const algebra=root.MMWindingParameters||require('./winding-parameters.js')
 const defs=[
   ['SLOT_SHAPE','槽型','',[['rect','矩形槽'],['trap','梯形槽'],['u','圆底 U 形槽']]],
   ['SLOT_TOP','槽身上宽','mm'],['SLOT_BOTTOM','槽身底宽','mm'],['SLOT_HEIGHT','槽身总高','mm'],
   ['SLOT_OPEN','槽口净宽','mm'],['SLOT_WEDGE','槽楔占高','mm'],
   ['SLOT_LINER','槽绝缘单边厚','mm'],['SLOT_SEP','层间绝缘厚','mm'],['SLOT_COAT','漆膜单边厚','mm'],
   ['SLOT_LIMIT','机械槽满率上限','%'],['SLOT_SERIES','推荐线规','',library.series.map(s=>[s.id,s.label])],
   ['SLOT_JMAX','电流密度上限','A/mm²']
 ]
 const fields=defs.map(([id,label,unit,choices])=>({id,label,unit,choices,group:'槽满率与选线'}))
 const ids=fields.map(f=>f.id)
 const present=x=>x!=null&&x!==''
 const active=(p,id)=>id==='SLOT_BOTTOM'?p.SLOT_SHAPE==='trap':id!=='SLOT_SEP'||p.LAYERS!==1
 const area=(w,h,r)=>w*h-(4-Math.PI)*r*r
 const sizeOverrides=row=>row.w?{WIRE_FORM:'rect',WIRE_W:row.w,WIRE_H:row.h,WIRE_R:row.r}:{WIRE_FORM:'round',DWIRE:row.d}
 const single=x=>x&&typeof x==='object'?(x.lo===x.hi?x.lo:undefined):x
 const max=x=>x&&typeof x==='object'?x.hi:x
 function envelope(row,t){
   if(row.d){
     const d=row.d+2*t
     return {d,coat:t,bare:Math.PI*row.d**2/4,area:Math.PI*d*d/4}
   }
   const w=row.w+2*t,h=row.h+2*t,r=row.r+t
   return {w,h,r,coat:t,bare:area(row.w,row.h,row.r),area:area(w,h,r)}
 }
 // Same geometry can occur in multiple standards. Keep the selected series
 // when filtering; otherwise prefer the first standard listed in the library.
 const sets=new Map()
 for(const s of ['',...library.series.map(v=>v.id)]){
   const seen=new Set(),rows={round:[],rect:[]}
   for(const r of library.rows){
     if(s&&r.series!==s)continue
     const k=r.d||[r.w,r.h,r.r].join('/')
     if(seen.has(k))continue
     seen.add(k);rows[r.d?'round':'rect'].push(r)
   }
   for(const list of Object.values(rows))list.sort((a,b)=>b.area-a.area)
   sets.set(s,rows)
 }
 function solve(kind,values,inferred={}){
   const p={...values,...inferred}
   for(const id of ids)if(!present(p[id]))delete p[id]
   const invalid={},missing=[],notes=[]
   const out={invalid,missing,notes,choices:{round:[],rect:[]}}
   const fail=(k,t)=>{invalid[k]=t;return out}
   const need=(k,label)=>{if(!present(p[k]))missing.push(label)}
   for(const f of fields){
     if(!active(p,f.id)||!present(p[f.id]))continue
     const x=p[f.id],pos=['SLOT_TOP','SLOT_BOTTOM','SLOT_HEIGHT','SLOT_OPEN','SLOT_LIMIT','SLOT_JMAX'].includes(f.id)
     if(f.choices){
       if(!f.choices.some(([key])=>key===x))fail(f.id,'请核对'+f.label+'。')
     }else if(!Number.isFinite(x)||(pos?x<=0:x<0)||x>1e6)
       fail(f.id,f.label+(pos?'须为正数':'不能为负')+'，请核对数值和单位。')
   }
   if(p.SLOT_LIMIT>100)fail('SLOT_LIMIT','机械槽满率上限须大于 0 且不超过 100%。')
   for(const id of ['NC','LAYERS','ZS','NWIRE'])if(present(p[id])&&(!Number.isSafeInteger(p[id])||p[id]<1||id==='LAYERS'&&p[id]>2))
     fail(id,id==='LAYERS'?'槽内层数须为 1 或 2。':'匝数、导体数及股数须为正整数。')
   if(Object.keys(invalid).length)return out
   const shape=p.SLOT_SHAPE||'rect',layers=p.LAYERS
   need('SLOT_TOP','槽身上宽');if(shape==='trap')need('SLOT_BOTTOM','槽身底宽')
   need('SLOT_HEIGHT','槽身总高');need('SLOT_LINER','槽绝缘单边厚')
   need('LAYERS','槽内层数')
   const geoMissing=missing.length
   if(!p.ZS)need('NC','每线圈匝数')
   need('NWIRE','每匝并绕股数');need('SLOT_COAT','漆膜单边厚')
   out.limit=p.SLOT_LIMIT??80
   out.series=p.SLOT_SERIES||''
   out.jMax=p.SLOT_JMAX
   out.coat=p.SLOT_COAT
   if(!geoMissing){
     const cfg={shape,top:p.SLOT_TOP,bottom:shape==='trap'?p.SLOT_BOTTOM:p.SLOT_TOP,height:p.SLOT_HEIGHT,
       liner:p.SLOT_LINER,wedge:p.SLOT_WEDGE??0,separator:layers===2?p.SLOT_SEP??0:0,layers,opening:p.SLOT_OPEN}
     const g=G.geometry(cfg)
     if(!g.ok)return fail('SLOT_HEIGHT',g.error)
     out.geo=g;out.body=g.gross-g.wedgeArea
     if(!(out.body>0))return fail('SLOT_WEDGE','槽楔占满槽身，请核对尺寸。')
   }
   if(missing.length)return out
   const zs=p.ZS??layers*p.NC
   if(zs%layers||p.NC&&zs!==p.NC*layers)return fail('ZS','每槽有效导体数应等于槽内层数乘以每线圈匝数。')
   const count=zs*p.NWIRE
   if(!Number.isSafeInteger(count))return fail('NWIRE','每槽总股数超出计算范围。')
   out.zs=zs;out.count=count;out.strands=p.NWIRE
   const g=out.geo,t=p.SLOT_COAT
   const ip=max(p.IP_WIRE)
   if(Number.isFinite(ip)&&ip>=0)out.branch=ip
   const knownDensity=Number.isFinite(max(values.JCU))
   if(out.jMax&&out.branch==null&&!knownDensity)notes.push('请补充支路电流或可推算该电流的参数，暂不推荐受电流密度限制的规格。')
   if(!present(values.NWIRE))notes.push('当前并绕股数由其他参数反推。请确认并填入股数，再推荐新尺寸。')
   const fixed=present(values.ACOND)||present(values.JCU)
   if(fixed)notes.push('已填写的每匝总铜截面与电流密度会约束选线。需要自由选线时，请清空对应输入。')
   const source=sets.get(out.series)
   out.forms=Object.keys(source).filter(k=>source[k].length)
   function evaluate(row,preview){
     const wire=envelope(row,t)
     const copper=count*wire.bare,coated=count*wire.area
     const mechanical=100*coated/g.net,electrical=100*copper/out.body,grossCopper=100*copper/g.gross
     let j=out.branch==null?null:out.branch/(p.NWIRE*wire.bare)
     const reasons=[]
     if(mechanical>out.limit+1e-9)reasons.push('含漆导线占用超过机械槽满率上限。')
     if(!preview&&reasons.length)return null
     if(!preview&&fixed){
       const after=algebra.solve(kind,{...values,...sizeOverrides(row)})
       if(after.conflicts.length)return null
       const branch=max(values.IP_WIRE??after.inferred.IP_WIRE)
       j=Number.isFinite(branch)?branch/(p.NWIRE*wire.bare):null
     }
     if(knownDensity)j=j==null?max(values.JCU):Math.min(j,max(values.JCU))
     if(out.jMax&&j!=null&&j>out.jMax+1e-9)reasons.push('超过设定的电流密度上限。')
     if(!preview&&reasons.length)return null
     const packing=G.pack(g,wire,count,preview)
     if(!packing.ok)reasons.push(packing.reason||'当前排列方式未能容纳全部导线。')
     return {row,wire,copper,coated,mechanical,electrical,grossCopper,j,packing:{...packing,count},reasons,ok:!reasons.length}
   }
   const rect=p.WIRE_FORM==='rect'
   const chosen=rect?{w:p.WIRE_W,h:p.WIRE_H,r:p.WIRE_R}:{d:single(p.DWIRE)}
   if(rect?chosen.w>0&&chosen.h>0&&chosen.r>=0&&2*chosen.r<=chosen.h&&chosen.w>=chosen.h:chosen.d>0&&Number.isFinite(chosen.d)){
     const trial=envelope(chosen,t)
     if(!Number.isFinite(trial.area*count)||!Number.isFinite(trial.area*count/g.net*100)||!(trial.bare>0))
       return fail(rect?'WIRE_W':'DWIRE','尺寸超出截面计算范围。')
     out.current=evaluate(chosen,true)
     out.inferredSize=!rect&&!present(values.DWIRE)
   }else if(rect?[chosen.w,chosen.h,chosen.r].some(present):present(p.DWIRE))
     notes.push(rect?'当前扁线请补齐宽、厚和圆角半径，直角填 0。':'当前圆线直径为范围，需填单值才可核算当前排布。')
   if(!present(values.NWIRE)||out.jMax&&out.branch==null&&!knownDensity){
     out.blocked=true
     return out
   }
   for(const form of out.forms){
     for(const row of source[form]){
       const item=evaluate(row,false)
       if(item?.ok)out.choices[form].push(item)
       if(out.choices[form].length===3)break
     }
   }
   const first=out.choices[rect?'rect':'round'][0]||out.choices[rect?'round':'rect'][0]
   if(!out.current&&first)out.preview=evaluate(first.row,true)
   return out
 }
 root.MMSlotFill={solve,fields,ids,active,sizeOverrides,envelope}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMSlotFill
})(globalThis)
