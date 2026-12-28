// SPDX-License-Identifier: GPL-3.0-only
// Transfer explicit manual inputs only. The AC editor owns its search defaults.
(function(root){
 'use strict'
 const D=root.MMACDesign||require('./ac-design.js')
 const t=(zh,en)=>root.MMI18n?.lang==='en'?en:zh
 const fields=[
   ['PN','watts','机械功率','Shaft power'],
   ['UN','line','线电压','Line voltage'],
   ['FN','hz','电源频率','Frequency'],
   ['POLES','poles','总极数','Poles'],
   ['INOM','limit','线电流限值','Line current limit'],
   ['DI','bore','定子内径','Stator bore'],
   ['GAP','gap','单边气隙','Radial gap'],
   ['Q','Q','定子槽数','Slots'],
   ['NC','turns','每线圈匝数','Turns per coil'],
   ['PITCH','throw','线圈跨距','Coil pitch'],
   ['RPH','R','相电阻','Phase resistance'],
   ['SLOT_TOP','slotWidth','槽身上宽','Slot width'],
   ['SLOT_OPEN','opening','槽口净宽','Slot opening']
 ]
 const present=v=>v!=null&&!(typeof v==='string'&&!v.trim())&&
   !(typeof v==='object'&&('lo' in v||'hi' in v)&&v.lo==null&&v.hi==null)
 function scalar(v){
   // A non-degenerate interval is never a nominal value.
   if(v&&typeof v==='object'&&v.lo===v.hi)v=v.lo
   return typeof v==='number'||typeof v==='string'&&v.trim()?Number(v):NaN
 }
 function toAC(kind,rotor,values){
   const mode=kind==='im3'?'cage':kind==='synrm'?'synrm':null
   const errors=[],notes=[],data={}
   const d=values||{}
   const has=k=>Object.hasOwn(d,k)&&present(d[k])
   const differs=(k,n)=>has(k)&&scalar(d[k])!==n
   if(!mode||rotor!=='inner'){
     errors.push(t('请选择内转子三相异步电机或同步磁阻电机。','Select an inner-rotor three-phase induction or synchronous reluctance motor.'))
     return {mode,data,notes,errors}
   }
   if(differs('M',3)||has('CONN')&&d.CONN!=='Y'||differs('LAYERS',2)||differs('BRANCH',1)||has('WSEQ'))
     errors.push(t('请核对绕组。方案只支持三相 Y 接、双层、每相单支路和自动分相。','Use a three-phase Y winding, two layers, one path per phase and automatic phase assignment.'))
   if(has('SLOT_SHAPE')&&d.SLOT_SHAPE!=='rect')
     errors.push(t('异步与磁阻方案只支持矩形定子槽。','The AC editor supports rectangular stator slots only.'))
   for(const [source,target,zh,en] of fields){
     if(!has(source))continue
     const v=scalar(d[source]),[min,max,integer]=D.limits[target]
     if(!Number.isFinite(v)){
       errors.push(t(zh+'请填写单一数值。','Enter one value for '+en.toLowerCase()+'.'))
     }else if(v<min||v>max||integer&&!Number.isInteger(v)){
       errors.push(t(zh+'应在 '+min+'–'+max+' 之间'+(integer?'，且为整数。':'。'),
         en+' must be '+(integer?'an integer ':'')+'between '+min+' and '+max+'.'))
     }else data[target]=v
   }
   if(data.poles&&data.poles%2)errors.push(t('总极数须为偶数。','Use an even pole count.'))
   if(data.Q&&data.poles){
     if(data.Q%(3*data.poles))errors.push(t('槽数须是总极数的 3 倍的整数倍。','Slots must be a multiple of three times the pole count.'))
     if(data.throw>data.Q/data.poles)errors.push(t('线圈跨距不能大于整距。','Coil pitch cannot exceed one pole pitch.'))
   }
   if(data.opening>data.slotWidth)errors.push(t('槽口净宽不能超过槽身宽度。','Slot opening cannot exceed slot width.'))
   if(has('DR')&&data.bore&&data.gap){
     const diameter=scalar(d.DR)
     if(!Number.isFinite(diameter)||Math.abs(data.bore-2*data.gap-diameter)>1e-7)
       errors.push(t('请核对定转子直径与气隙，转子外径应等于定子内径减去两倍单边气隙。','Rotor OD must equal the stator bore minus twice the radial gap.'))
   }
   if(errors.length)return {mode,data:{},notes,errors}
   notes.push(t('按三相 Y 接、双层单支路计算，线电流限值等于相电流限值。','The model uses a three-phase Y winding with two layers and one path per phase. Line and phase current limits are equal.'))
   if(has('NN')||has('TN')||has('NMAX'))
     notes.push(t('转速和转矩由方案求解，请与手动页的需求及限速对照。','Compare calculated speed and torque with the manual targets and speed limit.'))
   if(has('DR')&&!(data.bore&&data.gap))
     notes.push(t('转子外径未锁定，请在方案中核对定子内径和气隙。','Rotor OD is not locked. Check the stator bore and air gap in the design.'))
   if(has('SLOT_HEIGHT')||has('SLOT_LIMIT'))
     notes.push(t('槽身高度和机械槽满率上限留在手动页，请另核对含齿尖槽深与槽铜面积比。','Slot body height and mechanical fill limit stay in Manual design. Check total slot depth and copper fill separately.'))
   if(has('RPH'))
     notes.push(t('已指定相电阻，请确认对应的绕组温度。','Phase resistance is fixed. Check the winding temperature.'))
   return {mode,data,notes,errors}
 }
 root.MMACTransfer={toAC}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMACTransfer
})(globalThis)
