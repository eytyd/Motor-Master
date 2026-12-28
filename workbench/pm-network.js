// SPDX-License-Identifier: GPL-3.0-only
// Reduced, phase-referred reluctance network for radial SPM machines.
// The return path is solved in pm-loaded. Two nonlinear side paths share a
// constriction. The inverse differential reluctance is used for BOTH axes.
(function(root){
 'use strict'
 const neck=.8
 function prepare(g,l,c,bh){
   const span=(g.slotWidth-g.opening)/2
   const limit=l.shoulderLimit
   // Reference permeability at 75% of high-field polarization.
   const knee=.75*limit,j=bh.findIndex(r=>r[0]>=knee)
   if(j<1)return null
   const [a,h]=bh[j-1],[b,H]=bh[j]
   const lambda=(h+(H-h)*(knee-a)/(b-a))/10000
   const coupling=lambda*neck/(neck+2*span)
   const bias=l.shoulderDemand/limit/Math.SQRT2
   const direct=l.shoulderGain*g.slotWidth/(g.slotWidth+neck)
   const weight=l.commonGain
   if(![lambda,coupling,bias].every(v=>Number.isFinite(v)&&v>0))return null
   const idle=pair(bias,bias,lambda,coupling)
   if(!idle)return null
   return {bias,lambda,coupling,direct,weight,idle:idle.plus,limit}
 }
 // Inverse magnetization law. u is polarization normalized by the
 // high-field reference, with the singular endpoints excluded.
 function drop(u){
   const f=1-u*u
   return {v:u/f,h:(1+u*u)/(f*f)}
 }
 function pair(p,m,r,s){
   // Maximize the strictly concave magnetic coenergy in two branch fluxes.
   // Damped Newton always stays on the invertible part of the branch law.
   if(![p,m,r,s].every(Number.isFinite)||r<=0||s<0)return null
   const seed=z=>z/Math.hypot(1,z)
   let plus=seed(p),minus=seed(m)
   for(let i=0;i<40;i++){
     const a=drop(plus),b=drop(minus),t=drop((plus+minus)/2)
     const y=plus+r*a.v+s*t.v-p,z=minus+r*b.v+s*t.v-m
     const e=Math.max(Math.abs(y),Math.abs(z))
     const B=s*t.h/2,A=1+r*a.h+B,C=1+r*b.h+B
     const det=A*C-B*B
     if(!(det>0&&Number.isFinite(det)))return null
     if(e<2e-13*(1+Math.max(Math.abs(p),Math.abs(m)))){
       return {plus,minus,dd:(A+C-2*B)/det,qq:(A+C+2*B)/det,dq:(A-C)/det,residual:e,iterations:i+1}
     }
     const dp=(C*y-B*z)/det,dm=(A*z-B*y)/det
     let step=1
     for(;step>1e-12;step/=2){
       const u=plus-step*dp,v=minus-step*dm
       if(Math.abs(u)>=1||Math.abs(v)>=1)continue
       const shared=s*drop((u+v)/2).v
       const norm=Math.max(Math.abs(u+r*drop(u).v+shared-p),Math.abs(v+r*drop(v).v+shared-m))
       if(norm<e){plus=u;minus=v;break}
     }
     if(step<=1e-12)return null
   }
   return null
 }
 function solve(n,l,c,psi,id,iq){
   const {bias,lambda,coupling,direct,weight,idle,limit}=n
   // Slot-body leakage closes below the two lips. Each lip sees half
   // the opening contribution in addition to the air-gap harmonics.
   const k=bias*(l.main+l.differential+l.slotOpening/2)*c.scale/psi
   const drive=bias-k*id
   if(!(k>0&&Number.isFinite(k)))return null
   const v=pair(drive+k*iq,drive-k*iq,lambda,coupling)
   if(!v)return null
   const half=weight/2
   const fluxD=direct*id+half*((idle-v.plus)+(idle-v.minus))/k
   const fluxQ=half*(v.plus-v.minus)/k
   const Lqq=half*v.qq,Ldd=direct+half*v.dd
   // Convert the dimensionless imbalance to the MMF base of a lip.
   const unit=10000*neck*.001/lambda
   return {fluxD,fluxQ,Ldd,Lqq,Ldq:half*v.dq,
     Lq:Math.abs(iq*k)<1e-9?Lqq:fluxQ/iq,
     shoeB:Math.max(...[v.plus,v.minus].map(u=>Math.abs(u*limit+4e-7*Math.PI*10000*lambda*drop(u).v))),
     iterations:v.iterations,residual:v.residual*unit}
 }
 const api={prepare,solve}
 root.MMPMNetwork=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
