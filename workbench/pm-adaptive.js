// SPDX-License-Identifier: GPL-3.0-only
// Local dual magnetic mesh for a radial SPM section. SI electrical quantities.
// Loop fluxes are normalized by the material polarization at 10 kA/m.
// Shared edges carry the difference of adjacent mesh fluxes. See pm-adaptive.md.
(function(root){
 'use strict'
 const spectrum=root.MMPMSpatialSpectrum||require('./pm-spatial-spectrum.js')
 const spatial=root.MMPMSpatial||require('./pm-spatial.js')
 const clamp=x=>Math.max(0,Math.min(1,x)),sqrt=Math.sqrt
 const dot=(a,b)=>{let r=0;for(let i=0;i<a.length;i++)r+=a[i]*b[i];return r}
 // Folding the ring into 0,1,Q-1,2,Q-2,... keeps the closing edge in band.
 // A lower band stores the symmetric tangent matrix, then its Cholesky factor.
 function factor(m,x){
   const {N,bw,edges,weight,n}=m,w=bw+1,B=new Float64Array(w*N)
   for(let i=0;i<N;i++)B[i*w]=weight[i]*(1+(x?Math.abs(x[i])**n:0))
   for(const [a,b,r] of edges){
     B[a*w]+=r;B[b*w]+=r
     B[Math.max(a,b)*w+Math.abs(a-b)]-=r
   }
   for(let i=0;i<N;i++){
     const first=Math.max(0,i-bw),idx=i*w
     for(let j=first;j<=i;j++){
       let v=B[idx+i-j]
       for(let k=first;k<j;k++)v-=B[idx+i-k]*B[j*w+j-k]
       if(i===j){
         if(!(v>0&&Number.isFinite(v)))return null
         B[idx]=sqrt(v)
       }else B[idx+i-j]=v/B[j*w]
     }
   }
   return rhs=>{
     const v=Float64Array.from(rhs)
     for(let i=0;i<N;i++){
       for(let t=1;t<=bw&&t<=i;t++)v[i]-=B[i*w+t]*v[i-t]
       v[i]/=B[i*w]
     }
     for(let i=N-1;i>=0;i--){
       v[i]/=B[i*w]
       for(let t=1;t<=bw&&t<=i;t++)v[i-t]-=B[i*w+t]*v[i]
     }
     return v
   }
 }
 function drops(m,x){
   const f=new Float64Array(m.N)
   for(let i=0;i<m.N;i++)f[i]=m.weight[i]*x[i]*(1+Math.abs(x[i])**m.n/(m.n+1))
   for(const [a,b,r] of m.edges){
     const y=r*(x[a]-x[b]);f[a]+=y;f[b]-=y
   }
   return f
 }
 function prepare({g,l,c,pitch,muR,carter}){
   const spec=spectrum.solve({g,pitch,muR,carter})
   if(!spec.ok||!l.spatial||!l.shoulderLimit)return null
   const {n,Q,aliasFraction:alias}=l.spatial,J=l.shoulderLimit,span=g.slotWidth-g.opening
   const tip=l.shoulderDemand/J,tooth=c.toothB/J,back=c.statorB/J
   const tau=Math.PI*g.bore/Q,ratio=l.effectiveGap/tau
   const order=[0],columns=[],edges=[],bias=[],weight=[],d=[],q=[]
   for(let j=1;j<Q;j++)order.push(j%2?(j+1)/2:Q-j/2)
   const radial=ratio*g.slotWidth/g.slotDepth,side=ratio*.8/(span+.8)
   const f=b=>1/(1+Math.abs(b)**n)
   let refined=0
   function node(w,b,xd,xq){
     const i=bias.length
     bias.push(b);weight.push(w);d.push(w*xd);q.push(w*xq)
     return i
   }
   for(const j of order){
     const u=spec.slots[j],a=Math.cos(u.slotAngle),b=Math.sin(u.slotAngle)
     const X=tip*a,Y=tooth*u.md/Math.SQRT2,Z=back*u.mq/Math.SQRT2
     // Refine the lip-to-body transition where the open-bias incremental
     // permeance is poorly represented by a single interval. Fix this mesh
     // across the whole current sweep, keeping the coenergy differentiable.
     const split=Math.abs(f(X)-f(Y))>.32||Math.abs(f(.5*(X+Y))-.5*(f(X)+f(Y)))>.12
     const t=node(split?.25:.5,X,Math.SQRT2*a,Math.SQRT2*b)
     const z=split?node(.375,(X+Y)/2,(Math.SQRT2*a+u.wd)/2,(Math.SQRT2*b+u.wq)/2):-1
     const h=node(split?.25:.375,Y,u.wd,u.wq),y=node(.125,Z,u.wq,-u.wd)
     if(split){refined++;edges.push([t,z,2*radial],[z,h,2*radial])}
     else edges.push([t,h,radial])
     edges.push([h,y,radial*g.slotDepth/(g.slotDepth+g.yoke)])
     columns[j]={t,z,h,y}
   }
   for(let j=0;j<Q;j++){
     const a=columns[j],b=columns[(j+1)%Q]
     edges.push([a.t,b.t,side],[a.h,b.h,side*.8/g.slotDepth],[a.y,b.y,ratio*g.yoke/tau])
     if(a.z>=0&&b.z>=0)edges.push([a.z,b.z,side/2])
     else if(a.z>=0||b.z>=0){
       const z=a.z>=0?a.z:b.z,u=a.z>=0?b:a
       edges.push([z,u.t,side/4],[z,u.h,side/4])
     }
   }
   const N=bias.length,bw=Math.max(...edges.map(e=>Math.abs(e[0]-e[1])))
   const m={N,bw,n,Q,J,columns,edges,weight,bias,d,q,refined}
   const free=factor(m,null),idle=factor(m,bias)
   if(!free||!idle)return null
   for(const v of [d,q]){
     const a=sqrt(Q/dot(v,free(v)))
     if(!Number.isFinite(a))return null
     for(let j=0;j<N;j++)v[j]*=a
   }
   m.force=Array.from(drops(m,bias))
   m.dd0=dot(d,idle(d))/Q;m.qq0=dot(q,idle(q))/Q
   const chi=span*g.poles/(Math.PI*g.bore)
   const knee=1-f(l.tipDemand/J)
   // Open-bias geometric participation, continuous in the shoulder angle.
   const shift=knee*clamp((1.16-4*chi)/.16)*(1-alias)
   const aspect=(g.slotDepth-.8)/g.slotWidth
   const shallow=alias>0?clamp((Math.PI/2-aspect)/(Math.PI/2-1)):0
   const split=Math.cos(Math.PI*g.poles*pitch/(2*Q))**2
   m.redistribute=.5*l.main*split*knee
   m.share=shift
   m.driveD=1-shallow
   m.driveQ=sqrt(1-shallow*(1-2/Math.PI))
   m.scale=l.commonGain+shift*l.slotOpening
   m.bypass=l.spatial.harmonic*(1-m.driveQ*m.driveQ)
   m.recovery=shift*Math.min(1,2*spec.subFraction)
   m.mix=(1-shift)*(1-shallow/2)
   return m
 }
 function evaluate(m,d,q){
   const x=Float64Array.from(m.bias)
   let residual=0
   for(let iter=1;iter<=30;iter++){
     const rhs=drops(m,x)
     residual=0
     for(let j=0;j<m.N;j++){
       const inc=m.d[j]*d+m.q[j]*q
       rhs[j]=m.force[j]+inc-rhs[j]
       residual=Math.max(residual,Math.abs(rhs[j])/(1+Math.abs(inc)))
     }
     const K=factor(m,x)
     if(!K||!Number.isFinite(residual))return null
     if(residual<1e-11){
       const D=K(m.d),T=K(m.q)
       let fd=0,fq=0
       for(let j=0;j<m.N;j++){
         const delta=x[j]-m.bias[j]
         fd+=delta*m.d[j];fq+=delta*m.q[j]
       }
       return {fd:fd/m.Q,fq:fq/m.Q,dd:dot(m.d,D)/m.Q,qq:dot(m.q,T)/m.Q,dq:dot(m.d,T)/m.Q,
         residual,iterations:iter,x}
     }
     const step=K(rhs)
     let norm=0
     for(const v of step)norm=Math.max(norm,Math.abs(v))
     const damp=norm>.25?.25/norm:1
     for(let j=0;j<m.N;j++)x[j]+=damp*step[j]
   }
   return null
 }
 function solve(l,c,psi,id,iq){
   const m=l.adaptive
   if(!m||!(psi>0)||![id,iq].every(Number.isFinite))return null
   const k0=(l.main+l.differential+l.slotOpening/2)*c.scale/psi
   const k=k0*(1+m.share)
   if(!(k>0))return null
   const a=evaluate(m,k*id,k*iq),b=iq===0?a:evaluate(m,k*id,-k*iq)
   if(!a||!b)return null
   // Retain the existing pure-axis closure and the complementary share
   // of the ring energy. The projections apply to both drive and linkage.
   const old=spatial.solve(l,c,psi,id,iq,m)
   if(!old)return null
   const sd=m.dd0*(1-m.recovery),sq=m.qq0*(1-m.recovery)
   const L=m.scale,shift=m.redistribute
   // The shallow-window shunt saturates with q current. The linkage
   // and slope are derivatives of the same logarithmic coenergy.
   const z=(m.n**1.5*k0*iq)**2,bypass=m.bypass/(1+z)
   const deltaD=L*((a.dd+b.dd)/2-sd)-shift,deltaQ=L*((a.qq+b.qq)/2-sq)+shift-bypass*(1-z)/(1+z)
   const deltaDQ=L*(a.dq-b.dq)/2
   const fluxD=old.fluxD+L*((a.fd+b.fd)/(2*k)-sd*id)-shift*id
   const fluxQ=old.fluxQ+L*((a.fq-b.fq)/(2*k)-sq*iq)+(shift-bypass)*iq
   const Ldd=old.Ldd+deltaD,Lqq=old.Lqq+deltaQ,Ldq=old.Ldq+deltaDQ
   const residual=Math.max(a.residual,b.residual),iterations=Math.max(a.iterations,b.iterations)
   const adaptive={nodes:m.N,branches:m.N+m.edges.length,layers:m.refined?4:3,refined:m.refined,
     residual,iterations,deltaD,deltaQ,deltaDQ}
   const slotB=m.columns.map(col=>{
     const u=Math.abs(a.x[col.t])
     return m.J*u/(1+u**m.n)**(1/m.n)+4e-3*Math.PI*u
   })
   const shoeB=Math.max(...slotB)
   return {fluxD,fluxQ,Ldd,Lqq,Ldq,Lq:iq===0?Lqq:fluxQ/iq,shoeB,residual:old.residual,
     iterations:Math.max(old.iterations,iterations),info:{...old.info,slotB,peakSlot:slotB.indexOf(shoeB)+1,adaptive}}
 }
 const api={prepare,solve,evaluate}
 root.MMPMAdaptive=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
