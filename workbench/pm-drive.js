// SPDX-License-Identifier: GPL-3.0-only
// Steady motoring at a single shaft operating point. Both models use a
// balanced three-phase Y winding. No weakening, commutation overlap or ripple.
(function(root){
  'use strict'
  const empty=v=>v==null||v===''
  const positive=v=>Number.isFinite(v)&&v>0
  const nonnegative=v=>Number.isFinite(v)&&v>=0
  const exceeds=(value,limit)=>!empty(limit)&&value>limit*(1+8*Number.EPSILON)

  function solve(x){
    const errors=[],violations=[]
    const invalid={ok:false,errors,violations}
    if(!x||typeof x!=='object'||Array.isArray(x)){
      errors.push('请提供电机参数和工作点。')
      return invalid
    }
    const {control,rpm,watts,bus,phaseLimit,busLimit,hzLimit,poles,resistance,
      ke,inductance,util,otherLoss,driveEff}=x
    const foc=control==='foc'
    if(!foc&&control!=='six')errors.push('请选择正弦 FOC 或 120° 六步换相。')
    if(!positive(rpm))errors.push('带载转速须大于零，零速保持须给定转矩。')
    if(!positive(watts))errors.push('请填写正的轴输出功率。')
    if(!positive(bus))errors.push('带载母线电压须大于零。')
    if(!Number.isSafeInteger(poles)||poles<2||poles%2)errors.push('总极数须为正偶数。')
    if(!positive(ke))errors.push('反电势常数 Ke 须大于零，并与驱动方式匹配。')
    if(!nonnegative(resistance))errors.push('热态相电阻须为非负数，单位 Ω。')
    if(foc&&!empty(inductance)&&!nonnegative(inductance))errors.push('交轴电感须为非负数，单位 H。')
    if(!positive(util)||util>1)errors.push('可用电压比例须大于 0 且不超过 1。')
    if(!positive(driveEff)||driveEff>1)errors.push('逆变器效率须大于 0 且不超过 1。')
    if(!nonnegative(otherLoss))errors.push('等效轴侧附加损耗须为非负数，单位 W。')
    if(!empty(phaseLimit)&&!nonnegative(phaseLimit))errors.push('相电流有效值上限须为非负数。')
    if(!empty(busLimit)&&!nonnegative(busLimit))errors.push('母线平均电流上限须为非负数。')
    if(!empty(hzLimit)&&!nonnegative(hzLimit))errors.push('基波频率上限须为非负数。')
    if(errors.length)return invalid

    const omega=rpm*(Math.PI/30),hz=rpm*poles/120
    const converted=watts+otherLoss
    // Ke in V/(kr/min) is either the fundamental line RMS or the active
    // line pair's flat top. Converted power equals sqrt(3) E I or E Iflat.
    const emf=ke*rpm/1000
    const rmsOrFlat=converted/(foc?Math.sqrt(3)*emf:emf)
    const current=foc?rmsOrFlat:rmsOrFlat*Math.sqrt(2/3)
    const peak=foc?Math.SQRT2*current:rmsOrFlat
    const copper=foc?3*current*current*resistance:2*peak*peak*resistance
    const motorPower=converted+copper,busPower=motorPower/driveEff
    const busCurrent=busPower/bus
    const available=foc?util*bus/Math.SQRT2:util*bus
    const voltageFloor=emf+(foc?Math.sqrt(3)*current:2*peak)*resistance
    // With id=0 the inductive drop is in quadrature. A missing Lq still
    // permits current and loss checks, but cannot certify loaded voltage.
    const missingL=foc&&empty(inductance)
    const voltage=!foc?voltageFloor:missingL?null:
      Math.hypot(voltageFloor,Math.sqrt(3)*2*Math.PI*hz*inductance*current)
    const margin=missingL?null:available-voltage
    const result={
      torque:watts/omega,electromagneticTorque:converted/omega,hz,emf,current,peak,
      converted,copper,motorPower,busPower,driveLoss:busPower-motorPower,busCurrent,
      voltageFloor,voltage,available,margin,efficiency:watts/motorPower,
      systemEfficiency:watts/busPower
    }
    if(!foc){
      result.duty=voltage/bus // required ideal duty, even if beyond the available range
      result.commutationHz=6*hz
    }
    if(Object.values(result).some(v=>v!==null&&!Number.isFinite(v))||
       !(hz>0&&emf>0&&current>0&&available>0&&busCurrent>0&&result.torque>0)){
      errors.push('工作点超出计算范围，请核对单位和数值。')
      return invalid
    }
    if(missingL)errors.push('缺少交轴电感，无法确定带载电压和余量。')
    if(exceeds(current,phaseLimit))violations.push('相电流超限')
    if(exceeds(busCurrent,busLimit))violations.push('母线电流超限')
    if(exceeds(hz,hzLimit))violations.push('基波频率超限')
    if(exceeds(voltage??voltageFloor,available))violations.push('驱动电压超限')
    return {ok:!errors.length&&!violations.length,errors,violations,...result}
  }
  const api={solve}
  root.MMPMDrive=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
