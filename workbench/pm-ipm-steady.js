// SPDX-License-Identifier: GPL-3.0-only
// Equilibrium of the same axial network used for a duty cycle.
// Balance DC copper feedback in the nodal matrix. Skin/eddy and external
// heat transfer coefficients are re-evaluated at each temperature iterate.
(function(root){
 'use strict'
 const B=root.PMIPMBoundary||require('./pm-ipm-boundary')
 const axial=root.PMIPMAxial||require('./pm-ipm-axial')
 const bad={ok:false,reason:'runaway',error:'runaway'}
 function prepare(x,a,o){
   const net=B.network(x,a,o)
   if(!net||!Number.isFinite(o.ambient))return null
   const {caseWeights:f,ratio,innerShare}=net,n=net.CNodes.length
   const alpha=.00393,T=o.ambient,end=(1-ratio)/2
   const fraction=[ratio/3,ratio/3,ratio/3,end,end]
   const coil=z=>fraction.reduce((s,v,i)=>s+v*z[i],0)
   let prev,base
   return (rpm,cu20,st,ro,at=null,tooth=st*net.statorShare,pm=ro*net.pmShare)=>{
     if(![rpm,cu20,st,ro,tooth,pm].every(t=>Number.isFinite(t)&&t>=0)||pm>ro||tooth>st)return bad
     if(prev!==rpm){
       base=Array.from({length:n},()=>new Float64Array(n))
       for(const [i,j,g]of net.edges(rpm)){
         base[i][i]+=g;base[j][j]+=g;base[i][j]-=g;base[j][i]-=g
       }
       prev=rpm
     }
     const A=base.map(row=>row.slice()),z=new Float64Array(n),q=new Float64Array(n)
     const split=(i,v)=>q[i]=q[i+1]=q[i+2]=v/3
     split(5,tooth);split(8,st-tooth);q[11]=ro-pm;q[12]=pm
     z.fill(Math.min(200,(cu20+st+ro)/2))
     for(let step=0;step<55;step++){
       const ext=net.external(z,T),ac=at?at(T+coil(z)):null
       if(at&&!ac)return bad
       for(let i=0;i<n;i++)A[i].set(base[i])
       for(let i=0;i<5;i++){
         q[i]=(cu20*(1+alpha*(T-20))+(ac?.ac??0))*fraction[i]
         for(let j=0;j<5;j++)A[i][j]-=alpha*cu20*fraction[i]*fraction[j]
       }
       for(const [i,g] of ext)A[i][i]+=g
       const t=axial.eliminate(A,q.slice())
       if(!t||!t.every(v=>v>=0&&v<=1000))return bad
       let delta=0
       for(let i=0;i<n;i++)delta=Math.max(delta,Math.abs(t[i]-z[i]))
       if(delta<1e-6){
         const coilRise=coil(t),coreRise=(t[8]+t[9]+t[10])/3,rotorRise=t[12]
         const dcCopper=cu20*(1+alpha*(T+coilRise-20)),copper=dcCopper+(ac?.ac??0)
         let flangeW=0,caseW=0,convectionW=0,radiationW=0
         for(const [i,g,c,r] of ext){
           if(i>=19)flangeW+=t[i]*g;else caseW+=t[i]*g
           convectionW+=c*t[i];radiationW+=r*t[i]
         }
         const heatRejected=flangeW+caseW
         return {ok:true,boundary:true,copper,coilRise,coreRise,rotorRise,
           coil:T+coilRise,core:T+coreRise,magnet:T+rotorRise,caseTemp:T+f[0]*t[14]+f[1]*t[15]+f[2]*t[16],
           plateTemp:T+innerShare*t[19]+(1-innerShare)*t[20],flangeW,caseW,convectionW,radiationW,
           heatRejected,balanceError:heatRejected-copper-st-ro,thermalSteps:step+1,
           ...(ac?{dcCopper,acCopper:ac.ac,seriesAC:ac.series,dragAC:ac.drag,skin:ac.skin,
             proximity:ac.eddy,circulating:ac.circulating,phaseR:ac.R,acResidual:ac.dc-dcCopper}:{})}
       }
       for(let i=0;i<n;i++)z[i]=.8*t[i]+.2*z[i]
     }
     return {ok:false,reason:'iteration',error:'iteration'}
   }
 }
 const api={prepare}
 root.PMIPMSteady=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
