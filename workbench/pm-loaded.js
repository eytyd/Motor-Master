// SPDX-License-Identifier: GPL-3.0-only
// Radial SPM, steady motoring plus a peak d/q current evaluator. Currents in A, linkages in Wb,
// phase inductances in H, flux densities in T, torque in N m.
// See pm-loaded.md for the radial saturation closure and six-step convention.
(function(root){
  'use strict'
  const section=root.MMSection||require('./pm-section.js')
  const network=root.MMPMNetwork||require('./pm-network.js')
  const pi=Math.PI,positive=x=>Number.isFinite(x)&&x>0
  const fail=error=>({ok:false,error})
  function validCurve(bh){
    if(!Array.isArray(bh)||bh.length<2||bh.length>2048)return false
    for(let i=0;i<bh.length;i++){
      const r=bh[i]
      if(!Array.isArray(r)||r.length!==2||!Number.isFinite(r[0])||!Number.isFinite(r[1]))return false
      if(i===0?r[0]!==0||r[1]!==0:r[0]<=bh[i-1][0]||r[1]<=bh[i-1][1])return false
    }
    return true
  }

  // Right derivative at internal knots. Use the final segment at the upper
  // endpoint. The caller bounds the root before any B-H interpolation.
  function segment(bh,b){
    let i=0,j=bh.length-1
    while(j-i>1){
      const k=(i+j)>>1
      if(b<bh[k][0])j=k
      else i=k
    }
    const left=bh[i],right=bh[j]
    const slope=(right[1]-left[1])/(right[0]-left[0])
    return {h:left[1]+(b-left[0])*slope,slope}
  }

  function solve(input){return evaluate(input,false)}
  function vector(input){return evaluate(input,true)}
  function evaluate(input,dq){
    const {a,x}=input||{}
    const id=dq?input?.id:0
    if(dq&&![id,input?.iq].every(Number.isFinite))return fail('current')
    const current=dq?Math.hypot(id,input.iq)/Math.SQRT2:input?.current
    if(!Number.isFinite(current)||current<0)return fail('current')
    const g=a?.g,open=a?.circuit,c=input.circuit??open,l=a?.inductances
    if(g?.structure!=='spm'||!['inner','outer'].includes(g.rotor)||!open?.polar||!c?.polar||!c.ok||!x||
       !Number.isSafeInteger(g.poles)||g.poles<2||g.poles%2||
       !Number.isSafeInteger(g.Q)||g.Q<3||g.Q%3||
       ![g.bore,g.slotDepth,g.magnet,g.gap,g.stack,g.back].every(positive))return fail('geometry')
    const six=a.control==='six'
    if((!six&&a.control!=='foc')||!Number.isSafeInteger(a.series)||a.series<1||
       !positive(a.kw)||a.kw>1||!positive(a.phi)||!l?.ok||
       ![l.total,l.main].every(positive)||l.total<l.main)return fail('winding')
    const openScale=c.scale,F=c.sourceMMF
    if(![F,openScale,c.toothB,c.statorB,c.rotorB,c.B1,open.B1].every(positive)||
       openScale>1)return fail('range')
    const useBH=x.magneticModel==='bh'||(x.magneticModel==null&&x.material!=null)
    const bh=useBH?x.material?.bh:null
    if(useBH?!validCurve(bh):openScale!==1||c.iterations>0)return fail('curve')

    // The polar open-circuit solution is the reference at the actual magnet
    // temperature. Preserve the caller's winding linkage definition.
    const psiPM=a.kw*a.series*a.phi*(c.B1/open.B1)
    const iq=dq?input.iq:Math.SQRT2*current*(six?3/pi:1),p=g.poles/2
    // The local model applies the nonlinear return-path drop to the
    // stack-linked current, while the end turns bypass it. Both shoe
    // terms derive from a quadratic coenergy at the same PM bias.
    const local=l.local===true
    const active=local?l.active:l.main
    const gain=local?l.shoulderGain:0
    const leakage=local?l.end+l.commonGain:l.total-l.main
    const share=local?l.rotorShare:1
    if(!positive(active)||!(share>0&&share<=1+1e-12)||
       ![gain,leakage].every(v=>Number.isFinite(v)&&v>=0)||local&&!useBH)return fail('winding')
    const split=l.network===true
    if(split&&(!l.branches||!local))return fail('winding')
    const transfer=split?Math.min(1,share):1
    const q=active*iq*openScale/psiPM*Math.sqrt(transfer)
    const d=1+active*id*openScale/psiPM
    const r=Math.hypot(d,q)
    if(!positive(psiPM)||!Number.isFinite(r)||!Number.isFinite(F*r))return fail('range')

    // v is the resultant field normalized by the no-iron PM field. The
    // loaded MMF equation is F (r - v) = sum l_j H_j(B_j0 v / openScale).
    let v=r,tangent=1,ironMMF=0,residual=0,iterations=0
    let toothB=c.toothB*r,statorB=c.statorB*r,rotorB=c.rotorB*r
    if(useBH){
      const limits=section.slotLimits(g)
      if(limits.error)return fail('geometry')
      const s=g.rotor==='inner'?1:-1,R=g.bore/2
      const rb=R-s*(g.gap+g.magnet)
      const lt=g.slotDepth*1e-3
      const ls=pi*(R+s*(g.slotDepth+limits.usefulY/2))/g.poles*1e-3
      const lr=pi*(rb-s*g.back/2)/g.poles*1e-3
      if(!positive(ls)||!positive(lr))return fail('geometry')
      const max=bh[bh.length-1][0]
      const b0=Math.max(c.toothB,c.statorB,c.rotorB)
      if(b0>max)return fail('curve')
      // Refuse to silently reuse a zero-load solution from a different
      // material or path when the supplied curve changes the MMF balance.
      const path=c.toothPath??[[lt,1]]
      if(!Array.isArray(path)||!path.length)return fail('geometry')
      let lengthSum=0
      for(const entry of path){
        if(!Array.isArray(entry)||!positive(entry[0])||!positive(entry[1])||entry[1]>1)return fail('geometry')
        lengthSum+=entry[0]
      }
      if(Math.abs(lengthSum-lt)>lt*1e-10)return fail('geometry')
      function toothDrop(b){
        let mmf=0,slope=0
        for(const [length,ratio] of path){
          const t=segment(bh,b*ratio)
          mmf+=length*t.h
          slope+=length*ratio*t.slope
        }
        return {mmf,slope}
      }
      const rotH=segment(bh,c.rotorB).h
      const openIron=toothDrop(c.toothB).mmf+ls*segment(bh,c.statorB).h+lr*rotH
      if(Math.abs(F*(1-openScale)-openIron)>2e-12*F)return fail('curve')
      let lo=r<1?0:openScale,hi=Math.min(r,max/b0*openScale)
      // The residual is strictly decreasing and piecewise linear.
      // Safeguard Newton steps against crossing a steep knee.
      v=r===1?openScale:hi
      const tolerance=2e-12*F*r
      for(iterations=1;iterations<=64;iterations++){
        const factor=v/openScale
        // The upper bound above permits only roundoff at the endpoint.
        toothB=Math.min(max,c.toothB*factor)
        statorB=Math.min(max,c.statorB*factor)
        rotorB=Math.min(max,c.rotorB*factor)
        const t=toothDrop(toothB),ys=segment(bh,statorB),yr=segment(bh,rotorB)
        // Only the air-gap component modulates rotor differential
        // reluctance. Keep the bias secant for the remaining share.
        if(local){
          yr.h=share*yr.h+(1-share)*rotH*factor
          yr.slope=share*yr.slope+(1-share)*rotH/c.rotorB
        }
        ironMMF=t.mmf+ls*ys.h+lr*yr.h
        residual=F*(r-v)-ironMMF
        const slope=F+(t.slope*c.toothB+ls*ys.slope*c.statorB+lr*yr.slope*c.rotorB)/openScale
        if(!positive(slope)||!Number.isFinite(residual))return fail('range')
        if(Math.abs(residual)<=tolerance){
          tangent=F/slope
          break
        }
        if(r===1)return fail('curve')
        if(iterations===1&&residual>0)return fail('curve')
        if(residual>0)lo=v
        else hi=v
        const next=v+residual/slope
        v=next>lo&&next<hi?next:lo+(hi-lo)/2
        if(v===lo||v===hi)return fail('convergence')
      }
      if(iterations>64)return fail('convergence')
    }

    // Secant main inductance and symmetric incremental Jacobian. Leakage
    // bypasses the main flux path and remains linear.
    const scale=r===0?tangent:v/r,torqueFactor=scale/openScale,fieldRatio=v/openScale
    if(split){
      // The shared core sees only the through-going q component. Complementary
      // local slot permeance bypasses this path at open-circuit bias.
      const lips=l.adaptive?(root.MMPMAdaptive||require('./pm-adaptive.js')).solve(l,c,psiPM,id,iq):l.spatial?(root.MMPMSpatial||require('./pm-spatial.js')).solve(l,c,psiPM,id,iq):network.solve(l.branches,l,c,psiPM,id,iq)
      if(!lips)return fail('convergence')
      const main=active*transfer*scale,leakage=l.end+active*(1-transfer)*openScale+lips.Lq
      const Lq=main+leakage
      const nx=r===0?1:d/r,ny=r===0?0:q/r,delta=active*(tangent-scale)
      const Ld=l.end+active*scale+delta*nx*nx+lips.Ldd
      const LqIncremental=Lq-lips.Lq+lips.Lqq+transfer*delta*ny*ny
      const Ldq=Math.sqrt(transfer)*delta*nx*ny+lips.Ldq
      const psiD=psiPM*torqueFactor+id*(l.end+active*scale)+lips.fluxD,psiQ=Lq*iq
      const fundamentalTorque=1.5*p*(psiD*iq-psiQ*id)
      const torque=!dq&&six?p*psiD*pi*pi/6*Math.sqrt(1.5)*current:fundamentalTorque
      const factor=torqueFactor+lips.fluxD/psiPM
      const armatureB=c.B1*torqueFactor*l.main*iq*openScale/psiPM
      const B1=Math.hypot(c.B1*torqueFactor*(1+l.main*id*openScale/psiPM),armatureB)
      if(![scale,main,Ld,Lq,LqIncremental,Ld*LqIncremental-Ldq*Ldq].every(positive)||
         ![Ldq,iq,psiD,psiQ,armatureB,B1,torque,fundamentalTorque,factor].every(Number.isFinite)||!dq&&factor<=0)return fail('range')
      const info={zones:c.toothPath.length+5+(l.spatial?.Q??0),...lips.info,transfer,shoeB:lips.shoeB,
        residual:Math.max(Math.abs(residual),lips.residual),iterations:lips.iterations,
        coreLdq:Ldq-lips.Ldq,shoeLdq:lips.Ldq}
      return {ok:true,current,id,iq,psiD,psiQ,psiPM,main,leakage,Ld,Lq,LqIncremental,Ldq,
        torque,fundamentalTorque,torqueFactor:factor,toothB,statorB,rotorB,yokeB:Math.max(statorB,rotorB),
        B1,armatureB,ironMMF,residual,iterations,scale,fieldRatio,network:info}
    }
    const main=active*scale,Lq=!local&&scale===1?l.total:leakage+main
    const cos=r===0?1:d/r,sin=r===0?0:q/r,delta=active*(tangent-scale)
    const Ld=gain+(delta===0?Lq:leakage+active*(tangent*cos*cos+scale*sin*sin))
    const LqIncremental=delta===0?Lq:leakage+active*(tangent*sin*sin+scale*cos*cos)
    const Ldq=delta*cos*sin
    const psiD=psiPM*torqueFactor+id*(Lq+gain),psiQ=Lq*iq
    // The linked-field envelope above includes leakage. Report only
    // the fundamental air-gap share in B1 and armatureB.
    const armatureB=local?c.B1*torqueFactor*q*l.main/active:c.B1*fieldRatio*sin
    const B1=local?Math.hypot(c.B1*torqueFactor*(1+l.main*id*openScale/psiPM),armatureB):c.B1*fieldRatio
    const fundamentalTorque=1.5*p*(psiPM*torqueFactor+id*gain)*iq
    // Ideal 120-degree conduction with trapezoidal EMF in the six-step
    // power balance. The fundamental alone does not give that same torque.
    const torque=!dq&&six?p*psiD*pi*pi/6*Math.sqrt(1.5)*current:fundamentalTorque
    if(![scale,torqueFactor,main,Ld,Lq,LqIncremental].every(positive)||
       ![fieldRatio,B1,toothB,statorB,rotorB].every(b=>positive(b)||(dq&&b===0))||
       ![Ldq,iq,psiD,psiQ,armatureB,torque,fundamentalTorque].every(Number.isFinite))return fail('range')
    return {ok:true,current,id,iq,psiD,psiQ,psiPM,main,leakage,Ld,Lq,LqIncremental,Ldq,
      torque,fundamentalTorque,torqueFactor,toothB,statorB,rotorB,yokeB:Math.max(statorB,rotorB),
      B1,armatureB,ironMMF,residual,iterations,scale,fieldRatio}
  }
  const api={solve,vector}
  root.MMPMLoaded=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
