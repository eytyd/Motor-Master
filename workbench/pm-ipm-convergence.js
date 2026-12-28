// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Fixed thresholds, independent of the reference package and the machine ID.
;(function(root){
 const finite=Number.isFinite
 const limits=Object.freeze({mean:1,flux:1,pp:2,cog:2,trace:2,openTrace:2})
 const mean=a=>a.reduce((s,v)=>s+v,0)/a.length
 const rms=a=>Math.sqrt(mean(a.map(v=>v*v)))
 const pp=a=>Math.max(...a)-Math.min(...a)
 function assess(grids){
   const fail=reason=>({ok:false,passed:false,reason})
   if(!Array.isArray(grids)||grids.length!==4||grids.some(g=>!Array.isArray(g?.rows)||g.rows.length!==24))return fail('samples')
   const [lo,mid,hi,shift]=grids
   const span=mid.span,t0=mid.rows[0]?.angle
   if(!(finite(t0)&&finite(span)&&span>0))return fail('angles')
   const meshes=grids.map(g=>g.meshInfo||g.mesh)
   const dofs=meshes.map(m=>m?.unknowns)
   if(!(dofs.every(Number.isInteger)&&0<dofs[0]&&dofs[0]<dofs[1]&&dofs[1]<dofs[2]&&dofs[1]===dofs[3]))return fail('resolution')
   for(const [i,g] of grids.entries()){
     const mesh=meshes[i]
     if(g.level!==[1,2,3,2][i]||mesh.order!==2||!mesh.gapMesh?.sliding||!(finite(mesh.minJacobianRatio)&&mesh.minJacobianRatio>0))return fail('mesh')
     if(!finite(g.span)||Math.abs(g.span-span)>1e-10)return fail('span')
     for(const [j,v] of g.rows.entries()){
       if(!['angle','residual','stressTorque','cogging','psiD','psiQ'].every(k=>finite(v?.[k]))||v.residual<0)return fail('data')
       if(Math.abs(v.angle-t0-(j+(i===3?.5:0))*span/24)>1e-10)return fail('alignment')
     }
   }
   const metrics=rows=>{
     const w=rows.map(t=>t.stressTorque),c=rows.map(t=>t.cogging)
     return {n:rows.length,mean:mean(w),pp:pp(w),cog:pp(c),d:mean(rows.map(v=>v.psiD)),q:mean(rows.map(v=>v.psiQ))}
   }
   const dense=mid.rows.flatMap((v,j)=>[v,shift.rows[j]])
   const levels=[lo.rows,mid.rows,hi.rows,dense].map(metrics)
   // Absolute floors correspond to 0.001 N m at 1%, and 1 µWb at 1%.
   const metric=(a,b)=>100*Math.abs(a-b)/Math.max(.1,Math.abs(b))
   const change=(a,b)=>({mean:metric(a.mean,b.mean),pp:metric(a.pp,b.pp),cog:metric(a.cog,b.cog),
     flux:100*Math.hypot(a.d-b.d,a.q-b.q)/Math.max(.0001,Math.hypot(b.d,b.q))})
   const pair=(a,b,i)=>{
     const err=k=>rms(a.rows.map((v,j)=>v[k]-b.rows[j][k]))
     return {...change(levels[i],levels[i+1]),trace:100*err('stressTorque')/Math.max(.1,levels[i+1].pp),openTrace:100*err('cogging')/Math.max(.1,levels[i+1].cog)}
   }
   const coarse=pair(lo,mid,0),fine=pair(mid,hi,1),angular=change(levels[1],levels[3])
   const residual=Math.max(...grids.flatMap(g=>g.rows.map(v=>v.residual)))
   const failed=residual>=1e-8?['residual']:[]
   for(const [k,limit]of Object.entries(limits)){
     if(!finite(fine[k])||fine[k]>limit)failed.push('mesh.'+k)
     if(fine[k]>Math.max(limit/2,coarse[k]))failed.push('trend.'+k)
     if(Object.hasOwn(angular,k)&&(!finite(angular[k])||angular[k]>limit))failed.push('angle.'+k)
   }
   return {ok:true,passed:!failed.length,failed,coarse,fine,angular,levels,residual,dofs,limits}
 }
 // One comparison rule for exported uniform angular traces and for the
 // internal sector scan. The final three resolutions determine the grade.
 const spectrumLimits=Object.freeze({mean:1,pp:2,cog:2,trace:2,openTrace:2,harmonic:2,openHarmonic:2})
 const weakeningLimits=Object.freeze({torque:2,psi:1,iq:1})
 const invalid=reason=>({ok:false,passed:false,reason})
 function judge(steps,limits,angle){
   const fine=steps.at(-1),coarse=steps.at(-2),failed=[]
   for(const [k,v] of Object.entries(limits)){
     if(!finite(fine[k])||!finite(coarse[k])||fine[k]>v)failed.push('mesh.'+k)
     if(fine[k]>Math.max(coarse[k],v/2))failed.push('trend.'+k)
     if(angle&&Object.hasOwn(angle,k)&&(!finite(angle[k])||angle[k]>v))failed.push('angle.'+k)
   }
   return {ok:true,passed:!failed.length,steps,fine,coarse,angular:angle,failed,limits}
 }
 const relative=(x,y)=>100*Math.abs(x-y)/Math.max(.1,Math.abs(y))
 function traceSeries(series,order,dense=null){
   if(!Array.isArray(series)||series.length<3)return invalid('series')
   const n=series[0]?.load?.length
   if(!(Number.isInteger(n)&&n>=8&&!(n%2)&&Number.isInteger(order)&&order>=1&&order*2<n))return invalid('samples')
   const valid=(s,k)=>[s?.load,s?.open].every(a=>Array.isArray(a)&&a.length===k&&a.every(finite))
   if(series.some((s,i)=>!valid(s,n)||!Number.isInteger(s.gap)||s.gap<1||i&&s.gap<=series[i-1].gap))return invalid('grid')
   const end=series.at(-1),angles=dense??end
   if(!valid(angles,dense?2*n:n)||dense&&['load','open'].some(k=>end[k].some((v,i)=>Math.abs(v-dense[k][2*i])>1e-10)))return invalid('alignment')
   function harmonic(xs,offset=0){
     const dt=order*2*Math.PI/xs.length
     let a=0,b=0
     for(let j=0;j<xs.length;j++){
       a+=xs[j]*Math.cos(dt*(j+offset))
       b-=xs[j]*Math.sin(dt*(j+offset))
     }
     return [2*a/xs.length,2*b/xs.length]
   }
   const summary=(v,offset=0)=>({mean:mean(v.load),pp:pp(v.load),cog:pp(v.open),harmonic:harmonic(v.load,offset),openHarmonic:harmonic(v.open,offset)})
   const scale=(err,v)=>100*err/Math.max(.1,v)
   function change(x,y,offset=0){
     const a=summary(x,offset),b=summary(y)
     const err=k=>Math.hypot(...a[k].map((v,i)=>v-b[k][i]))
     return {mean:relative(a.mean,b.mean),pp:relative(a.pp,b.pp),cog:relative(a.cog,b.cog),
       harmonic:scale(err('harmonic'),b.pp),openHarmonic:scale(err('openHarmonic'),b.cog)}
   }
   const steps=series.slice(1).map((b,i)=>{
     const a=series[i],err=k=>rms(a[k].map((v,j)=>v-b[k][j]))
     return {...change(a,b),trace:scale(err('load'),pp(b.load)),openTrace:scale(err('open'),pp(b.open))}
   })
   const angular={}
   if(order*4>=angles.load.length)return invalid('alias')
   for(const j of [0,1]){
     const take=a=>a.filter((_,i)=>i%2===j)
     const e=change({load:take(angles.load),open:take(angles.open)},angles,j/2)
     for(const [k,h]of Object.entries(e))angular[k]=Math.max(angular[k]||0,h)
   }
   return {...judge(steps,spectrumLimits,angular),order,levels:series.map(v=>({gap:v.gap,...summary(v)}))}
 }
 function weakSeries(points,I){
   if(!Array.isArray(points)||points.length<3||!(finite(I)&&I>0))return invalid('series')
   if(points.some((s,i)=>!s||!['gap','rpm','psiD','psiQ','iq','torque'].every(k=>finite(s[k]))||
     !Number.isInteger(s.gap)||s.gap<1||s.rpm<=0||s.rpm!==points[0].rpm||i&&s.gap<=points[i-1].gap||
     s.iq<0||s.iq>I+1e-5||s.torque<=0||s.ok===false))return invalid('operatingPoint')
   const steps=points.slice(1).map((b,i)=>{
     const a=points[i]
     return {torque:relative(a.torque,b.torque),psi:100*Math.hypot(a.psiD-b.psiD,a.psiQ-b.psiQ)/Math.max(1e-4,Math.hypot(b.psiD,b.psiQ)),iq:100*Math.abs(a.iq-b.iq)/I}
   })
   return judge(steps,weakeningLimits,null)
 }
 function solve(input,progress=()=>{}){
   const F=root.PMIPMField||(typeof require==='function'&&require('./pm-ipm-field'))
   const run=(level,index,offset=0)=>F.solve({...input,graded:true,angle:(input.angle||0)+offset,level,samples:24,compare:false,map:index===0&&input.map!==false,
     sliding:true,localIron:true,virtualGap:true,resolveGap:true,poleStudy:true,ironRule7:true},p=>progress({...p,pass:index+1,level,i:index*24+p.i,n:120}))
   const mid=run(2,0)
   if(!mid.ok)return mid
   const lo=run(1,1)
   if(!lo.ok)return lo
   const hi=run(3,2)
   if(!hi.ok)return hi
   const shift=run(2,3,mid.span/48)
   if(!shift.ok)return shift
   const extra=run(3,4,mid.span/48)
   if(!extra.ok)return extra
   mid.compare=lo
   mid.convergence=assess([lo,mid,hi,shift])
   const c=mid.convergence
   if(c.ok){
     const series=g=>({gap:g.meshInfo.gapMesh.steps,load:g.rows.map(t=>t.stressTorque),open:g.rows.map(t=>t.cogging)})
     const dense=series({meshInfo:hi.meshInfo,rows:hi.rows.flatMap((v,i)=>[v,extra.rows[i]])})
     const order=Math.round(hi.meshInfo.gapMesh.coggingOrder*hi.span/(2*Math.PI))
     const check=traceSeries([lo,mid,hi].map(series),order,dense)
     c.residual=Math.max(c.residual,...extra.rows.map(t=>t.residual))
     if(!(c.residual<1e-8))c.failed.push('residual')
     if(!check.passed)c.failed.push(...(check.ok?check.failed:[check.reason]))
     c.failed=[...new Set(c.failed)];c.passed=!c.failed.length
     c.trace=check
     c.gaps=[lo,mid,hi].map(g=>g.meshInfo.gapMesh.steps)
   }
   return mid
 }
 root.PMIPMConvergence={solve,assess,limits,traceSeries,weakSeries,spectrumLimits,weakeningLimits}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.PMIPMConvergence
})(globalThis)
