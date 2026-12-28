// SPDX-License-Identifier: GPL-3.0-only
// Common motoring operating point. Re-evaluate current, iron losses and
// magnetic loading together. Recorded data never enters these equations.
(function(root){
 'use strict'
 const field=root.MMPMLoaded||require('./pm-loaded.js')
 const loss=root.MMPMLosses||require('./pm-losses.js')
 const drive=root.MMPMDrive||require('./pm-drive.js')
 const diagnostics={
   tableFrequency:'基波频率超出铁损表范围',tableTooth:'齿部磁密超出铁损表范围',tableYoke:'定子轭磁密超出铁损表范围',
   loss:'分项损耗计算所需的尺寸或磁密无效。',loadedRange:'带载齿轭磁密超出 B-H 曲线，未作外推。',
   loadedField:'带载磁路无法求解，请核对绕组与磁路。',loadedBalance:'带载电流与铁损迭代未收敛。',flux:'带载齿或轭磁密超过初筛上限'
 }
 const fail=error=>({ok:false,error,message:diagnostics[error]})
 function solve({x,a,circuit=a.circuit,ke=a.ke,resistance=a.resistance,rpm=x.rpm,watts=x.watts,bus=x.busMin??x.bus}){
   const {control,g}=a,hz=rpm*g.poles/120
   // Initial current only uses shaft demand and explicit residual losses.
   const oc=ke*rpm/1000,unit=oc*(control==='six'?Math.sqrt(1.5):Math.sqrt(3))
   if(!(unit>0&&Number.isFinite(unit)))return fail('loadedField')
   let current=(watts+x.otherLoss)/unit
   for(let iterations=1;iterations<=32;iterations++){
     const loaded=field.solve({x,a,current,circuit})
     if(!loaded.ok)return fail(loaded.error==='curve'?'loadedRange':'loadedField')
     const losses=x.losses?loss.solve({settings:x.losses,g,lossModel:x.lossModel,toothPath:circuit.toothPath,toothB:loaded.toothB,
       statorB:loaded.statorB,yokeB:loaded.yokeB,hz,rpm}):null
     if(losses&&!losses.ok){
       const code=losses.errors[0]
       return fail(Object.hasOwn(diagnostics,code)?code:'loss')
     }
     const otherLoss=x.otherLoss+(losses?.total??0)
     const next=(watts+otherLoss)/(unit*loaded.torqueFactor)
     if(!Number.isFinite(next)||next<=0)return fail('loadedBalance')
     if(Math.abs(next-current)<=1e-10*Math.max(1e-9,current)){
       const result=drive.solve({control,poles:g.poles,rpm,watts,bus,resistance,
         ke:ke*loaded.torqueFactor,inductance:loaded.Lq,otherLoss,
         util:x.util/100,driveEff:x.driveEff/100,phaseLimit:x.phaseLimit,busLimit:x.busLimit,hzLimit:x.hzLimit})
       if(result.errors.length)return fail('loadedField')
       const powerResidual=loaded.torque*rpm*Math.PI/30-result.converted
       if(!Number.isFinite(powerResidual)||Math.abs(powerResidual)>1e-8*result.converted)return fail('loadedBalance')
       // Keep Ke and EMF on the no-load convention used by validation.
       result.loadedEmf=result.emf
       result.emf=oc
       if(loaded.toothB>1.95||loaded.yokeB>1.9){
         result.ok=false
         result.violations.push(diagnostics.flux)
       }
       return {ok:true,loaded:{...loaded,iterationsCurrent:iterations,powerResidual},result,losses}
     }
     current=next
   }
   return fail('loadedBalance')
 }
 const api={solve,diagnostics}
 root.MMPMOperating=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
