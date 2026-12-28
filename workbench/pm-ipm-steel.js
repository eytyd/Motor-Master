// SPDX-License-Identifier: GPL-3.0-only
// Magnetic field study, SI units. Optional monotone J(H) interpolation,
// a two-source continuation, and matching-curve studies. No torque data.
(function(root){
 'use strict'
 const mu=4e-7*Math.PI
 const err=error=>({ok:false,error})
 const polar=([b,h])=>b-mu*h
 function valid(t){
   return Array.isArray(t)&&t.length>2&&t.length<=2048&&t.every((v,i)=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]<=5&&v[1]<=1e7&&
     (i?v[0]>t[i-1][0]&&v[1]>t[i-1][1]&&polar(v)>=polar(t[i-1])-1e-10:v[0]===0&&v[1]===0))
 }
 function same(a,b){
   return a?.length===b?.length&&a.every((r,i)=>Math.abs(r[0]-b[i][0])<1e-8&&Math.abs(r[1]-b[i][1])<1e-8)
 }
 // Preserve every measurement. Interpolate magnetization with a
 // shape-preserving weighted harmonic mean of adjacent secants.
 function smooth(points){
   const n=points.length,h=points.map(t=>t[1]),J=points.map(polar),step=[],q=[],d=[]
   for(let i=0;i<n-1;i++){
     step.push(h[i+1]-h[i]);q.push(Math.max(0,(J[i+1]-J[i])/step[i]))
   }
   d[0]=q[0];d[n-1]=q[n-2]
   for(let i=1;i<n-1;i++){
     const a=step[i-1]+2*step[i],b=2*step[i-1]+step[i]
     d[i]=q[i-1]&&q[i]?(a+b)/(a/q[i-1]+b/q[i]):0
   }
   const out=[],count=Math.min(12,Math.floor(3900/n))
   for(let i=0;i<n-1;i++){
     out.push([...points[i]])
     for(let j=1;j<count;j++){
       const t=j/count,u=1-t,H=h[i]+step[i]*t
       const delta=step[i]*t*(q[i]*t*(1+2*u)+d[i]*u*u-d[i+1]*u*t)
       out.push([J[i]+delta+mu*H,H])
     }
   }
   out.push([...points[n-1]])
   return out
 }
 // A rational J(H) segment joins the terminal public data to the
 // final polarization of an independently published high-field fit.
 // Stop there. Do not use a fitted slope indefinitely above its domain.
 function bridge(points,anchor){
   const end=points.at(-1),before=points.at(-2)
   const H=end[1],J=polar(end),s=(J-polar(before))/(H-before[1])
   const dh=anchor[1]-H,dj=polar(anchor)-J
   if(!(dh>0&&dj>0&&s*dh>dj))return null
   const c=dj*dh/(s*dh-dj),bh=smooth(points)
   for(let i=1;i<=80;i++){
     const u=H*Math.expm1(Math.log1p(dh/H)*i/80)
     bh.push([J+s*c*u/(c+u)+mu*(H+u),H+u])
   }
   bh[bh.length-1]=anchor.slice()
   return bh
 }
 // Fit the high-field approach to saturation using the two highest
 // measured fields of the same material. J(H) = Js - C / H².
 function approach(points){
   const [last,prev]=[points.at(-1),points.at(-2)]
   const h=last[1],jp=polar(prev),j=polar(last)
   if(!(h>=1e4&&h<1e6&&prev[1]>0&&j>jp))return null
   const a=(j-jp)/((h/prev[1])**2-1),js=j+a
   if(!(a>0&&js<=2.5&&js>j))return null
   const nodes=points.map(v=>v.slice())
   for(let i=1;i<=36;i++){
     const t=h*(1e6/h)**(i/36)
     nodes.push([j+a*(1-(h/t)**2)+mu*t,t])
   }
   return {bh:smooth(nodes),js}
 }
 // Exponential approach J = Js - c exp(-beta H). Infer the decay
 // from the last three secants of the SAME sheet. Work on polarization
 // so the differential permeability is bounded below by free space.
 function exponential(points){
   if(points.length<5)return null
   const rows=points.slice(-4),z=rows.at(-1),H=z[1],J=polar(z)
   if(H<5000||H>5e5)return null
   const slopes=rows.slice(1).map((u,i)=>[(u[1]+rows[i][1])/2,Math.log((polar(u)-polar(rows[i]))/(u[1]-rows[i][1]))])
   const mean=k=>slopes.reduce((s,r)=>s+r[k]/slopes.length,0)
   const h=mean(0),s=mean(1)
   const beta=-slopes.reduce((v,r)=>v+(r[0]-h)*(r[1]-s),0)/slopes.reduce((v,r)=>v+(r[0]-h)**2,0)
   const excess=Math.exp(s-beta*(H-h))/beta
   if(!(beta>0&&excess>0&&J+excess<=2.5))return null
   const data=points.map(t=>t.slice())
   for(let i=1;i<=48;i++){
     const h=H*(1e6/H)**(i/48)
     data.push([J-excess*Math.expm1(-beta*(h-H))+mu*h,h])
   }
   return {bh:smooth(data),js:J+excess,beta}
 }
 function prepare(points,mode='linear'){
   if(mode==='linear')return {ok:true,mode,bh:points,measured:points?.at(-1)}
   if(!valid(points))return err('polarization')
   if(mode==='monotone')return {ok:true,mode,bh:smooth(points),measured:points.at(-1)}
   if(mode==='approach'||mode==='exponential'){
     const a=mode==='approach'?approach(points):exponential(points)
     return a?{...a,ok:true,mode,measured:points.at(-1)}:err('high field')
   }
   if(mode!=='extended')return err('steel mode')
   const db=root.PMHighField||(typeof require!=='undefined'&&require('./pm-high-field'))
   const a=db?.grades?.find(v=>v.id==='sura-m350-50a'),b=db?.grades?.find(v=>v.id==='fit-m350-50a')
   if(!a||!b||!same(points,a.bh))return err('M350-50A required')
   const bh=bridge(points,b.bh.at(-1))
   return bh?{ok:true,mode,bh,measured:points.at(-1),sources:[a.id,b.id]}:err('steel fit')
 }
 const api={prepare,smooth,valid,bridge}
 root.PMIPMSteel=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
