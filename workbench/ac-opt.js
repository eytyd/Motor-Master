// SPDX-License-Identifier: GPL-3.0-only
// Finite-element evaluation of shape alternatives at one common
// operating point. A passing design must meet all hard constraints.
(function(root){
 'use strict'
 const F=root.MMACFEM||require('./ac-fem'),D=root.MMACDesign||require('./ac-design')
 const fail=(error,more)=>({ok:false,error,...more})
 const valid=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b
 const round=x=>Math.round(x*100)/100
 // Minimum ligament in the polygonal section. Check the radial ends,
 // the shaft, repeated poles, centre posts and each adjacent pair.
 function clearance(g){
   const R=g.bore/2-g.gap,rs=g.shaft/2
   const part=b=>D.barrierParts(g,b,.35)[0]
   const edge=(p,a,b)=>{
     const x=b[0]-a[0],y=b[1]-a[1]
     const h=Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)))
     return Math.hypot(a[0]+x*h-p[0],a[1]+y*h-p[1])
   }
   let gap=g.post||Infinity,older=null
   for(const b of g.barriers){
     const poly=part(b)
     for(let j=0;j<poly.length;j++){
       const a=poly[j],c=poly[(j+1)%poly.length]
       gap=Math.min(gap,R-Math.hypot(...a),edge([0,0],a,c)-rs,2*a[1])
       if(older)for(let q=0;q<older.length;q++)
         gap=Math.min(gap,edge(older[q],a,c),edge(a,older[q],older[(q+1)%older.length]))
     }
     older=poly
   }
   return gap
 }
 // One local step. Alternate tip offsets and changes to the base and
 // arms. Geometric clearance is measured again after manufacturing roundoff.
 function mutate(x,step,n){
   const mode=n%8,side=mode%2?-1:1
   const barriers=x.barriers.map((b,i)=>{
     const t=side*step,alt=t*(i%2?-1:1),d=b.diameter,w=b.web
     let diameter=d,web=w,inner=b.inner,outer=b.outer
     if(mode<2){
       inner*=1+.13*t;outer*=1+.1*t
       diameter-=.13*t*b.inner;web-=.1*t*b.outer
     }else if(mode<4){
       web+=.42*alt*b.outer
     }else if(mode<6){
       diameter+=.43*t*b.inner
       outer*=1-.09*t
     }else{
       web+=.44*t*b.outer;inner*=1+.09*alt
     }
     return {...b,diameter:round(diameter),web:round(web),inner:round(inner),outer:round(outer)}
   })
   return {...x,barriers}
 }
 const compare=(a,b)=>a.violation-b.violation||b.score-a.score||a.id-b.id
 const dominates=(a,b)=>a.torque>=b.torque&&a.ripple<=b.ripple&&a.voltage<=b.voltage&&
   (a.torque>b.torque||a.ripple<b.ripple||a.voltage<b.voltage)
 function pareto(list){
   const pool=list.filter(r=>r.accepted)
   return pool.filter(r=>!pool.some(s=>dominates(s,r))).map(r=>r.id)
 }
 function solve(input,progress){
   if(!input||typeof input!=='object')return fail('input')
   let {x,a,options:o={}}=input
   if(!o||x?.structure!=='synrm')return fail('geometry')
   if(!a){
     const seed=D.prepare(x)
     if(!seed.ok)return seed
     x=seed.x;a=seed.a
   }
   const {g,c}=a
   if(!c||!g||g.structure!==x.structure)return fail('geometry')
   for(const k of Object.keys(g))if(Number.isFinite(g[k])&&x[k]!=null&&x[k]!==g[k]&&k!=='bridge')return fail('geometry')
   if(x.barriers&&(!Array.isArray(x.barriers)||g.barriers?.length!==x.barriers.length||
     x.barriers.some((b,i)=>['diameter','inner','outer','bridge','web'].some(k=>b?.[k]!==g.barriers[i]?.[k]))))return fail('geometry')
   const rebuilt=D.prepare({...x,...g})
   if(!rebuilt.ok||['R','area','friction','Lend','D','L','ns','p','kw','N','sy'].some(k=>c[k]!==rebuilt.a.c[k]))return fail('geometry')
   const base=rebuilt.x,profiles=o.profiles??[0,1,2]
   const budget=o.budget??7,level=o.level??1,samples=Math.max(12,o.samples??12)
   const current=o.current??a.t?.activeCurrent??Math.min(x.limit,7*c.area)
   const angle=o.angle??a.t?.angle??50,hz=o.hz??x.hz
   const minIron=o.minIron??.35,maxRipple=o.maxRipple??null,weight=o.rippleWeight??.35
   const allowPost=o.allowPost??true,check=Boolean(o.check)
   if(!Number.isInteger(budget)||!valid(budget,4,24)||!Number.isInteger(samples)||samples>48||
      ![1,2,3].includes(level)||!Array.isArray(profiles)||!profiles.length||profiles.length>3||
      !profiles.every(v=>[0,1,2].includes(v))||new Set(profiles).size!==profiles.length||
      !valid(minIron,.15,10)||maxRipple!==null&&!valid(maxRipple,0,2000)||!valid(weight,0,1)||
      typeof allowPost!=='boolean'||o.endLeakage===false||o.linearMuR!=null||
      (o.physics!=null&&o.physics!=='resolved')||!valid(current,.001,3000)||!valid(angle,.01,89.99)||
      !valid(hz,.1,1000))return fail('options')
   const options={current,angle,hz,level,samples,check,position:o.position??0,field:o.field!==false,
     physics:'resolved',...(o.steelMode?{steelMode:o.steelMode}:{})}
   const speed=2*Math.PI*hz/c.p,drag=c.friction*(hz/x.hz)**2
   const target=(x.watts+drag)/speed
   const constraints={targetTorque:target,targetPower:x.watts,line:x.line,limit:x.limit,minIron,
     maxRipple,fillCurrent:7,airFlux:1.05,yoke:1.9,maxSpread:5}
   const history=[],rejected={},seen=new Set(),queue=[base]
   const reject=k=>{rejected[k]=(rejected[k]??0)+1}
   const shape=(x,profile,post)=>{
     const y={...x,barrierShape:profile,post}
     delete y.bend
     return y
   }
   for(const k of profiles)if(k!==g.barrierShape||!allowPost&&g.post)
     queue.push(shape(base,k,allowPost?g.post:0))
   if(allowPost)queue.push(shape(base,profiles.includes(g.barrierShape)?g.barrierShape:profiles[0],
     g.post?0:round(Math.max(minIron,.022*(g.bore/2-g.gap)))))
   const cost=samples*(check?2:1),total=cost*budget
   let completed=0
   const send=(p,done)=>{
     completed=Math.max(completed,done)
     return !progress||progress({...p,phaseName:'barrier',done:completed,total,level:p.level??level,
       trial:Math.min(budget,history.length+1)})!==false
   }
   let best=null,result=null,n=0,attempts=0
   while(history.length<budget&&attempts++<budget*15){
     if(!send({stage:'design'},cost*history.length))return fail('cancelled')
     let candidate
     if(queue.length)candidate=queue.shift()
     else{
       // Recenter at the previous FE winner and halve the step on
       // revisiting a direction. Periodically explore the untouched seed.
       const seed=n>1&&n%3&&best?best.x:base
       const source=profiles.includes(seed.barrierShape)&&(!seed.post||allowPost)?seed:
         shape(seed,profiles[n%profiles.length],allowPost?seed.post:0)
       candidate=mutate(source,1/(1+Math.floor(n/8)),n++)
     }
     const item=D.prepare(candidate)
     if(!item.ok){reject(item.error);continue}
     const {g:geometry}=item.a
     const key=JSON.stringify([geometry.barrierShape,geometry.bend,geometry.post,geometry.barriers])
     if(seen.has(key)){reject('duplicate');continue}
     seen.add(key)
     const id=history.length,ligament=clearance(geometry)
     if(id&&!(ligament>=minIron-1e-9)){reject('iron');continue}
     const z=F.solve({...item,options},p=>send(p,cost*id+p.done))
     if(!z.ok){
       if(!id||z.error==='cancelled')return z
       reject(z.error);continue
     }
     const s=z.summary,ways=[s.stressTorque,s.dqTorque],spread=100*Math.abs(ways[0]-ways[1])/Math.max(Math.abs(s.torque),1e-8)
     const t={id,x:item.x,profile:geometry.barrierShape,bend:geometry.bend??0,post:geometry.post,
       layers:geometry.layers,ligament,barrierArea:z.mesh.barrierArea,samples:s.samples,level,angle,hz,current,
       torque:s.stressTorque,dqTorque:s.dqTorque,minTorque:Math.min(...ways),spread,
       ripple:s.ripple,peakToPeak:s.peakToPeak,voltage:s.peakVoltage,meanVoltage:s.voltage,
       shaftPower:Math.min(...ways)*speed-drag,J:s.current/item.a.c.area,yoke:s.yoke,airFlux:s.airFlux,
       saliency:s.Lq>0?s.Ld/s.Lq:null,peakT:s.peakT,saturated:s.saturatedFraction,
       bridgePeakT:s.bridgePeakT??null,bridgeFraction:s.bridgeFraction??null,
       ribPeakT:s.ribPeakT??null,checks:[],violation:0}
     function limit(k,d){
       if(!(d<=1e-9)){
         if(!t.checks.includes(k))t.checks.push(k)
         t.violation+=Number.isFinite(d)?d:1e3
       }
     }
     function test(y){
       const torque=Math.min(y.stressTorque,y.dqTorque)
       limit('power',1-torque/target)
       limit('voltage',y.peakVoltage/x.line-1)
       limit('limit',y.current/x.limit-1)
       limit('current',y.current/(item.a.c.area*7)-1)
       limit('flux',Math.max(y.airFlux/1.05,y.yoke/1.9)-1)
       limit('agreement',Math.abs(y.stressTorque-y.dqTorque)/Math.max(1e-8,Math.abs(y.torque))/.05-1)
       limit('ripple',y.ripple===null?1:maxRipple===null?0:(y.ripple-maxRipple)/Math.max(1,maxRipple))
     }
     test(s)
     limit('iron',1-ligament/minIron)
     limit('profile',profiles.includes(t.profile)&&(!t.post||allowPost)?0:1)
     if(z.check){
       test(z.check.reference)
       limit('mesh',Math.max(z.check.torque??1e4,z.check.voltage??1e4)/5-1)
       t.mesh={torque:z.check.torque,voltage:z.check.voltage}
     }
     t.accepted=!t.checks.length
     const first=history[0]??t,ref=Math.max(.01,Math.abs(first.torque)),refRipple=Math.max(1,first.ripple??1)
     t.score=(1-weight)*(t.torque-first.torque)/ref+weight*((first.ripple??1e4)-(s.ripple??1e4))/refRipple
     history.push(t)
     if(!best||compare(t,best)<0){best=t;result=z}
   }
   if(!best||history.length<2)return fail('barrier-search',{rejected})
   const front=pareto(history),selected=best.id
   if(!send({stage:'complete'},total))return fail('cancelled')
   return {ok:true,accepted:best.accepted,selected,changed:selected!==0,
     options,constraints,profiles,budget,allowPost,rippleWeight:weight,history,pareto:front,
     rejected,geometry:D.prepare(best.x),result}
 }
 const api={solve,clearance,pareto}
 root.MMACOpt=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
