// SPDX-License-Identifier: GPL-3.0-only
// Side-by-side check for grid-synchronous sampling errors. No measured
// or reference torques are used. The screening result remains L2 / 24.
;(function(root){
 'use strict'
 const C=root.PMIPMConvergence||require('./pm-ipm-convergence')
 const tau=Math.PI*2
 const bad=error=>({ok:false,error})
 function check(sweeps,span,order){
   const n=192
   if(!(Number.isFinite(span)&&span>0&&Number.isInteger(order)&&order>0&&order*4<n&&
     Array.isArray(sweeps)&&sweeps.length===3))return bad('alias')
   const origin=sweeps[0]?.rows?.[0]?.angle
   if(!Number.isFinite(origin))return bad('alignment')
   const series=[],levels=[]
   const range=a=>Math.max(...a)-Math.min(...a)
   let maximum=0
   for(const [i,v] of sweeps.entries()){
     if(!(v?.level===i+1&&v.minJ>0&&Number.isFinite(v.minJ)&&v.rows?.length===n))return bad('mesh')
     const f=v.gap*span/tau,k=Math.round(f)
     if(!(k>0&&Math.abs(f-k)<1e-6))return bad('period')
     for(const [j,r]of v.rows.entries()){
       if(![r?.angle,r?.residual,r?.stressTorque,r?.cogging].every(Number.isFinite)||r.residual<0)return bad('data')
       if(Math.abs(r.angle-origin-j*span/n)>1e-9)return bad('alignment')
       maximum=Math.max(maximum,r.residual)
     }
     const load=v.rows.map(t=>t.stressTorque),open=v.rows.map(t=>t.cogging)
     const mean=load.reduce((a,b)=>a+b)/n
     const amp=a=>{
       if(2*k>=n)return null
       let x=0,y=0
       for(let j=0;j<n;j++){const t=tau*j*k/n;x+=a[j]*Math.cos(t);y+=a[j]*Math.sin(t)}
       return 2*Math.hypot(x,y)/n
     }
     const pp=range(load),cog=range(open)
     const delta=a=>Math.max(...[0,1].map(q=>100*Math.abs(range(a.filter((v,j)=>j%2===q))-range(a))/Math.max(.1,range(a))))
     levels.push({level:v.level,gap:v.gap,mean,pp,cog,ripple:Math.abs(mean)>1e-7?100*pp/Math.abs(mean):null,
       gridOrder:k,gridLoad:amp(load),gridOpen:amp(open),ppChange:delta(load),cogChange:delta(open)})
     series.push({gap:v.gap,load,open})
   }
   const grade=C.traceSeries(series,order)
   if(!grade.ok)return bad(grade.reason)
   const failed=[...grade.failed]
   if(maximum>=1e-8)failed.push('residual')
   if(levels.some(v=>2*v.gridOrder>=n))failed.push('alias')
   return {ok:true,passed:!failed.length,failed,levels,grade,sweeps,maximum,n}
 }
 function solve(input,progress=()=>{}){
   const F=root.PMIPMField||require('./pm-ipm-field')
   let mid,lo,hi,shift,split,count=0
   const sweeps=[]
   for(const level of [2,1,3]){
     const rows=[]
     let mesh,minJ=Infinity
     for(let j=0;j<8;j++){
       const initial=level===2&&j===0
       const v=F.solve({...input,angle:(input.angle??0)+(j===0?0:mid.span*j/192),level,samples:24,
         sliding:true,graded:true,localIron:true,resolveGap:true,poleStudy:true,virtualGap:true,ironRule7:true,compare:false,
         map:initial&&input.map!==false,...(j&&!initial?{coupled:false,slotTorque:false,harmonics:false}:{})},
         t=>progress({...t,i:count+t.i,n:576,level}))
       if(!v.ok)return v
       count+=24
       if(initial)mid=v
       if(level===1&&!j)lo=v
       if(level===3&&!j)hi=v
       if(level===2&&j===4)shift=v
       if(level===3&&j===4)split=v
       const m=v.meshInfo
       if(!mesh)mesh=m
       if(m.unknowns!==mesh.unknowns||m.gapMesh.steps!==mesh.gapMesh.steps||Math.abs(v.span-mid.span)>1e-12)return bad('mesh')
       minJ=Math.min(minJ,m.minJacobianRatio)
       for(const [q,{angle,stressTorque,cogging,residual}]of v.rows.entries())rows[8*q+j]={angle,stressTorque,cogging,residual}
     }
     sweeps[level-1]={level,gap:mesh.gapMesh.steps,minJ,rows}
   }
   mid.compare=lo
   const c=mid.convergence=C.assess([lo,mid,hi,shift])
   if(!c.ok)return mid
   const trace=(g,rows=g.rows)=>({gap:g.meshInfo.gapMesh.steps,load:rows.map(r=>r.stressTorque),open:rows.map(r=>r.cogging)})
   const order=hi.meshInfo.gapMesh.coggingOrder*hi.span/tau
   if(Math.abs(order-Math.round(order))>1e-7)return bad('period')
   c.trace=C.traceSeries([lo,mid,hi].map(g=>trace(g)),Math.round(order),trace(hi,hi.rows.flatMap((r,i)=>[r,split.rows[i]])))
   c.gaps=sweeps.map(t=>t.gap)
   c.dense=check(sweeps,mid.span,Math.round(order))
   if(!c.dense.ok)return bad(c.dense.error)
   c.residual=Math.max(c.residual,c.dense.maximum)
   c.failed=[...new Set([...c.failed,...(c.trace.failed||[c.trace.reason]),...c.dense.failed.map(t=>'192.'+t)])]
   c.passed=c.failed.length===0
   return mid
 }
 function csv(d){
   const out=['level,gap,position,mechanical_deg,load_Nm,open_Nm,residual']
   for(const v of d.sweeps)for(const [i,r]of v.rows.entries())out.push([v.level,v.gap,i,r.angle*360/tau,r.stressTorque,r.cogging,r.residual].join(','))
   return out.join('\r\n')+'\r\n'
 }
 root.PMIPMPhase={solve,check,csv}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.PMIPMPhase
})(globalThis)
