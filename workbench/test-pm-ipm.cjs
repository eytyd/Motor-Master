// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Tests exercise the magnetic solver directly, independent of ranking.
const assert=require('node:assert/strict')
const I=require('./pm-ipm'),B=require('./pm-materials'),L=require('./pm-losses'),W=require('./winding-layout'),S=require('./pm-section')
const w=W.solve({Q:36,POLES:8,LAYERS:2})
const x={bus:48,rpm:3000,watts:1000,util:90,otherLoss:0,driveEff:96,br:1.15}
function machine(structure){
 const g={structure,rotor:'inner',Q:36,poles:8,bore:56,shaft:16,magnet:3,gap:.48,od:95,stack:52,yoke:5.78,
   slotShape:'rect',slotWidth:2.57,slotDepth:13.72,opening:1.15,arc:.78,bridge:.8,web:.8,vAngle:140,back:19.52}
 return {g,series:24,pitch:w.PITCH,kw:w.kw,mlt:182,resistance:.03,circuit:I.geometry({x,g})}
}

const near=(a,b,t=1e-8,abs=1e-12)=>assert(Math.abs(a-b)<=t*Math.abs(b)+abs,a+' != '+b)
for(const kind of ['flat','vee']){
 const a=machine(kind),{g,circuit:c}=a,p=g.poles/2
 const [A,C]=S.interior(g)
 assert.ok(c.ok)
 near(c.barWidth,Math.hypot(A[0]-C[0],A[1]-C[1]))
 near(c.width,c.barWidth*(kind==='flat'?1:2))
 assert.ok(c.leakFraction>0&&c.leakFraction<1)
 assert.ok(c.bridgeB>0)
 assert.equal(c.webB>0,kind==='vee')
 const at=(id,iq,opts={})=>{
   const r=I.point({x,a,id,iq,...opts})
   assert.ok(r.ok,r.message)
   return r
 }
 const z=at(0,0),s=I.solve({x,a})
 near(z.psiD,z.psiPM)
 near(z.psiD,c.fluxPerMM*g.stack*a.series*w.kw)
 near(z.psiQ,0)
 near(z.torque,0)
 near(z.voltage,s.ke*x.rpm/1000)
 near(z.Ldq,0)
 assert.ok(z.Lq>z.Ld&&z.Ld>z.leakage)
 // Flux balance at the common pole-cap potential, in T mm.
 for(const id of [0,-10,-20,-40])for(const iq of [0,10,25,50]){
   const r=at(id,iq),opposite=at(id,-iq),offset=at(0,iq)
   const mean=Math.sin(c.beta)/c.beta
   const useful=c.cap*(r.Bd*mean+r.u/c.R*(1-4*Math.sin(c.beta)/Math.PI*mean))
   near(c.width*r.magnetB,useful+c.bridgeWidth*r.bridgeB)
   near(r.psiD,offset.psiD+r.Ld*id)
   near(r.psiQ,r.Lq*iq)
   near(r.torque,1.5*p*(r.psiD*iq-r.psiQ*id))
   near(r.torque,r.pmTorque+r.relTorque)
   near(r.relTorque,1.5*p*(r.Ld-r.Lq)*id*iq)
   near(r.psiD,opposite.psiD)
   near(r.psiQ,-opposite.psiQ)
   near(r.Ldq,-opposite.Ldq)
   near(r.torque,-opposite.torque)
   near(r.voltage,Math.sqrt(1.5)*Math.hypot(r.vd,r.vq))
   near(1.5*(r.vd*id+r.vq*iq),r.torque*x.rpm*Math.PI/30+r.copper)
   assert.ok(r.Ldd>0&&r.Lqq>0&&r.Ldd*r.Lqq>r.Ldq*r.Ldq)
 }
 // The two independently differenced cross terms coincide.
 const d=-13,q=34,h=.0001
 const v=at(d,q),dr=at(d+h,q),dl=at(d-h,q),up=at(d,q+h),dn=at(d,q-h)
 near(v.Ldd,(dr.psiD-dl.psiD)/(2*h),1e-6)
 near(v.Lqq,(up.psiQ-dn.psiQ)/(2*h),1e-6)
 near(v.Ldq,(dr.psiQ-dl.psiQ)/(2*h),1e-5)
 near(v.Ldq,(up.psiD-dn.psiD)/(2*h),1e-5)
 assert.ok(Math.abs(v.Ldq)>1e-10)
 near(at(0,0,{rpm:0}).voltage,0)
 near(at(1,0,{rpm:0}).voltage,Math.sqrt(1.5)*a.resistance)

 // Independent fixed-current angle sweep around the optimizer.
 const m=s.loaded,r=s.result
 assert.ok(s.ok&&r.ok&&m.mode==='mtpa')
 assert.ok(m.id<0&&m.iq>0&&m.pmTorque>0&&m.relTorque>0)
 assert.ok(m.advance>0&&m.advance<90)
 for(let angle=0;angle<=90;angle++){
   const t=angle*Math.PI/180
   const v=at(-r.peak*Math.sin(t),r.peak*Math.cos(t))
   assert.ok(v.torque<=m.torque+1e-7)
 }
 near(at(m.id,m.iq).torque,r.electromagneticTorque)
 near(m.torque*x.rpm*Math.PI/30,x.watts)
 near(s.inductance,m.Lq)
 near(s.inductance,s.inductances.main+s.inductances.slot+s.inductances.end+s.inductances.differential)
 const low=I.solve({x,a,bus:30})
 assert.ok(low.ok&&low.result.ok&&low.loaded.mode==='weakening')
 assert.ok(low.loaded.id<m.id&&low.result.current>r.current)
 near(low.result.margin,0,0,1e-6)
 near(low.loaded.torque,m.torque)
 assert.equal(I.solve({x,a,bus:12}).result.ok,false)
 const limits=I.solve({x:{...x,busLimit:1,phaseLimit:1,hzLimit:1},a})
 assert.equal(limits.result.violations.length,3)
 for(const losses of [L.example,L.tableExample]){
   const x2={...x,otherLoss:5,losses}
   const trial=I.solve({x:x2,a})
   assert.ok(trial.ok&&trial.losses.iron>0&&trial.losses.mechanical>0)
   const y=trial.result
   near(y.motorPower,x.watts+5+trial.losses.total+y.copper)
   near(y.motorPower,y.busPower*x.driveEff/100)
   near(trial.loaded.torque*Math.PI*x.rpm/30,y.converted)
 }
 // Reuse a candidate across edits without reusing stale permeances.
 const narrow=at(0,0,{a:{...a,g:{...g,bridge:g.bridge*.65}}})
 assert.ok(narrow.psiPM>z.psiPM&&narrow.leakFraction<z.leakFraction)
 const hotter=at(0,0,{x:{...x,br:x.br*.9}})
 assert.ok(hotter.psiPM<z.psiPM)
 const steel={...B.example,bh:B.example.bh.slice(0,5)}
 assert.equal(I.point({x:{...x,material:steel},a,id:0,iq:0}).error,'range')
 const malformed={...B.example,bh:[[0,0],[1,12],[.9,15]]}
 assert.equal(I.geometry({x:{...x,material:malformed},g}).error,'material')
 for(const bad of [{structure:'spm'},{rotor:'outer'},{bridge:50},{slotWidth:100}]){
   assert.equal(I.point({x,a:{...a,g:{...g,...bad}},id:0,iq:0}).ok,false)
 }
 assert.equal(I.point({x,a,id:-1e5,iq:1e5}).ok,false)
 assert.equal(I.point({x,a,id:NaN,iq:1}).ok,false)
 assert.equal(I.solve({x,a:{...a,control:'six'}}).ok,false)
 assert.equal(I.solve({x,a,bus:0}).ok,false)
 assert.equal(I.solve({x,a,rpm:0}).ok,false)
 assert.equal(I.solve({x,a,watts:1e9}).ok,false)
}
console.log('IPM pole flux, secants, reciprocal Jacobian, current angle, voltage limit, losses and invalid inputs passed')
