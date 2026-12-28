// SPDX-License-Identifier: GPL-3.0-only
// Independent derivation via finite differences and energy path integrals.
'use strict'
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const M=require('./pm-design'),B=require('./pm-materials'),D=require('./pm-dq'),L=require('./pm-loaded')
const near=(a,b,t=2e-8,small=1e-13)=>assert.ok(Math.abs(a-b)<=small+t*Math.abs(b),a+' != '+b)
const browser={}
for(const name of ['pm-section','pm-network','pm-loaded','pm-dq'])
 vm.runInNewContext(fs.readFileSync(require.resolve('./'+name+'.js'),'utf8'),browser)
for(const preset of ['servo','air'])for(const bh of [false,true])for(const saturationModel of ['local','shared']){
 const {x,candidates}=M.generate({...M.presets[preset],saturationModel,...(bh?{magneticModel:'bh',material:B.example}:{})})
 const a=candidates[0],w={x,a},I=a.loaded.iq,p=a.g.poles/2
 function at(d,q){
   const v=D.point({...w,id:d,iq:q})
   assert.ok(v.ok,v.error)
   return v
 }
 const origin=at(0,0),top=at(0,I)
 near(origin.psiD,a.loaded.psiPM)
 near(top.torque,a.loaded.fundamentalTorque)
 near(top.Ld,a.loaded.Ld)
 near(top.Lq,a.loaded.Lq)
 near(top.Lqq,a.loaded.LqIncremental)
 near(top.Ldq,a.loaded.Ldq)
 const m=D.grid(w)
 assert.deepEqual([m.limit,m.n,m.valid],[I,13,113])
 near(m.rows[0][6].iq,I)
 near(m.rows[6][6].psiD,origin.psiD)
 assert.equal(m.rows[12][0].error,'circle')
 for(const v of m.rows.flat()){
   if(!v.ok)continue
   const {psiD,psiQ,torque,id,iq,Ldd,Lqq,Ldq}=v
   assert.ok(Ldd>0&&Lqq>0&&Ldd*Lqq>Ldq*Ldq)
   near(torque,1.5*p*(psiD*iq-psiQ*id))
   near(psiD,at(0,iq).psiD+v.Ld*id)
   near(psiQ,v.Lq*iq)
   const mirror=at(id,-iq)
   near(psiD,mirror.psiD)
   near(psiQ,-mirror.psiQ)
   near(torque,-mirror.torque)
   near(Ldq,-mirror.Ldq)
   if(!bh){near(Ldd,a.inductance);near(Lqq,Ldd);near(Ldq,0)}
 }
 const d=-I*.38,q=I*.6,h=I*.00001
 const v=at(d,q),dr=at(d+h,q),dl=at(d-h,q),up=at(d,q+h),dn=at(d,q-h)
 near(v.Ldd,(dr.psiD-dl.psiD)/(2*h),5e-7)
 near(v.Lqq,(up.psiQ-dn.psiQ)/(2*h),5e-7)
 near(v.Ldq,(up.psiD-dn.psiD)/(2*h),5e-6)
 near(v.Ldq,(dr.psiQ-dl.psiQ)/(2*h),5e-6)
 if(bh)assert.ok(v.Ldq!==0)
 // The circulation around a rectangle vanishes for a reciprocal law.
 const edge=(u,v)=>{
   let sum=0
   const dx=(v[0]-u[0])/40,dy=(v[1]-u[1])/40
   for(let i=0;i<40;i++){
     const z=at(u[0]+dx*(i+.5),u[1]+dy*(i+.5))
     sum+=dx*z.psiD+dy*z.psiQ
   }
   return sum
 }
 const loop=[[0,0],[d,0],[d,q],[0,q],[0,0]]
 const circulation=loop.slice(0,4).reduce((s,u,i)=>s+edge(u,loop[i+1]),0)
 near(circulation,0,0,origin.psiD*I*1e-6)
 const br=browser.MMPMDQ.point({...w,id:d,iq:q})
 for(const name of Object.keys(v))assert.equal(v[name],br[name])
 // Zero fundamental MMF is a removable singularity, even with leakage.
 const biasGain=a.inductances.shoulderGain??0
 const cancel=-origin.psiD/(a.circuit.scale*(a.inductances.active??a.inductances.main))
 if(Math.abs(cancel)<1e5){
   const z=at(cancel,0)
   near(z.psiD,cancel*(a.loaded.leakage+biasGain))
   near(z.toothB,0)
   near(z.Ldd,z.Lqq+biasGain)
   near(z.torque,0)
 }
 if(bh){
   assert.equal(D.point({...w,id:1e5,iq:1e5}).error,'curve')
   assert.ok(D.grid({...w,limit:1e5,n:5}).valid<13)
 }
 for(const n of [-1,3,10,43,Infinity,NaN])assert.equal(D.grid({...w,n}).ok,false)
 for(const limit of [0,-1,1e6,NaN])assert.equal(D.grid({...w,limit}).ok,false)
 assert.equal(L.vector({...w,id:0,iq:NaN}).ok,false)
 assert.equal(D.point({...w,id:'1',iq:1}).ok,false)
}
console.log('D/Q peak convention, both rotors, secants, Jacobian reciprocity, reversed field, grid and curve bounds passed')
