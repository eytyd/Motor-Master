// SPDX-License-Identifier: GPL-3.0-only
// Angular periodicity of a balanced, unskewed surface-PM winding.
// Only scalar dq quantities repeat over this sector. Never average maps that way.
(function(root){
 'use strict'
 const W=root.MMPMSubdomain||require('./pm-subdomain')
 const tau=2*Math.PI
 function period(g){
   if(!g||!Number.isSafeInteger(g.poles)||!Number.isSafeInteger(g.Q))return null
   const p=g.poles/2,Q=g.Q
   const winding=W.solve({g,id:0,iq:0,orders:p,muR:g.material?.muR??g.muR})
   if(!winding.ok)return null
   // k slots are a rotational symmetry only if both winding vectors rotate
   // by p*k slot angles. A further pole pitch flips PM and load together.
   let steps=1
   for(let k=1;k<Q;k++){
     if(Q%k)continue
     const t=tau*p*k/Q,c=Math.cos(t),s=Math.sin(t)
     if(winding.slots.every(({dAT:d,qAT:q},j)=>{
       const r=winding.slots[(j+k)%Q]
       return Math.hypot(d*c-q*s-r.dAT,d*s+q*c-r.qAT)<1e-8
     })){steps=Q/k;break}
   }
   const gcd=(a,b)=>b?gcd(b,a%b):a
   const sectors=steps/gcd(steps,g.poles)*g.poles
   return {radians:tau/sectors,repeats:sectors/p,electrical:360*p/sectors,mechanical:360/sectors}
 }
 const names=['psiD','psiQ','psiD0','Ld','Lq','Ldd','Lqq','Ldq']
 function summarize(rows){
   const stats={}
   for(const name of names){
     const v=rows.map(r=>r[name])
     if(!v.every(Number.isFinite))continue
     const mean=v.reduce((s,x)=>s+x,0)/v.length
     const half=v.filter((_,i)=>!(i%2)).reduce((s,x)=>s+x,0)*2/v.length
     stats[name]={mean,min:Math.min(...v),max:Math.max(...v),half,change:Math.abs(mean-half)}
   }
   return stats
 }
 function scan(input,solve,progress=()=>{},first=null){
   const {g,samples,angle=0,full=false}=input||{}
   const periodInfo=period(g)
   if(!periodInfo||!Number.isFinite(angle)||!Number.isInteger(samples)||samples<4||samples>144||samples%2)return {ok:false,error:'scan'}
   const range=full?tau*2/g.poles:periodInfo.radians
   const rows=[]
   for(let i=0;i<samples;i++){
     const theta=angle+range*i/samples
     progress({phase:'angle',i:i+1,n:samples})
     const r=!i&&first?first:solve({...input,angle:theta,map:false,refinement:undefined,compare:false,count:24})
     if(!r.ok)return {ok:false,error:r.error,failed:i,angle:theta}
     const row={angle:theta,nodes:r.nodes,elements:r.elements,residual:r.residual,beyond:r.maxBeyond}
     for(const k of names)row[k]=Number.isFinite(r[k])?r[k]:null
     rows.push(row)
   }
   return {ok:true,full,start:angle,span:range,repeats:full?1:periodInfo.repeats,rows,stats:summarize(rows)}
 }
 function csv(s){
   if(!s?.ok||!s.rows?.length)throw Error('No angular scan')
   return ['angle_mech_deg,psiD_Wb,psiQ_Wb,psiD0_Wb,Ld_H,Lq_H,Ldd_H,Lqq_H,Ldq_H,nodes,residual,beyond_fraction',
    ...s.rows.map(r=>[r.angle*360/tau,...names.map(k=>r[k]),r.nodes,r.residual,r.beyond].join(','))].join('\n')+'\n'
 }
 root.PMFieldCycle={scan,period,csv}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.PMFieldCycle
})(globalThis)
