// SPDX-License-Identifier: GPL-3.0-only
// Read-only layer. Neither a selected pole scenario nor the resulting intervals
// enter the measurement set, the constraint solver, or the design transfer.
(function install(root){
 'use strict'
 const node=typeof module!=='undefined'&&module.exports
 const catalog=node?require('./catalog-ranges.js'):root.MMCatalogRanges
 const peers=node?require('./peer-ranges.js'):root.MMPeerRanges
 const drones=node?require('./drone-ranges.js'):root.MMDroneRanges
 const span=x=>Number.isFinite(x)?{lo:x,hi:x}:x
 const positive=x=>Number.isFinite(x?.lo)&&Number.isFinite(x.hi)&&x.hi>=x.lo&&x.lo>0
 const order='NN TN INOM ETAN MASS J BIMAX KT KV PN IM_SN_RATED COSPHI DI DS LSTACK LFE DR GAP Q'.split(' ')
 const grades=['低','较低','中等']
 const rank=id=>order.includes(id)?order.indexOf(id):order.length
 const guide={
   im3:'可补充额定轴功率和极数、频率，或输入定子内径和极数。已知系列、冷却方式时请一并核对。',
   im1:'电容运转笼型机可用定子铁心内径或外径初估另一尺寸。',
   pmsm:'可补充额定转矩和定子内径，或用功率、转速对照同系列目录。',
   bldc:'无人机外转子可尝试输入 Kv 和最高电池电压。用途、绕组和电流口径不同会影响可比性。',
   dc:'可补充电机外径和额定电压，查找尺寸相近的同类机。',
   axial:'仅对照定转子组合相同的样本。可补充功率、转速或有效半径。',
   linear:'仅对照直线电机。可补充连续推力、峰值推力或机身尺寸。'
 }
 function handbook(exp,k,kind){
   const rows=[],d=span(k.DI),s=span(k.DS),t=span(k.TN),p=span(k.POLES)
   function add(ref,id,method,calc,note){
     const r=exp.design?.find(x=>x.id===ref)
     if(!positive(r)||r.hi===r.lo)return
     const [lo,hi]=calc(r.lo,r.hi)
     rows.push({id,lo,hi,method,grade:'低',n:0,refs:[ref],
       reason:'设计初选经验，缺少该机型实测误差分布。',note:note+'。'+r.condition,
       formula:r.name+'取 '+r.lo+'～'+r.hi+(r.unit==='1'?'':' '+r.unit)+'。'+r.formula})
   }
   if(kind==='im1'){
     const scope='假设为单相电容运转笼型电机'
     if(positive(s))add('D0057','DI','定子内外径比',(a,b)=>[a*s.lo,b*s.hi],scope)
     if(positive(d))add('D0057','DS','定子内外径比',(a,b)=>[d.lo/b,d.hi/a],scope)
   }
   if(kind==='im3'&&positive(d)&&positive(p)&&p.lo===p.hi){
     for(const [ref,goal] of [['D0004','偏重成本'],['D0005','偏重功率因数']])
       add(ref,'LSTACK','叠长初选 · '+goal,(a,b)=>[a*Math.PI*d.lo/p.lo,b*Math.PI*d.hi/p.lo],
         '三相异步内转子，'+p.lo+' 极。按不同设计目标分别试算')
   }
   if(kind==='pmsm'&&positive(d)&&positive(t)){
     const length=(T,D,sigma)=>2e9*T/(Math.PI*D*D*sigma)
     add('D0117','LFE','气隙切应力初选',(a,b)=>[length(t.lo,d.hi,b),length(t.hi,d.lo,a)],
       '正弦永磁同步内转子，按额定轴转矩近似电磁转矩，忽略机械损耗。仅估算电磁有效长度')
   }
   return rows
 }
 function seriesBands(db,core){
   const rows=[]
   for(const r of core.results||[])for(const x of r.nodes||[]){
     if(x.source!=='经验')continue
     const m=db.models?.find(m=>m.id===x.rule&&m.target===r.id)
     if(!m||m.nFrame<2||!Number.isFinite(m.p90))continue
     rows.push({id:r.id,lo:x.lo,hi:x.hi,method:m.series+' 尺寸回归',formula:x.formula,
       reason:m.n+' 个型号，按机座留组的相对误差中位数 '+m.med+'%，P90 为 '+m.p90+'%。',
       note:x.note,refs:[m.id],n:m.n,grade:m.nFrame>=6&&m.p90<=20?'中等':m.p90<=35?'较低':'低'})
   }
   return rows
 }
 function group(rows,core,joint){
   const groups=new Map()
   for(const row of rows){
     const id=row.id,d=joint?.ranges?.[id],hard=core.byId?.[id]
     if(!positive(row)||row.lo===row.hi||core.known[id]!=null||hard?.kind==='公式'||hard?.conflict)continue
     // Never truncate a published empirical band to resemble a validated fit.
     if(d&&(d.lo===d.hi||row.lo<d.lo-1e-8||row.hi>d.hi+1e-8||
        d.discrete&&row.values?.some(v=>!d.discrete.includes(v))))continue
     if(!groups.has(id))groups.set(id,{id,rows:[]})
     groups.get(id).rows.push({...row})
   }
   for(const item of groups.values()){
     const rows=item.rows
     item.different=rows.some((a,i)=>rows.slice(i+1).some(b=>a.lo>b.hi||a.hi<b.lo||
       a.values&&b.values&&!a.values.some(v=>b.values.includes(v))))
     rows.sort((a,b)=>grades.indexOf(b.grade)-grades.indexOf(a.grade))
     if(item.different)for(const r of rows)r.grade='低'
   }
   return [...groups.values()].sort((a,b)=>rank(a.id)-rank(b.id))
 }
 function estimate(db,exp,core,kind,opts={}){
   const empty=hint=>({items:[],hint})
   if(kind==='unknown')return empty('请先选定电机类型，避免跨机型推测。')
   if(Object.keys(core.invalid||{}).length||core.conflicts?.length||core.issues?.length||opts.joint?.status==='infeasible')
     return empty('请先处理输入或工况冲突，已暂停样本和经验推测。')
   if(opts.experience===false&&opts.samples===false)return empty('经验和样本均已关闭。可在“推断依据”中重新勾选。')
   const k={...core.known},rows=[],outer=opts.rotor==='outer'
   // Only unambiguous direct formulae can supply missing inputs to a model.
   for(const id of ['PN','TN','NN','POLES','DI','DS','NS_N']){
     const r=core.byId?.[id]
     if(k[id]==null&&r?.kind==='公式'&&!r.conflict&&r.value!=null)k[id]=r.value
   }
   const allowTrial=kind==='im3'&&!outer&&opts.experience!==false&&!opts.series&&
     k.POLES==null&&k.PP==null&&k.NN==null&&k.NS_N==null&&(k.PN!=null||k.DI!=null)&&
     (k.DI!=null||k.FN==null||span(k.FN).lo===50&&span(k.FN).hi===50)
   const assumedPoles=allowTrial?[2,4,6,8].includes(opts.scenarioPoles)?opts.scenarioPoles:4:null
   const trial=assumedPoles?{...k,POLES:assumedPoles}:k
   if(opts.experience!==false&&!outer){
     const empirical=[...catalog.estimate(exp,trial,kind,opts),...handbook(exp,trial,kind)]
     for(const row of empirical){
       if(assumedPoles){
         row.assumedPoles=assumedPoles
         row.note='假设 '+assumedPoles+' 极。'+row.note
         row.grade='低'
         row.reason+='。极数尚未确认。'
       }
       rows.push(row)
     }
     rows.push(...seriesBands(db,core))
   }
   if(opts.samples!==false){
     rows.push(...peers.estimate(db,k,kind,opts),...drones.estimate(k,kind,{...opts,droneSamples:db.droneSamples||[]}))
   }
   const items=group(rows,core,opts.joint)
   const tip=outer&&kind!=='bldc'?'外转子仅使用结构已核实的同类样本。':guide[kind]||'可补充额定工况或实测外形尺寸。'
   return {items,assumedPoles,hint:items.length?'':'当前没有适用的区间。'+tip}
 }
 root.MMReferenceRanges={estimate}
 if(node)module.exports=root.MMReferenceRanges
})(globalThis)
