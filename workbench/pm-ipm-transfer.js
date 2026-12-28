// SPDX-License-Identifier: GPL-3.0-only
// Experimental postprocessor. It needs one measured (or simulated) design
// trace for the SAME machine. It is not part of the independent FEM solution.
(function(root){
 'use strict'
 const J=root.PMIPMLocal||require('./pm-ipm-local')
 const dot=(a,b)=>a.c*b.c+a.s*b.s
 function increase(base,open,bin){
   if(!Array.isArray(open)||base.length!==open.length)throw Error('open trace grid')
   return J.phasor(base.map((v,i)=>v-open[i]),bin)
 }
 function identify(pred,open,observed,g){
   const fit=J.fit(pred,observed,g)
   return {...fit,terms:fit.terms.map(t=>{
     const cog=J.phasor(open,t.bin),load=increase(pred,open,t.bin)
     // Scalar load-gain projection. Penalize the squared gain by cogging
     // energy so a small armature increment cannot dominate calibration.
     const energy=dot(cog,cog)+dot(load,load)
     const gain=energy>1e-18?dot(t,load)/energy:0
     return {...t,load,gain}
   })}
 }
 function apply(pred,open,fit,g){
   const terms=fit.terms.map(t=>{
     const d=increase(pred,open,t.bin)
     if(!Number.isFinite(t.gain)||![t.load?.c,t.load?.s,t.c,t.s].every(Number.isFinite))throw Error('fit')
     return {...t,c:t.c+t.gain*(d.c-t.load.c),s:t.s+t.gain*(d.s-t.load.s)}
   })
   return J.transfer(pred,g,{...fit,terms})
 }
 const api={identify,apply}
 root.PMIPMTransfer=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
