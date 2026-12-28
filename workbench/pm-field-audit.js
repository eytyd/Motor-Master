// SPDX-License-Identifier: GPL-3.0-only
// Open-circuit flux axis, dq frame transform and mesh diagnostics.
// No reference program, fitted offsets or reference inductances are inputs.
(function(root){
 'use strict'
 const Cycle=root.PMFieldCycle||require('./pm-field-cycle')
 const F=root.PMMachineFEM||require('./pm-machine-fem')
 const fail=(error,extra)=>({ok:false,error,...extra})
 const rad=Math.PI/180
 const finite=Number.isFinite
 const avg=(a,f)=>a.reduce((s,v)=>s+f(v),0)/a.length
 function vector(rows){
   const d=avg(rows,r=>r.psiD),q=avg(rows,r=>r.psiQ),amp=Math.hypot(d,q)
   if(!finite(amp)||amp<=Math.max(1e-14,1e-9*avg(rows,r=>Math.hypot(r.psiD,r.psiQ))))return null
   return {d,q,amp,axis:Math.atan2(q,d)}
 }
 // Mean in synchronous coordinates isolates the fundamental; taking an
 // arithmetic mean of individual phase angles would fail at +/- pi.
 function zero(input,solver=F,progress=()=>{}){
   const {g,angle=0,zeroSamples:n=6,full=false}=input||{}
   if(!g||!finite(angle)||!(n===1||Number.isInteger(n)&&n>=4&&n<=144&&n%2===0)||
      typeof solver?.solve!=='function'||typeof progress!=='function')return fail('zero')
   const p=Cycle.period(g)
   if(!p)return fail('period')
   const span=full?4*Math.PI/g.poles:p.radians,rows=[]
   for(let i=0;i<n;i++){
     const t=angle+span*i/n
     progress({phase:'zero',i:i+1,n})
     const r=solver.solve({...input,id:0,iq:0,angle:t,count:12,offset:undefined,refinement:undefined,map:false,compare:false})
     if(!r?.ok)return fail(r?.error||'zero',{failed:i,angle:t})
     const {psiD,psiQ,residual,nodes}=r
     if(![psiD,psiQ,residual].every(finite)||residual<0)return fail('numeric',{failed:i})
     rows.push({angle:t,psiD,psiQ,residual,nodes})
   }
   const {psiD,psiQ}=rows[0],residual=Math.max(...rows.map(r=>r.residual))
   const z={ok:true,samples:n,span:n===1?0:span,rows,residual,psiD,psiQ,
     offset:null,mechanical:null,deg:null,meanD:null,meanQ:null,qRipple:null,alignedQ:null,uncertaintyDeg:null}
   // One position is useful as a diagnostic but cannot establish an axis.
   if(n===1)return z
   const mean=vector(rows),half=vector(rows.filter((_,i)=>!(i%2)))
   if(!mean||!half)return fail('axis',{rows,residual})
   const offset=mean.axis,delta=offset-half.axis
   const qs=rows.map(r=>r.alignedQ=r.psiQ*Math.cos(offset)-r.psiD*Math.sin(offset))
   return {...z,offset,mechanical:2*offset/g.poles,deg:offset/rad,
     meanD:mean.d,meanQ:mean.q,amplitude:mean.amp,alignedQ:qs[0],qRipple:Math.max(...qs)-Math.min(...qs),
     uncertaintyDeg:Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))/rad}
 }
 // Components in the aligned frame are R^T v. Do not copy secants or
 // regional tensor partitions: they cannot be rotated from one scalar.
 function project(r,offset){
   if(!finite(offset)||![r?.psiD,r?.psiQ].every(finite))return fail('axis')
   const c=Math.cos(offset),s=Math.sin(offset)
   const out={ok:true,psiD:c*r.psiD+s*r.psiQ,psiQ:c*r.psiQ-s*r.psiD}
   if(finite(r.id)&&finite(r.iq)){out.id=c*r.id+s*r.iq;out.iq=c*r.iq-s*r.id}
   const {Ldd:a,Ldq:b,Lqd:d,Lqq:e}=r
   if([a,b,d,e].some(x=>x!=null)){
     if(![a,b,d,e].every(finite))return fail('tensor')
     out.Ldd=c*c*a+c*s*(b+d)+s*s*e
     out.Lqq=s*s*a-c*s*(b+d)+c*c*e
     out.Ldq=c*c*b-s*s*d+c*s*(e-a)
     out.Lqd=c*c*d-s*s*b+c*s*(e-a)
   }
   return out
 }
 // Wrap the raw solver BEFORE femPoint computes its zero-Id reference.
 // This rotates both current excitations as well as their answers.
 function driver(solver,offset){
   if(offset==null||offset===0)return solver
   return {solve(input){
     if(!finite(offset)||!finite(input?.id)||!finite(input?.iq)||typeof solver?.solve!=='function')return fail('axis')
     const c=Math.cos(offset),s=Math.sin(offset)
     const r=solver.solve({...input,id:c*input.id-s*input.iq,iq:s*input.id+c*input.iq,offset:undefined})
     if(!r?.ok)return r||fail('field')
     const v=project(r,offset)
     if(!v.ok)return v
     const {regions,before,...other}=r
     const out={...other,...v,offset}
     if(regions)out.rawRegions=regions
     if(before)out.rawBefore=before
     return out
   }}
 }
 const keys=['level','order','adaptive','nodes','elements','residual','Ld','Lq','Ldq','Lqd','Ldd','Lqq','psiD','psiQ','maxBeyond']
 function check(solutions,options={}){
   const {limitPct=1,residualLimit=1e-7}=options||{}
   if(!Array.isArray(solutions)||![2,3].includes(solutions.length)||!finite(limitPct)||!(limitPct>0)||
      !finite(residualLimit)||!(residualLimit>0))return fail('mesh study',{pass:false,status:'incomplete'})
   const rows=[],changes=[]
   for(const [i,v] of solutions.entries()){
     if(!v||v.ok===false)return fail(v?.error||'field',{pass:false,status:'incomplete',failed:i,rows})
     rows.push(Object.fromEntries(keys.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]])))
   }
   const out={ok:true,status:'incomplete',pass:false,changes,rows,worstPct:null,limitPct,residualLimit}
   if(rows.some((r,i)=>!Number.isSafeInteger(r.nodes)||r.nodes<=0||i&&r.nodes<=rows[i-1].nodes))return {...out,reason:'nodes'}
   if(rows.some(r=>![r.Ld,r.Lq].every(x=>finite(x)&&x>0)))return {...out,reason:'secants'}
   if(rows.some(r=>!finite(r.residual)||r.residual<0||r.residual>residualLimit))return {...out,status:'residual'}
   for(let i=1;i<rows.length;i++){
     const a=rows[i-1],b=rows[i],change=k=>100*(b[k]-a[k])/b[k]
     const Ld=change('Ld'),Lq=change('Lq')
     if(!finite(Ld)||!finite(Lq))return {...out,reason:'range'}
     // Cross-terms may pass through zero. Use main-axis scale for a
     // separate diagnostic rather than dividing by a small cross-term.
     const LdqPct=finite(a.Ldq)&&finite(b.Ldq)?100*(b.Ldq-a.Ldq)/(Math.sqrt(b.Ld)*Math.sqrt(b.Lq)):null
     changes.push({Ld,Lq,LdqPct,worstPct:Math.max(Math.abs(Ld),Math.abs(Lq))})
   }
   const worstPct=Math.max(...changes.map(c=>c.worstPct))
   let status=worstPct>limitPct?'drift':'provisional'
   if(changes.length===2){
     const [a,b]=changes,tiny=limitPct/10
     const active=k=>Math.abs(b[k])>tiny
     if(['Ld','Lq'].some(k=>active(k)&&Math.abs(a[k])>tiny&&a[k]*b[k]<0))status='oscillating'
     else if(['Ld','Lq'].some(k=>active(k)&&Math.abs(b[k])>=Math.abs(a[k])))status='drift'
     else if(worstPct<=limitPct)status='stable'
   }
   return {...out,status,pass:status==='stable',worstPct}
 }
 function study(input,femPoint,grids,options={}){
   const plan=grids??[{level:1},{level:1,adaptive:true},{level:2}]
   if(typeof femPoint!=='function'||!Array.isArray(plan)||![2,3].includes(plan.length)||
     plan.some(m=>!m||!Number.isSafeInteger(m.level)||m.level<1||m.level>4||m.adaptive!=null&&typeof m.adaptive!=='boolean'))return fail('grids',{pass:false,status:'incomplete'})
   const rows=[]
   for(const {level,adaptive=false} of plan){
     const z=femPoint({...input,level,adaptive,refinement:undefined,compare:false,map:false})
     if(!z?.ok)return fail(z?.error||'field',{status:'incomplete',pass:false,failed:rows.length})
     rows.push({...z,level,adaptive,order:input.order??1})
   }
   return check(rows,options)
 }
 const api={zero,project,driver,check,study}
 root.PMFieldAudit=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
