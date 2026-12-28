// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./ac-design'),F=require('./ac-fem'),X=require('./ac-motion')
const close=(x,y,t=1e-8)=>assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=t*Math.max(1,Math.abs(y)),x+' ≠ '+y)
const base={od:108,bore:62,stack:74,shaft:16,gap:.4,Q:12,poles:4,turns:25,slotDepth:13,slotWidth:7,opening:2.3,tip:.8}
const im={...base,structure:'cage',bars:8,barDepth:8,barWidth:4.5,barBridge:.7,barOpening:1.2}
const rel={...base,structure:'synrm',layers:2}
const go=(x,options)=>{const z=F.solve({x,options});assert.ok(z.ok,z.error);return z}
const sum=(A,f)=>A.reduce((s,v)=>s+f(v),0)
const gcd=(a,b)=>b?gcd(b,a%b):a
const K=4,J=3
for(const [bars,poles] of [[8,4],[10,4],[20,4],[18,4],[26,6],[30,8],[32,6],[42,6],[72,8]]){
 const g={structure:'cage',bars,poles}
 const f=60,slip=.04,G=X.transform(g,J,f,slip)
 const cycle=F.numerics.period(g,K)
 close(cycle.span,360*gcd(bars,3*poles)/(3*poles*bars))
 assert.ok(Math.abs(cycle.phase)<=Math.PI/K/2+1e-11)
 // Signed speed operator must reproduce every represented travelling
 // wave, including negative orders. This tests the whole dense matrix.
 for(const {n,c,s,relative} of G.modes){
   close(relative,2*Math.PI*f*(1-n*(1-slip)*2/poles))
   for(let i=0;i<G.N;i++){
     let u=0,v=0
     for(let j=0;j<G.N;j++){
       u+=G.re[i][j]*c[j]-G.im[i][j]*s[j]
       v+=G.im[i][j]*c[j]+G.re[i][j]*s[j]
     }
     close(u,relative*c[i],1e-7);close(v,relative*s[i],1e-7)
   }
 }
}
assert.equal(F.solve({x:im,options:{physics:'bad'}}).error,'physics')
for(const options of [{samples:1},{samples:9},{full:true}])assert.equal(X.solve({x:im,options}).error,'motion')
assert.equal(X.solve({x:rel}).error,'motion')
assert.equal(X.solve({x:im},()=>false).error,'cancelled')
assert.equal(F.refine({...D.prepare(im),options:{physics:'moving',samples:3}}).error,'options')
for(const post of [.01,120])assert.ok(!D.prepare({...rel,post}).ok)
const post=1.2,images=D.prepare({...rel,post}),bare=D.prepare(rel)
assert.equal(images.ok,true)
assert.equal(Number(D.freeze(images.a).post),post)
assert.equal(D.section(images.a.g).barriers.length,2*rel.layers*rel.poles)
const cond={current:4.2,angle:52,position:1.03}
const withPost=go({...rel,post},cond),withoutPost=go(rel,cond)
const dArea=post*rel.poles*sum(bare.a.g.barriers,b=>b.inner)
close(withoutPost.mesh.barrierArea-withPost.mesh.barrierArea,dArea,.00025)
assert.ok(withPost.mesh.ribArea>0&&withPost.mesh.bridgeArea>0&&withPost.mesh.refinedIron>0)
assert.ok(withPost.field.region.includes(9)&&withPost.field.region.includes(10))
for(const name of ['bridge','rib','rotor','tooth','yoke']){
 const s=withPost.summary
 assert.ok(s[name+'PeakT']>0&&s[name+'MuDiff']>0)
 assert.ok(s[name+'Fraction']>=0&&s[name+'Fraction']<=1)
}
assert.ok(Math.abs(withPost.summary.Lq-withoutPost.summary.Lq)>1e-8)
close(withPost.summary.harmonicTorque,sum(withPost.gapModes,v=>v.torque))
assert.ok(Math.abs(withPost.summary.stressTorque-withPost.summary.harmonicTorque)>1e-10)
const common={samples:J,phases:K,hz:50,current:3.25,slip:.047,field:false,linearMuR:500}
const run=(x,extra)=>go(x,{...common,...extra})
const locked=run(im,{slip:1}),lockedMotion=run(im,{physics:'moving',slip:1})
for(const k of ['barCu','ringCu','voltage','powerGap','stressTorque','psiD','psiQ'])close(locked.summary[k],lockedMotion.summary[k],1e-7)
close(lockedMotion.summary.output,0)
for(const z of [locked,lockedMotion]){
 const s=z.summary
 close(s.barCu,sum(z.barModes,v=>v.barCu))
 close(s.ringCu,sum(z.barModes,v=>v.ringCu))
 close(s.harmonicTorque,sum(z.gapModes,v=>v.torque))
 close(s.fundamentalTorque+s.spaceHarmonicTorque,s.harmonicTorque)
 assert.ok(s.modalLossResidual<1e-9&&s.kcl<1e-8)
}
const synchronous=run(im,{physics:'moving',slip:0})
assert.ok(synchronous.summary.rotorCu>0)
const main=synchronous.barModes.find(v=>v.order===im.poles/2)
close(main.relativeHz,0);close(main.current,0,1e-7)
assert.ok(synchronous.summary.powerTorque<0)
function verify(z){
 const s=z.summary,m=z.diagnostic.motion
 assert.equal(z.diagnostic.method,'spatial-slip-coupled')
 assert.ok(m.modalLossResidual<1e-9&&m.powerBalance<1e-8&&m.rotorBalance<2e-4)
 assert.ok(z.barModes.some(v=>v.relativeHz<0&&v.barCu>0))
 assert.ok(z.barModes.every(v=>v.relativeHz===v.appliedHz))
 close(s.powerTorque,sum(z.barModes,v=>v.torque))
 close(s.powerGap,sum(z.barModes,v=>v.powerGap))
 close(s.rotorCu,sum(z.barModes,v=>v.emfPower),2e-4)
 close(s.powerGap,s.rotorCu+s.powerTorque*s.rpm*Math.PI/30)
 close(s.harmonicTorque,sum(z.gapModes,v=>v.torque))
 assert.ok(Math.abs(s.stressTorque-s.harmonicTorque)>1e-9)
}
verify(synchronous)
verify(run({...im,bars:10},{physics:'moving'}))
const nonlinear=run(im,{physics:'moving',linearMuR:undefined})
verify(nonlinear)
const stationary=run(im,{linearMuR:undefined})
assert.ok(stationary.barModes.every(v=>v.appliedHz===common.hz*common.slip))
assert.ok(stationary.barModes.some(v=>v.relativeHz!==v.appliedHz))
assert.ok(Math.abs(nonlinear.summary.rotorCu-stationary.summary.rotorCu)>.0001)
assert.ok(Math.abs(nonlinear.summary.powerTorque-nonlinear.summary.stressTorque)>1e-9)
assert.ok(Math.abs(nonlinear.summary.powerGap-nonlinear.summary.rotorCu/common.slip)>1e-8)
console.log('AC spatial modes, signed slip, motion, cage power and SynRM post checks passed')
