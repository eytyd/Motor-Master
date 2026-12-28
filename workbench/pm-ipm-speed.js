// SPDX-License-Identifier: GPL-3.0-only
// Steady-state motoring limits for a fixed interior-PM winding.
// Currents and d/q flux linkages are phase peaks. Voltage is L-L RMS.
// No fitted envelope, FEM table or speed-dependent thermal assumptions.
(function(root){
 'use strict'
 const ipm=root.MMPMIPM||require('./pm-ipm.js')
 const loss=root.MMPMLosses||require('./pm-losses.js')
 const pi=Math.PI,rad=pi/30,s2=Math.SQRT2,s15=Math.sqrt(1.5)
 const finite=Number.isFinite,positive=x=>finite(x)&&x>0
 const fail=error=>({ok:false,error})
 const min=(...v)=>Math.min(...v.filter(finite))
 function publicSheet(x){
   const db=root.MMPMGradeDB||(typeof require!=='undefined'&&require('./pm-grade-db'))
   const steel=db?.grades?.find(v=>v.id==='sura-m350-50a')
   const points=x?.material?.bh
   if(!steel||!Array.isArray(points)||steel.bh.length!==points.length||
      !steel.bh.every(([b,h],i)=>points[i]?.[0]===b&&points[i]?.[1]===h))return null
   return {source:steel.source+' / zero mechanical loss',density:steel.density,lossTable:steel.lossTable,frictionTorque:0,windageRef:0}
 }
 function conductor(x,a){
   return x.jMax*pi*a.wire**2/4*a.strands*a.branch
 }
 function defaults(x,a){
   const p=a.g.poles
   return {bus:x.busMin??x.bus,phaseLimit:min(x.phaseLimit,conductor(x,a)),reserve:0,
     maxRpm:min(300000,x.speedLimit??4*x.rpm,x.hzLimit==null?null:120*x.hzLimit/p),
     points:25,loads:8,resolution:40,lossMode:'project'}
 }
 // Minimise any bounded one-dimensional objective without differentiating
 // the B-H knots. Callers retain all original samples and interval ends.
 function refine(left,right,cost,n){
   const k=(3-Math.sqrt(5))/2
   let l=cost(left+k*(right-left)),r=cost(right-k*(right-left))
   for(let i=0;i<n;i++){
     if(l<=r){right-=k*(right-left);r=l;l=cost(left+k*(right-left))}
     else{left+=k*(right-left);l=r;r=cost(right-k*(right-left))}
   }
 }
 function solve(input,progress=()=>{}){
   const {x,a}=input||{},g=a?.g
   if(!x||!['flat','vee'].includes(g?.structure)||a.control!=='foc'||g.rotor!=='inner')return fail('geometry')
   const options={...defaults(x,a),...input.options}
   const {bus,phaseLimit,reserve,maxRpm,points,loads,resolution,lossMode}=options
   const steelLimit=conductor(x,a),limit=min(phaseLimit,x.phaseLimit,steelLimit)
   const checks=[bus,phaseLimit,maxRpm,x.driveEff,x.util,limit,steelLimit,a.resistance,
     a.series,a.kw,a.mlt,g.stack,...['phaseLimit','busLimit','speedLimit','hzLimit'].filter(k=>x[k]!=null).map(k=>x[k])]
   if(!checks.every(positive)||bus<.1||bus>3000||phaseLimit>1e5||maxRpm<1||maxRpm>3e5||x.util>100||x.driveEff>100||
      !finite(x.otherLoss)||x.otherLoss<0||!finite(reserve)||reserve<0||reserve>40||
      !['project','example','sura350'].includes(lossMode)||![points,loads,resolution].every(Number.isInteger)||
      points<3||points>81||loads<2||loads>12||resolution<16||resolution>96)return fail('options')
   const shift=(options.fluxOffset??0)*.001
   if(!finite(options.fluxOffset??0)||Math.abs(shift)>.5||shift&&options.source!=='fem')return fail('options')
   const modern=!!options.arcEnd||!!options.slotField||options.acMode!=null&&options.acMode!=='off'
   const copper=modern?(root.PMIPMCopper||require('./pm-ipm-copper')):null
   const wind=copper?.prepare(x,a,options)
   if(modern&&(!wind?.ok||options.slotField&&options.source!=='fem'||!finite(x.temp)))return fail('ac')
   const rotor=options.rotorField?(root.PMIPMRotorLoss||require('./pm-ipm-rotor-loss')):null
   if(rotor&&(!options.slotField||!rotor.valid(options))||options.harmonicLimit&& !rotor)return fail('options')
   if(options.controller!=null&&!['classic','contour'].includes(options.controller))return fail('options')
   const source=options.source??'circuit'
   if(!['circuit','fem'].includes(source)||options.highFrequency&&source!=='fem')return fail('options')
   const settings=lossMode==='example'?loss.example:lossMode==='sura350'?publicSheet(x):x.losses
   if(lossMode==='sura350'&&!settings)return fail('loss')
   const cfg=settings?loss.validate(settings):null
   if(cfg&&!cfg.ok)return fail('loss')
   // Structured clone strips the origin identity used for geometry caching.
   // Rebuild once and use the same constitutive laws as the design-point solver.
   const mx={...x,losses:null}
   const circuit=ipm.geometry({x:mx,g})
   if(!circuit.ok)return fail(circuit.error)
   const model={...a,circuit},I=limit*s2,p=g.poles/2,R=a.resistance
   if(options.annular!=null&&(typeof options.annular!=='boolean'||options.annular&&!options.graded))return fail('options')
   const available=bus*x.util/100/s2*(1-reserve/100),drive=x.driveEff/100
   const dc=x.busLimit==null?Infinity:x.busLimit*bus*drive
   if(options.precision&&options.source!=='fem')return fail('options')
   const level=input.meshLevel??3
   if((options.graded||options.meshGuard||input.meshLevel!=null)&&
     (source!=='fem'||!options.graded||!options.precision||![1,2,3].includes(level)||
      options.meshGuard!=null&&typeof options.meshGuard!=='boolean'||options.meshGuard&&level!==3))return fail('options')
   let fieldMap=null,evaluate=null
   if(source==='fem'){
     if(!planMap(input))return fail('options')
     if(input.map!=null)fieldMap=input.map
     else{
       const measured=sample(input,progress)
       if(!measured.ok)return measured
       fieldMap=measured.map
     }
     if(!matchesPlan(fieldMap,input))return fail('map')
     evaluate=interpolator(fieldMap,!!options.precision,level)
   }
   const fullLoss=fieldMap?.precision?interpolator(fieldMap):null
   const projected=options.graded?[1,2,3].map(l=>l===level?evaluate:interpolator(fieldMap,true,l)):null
   const cache=new Map()
   function magnetic(d,q){
     const key=d+'|'+q
     if(cache.has(key))return cache.get(key)
     const z=evaluate?evaluate(d,q):null
     if(evaluate&&!z)return {error:'range'}
     const v=z?.ironB?{ok:true,current:Math.hypot(d,q)/s2,copper:1.5*R*(d*d+q*q),
       toothB:z.ironB[0],statorB:z.ironB[1],yokeB:Math.max(z.ironB[1],z.ironB[2]),bridgeB:z.ironB[3]}:
       ipm.point({x:mx,a:model,bus,id:-d,iq:q,rpm:0})
     if(!v.ok)return {error:v.error}
     // The same screening thresholds as the design stage.
     if(v.toothB>1.95||v.yokeB>1.90)return {error:'flux'}
     const psiD=z?z.psiD+shift:v.psiD,psiQ=z?z.psiQ:v.psiQ
     const T=z?1.5*p*(psiD*q+psiQ*d):v.torque
     const slope=1.5*p*(psiD+q*(z?z.Ldq:v.incDQ)+d*(z?z.Lqq:v.incQ))
     const m={d,q,T,pm:z?.pm,current:v.current,cu:v.copper,psiD,psiQ,slope,localB:z?.localB,rotorB:z?.rotorB,
       tooth:v.toothB,yoke:v.yokeB,stator:v.statorB,bridge:v.bridgeB}
     if(cache.size<40000)cache.set(key,m)
     return m
   }
   function winding(m,w){
     if(m.atW!==w){
       m.ac=copper.evaluate(wind,p*w/(2*pi),g.poles,m.current,x.temp,m.localB)
       m.atW=w
     }
     return m.ac
   }
   function joule(m,w){
     if(!modern)return m.cu
     const c=winding(m,w)
     return c.dc+c.series
   }
   function nominal(m,w){
     const we=p*w,r=modern?winding(m,w).R:R
     const rms=s15*Math.hypot(-r*m.d-we*m.psiQ,r*m.q+we*m.psiD)
     return options.harmonicLimit?Math.hypot(rms,we*Math.sqrt(1.5*m.rotorB[2])):rms
   }
   // Use the same current for all mesh projections. Copper and harmonic
   // voltage are held fixed to isolate the fundamental flux sensitivity.
   function across(m,w,l){
     const z=projected[l-1](m.d,m.q)
     const dd=m.brD||0,dq=m.brQ||0
     const psiD=z.psiD+shift+dd,psiQ=z.psiQ+dq
     return {V:nominal({...m,psiD,psiQ},w),T:1.5*p*(psiD*m.q+psiQ*m.d)}
   }
   function voltage(m,w){
     const v=nominal(m,w)
     return options.meshGuard&&w?Math.max(v,across(m,w,2).V):v
   }
   function check(m,w){
     if(!projected)return {}
     const [a,b,c]=[1,2,3].map(l=>across(m,w,l))
     const peak=Math.max(b.V,c.V)
     return {meshV1:a.V,meshV2:b.V,meshV3:c.V,meshT1:a.T,meshT2:b.T,meshT3:c.T,
       meshMargin:available-peak,meshOver:peak>available+1e-7}
   }
   // Keep the electromagnetic envelope independent of loss-table coverage.
   // Do not fill missing loss cells with zeros or extrapolated efficiency.
   function point(m,rpm,mode,fraction){
     const w=rad*rpm,hz=p*rpm/60,v=nominal(m,w),converted=w*m.T,motor=converted+joule(m,w),dcW=motor/drive
     const c=modern?winding(m,w):null,cu=c?c.copper:m.cu
     let l=cfg?loss.solve({settings:cfg.settings,g,hz,rpm,stackingFactor:fieldMap?.stackingFactor,toothB:m.tooth,yokeB:m.yoke,statorB:m.stator}):null
     const rot=rotor?.evaluate(fullLoss?fullLoss(m.d,m.q).rotorB:m.rotorB,hz,g.poles,g.Q,fieldMap.stackingFactor,options)
     if(rot?.spectrum)l=(root.PMIPMSpectrum||require('./pm-ipm-spectrum')).stator(l,rot.spectrum,settings,rpm)
     const other=rpm?x.otherLoss:0,total=l&&!l.ok?null:cu+other+(l?.total??0)+(rot?.total??0)
     const net=total==null?null:motor-total
     const status=!rpm?'stall':net==null?l.errors[0]:net<=0?'drag':!l?'partial':'ok'
     const shaftPower=net==null||net<0?null:net
     return {ok:true,...check(m,w),rpm,hz,mode,fraction,id:-m.d,iq:m.q,current:m.current,angle:Math.atan2(m.d,m.q)*180/pi,
       psiD:m.psiD,psiQ:m.psiQ,voltage:v,margin:available-v,busCurrent:dcW/bus,
       toothB:m.tooth,yokeB:m.yoke,bridgeB:m.bridge,torque:m.T,converted,copper:cu,
       ...(rot?.spectrum?{ironHysteresis:rot.spectrum.hysteresis,ironClassical:rot.spectrum.classical,
         ironExcess:rot.spectrum.excess,minorClassical:rot.spectrum.minorClassical,highClassical:rot.spectrum.highClassical,
         outsideTable:l?.outsideTable??false}:{}),
       ...(rot?{rotorIron:rot.rotorIron,magnetLoss:rot.magnetLoss,harmonicV:rot.harmonicV,
         fundamentalV:s15*Math.hypot(-c.R*m.d-p*w*m.psiQ,c.R*m.q+p*w*m.psiD)}:{}),
       ...(options.highFrequency&&c?{openHz:c.openHz??0,incrementHz:c.incrementHz??0,penetration:c.penetration??1,unshielded:c.unshielded??0}:{}),
       ...(c?{dcCopper:c.dc,acCopper:c.ac,seriesAC:c.series,dragAC:c.drag,skin:c.skin,proximity:c.eddy,circulating:c.circulating,phaseR:c.R}:{}),iron:l?.iron??null,
       mechanical:l?.mechanical??null,other,motorLoss:total,driveLoss:dcW-motor,motorPower:motor,
       busPower:dcW,shaftPower,shaftTorque:w&&shaftPower!=null?shaftPower/w:null,
       efficiency:shaftPower>0?shaftPower/motor:null,systemEfficiency:shaftPower>0?shaftPower/dcW:null,status}
   }
   const rows=[]
   let reference=null,voltageBase=null,busBase=null,previousD=null
   function limits(m,w,ceiling=available){
     if(m.error)return m.error
     if(voltage(m,w)>ceiling)return 'voltage'
     if(w*m.T+joule(m,w)>dc)return 'bus'
     return ''
   }
   function speed(rpm){
     const w=rad*rpm,hz=p*rpm/60
     const hf=!!options.highFrequency&&options.controller==='contour'
     const axisPoint=hf?magnetic(I,0):null
     const reserveD=hf&&!axisPoint.error?{axisMargin:available-voltage(axisPoint,w),axisPsiD:axisPoint.psiD}:{}
     const missing=mode=>({ok:false,mode,rpm,hz,cells:[],...reserveD})
     if(rpm>x.speedLimit*(1+1e-12))return missing('speed')
     if(hz>x.hzLimit*(1+1e-12))return missing('frequency')
     // Solve the upper q boundary independently at each -Id. A scan of
     // those boundaries retains alternatives at B-H slope changes.
     const axis=new Map()
     let best=null,failure='infeasible',minV=Infinity,minD=null
     function cap(d){
       if(axis.has(d))return axis.get(d)
       const high=Math.sqrt(Math.max(0,(I-d)*(I+d)))
       let m=magnetic(d,high),why=limits(m,w)
       if(why){
         const zero=magnetic(d,0)
         let low=0,top=high
         const rejected=limits(zero,w)
         if(rejected){
           // At q=0 the voltage and copper input are lower bounds in
           // normal motoring. A flux/curve rejection is never extrapolated.
           if(rejected==='voltage'||failure==='infeasible')failure=rejected
           axis.set(d,null)
           return null
         }
         m=zero
         for(let j=0;j<(hf?35:23);j++){
           const q=(low+top)/2,z=magnetic(d,q),bad=limits(z,w)
           if(bad){top=q;why=bad}
           else{low=q;m=z}
         }
       }
       const item={m,why:why||'current'}
       axis.set(d,item)
       if(m.T>0&&(!best||m.T>best.m.T))best=item
       return item
     }
     const grid=[]
     for(let i=0;i<=resolution;i++){
       const d=i===resolution?I:I*i/resolution
       const z=magnetic(d,0)
       if(!z.error){
         const v=voltage(z,w)
         if(v<minV){minV=v;minD=d}
       }
       grid.push(d)
     }
     // When a very narrow voltage ellipse falls between grid lines,
     // include its zero-torque minimum as a separate bracket.
     if(w&&minD!=null&&minV>.85*available){
       const h=I/resolution
       refine(Math.max(0,minD-h),Math.min(I,minD+h),d=>{
         const z=magnetic(d,0),v=z.error?Infinity:voltage(z,w)
         if(v<minV){minV=v;minD=d}
         return v
       },21)
       grid.push(minD)
     }
     if(previousD!=null)grid.push(previousD)
     if(reference)grid.push(reference.d)
     // Bracket the voltage/current intersections in angle space as
     // well. A steep arc close to -Id=I can occupy a fraction of a d cell.
     const crossings=[]
     if(options.controller==='contour'&&w){
       const pointOn=t=>magnetic(I*Math.sin(t),I*Math.cos(t))
       const residual=t=>{const m=pointOn(t);return m.error?null:voltage(m,w)-available}
       let low=0,fl=residual(0)
       for(let j=1;j<=resolution;j++){
         const high=pi*.5*j/resolution,fh=residual(high)
         if(fl!=null&&fh!=null&&fl*fh<=0){
           let l=low,h=high,ok=true
           for(let n=0;n<29;n++){
             const t=(l+h)/2,f=residual(t)
             if(f==null){ok=false;break}
             if(f*fl<=0)h=t;else l=t
           }
           if(ok){
             const angle=fl>0?h:l
             grid.push(I*Math.sin(angle));crossings.push(angle*180/pi)
           }
         }
         low=high;fl=fh
       }
     }
     // Track the voltage boundary in q directly. Even very close to the
     // d axis, retain q rather than recovering it by subtracting I²-d².
     // The candidate competes with the whole interior (MTPV / bus limits).
     function circle(change,ceiling=available){
       const at=q=>{
         const d=Math.sqrt(Math.max(0,(I-q)*(I+q))),m=magnetic(d,q)
         if(m.error)return null
         if(!change)return m
         const psiD=m.psiD+m.pm[0]*x.br*change,psiQ=q?m.psiQ+m.pm[1]*x.br*change:0
         return {...m,psiD,psiQ,brD:psiD-m.psiD,brQ:psiQ-m.psiQ,T:1.5*p*(psiD*q+psiQ*d)}
       }
       // On a saturated contour the active voltage projection can change
       // and admissible current arcs need not be connected. Search both
       // ends of each arc, including the narrow region close to -Id.
       if(options.annular){
         const steps=Math.max(24,resolution),seed=at(0)
         let best=null,last=seed,prev=0
         const good=m=>m&&!limits(m,w,ceiling)
         for(let i=1;i<=steps;i++){
           const high=I*Math.sin(Math.PI/2*(i/steps)**2),t=at(high)
           if(!!good(last)!==!!good(t)){
             let inner=good(last)?prev:high,outer=good(last)?high:prev
             let pick=good(last)?last:t
             for(let j=0;j<37;j++){
               const q=(inner+outer)/2,z=at(q)
               if(good(z)){inner=q;pick=z}else outer=q
             }
             if(pick.T>0&&Math.abs(voltage(pick,w)-ceiling)<1e-6*Math.max(1,ceiling)&&(!best||pick.T>best.T))best=pick
           }
           prev=high;last=t
         }
         return best
       }
       let lo=0,hi=I,m=at(0)
       if(!m||limits(m,w,ceiling))return null
       for(let k=0;k<43;k++){
         const mid=(lo+hi)/2,t=at(mid)
         if(!t||limits(t,w,ceiling))hi=mid
         else{lo=mid;m=t}
       }
       return m.T>0&&Math.abs(ceiling-voltage(m,w))<1e-6*Math.max(1,ceiling)?m:null
     }
     const edge=hf&&w&&(options.annular||reserveD.axisMargin>=0)?circle(0):null
     if(edge){
       grid.push(edge.d)
       if(!best||best.m.T<edge.T)best={m:edge,why:'voltage'}
     }
     const positions=[...new Set(grid)].sort((a,b)=>a-b)
     const boundary=positions.map(cap)
     if(!best)return missing(failure)
     const score=i=>boundary[i]?.m.T??-Infinity
     for(let i=0;i<positions.length;i++){
       const t=score(i)
       if(!(t>0&&t>=score(i-1)&&t>=score(i+1)))continue
       refine(positions[Math.max(i-1,0)],positions[Math.min(i+1,positions.length-1)],
         d=>-(cap(d)?.m.T??-Infinity),22)
     }
     // A minimax voltage boundary can peak at its nonsmooth L2/L3
     // intersection. Also bracket these corners explicitly in -Id.
     if(options.annular&&options.meshGuard&&w){
       const difference=b=>b?.why==='voltage'?nominal(b.m,w)-across(b.m,w,2).V:null
       for(let i=1;i<positions.length;i++){
         const x=difference(boundary[i-1]),y=difference(boundary[i])
         if(x==null||y==null||x*y>=0)continue
         let l=positions[i-1],h=positions[i]
         for(let j=0;j<22;j++){
           const d=(l+h)/2,v=difference(cap(d))
           if(v==null)break
           if(v*x>0)l=d;else h=d
         }
       }
     }
     const anchor=best,top=anchor.m
     previousD=top.d
     const onCurrent=top.current>=limit*(1-2e-5)
     const onVoltage=voltage(top,w)>=available*(1-2e-5)
     const onBus=finite(dc)&&top.T*w+joule(top,w)>=dc*(1-2e-5)
     const fluxLimit=top.tooth>=1.95-2e-5||top.yoke>=1.90-2e-5
     let mode=best.why
     if(onBus)mode='bus'
     else if(fluxLimit)mode='flux'
     else if(onCurrent&&onVoltage)mode='weakening'
     else if(onVoltage){
       // Require a local maximum on the voltage contour away from the
       // current circle and other boundaries before identifying MTPV.
       const h=Math.min(top.d,I-top.d,I*5e-4)
       const side=h>0?[cap(top.d-h),cap(top.d+h)]:[]
       mode=side.length&&side.every(o=>o?.why==='voltage'&&o.m.T<=top.T*(1+1e-6))?'mtpv':'voltage'
     }else if(onCurrent)mode='mtpa'
     if(!rpm&&mode==='mtpa'){
       reference=top
       // At fixed current, |v|² is quadratic in mechanical speed.
       const aa=p*p*(top.psiD**2+top.psiQ**2)
       const bb=2*p*R*(top.psiD*top.q+top.psiQ*top.d)
       const c=(R*s2*top.current)**2-(available/s15)**2
       if(aa>0&&c<0)voltageBase=(-2*c)/(bb+Math.sqrt(bb*bb-4*aa*c))/rad
       if(finite(dc))busBase=Math.max(0,(dc-top.cu)/top.T/rad)
       if(modern){
         function crossing(test){
           if(test(0))return 0
           let hi=maxRpm
           while(hi<300000&&!test(hi*rad))hi=Math.min(300000,hi*2)
           if(!test(hi*rad))return null
           let lo=0
           for(let n=0;n<44;n++){
             const mid=(lo+hi)/2
             if(test(mid*rad))hi=mid;else lo=mid
           }
           return lo
         }
         voltageBase=crossing(w=>voltage(top,w)>available)
         if(finite(dc))busBase=crossing(w=>top.T*w+joule(top,w)>dc)
       }
     }
     // For each requested fraction of the local maximum Te, solve
     // Te(d,q)=target and minimise current on the feasible contour.
     // Newton uses the same reciprocal differential Jacobian as ipm.point.
     function partial(fraction){
       const target=top.T*fraction
       let result=null
       function cost(o){
         if(!o||o.m.T<target)return Infinity
         const {d}=o.m
         let lo=0,hi=o.m.q,m=o.m
         let q=hi*target/o.m.T
         for(let k=0;k<22&&Math.abs(m.T-target)>1e-7*target;k++){
           const t=magnetic(d,q)
           if(t.error){lo=q;q=(lo+hi)/2;continue}
           m=t
           if(t.T<target)lo=q
           else hi=q
           const step=t.slope>0?q+(target-t.T)/t.slope:NaN
           q=step>lo&&step<hi?step:(lo+hi)/2
         }
         if(Math.abs(m.T-target)>1e-5*target||limits(m,w))return Infinity
         if(!result||m.current<result.current)result=m
         return m.current
       }
       const scan=[...boundary,anchor].filter(Boolean).sort((l,r)=>l.m.d-r.m.d)
       let index=-1,least=Infinity
       for(let i=0;i<scan.length;i++){
         const v=cost(scan[i])
         if(v<least){index=i;least=v}
       }
       if(index>=0){
         const center=scan[index].m.d
         function end(edge){
           if(edge===center||finite(cost(cap(edge))))return edge
           let a=center,b=edge
           for(let k=0;k<18;k++){
             const d=(a+b)/2
             if(finite(cost(cap(d))))a=d
             else b=d
           }
           return a
         }
         // Narrow feasible intervals often terminate on the voltage
         // ellipse. Refine both boundaries before polishing the minimum.
         const left=end(index?scan[index-1].m.d:0),right=end(scan[index+1]?.m.d??I)
         if(right>left)refine(left,right,d=>cost(cap(d)),17)
       }
       if(!result)return {ok:false,fraction,rpm,hz,mode:'infeasible'}
       return point(result,rpm,voltage(result,w)>=available*(1-1e-4)?'weakening':'minCurrent',fraction)
     }
     const cells=[]
     for(let i=1;i<loads;i++)cells.push(partial(i/loads))
     const peak=point(top,rpm,mode,1)
     if(options.annular&&peak.ok){peak.limitMesh=options.meshGuard&&peak.meshV2>peak.meshV3?2:level;peak.lineSpread=Math.abs(peak.meshV3-peak.meshV2)}
     if(hf){
       Object.assign(peak,reserveD,{circleIq:edge?.q??null,circleTe:edge?.T??null,
         circleMargin:edge?available-voltage(edge,w):null})
       if(mode==='weakening'&&edge){
         const minus=circle(-.01),plus=circle(.01)
         if(options.precision){
           const low=circle(0,.99*available),high=circle(0,1.01*available)
           peak.lowVTe=low?.T??null;peak.highVTe=high?.T??null
           peak.dTdV=low&&high?(high.T-low.T)/(.02*available):null
           peak.voltageSensitive=!low||!high||Math.max(Math.abs(low.T/edge.T-1),Math.abs(high.T/edge.T-1))>.05
         }
         peak.lowBrTe=minus?.T??null;peak.highBrTe=plus?.T??null
         peak.brSensitive=!plus||!minus||Math.max(Math.abs(plus.T/edge.T-1),Math.abs(minus.T/edge.T-1))>.05
       }
     }
     cells.push(peak)
     return {...peak,cells,...(options.controller==='contour'?{crossings}:{} )}
   }
   for(let i=0;i<points;i++){
     rows.push(speed(maxRpm*i/(points-1)))
     progress({done:i+1,total:points})
   }
   const valid=rows.filter(r=>r.ok),withPower=valid.filter(r=>positive(r.shaftPower))
   const best=(list,k)=>list.reduce((v,r)=>!v||r[k]>v[k]?r:v,null)
   const peak=best(withPower,'shaftPower'),efficient=best(valid.flatMap(r=>r.cells).filter(t=>positive(t.efficiency)),'efficiency')
   const info={voltageBase,busBase,peakPower:peak?.shaftPower??null,peakRpm:peak?.rpm??null,
     peakEfficiency:efficient?.efficiency??null,effRpm:efficient?.rpm??null,effTorque:efficient?.torque??null,
     maxSolved:valid.at(-1)?.rpm??null,valid:valid.length}
   return {ok:true,...(options.graded?{meshLevel:level}:{}),rows,options,info,available,limit,...(wind?{winding:wind}:{}),conductor:steelLimit,
     phaseLimit:x.phaseLimit??null,busLimit:x.busLimit??null,speedLimit:x.speedLimit??null,hzLimit:x.hzLimit??null,
     model:fieldMap?'ipm-fem-map':'ipm-circuit',fieldMap,lossSource:cfg?.settings.source??null,lossType:!cfg?'partial':cfg.settings.lossTable?'table':'coefficients',
     synthetic:!x.material,bhLimit:circuit.bMax,driveEfficiency:drive,designRpm:x.rpm}
 }
 const columns=[
   ['rpm','rpm'],['fraction','Te_fraction'],['mode','control'],['status','loss_status'],
   ['hz','Hz'],['torque','Te_Nm'],['shaftTorque','Tshaft_Nm'],['id','Id_peak_A'],['iq','Iq_peak_A'],
   ['angle','advance_deg'],['current','phase_rms_A'],['voltage','line_rms_V'],['margin','line_margin_V'],
   ['busCurrent','dc_avg_A'],['psiD','psiD_Wb'],['psiQ','psiQ_Wb'],['toothB','tooth_T'],['yokeB','yoke_T'],
   ['converted','converted_W'],['shaftPower','shaft_W'],['motorPower','motor_input_W'],['busPower','dc_input_W'],
   ['copper','copper_W'],['iron','stator_iron_W'],['mechanical','mechanical_W'],['other','other_W'],
   ['motorLoss','motor_loss_W'],['driveLoss','drive_W'],['efficiency','motor_efficiency'],['systemEfficiency','system_efficiency']]
 function csv(r){
   if(!r?.ok)return ''
   const header=['model','feasible','loss_mode','loss_type','synthetic_BH','bus_V','max_line_rms_V','max_phase_rms_A',
     'max_dc_A','shaft_limit_rpm','max_Hz','drive_efficiency','scan_end_rpm','voltage_reserve_pct','d_axis_divisions',...columns.map(c=>c[1])]
   const extra=r.fieldMap?[r.fieldMap.level,r.fieldMap.stackingFactor,r.fieldMap.radii,r.fieldMap.angles,r.fieldMap.positions,r.fieldMap.b2?'fem-spatial-rms':'circuit']:[]
   if(extra.length)header.push('FE_level','FE_stacking_factor','FE_radii','FE_angles','FE_positions','loss_flux_model')
   const losses=r.winding?['dcCopper','acCopper','seriesAC','dragAC','skin','proximity','circulating','phaseR',...(r.options.rotorField?['rotorIron','magnetLoss','fundamentalV','harmonicV',...(r.options.spectral?['ironHysteresis','ironClassical','ironExcess','minorClassical','highClassical','outsideTable']:[])]:[])]:[]
   if(r.winding)header.push('PM_offset_mWb','winding_model','turn_mm','columns','radial_rows','coupling','control_search',...losses.map(v=>v+(v==='outsideTable'?'':v==='phaseR'?'_ohm':v.endsWith('V')?'_V':'_W')))
   const audit=r.options.highFrequency?['openHz','incrementHz','penetration','unshielded','axisPsiD','axisMargin','circleIq','circleTe','circleMargin','lowBrTe','highBrTe','brSensitive']:[]
   if(audit.length)header.push('open_Hz','increment_Hz','penetration_ratio','unshielded_W','minus_I_psiD_Wb','minus_I_margin_V','circle_Iq_peak_A','circle_Te_Nm','circle_margin_V','minus_1pct_Br_Te_Nm','plus_1pct_Br_Te_Nm','Br_sensitive')
   if(r.options.precision){
     header.push('minus_1pct_V_Te_Nm','plus_1pct_V_Te_Nm','dTe_dV_Nm_per_line_V','V_sensitive')
     audit.push('lowVTe','highVTe','dTdV','voltageSensitive')
   }
   if(r.options.graded){
     header.push('mesh_L1_line_V','mesh_L2_line_V','mesh_L3_line_V','mesh_L1_Te_Nm','mesh_L2_Te_Nm','mesh_L3_Te_Nm','mesh_limit_margin_V','mesh_over','dual_voltage_limit')
     audit.push('meshV1','meshV2','meshV3','meshT1','meshT2','meshT3','meshMargin','meshOver')
   }
   const lines=[header.join(',')]
   for(const row of r.rows)for(const c of row.ok?row.cells:[row]){
     const values=columns.map(([k])=>typeof c[k]==='string'||finite(c[k])?c[k]:'')
     lines.push([r.model,c.ok?1:0,r.options.lossMode,r.lossType,r.synthetic?1:0,r.options.bus,r.available,
       r.limit,r.busLimit,r.speedLimit,r.hzLimit,r.driveEfficiency,r.options.maxRpm,r.options.reserve,r.options.resolution,...values,...extra,...(r.winding?[r.options.fluxOffset??0,r.winding.mode,r.winding.mlt,r.winding.columns,r.winding.lanes,r.winding.coupling,r.options.controller??'classic',...losses.map(k=>c[k]??'')]:[]),...audit.map(k=>c[k]??''),...(r.options.graded?[Number(!!r.options.meshGuard)]:[])].join(','))
   }
   return lines.join('\r\n')
 }
 // A polar map covers the motoring quadrant including both axes. Its
 // identity only includes parameters used by the field solve; changing
 // the bus voltage or reserve does not invalidate a magnetic solution.
 function identity(x,a,limit){
   const g=a.g,keys=['structure','rotor','od','bore','gap','slotDepth','slotWidth','opening','magnet','arc','back',
     'yoke','shaft','hollow','Q','poles','bridge','web','vAngle','slotShape','slotBottom','wedge','stack',
     'barrierInner','barrierOuter','barrierShift','barrierAngle','barrierRadius','layerGap']
   return {geometry:Object.fromEntries(keys.map(k=>[k,g[k]??0])),turns:a.turns,branch:a.branch,pitch:a.pitch,
     series:a.series,end:a.inductances.end,br:x.br,muR:x.material?.muR??1.05,bh:x.material?.bh??'synthetic-0.23',limit}
 }
 function planMap({x,a,options={}}={}){
   if(!x||!['flat','vee'].includes(a?.g?.structure)||a.control!=='foc'||!positive(a.inductances?.end))return null
   const {phaseLimit,radii=4,angles=10,positions=4}={...defaults(x,a),...options}
   const limit=min(phaseLimit,x.phaseLimit,conductor(x,a))
   if(!positive(limit)||!positive(phaseLimit)||![3,4,6].includes(radii)||![7,10,13].includes(angles)||![4,8,12].includes(positions))return null
   const stackingFactor=options.stackingFactor??.95
   if(!finite(stackingFactor)||stackingFactor<.9||stackingFactor>1||options.fieldLoss!=null&&typeof options.fieldLoss!=='boolean')return null
   const plan={format:'IPM-FEM-0.23',identity:identity(x,a,limit),level:2,stackingFactor,radii,angles,positions}
   if(options.precision!=null&&(typeof options.precision!=='boolean'||options.precision&&!options.adaptive))return null
   if(options.graded!=null&&(typeof options.graded!=='boolean'||options.graded&&!options.precision))return null
   if(options.annular!=null&&(typeof options.annular!=='boolean'||options.annular&&!options.graded))return null
   if(options.annular)plan.annular=true
   if(options.graded)plan.graded=true
   if(options.punch&&!options.precision)return null
   if(options.precision){
     const P=root.PMIPMPunch||require('./pm-ipm-punch')
     const punch=P.plan(a.g,options.punch??P.defaults)
     if(!punch)return null
     Object.assign(plan,{precision:true,punch})
   }
   if(options.adaptive!=null&&(typeof options.adaptive!=='boolean'||options.adaptive&&!options.highFrequency))return null
   if(options.highFrequency!=null&&(typeof options.highFrequency!=='boolean'||options.highFrequency&&!options.timeDomain))return null
   if(options.timeDomain!=null&&(typeof options.timeDomain!=='boolean'||options.timeDomain&&!options.spectral))return null
   if(options.spectral&&(!options.rotorField||!publicSheet(x)))return null
   if(options.slotField!=null&&typeof options.slotField!=='boolean'||options.slotField&&!options.fieldLoss)return null
   if(options.rotorField&&(!options.slotField||positions<8||2*a.g.Q/a.g.poles>=positions*3))return null
   if(!options.fieldLoss)return plan
   const steel=root.PMIPMSteel||(typeof require!=='undefined'&&require('./pm-ipm-steel'))
   const steelMode=x.material?.bh&&steel?.prepare(x.material.bh,'extended').ok?'extended':'linear'
   if(options.slotField){
     const liner=x.liner??0,divider=x.sep??.15
     if(![liner,divider].every(v=>finite(v)&&v>=0))return null
     if(options.highFrequency)return {...plan,...(options.adaptive?{adaptive:true,sliding:true,localIron:true}:{}),format:plan.annular?'IPM-FEM-0.33':plan.graded?'IPM-FEM-0.32':plan.precision?'IPM-FEM-0.31':options.adaptive?'IPM-FEM-0.30':'IPM-FEM-0.29',steelMode:'approach',liner,divider,sideBySide:true,
       poleStudy:true,timeDomain:true,virtualGap:true,highFrequency:true,knots:{radial:.4,angle:.55}}
     if(options.timeDomain)return {...plan,format:'IPM-FEM-0.28',steelMode:'approach',liner,divider,sideBySide:true,
       poleStudy:true,timeDomain:true,knots:{radial:.4,angle:.55}}
     if(options.spectral)return {...plan,format:'IPM-FEM-0.27',steelMode,liner,divider,sideBySide:true,
       knots:{radial:.4,angle:.55}}
     return {...plan,format:options.rotorField?'IPM-FEM-0.26':'IPM-FEM-0.25',steelMode,liner,divider}
   }
   return {...plan,format:'IPM-FEM-0.24',steelMode}
 }
 // Concentrate knots near large negative Id without a singular endpoint.
 // Coordinates, first and mixed derivatives share this transform.
 const stretch=(z,a)=>z*(1+a*(1-z))
 const jac=(z,a)=>1+a*(1-2*z)
 const inverse=(z,a)=>2*z/(1+a+Math.sqrt(Math.max(0,(1+a)**2-4*a*z)))
 function sample(input,progress=()=>{}){
   const plan=planMap(input)
   if(!plan)return fail('options')
   const F=root.PMIPMField||(typeof require==='function'&&require('./pm-ipm-field.js'))
   if(!F)return fail('worker')
   const {x,a}=input,{radii,angles,positions,level,stackingFactor}=plan
   const peak=plan.identity.limit*s2,total=1+radii*angles
   // Each row is [psiD, psiQ, Ldd, Ldq, Lqd, Lqq] in SI units.
   const values=Array.from({length:total},()=>[0,0,0,0,0,0])
   const b2=plan.steelMode?Array.from({length:total},()=>[0,0,0,0]):null
   const timeDomain=!!plan.timeDomain,spectral=timeDomain||plan.format==='IPM-FEM-0.27'
   const rotating=spectral||plan.format==='IPM-FEM-0.26',slots=rotating||plan.format==='IPM-FEM-0.25'
   const rotor=rotating?(root.PMIPMRotorLoss||require('./pm-ipm-rotor-loss')):null
   const ripple=rotating?Array.from({length:total},()=>[0,0,0]):null
   const traces=rotating?Array.from({length:total},()=>[]):null
   const vector=spectral?(root.PMIPMSpectrum||require('./pm-ipm-spectrum')):null
   const pm=timeDomain?Array.from({length:total},()=>[0,0,0,0,0]):null
   const histories=vector?Array.from({length:total},()=>[]):null
   let lastRotor
   const local=slots?(root.PMIPMLocal||require('./pm-ipm-local')):null
   const slotEnergy=slots?Array.from({length:total},()=>[0,0,0]):null
   const slotBend=plan.highFrequency?Array.from({length:total},()=>[0,0,0]):null
   let mesh,study,span=0,maxResidual=0,maxIron=0,done=0,previous,prior
   for(let j=0;j<positions+(slots?1:0);j++){
     const data=slots?[]:null,frame=rotating?[]:null
     const m=F.setup({x,a,annular:plan.annular,graded:plan.graded,punch:plan.punch,level,stackingFactor,harmonics:false,sliding:plan.sliding,localIron:plan.localIron,virtualGap:plan.virtualGap,steelMode:plan.steelMode,resolveGap:!!b2,layers:slots,localProbe:slots,rotorProbe:rotating,spectral,poleStudy:timeDomain,ironRule7:timeDomain,sideBySide:spectral,divider:plan.divider},span*j/positions)
     if(!m.ok)return fail(m.error)
     span=m.span
     if(plan.graded){
       const a=m.meshInfo
       mesh={unknowns:a.unknowns,gap:a.gapMesh.steps,layers:a.gapMesh.layers,minJ:Math.min(mesh?.minJ??1,a.minJacobianRatio)}
     }
     for(let i=0;i<total;i++){
       const r=i?Math.ceil(i/angles):0
       const k=!i?0:r%2?(i-1)%angles:angles-1-(i-1)%angles
       const alpha=spectral?pi*.5*stretch(k/(angles-1),plan.knots.angle):pi*k/(2*(angles-1)),radius=spectral?peak*stretch(r/radii,plan.knots.radial):peak*r/radii
       const z=m.state(-radius*Math.sin(alpha),k===angles-1?0:radius*Math.cos(alpha),true,false)
       if(!z.ok)return fail(z.error)
       const loc=i?1+(r-1)*angles+k:0
       const row=values[loc]
       if(histories&&j<positions)histories[loc].push(z.spectralTrace)
       if(rotating){
         frame[loc]=z.rotorTrace
         if(j){
           const diff=rotor.rate(lastRotor[loc],frame[loc],span*a.g.poles/2/positions,2*a.g.Q/a.g.poles)
           for(let l=0;l<2;l++)ripple[loc][l]+=diff[l]/positions
         }
         if(j<positions)traces[loc].push([z.psiD,z.psiQ])
       }
       if(slots){
         data[loc]=z.copperField
         if(j){
           const d=local.energy(previous[loc],data[loc],previous[0],data[0],span*a.g.poles/2/positions)
           if(j>=2&&slotBend){
             const v=local.bend(prior[loc],previous[loc],data[loc],prior[0],previous[0],data[0],span*a.g.poles/2/positions)
             for(let l=0;l<3;l++)slotBend[loc][l]+=v[l]/(positions-1)
           }
           for(let l=0;l<3;l++)slotEnergy[loc][l]+=d[l]/positions
         }
       }
       maxResidual=Math.max(maxResidual,z.residual)
       progress({phase:'field',done:++done,total:total*(positions+(slots?1:0))})
       if(j===positions)continue
       if(pm){
         const a=z.pole
         if(!a||a.dPsiD==null)return fail('material')
         const data=[a.dPsiD,a.dPsiQ,a.meanB,a.negativeArea,a.bridgeRatio??0]
         for(let k=0;k<data.length;k++)pm[loc][k]+=data[k]/positions
       }
       if(b2){
         const {tooth,shoulder,yoke,back,bridge}=z.regions
         const totalArea=tooth.area+shoulder.area
         const toothB2=(tooth.meanSquareT*tooth.area+shoulder.meanSquareT*shoulder.area)/totalArea
         // B^2 averaged over the steel cross-section and the synchronous scan.
         // Peak-equivalent AC in stator; RMS in synchronous rotor coordinates.
         for(const [j,v] of [2*toothB2,2*yoke.meanSquareT,back.meanSquareT,bridge.meanSquareT].entries())
           b2[loc][j]+=v/(positions*stackingFactor**2)
       }
       for(const [index,v] of [z.psiD,z.psiQ,z.Ldd,z.Ldq,z.Lqd,z.Lqq].entries())row[index]+=v/positions
       maxIron=Math.max(maxIron,z.extrapolatedFraction)
     }
     if(slotBend)prior=previous
     previous=data;lastRotor=frame
   }
   if(rotating)traces.forEach((t,i)=>ripple[i][2]=rotor.voltageMoment(t,span*a.g.poles/2))
   const spectrum=histories?.map(rows=>vector.moments(rows,span,a.g.poles,timeDomain,!!plan.adaptive,!!plan.precision))
   let edge,axis
   if(plan.adaptive){
     const E=root.PMIPMEdge||require('./pm-ipm-edge')
     const r=E.refine({...plan,span,values},angle=>F.setup({x,a,annular:plan.annular,graded:plan.graded,punch:plan.punch,level,stackingFactor,harmonics:false,sliding:true,localIron:true,virtualGap:true,steelMode:plan.steelMode,resolveGap:true,layers:true,poleStudy:true,ironRule7:true,sideBySide:true,divider:plan.divider},angle),progress)
     if(!r.ok)return r
     if(plan.precision){
       const z=(plan.graded?E.sweep:E.axis)({...plan,span,values},(angle,lev=3)=>F.setup({x,a,annular:plan.annular,graded:plan.graded,punch:plan.punch,level:lev,stackingFactor,harmonics:false,sliding:true,localIron:true,virtualGap:true,steelMode:plan.steelMode,resolveGap:true,layers:true,poleStudy:true,ironRule7:true,sideBySide:true,divider:plan.divider},angle),progress)
       if(!z.ok)return z
       axis=z.axis;study=z.study;maxResidual=Math.max(maxResidual,z.residual);maxIron=Math.max(maxIron,z.maxIron)
     }
     edge=r.edge;maxResidual=Math.max(maxResidual,r.maxResidual)
   }
   return {ok:true,map:{...plan,...(study?{study,mesh}:{}),...(axis?{axis}:{}),...(edge?{edge}:{}),span,...(slotBend?{slotBend}:{}),...(pm?{pm}:{}),...(spectrum?{spectrum}:{}),...(rotating?{ripple}:{}),values,maxResidual,maxIron,...(b2?{b2}:{}),...(slots?{slotEnergy}:{})}}
 }
 // Map reuse is strict. The phase ceiling is part of the identity because
 // the current grid changes its physical radii with the ceiling.
 function matchesPlan(map,input){
   const plan=planMap(input)
   function equal(a,b){
     if(typeof a==='number')return finite(b)&&Math.abs(a-b)<=1e-11*Math.max(1e-8,Math.abs(a))
     if(!a||typeof a!=='object')return a===b
     return !!b&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&
       Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>equal(a[k],b[k]))
   }
   return !!map&&!!plan&&map.annular===plan.annular&&Object.keys(plan).every(k=>equal(plan[k],map[k]))&&
     (plan.steelMode?Array.isArray(map.b2)&&map.b2.length===1+plan.radii*plan.angles&&map.b2.every(row=>
       Array.isArray(row)&&row.length===4&&row.every(v=>finite(v)&&v>=0&&v<100)):map.b2===undefined)&&
     (plan.timeDomain?Array.isArray(map.pm)&&map.pm.length===map.values?.length&&map.pm.every(r=>Array.isArray(r)&&r.length===5&&r.every(v=>finite(v)&&Math.abs(v)<1e4)&&r[3]>=0&&r[3]<=1&&r[4]>=0):map.pm===undefined)&&
     (plan.timeDomain||plan.format==='IPM-FEM-0.27'?Array.isArray(map.spectrum)&&map.spectrum.length===map.values?.length&&map.spectrum.every(v=>Array.isArray(v)&&(plan.precision?(root.PMIPMSpectrum||require('./pm-ipm-spectrum')).valid(v,map.spectrum[0]):v.length===(plan.adaptive?18:15))&&v.every(n=>finite(n)&&n>=0&&n<1e10)&&
       [0,5,10].every(i=>v[i+3]<=v[i+1]+1e-8&&v[i+4]<=v[i+1]+1e-8)):map.spectrum===undefined)&&
     (plan.highFrequency?Array.isArray(map.slotBend)&&map.slotBend.length===map.values?.length&&map.slotBend.every((v,i)=>
        Array.isArray(v)&&v.length===3&&v.every(n=>finite(n)&&Math.abs(n)<1e6)&&v[0]>=0&&v[1]>=0&&v[2]**2<=v[0]*v[1]+1e-10&&(i>0||v[1]===0&&v[2]===0)):map.slotBend===undefined)&&
     (['IPM-FEM-0.33','IPM-FEM-0.32','IPM-FEM-0.31','IPM-FEM-0.30','IPM-FEM-0.29','IPM-FEM-0.26','IPM-FEM-0.27','IPM-FEM-0.28'].includes(plan.format)?Array.isArray(map.ripple)&&map.ripple.length===map.values?.length&&map.ripple.every(v=>Array.isArray(v)&&v.length===3&&v.every(n=>finite(n)&&n>=0&&n<1)):map.ripple===undefined)&&
     (['IPM-FEM-0.33','IPM-FEM-0.32','IPM-FEM-0.31','IPM-FEM-0.30','IPM-FEM-0.29','IPM-FEM-0.28','IPM-FEM-0.27','IPM-FEM-0.26','IPM-FEM-0.25'].includes(plan.format)?Array.isArray(map.slotEnergy)&&map.slotEnergy.length===map.values?.length&&map.slotEnergy.every((v,i)=>
        Array.isArray(v)&&v.length===3&&v.every(n=>finite(n)&&Math.abs(n)<100)&&v[0]>=0&&v[1]>=0&&
        v[2]**2<=v[0]*v[1]+1e-13&&(i>0||v[1]===0&&v[2]===0)):map.slotEnergy===undefined)&&
     positive(map.span)&&map.span<=2*pi&&finite(map.maxResidual)&&map.maxResidual>=0&&map.maxResidual<=1e-6&&
     finite(map.maxIron)&&map.maxIron>=0&&map.maxIron<=1&&Array.isArray(map.values)&&
     map.values.length===1+plan.radii*plan.angles&&map.values.every(r=>
       Array.isArray(r)&&r.length===6&&r.every(v=>finite(v)&&Math.abs(v)<1e6)&&
       r[2]>0&&r[5]>0&&Math.abs(r[3]-r[4])<=1e-6*Math.sqrt(r[2]*r[5])&&r[2]*r[5]>r[3]*r[4])&&
     (plan.precision?(root.PMIPMEdge||require('./pm-ipm-edge')).axisValid(map.axis):map.axis==null&&map.precision==null&&map.punch==null)&&
     (plan.graded?(root.PMIPMEdge||require('./pm-ipm-edge')).sweepValid(map):map.graded==null&&map.study==null)&&
     (plan.adaptive?(root.PMIPMEdge||require('./pm-ipm-edge')).valid(map):map.adaptive==null&&map.edge==null)
 }
 // Tensor Hermite interpolation in current amplitude and advance.
 // The differential inductance matrix gives both first derivatives at
 // each FE knot. Estimate only the mixed polar partial, symmetrising
 // finite differences in the two directions. Slopes below are scaled
 // to the corresponding unit cell so they can be passed directly to H.
 function interpolator(map,compact=false,level=3){
   const nr=map.radii,na=map.angles-1,dr=map.identity.limit*s2/nr,da=pi/(2*na)
   const ar=map.knots?.radial??0,aa=map.knots?.angle??0
   const radAt=i=>nr*stretch(i/nr,ar),drAt=i=>dr*jac(i/nr,ar),daAt=j=>da*jac(j/na,aa)
   const grid=Array.from({length:nr+1},(_,i)=>Array.from({length:na+1},(_,j)=>{
     const v=map.values[i?1+(i-1)*(na+1)+j:0],theta=aa?Math.PI*.5*stretch(j/na,aa):j*da,s=Math.sin(theta),c=Math.cos(theta)
     // The symmetric rotor has zero mean q linkage under pure d current.
     // Suppress the tiny odd numerical residue on that symmetry line.
     const pureD=!i||j===na
     return [0,1].map(k=>{
       const d=pureD&&k===1?0:v[2+2*k],q=pureD&&k===0?0:v[3+2*k]
       const dTheta=(-c*d-s*q)*drAt(i)*daAt(j)
       return [pureD&&k===1?0:v[k],(-s*d+c*q)*drAt(i),radAt(i)*dr/drAt(i)*dTheta,dTheta]
     })
   }))
   function derivative(f,i,last){
     return i===0?(-3*f(0)+4*f(1)-f(2))/2:i===last?(3*f(i)-4*f(i-1)+f(i-2))/2:(f(i+1)-f(i-1))/2
   }
   for(let i=1;i<=nr;i++)for(let j=0;j<=na;j++)for(let k=0;k<2;k++){
     const a=derivative(p=>grid[p][j][k][2],i,nr)
     const b=derivative(p=>grid[i][p][k][1],j,na)
     grid[i][j][k][3]=!k&&j===na?0:(a+b)/2
   }
   const H=(a,b,c,d,t)=>a+t*(c+t*(3*(b-a)-2*c-d+t*(2*(a-b)+c+d)))
   const G=(a,b,c,d,t)=>c+t*(2*(3*(b-a)-2*c-d)+3*t*(2*(a-b)+c+d))
   const axis=map.graded?(root.PMIPMEdge||require('./pm-ipm-edge')).surface(map,level):map.precision?(root.PMIPMEdge||require('./pm-ipm-edge')).correction(map):null
   const correct=map.adaptive?(root.PMIPMEdge||require('./pm-ipm-edge')).evaluator(map):null
   return (d,q)=>{
     const r=Math.hypot(d,q),radius=Math.min(1,r/(nr*dr)),angle=Math.atan2(d,q)
     const u=ar?Math.min(nr,nr*inverse(radius,ar)):Math.min(nr,r/dr),v=aa?Math.min(na,na*inverse(angle*2/pi,aa)):Math.min(na,angle/da)
     if(d<0||q<0||r>dr*nr*(1+1e-10))return null
     const i=Math.min(nr-1,Math.floor(u)),j=Math.min(na-1,Math.floor(v)),x=u-i,y=v-j
     function component(k){
       const a=grid[i][j][k],b=grid[i][j+1][k],c=grid[i+1][j][k],e=grid[i+1][j+1][k]
       const l=H(a[0],b[0],a[2],b[2],y),h=H(c[0],e[0],c[2],e[2],y)
       const m=H(a[1],b[1],a[3],b[3],y),n=H(c[1],e[1],c[3],e[3],y)
       const value=H(l,h,m,n,x)
       const fr=G(l,h,m,n,x)/drAt(u)
       const fa=H(G(a[0],b[0],a[2],b[2],y),G(c[0],e[0],c[2],e[2],y),
         G(a[1],b[1],a[3],b[3],y),G(c[1],e[1],c[3],e[3],y),x)/daAt(v)
       const slope=r>dr*1e-10?fr*q/r-fa*d/(r*r):k?map.values[0][5]:0
       return correct?[value,slope,h,G(c[0],e[0],c[2],e[2],y)/daAt(v)]:[value,slope]
     }
     const pair=[component(0),component(1)]
     if(correct&&i===nr-1&&r>0)correct(j+1,angle,x,q/(r*drAt(u)),-d/(r*r),pair)
     if(axis)axis(d,q,pair)
     const [[psiD,Ldq],[yq,Lqq]]=pair
     let ironB
     if(map.b2){
       const at=(s,h)=>map.b2[s?1+(s-1)*(na+1)+h:0]
       const A=at(i,j),B=at(i,j+1),C=at(i+1,j),D=at(i+1,j+1)
       ironB=A.map((v,k)=>Math.sqrt(Math.max(0,(1-x)*((1-y)*v+y*B[k])+x*((1-y)*C[k]+y*D[k]))))
     }
     let localB
     if(map.slotEnergy){
       // Interpolate the Gram matrix after normalising the incremental field
       // by current. Restore I, I² afterwards so dR stays bounded at zero.
       const energy=(s,h)=>{
         const k=s||1,b=map.slotEnergy[1+(k-1)*(na+1)+h],scale=ar?radius*nr/radAt(k):u/k
         const row=t=>[t[0],t[1]*scale*scale,t[2]*scale]
         const e=row(b)
         if(map.slotBend)e.push(...row(map.slotBend[1+(k-1)*(na+1)+h]))
         return e
       }
       const A=energy(i,j),B=energy(i,j+1),C=energy(i+1,j),D=energy(i+1,j+1)
       localB=A.map((v,k)=>(1-x)*((1-y)*v+y*B[k])+x*((1-y)*C[k]+y*D[k]))
     }
     let rotorB
     if(map.ripple){
       const at=(s,h)=>map.ripple[s?1+(s-1)*(na+1)+h:0]
       const A=at(i,j),B=at(i,j+1),C=at(i+1,j),D=at(i+1,j+1)
       rotorB=A.map((v,k)=>(1-x)*((1-y)*v+y*B[k])+x*((1-y)*C[k]+y*D[k]))
       if(map.spectrum&&!compact){
         const val=(r,t)=>map.spectrum[r?1+(r-1)*(na+1)+t:0]
         const a=val(i,j),b=val(i,j+1),c=val(i+1,j),e=val(i+1,j+1)
         for(let k=0;k<a.length;k++)rotorB.push((1-x)*((1-y)*a[k]+y*b[k])+x*((1-y)*c[k]+y*e[k]))
       }
     }
     let pm
     if(map.pm){
       const at=(r,t)=>map.pm[r?1+(r-1)*(na+1)+t:0]
       const a=at(i,j),b=at(i,j+1),c=at(i+1,j),e=at(i+1,j+1)
       pm=a.map((v,k)=>(1-x)*((1-y)*v+y*b[k])+x*((1-y)*c[k]+y*e[k]))
     }
     return {...(pm?{pm}:{}),psiD,psiQ:q?yq:0,Ldq,Lqq,...(rotorB?{rotorB}:{}),...(ironB?{ironB}:{}),...(localB?{localB}:{})}
   }
 }
 const api={defaults,publicSheet,solve,csv,planMap,sample,matchesPlan,interpolator}
 root.PMIPMSpeed=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
