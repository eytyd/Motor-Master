// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Independent validation without finite-element values or vendor material.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const M=require('./pm-design'),B=require('./pm-materials'),D=require('./pm-dq'),C=require('./pm-load-check'),L=require('./pm-spatial')
const near=(x,y,t=2e-7,e=1e-13)=>assert.ok(Math.abs(x-y)<e+t*Math.abs(y),x+' vs '+y)
const browser={}
for(const name of ['winding-layout','pm-section','pm-network','pm-spatial-spectrum','pm-spatial','pm-loaded','pm-dq'])
 vm.runInNewContext(fs.readFileSync(require.resolve('./'+name+'.js'),'utf8'),browser)
const json=v=>JSON.parse(JSON.stringify(v))
for(const key of ['servo','air']){
 const data={...M.presets[key],magneticModel:'bh',material:B.example}
 const {x,candidates}=M.generate(data),a=candidates[0],l=a.inductances,c=a.circuit
 assert.equal(x.saturationModel,'spatial')
 const I=a.loaded.iq,pm=a.loaded.psiPM,s=l.spatial
 assert.ok(s&&s.Q===a.g.Q&&s.aliasFraction<=s.subFraction+1e-12)
 assert.ok(s.harmonic>=0&&s.harmonic<=l.differential+1e-14)
 const at=(id,iq)=>{
   const p=D.point({x,a,id,iq})
   assert.ok(p.ok,p.error)
   const t=p.network
   assert.equal(t.slotB.length,a.g.Q)
   assert.equal(t.slots,a.g.Q)
   assert.ok(t.slotB.every(b=>b>=0&&Number.isFinite(b)))
   near(Math.max(...t.slotB),t.shoeB)
   near(t.slotB[t.peakSlot-1],t.shoeB)
   assert.ok(t.residual<1e-7&&t.harmonicLoss>=-1e-14&&t.harmonicLoss<=s.harmonic+1e-14)
   near(p.Ldq,t.coreLdq+t.harmonicLdq+t.mixedLdq)
   assert.ok(p.Ldd>0&&p.Lqq>0&&p.Ldd*p.Lqq>p.Ldq**2)
   near(p.torque,.75*a.g.poles*(p.psiD*iq-p.psiQ*id))
   return p
 }
 near(at(0,0).psiD,pm)
 near(at(0,I).Lq,a.loaded.Lq)
 near(at(0,I).torque,a.loaded.fundamentalTorque)
 near(a.loaded.powerResidual,0,0,1e-6)
 for(const [d,q] of [[-.27,.58],[.13,.34],[-.45,-.22],[0,.4],[-.3,0]]){
   const id=I*d,iq=I*q,h=I*2e-5,p=at(id,iq),m=at(id,-iq)
   near(p.psiD,m.psiD);near(p.psiQ,-m.psiQ);near(p.Ldq,-m.Ldq)
   near(p.psiD,at(0,iq).psiD+p.Ld*id)
   const r=at(id+h,iq),b=at(id-h,iq),u=at(id,iq+h),v=at(id,iq-h)
   near(p.Ldd,(r.psiD-b.psiD)/(2*h),2e-6)
   near(p.Lqq,(u.psiQ-v.psiQ)/(2*h),2e-6)
   near(p.Ldq,(u.psiD-v.psiD)/(2*h),1e-5,6e-13)
   near(p.Ldq,(r.psiQ-b.psiQ)/(2*h),1e-5,6e-13)
   assert.deepEqual(json(p),json(browser.MMPMDQ.point({x,a,id,iq})))
 }
 // Change the first slot while keeping the same physical periodic system.
 const shifted={...s}
 for(const name of ['bias','force','d','q'])shifted[name]=s[name].slice(1).concat(s[name][0])
 const vals=[s,shifted].map(spatial=>L.solve({...l,spatial},c,pm,-.2*I,.68*I))
 for(const f of ['fluxD','fluxQ','Ldd','Lqq','Ldq','Lq'])near(vals[0][f],vals[1][f])
 for(let i=0;i<s.Q;i++)near(vals[0].info.slotB[(i+1)%s.Q],vals[1].info.slotB[i])
 const cold={...data,...M.freeze(a)}
 const pt={bus:x.bus,rpm:x.rpm,torque:a.result.torque,port:'motor',coilTemp:x.temp,magTemp:50,current:a.result.current}
 const ref=C.bind(cold,a,{tol:5,source:'simulation',points:[pt]})
 const hot=M.generate({...cold,magnetTemp:50}).candidates[0]
 const load=C.evaluate(ref,x,a).points[0]
 near(load.loaded.Lq,hot.loaded.Lq);near(load.loaded.Ldq,hot.loaded.Ldq)
 assert.ok(!M.generate({...cold,saturationModel:'network'}).candidates[0].inductances.spatial)
 assert.ok(!M.generate({...cold,inductanceModel:'uniform'}).candidates[0].inductances.spatial)
 assert.equal(D.point({x,a,id:1e5,iq:1e5}).error,'curve')
}
console.log('Spatial branches, cyclic shift, Jacobian, sign symmetry, limits, browser and thermal replay passed')
