// SPDX-License-Identifier: GPL-3.0-only
// PM 0.13. Exercise the mixed coenergy on both sides of the transverse knee.
'use strict'
const assert=require('node:assert/strict')
const L=require('./pm-spatial'), M=require('./pm-design'), B=require('./pm-materials')
const close=(v,w,extra=2e-13)=>assert.ok(Number.isFinite(v)&&Math.abs(v-w)<extra+Math.abs(w)*2e-6,v+' vs '+w)
const {candidates:[a]}=M.generate({...M.presets.servo,magneticModel:'bh',material:B.example})
const l=a.inductances,psi=a.loaded.psiPM,c=a.circuit
const k=(l.main+l.differential+l.slotOpening/2)*c.scale/psi
const n=l.spatial.n,unit=1/(n*k)
for(const transverse of [0,1e-8,.25,.75,1]){
 const spatial={...l.spatial,linear:1e-6,quadratic:n*n*.5e-6,transverse}
 const at=(id,iq)=>{
   const solve=s=>L.solve({...l,spatial:s},c,psi,id,iq)
   const full=solve(spatial),base=solve({...spatial,linear:0,quadratic:0})
   assert.ok(full&&base)
   return Object.fromEntries(['fluxD','fluxQ','Ldd','Lqq','Ldq'].map(f=>[f,full[f]-base[f]]))
 }
 for(const [dn,qn] of [[0,0],[-.4,0],[0,.3],[-.27,.4],[-.48,.65],[.3,-.5],[-.9,.72]]){
   const d=dn*unit,q=qn*unit,h=1e-5*unit
   const p=at(d,q),lo=at(d-h,q),hi=at(d+h,q),lq=at(d,q-h),hq=at(d,q+h)
   close(p.Ldq,(hq.fluxD-lq.fluxD)/(2*h))
   close(p.Ldq,(hi.fluxQ-lo.fluxQ)/(2*h))
   close(p.Ldd,(hi.fluxD-lo.fluxD)/(2*h))
   close(p.Lqq,(hq.fluxQ-lq.fluxQ)/(2*h))
   close(p.Ldq,-at(d,-q).Ldq)
   if(!q){close(p.fluxD,0);close(p.fluxQ,0);close(p.Ldq,0)}
   if(!d){close(p.fluxQ,0);close(p.Lqq,0)}
   if(!transverse)close(p.fluxD,.5*q*p.Ldq)
 }
 const match=unit/Math.sqrt(5)
 close(at(0,match).Ldq,spatial.linear*k*match)
 if(transverse>0)assert.ok(Math.abs(at(0,unit).Ldq)<=Math.hypot(1,4*transverse/Math.sqrt(5))*spatial.linear/(4*n*transverse)+1e-16)
}
console.log('Weakening and boost, q envelope, mixed coenergy derivatives and zero-axis limits passed')
