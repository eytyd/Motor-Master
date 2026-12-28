// SPDX-License-Identifier: GPL-3.0-only
// Incremental armature field in two concentric subdomains, in SI except
// for geometry (mm). The PM remanent source is NOT part of this solution.
(function(root){
 'use strict'
 const W=root.MMWindingLayout||require('./winding-layout.js')
 const pi=Math.PI,mu0=4e-7*pi
 const fail=error=>({ok:false,error})
 const freeze=Object.freeze
 const pos=v=>Number.isFinite(v)&&v>0
 const sinc=v=>v===0?1:Math.sin(v)/v
 const integer=(v,max)=>Number.isSafeInteger(v)&&v>=1&&v<=max
 const currents={A:[1,0],B:[-.5,Math.sqrt(.75)],C:[-.5,-Math.sqrt(.75)]}

 // Real balanced d/q currents at the actual coil starts and returns.
 // Positive phase currents run into the page at positive starts.
 function sheets(w,Q,p){
   const d=new Float64Array(Q),q=new Float64Array(Q)
   for(const {phase,start,end,sign} of w.coils){
     const [a,b]=currents[phase]
     d[start-1]+=sign*a;d[end-1]-=sign*a
     q[start-1]+=sign*b;q[end-1]-=sign*b
   }
   const coeff=new Array(Q)
   for(let k=1;k<=Q/2;k++){
     let dc=0,ds=0,qc=0,qs=0
     for(let j=0;j<Q;j++){
       const theta=2*pi*((j*k)%Q)/Q,x=Math.cos(theta),y=Math.sin(theta)
       dc+=d[j]*x;ds+=d[j]*y;qc+=q[j]*x;qs+=q[j]*y
     }
     const f=(dc+qs)**2+(qc-ds)**2,r=(dc-qs)**2+(qc+ds)**2
     if(f+r<=1e-24*Q*Q)continue
     coeff[k]={dc,ds,qc,qs,f,r}
     if(Q-k!==k)coeff[Q-k]={dc,ds:-ds,qc,qs:-qs,f:r,r:f}
   }
   const fundamental=coeff[p%Q]
   if(!fundamental)return null
   return {d,q,coeff,reference:Math.atan2(fundamental.dc,-fundamental.ds)}
 }

 // a,b are logarithmic thicknesses of the gap and magnet, respectively.
 // No positive exponentials: stable for thin interfaces and high orders.
 function solve(input){
   const {g,id,iq,muR,carter=1,source='opening',orders=512}=input||{}
   const {Q,poles,rotor,bore,gap,magnet,stack,slotWidth,opening}=g||{}
   if(g?.structure!=null&&g.structure!=='spm'||!['inner','outer'].includes(rotor)||
      ![bore,gap,magnet,stack,slotWidth,opening,muR,carter].every(pos)||
      opening>slotWidth||slotWidth>=bore||carter<1)return fail('geometry')
   const pitch=input.pitch??g.pitch??1,branch=input.branch??g.branch??1
   if(!integer(Q,360)||Q%3||!integer(poles,720)||poles%2||
      !integer(pitch,Q-1)||!integer(branch,Q/3)||
      input.series!=null&&!integer(input.series,180000))return fail('winding')
   const turns=input.turns??g.turns??(input.series*3*branch/Q)
   if(!integer(turns,1500))return fail('winding')
   const N=turns*Q/(3*branch),p=poles/2
   if(!integer(N,180000)||input.series!=null&&input.series!==N)return fail('winding')
   if(!Number.isFinite(id)||!Number.isFinite(iq)||Math.max(Math.abs(id),Math.abs(iq))>1e5)return fail('current')
   if(!['opening','body'].includes(source))return fail('source')
   if(!integer(orders,32768)||orders<p)return fail('orders')
   const width=source==='opening'?opening:slotWidth
   if(width>=bore*Math.sin(pi/Q))return fail('geometry')
   const alpha=Math.asin(width/bore),sigma=rotor==='outer'?1:-1
   if(p*alpha>=pi)return fail('geometry') // avoid a nulled or inverted source fundamental
   const R=bore/2,extra=(carter-1)*(gap+magnet/muR)
   const rs=R-sigma*extra,rm=R+sigma*gap,rb=rm+sigma*magnet
   if(![rs,rm,rb,alpha].every(pos)||!(sigma*(rm-rs)>0&&sigma*(rb-rm)>0))return fail('geometry')
   const a=Math.abs(Math.log1p(sigma*(gap+extra)/rs)),b=Math.abs(Math.log1p(sigma*magnet/rm))
   if(!pos(a)||!pos(b))return fail('geometry')
   const layout=W.solve({Q,POLES:poles,LAYERS:2,PITCH:pitch,BRANCH:branch})
   if(!layout.ok||!layout.parallel.includes(branch))return fail('winding')
   const sheet=sheets(layout,Q,p)
   if(!sheet)return fail('winding')
   const {d,q,reference,coeff}=sheet
   const side=turns/branch,length=stack*.001
   const slots=Array.from(d,(v,j)=>freeze({index:j+1,angle:2*pi*j/Q,
     dAT:side*v,qAT:side*q[j],ampereTurns:side*(id*v+iq*q[j])}))
   const terms=[],harmonics=[]
   let main=0,differential=0,energy=0
   for(let n=1;n<=orders;n++){
     const m=coeff[n%Q]
     if(!m)continue
     const {dc,ds,qc,qs,f,r}=m
     const spread=sinc(n*alpha),c=side*spread/(pi*n)
     const tc=-(id*ds+iq*qs)*c,ts=(id*dc+iq*qc)*c
     const t=Math.tanh(n*b),h=-Math.expm1(-2*n*a)
     const den=t*(2-h)+muR*h
     const admittance=(t*h+muR*(2-h))/den
     const L=mu0*length*side*side*(f+r)*spread*spread*admittance/(6*pi*n)
     const joules=mu0*length*pi*.5*n*admittance*(tc*tc+ts*ts)
     if(![L,joules,admittance,den].every(Number.isFinite))return fail('range')
     if(n===p)main=L
     else differential+=L
     energy+=joules
     terms.push({n,tc,ts,t,den})
     const direction=f>1e-12*r?(r>1e-12*f?0:1):-1
     harmonics.push(freeze({order:n,direction,reverseShare:r/(f+r),inductance:L,energy:joules,
       mmfCos:sigma*tc,mmfSin:sigma*ts}))
   }
   if(!pos(main)||!Number.isFinite(differential)||!Number.isFinite(energy))return fail('range')
   const radii=freeze({stator:rs,bore:R,interface:rm,back:rb,midGap:(R+rm)/2,midMagnet:(rm+rb)/2})
   // Point and profile evaluate a fixed radial slice. At the interface
   // the caller chooses a side, so the two limits of Bt are distinguishable.
   function slice(options){
     const {radius=radii.midGap,region='gap'}=options||{}
     if(!pos(radius)||!['gap','magnet'].includes(region))return fail('radius')
     const gapSide=region==='gap'
     const begin=gapSide?rs:rm,end=gapSide?rm:rb
     if(sigma*(radius-begin)<0||sigma*(end-radius)<0)return fail('radius')
     const rel=gapSide?1:muR
     const x=Math.abs(Math.log1p((radius-rs)/rs))
     const distance=Math.abs(Math.log1p((end-radius)/radius))
     const gain=mu0/(radius*.001)
     const modes=[]
     let br2=0,bt2=0
     for(const {n,tc,ts,t,den} of terms){
       const h=-Math.expm1(-2*n*distance),ex=Math.exp(-n*x)
       // F = potential transfer. G = -mu_rel * dF/dx / n.
       const v=ex/den
       const F=gapSide?v*(t*(2-h)+muR*h):v*(1+t)*h
       const G=gapSide?v*(t*h+muR*(2-h)):v*(1+t)*muR*(2-h)
       const radial=gain*n*G,tangent=sigma*gain*rel*n*F
       const brCos=radial*tc,brSin=radial*ts,btCos=-tangent*ts,btSin=tangent*tc
       const brAmp=Math.hypot(brCos,brSin),btAmp=Math.hypot(btCos,btSin)
       br2+=brAmp*brAmp;bt2+=btAmp*btAmp
       modes.push(freeze({order:n,brCos,brSin,btCos,btSin,brAmp,btAmp}))
     }
     if(!Number.isFinite(br2+bt2))return fail('range')
     return {ok:true,region,radius,muR:rel,modes:freeze(modes),brRms:Math.sqrt(br2*.5),btRms:Math.sqrt(bt2*.5)}
   }
   function sample(s,angle){
     let br=0,bt=0
     for(const m of s.modes){
       const theta=m.order*angle,c=Math.cos(theta),z=Math.sin(theta)
       br+=m.brCos*c+m.brSin*z;bt+=m.btCos*c+m.btSin*z
     }
     const hr=br/(mu0*s.muR),ht=bt/(mu0*s.muR)
     return {ok:true,region:s.region,radius:s.radius,angle,br,bt,hr,ht,magnitude:Math.hypot(br,bt)}
   }
   function point(options){
     const angle=options?.angle
     if(!Number.isFinite(angle)||Math.abs(angle)>1e6)return fail('angle')
     const v=slice(options)
     return v.ok?sample(v,angle):v
   }
   function profile(options={}){
     const {count=1440,offset=0}=options||{}
     if(!integer(count,65536)||count<4||count*terms.length>3e7)return fail('samples')
     if(!Number.isFinite(offset)||Math.abs(offset)>1e6-2*pi)return fail('angle')
     const v=slice(options)
     if(!v.ok)return v
     const points=Array.from({length:count},(_,i)=>sample(v,offset+2*pi*i/count))
     return {...v,points,resolved:count>2*terms[terms.length-1].n}
   }
   return freeze({ok:true,Q,poles,series:N,kw:layout.kw,source,width,id,iq,orders,reference,radii,
      main,differential,total:main+differential,energy,
      slots:freeze(slots),harmonics:freeze(harmonics),point,slice,profile})
 }
 function csv(profile){
   if(!profile?.ok||!Array.isArray(profile.points)||!profile.points.length)throw TypeError('Expected a field profile')
   const lines=['region,radius_mm,mechanical_deg,Br_T,Btheta_T,B_T,Hr_A_m,Htheta_A_m']
   for(const t of profile.points){
     const row=[t.radius,t.angle*180/pi,t.br,t.bt,t.magnitude,t.hr,t.ht]
     if(!['gap','magnet'].includes(t.region)||!row.every(Number.isFinite))throw TypeError('Invalid field point')
     lines.push([t.region,...row].join(','))
   }
   return lines.join('\r\n')+'\r\n'
 }
 const api={solve,csv,sheets}
 root.MMPMSubdomain=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
