// SPDX-License-Identifier: GPL-3.0-only
// Time domain, current driven P2 machine. Rotor and bar basis functions
// move with the material. Only the log-polar trace integrals are rebuilt.
// Eliminating the filaments leaves one extra scalar per independent bar.
(function(root){
 'use strict'
 const F=root.MMACFEM||require('./ac-fem')
 const B=root.PMIPMBand||require('./pm-ipm-band')
 const num=(root.PMMachineFEM||require('./pm-machine-fem')).numerics
 const pi=Math.PI,tau=2*pi,mu=4e-7*pi,rt=Math.SQRT2
 const array=n=>new Float64Array(n),zeros=n=>Array.from({length:n},()=>array(n))
 const fail=(error,info)=>({ok:false,error,...info})
 const sum=x=>x.reduce((a,b)=>a+b,0),mean=x=>sum(x)/x.length
 const dot=(a,b)=>{let v=0;for(let i=0;i<a.length;i++)v+=a[i]*b[i];return v}
 const norm=a=>Math.sqrt(dot(a,a))
 // Bar-node inverse of H = Lring + theta dt Rring. Both matrices
 // commute with the cyclic shift, including its anti-periodic twist.
 // When the mean is free, the zero eigenvalue enforces sum I = 0.
 function ringBlock(model,circuit,scale){
   const {zCount:n,m,slices:s,ringL}=model
   const H=zeros(n),inverse=zeros(n)
   for(let i=0;i<n;i++)for(let j=0;j<n;j++){
     const v=circuit.R[i*s][j*s]-(i===j?circuit.barR[i*s]:0)
     H[i][j]=scale*v+(ringL?ringL[i][j]:0)
   }
   for(let k=m.anti?0:1;k<n;k++){
     const w=tau*(k+(m.anti?.5:0))/n
     let e=0
     for(let j=0;j<n;j++)e+=H[0][j]*Math.cos(w*j)
     if(!(e>0))return null
     for(let a=0;a<n;a++)for(let b=0;b<n;b++)inverse[a][b]+=Math.cos(w*(a-b))/(n*e)
   }
   return {H,inverse}
 }
 // Convert the extra symmetric terms to the six-node cliques expected
 // by the common sparse Cholesky code. No global conductor penalty.
 function clique(graph,terms,ids,entry,skip){
   const n=ids.length
   for(let a=0;a<n;a+=3)for(let b=a;b<n;b+=3){
     const group=[a,a+1,a+2,b,b+1,b+2]
     let index=graph.length/6*21
     for(let j=0;j<6;j++){
       const v=group[j],valid=v<n&&(a!==b||j<3)
       graph.push(valid?ids[v]:skip)
       for(let u=j;u<6;u++,index++){
         const w=group[u]
         if(!valid||w>=n||!(a===b?u<3:j<3&&u>=3))continue
         const val=entry(v,w)
         if(val)terms.push([index,val])
       }
     }
   }
 }
 function system(model,circuit,dt){
   const {g,m,zCount:z,count,slices,dynamic:d}=model
   const n=m.n+z,L=g.stack*.001,scale=.5*dt
   const K=ringBlock(model,circuit,scale)
   if(!K)return fail('transient-matrix')
   const graph=[],terms=[],local=[]
   for(let i=0;i<count;i++){
     const v=d.rotorLoads[i],ids=[],entries=[]
     for(let j=0;j<v.ids.length;j++)if(v.values[j]){
       ids.push(v.ids[j]);entries.push(v.values[j]/mu)
     }
     ids.push(m.n+Math.floor(i/slices));entries.push(1)
     const conductance=1/(scale*circuit.barR[i])
     local.push({ids:Int32Array.from(ids),q:Float64Array.from(entries),conductance})
     clique(graph,terms,ids,(a,b)=>mu*L*conductance*entries[a]*entries[b],n)
   }
   const ends=Array.from({length:z},(_,j)=>m.n+j)
   clique(graph,terms,ends,(a,b)=>mu*L*K.inverse[a][b],n)
   const append=v=>{
     const a=array(n+1);a.set(v.subarray(0,m.n));return a
   }
   const config={...d.config,n,U:m.U.map(j=>j===m.n?n:j),dLoad:append(d.dLoad),qLoad:append(d.qLoad),
     tolerance:2e-8,maxIterations:80}
   const middle=new Map()
   for(const ids of [m.strip.ir,m.strip.os])for(let i=0;i<ids.length;i+=2)middle.set(ids[i],ids[i+1])
   const extra=new Int32Array(graph),weights=Float64Array.from(terms,p=>p[1])
   const link=model.m.band
   const back=(Az)=>{
     const out=Az.slice(0,m.n+1);out[m.n]=0;return out
   }
   // x includes z bar-connection flux variables (scaled by stack
   // length). Their stationarity enforces the two ring circuit equations.
   function step(last,angle,phase,Istator){
     const strip=B.prepare({...link,angle},i=>middle.get(i),m.master,m.sign,m.sectors,config.U)
     const adj=new Int32Array(strip.graph.length+extra.length)
     adj.set(strip.graph);adj.set(extra,strip.graph.length)
     // Reorder the complete coupled graph at this overlap. The previous
     // step is stored in material-node order, so reordering is lossless.
     const perm=B.order(n,adj),forward=v=>{
       const y=array(n+1)
       for(let j=0;j<n;j++)y[perm[j]]=v[j]
       return y
     }
     const sorted=adj.map(j=>perm[j]),symbolic=num.sparse(sorted,n)
     if(!symbolic)return fail('size')
     const offset=strip.graph.length/6*21
     const index=Int32Array.from(terms,t=>symbolic.positions[offset+t[0]])
     const band=B.operator({...m,strip,master:m.master.map(i=>perm[i])},symbolic,g,0)
     const predict=last.lambda.map((v,i)=>v-scale*dot(circuit.R[i],last.currents))
     const currents=array(count)
     function apply(x,res,M){
       let energy=band.apply(x,res,M)
       for(let i=0;i<count;i++){
         const {ids,q,conductance}=local[i]
         let diff=predict[i]
         for(let k=0;k<ids.length;k++)diff-=L*q[k]*x[perm[ids[k]]]
         const ix=diff*conductance
         currents[i]=ix
         for(let k=0;k<ids.length;k++)res[perm[ids[k]]]+=mu*q[k]*ix
         energy+=.5*mu/L*ix*diff
       }
       const u=Float64Array.from(ends,j=>x[perm[j]])
       for(let j=0;j<z;j++){
         const f=mu*L*dot(K.inverse[j],u)
         res[perm[m.n+j]]-=f;energy+=.5*u[j]*f
       }
       if(M)for(let j=0;j<index.length;j++)M[index[j]]+=weights[j]
       return energy
     }
     const id=Istator*Math.cos(phase),iq=Istator*Math.sin(phase)
     const localConfig={...config,U:sorted.subarray(0,m.U.length),dLoad:forward(config.dLoad),qLoad:forward(config.qLoad)}
     const run=initial=>num.nonlinear({...localConfig,rhs:array(n+1),initial,symbolic,id,iq,band:{apply}})
     let state=run(forward(last.warm))
     if(!state.ok)state=run()
     if(!state.ok)return state
     const warm=Float64Array.from(perm,j=>state.Az[j]),Az=back(warm)
     const lambda=d.lambda(Az),ring=model.ringL?d.ringFlux(currents):null
     if(ring)for(let j=0;j<count;j++)lambda[j]+=ring[Math.floor(j/slices)]
     const mid=currents.map((v,i)=>(v+last.currents[i])/2)
     const kl=lambda.map((v,i)=>v-last.lambda[i]+dt*dot(circuit.R[i],mid))
     const neutral=m.anti?0:mean(kl)
     const residual=norm(kl.map(v=>v-neutral))/Math.max(1e-12,norm(lambda),norm(last.lambda))
     const stat={id,iq,residual:state.residual,iterations:state.iterations,...band.stress(state.Az)}
     stat.psiD=d.flux(d.dLoad,Az)+model.end*id
     stat.psiQ=d.flux(d.qLoad,Az)+model.end*iq
     stat.dqTorque=.75*g.poles*(stat.psiD*iq-stat.psiQ*id)
     let above=0,area=0,peak=0
     const {integration:rule,Z}=config
     for(let j=0;j<state.vx.length;j++)if(Z[Math.floor(j/3)]>=4){
       const v=Math.hypot(state.vx[j],state.vy[j])
       area+=rule.three[j]
       if(v>model.material.measured)above+=rule.three[j]
       if(v>peak)peak=v
     }
     stat.peakT=peak;stat.beyondFraction=above/area
     // Remove the dissipative potential introduced in the implicit
     // solve to recover magnetic energy, with the end terms included.
     let joule=0
     for(let j=0;j<count;j++)joule+=currents[j]*dot(circuit.R[j],currents)
     const W=(state.energy*L/mu-.5*scale*joule)*m.sectors+
       1.5*(stat.psiD*id+stat.psiQ*iq-.5*model.end*(id*id+iq*iq))
     return {ok:true,m:{...m,strip,alpha:angle},Az,warm,stat,W,lambda,currents,mid,
       vx:state.vx,vy:state.vy,residual}
   }
   return {ok:true,step,append}
 }
 function run(input,progress){
   const {x,a,options:o}=input,g=a.g
   const steps=o.steps??96,cycles=o.cycles??2,init=o.initialization??'stationary'
   if(g.structure!=='cage'||o.full||o.check||!['stationary','zero'].includes(init)||
     !Number.isInteger(steps)||steps<12||steps>768||steps%6||
     !Number.isInteger(cycles)||cycles<1||cycles>24||steps*cycles>4608)return fail('transient-options')
   const p=g.poles/2,w=tau*o.hz,wm=w*(1-o.slip)/p,dt=1/(steps*o.hz)
   const current=o.current,J=rt*current,R=a.c.R,total=steps*cycles
   const notify=(stage,done,more={})=>!progress||progress({stage,done,total,level:o.level,...more})!==false
   if(!notify('mesh',0))return fail('cancelled')
   const model=F.setup(input,o.position*pi/180)
   if(!model.ok)return model
   const {m,mesh,count,zCount,slices,material,end}=model
   const net=F.cageCircuit(model),sys=system(model,net,dt)
   if(!sys.ok)return sys
   let s0,i0=array(count)
   if(init==='stationary'&&current){
     const warm=F.numerics.cage(model,{...o,phaseShift:0,phases:o.phases??4},
       (iter,phase)=>notify('circuit',0,{iter,phase}))
     if(!warm.ok)return warm
     s0=warm.states[0];i0=warm.C
   }else{
     s0=model.field(0,0,i0)
     if(!s0.ok)return s0
   }
   const S=s0.stat
   const W0=1.5*(S.id*S.psiD+S.iq*S.psiQ-.5*end*(S.id**2+S.iq**2))+m.sectors*dot(i0,s0.lambda)-S.coenergy
   let last={...s0,m,W:W0,currents:i0,warm:sys.append(s0.Az)}
   const rows=[],windows=[],trace=[]
   let gap=null,profile,summary
   const zero=array(count),deg=180/pi,statorCu=3*R*current**2
   for(let cycle=0;cycle<cycles;cycle++){
     let stressTorque=0,arkkioTorque=0,dqTorque=0,psiD=0,psiQ=0
     let barCu=0,ringCu=0,dcCu=0,powerGap=0,rotorBalance=0
     let barCurrent=0,ringCurrent=0,barMax=0,kcl=0,peakT=0,residual=0
     let beyondFraction=0,iterations=0,circuitResidual=0
     const startEnergy=last.W,values=[]
     profile=null
     if(cycle===cycles-1){
       const h=F.numerics.gapSpectrum({g,m:last.m},[last])
       gap=h.map(v=>v/(2*steps))
     }
     for(let j=1;j<=steps;j++){
       const k=cycle*steps+j,time=k*dt,phase=w*time,alpha=m.alpha+wm*time
       if(!notify('step',k-1,{cycle:cycle+1,step:j}))return fail('cancelled')
       const now=sys.step(last,alpha,phase,J)
       if(!now.ok)return {...now,step:k}
       const b=now.stat,u=last.stat,mid=(v,h)=>(v+h)*.5
       const loss=net.losses(now.mid.map(v=>rt*v),zero)
       if(!profile)profile=loss.layers.map(({layer,area})=>({layer,area,square:0,watts:0}))
       for(let i=0;i<profile.length;i++){
         profile[i].square+=loss.layers[i].current**2/steps
         profile[i].watts+=loss.layers[i].watts/steps
       }
       const air=1.5*(mid(u.id,b.id)*(b.psiD-u.psiD)+mid(u.iq,b.iq)*(b.psiQ-u.psiQ))/dt
       const emf=-m.sectors*dot(now.mid,now.lambda.map((v,i)=>v-last.lambda[i]))/dt
       const stress=mid(b.stressTorque,u.stressTorque)
       powerGap+=air/steps
       rotorBalance+=Math.abs(emf-loss.rotorCu)/steps
       const c=Math.cos(phase),s=Math.sin(phase)
       psiD+=(c*b.psiD+s*b.psiQ)/steps;psiQ+=(c*b.psiQ-s*b.psiD)/steps
       stressTorque+=stress/steps;arkkioTorque+=mid(u.arkkioTorque,b.arkkioTorque)/steps
       dqTorque+=mid(u.dqTorque,b.dqTorque)/steps
       barCu+=loss.barCu/steps;ringCu+=loss.ringCu/steps;dcCu+=loss.dcCu/steps
       barCurrent+=loss.barCurrent**2/steps;ringCurrent+=loss.ringCurrent**2/steps
       barMax=Math.max(barMax,loss.barMax);kcl=Math.max(kcl,loss.kcl)
       peakT=Math.max(peakT,b.peakT);beyondFraction+=b.beyondFraction/steps
       iterations=Math.max(iterations,b.iterations);residual=Math.max(residual,b.residual)
       circuitResidual=Math.max(circuitResidual,now.residual)
       if(cycle===cycles-1){
         const h=F.numerics.gapSpectrum({g,m:now.m},[now])
         for(let i=0;i<h.length;i++)gap[i]+=h[i]*(j===steps?.5:1)/steps
       }
       values.push(b.stressTorque)
       const row={cycle:cycle+1,step:j,time,position:o.position+wm*time*deg,rotorAngle:alpha*deg,
         phase:phase*deg,id:b.id,iq:b.iq,psiD:b.psiD,psiQ:b.psiQ,torque:b.stressTorque,
         stressTorque:b.stressTorque,dqTorque:b.dqTorque,arkkioTorque:b.arkkioTorque,peakT:b.peakT,
         barCu:loss.barCu,ringCu:loss.ringCu,rotorCu:loss.rotorCu,barCurrent:loss.barCurrent,
         energy:now.W,powerGap:air,rotorEmf:emf,iterations:b.iterations,residual:b.residual,
         kcl:loss.kcl,circuitResidual:now.residual}
       if(!Object.values(row).every(Number.isFinite))return fail('numeric',{step:k})
       rows.push(row)
       // Instantaneous material-frame currents. Loss columns use the
       // midpoint in the preceding interval, to match discrete work.
       trace.push(Array.from(now.currents))
       last=now
     }
     const storedRate=(last.W-startEnergy)*o.hz,rotorCu=barCu+ringCu
     const vd=R*J-w*psiQ,vq=w*psiD,voltage=Math.hypot(vd,vq)*Math.sqrt(1.5)
     const fundamentalInput=1.5*vd*J,input=powerGap+statorCu
     const output=wm*stressTorque,powerMismatch=powerGap-output-rotorCu-storedRate
     const peakToPeak=Math.max(...values)-Math.min(...values)
     const powerTorque=Math.abs(wm)>w*1e-8?(powerGap-rotorCu-storedRate)/wm:null
     const airFlux=Math.hypot(psiD-end*J,psiQ)*p/(a.c.N*a.c.kw*a.c.D*a.c.L)
     summary={samples:steps,hz:o.hz,current,slip:o.slip,angle:null,rpm:wm*30/pi,
       torque:stressTorque,stressTorque,dqTorque,arkkioTorque,powerTorque,peakToPeak,
       ripple:Math.abs(stressTorque)>1e-8?100*peakToPeak/Math.abs(stressTorque):null,
       powerGap,input,output,statorCu,barCu,ringCu,rotorCu,dcCu,storedRate,powerMismatch,
       barCurrent:Math.sqrt(barCurrent),ringCurrent:Math.sqrt(ringCurrent),barMax,
       rotorBalance:rotorBalance/Math.max(1,rotorCu),voltage,peakVoltage:voltage,psiD,psiQ,id:J,iq:0,vd,vq,
       pf:voltage&&current?fundamentalInput/(Math.sqrt(3)*current*voltage):0,fundamentalInput,
       kcl,peakT,beyondFraction,iterations,residual,circuitResidual,
       airFlux,yoke:airFlux*g.bore/(2*p*g.stackingFactor*a.c.sy),
       Ld:null,Lq:null,Ldd:null,Lqq:null,Ldq:null,Lqd:null}
     if(!Object.values(summary).every(v=>v===null||Number.isFinite(v)))return fail('numeric')
     const prev=windows.at(-1)
     const diff=k=>prev?100*Math.abs(summary[k]-prev[k])/Math.max(1e-5,Math.abs(summary[k]),Math.abs(prev[k])):null
     const balance=Math.abs(powerMismatch)/Math.max(1,Math.abs(powerGap),Math.abs(output),rotorCu)
     windows.push({cycle:cycle+1,stressTorque,dqTorque,rotorCu,barCu,ringCu,storedRate,powerMismatch,
       balance,torqueChange:diff('stressTorque'),lossChange:diff('rotorCu')})
   }
   const final=windows.at(-1)
   const hz=o.hz*o.slip,rho=g.rho*(1+.00375*(g.rotorTemp-20))
   const layers=profile.map(({layer,area,square,watts})=>({layer,area,current:Math.sqrt(square),density:Math.sqrt(square)/area,watts}))
   const skin={layers,dcCu:summary.dcCu,extraCu:summary.barCu-summary.dcCu,ratio:summary.dcCu>1e-12?summary.barCu/summary.dcCu:null,
     slipHz:hz,depth:hz?1e3*Math.sqrt(rho/(pi*hz*mu)):null}
   const passFrequency=Math.max(g.Q,g.bars)*(1-o.slip)/p
   const slotSamples=passFrequency?steps/passFrequency:null
   const flags=[]
   if(final.torqueChange===null||final.torqueChange>2)flags.push('torque-change')
   if(final.lossChange===null||final.lossChange>5)flags.push('loss-change')
   if(final.balance>.05)flags.push('energy')
   if(slotSamples!==null&&slotSamples<4)flags.push('slot-time')
   if(summary.kcl>1e-6||summary.rotorBalance>1e-5||summary.circuitResidual>1e-6)flags.push('circuit')
   const harmonicTorque=sum(gap)
   Object.assign(summary,{harmonicTorque,fundamentalTorque:gap[p],spaceHarmonicTorque:harmonicTorque-gap[p]})
   const gapModes=Array.from(gap,(torque,order)=>({order,torque})).filter(v=>Math.abs(v.torque)>1e-12)
   const diagnostic={physics:'transient',method:'rotating-p2-trapezoid',primary:'stressTorque',
     span:wm/o.hz*deg,material:material.info,
     endLeakage:end,winding:a.c.winding??(root.MMACDesign||require('./ac-design')).windingEnd(g),R,ring:{...net.ring,leakage:Boolean(model.ringL)},skin,phases:o.phases,
     check:null,residual:summary.residual,circuitResidual:summary.circuitResidual,
     stressMinusDQ:summary.stressTorque-summary.dqTorque,stressMinusHarmonic:summary.stressTorque-harmonicTorque,
     stressMinusPower:summary.powerTorque===null?null:summary.stressTorque-summary.powerTorque,
     torqueSpread:summary.powerTorque===null||Math.abs(summary.stressTorque)<1e-8?null:
       100*Math.abs(summary.stressTorque-summary.powerTorque)/Math.abs(summary.stressTorque),
     powerResidual:final.balance,beyondMeasured:summary.beyondFraction>0,
     voltageLimited:summary.voltage>x.line,currentLimited:current>x.limit,
     transient:{steps,cycles,dt,initialization:init,slotSamples,windows,flags,settled:!flags.length,
       independentBars:zCount,filaments:slices,initialEnergy:W0,initialCurrents:Array.from(i0)}}
   let field=null
   if(o.field!==false){
     const angle=last.m.alpha-m.alpha,c=Math.cos(angle),s=Math.sin(angle)
     const nodes=m.nodes.map(([x,y])=>Math.hypot(x,y)<=m.band.r1+1e-8?[c*x-s*y,s*x+c*y]:[x,y])
     field=F.numerics.display({...last.m,nodes},last)
   }
   if(!notify('sample',total))return fail('cancelled')
   return {ok:true,summary,rows,mesh:{...mesh,dof:m.n+zCount,rotorAngle:last.m.alpha*deg},
     diagnostic,field,trace,gapModes,barModes:null,barPhasors:null}
 }
 function solve(input,progress){
   if(!input||typeof input!=='object')return fail('input')
   return F.solve({...input,options:{phases:4,...input.options,physics:'transient'}},progress)
 }
 const api={solve,run}
 root.MMACTransient=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
