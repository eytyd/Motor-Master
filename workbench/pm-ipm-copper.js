// SPDX-License-Identifier: GPL-3.0-only
// Round conductor losses. SI internally. One radial stack of parallel
// wires per bundle column, with an explicit end-connection assumption.
(function(root){
 'use strict'
 const pi=Math.PI,mu=4e-7*pi,alpha=.00393,rho20=1.724e-8
 const positive=v=>Number.isFinite(v)&&v>0
 const fail=error=>({ok:false,error})
 // Re[(z/2) I0(z) / I1(z)], z=(1+i)*r/delta. Series for small
 // arguments and the large-argument limit avoid loss of significance.
 function skin(z){
   if(z<.03)return z**4/48
   if(z>24)return z/2-.75+3/(32*z)
   const t=z*z/2
   let a=1,b=0,c=1,d=0,x=1,y=0
   for(let n=1;n<=80;n++){
     const u=-y*t/(n*n);y=x*t/(n*n);x=u
     a+=x;b+=y;c+=x/(n+1);d+=y/(n+1)
     if(Math.abs(x)+Math.abs(y)<1e-16)break
   }
   return Math.max(0,(a*c+b*d)/(c*c+d*d)-1)
 }
 function prepare(x,a,o){
   const g=a.g,mode=o.acMode??'off',coupling=o.coupling??1
   const liner=x.liner??0,coat=x.coat??0
   const pitch=a.wire+2*coat,clear=Math.min(g.slotWidth,g.slotShape==='trap'?g.slotBottom:g.slotWidth)-2*liner
   if(!['off','slot','reference'].includes(mode)||!Number.isFinite(coupling)||coupling<0||coupling>1||
     (o.arcEnd!=null&&typeof o.arcEnd!=='boolean')||mode==='slot'&&!o.slotField)return fail('ac')
   if(mode==='reference'&&(![o.acRms,o.acRpm].every(positive)||!Number.isFinite(o.acWatts)||o.acWatts<0||
     o.acWatts>1e7||o.acRms<.001||o.acRpm<1||o.acRpm>3e5))return fail('ac')
   if(o.arcEnd&&!positive(a.mltArc))return fail('ac')
   const mlt=o.arcEnd?a.mltArc:a.mlt
   const R20=(a.R20??a.resistance/(1+alpha*(x.temp-20)))*mlt/a.mlt
   const radius=.0005*a.wire
   const window=o.spectral?(clear-(x.sep??.15))/2:clear
   const columns=Math.max(1,Math.floor(window/pitch+1e-10))
   const tip=o.punch?.tip??.8
   const shoulder=.5*(g.slotWidth-g.opening)*Math.tan((o.punch?.taper??0)*pi/180)
   const depth=o.spectral?g.slotDepth-tip-shoulder-(g.wedge??0)-liner:(g.slotDepth-.8-(g.wedge??0)-2*liner-(x.sep??.15))/2
   const lanes=Math.ceil(a.strands/columns)
   const active=2*g.stack/mlt
   const volume=g.Q*2*a.turns*a.strands*pi*radius**2*g.stack*.001
   if(!positive(R20)||!positive(radius)||!positive(active)||!positive(volume)||
       mode==='slot'&&(!(depth>0&&clear>0)||!(lanes>0)))return fail('ac')
   // A round strand has its own second moment r²/4. An untwisted
   // parallel stack adds the variance of its centres, current returning
   // through the entire turn. Cap the assumed group span at layer depth.
   const spacing=.001*Math.min(pitch,depth/lanes)
   const strand=radius**2/4,stack=coupling*active*spacing**2*(lanes**2-1)/12
   const hf=!!o.highFrequency
   const aspect=o.bundleAspect??1
   if(!positive(aspect)||aspect<.1||aspect>10||o.bundleModel!=null&&!['area','stack'].includes(o.bundleModel))return fail('ac')
   const height=a.strands>1?radius*Math.sqrt(a.strands*pi*aspect):2*radius
   // h²/12 includes the self moment of one round strand. The return
   // path attenuates only the inter-strand part of the dissipation.
   const bundle=o.bundleModel==='area'&&a.strands>1?
     coupling*active*Math.max(0,height*height/12-strand):stack
   const reference=mode==='reference'?o.acWatts/(3*o.acRms**2):0
   return {ok:true,mode,...(o.precision?{bundleModel:o.bundleModel??'stack',bundleAspect:aspect,bundleFits:height/aspect<=window*.001&&height<=depth*.001}:{}),...(hf?{highFrequency:true,height,window:window*.001,squareFits:height<=window*.001}:{}),...(o.spectral?{splitOpen:true}:{}),active,columns,lanes,volume,mlt,R20,radius,strand,bundle,coupling,reference,
     rpm:o.acRpm??0,compressed:lanes*pitch>depth,turnRatio:mlt/a.mlt}
 }
 // localB contains the Gram matrix of the open and incremental spatial
 // field derivatives (per electrical radian). Voltage-bearing watts are
 // bounded by the total loss. Open-circuit drag is charged at the shaft.
 function evaluate(c,hz,poles,current,temp,localB,brScale=1){
   const k=1+alpha*(temp-20),R=c.R20*k,n=3*current**2
   if(!positive(k)||!Number.isFinite(hz)||hz<0||!Number.isFinite(current)||current<0)return null
   const dc=n*R
   if(c.mode==='off'||hz===0)return {R,dc,skin:0,eddy:0,circulating:0,ac:0,series:0,drag:0,copper:dc}
   if(c.mode==='reference'){
     const dr=c.reference*(120*hz/poles/c.rpm)**2/k
     return {R:R+dr,dc,skin:null,eddy:null,circulating:null,ac:n*dr,series:n*dr,drag:0,copper:dc+n*dr}
   }
   if(!localB||localB.length!==(c.highFrequency?6:3))return null
   const rho=k*rho20,z=c.radius*Math.sqrt(pi*hz*mu/rho)
   const sk=dc*skin(z)
   const [u,v,w]=localB
   const B=u*brScale**2,X=w*brScale
   const q=Math.max(0,B+v+2*X)
   const scale=c.volume*(2*pi*hz)**2/rho
   // RMS derivative frequency from the next spectral moment of the
   // slot field. Keep the two self energies and cross term passive by
   // applying the square root of each penetration factor to its field.
   let eddy=scale*q*c.strand,circulating=scale*q*c.bundle,diagnostics
   let openLoss=scale*B*(c.strand+c.bundle)
   if(c.highFrequency){
     const delta=c.radius/z
     const eff=(s,t)=>s>1e-18?hz*Math.sqrt(Math.max(1,t/s)):hz
     const fo=eff(u,localB[3]),fi=eff(v,localB[4])
     const depth=f=>delta*Math.sqrt(hz/f)
     const loss=(size,moment)=>{
       const a=Math.min(1,depth(fo)/size),b=Math.min(1,depth(fi)/size)
       return [scale*moment*Math.max(0,B*a+v*b+2*X*Math.sqrt(a*b)),scale*moment*B*a]
     }
     const strand=loss(2*c.radius,c.strand),group=loss(c.height,c.bundle)
     eddy=strand[0];circulating=group[0];openLoss=strand[1]+group[1]
     diagnostics={openHz:fo,incrementHz:fi,penetration:Math.min(1,depth(fi)/c.height),unshielded:scale*q*(c.strand+c.bundle)}
   }
   // Partition by the nonnegative self energies so the reflected
   // resistance has a finite limit as the load tends to zero.
   const fraction=n>0&&B+v>0?v/(B+v):0
   // Reserve open-circuit proximity heating as shaft drag. The series
   // term stays passive even when armature current suppresses leakage.
   const drag=c.splitOpen?Math.min(eddy+circulating,openLoss):(eddy+circulating)*(1-fraction)
   const series=sk+(c.splitOpen?Math.max(0,eddy+circulating-drag):(eddy+circulating)*fraction)
   return {R:R+(n>0?series/n:0),dc,skin:sk,eddy,circulating,ac:series+drag,series,drag,
     copper:dc+series+drag,skinDepthRatio:z,...diagnostics}
 }
 const api={prepare,evaluate,skin}
 root.PMIPMCopper=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
