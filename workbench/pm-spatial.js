// SPDX-License-Identifier: GPL-3.0-only
// Incremental spatial circuit around the biased annulus. No solver results
// or preset names are used here. See pm-spatial.md for the energy convention.
(function(root){
 'use strict'
 const spectrum=root.MMPMSpatialSpectrum||require('./pm-spatial-spectrum.js')
 const shoulders=root.MMPMNetwork||require('./pm-network.js')
 const pos=v=>Number.isFinite(v)&&v>0
 const sumProduct=(a,b)=>{let v=0;for(let i=0;i<a.length;i++)v+=a[i]*b[i];return v}
 // LDLᵀ of a cyclic tridiagonal matrix. Eliminate the first Q-1 nodes,
 // keeping the final node as the border so there is no artificial slot seam.
 function factor(r,k){
   const n=r.length,m=n-1
   const inv=new Float64Array(n),sub=new Float64Array(m),edge=new Float64Array(m)
   let diag=r[0]+2*k,border=-k,last=r[m]+2*k
   for(let i=0;i<m;i++){
     if(!pos(diag))return null
     inv[i]=1/diag
     edge[i]=border*inv[i]
     last-=border*edge[i]
     if(i<m-1){
       sub[i]=-k*inv[i]
       diag=r[i+1]+2*k+k*sub[i]
       border=(i===m-2?-k:0)+k*edge[i]
     }
   }
   if(!pos(last))return null
   inv[m]=1/last
   return y=>{
     const v=Float64Array.from(y)
     for(let i=0;i<m;i++){
       v[m]-=edge[i]*v[i]
       if(i<m-1)v[i+1]-=sub[i]*v[i]
     }
     v[m]*=inv[m]
     for(let i=m-1;i>=0;i--)v[i]=v[i]*inv[i]-edge[i]*v[m]-sub[i]*v[i+1]
     return v
   }
 }
 function field(bh,b){
   const i=bh.findIndex(x=>x[0]>=b)
   if(i<1)return NaN
   const [x,y]=bh[i-1],[u,v]=bh[i]
   return y+(v-y)*(b-x)/(u-x)
 }
 function prepare({g,l,c,bh,pitch,muR,carter,coupled=false}){
   const spec=spectrum.solve({g,pitch,muR,carter})
   if(!spec.ok)return null
   const J=l.shoulderLimit,D=l.shoulderDemand/J,X=(l.tipDemand||0)/J
   const Y=c.statorB/J,B10=J+4e-3*Math.PI
   const H=field(bh,.8*B10)
   if(!pos(H))return null
   const n=Math.max(4,Math.min(18,Math.log(10000/H)/Math.log(1.25)))
   const Q=g.Q,link=l.effectiveGap*Q/(Math.PI*g.bore)*.8/(.8+g.slotWidth-g.opening)
   // A counter-rotating Q-p wave has a longer pole pitch, but drives
   // the same sampled slot locations. Average its extra path over two lips.
   const p=g.poles/2,alias=spec.aliasFraction
   const reach=alias>0&&Q>p?Math.sqrt(1+alias*(p/(Q-p)-1)/2):1
   const bias=[],d=[],q=[],force=[],sens=[]
   for(const u of spec.slots){
     const cos=Math.cos(u.slotAngle),sin=Math.sin(u.slotAngle)
     const rho=Math.hypot(reach*D*cos,Y*sin)
     const v=Math.abs(D*cos)**n
     sens.push(n*v/(1+v)**2)
     bias.push(rho)
     d.push(u.cd);q.push(u.cq)
   }
   const base=factor(new Array(Q).fill(1),link)
   if(!base)return null
   const ad=base(d),aq=base(q)
   const dd=sumProduct(d,ad),qq=sumProduct(q,aq)
   if(!pos(dd)||!pos(qq))return null
   // Constant source makes the computed open point an exact solution.
   let f=0
   for(let i=0;i<Q;i++){
     const b=bias[i]
     force.push(b*(1+b**n/(1+n))+link*(2*b-bias[(i+Q-1)%Q]-bias[(i+1)%Q]))
     f+=sens[i]*q[i]**2/Q
     d[i]*=Math.sqrt(Q/dd);q[i]*=Math.sqrt(Q/qq)
   }
   const h=l.headroom,A=l.sheet+l.slotOpening+l.throat
   const E=Math.max(0,l.differential-l.slotOpening)
   const linear=h*A*f*(X*X-1)/(X*X+1)+(2-h)*E
   const quadratic=n*n*E/2
   const harmonic=l.differential*(alias+Math.max(0,spec.subFraction-alias)*l.rotorShare)
   // The fraction of the tip response above the knee engages the q envelope.
   const transverse=Math.min(1,Math.max(0,X-1))
   // The lower, counter-rotating Q-p mode samples the same slots as p.
   // Model its remaining shoulder response only below the open-bias knee.
   // This is an engineering closure, independent of the current sweep.
   const reserve=coupled?{reverseGain:l.differential*alias*n*h*f*Math.max(0,1-D**n)}:{}
   return {Q,J,n,link,bias,force,d,q,harmonic,linear,quadratic,transverse,sensitivity:f,...reserve,
     subFraction:spec.subFraction,aliasFraction:spec.aliasFraction,dominantOrder:spec.dominantOrder,
     dominantFraction:spec.dominantFraction}
 }
 // Solve a loaded periodic circuit for a prescribed source increment.
 function ring(s,id,iq){
   const {Q,n,link,bias,force,d,q}=s
   const b=Float64Array.from(bias),rhs=new Float64Array(Q),slope=new Float64Array(Q)
   let residual=0
   for(let iter=1;iter<=32;iter++){
     residual=0
     for(let i=0;i<Q;i++){
       const x=b[i],pow=Math.abs(x)**n
       const v=force[i]+d[i]*id+q[i]*iq-x*(1+pow/(1+n))-link*(2*x-b[(i+Q-1)%Q]-b[(i+1)%Q])
       rhs[i]=v;slope[i]=1+pow
       residual=Math.max(residual,Math.abs(v))
     }
     const apply=factor(slope,link)
     if(!apply||!Number.isFinite(residual))return null
     if(residual<3e-12){
       const dd=apply(d),qq=apply(q)
       let fd=0,fq=0
       for(let i=0;i<Q;i++){
         fd+=d[i]*(b[i]-bias[i])
         fq+=q[i]*(b[i]-bias[i])
       }
       return {b,fd:fd/Q,fq:fq/Q,dd:sumProduct(d,dd)/Q,qq:sumProduct(q,qq)/Q,
         dq:sumProduct(d,qq)/Q,residual,iterations:iter}
     }
     const step=apply(rhs)
     let max=0
     for(const v of step)max=Math.max(max,Math.abs(v))
     const damp=max>.3?.3/max:1
     for(let i=0;i<Q;i++)b[i]+=step[i]*damp
   }
   return null
 }
 function solve(l,c,psi,id,iq,projection){
   const s=l.spatial,{Q,n,J}=s
   const d0=projection?.driveD??1,q0=projection?.driveQ??1,mix=projection?.mix??1
   const harmonic=s.harmonic*(1-(projection?.share??0))
   const k=(l.main+l.differential+l.slotOpening/2)*c.scale/psi
   if(!pos(k))return null
   // The old shoulder shunt now supplies the pure-axis response only.
   const D=shoulders.solve(l.branches,l,c,psi,id,0),T=shoulders.solve(l.branches,l,c,psi,0,iq)
   if(!D||!T)return null
   let fd=0,fq=0,dd=0,qq=0,dq=0,actual
   let residual=Math.max(D.residual,T.residual),iterations=Math.max(D.iterations,T.iterations)
   // Even projection of the spatial energy removes zero-current flux and
   // winding-axis offsets without subtracting a fitted constant.
   for(const sd of [1,-1])for(const sq of [1,-1]){
     if(sd===-1&&id===0||sq===-1&&iq===0)continue
     const a=ring(s,k*sd*id*d0,k*sq*iq*q0)
     if(!a)return null
     actual??=a
     const scale=(id===0?1:.5)*(iq===0?1:.5)
     fd+=scale*sd*a.fd;fq+=scale*sq*a.fq;dd+=scale*a.dd;qq+=scale*a.qq;dq+=scale*sd*sq*a.dq
     residual=Math.max(residual,a.residual*8)
     iterations=Math.max(iterations,a.iterations)
   }
   const slotB=Array.from(actual.b,z=>{
     const u=Math.abs(z)
     return J*u/(1+u**n)**(1/n)+4e-3*Math.PI*u
   })
   const shoeB=Math.max(...slotB),peakSlot=slotB.indexOf(shoeB)+1
   const hd=harmonic*(dd-1)*d0*d0,hq=harmonic*(qq-1)*q0*q0
   const hD=Math.abs(k*id)<1e-8?hd*id:harmonic*d0*(fd/k-id*d0)
   const hQ=Math.abs(k*iq)<1e-8?hq*iq:harmonic*q0*(fq/k-iq*q0)
   const hDQ=id&&iq?harmonic*dq*d0*q0:0
   // Separable mixed coenergy V(Id) G(Iq). Use analytic derivatives on
   // both axes so that dψd/dIq and dψq/dId remain reciprocal. The scale
   // and matching point are empirical. See pm-spatial.md for the data split.
   const R=Math.hypot(1,n*n*k*id/5),K1=s.linear*k*mix,K2=s.quadratic*k*k*mix
   const V=K1*id+K2*id*id/(1+R),first=K1+K2*id/R,second=K2/(R**3)
   // Rationalized form of (U-1)/sigma² is continuous at zero bias.
   const strength=4*s.transverse,U=Math.hypot(1,strength*n*k*iq)
   const C=Math.hypot(1,strength/Math.sqrt(5))
   const G=C*iq*iq/(1+U),Gq=C*iq/U,Gqq=C/(U**3)
   let mixedLdq=first*Gq
   let fluxD=D.fluxD+hD+first*G,fluxQ=T.fluxQ+hQ+V*Gq
   let Ldd=D.Ldd+hd+second*G,Lqq=T.Lqq+hq+V*Gqq
   // The bounded reverse-mode coenergy is odd in Id and even in Iq.
   // Keep both fluxes and all three incremental entries reciprocal,
   // including the zero-current limits. See pm-coupled.md.
   let reverse
   if(s.reverseGain!==undefined){
     const B=s.reverseGain*k*mix,alpha=n*k,H=Math.hypot(1,alpha*id)
     const z=(n*alpha*iq)**2/5,inv=1/(1+z)
     const F=B*id/H,Fd=B/H**3,Fdd=-3*Fd*alpha**2*id/(H*H)
     const G0=.5*iq*iq*inv,G1=iq*inv**2,G2=(1-3*z)*inv**3
     const reverseFluxD=Fd*G0,reverseFluxQ=F*G1,reverseLdq=Fd*G1
     fluxD+=reverseFluxD;fluxQ+=reverseFluxQ
     Ldd+=Fdd*G0;Lqq+=F*G2;mixedLdq+=reverseLdq
     reverse={reverseFluxD,reverseFluxQ,reverseLdq}
   }
   const Ldq=hDQ+mixedLdq,Lq=iq===0?Lqq:fluxQ/iq
   return {fluxD,fluxQ,Ldd,Lqq,Ldq,Lq,shoeB,residual,iterations,
     info:{slotB,peakSlot,slots:Q,harmonicLoss:-(hd+hq)/2,harmonicLdq:hDQ,mixedLdq,...reverse}}
 }
 const api={prepare,solve}
 root.MMPMSpatial=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
