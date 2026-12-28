// SPDX-License-Identifier: GPL-3.0-only
// Review an exact, fixed PM candidate in the existing manual solver.
// A project stores only the input snapshot. Loads, ratings and measurements
// have different meanings and are never interchanged.
(function(root){
 'use strict'
 const M=root.MMPMDesign||require('./pm-design.js')
 const transfer=root.MMPMTransfer||require('./pm-transfer.js')
 const supplied=v=>v!==''&&v!=null&&!(typeof v==='object'&&v.lo==null&&v.hi==null)
 const equivalent=(a,b)=>a===b||typeof a==='object'&&a&&typeof b==='object'&&b&&a.lo===b.lo&&a.hi===b.hi
 const fields={Q:'Q',POLES:'poles',NC:'turns',PITCH:'pitch',BRANCH:'branch',NWIRE:'strands',DWIRE:'wire',
   SLOT_TOP:'slotWidth',SLOT_OPEN:'opening',SLOT_COAT:'coat',SLOT_LINER:'liner',SLOT_SEP:'sep',SLOT_WEDGE:'wedge',
   SLOT_LIMIT:'fill',SLOT_JMAX:'jMax',ILIM:'busLimit',NMAX:'speedLimit'}
 const estimates=['IP','RPH','SY_KELL','EDRIVE','SHEAR']
 const changed=(d,ref,k)=>!equivalent(d[k],ref[k])
 const linkedKeys=['NN','TN','PN','DI','DS','DR','DRI','GAP','M','CONN','LAYERS','WSEQ','ROUTE','WIRE_FORM','WIRE_H','WIRE_W',
   'SLOT_HEIGHT','SLOT_SHAPE','SLOT_BOTTOM',...Object.keys(fields)]
 function invalidated(review,rotor,d){
   const ref=review.d
   if(rotor===review.rotor&&![...linkedKeys,...estimates].some(k=>changed(d,ref,k)))return []
   return estimates.filter(k=>Number.isFinite(ref[k])&&d[k]===ref[k])
 }
 function fixedInput(data,a){
   return M.clean({...data,...M.freeze(a)})
 }
 function reviewInput(input,kind){
   if(!input||!['pmsm','bldc'].includes(kind))return null
   const legacy=input.magneticModel==null&&!input.material
   if(legacy)input={...input,magneticModel:'linear'}
   if(input.inductanceModel==null)input={...input,inductanceModel:'uniform'}
   if(input.magnetization==null)input={...input,magnetization:'radial'}
   if(input.fieldModel==null)input={...input,fieldModel:'classic'}
   if(input.ipmSearch==null)input={...input,ipmSearch:'fixed'}
   if(!Object.entries(M.choices).every(([k,opts])=>opts.some(([key])=>input[k]===key)))return null
   const required=['bus','dia','rpm',input.demand,'arc','hollow','br','temp','driveEff','util','otherLoss','jMax','fill','coat','liner','sep','wedge']
   if(input.magneticModel==='bh'){
     required.splice(required.indexOf('br'),1)
     required.push('magnetTemp')
   }
   if(!legacy)required.push(input.rotor==='inner'?'rotorBack':'statorYoke')
   if(input.slotShape==='trap')required.push('slotBottom')
   if(!required.every(k=>Object.hasOwn(input,k)&&supplied(input[k])&&String(input[k]).trim()!==''))return null
   const data=M.clean(input)
   if(data.magneticModel==='bh'&&!data.material)return null
   if(data.structure!=='spm'||data.control!==(kind==='pmsm'?'foc':'six')||
      !['inner','outer'].includes(data.rotor)||data.slotShape==='auto'||
      !['Q','poles','bore','stack','pitch','turns','wire','strands','branch','slotWidth','slotDepth','magnet','gap','shaft','od','opening'].every(k=>supplied(data[k])))return null
   if(legacy){
     const a=M.generate(data).candidates[0]
     return a?fixedInput(data,a):null
   }
   return data
 }
 function resolve(input,kind){
   const data=reviewInput(input,kind)
   if(!data)return null
   const out=M.generate(data),a=out.candidates[0]
   if(!a||out.candidates.length!==1)return null
   return {...transfer.toDesign(out.x,a),data,a}
 }
 function toPM(kind,rotor,d,review=null){
   const errors=[],notes=[],used=new Set()
   if(!['pmsm','bldc'].includes(kind)||!['inner','outer'].includes(rotor))return {errors:['请选择径向永磁同步或无刷直流电机。']}
   const foc=kind==='pmsm',outer=rotor==='outer'
   const linked=review?.kind===kind&&review.rotor===rotor
   const base=linked?review.data:{...M.presets.servo,dia:'',mount:outer?'bare':'frame'}
   const input={...base,rotor,control:foc?'foc':'six',structure:'spm'}
   const value=k=>{
     used.add(k)
     const v=d[k]
     if(!supplied(v))return undefined
     if(Number.isFinite(v))return v
     if(Number.isFinite(v.lo)&&v.lo===v.hi)return v.lo
     errors.push(k+' 需在手动页选定一个数值，不能将范围自动取中点。')
   }
   if(!linked)notes.push('按表贴式、三相 Y 接、双层圆线和直驱工况试算。')
   else notes.push('沿用带入复核时的铁心外径、轴、磁钢、叠长和安装条件。手动页已清空的可选尺寸和绕组参数重新搜索。')
   if(d.ROUTE==='gear')errors.push('减速传动的负载轴工况不能直接用作电机轴工况。')
   if(d.ROUTE==='both')notes.push('本次只使用直驱路线，减速器参数留在手动设计。')
   if(d.M!=null&&d.M!==3||d.CONN&&d.CONN!=='Y'||d.LAYERS!=null&&d.LAYERS!==2||d.WIRE_FORM==='rect'||d.WSEQ)
     errors.push('当前生成器只支持三相 Y 接、双层圆线和自动分相，不会替换已有接法或自定义绕组。')
   for(const k of ['ROUTE','M','CONN','LAYERS','WIRE_FORM','SLOT_SHAPE'])used.add(k)
   const power=value('PN'),torque=value('TN')
   let rpm=value('NN')
   if(rpm==null&&power>0&&torque>0)rpm=power*30/(Math.PI*torque)
   if([power,torque,rpm].some(v=>v!=null&&v<=0))errors.push('此处需要正向电动工况，零速保持和制动需另行计算。')
   if(power&&torque&&rpm&&Math.abs(power-torque*rpm*Math.PI/30)>1e-6*power)
     errors.push('连续转矩、功率与转速不一致。请确定两项，清空第三项。')
   input.rpm=rpm??''
   input.demand=torque!=null&&(power==null||base.demand==='torque')?'torque':'watts'
   input.watts=power??'';input.torque=torque??''
   const busKey=foc?'UN':'UDC',bus=d[busKey]
   used.add(busKey)
   input.busMin='';input.bus=''
   if(supplied(bus)){
     if(Number.isFinite(bus))input.bus=bus
     else if(![bus.lo,bus.hi].every(Number.isFinite)||bus.lo>bus.hi)errors.push('请补全带载母线的上下限并核对顺序。')
     else {input.bus=bus.hi;input.busMin=bus.lo}
   }
   const shaftSide=value(outer?'DRI':'DR')
   let bore=value(outer?'DS':'DI'),gap=value('GAP')
   const sign=outer?1:-1
   if(shaftSide!=null){
     if(bore==null&&gap!=null)bore=shaftSide-sign*2*gap
     else if(bore!=null&&gap==null)gap=sign*(shaftSide-bore)/2
     else if(bore==null)errors.push('已给转子工作直径，请再提供定子气隙圆直径或单边气隙。')
     else if(Math.abs(bore+sign*2*gap-shaftSide)>1e-7)errors.push('定转子工作直径与气隙不一致。')
   }
   input.bore=bore??'';input.gap=gap??''
   input.slotShape=d.SLOT_SHAPE||'rect'
   const height=value('SLOT_HEIGHT')
   input.slotDepth=height==null?'':linked&&height===review.d.SLOT_HEIGHT?base.slotDepth:Number((height+.8).toPrecision(15))
   const map={...fields,...(foc?{FMAX:'hzLimit',LFEMAX:'stackMax'}:{}),...(foc&&!outer?{DRMAX:'rotorLimit'}:{}),...(input.slotShape==='trap'?{SLOT_BOTTOM:'slotBottom'}:{})}
   for(const [src,dest] of Object.entries(map)){
     const v=value(src)
     input[dest]=v??M.presets.servo[dest]??''
   }
   if(input.slotShape!=='trap')delete input.slotBottom
   const retained=Object.keys(d).filter(k=>supplied(d[k])&&!used.has(k))
   if(linked&&Object.entries(fields).some(([k,v])=>!supplied(d[k])&&v in M.presets.servo&&Number(base[v])!==M.presets.servo[v]))
     notes.push('已清空的必填工艺项使用模板默认值，请核对。')
   notes.push('相电流、热态相电阻、反电势和损耗由新方案重新计算。手动页的实测值和专项约束仍保存在原页。')
   const data=M.clean(input)
   const needs=['rpm',data.demand,'bus','dia'].filter(k=>!supplied(data[k])).map(k=>M.schema[k][0])
   return {data,linked,errors,notes,needs,retained}
 }
 root.MMPMReuse={fixedInput,reviewInput,resolve,toPM,invalidated,estimates}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMPMReuse
})(globalThis)
