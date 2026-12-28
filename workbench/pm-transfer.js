// SPDX-License-Identifier: GPL-3.0-only
// Copy a selected surface-PM candidate into the independent drive design.
// Keep derived quantities out of the input set whenever that solver can
// recompute them. In particular, do not fix both ends of a radial air gap.
(function(root){
 'use strict'
 const positive=x=>Number.isFinite(x)&&x>0
 const whole=x=>Number.isSafeInteger(x)&&x>0
 const similar=(a,b)=>Math.abs(a-b)<=1e-10*Math.max(Math.abs(a),Math.abs(b))
 function toDesign(x,a){
   const g=a?.g,r=a?.result
   if(!x||x.structure!=='spm'||g?.structure!=='spm'||!r?.ok||
      !['inner','outer'].includes(g.rotor)||!['foc','six'].includes(a.control))
     throw new TypeError('请选择已通过工作点初筛的表贴永磁方案。')
   const foc=a.control==='foc',outer=g.rotor==='outer',torque=x.demand==='torque'
   const kind=foc?'pmsm':'bldc',shape=g.slotShape??'rect',low=x.busMin??x.bus
   const diameter=g.bore+(outer?2:-2)*g.gap
   const height=Number((g.slotDepth-.8).toPrecision(14))
   const wedge=x.wedge??0
   if(![g.Q,g.poles,a.pitch,a.turns,a.strands,a.branch].every(whole)||
      ![x.rpm,x.watts,x.bus,low,x.fill,x.jMax,g.bore,g.gap,g.stack,g.slotWidth,g.opening,height,
        diameter,a.wire,r.current,r.torque,a.resistance,r.systemEfficiency,r.hz,r.busCurrent].every(positive)||
      ![wedge,x.coat,x.liner,x.sep].every(v=>Number.isFinite(v)&&v>=0)||
      !['rect','trap','u'].includes(shape)||(shape==='trap'&&!positive(g.slotBottom))||
      low>x.bus||!Number.isFinite(x.temp)||(foc&&!positive(a.ke))||
      (torque&&!positive(x.torque))||[x.busLimit,x.hzLimit,x.stackMax,x.phaseLimit].some(v=>v!=null&&!positive(v)))
     throw new TypeError('候选的工况、几何或绕组参数不完整，请重新生成方案。')
   if((x.rotor!=='auto'&&x.rotor!==g.rotor)||(x.control!=='auto'&&x.control!==a.control)||
      (x.slotShape!=null&&x.slotShape!=='auto'&&x.slotShape!==shape)||
      !similar(r.hz,x.rpm*g.poles/120)||!similar(r.torque,torque?x.torque:30*x.watts/(Math.PI*x.rpm))||
      !similar(r.busCurrent*low,x.watts/r.systemEfficiency))
     throw new TypeError('候选与当前工作点不一致，请重新生成方案。')

   // UN is the PMSM design's available DC link, not the AC nameplate UN.
   // Copy the requested independent shaft quantities only. Both drive
   // models give phase RMS current and a winding resistance at x.temp.
   const d={
     NN:x.rpm,[torque?'TN':'PN']:torque?x.torque:x.watts,
     [foc?'UN':'UDC']:low<x.bus?{lo:low,hi:x.bus}:x.bus,
     EDRIVE:100*r.systemEfficiency,[outer?'DS':'DI']:g.bore,GAP:g.gap,
     Q:g.Q,POLES:g.poles,M:3,CONN:'Y',LAYERS:2,PITCH:a.pitch,NC:a.turns,BRANCH:a.branch,
     WIRE_FORM:'round',NWIRE:a.strands,DWIRE:a.wire,IP:r.current,RPH:a.resistance,
     SLOT_SHAPE:shape,SLOT_TOP:g.slotWidth,SLOT_HEIGHT:height,SLOT_OPEN:g.opening,
     SLOT_WEDGE:wedge,SLOT_LINER:x.liner,SLOT_SEP:x.sep,SLOT_COAT:x.coat,
     SLOT_LIMIT:x.fill,SLOT_JMAX:x.jMax
   }
   if(shape==='trap')d.SLOT_BOTTOM=g.slotBottom
   if(x.busLimit!=null)d.ILIM=x.busLimit
   if(x.speedLimit!=null)d.NMAX=x.speedLimit
   if(x.rotorLimit!=null&&foc&&!outer)d.DRMAX=x.rotorLimit
   const notes=[
     '按直驱带入轴端'+(torque?'转矩':'功率')+'、转速及带载直流母线'+(low<x.bus?'电压范围':'电压')+'。保留原方案，后续修改各自独立。',
     '相电流有效值、'+x.temp+' ℃ 热态相电阻和母线至轴端合计效率均为初算值。修改工况或绕组后需重新核对。'
   ]
   if(x.material)notes.push('磁钢按 '+x.magnetTemp+' ℃ 计算，开路磁通来自铁心 B-H 曲线。材料和温度随复核来源保存，带回永磁方案时沿用。')
   const omitted=[]
   if(x.rotorLimit!=null&&(!foc||outer))omitted.push('转子工作面直径上限 '+x.rotorLimit+' mm')
   if(foc){
     d.ROUTE='direct'
     d.SY_KELL=a.ke
     // Reconstruct only the assumed loading that reproduces this stack in
     // the original D²L equation, using its rotor-side working diameter.
     d.SHEAR=2e6*r.torque/(Math.PI*diameter*diameter*g.stack)
     if(x.hzLimit!=null)d.FMAX=x.hzLimit
     if(x.stackMax!=null)d.LFEMAX=x.stackMax
     notes.push('线间基波 Ke 和平均切向应力均为初算值。应力按轴端转矩、转子工作直径和 '+g.stack+' mm 叠长反算，允许负荷仍需验证。')
   }else{
     notes.push('六步换相的导通线间平台常数与基波 Ke 定义不同，保留在永磁方案中。')
     if(x.hzLimit!=null)omitted.push('基波上限 '+x.hzLimit+' Hz')
     if(x.stackMax!=null)omitted.push('叠长上限 '+x.stackMax+' mm')
   }
   if(x.phaseLimit!=null)omitted.push('相电流有效值上限 '+x.phaseLimit+' A')
   if(omitted.length)notes.push(omitted.join('、')+' 仅在永磁方案中校核。')
   return {kind,rotor:g.rotor,d,notes}
 }
 root.MMPMTransfer={toDesign}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMPMTransfer
})(globalThis)
