// SPDX-License-Identifier: GPL-3.0-only
// Nonlinear finite-element feedback for a fixed IPM stator and rotor family.
// Peak dq currents, SI fields, RMS line voltage. No reference data or fitted gains.
(function(root){
 'use strict'
 const design=root.MMPMDesign||require('./pm-design')
 const field=root.PMIPMField||require('./pm-ipm-field')
 const ipm=root.MMPMIPM||require('./pm-ipm')
 const pi=Math.PI,rad=pi/180,finite=Number.isFinite
 const defaults=Object.freeze({turns:true,current:true,stack:true,magnet:true,margin:4,stackGrowth:35,magnetChange:20,arcChange:8,cycleSamples:0,
   pareto:false,paretoBudget:5,partSpeed:80,partCurrent:60,partTorque:50,rippleLimit:0,barrierSearch:false,barrierTravel:.25,
   robust:false,torqueError:3,rippleError:20,gapTolerance:.02,magnetTolerance:.04,stackTolerance:.2})
 const clean=v=>Math.round(v*1e6)/1e6
 const unique=v=>[...new Set(v)]
 const bounded=(v,l,h)=>finite(v)&&v>=l&&v<=h
 function valid(o){
   return ['turns','current','stack','magnet','pareto','barrierSearch','robust'].every(k=>typeof o[k]==='boolean')&&
     (!o.robust||o.pareto)&&bounded(o.torqueError,0,30)&&bounded(o.rippleError,0,80)&&
     bounded(o.gapTolerance,0,2)&&bounded(o.magnetTolerance,0,3)&&bounded(o.stackTolerance,0,10)&&
     Number.isInteger(o.paretoBudget)&&bounded(o.paretoBudget,3,8)&&bounded(o.partCurrent,10,95)&&
     bounded(o.partSpeed,10,100)&&bounded(o.partTorque,10,100)&&bounded(o.rippleLimit,0,500)&&
     bounded(o.barrierTravel,0,2)&&(!o.barrierSearch||(o.pareto&&o.magnet))&&
     [0,12,24].includes(o.cycleSamples)&&bounded(o.margin,0,15)&&bounded(o.stackGrowth,0,60)&&bounded(o.magnetChange,0,30)&&bounded(o.arcChange,0,12)
 }
 function evaluate(x,a,p,margin,stage,level){
   const {g,wire,strands,turns,resistance:R,branch,fill}=a,{id,iq,psiD,psiQ,torque}=p
   const w=x.rpm*pi/30,e=w*g.poles/2,current=Math.hypot(id,iq)/Math.SQRT2
   const J=current/(branch*strands*pi*wire**2/4),bus=x.busMin??x.bus
   const copper=3*R*current**2,busCurrent=(w*torque+copper)/(x.driveEff/100*bus)
   const available=bus*x.util/100/Math.SQRT2
   const voltage=Math.sqrt(1.5)*Math.hypot(R*id-e*psiQ,R*iq+e*psiD)
   const losses=x.losses?ipm.point({x,a,id,iq}).losses:null
   const target=(x.watts+x.otherLoss+(losses?.total??0))/w,goal=target*(1+margin/100)
   const reason=x.losses&&(!losses?.ok||!finite(losses.total))?'loss':
     ![J,copper,busCurrent,voltage,torque,available,target,goal,fill].every(finite)||!(target>0)?'field':
     fill>x.fill+1e-9?'slot':J>x.jMax+1e-9?'density':current>x.phaseLimit+1e-9?'current':
     voltage>available+1e-9?'voltage':busCurrent>x.busLimit+1e-9?'bus':torque+1e-10<goal?'torque':''
   const width2=a.circuit.barWidth2??0
   const magnetVolume=(a.circuit.barWidth+width2)*g.magnet*g.stack*g.poles*(g.structure==='vee'?2:1)/1000
   const activeVolume=pi*g.od*g.od*g.stack/4000
   const efficiency=losses?.ok&&torque>0?100*(w*torque-losses.total-x.otherLoss)/(w*torque+copper):null
   return {stage,level,ok:!reason,reason,width2,magnetVolume,activeVolume,efficiency,
     barrierInner:g.barrierInner??0,barrierOuter:g.barrierOuter??0,turns,wire,strands,stack:g.stack,magnet:g.magnet,arc:g.arc*100,
     width:a.circuit.barWidth,id,iq,advance:Math.atan2(-id,iq)/rad,current,J,fill,voltage,available,busCurrent,
     copper,torque,target,goal,margin:100*(torque/target-1),Ld:p.Ld??null,Lq:p.Lq??(iq>1e-7?psiQ/iq:null),psiD,psiQ}
 }
 // At fixed section, pitch and parallel paths the FE source is proportional
 // to N*I. Linearize active flux locally in the two ampere-turn coordinates.
 // Restore the actual end leakage after scaling turns and active length.
 function tangent(a,b,p,id,iq){
   const n=b.turns/a.turns,h=n*b.g.stack/a.g.stack,end=a.inductances.end
   const di=n*id-p.id,dq=n*iq-p.iq
   const psiD=h*(p.psiD+p.Ldd*di+p.Ldq*dq-end*n*id)+b.inductances.end*id
   const psiQ=h*(p.psiQ+p.Lqd*di+p.Lqq*dq-end*n*iq)+b.inductances.end*iq
   return {id,iq,psiD,psiQ,torque:.75*b.g.poles*(psiD*iq-psiQ*id)}
 }
 function rank(r,base){
   const length=r.stack/base.stack
   const volume=r.magnetVolume/base.magnetVolume
   return .36*r.copper/base.copper+.16*r.current/base.current+.22*length+.20*volume+
     .06*r.J/base.J+.25*Math.abs(r.torque/r.goal-1)+.6*Math.max(0,r.voltage/r.available-.92)
 }
 function variants(a,o,x){
   const {g}=a,u=o.magnet?o.magnetChange/100:0,v=o.magnet?o.arcChange:0
   const sections=new Map()
   for(const [i,j] of [[0,0],[0,1],[1,0],[1,1],[.5,.5],[-1,1],[-1,0],[0,-1],[1,-1]]){
     const m=i*u?clean(g.magnet*(1+i*u)):g.magnet,arc=j*v?clean(100*g.arc+j*v):x.arc
     sections.set(m+'/'+arc,{magnet:m,arc})
   }
   if(o.barrierSearch&&o.barrierTravel>0){
     const extra=o.barrierTravel,inner=g.barrierInner??0,outer=g.barrierOuter??0
     // The pocket is widened by the coverage setting. Every variant
     // keeps tilt, radius, shift, and any layer spacing unchanged.
     for(const t of [0,-1])for(const [l,r] of [[1,1],[1,0],[0,1]]){
       const magnet=t*u?clean(g.magnet*(1+t*u)):g.magnet,arc=clean(100*g.arc+v)
       const barrierInner=clean(inner+l*extra),barrierOuter=clean(outer+r*extra)
       sections.set([magnet,arc,barrierInner,barrierOuter].join('/'),{magnet,arc,barrierInner,barrierOuter})
     }
   }
   const top=Math.min(x.stackMax??2000,2000,g.stack*(1+(o.stack?o.stackGrowth:0)/100))
   const stacks=unique([0,.25,.5,.75,1].map(t=>!t||top===g.stack?g.stack:Math.min(top,clean(g.stack+(top-g.stack)*t))))
   const turns=unique((o.turns?[a.turns,a.turns+1,a.turns-1,a.turns*.67,a.turns*1.35,a.turns*1.67,a.turns*2]:[a.turns]).map(Math.round)).filter(n=>n>=1&&n<=1500)
   return {sections:[...sections.values()],stacks,turns}
 }
 // Optional second gate at synchronous rotor positions. Reuse the
 // verified aligned state. The remaining solves need no open or Id=0
 // reference, since the gap shear and phase fluxes come from one state.
 function checkCycle(x,a,first,span,o,progress){
   const n=o.cycleSamples,points=[first]
   for(let j=1;j<n;j++){
     progress({phase:'cycle',i:j+1,n})
     const mesh=field.setup({x,a,level:2},span*j/n)
     if(!mesh.ok)return {reason:'field'}
     const p=mesh.state(first.id,first.iq)
     if(!p.ok)return {reason:'field'}
     points.push(p)
   }
   const mean=k=>points.reduce((s,p)=>s+p[k],0)/points.length
   const wave=field.waveform(points.map(p=>p.stressTorque))
   const e=evaluate(x,a,{id:first.id,iq:first.iq,torque:wave.mean,psiD:mean('psiD'),psiQ:mean('psiQ')},o.margin,'verify',2)
   const reason=e.reason==='torque'?'cycleTorque':e.reason
   return {cycleSamples:n,cycleTorque:wave.mean,cyclePP:wave.peakToPeak,cycleMargin:e.margin,cycleRipple:wave.ripple,
     cycleVoltage:e.voltage,cycleBusCurrent:e.busCurrent,cycleEfficiency:e.efficiency,reason}
 }
 // All Pareto objectives are minimized. The geometry and winding can be
 // shared between load points, but the magnetic state and losses cannot.
 const objectives=Object.freeze(['meanCopper','maxRipple','magnetVolume','activeVolume'])
 const robustObjectives=Object.freeze(['worstCopper','guardRipple','magnetVolume','activeVolume'])
 function dominates(a,b,keys){
   return keys.every(k=>a[k]<=b[k])&&keys.some(k=>a[k]<b[k])
 }
 function layers(rows,keys=objectives){
   let pool=rows.slice()
   if(pool.some(r=>keys.some(k=>!finite(r[k]))))throw RangeError('Invalid objective')
   const fronts=[]
   while(pool.length){
     const front=pool.filter(r=>!pool.some(s=>dominates(s,r,keys)))
     fronts.push(front)
     pool=pool.filter(r=>!front.includes(r))
   }
   return fronts
 }
 function partDemand(x,o){
   // Keep constant additional loss in watts. Re-evaluate configured iron
   // and mechanical loss models at the actual second-point speed and load.
   const speed=o.partSpeed/100
   return {...x,rpm:x.rpm*speed,watts:x.watts*speed*o.partTorque/100}
 }
 function limits(x,r){
   return Math.max(0,r.J/x.jMax-1,r.voltage/r.available-1,
      r.busCurrent/(x.busLimit??Infinity)-1,r.current/(x.phaseLimit??Infinity)-1,1-r.torque/r.goal)
 }
 // One inexpensive amplitude check for a representative of each magnetic
 // section. It guides exploration only. Never copy this into objective data.
 function pilotRipple(section,reference,trial,a,b,r,first){
   const n=b.turns/a.turns,values=[first.stressTorque]
   for(let j=1;j<8;j++){
     const m=field.setup({x:reference,a:section,level:1},trial.span*j/8)
     if(!m.ok)return
     const p=m.state(n*r.id,n*r.iq)
     if(!p.ok)return
     values.push(p.stressTorque)
   }
   return field.waveform(values).ripple
 }
 // Preserve distinct extremes, including low-ripple sections and a
 // barrier variation. The prior single-score search supplies a robust
 // seed, but never decides which verified designs are non-dominated.
 function explore(pool,pilots,baseline,o,add){
   const feasible=v=>v.filter(t=>t.violation<=.02)
   const near=feasible(pool),p=near.length?near:pool
   const best=(set,key)=>set.reduce((b,t)=>!b||t.r[key]<b.r[key]||t.r[key]===b.r[key]&&t.cost<b.cost?t:b,null)
   const probes=pilots.filter(t=>finite(t.pilotRipple)).sort((a,b)=>a.pilotRipple-b.pilotRipple)
   const seeds=feasible(probes)
   add(p[0])
   add((seeds.length?seeds:probes)[0])
   add(best(p,'copper'))
   add(best(p,'magnetVolume'))
   if(o.barrierSearch)add(p.find(t=>t.r.barrierInner!==baseline.barrierInner||t.r.barrierOuter!==baseline.barrierOuter))
   add(best(p,'activeVolume'))
   for(const t of seeds)add(t)
   for(const t of p)add(t)
   for(const t of pool)add(t)
 }
 // Both loads are solved at every angle, reusing the geometry/sparsity
 // pattern. The light-load state is not a linear scaling of the first.
 function pairCycle(x,a,first,mesh,o,progress){
   const n=o.cycleSamples,part=partDemand(x,o),factor=o.partCurrent/100
   const id=first.id*factor,iq=first.iq*factor
   const high=[],low=[]
   for(let j=0;j<n;j++){
     progress({phase:'cycle',i:j+1,n})
     const m=j?field.setup({x,a,level:2},mesh.span*j/n):mesh
     if(!m.ok)return {reason:'field'}
     const u=j?m.state(first.id,first.iq):first
     if(!u.ok)return {reason:'field'}
     const v=m.state(id,iq)
     if(!v.ok)return {reason:'field'}
     high.push(u);low.push(v)
   }
   function meanPoint(request,points){
     const mean=k=>points.reduce((s,p)=>s+p[k],0)/n
     const wave=field.waveform(points.map(p=>p.stressTorque))
     const e=evaluate(request,a,{id:points[0].id,iq:points[0].iq,torque:wave.mean,psiD:mean('psiD'),psiQ:mean('psiQ')},o.margin,'verify',2)
     return {e,wave}
   }
   const {e:r,wave:rate}=meanPoint(x,high),{e:t,wave:light}=meanPoint(part,low)
   const pressure=[rate.ripple,light.ripple].every(finite)?Math.max(rate.ripple,light.ripple):null
   const reason=r.reason==='torque'?'cycleTorque':r.reason||
     (t.reason?'part-'+t.reason:!finite(pressure)?'field':o.rippleLimit&&pressure>o.rippleLimit?'ripple':'')
   return {cycleSamples:n,cycleTorque:rate.mean,cyclePP:rate.peakToPeak,cycleRipple:rate.ripple,
      cycleMargin:r.margin,cycleVoltage:r.voltage,cycleBusCurrent:r.busCurrent,cycleEfficiency:r.efficiency,
      partRpm:part.rpm,partId:id,partIq:iq,partGoal:t.goal,partMargin:t.margin,
      partCycleTorque:light.mean,partCyclePP:light.peakToPeak,partCycleRipple:light.ripple,
      partVoltage:t.voltage,partBusCurrent:t.busCurrent,partCopper:t.copper,partEfficiency:t.efficiency,
      meanCopper:(r.copper+t.copper)/2,maxRipple:pressure,reason,
      traces:high.map((p,j)=>({angle:p.angle,rated:p.stressTorque,part:low[j].stressTorque}))}
 }
 // The design search needs a current target before real off-nominal
 // solves exist. This simple permeance ratio is used for that purpose only.
 // A predicted reserve must never substitute for either tolerance solve.
 function driveFactor(g,o){
   if(!o.robust)return 1
   const weak=g.magnet-o.magnetTolerance,short=g.stack-o.stackTolerance
   if(!(weak>0&&short>0))return 1+o.torqueError/100
   // Reduce the MMF with magnet thickness while keeping the nominal
   // magnet reluctance. The use of the enlarged gap is a search heuristic.
   const ratio=(short/g.stack)*(weak/g.magnet)*(g.magnet+1.05*g.gap)/
     (g.magnet+1.05*(g.gap+o.gapTolerance))
   return (1+o.torqueError/100)/ratio
 }
 // Both uncertainty inputs are relative to an unknown reference value,
 // not the simulated quantity. A 20% underprediction means divide by .8.
 function bounds(torque,ripple,o){
   if(![torque,ripple,o?.torqueError,o?.rippleError].every(finite)||ripple<0||
      !bounded(o.torqueError,0,30)||!bounded(o.rippleError,0,80))throw RangeError('Invalid bounds')
   return {torque:torque/(1+o.torqueError/100),ripple:ripple/(1-o.rippleError/100)}
 }
 function robustCycle(x,a,first,mesh,data,o,progress){
   const cases=[],g=a.g,loads=o.gapTolerance||o.magnetTolerance||o.stackTolerance?[0,-1,1]:[0]
   const checks={...o,rippleLimit:0},report={}
   for(const [i,s] of loads.entries()){
     const scenario=s===0?'nominal':s<0?'wide':'narrow'
     const dim={gap:g.gap-s*o.gapTolerance,magnet:g.magnet+s*o.magnetTolerance,stack:g.stack+s*o.stackTolerance}
     const point={scenario,...dim}
     cases.push(point)
     const send=p=>progress({...p,scenario,caseIndex:i+1,caseCount:loads.length})
     const exact=s?design.generate({...data,...dim}):{x,candidates:[a]}
     const z=exact.candidates?.[0]
     if(exact.candidates?.length!==1||!z||z.turns!==a.turns||z.strands!==a.strands||
        z.branch!==a.branch||z.wire!==a.wire||z.pitch!==a.pitch||
        Object.keys(dim).some(k=>Math.abs(dim[k]-z.g[k])>1e-7)){
       point.reason='toleranceGeometry';continue
     }
     const m=s?field.setup({x:exact.x,a:z,level:2},0):mesh
     if(!m.ok){point.reason='field';continue}
     const p=s?m.state(first.id,first.iq):first
     if(!p.ok){point.reason='field';continue}
     const aligned=evaluate(exact.x,z,p,o.margin,'verify',2)
     const cycle=pairCycle(exact.x,z,p,m,checks,send)
     if(!s)Object.assign(report,cycle)
     Object.assign(point,cycle,{goal:aligned.goal,id:p.id,iq:p.iq,available:aligned.available,
       alignedTorque:aligned.torque,alignedReason:aligned.reason,copper:aligned.copper})
     if(!finite(cycle.maxRipple)){
       point.reason=cycle.reason||'field';continue
     }
     const rated=bounds(cycle.cycleTorque,cycle.cycleRipple,o)
     const part=bounds(cycle.partCycleTorque,cycle.partCycleRipple,o)
     const reserve=(t,goal)=>100*(t/goal*(1+o.margin/100)-1)
     Object.assign(point,{safeTorque:rated.torque,safePartTorque:part.torque,
       safeMargin:reserve(rated.torque,point.goal),safePartMargin:reserve(part.torque,cycle.partGoal),
       upperRipple:rated.ripple,upperPartRipple:part.ripple})
     // Retain all sampled waves and rejection reasons, even if an earlier
     // scenario failed. Aligned dq torque is a nominal design gate. Both
     // perturbed cases use cycle means, plus the aligned electrical limits.
     point.reason=(s&&aligned.reason!=='torque'?aligned.reason:'')||cycle.reason||
       (rated.torque+1e-10<point.goal?'safeTorque':part.torque+1e-10<cycle.partGoal?'part-safeTorque':
        o.rippleLimit&&rated.ripple>o.rippleLimit?'safeRipple':
        o.rippleLimit&&part.ripple>o.rippleLimit?'part-safeRipple':'')
   }
   const bad=cases.find(p=>p.reason)
   if(cases.every(p=>[p.safeMargin,p.safePartMargin,p.upperRipple,p.upperPartRipple,p.meanCopper].every(finite))){
     const min=k=>Math.min(...cases.map(p=>p[k]))
     Object.assign(report,{safeTorque:min('safeTorque'),safePartTorque:min('safePartTorque'),
       safeMargin:min('safeMargin'),safePartMargin:min('safePartMargin'),
       worstCopper:Math.max(...cases.map(p=>p.meanCopper)),
       guardRipple:Math.max(...cases.flatMap(p=>[p.upperRipple,p.upperPartRipple]))})
   }else if(!bad)return {...report,cases,reason:'field'}
   return {...report,cases,caseCount:cases.length,reason:bad?.reason||'',failedCase:bad?.scenario||''}
 }
 function solve(request,progress=()=>{}){
   const {x:input,a:original,seed,options}=request||{},o={...defaults,...options}
   const rows=[],candidates=[],rejects={}
   let checked=0,baseline=null,cycleChecks=0
   const pilots=[],part=o.pareto?o.partCurrent/100:0
   const result=error=>({ok:!error,error,baseline,target:baseline?.target,goal:baseline?.goal,rows,candidates,checked,rejects,pareto:o.pareto,cycleChecks,
     ...(o.robust?{robust:true,robustOptions:{torqueError:o.torqueError,rippleError:o.rippleError,
       gapTolerance:o.gapTolerance,magnetTolerance:o.magnetTolerance,stackTolerance:o.stackTolerance}}:{})})
   if(!valid(o))return result('options')
   if(o.pareto&&!o.cycleSamples)o.cycleSamples=12
   if(o.barrierSearch&&original?.g?.structure!=='vee')return result('options')
   if(!input||!original?.loaded?.ok||!['flat','vee'].includes(original.g?.structure))return result('geometry')
   const start=design.generate({...input,...design.freeze(original)})
   const a=start.candidates?.[0],x=start.x
   if(!a)return result('baseline')
   const {id,iq}=seed??a.loaded
   if(!bounded(id,-1e5,0)||!bounded(iq,0,1e5)||iq<=0)return result('options')
   progress({phase:'baseline',i:0,n:1})
   const base=field.solve({x,a,id,iq,level:2,map:false})
   if(!base.ok)return result('field')
   baseline=evaluate(x,a,base,o.margin,'baseline',2)
   if(['field','loss'].includes(baseline.reason))return result(baseline.reason)
   // A near-zero or very large seed is still evaluated as entered. When
   // current is free start the local model in the operating range, so
   // bounded Newton steps can reach a useful current in a few iterations.
   const relative=Math.hypot(id,iq)/Math.hypot(a.loaded.id,a.loaded.iq)
   const anchor=o.current&&(relative<.4||relative>2.5)?a.loaded:{id,iq}
   const {sections,stacks,turns}=variants(a,o,x),pool=[]
   const light=o.pareto?partDemand(x,o):null
   const skip=key=>{rejects[key]=(rejects[key]||0)+1}
   const keyOf=r=>[r.turns,r.strands,r.wire,r.stack,r.magnet,r.arc,r.barrierInner,r.barrierOuter].join('/')
   for(const [i,sec] of sections.entries()){
     progress({phase:'search',i:i+1,n:sections.length})
     const trials=[]
     for(const stack of stacks)for(const n of turns){
       const data={...x,...sec,stack,turns:n}
       if(o.turns){delete data.strands;delete data.wire}
       const options=design.generate(data).candidates??[]
       if(o.turns&&n===a.turns){
         const keep=design.generate({...data,strands:a.strands,wire:a.wire}).candidates?.[0]
         if(keep&&!options.some(b=>b.wire===keep.wire&&b.strands===keep.strands))options.push(keep)
       }
       if(!options.length)skip('windings')
       trials.push(...options)
     }
     if(!trials.length)continue
     const source={...a,g:{...a.g,...sec,arc:sec.arc/100}}
     const m=field.setup({x,a:source,level:1},0)
     if(!m.ok){skip('field');continue}
     const p=m.state(anchor.id,anchor.iq)
     if(!p.ok){skip('field');continue}
     const list=[]
     for(const b of trials){
       let best=null
       const n=b.turns/a.turns,drive=driveFactor(b.g,o)
       const angles=o.current?unique([baseline.advance,b.loaded.advance,...[-10,-5,5,10].map(d=>Math.max(0,Math.min(75,baseline.advance+d)))]):[baseline.advance]
       for(const angle of angles){
         let d=id,q=iq
         if(o.current){
           let amps=Math.hypot(anchor.id,anchor.iq)/n
           const u=-Math.sin(angle*rad),v=Math.cos(angle*rad)
           for(let step=0;step<5;step++){
             const proj=tangent(a,b,p,u*amps,v*amps)
             if(!(proj.torque>0))break
             amps*=Math.max(.65,Math.min(1.6,baseline.goal*drive*1.001/proj.torque))
           }
           d=u*amps;q=v*amps
         }
         const r=evaluate(x,b,tangent(a,b,p,d,q),o.margin,'search',1)
         checked++
         if(r.reason==='loss'||r.reason==='field'||!(r.torque>0)){skip(r.reason||'torque');continue}
         let violation=limits(x,r)
         if(o.pareto){
           const t=evaluate(light,b,tangent(a,b,p,d*part,q*part),o.margin,'search',1)
           if(t.reason==='loss'||t.reason==='field')continue
           violation=Math.max(violation,limits(light,t))
           if(o.robust)violation=Math.max(violation,1-r.torque/(drive*r.goal),1-t.torque/(drive*t.goal))
         }
         const cost=rank(r,baseline)+10*violation
         if(!best||cost<best.cost)best={b,r,cost,violation}
       }
       if(best)list.push(best)
     }
     list.sort((l,r)=>l.cost-r.cost)
     if(!list.length)continue
     pool.push(...list)
     // Show an actual coarse solve for the best entry of each section.
     const {r,b}=list[0],n=b.turns/a.turns
     const trial=m.state(n*r.id,n*r.iq)
     if(trial.ok){
       const row=evaluate(x,b,tangent(a,b,trial,r.id,r.iq),o.margin,'search',1)
       if(o.pareto){
         const pilot=pilotRipple(source,x,m,a,b,r,trial)
         if(finite(pilot)){
           row.pilotRipple=pilot;list[0].pilotRipple=pilot;pilots.push(list[0])
         }
       }
       rows.push(row)
     }
   }
   pool.sort((l,r)=>l.cost-r.cost)
   // Verify the best predicted design, a different section and a different
   // winding if possible. No linearized data can be adopted by the user.
   const queue=[],used=new Set()
   function add(t){
     if(t&&queue.length<16&&!used.has(keyOf(t.r))){queue.push(t);used.add(keyOf(t.r))}
   }
   if(o.pareto)explore(pool,pilots,baseline,o,add)
   else if(pool.length){
     const top=pool[0].r
     add(pool[0])
     add(pool.find(t=>t.r.magnet!==top.magnet||t.r.arc!==top.arc))
     add(pool.find(t=>t.r.turns!==top.turns))
     for(const t of pool){if(queue.length>=7)break;add(t)}
   }
   for(const [i,{b,r}] of queue.entries()){
     if(o.pareto?cycleChecks>=o.paretoBudget:candidates.length>=3)break
     progress({phase:'verify',i:i+1,n:queue.length})
     const data=design.clean({...x,...design.freeze(b)})
     const exact=design.generate(data),z=exact.candidates?.[0]
     if(!z){skip('windings');continue}
     const mesh=field.setup({x:exact.x,a:z,level:2},0)
     if(!mesh.ok){skip('field');continue}
     let d=r.id,q=r.iq
     for(let k=0;k<7;k++){
       if(!bounded(d,-1e5,0)||!bounded(q,0,1e5)||q<=0){skip('current');break}
       const p=mesh.state(d,q)
       if(!p.ok){skip('field');break}
       const row=evaluate(exact.x,z,p,o.margin,'verify',2)
       rows.push(row)
       if(['field','loss'].includes(row.reason)){skip(row.reason);break}
       const aim=row.goal*driveFactor(z.g,o)
       if(o.robust)row.searchGoal=aim
       if(!o.current||(row.torque>=aim&&row.torque<=aim*1.001)){
         if(!row.ok){skip(row.reason);break}
         const ref=mesh.state(0,q)
         if(!ref.ok){row.ok=false;row.reason='field';skip('field');break}
         row.Ld=Math.abs(d)>1e-7?(p.psiD-ref.psiD)/d:null
         if(o.cycleSamples){
           cycleChecks++
           const report=v=>progress({...v,cycleChecks,budget:o.pareto?o.paretoBudget:undefined})
           Object.assign(row,o.robust?robustCycle(exact.x,z,p,mesh,data,o,report):o.pareto?pairCycle(exact.x,z,p,mesh,o,report):checkCycle(exact.x,z,p,mesh.span,o,report))
           if(row.reason){row.ok=false;skip(row.reason);break}
         }
         candidates.push({...row,data,logIndex:rows.length-1})
         break
       }
       if(k===6){skip('convergence');break}
       // Newton step along this ray, including both cross derivatives.
       const slope=p.torque+.75*z.g.poles*((d*p.Ldd+q*p.Ldq)*q-(d*p.Lqd+q*p.Lqq)*d)
       if(!(slope>1e-10)){skip('convergence');break}
       const factor=Math.max(.6,Math.min(1.5,1+(aim*1.00025-p.torque)/slope))
       d*=factor;q*=factor
     }
   }
   if(o.pareto){
     const keys=o.robust?robustObjectives:objectives
     const fronts=layers(candidates,keys)
     for(const [i,front] of fronts.entries())for(const c of front){
       c.paretoRank=i+1;rows[c.logIndex].paretoRank=i+1
     }
     candidates.splice(0,candidates.length,...(fronts[0]??[]))
     candidates.sort((a,b)=>a[keys[0]]-b[keys[0]]||a[keys[1]]-b[keys[1]])
   }else candidates.sort((l,r)=>rank(l,baseline)-rank(r,baseline))
   return result(candidates.length?undefined:rejects.convergence?'convergence':'infeasible')
 }
 const api={solve,defaults,objectives,robustObjectives,layers,bounds}
 root.PMIPMOpt=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
