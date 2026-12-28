// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// No Motor-CAD input. Test the two coupled nonlinear branches, their
// differential reluctance, and the common yoke via independent differences.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const M=require('./pm-design'),B=require('./pm-materials'),D=require('./pm-dq'),N=require('./pm-network'),V=require('./pm-dq-check')
const near=(x,y,t=1e-8,e=1e-13)=>assert.ok(Math.abs(x-y)<=e+t*Math.abs(y),x+' vs '+y)
const sandbox={}
for(const name of ['pm-section','pm-network','pm-loaded','pm-dq'])
 vm.runInNewContext(fs.readFileSync(require.resolve('./'+name+'.js'),'utf8'),sandbox)
const json=x=>JSON.parse(JSON.stringify(x))
for(const preset of ['servo','air']){
 const design={...M.presets[preset],saturationModel:'network',magneticModel:'bh',material:B.example}
 const {x,candidates}=M.generate(design),a=candidates[0],l=a.inductances,c=a.circuit
 assert.equal(x.saturationModel,'network')
 assert.ok(l.network&&l.local)
 const I=a.loaded.iq,pm=a.loaded.psiPM
 const at=(id,iq)=>{
   const p=D.point({x,a,id,iq})
   assert.ok(p.ok,p.error)
   const t=p.network
   assert.ok(t.transfer>0&&t.transfer<=1)
   assert.equal(t.zones,c.toothPath.length+5)
   assert.ok(t.residual<1e-7)
   near(p.Ldq,t.shoeLdq+t.coreLdq)
   assert.ok(p.Ldd>0&&p.Lqq>0&&p.Ldd*p.Lqq>p.Ldq**2)
   near(p.torque,.75*a.g.poles*(p.psiD*iq-p.psiQ*id))
   return p
 }
 near(at(0,0).psiD,pm)
 near(at(0,I).Lq,a.loaded.Lq)
 near(at(0,I).torque,a.loaded.fundamentalTorque)
 near(a.loaded.powerResidual,0,0,1e-6)
 for(const [d,q] of [[-.33,.41],[.105,.5],[-.12,-.6],[0,.3],[-.26,0]]){
   const id=I*d,iq=I*q,h=I*1e-5,p=at(id,iq)
   const m=at(id,-iq)
   near(p.psiD,m.psiD);near(p.psiQ,-m.psiQ);near(p.Ldq,-m.Ldq)
   near(p.psiD,at(0,iq).psiD+p.Ld*id)
   const dr=at(id+h,iq),dl=at(id-h,iq),qr=at(id,iq+h),ql=at(id,iq-h)
   near(p.Ldd,(dr.psiD-dl.psiD)/(2*h),2e-6)
   near(p.Lqq,(qr.psiQ-ql.psiQ)/(2*h),2e-6)
   near(p.Ldq,(qr.psiD-ql.psiD)/(2*h),2e-5,5e-13)
   near(p.Ldq,(dr.psiQ-dl.psiQ)/(2*h),2e-5,5e-13)
   assert.deepEqual(json(p),json(sandbox.MMPMDQ.point({x,a,id,iq})))
 }
 // Closed circulation of flux linkage around a finite rectangle.
 const corners=[[-.26,.26],[.09,.26],[.09,.61],[-.26,.61],[-.26,.26]]
 let area=0
 for(let j=1;j<corners.length;j++){
   const [x0,y0]=corners[j-1],[x1,y1]=corners[j],dx=(x1-x0)*I/240,dy=(y1-y0)*I/240
   for(let i=0;i<240;i++){
     const v=at(x0*I+(i+.5)*dx,y0*I+(i+.5)*dy)
     area+=v.psiD*dx+v.psiQ*dy
   }
 }
 near(area,0,0,pm*I*1e-6)
 const fixed={...design,...M.freeze(a)}
 for(const saturationModel of ['local','shared']){
   const s=M.generate({...fixed,saturationModel})
   const v=at(-.3*I,.43*I),ref=V.bind(fixed,a,'Synthetic',[{...v,psiD0:at(0,v.iq).psiD}])
   assert.ok(V.matches(ref,s.x,s.candidates[0]))
   assert.ok(!s.candidates[0].loaded.network)
 }
 const short=M.generate({...fixed,material:{...B.example,bh:[[0,0],[2.5,3000]]}}).candidates[0]
 assert.ok(!short.inductances.network&&!short.loaded.network)
 assert.equal(D.point({x,a,id:1e5,iq:1e5}).error,'curve')
}
// Test a biased branch with unit current scale even when the selected
// synthetic machine has zero shoulder weight.
const l={main:.7,differential:.2,slotOpening:.2},c={scale:1}
for(const lambda of [.005,.04,.4]){
 const n={bias:1,lambda,coupling:.4*lambda,direct:.3,weight:1,idle:0,limit:1.7}
 const f=(d,q)=>N.solve(n,l,c,1,d,q)
 for(const d of [-1.2,-.3,.12])for(const q of [.01,.3,.72]){
   const v=f(d,q),h=1e-5
   assert.ok(v.Ldq>0&&v.residual<1e-7)
   near((f(d,q+h).fluxD-f(d,q-h).fluxD)/(2*h),v.Ldq,1e-5,1e-9)
   near((f(d+h,q).fluxQ-f(d-h,q).fluxQ)/(2*h),v.Ldq,1e-5,1e-9)
 }
}
console.log('Network branches, positive differential energy, contour, symmetry, A/B records and browser parity passed')
