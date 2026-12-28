// SPDX-License-Identifier: GPL-3.0-only
// Signed winding functions and spatial leakage in a layered circular gap.
// Geometry-only result, normalized to one RMS per real current axis.
(function(root){
 'use strict'
 const winding=root.MMWindingLayout||require('./winding-layout.js')
 const pi=Math.PI,cache=new Map()
 const fail=error=>({ok:false,error})
 const pos=x=>Number.isFinite(x)&&x>0
 const sinc=x=>x===0?1:Math.sin(x)/x

 function solve(input){
   const {g,pitch,muR,carter}=input||{}
   const {Q,poles,rotor,bore,gap,magnet,slotWidth:w,opening=w}=g||{}
   if(!['outer','inner'].includes(rotor)||![bore,gap,magnet,w,opening,muR,carter].every(pos)||
      carter<1||w>=bore||opening>w)return fail('geometry')
   if(!Number.isSafeInteger(Q)||Q<3||Q%3||Q>360||!Number.isSafeInteger(poles)||poles<2||poles%2||
      poles>720||!Number.isSafeInteger(pitch)||pitch<1||pitch>=Q)return fail('winding')
   const key=[Q,poles,pitch,rotor,bore,gap,magnet,w,opening,muR,carter].join('/')
   if(cache.has(key))return cache.get(key)
   const sign=rotor==='outer'?1:-1,p=poles/2,R=bore/2
   const extra=(carter-1)*(gap+magnet/muR)
   const rs=R-sign*extra,rm=R+sign*gap,rb=rm+sign*magnet
   if(!(rs>0&&rm>0&&rb>0))return fail('geometry')
   const ga=Math.abs(Math.log1p(sign*(gap+extra)/rs))
   const pm=Math.abs(Math.log1p(sign*magnet/rm))
   const alpha=Math.asin(w/bore),lower=Math.asin(opening/bore)
   const mid=(lower+alpha)/2,half=(alpha-lower)/2
   const limit=Math.min(131072,Math.max(8192,Math.ceil(100/alpha)))
   if(alpha*limit<12)return fail('geometry')
   const layout=winding.solve({Q,POLES:poles,PITCH:pitch,LAYERS:2})
   if(!layout.ok)return fail('winding')

   const phase='AcBaCb',cos=[1,.5,-.5,-1,-.5,.5],sin=[0,1,1,0,-1,-1]
   const slots=[]
   let d=0,q=0,sd=0,sq=0
   for(const row of layout.slots){
     const a=phase.indexOf(row.top),b=phase.indexOf(row.bottom)
     if(a<0||b<0)return fail('winding')
     const cd=cos[a]+cos[b],cq=sin[a]+sin[b]
     d+=cd;q+=cq;sd+=d;sq+=q
     slots.push({index:slots.length+1,cd,cq:cq*Math.sqrt(.75),wd:d,wq:q,hd:0,hq:0,
       lipMinusD:0,lipMinusQ:0,lipPlusD:0,lipPlusQ:0})
   }
   if(d||q)return fail('winding')
   const step=2*pi/Q
   // Reference the PM bias to the fundamental of the phase-A tooth MMF.
   let dx=0,dy=0
   for(let j=0;j<Q;j++){
     const v=slots[j],theta=step*p*(j+.5)
     v.wd-=sd/Q;v.wq=(v.wq-sq/Q)*Math.sqrt(.75)
     dx+=v.wd*Math.cos(theta);dy+=v.wd*Math.sin(theta)
   }
   if(!(Math.hypot(dx,dy)>1e-10))return fail('winding')
   const reference=Math.atan2(dy,dx)
   for(let j=0;j<Q;j++){
     const v=slots[j]
     v.slotAngle=step*p*j-reference
     v.toothAngle=step*p*(j+.5)-reference
     v.md=Math.SQRT2*Math.cos(v.toothAngle)
     v.mq=Math.SQRT2*Math.sin(v.toothAngle)
   }
   // Real sheet DFT. Fold the harmonic field by n mod Q only AFTER
   // applying its true-order transfer function, spreading and integration.
   const modes=new Array(Q).fill(null)
   for(let k=1;k<=Q/2;k++){
     let dc=0,ds=0,qc=0,qs=0
     for(let j=0;j<Q;j++){
       const t=step*((j*k)%Q),c=Math.cos(t),s=Math.sin(t),v=slots[j]
       dc+=v.cd*c;ds+=v.cd*s;qc+=v.cq*c;qs+=v.cq*s
     }
     const f=(dc+qs)**2+(qc-ds)**2,r=(dc-qs)**2+(qc+ds)**2
     if(f+r<1e-24)continue
     modes[k]={dc,ds,qc,qs,e:f+r,rev:r/(f+r),tooth:0,even:0,odd:0}
     if(k!==Q-k)modes[Q-k]={dc,ds:-ds,qc,qs:-qs,e:f+r,rev:f/(f+r),tooth:0,even:0,odd:0}
   }

   let main=0,differential=0,reverse=0,sub=0,reverseSub=0,alias=0
   const top=[]
   for(let n=1;n<=limit;n++){
     const k=n%Q,m=modes[k]
     if(!m)continue
     const a=Math.tanh(n*ga),b=muR/Math.tanh(n*pm)
     const spread=sinc(n*alpha),y=(b+a)/(1+a*b)
     const energy=m.e*spread*spread*y/(2*pi*Q*n)
     if(n===p){main=energy;continue}
     differential+=energy
     reverse+=m.rev*energy
     if(n<p){
       sub+=energy
       reverseSub+=m.rev*energy
       if(n+p===Q)alias+=m.rev*energy
     }
     if(top.length<12||energy>top[11].energy){
       const o={order:n,reverse:m.rev>.5,energy,reverseShare:m.rev}
       let i=top.length
       while(i&&energy>top[i-1].energy)i--
       top.splice(i,0,o)
       if(top.length>12)top.pop()
     }
     // Averaging the radial field over a tooth pitch introduces
     // sinc(n*pi/Q). The half-step phase cancels the alternating sign.
     const field=spread*y
     m.tooth+=field*Math.sin(k*pi/Q)/(n*pi/Q)
     if(half){
       const lip=field*sinc(n*half)
       m.even+=lip*Math.cos(n*mid)
       m.odd+=lip*Math.sin(n*mid)
     }
   }
   if(!pos(main)||!pos(differential))return fail('geometry')
   for(let k=1;k<Q;k++){
     const m=modes[k]
     if(!m)continue
     const {dc,ds,qc,qs}=m
     for(let j=0;j<Q;j++){
       const v=slots[j],theta=step*((k*j)%Q),beta=theta+k*pi/Q
       const c=Math.cos(beta),s=Math.sin(beta)
       v.hd+=m.tooth*(dc*s-ds*c)
       v.hq+=m.tooth*(qc*s-qs*c)
       if(half){
         const u=Math.cos(theta),z=Math.sin(theta)
         const ad=m.even*(dc*z-ds*u),bd=m.odd*(dc*u+ds*z)
         const aq=m.even*(qc*z-qs*u),bq=m.odd*(qc*u+qs*z)
         v.lipPlusD+=ad+bd;v.lipMinusD+=ad-bd
         v.lipPlusQ+=aq+bq;v.lipMinusQ+=aq-bq
       }
     }
   }
   function normalize(a,b){
     let norm=0
     for(const v of slots)norm+=v[a]**2+(b?v[b]**2:0)
     const scale=norm>1e-22?Math.sqrt(Q*(b?2:1)/norm):0
     for(const v of slots){
       v[a]*=scale
       if(b)v[b]*=scale
     }
   }
   for(const k of ['cd','cq','wd','wq','hd','hq'])normalize(k)
   normalize('lipMinusD','lipPlusD');normalize('lipMinusQ','lipPlusQ')
   const harmonics=top.map(({energy,...rest})=>Object.freeze({...rest,fraction:energy/differential}))
   const result=Object.freeze({ok:true,reference,orders:limit,main,differential,
     subFraction:sub/differential,reverseFraction:reverse/differential,
     reverseSubFraction:reverseSub/differential,aliasFraction:alias/differential,
     dominantOrder:top[0].order,dominantReverse:top[0].reverse,dominantFraction:harmonics[0].fraction,
     slots:Object.freeze(slots.map(Object.freeze)),harmonics:Object.freeze(harmonics)})
   if(cache.size>=128)cache.delete(cache.keys().next().value)
   cache.set(key,result)
   return result
 }
 const api={solve}
 root.MMPMSpatialSpectrum=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
