// SPDX-License-Identifier: GPL-3.0-only
// Adaptive full-current edge in the (negative Id, Iq) quadrant.
// The field solver supplies both flux and the local differential
// inductance matrix. No reference-machine curves enter knot selection.
(function(root){
 'use strict'
 const half=Math.PI/2
 function knots(map){
   const n=map.angles-1,a=map.knots.angle,peak=map.identity.limit*Math.SQRT2
   return Array.from({length:n+1},(_,i)=>{
     const u=i/n,t=half*u*(1+a*(1-u))
     const [d,q,Ld,M,N,Lq]=map.values[map.values.length-n-1+i],c=peak*Math.cos(t),s=peak*Math.sin(t)
     return {t,d,q:i===n?0:q,dd:i===n?0:-Ld*c-M*s,dq:-N*c-Lq*s}
   })
 }
 function pair(a,b,t,k){
   const h=b.t-a.t,u=(t-a.t)/h,l=a[k],r=b[k],m=a['d'+k]*h,n=b['d'+k]*h
   const A=3*(r-l)-2*m-n,B=2*(l-r)+m+n
   return [l+u*(m+u*(A+B*u)),(m+u*(2*A+3*B*u))/h]
 }
 function candidates(map){
   const k=knots(map),choices=[]
   for(let i=1;i<k.length;i++){
     const a=k[i-1],b=k[i],w=b.t-a.t,t=a.t+w*.5
     if(t<Math.PI/4)continue
     const dev=Math.hypot(b.dd-a.dd,b.dq-a.dq)*w/8
     const mid=Math.hypot(pair(a,b,t,'d')[0],pair(a,b,t,'q')[0])
     const score=dev/Math.max(mid* Math.max(.05,Math.cos(t)),1e-8)
     if(score>.004||i===k.length-1)choices.push({i,score,t})
   }
   return choices.sort((a,b)=>b.score-a.score).slice(0,5).sort((a,b)=>a.i-b.i)
 }
 function refine(map,make,progress){
   const edge=candidates(map),n=map.positions,k=knots(map),peak=map.identity.limit*Math.SQRT2
   for(const item of edge)item.flux=[0,0,0,0,0,0]
   let maxResidual=0
   for(let j=0;j<n;j++){
     progress({phase:'edge',i:j+1,n})
     const F=make(map.span*j/n)
     if(!F.ok)return F
     for(const {t,flux}of edge){
       const z=F.state(-peak*Math.sin(t),peak*Math.cos(t))
       if(!z.ok)return z
       for(const [i,q]of [z.psiD,z.psiQ,z.Ldd,z.Ldq,z.Lqd,z.Lqq].entries())flux[i]+=q/n
       maxResidual=Math.max(maxResidual,z.residual)
     }
   }
   for(const v of edge){
     const a=k[v.i-1],b=k[v.i]
     v.error=Math.hypot(v.flux[0]-pair(a,b,v.t,'d')[0],v.flux[1]-pair(a,b,v.t,'q')[0])
   }
   return {ok:true,edge,maxResidual}
 }
 function valid(map){
   if(!map.adaptive)return map.edge==null
   if(!Array.isArray(map.edge))return false
   const expected=candidates(map)
   return map.edge.length===expected.length&&map.edge.every((v,j)=>{
     const e=expected[j],f=v?.flux
     return v?.i===e.i&&Math.abs(e.t-v.t)<1e-12&&Math.abs(e.score-v.score)<1e-10&&
       Number.isFinite(v.error)&&v.error>=0&&Array.isArray(f)&&f.length===6&&f.every(x=>Number.isFinite(x)&&Math.abs(x)<1e4)&&
       f[2]>0&&f[5]>0&&Math.abs(f[4]-f[3])<1e-6*Math.sqrt(f[2]*f[5])&&f[2]*f[5]>f[3]*f[4]
   })
 }
 function evaluator(map){
   const peak=map.identity.limit*Math.SQRT2
   const mid=new Map(map.edge.map(({i,t,flux})=>{
     const [d,q,Ld,M,N,Lq]=flux,c=peak*Math.cos(t),s=peak*Math.sin(t)
     return [i,{t,d,q,dd:-Ld*c-M*s,dq:-N*c-Lq*s}]
   }))
   const k=knots(map)
   // Difference of the refined physical-angle Hermite curve and the
   // original transformed interpolant. Both endpoint jets coincide.
   // Extend with zero radial derivative at both radial boundaries.
   return (i,t,x,dx,dt,values)=>{
     const m=mid.get(i)
     if(!m)return
     const a=k[i-1],b=k[i],w=x*x*(3-2*x),dw=6*x*(1-x)*dx
     for(const [h,key]of ['d','q'].entries()){
       const [fine,slope]=t<=m.t?pair(a,m,t,key):pair(m,b,t,key)
       const v=values[h],diff=fine-v[2]
       v[0]+=w*diff
       v[1]+=dw*diff+w*(slope-v[3])*dt
     }
   }
 }
 // Second spatial resolution, averaged on the very same angle grid.
 // Use the two pure-d solves to reconstruct a conservative correction
 // W'(id,iq)=integral Delta psi_d(t,0)dt + iq^2 Delta Lqq(id)/2.
 // No symmetry-breaking q-axis residual is injected at the d axis.
 function axis(map,make,progress){
   const n=map.positions,peak=map.identity.limit*Math.SQRT2
   const rows=[Array(6).fill(0),Array(6).fill(0)]
   let residual=0,maxIron=0
   for(let j=0;j<n;j++){
     progress({phase:'axis',i:j+1,n})
     const F=make(map.span*j/n)
     if(!F.ok)return F
     for(const [i,r] of rows.entries()){
       const z=F.state(-peak*i,0,true)
       if(!z.ok)return z
       for(const [h,q] of [z.psiD,z.psiQ,z.Ldd,z.Ldq,z.Lqd,z.Lqq].entries())r[h]+=q/n
       residual=Math.max(residual,z.residual)
       maxIron=Math.max(maxIron,z.extrapolatedFraction)
     }
   }
   return {ok:true,axis:{level:3,rows},residual,maxIron}
 }
 function axisValid(a){
   return a?.level===3&&Array.isArray(a.rows)&&a.rows.length===2&&a.rows.every(r=>
     Array.isArray(r)&&r.length===6&&r.every(v=>Number.isFinite(v)&&Math.abs(v)<1e4)&&
     r[2]>0&&r[5]>0&&Math.abs(r[3]-r[4])<1e-6*Math.sqrt(r[2]*r[5])&&r[2]*r[5]>r[3]*r[4])
 }
 function correction(map){
   const I=map.identity.limit*Math.SQRT2
   const [a,b]=map.axis.rows.map((row,i)=>row.map((v,j)=>v-map.values[i?map.values.length-1:0][j]))
   const A={d:a[0],dd:-I*a[2],t:0},B={d:b[0],dd:-I*b[2],t:1}
   const slope=(a[5]-b[5])/I
   return (d,q,values)=>{
     const delta=pair(A,B,d/I,'d')[0],qSlope=a[5]-d*slope
     values[0][0]+=delta+q*q*slope/2
     values[0][1]+=q*slope
     values[1][0]+=q*qSlope
     values[1][1]+=qSlope
   }
 }
 // Paired current-circle solves. Sample exactly the same physical current
 // vectors and rotor positions as the primary polar knots. No speed or
 // torque target participates in the choice of knots.
 function indices(map){
   const n=map.angles-1
   if(map.annular)return [...new Set([0,Math.round(n/3),Math.round(2*n/3),n-3,n-2,n-1,n])].sort((a,b)=>a-b)
   return [0,Math.round(n/3),Math.round(2*n/3),n-1,n]
 }
 function sweep(map,make,progress){
   const n=map.positions,I=map.identity.limit*Math.SQRT2,base=knots(map)
   const turns=indices(map).map(k=>base[k].t)
   const study=[]
   let residual=0,maxIron=0
   for(const level of [1,3]){
     const rows=Array.from({length:turns.length+1},()=>Array(6).fill(0))
     let mesh
     for(let j=0;j<n;j++){
       progress({phase:'axis',i:(level===1?0:n)+j+1,n:2*n})
       const F=make(map.span*j/n,level)
       if(!F.ok)return F
       const m=F.meshInfo
       if(!mesh)mesh={unknowns:m.unknowns,gap:m.gapMesh.steps,layers:m.gapMesh.layers,minJ:m.minJacobianRatio}
       mesh.minJ=Math.min(mesh.minJ,m.minJacobianRatio)
       for(const [i,r] of rows.entries()){
         const t=turns[i-1]
         const z=F.state(!i?0:-I*Math.sin(t),!i||i===turns.length?0:I*Math.cos(t),true)
         if(!z.ok)return z
         for(const [h,q] of [z.psiD,z.psiQ,z.Ldd,z.Ldq,z.Lqd,z.Lqq].entries())r[h]+=q/n
         residual=Math.max(residual,z.residual)
         maxIron=Math.max(maxIron,z.extrapolatedFraction)
       }
     }
     study.push({level,mesh,rows})
   }
   const fine=study[1].rows
   return {ok:true,study,axis:{level:3,rows:[fine[0],fine.at(-1)]},residual,maxIron}
 }
 function sweepValid(map){
   const a=map.study,n=indices(map).length+1
   const ok=m=>m&&Number.isInteger(m.unknowns)&&m.unknowns>0&&Number.isInteger(m.gap)&&m.gap>0&&Number.isFinite(m.minJ)&&m.minJ>0
   if(!Array.isArray(a)||a.length!==2||!ok(map.mesh)||map.mesh.layers!==5)return false
   if(!a.every((t,i)=>t?.level===1+2*i&&ok(t.mesh)&&t.mesh.layers===3+4*i&&
     Array.isArray(t.rows)&&t.rows.length===n&&t.rows.every(r=>axisValid({level:3,rows:[r,r]}))))return false
   for(const k of ['unknowns','gap'])if(!(a[0].mesh[k]<map.mesh[k]&&map.mesh[k]<a[1].mesh[k]))return false
   const fine=a[1].rows
   return [fine[0],fine.at(-1)].every((row,j)=>row.every((v,i)=>v===map.axis.rows[j][i]))
 }
 // At r=I fit the gradient of a single coenergy W to the difference
 // between two meshes. In the (-sin(t),cos(t)) frame F=W/I satisfies
 // F_u = normal flux, F_t/u = tangential flux (u=r/I). Derive both
 // from the same potential, including the q-column of the Hessian.
 function surface(map,level){
   if(level===2)return null
   const I=map.identity.limit*Math.SQRT2,K=knots(map)
   const rows=map.study[level===1?0:1].rows
   const delta=(r,v)=>r.map((x,k)=>x-v[k])
   const a=delta(rows[0],map.values[0]),last=delta(rows.at(-1),map.values.at(-1))
   const curve=indices(map).map((k,j)=>{
     const {t}=K[k],q=map.values[map.values.length-map.angles+k]
     let [d,b,L,M,N,H]=delta(rows[j+1],q)
     if(k===map.angles-1){b=M=N=0}
     const c=Math.cos(t),s=Math.sin(t)
     const gd=-I*(L*c+M*s),gq=-I*(N*c+H*s)
     const radial=-s*d+c*b,tangential=-c*d-s*b
     return {t,r:radial,dr:tangential-s*gd+c*gq,g:tangential,dg:-radial-c*gd-s*gq}
   })
   // The integration constant is the Hermite line integral on negative Id.
   curve.at(-1).w=-(a[0]+last[0])/2+I*(a[2]-last[2])/12
   for(let j=curve.length-2;j>=0;j--){
     const b=curve[j+1],v=curve[j],h=b.t-v.t
     v.w=b.w-h*((v.g+b.g)/2+h*(v.dg-b.dg)/12)
   }
   function arc(l,r,x,key){
     const h=r.t-l.t,u=(x-l.t)/h,v=l[key],m=l['d'+key]*h,n=r['d'+key]*h
     const b=3*(r[key]-v)-2*m-n,c=2*(v-r[key])+m+n
     return [v+u*(m+u*(b+u*c)),(m+u*(2*b+3*u*c))/h,(2*b+6*u*c)/h**2,
       h*u*(v+u*(m/2+u*(b/3+c*u/4)))]
   }
   return (d,q,f)=>{
     const u=Math.min(1,Math.hypot(d,q)/I),t=Math.atan2(d,q)
     const s=Math.sin(t),c=Math.cos(t),x=a[0]
     let j=1
     while(j<curve.length-1&&curve[j].t<t)j++
     const l=curve[j-1],r=curve[j]
     const [v,vt,vtt]=arc(l,r,t,'r'),[g,gt,,z]=arc(l,r,t,'g')
     // Subtract the open-circuit affine field. The remaining Hermite
     // extension starts at u^3 so the origin retains its measured tangent.
     const h=I*(a[2]*s*s+a[5]*c*c)/2,ht=I*(a[2]-a[5])*s*c,htt=I*(a[2]-a[5])*(c*c-s*s)
     const A=l.w+z+s*x-h,B=v+s*x-2*h
     const At=g+c*x-ht,Bt=vt+c*x-2*ht
     const Att=gt-s*x-htt,Btt=vtt-s*x-2*htt
     // F_res=u^3 (P + u Q). The Hessian is evaluated without 1/r.
     const P=4*A-B,Q=B-3*A,Pt=4*At-Bt,Qt=Bt-3*At
     const fr=u*u*(3*P+4*u*Q),ft=u*u*(Pt+u*Qt)
     const rr=u*(6*P+12*u*Q),rt=u*(2*Pt+3*u*Qt)
     const tt=u*(3*P+4*u*Q+4*Att-Btt+u*(Btt-3*Att))
     f[0][0]+=x-a[2]*d-s*fr-c*ft
     f[1][0]+=a[5]*q+c*fr-s*ft
     f[0][1]+=((tt-rr)*s*c+(s*s-c*c)*rt)/I
     f[1][1]+=a[5]+(rr*c*c-2*rt*c*s+tt*s*s)/I
   }
 }
 const api={indices,sweep,sweepValid,surface,axis,axisValid,correction,knots,pair,candidates,valid,refine,evaluator}
 root.PMIPMEdge=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
