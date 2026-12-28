// SPDX-License-Identifier: GPL-3.0-only
// Rotor-frame derivatives for iron and electrically isolated magnet bars.
// Coordinates in m, vector potential in Wb/m. No reference-solver inputs.
(function(root){
 'use strict'
 const pi=Math.PI
 function probe(m,g,Z,area){
   const iron=[],pm=[],bar=new Map(),parent=new Map()
   function leader(a){
     if(!parent.has(a))parent.set(a,a)
     const v=parent.get(a)
     if(v===a)return a
     const q=leader(v);parent.set(a,q);return q
   }
   // Connectivity uses actual physical vertices rather than periodic master
   // indices so opposite-polarity images never form a shorted conductor.
   for(let i=0;i<m.ne;i++){
     if(Z[i]===1){
       const [a,b,c]=m.elements[m.reps[i]]
       parent.set(leader(b),leader(a));parent.set(leader(c),leader(a))
       pm.push(i)
     }else if(Z[i]>=7&&Z[i]<=10)iron.push(i)
   }
   const L=.001*g.stack,co=Math.cos(m.alpha),si=Math.sin(m.alpha)
   const runs=[]
   for(const i of pm){
     const key=leader(m.elements[m.reps[i]][0])
     if(!bar.has(key))bar.set(key,{ids:[],area:0})
     const r=bar.get(key)
     r.ids.push(i);r.area+=area[i]
   }
   for(const b of bar.values()){
     // A first axial mode estimates return-path attenuation. Segment
     // width = bar area / thickness, each connected bar has its own mean.
     const W=b.area/(g.magnet*.001),t=pi*L/(2*W)
     b.attenuation=Math.max(0,1-Math.tanh(t)/t)
     runs.push(b)
   }
   return (A,x,y)=>{
     const steel=new Float64Array(iron.length*6),magnet=new Float64Array(pm.length*3)
     let j=0
     for(const i of iron){
       const w=Math.sqrt(area[i]*L*m.sectors/3)
       for(let r=i*3;r<i*3+3;r++){
         steel[j++]=w*(co*x[r]+si*y[r])
         steel[j++]=w*(co*y[r]-si*x[r])
       }
     }
     j=0
     const v=k=>A[m.U[k]]*(m.orientation?m.orientation[k]:1)
     for(const b of runs){
       let sum=0
       for(const i of b.ids){
         const k=6*i
         sum+=area[i]*(v(k+3)+v(k+4)+v(k+5))/3
       }
       const avg=sum/b.area
       for(const i of b.ids){
         const k=6*i,w=Math.sqrt(area[i]*L*m.sectors*b.attenuation/3)
         // Exact P2 values at (2/3, 1/6, 1/6) and permutations.
         for(let r=0;r<3;r++){
           const n=(r+1)%3,h=(r+2)%3
           magnet[j++]=w*((2*v(k+r)-v(k+n)-v(k+h)+4*v(k+3+r)+4*v(k+3+h)+v(k+3+n))/9-avg)
         }
       }
     }
     return {steel,magnet,bars:runs.length}
   }
 }
 function rate(a,b,step,order){
   if(!(step>0&&order>0&&step*order<pi)||a.bars!==b.bars)throw Error('rotor sampling')
   const gain=(order/(2*Math.sin(order*step/2)))**2
   return ['steel','magnet'].map(k=>{
     const x=a[k],y=b[k]
     if(!x.length||x.length!==y.length)throw Error('rotor topology')
     let sum=0
     for(let i=0;i<x.length;i++)sum+=(x[i]-y[i])**2
     return sum*gain
   })
 }
 // RMS AC voltage beyond the fundamental from synchronous-frame flux.
 // d/dtheta of exp(i theta) * psi_dq weights harmonic k by 1+k.
 function voltageMoment(samples,span){
   const n=samples.length
   if(n<4||!Number.isFinite(span)||span<=0)throw Error('harmonic sampling')
   let sum=0
   for(let j=1;j<n;j++){
     const k=(j>n/2?j-n:j)*2*pi/span
     let c=0,s=0
     for(let i=0;i<n;i++){
       const [d,q]=samples[i],a=2*pi*j*i/n
       c+=d*Math.cos(a)+q*Math.sin(a);s+=q*Math.cos(a)-d*Math.sin(a)
     }
     sum+=(c*c+s*s)*(j===n/2?1+k*k:(1+k)**2)/(n*n)
   }
   return sum
 }
 function evaluate(x,hz,poles,Q,fill,o={},brScale=1){
   if(!x)return {rotorIron:0,magnetLoss:0,total:0,harmonicV:0}
   const [steel,magnet,emf]=x
   const order=2*Q/poles,f=order*hz,we=2*pi*hz
   // Energy-equivalent ripple amplitude, at the slot-passing frequency.
   const b2v=2*steel/(order**2*fill)
   const kh=o.rotorKh??.0168,sigma=o.magConductivity??625000
   const d=(o.sheetMM??.5)*.001
   const hysteresis=kh*7650*f*b2v
   const classical=2e6*d*d*we*we*steel/(12*fill)
   const spectral=x.length===18||x.length===21||x.length>=28&&(x.length-21)%7===0
   const spectrum=spectral?(root.PMIPMSpectrum||require('./pm-ipm-spectrum')).loss(x.slice(3),hz,o,brScale):null
   if(spectral&&!spectrum)return {ok:false,error:'loss'}
   const rotorIron=spectrum?spectrum.rotor:(hysteresis+classical)*brScale**2
   const magnetLoss=sigma*we*we*magnet*brScale**2
   const harmonicV=Math.sqrt(1.5*emf)*we*brScale
   return {...(spectrum?{spectrum}:{}),rotorIron,magnetLoss,total:rotorIron+magnetLoss,harmonicV}
 }
 function valid(o){
   return [[o.rotorKh??.0168,0,1],[o.sheetMM??.5,.01,2],[o.magConductivity??625000,0,1e7]].every(([v,a,b])=>Number.isFinite(v)&&v>=a&&v<=b)
 }
 const api={probe,rate,voltageMoment,evaluate,valid}
 root.PMIPMRotorLoss=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
