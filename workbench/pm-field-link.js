// SPDX-License-Identifier: GPL-3.0-only
// The three tiers share the same winding and current convention. The two field
// solvers do not ingest tier 1 results or a reference dataset.
(function(root){
 'use strict'
 const Audit=root.PMFieldAudit||require('./pm-field-audit')
 const Cycle=root.PMFieldCycle||require('./pm-field-cycle')
 const S=root.PMMachineSDM||require('./pm-machine-sdm')
 const F=root.PMMachineFEM||require('./pm-machine-fem')
 function stage(driver,input,end){
   const r=driver.solve(input)
   if(!r.ok)return r
   const {id,iq}=input
   const ref=id!==0?driver.solve({...input,id:0,map:false,refinement:r.refinement}):r
   if(!ref.ok)return {ok:false,error:'reference / '+ref.error}
   const psiD=r.psiD+end*id,psiQ=r.psiQ+end*iq
   const q=iq!==0?psiQ/iq:null,d=id!==0?(psiD-ref.psiD)/id:null
   const result={ok:true,psiD,psiQ,psiD0:ref.psiD,Ld:d,Lq:q,
     points:r.points,residual:Math.max(r.residual,ref.residual)}
   for(const k of ['nodes','elements','iterations','orders','modes','Ldd','Lqq','Ldq','Lqd','peakT','extrapolatedFraction','regions','map','meshInfo']){
     if(r[k]!=null)result[k]=r[k]
   }
   if(input.zeroCheck){
     // A true zero-current solve on the SAME grid. Do not replace the
     // uncorrected secant used by other solvers or the periodic scan.
     const z=id===0&&iq===0?r:iq===0?ref:driver.solve({...input,id:0,iq:0,map:false,refinement:r.refinement})
     if(!z.ok||z.nodes!==r.nodes)return {ok:false,error:'zero / '+(z.error||'mesh')}
     result.openD=z.psiD
     result.openQ=z.psiQ
     result.LqDelta=iq!==0?(psiQ-z.psiQ)/iq:null
     result.residual=Math.max(result.residual,z.residual)
   }
   if(r.Ldd!=null){result.Ldd+=end;result.Lqq+=end}
   if(r.extrapolatedFraction!=null)result.maxBeyond=Math.max(r.extrapolatedFraction,ref.extrapolatedFraction)
   if(![psiD,psiQ,result.residual,...[d,q].filter(x=>x!==null)].every(Number.isFinite))return {ok:false,error:'range'}
   return result
 }
 function femPoint(input){
   const {end=0}=input
   if(!Number.isFinite(end)||end<0)return {ok:false,error:'end'}
   const driver=Audit.driver(F,input.offset)
   const result=stage(driver,input,end)
   if(!result.ok||!input.compare||!(input.level>1||input.adaptive))return result
   const base=stage(driver,{...input,level:1,map:false,adaptive:false,refinement:undefined},end)
   if(!base.ok)return {ok:false,error:'coarse / '+base.error}
   const compare={nodes:base.nodes,elements:base.elements,residual:base.residual}
   for(const k of ['Ld','Lq','Ldq','psiD','psiQ']){
     compare[k]=base[k]
     compare[k+'Pct']=base[k]!==null&&Math.abs(base[k])>1e-14?100*(result[k]/base[k]-1):null
   }
   result.compare=compare
   return result
 }
 // Compare three grids at one angle, order, material, offset and current.
 // Reuse the selected solution. No solver reference or fitted term enters this test.
 function convergence(job,selected,progress,uniform){
   const rows=[]
   const grids=uniform?[[1,false],[2,false],[3,false]]:[[1,false],[1,true],[2,false]]
   for(const [level,adaptive] of grids){
     progress({phase:'grid',i:rows.length+1,n:3})
     const r=job.level===level&&!!job.adaptive===adaptive?selected:
       femPoint({...job,level,adaptive,zeroCheck:false,count:24,compare:false,map:false,refinement:undefined})
     rows.push({...r,level,adaptive,order:job.order})
     if(!r.ok)break
   }
   if(rows.length<3)return {ok:false,error:rows.at(-1).error,status:'incomplete',pass:false,rows:[],changes:[]}
   return {...Audit.check(rows),uniform}
 }
 function solve(o,progress=()=>{}){
   const {g,id,iq,network,end=0,mode='auto',level=1,count=360,angle=0}=o||{}
   if(g?.structure!=='spm'||!g.material?.bh||![end,id,iq,angle].every(Number.isFinite)||end<0||
      ![1,2].includes(level)||!['auto','sdm','all'].includes(mode)||!Number.isInteger(count)||count<12||count>4096||
      !network||![network.Ld,network.Lq,network.psiD,network.psiQ].every(Number.isFinite))return {ok:false,error:'input'}
   const input={g,id,iq,count,level,angle}
   const samples=o.samples??0,order=o.order??1,axisMode=o.axisMode??'native'
   if(![1,2].includes(order)||!['native','zero','auto'].includes(axisMode))return {ok:false,error:'field options'}
   const extended=order===2||axisMode!=='native'||!!o.convergence
   if(o.convergence==='uniform'&&order!==2)return {ok:false,error:'order'}
   if(extended&&mode==='sdm')return {ok:false,error:'fem required'}
   if(!Number.isSafeInteger(samples)||samples<0||samples>144||samples%2||samples===2||samples&&mode==='sdm')return {ok:false,error:'samples'}
   const sdm=stage(S,input,end)
   const reasons=[]
   if(!sdm.ok)reasons.push('sdm')
   else for(const k of ['Ld','Lq']){
     const b=network[k]
     if(sdm[k]===null||!(b>0)||Math.abs(sdm[k]/b-1)>.05)reasons.push(k)
   }
   if(Math.abs(network.reverseLdq||0)>1e-13)reasons.push('reverse')
   if(network.shoeB>=1.7)reasons.push('peak')
   if(samples)reasons.push('angle')
   if(extended)reasons.push('audit')
   const run=mode==='all'||(mode==='auto'&&reasons.length>0)
   const result={ok:sdm.ok,network,id,iq,level,angle,end,mode,reasons,sdm}
   if(run){
     progress({phase:'fem',sdm,reasons})
     const job={...input,end,order,stackingFactor:o.stackingFactor,tail:o.tail,adaptive:!!o.adaptive,
       compare:!!o.compare&&!o.convergence,map:!!o.map,zeroCheck:axisMode!=='native'}
     result.order=order
     result.axisMode=axisMode
     if(axisMode==='auto'){
       progress({phase:'zero',i:0,n:6})
       const z=result.zero=Audit.zero({...job,zeroSamples:6},F,progress)
       if(!z.ok||!Number.isFinite(z.offset))return {...result,ok:false,error:z.error||'axis'}
       job.offset=z.offset
       // Report SDM in the same dq frame. The quick network remains an independent input.
       result.sdm=stage(Audit.driver(S,z.offset),input,end)
     }
     const fem=femPoint(job)
     result.fem=fem
     result.ok=result.sdm.ok&&fem.ok
     if(fem.ok&&o.convergence){
       result.convergence=convergence(job,fem,progress,o.convergence==='uniform')
       if(!result.convergence.ok)result.ok=false
     }
     if(fem.ok&&samples){
       result.scan=Cycle.scan({...job,zeroCheck:false,samples,full:!!o.full},femPoint,progress,fem)
       if(!result.scan.ok)result.ok=false
     }
     if(fem.ok&&result.sdm.ok){
       let sum=0,den=0
       for(let i=0;i<count;i++)for(const key of ['br','bt']){
         const a=result.sdm.points[i][key],b=fem.points[i][key]
         sum+=(a-b)**2;den+=b*b
       }
       result.fieldDifference=den>0?Math.sqrt(sum/den):null
     }
   }
   return result
 }
 const api={solve,femPoint,scan:(o,progress)=>Cycle.scan(o,femPoint,progress)}
 root.PMFieldLink=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
