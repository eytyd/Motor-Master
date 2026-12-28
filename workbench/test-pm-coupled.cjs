// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Self-contained synthetic-material regression. No external simulation data.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const M=require('./pm-design'),D=require('./pm-dq'),B=require('./pm-materials')
const input={...M.presets.air,material:B.example,magneticModel:'bh',fieldModel:'loaded',magnetization:'parallel',inductanceModel:'spectral',
 saturationModel:'coupled',watts:240,dia:60,od:60,bore:48.6,gap:.27,slotDepth:6.1,slotWidth:2.12,opening:1.06,magnet:2.12,
 stack:36,Q:18,poles:20,statorYoke:2.1,pitch:1,branch:2,turns:2,strands:3,wire:.7,fill:75,arc:78}
const browser={}
for(const key of ['winding-layout','pm-section','pm-network','pm-spatial-spectrum','pm-spatial','pm-adaptive','pm-loaded','pm-dq'])
 vm.runInNewContext(fs.readFileSync(require.resolve('./'+key+'.js'),'utf8'),browser)
const close=(x,y,t=2e-12)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<t,x+' vs '+y)
function build(options,saturationModel){
 const {x,candidates,errors}=M.generate({...input,...options,saturationModel})
 assert.deepEqual(errors,[])
 assert.equal(candidates.length,1)
 const a=candidates[0]
 assert.equal(x.saturationModel,saturationModel)
 assert.ok(a.loaded.network.adaptive)
 const point=(id,iq)=>{
   const p=D.point({x,a,id,iq})
   assert.ok(p.ok&&p.Ldd*p.Lqq>p.Ldq**2&&p.Ldd>0&&p.Lqq>0)
   return p
 }
 return {a,x,point}
}
const different={Q:12,poles:14,slotWidth:3.5,statorYoke:3.2}
for(const [options,active] of [[{},true],[{poles:16},false],[different,false],[{...different,opening:2},true]]){
 const {x,a,point}=build(options,'coupled'),old=build(options,'adaptive')
 const l=a.inductances,s=l.spatial
 assert.equal(s.reverseGain>0,active)
 assert.equal(old.a.inductances.spatial.reverseGain,undefined)
 assert.equal(old.a.loaded.network.reverseLdq,undefined)
 assert.equal(active,s.aliasFraction>0&&l.shoulderDemand<l.shoulderLimit)
 const k=(l.main+l.differential+l.slotOpening/2)*a.circuit.scale/a.loaded.psiPM
 // Independently difference the scalar energy. Test the isolated contribution
 // and check that the complete magnetic Jacobian is still reciprocal.
 const energy=(d,q)=>s.reverseGain*k*l.adaptive.mix*d*q*q/
   (2*Math.hypot(1,k*s.n*d)*(1+(s.n**2*k*q)**2/5))
 for(const [d,q] of [[0,0],[0,8],[-6,0],[-5.98,8.84],[-5.98,18.2],[3.3,-11],[8.5,13]]){
   const p=point(d,q),w=p.network,v=old.point(d,q),minus=point(d,-q),h=.0001
   const left=point(d-h,q),right=point(d+h,q),down=point(d,q-h),up=point(d,q+h)
   const delta=(lo,hi)=>.5*(hi-lo)/h
   close(delta(energy(d-h,q),energy(d+h,q)),w.reverseFluxD,1e-15)
   close(delta(energy(d,q-h),energy(d,q+h)),w.reverseFluxQ,1e-15)
   close(p.psiD-v.psiD,w.reverseFluxD,1e-17)
   close(p.psiQ-v.psiQ,w.reverseFluxQ,1e-17)
   close(p.Ldq-v.Ldq,w.reverseLdq,1e-18)
   close(p.Ldq,w.coreLdq+w.harmonicLdq+w.mixedLdq+w.adaptive.deltaDQ,1e-18)
   close(delta(left.psiD,right.psiD),p.Ldd)
   close(delta(down.psiQ,up.psiQ),p.Lqq)
   close(delta(left.psiQ,right.psiQ),p.Ldq)
   close(delta(down.psiD,up.psiD),p.Ldq)
   close(minus.psiD,p.psiD);close(minus.psiQ,-p.psiQ);close(minus.Ldq,-p.Ldq)
   if(!active)for(const key of ['psiD','psiQ','Ld','Lq','Ldd','Lqq','Ldq','torque'])assert.equal(p[key],v[key])
   assert.equal(JSON.stringify(p),JSON.stringify(browser.MMPMDQ.point({x,a,id:d,iq:q})))
 }
 if(!Object.keys(options).length){
   assert.ok(point(-5.98,8.84).Ldq>0&&point(-5.98,18.2).Ldq<0)
   assert.ok(old.point(-5.98,8.84).Ldq<0)
   const map=D.grid({x,a,n:21,limit:26})
   assert.equal(map.valid,317)
 }
}
console.log('Reverse-mode coenergy, two windings, saturation cutoff, reciprocal derivatives and browser parity passed')
