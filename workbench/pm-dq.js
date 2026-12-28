// SPDX-License-Identifier: GPL-3.0-only
// Magnetic maps in peak, phase-referred rotor coordinates. No speed or voltage limit.
(function(root){
 'use strict'
 const loaded=root.MMPMLoaded||require('./pm-loaded.js')
 const bad=(error,id,iq)=>({ok:false,error,id,iq})
 const validI=v=>Number.isFinite(v)&&Math.abs(v)<=1e5
 function point(input){
   const {x,a,id,iq}=input||{}
   if(!validI(id)||!validI(iq))return bad('current',id,iq)
   const r=loaded.vector({x,a,id,iq})
   if(!r.ok)return bad(r.error,id,iq)
   // Ld secant uses the d linkage at the SAME iq as its reference.
   // Lq secant has no offset by symmetry. Ldd/Lqq form the Jacobian.
   let Ld=r.Ld
   if(id!==0){
     const ref=loaded.vector({x,a,id:0,iq})
     if(!ref.ok)return bad(ref.error,id,iq)
     const step=Math.abs(id)*r.Ld
     if(step>1e-8*r.psiPM)Ld=(r.psiD-ref.psiD)/id
   }
   if(!(Ld>0&&Number.isFinite(Ld)))return bad('range',id,iq)
   const {Lq,psiD,psiQ,torque,Ldq,toothB,statorB,rotorB}=r
   return {ok:true,id,iq,Ld,Lq,Ldd:r.Ld,Lqq:r.LqIncremental,Ldq,
     psiD,psiQ,torque,toothB,statorB,rotorB,...(r.network?{network:r.network}:{})}
 }
 function grid(input){
   const {x,a,n=13,limit=a?.loaded?.iq}=input||{}
   if(!validI(limit)||limit<=0||!Number.isInteger(n)||n<5||n>41||n%2===0)
     return {ok:false,error:'grid'}
   const centre=point({x,a,id:0,iq:0})
   if(!centre.ok)return centre
   const radius=(n-1)/2,rows=[]
   let valid=0
   for(let j=radius;j>=-radius;j--){
     const row=[]
     for(let i=-radius;i<=radius;i++){
       const id=i/radius*limit,iq=j/radius*limit
       const v=i*i+j*j>radius*radius?bad('circle',id,iq):point({x,a,id,iq})
       if(v.ok)valid++
       row.push(v)
     }
     rows.push(row)
   }
   return {ok:true,limit,n,rows,valid}
 }
 const api={point,grid}
 root.MMPMDQ=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
