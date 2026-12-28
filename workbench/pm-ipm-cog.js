// SPDX-License-Identifier: GPL-3.0-only
// No-load cogging in symmetric, unskewed PM sections. 2D magnetostatics.
// Optional uniformly distributed axial skew is a post-processing estimate.
(function(root){
 'use strict'
 const F=root.PMIPMField||require('./pm-ipm-field')
 const G=root.PMIPMGrid||require('./pm-ipm-grid')
 const W=root.PMIPMWave||require('./pm-ipm-wave')
 const pi=Math.PI,tau=2*pi
 const gcd=(a,b)=>b?gcd(b,a%b):a
 const err=error=>({ok:false,error})
 const sinc=x=>Math.abs(x)<1e-9?1:Math.sin(x)/x
 const range=v=>Math.max(...v)-Math.min(...v)
 const rms=v=>Math.sqrt(v.reduce((s,x)=>s+x*x,0)/v.length)
 function orders(g){
   if(!Number.isInteger(g?.Q)||g.Q<3||g.Q>180||!Number.isInteger(g.poles)||g.poles<2||g.poles>180||g.poles%2)return null
   const order=g.Q*g.poles/gcd(g.Q,g.poles),period=tau/order
   return {order,period,electrical:2*order/g.poles,emf:sinc(period*g.poles/4)}
 }
 // The rotor d axis is aligned with slot 1 at local zero. Mirror about
 // both symmetry positions. Only sine terms are permitted in torque.
 function analyse(half,order){
   if(!half||half.length<4||!half.every(Number.isFinite)||!(order>0))return null
   const m=half.length-1,n=2*m
   const raw=[0,...half.slice(1,m),0,...half.slice(1,m).reverse().map(t=>-t)]
   const terms=[]
   for(let k=1;k<m;k++){
     let sine=0
     for(let j=1;j<m;j++)sine+=half[j]*Math.sin(pi*j*k/m)
     sine*=2/m
     terms.push({k,order:order*k,sine,amplitude:Math.abs(sine)})
   }
   return {raw,terms,order,positions:n,pp:range(raw),rms:rms(raw),
     endpoint:Math.max(Math.abs(half[0]),Math.abs(half[m]))}
 }
 function reconstruct(series,count,skew=0){
   if(!Number.isInteger(count)||count<2||count>8192||!Number.isFinite(skew))return null
   const v=Array(count).fill(0)
   for(const {k,order,sine} of series.terms){
     const a=sine*sinc(order*skew/2)
     for(let j=0;j<count;j++)v[j]+=a*Math.sin(tau*k*j/count)
   }
   return v
 }
 // Search one mechanical cogging pitch under a bound on the estimated
 // fundamental attenuation. This is a screening estimate for continuous
 // skew, not an axial finite element solve. Zero skew always participates.
 function bestSkew(series,pairs,lossPct=1){
   if(!Number.isInteger(pairs)||pairs<=0||!Number.isFinite(lossPct)||lossPct<0||lossPct>100)return null
   const target=1-lossPct/100
   const samples=8*series.positions,cap=tau/series.order
   let upper=cap
   if(lossPct===0)upper=0
   else if(sinc(upper*pairs/2)<target){
     let a=0,b=upper
     for(let i=0;i<46;i++){
       const c=(a+b)/2
       if(sinc(c*pairs/2)>=target)a=c
       else b=c
     }
     upper=a
   }
   const basis=series.terms.map(({k,sine})=>Float64Array.from({length:samples},(_,i)=>sine*Math.sin(tau*k*i/samples)))
   const work=new Float64Array(samples)
   let best=null
   const n=120
   for(let j=0;j<=(upper?n:0);j++){
     const angle=upper*j/n
     work.fill(0)
     for(let k=0;k<basis.length;k++){
       const factor=sinc(series.terms[k].order*angle/2)
       for(let i=0;i<samples;i++)work[i]+=factor*basis[k][i]
     }
     const pp=range(work)
     if(!best||pp<best.pp-1e-12)best={angle,pp,emf:sinc(pairs*angle/2),lossPct,limit:upper}
   }
   return best
 }
 // Decompose a synchronous loaded sweep into zero-current cogging and
 // the nonlinear change caused by the current, evaluated at matching angles.
 function components(rows,g,span){
   const n=rows.length,geom=orders(g)
   if(!geom||n<4||!rows.every(v=>Number.isFinite(v.stressTorque)&&Number.isFinite(v.cogging)))return null
   const repeat=Math.round(span/geom.period)
   if(repeat<1||Math.abs(repeat*geom.period-span)>1e-7)return null
   const a=rows.map(v=>v.stressTorque),o=rows.map(v=>v.cogging)
   const delta=a.map((v,i)=>v-o[i])
   const mean=v=>v.reduce((s,x)=>s+x,0)/n
   const centered=v=>{const u=mean(v);return v.map(x=>x-u)}
   const c=centered(o),d=centered(delta)
   const cross=2*mean(c.map((v,i)=>v*d[i]))
   const harmonics=[]
   for(let j=1;j<=Math.min(10,Math.floor((n-1)/2));j++){
     function coef(v){
       let x=0,y=0
       for(let i=0;i<n;i++){
         x+=v[i]*Math.cos(tau*i*j/n)
         y-=v[i]*Math.sin(tau*i*j/n)
       }
       return {amp:2*Math.hypot(x,y)/n,phase:Math.atan2(y,x)*180/pi}
     }
     harmonics.push({order:Math.round(4*pi*j/(g.poles*span)*1e8)/1e8,allowed:j%repeat===0,open:coef(o),load:coef(a),current:coef(delta)})
   }
   return {repeat,samplesPerTooth:n/repeat,openPP:range(o),currentPP:range(delta),loadedPP:range(a),
     harmonic: harmonics,openRMS:rms(c),currentRMS:rms(d),loadRMS:rms(centered(a)),cross}
 }
 function solve(input,progress=()=>{}){
   const {a,x,level=2,stackingFactor=.97,limit=48,tolerance=1,skew=0,lossPct=1}=input||{}
   const g=a?.g,t=orders(g)
   if(!Number.isFinite(lossPct)||lossPct<0||lossPct>100||!x||!t||!['flat','vee'].includes(g.structure)||![1,2,3].includes(level)||![12,24,48,96].includes(limit)||
      !(Number.isFinite(tolerance)&&tolerance>=0&&tolerance<=10)||!Number.isFinite(skew)||skew<0||skew>t.period+1e-10)return err('options')
   const w=G.winding(g,a)
   if(!w)return err('winding')
   const floor=input.minimumOpening??g.opening
   if(!Number.isFinite(floor)||floor<.1||floor>g.opening+1e-9)return err('minimum opening')
   const align=-w.w.reference*2/g.poles
   const states=new Map(),history=[]
   let info,previous=null
   for(let n=12;n<=limit;n*=2){
     const half=[]
     for(let j=0;j<=n/2;j++){
       const index=j*limit/n
       let state=states.get(index)
       if(!state){
         progress({phase:'cogging',i:states.size+1,n:1+limit/2,positions:n})
         const phi=t.period*index/limit
         const m=F.setup({x,a,level,stackingFactor,resolveGap:true,steelMode:input.steelMode,ironRule7:input.ironRule7,layers:input.layers,divider:input.divider},align+phi)
         if(!m.ok)return m
         const p=m.state(0,0)
         if(!p.ok)return p
         const {stressTorque,harmonicTorque,coenergy,residual}=p
         state={local:phi,angle:align+phi,stressTorque,harmonicTorque,coenergy,residual}
         states.set(index,state)
         info=m.meshInfo
       }
       half.push(state)
     }
     const s=analyse(half.map(v=>v.stressTorque),t.order)
     if(!s)return err('numeric')
     const ring=analyse(half.map(v=>v.harmonicTorque),t.order)
     const energy=[...half,...half.slice(1,-1).reverse()].map(v=>({coenergy:v.coenergy,torque:0}))
     const virtual=W.virtualWork(energy,t.period)
     if(!virtual)return err('numeric')
     const dense=reconstruct(s,8*n)
     const pp=range(dense)
     const diff=previous?Math.abs(pp-previous.pp):null
     // Compare the entire AC waveform at shared dense angles as well
     // as its reconstructed range. A small torque uses an absolute floor.
     const defect=previous?rms(previous.dense.map((v,i)=>dense[i*2]-v)):null
     const scale=Math.max(pp,1e-7),divisor=Math.max(s.rms,1e-7)
     const change=previous?100*Math.max(diff/scale,defect/divisor):null
     const quiet=previous&&Math.max(pp,previous.pp)<1e-7
     const converged=!!previous&&tolerance>0&&(quiet||change<=tolerance)&&s.endpoint<=Math.max(1e-7,scale*tolerance/100)
     history.push({n,solves:states.size,pp,rawPP:s.pp,rms:s.rms,ringPP:ring?.pp??null,virtualPP:range(virtual),endpoint:s.endpoint,change,converged})
     if(converged||n===limit){
       const smoothed=reconstruct(s,8*n,skew),rawRing=ring?.raw
       const rows=s.raw.map((stress,i)=>{
         const mirror=i>n/2,j=mirror?n-i:i,v=half[j]
         const local=i*t.period/n
         return {local,angle:align+local,stress,rawStress:mirror?-v.stressTorque:v.stressTorque,
           ring:rawRing?.[i]??null,virtual:virtual[i],skew:smoothed[i*8],reflected:mirror,residual:v.residual}
       })
       let comparison=null
       if(input.compare&&level>1){
         const coarse=solve({...input,level:level-1,minimumOpening:g.opening,compare:false,limit:n,tolerance:0},p=>progress({...p,coarse:true}))
         if(!coarse.ok)return coarse
         comparison={level:coarse.level,positions:n,pp:coarse.pp,skewPP:coarse.skewPP,
           change:coarse.pp>1e-7?100*(pp/coarse.pp-1):null}
       }
       const recommended=bestSkew(s,g.poles/2,lossPct)
       let openings=null
       if(g.opening-floor>1e-8){
         // These are new field solves. Keep the unmodified geometry for
         // the plotted trace, skew recommendation and mesh comparison.
         const record=(opening,t)=>({opening,pp:t.pp,skewPP:t.skewPP,n:t.series.positions,converged:t.converged})
         const rows=[record(g.opening,{pp,skewPP:range(smoothed),series:s,converged})]
         for(const opening of [(floor+g.opening)/2,floor]){
           const data={...input,x:{...x,opening},a:{...a,g:{...g,opening}},minimumOpening:opening,compare:false}
           const v=solve(data,p=>progress({...p,opening}))
           if(!v.ok)return v
           rows.push(record(opening,v))
         }
         const best=rows.reduce((u,v)=>u.pp<=v.pp?u:v)
         openings={rows,best,change:pp>1e-7?100*(best.pp/pp-1):null}
       }
       return {ok:true,openings,comparison,recommended,level,stackingFactor,align,skew,skewPP:range(smoothed),skewEMF:sinc(skew*g.poles/4),...t,
         info,history,converged,series:s,pp,rows,ringPP:ring?.pp??null,virtualPP:range(virtual),tolerance,limit}
     }
     previous={dense,pp}
   }
   return err('options')
 }
 const api={orders,analyse,reconstruct,solve,components,bestSkew}
 if(typeof module!=='undefined'&&module.exports)module.exports=api
 root.PMIPMCog=api
})(globalThis)
