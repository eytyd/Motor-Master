// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Independent checks using synthetic curves and the built-in winding solver.
const assert=require('node:assert/strict')
const M=require('./pm-design'),B=require('./pm-materials'),D=require('./pm-dq'),C=require('./pm-load-check'),R=require('./pm-dq-check')
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<1e-14+t*Math.abs(b),a+' vs '+b)
for(const key of ['servo','air']){
 const data={...M.presets[key],magneticModel:'bh',material:B.example,saturationModel:'local'}
 const {x,candidates}=M.generate(data),a=candidates[0],l=a.inductances
 assert.ok(l.local)
 assert.ok(l.shoulderGain>=0&&l.commonGain>=0)
 near(l.active+l.end,l.total)
 near(l.rotorShare*l.active,l.main+l.differential)
 near(l.commonGain+l.shoulderGain,(l.fd-l.fq+l.fq*l.headroom)*(l.sheet+l.throat))
 const N=120000
 let fd=0,fq=0
 for(let i=0;i<N;i++){
   const t=(i+.5)*2*Math.PI/N
   if(Math.abs(Math.cos(t))*l.shoulderDemand<=l.shoulderLimit){
     fd+=2*Math.sin(t)**2/N;fq+=2*Math.cos(t)**2/N
   }
 }
 assert.ok(Math.abs(fd-l.fd)+Math.abs(fq-l.fq)<.00006)
 const I=a.loaded.iq
 const at=(id,iq)=>D.point({x,a,id,iq})
 const orig=at(0,0)
 near(orig.psiD,a.phi*a.kw*a.series)
 near(at(0,I).Lq,a.loaded.Lq)
 const id=-I*.31,iq=.55*I,v=at(id,iq)
 near(v.Ld,(v.psiD-at(0,iq).psiD)/id)
 near(v.torque,.75*a.g.poles*(v.psiD*iq-v.psiQ*id))
 // Use a local step that stays inside the piecewise-linear material segment.
 const h=I*1e-5
 const dq=(at(id,iq+h).psiD-at(id,iq-h).psiD)/(2*h)
 const qd=(at(id+h,iq).psiQ-at(id-h,iq).psiQ)/(2*h)
 near(dq,v.Ldq,2e-6)
 near(qd,v.Ldq,2e-6)
 const fixed={...data,...M.freeze(a)}
 const raw={id,iq,psiD:v.psiD,psiD0:at(0,iq).psiD,psiQ:v.psiQ,Ld:v.Ld,Lq:v.Lq,torque:v.torque,torqueMethod:'flux'}
 const ref=R.bind(fixed,a,'Synthetic',[raw])
 assert.equal(R.clean(ref).points[0].torqueMethod,'flux')
 const shared=M.generate({...fixed,saturationModel:'shared'})
 assert.ok(R.matches(ref,shared.x,shared.candidates[0]))
 assert.ok(!shared.candidates[0].inductances.local)
 assert.ok(!M.generate({...fixed,inductanceModel:'uniform'}).candidates[0].inductances.local)
 const short={...fixed,material:{...B.example,bh:[[0,0],[2.5,3000]]}}
 const f=M.generate(short).candidates[0],prior=M.generate({...short,saturationModel:'shared'}).candidates[0]
 assert.ok(!f.inductances.local)
 near(f.loaded.Lq,prior.loaded.Lq)
 const point={bus:x.bus,rpm:x.rpm,torque:a.result.torque,port:'motor',coilTemp:x.temp,magTemp:60,current:a.result.current}
 const load=C.bind(fixed,a,{tol:5,source:'simulation',points:[point]})
 const replay=C.evaluate(load,x,a).points[0]
 const hot=M.generate({...fixed,magnetTemp:60}).candidates[0]
 near(replay.loaded.Lq,hot.loaded.Lq,1e-7)
 near(replay.loaded.Ldq,hot.loaded.Ldq,1e-7)
}
console.log('Local model: angular quadrature, linkage energy, limits, record isolation, thermal and reciprocity checks passed')
