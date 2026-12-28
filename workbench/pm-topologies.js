// SPDX-License-Identifier: GPL-3.0-only
// Radial PM strategy adapters. Geometry quantities in mm, flux in Wb,
// and rotor currents in phase-peak A. No implicit fallback to surface PM.
(function(root){
 'use strict'
 const engine=root.MMMotorPlatform||require('./motor-platform.js')
 const magnetic=root.MMPMMagnetic||require('./pm-magnetic.js')
 const inductors=root.MMPMInductance||require('./pm-inductance.js')
 const operating=root.MMPMOperating||require('./pm-operating.js')
 const drive=root.MMPMDrive||require('./pm-drive.js')
 const dq=root.MMPMDQ||require('./pm-dq.js')
 const ipm=root.MMPMIPM||require('./pm-ipm.js')
 const section=root.MMSection||require('./pm-section.js')
 const pi=Math.PI,sq=x=>x*x
 function surfaceGeometry({x,g,D,Bg,tooth,usefulY}){
   const {bore,poles,Q,arc,magnet,gap,back}=g
   const polar=x.fieldModel!=='classic',muR=x.material?.muR??1.05
   if(D==null)D=bore+(g.rotor==='outer'?gap:-gap)
   if(Bg==null)Bg=.86*x.br*magnet/(magnet+muR*1.15*gap)
   if(tooth==null)({tooth,usefulY}=section.slotLimits(g))
   const circuit=polar||x.material?magnetic.operating({fieldModel:x.fieldModel,emfModel:x.emfModel,magnetization:x.magnetization,g,br:x.br,muR,bh:x.material?.bh,tooth,usefulY}):null
   if(circuit&&!circuit.ok)return {ok:false,message:circuit.error}
   if(circuit)Bg=circuit.Bg
   const toothB=circuit?.toothB??Bg*pi*D/(Q*tooth*.95)
   const yokeB=circuit?.yokeB??Bg*arc*pi*D/(2*poles*Math.min(usefulY,back)*.95)
   if(toothB>1.95||yokeB>1.9)return {ok:false,message:'初估齿或轭磁密超过模板筛选值'}
   const fluxPerMM=(polar?2*circuit.B1*bore:8/pi*Bg*Math.sin(arc*pi/2)*D)/poles*1e-6
   return {ok:true,Bg,toothB,yokeB,circuit,fluxPerMM}
 }
 function surfaceSolve({x,a,bus=x.busMin??x.bus}){
   const {g,kw,series:N,pitch,circuit,mlt,resistance,ke,phi,control}=a
   const p=g.poles/2,D=g.bore+(g.rotor==='outer'?g.gap:-g.gap)
   const inductances=a.inductances??(circuit?.polar?inductors.solve({g,series:N,kw,model:x.inductanceModel,saturationModel:x.saturationModel,circuit,bh:x.material?.bh,Bg:circuit.Bg,pitch,muR:x.material?.muR??1.05,carter:circuit.carter,mlt}):null)
   if(inductances&&!inductances.ok)return {ok:false,message:'分项电感计算超出支持的槽型或绕组范围'}
   const inductance=inductances?.total??1.18*3/pi*4e-7*pi*(D*.001)*g.stack*sq(N*kw/p)/(1.15*g.gap+g.magnet/(x.material?.muR??1.05))
   const point=x.fieldModel==='loaded'?operating.solve({x,a:{...a,inductances},bus}):null
   if(point&&!point.ok)return point
   const losses=point?point.losses:a.losses
   const result=point?.result??drive.solve({control,rpm:x.rpm,watts:x.watts,bus,phaseLimit:x.phaseLimit,busLimit:x.busLimit,hzLimit:x.hzLimit,poles:g.poles,resistance,ke,inductance,util:x.util/100,driveEff:x.driveEff/100,otherLoss:x.otherLoss+(losses?.total??0)})
   return {ok:true,phi,ke,inductance,inductances,loaded:point?.loaded,losses,result}
 }
 function interiorGeometry({x,g}){
   const check=section.checkIPM(g)
   if(check)return {ok:false,message:check}
   const circuit=ipm.geometry({x,g})
   if(!circuit.ok)return circuit
   const {fluxPerMM,Bg,toothB,yokeB}=circuit
   return {ok:true,circuit,fluxPerMM,Bg,toothB,yokeB}
 }
 const surface={id:'spm',family:'radial-pm',rotors:['inner','outer'],controls:['foc','six'],
    features:['surface','distributed','field','bench'],geometry:surfaceGeometry,solve:surfaceSolve,point:dq.point}
 const interior={family:'radial-pm',rotors:['inner'],controls:['foc'],features:['interior','mtpa'],
    geometry:interiorGeometry,solve:ipm.solve,point:ipm.point}
 const platform=engine.create([surface,{...interior,id:'flat'},{...interior,id:'vee',features:[...interior.features,'split']}])
 root.MMPMTopologies=platform
 if(typeof module!=='undefined'&&module.exports)module.exports=platform
})(globalThis)
