// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./ac-design'),F=require('./ac-fem')
const close=(a,b,tol=1e-8)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b)
const base={od:108,bore:62,stack:74,shaft:16,gap:.4,Q:12,poles:4,turns:25,slotDepth:13,slotWidth:7,opening:2.3,tip:.8}
const x={...base,structure:'cage',bars:8,barDepth:8,barWidth:4.5,barBridge:.7,barOpening:1.2}
const O=require('./ac-opt')
const rel={...base,structure:'synrm',watts:65,line:280,limit:6,hz:50,layers:2}
const options={current:3.4,angle:52,budget:4,samples:12,field:false}
if(process.argv.includes('--study')){
 const x={...rel,watts:100,line:60},settings={...options,budget:8}
 const z=O.solve({x,options:settings})
 assert.ok(z.ok&&z.accepted&&z.changed&&z.pareto.includes(z.selected))
 const base=z.history[0],winner=z.history[z.selected]
 assert.ok(winner.ripple<base.ripple&&winner.torque>base.torque)
 const rows=[]
 for(const h of [base,winner]){
   const check=F.solve({x:h.x,options:{...options,samples:24,level:1,check:true}})
   assert.ok(check.ok,check.error)
   assert.ok(check.check.torque<5)
   const points=[{level:1,count:12,stress:h.torque,ripple:h.ripple,voltage:h.voltage},
     ...[check.summary,check.check.reference].map((t,k)=>({level:k+1,count:24,stress:t.stressTorque,ripple:t.ripple,voltage:t.peakVoltage}))]
   rows.push({id:h.id,points})
 }
 console.log(JSON.stringify({x,settings,selected:z.selected,pareto:z.pareto,
   history:z.history.map(({id,profile,torque,ripple,voltage,post,checks})=>({id,profile,torque,ripple,voltage,post,checks})),
   barriers:winner.x.barriers,rows},null,2))
 process.exitCode=0
 return
}
const built=D.prepare(rel)
assert.ok(built.ok)
for(const barrierShape of [0,1,2]){
 for(const post of [0,.5]){
   const spec={...rel,barrierShape,post},s=D.prepare(spec)
   assert.ok(s.ok,s.error)
   assert.ok(O.clearance(s.a.g)>.15)
   const section=D.section(s.a.g)
   assert.equal(section.barriers.length,rel.poles*rel.layers*(post?2:1))
   const roundTrip=D.prepare({...rel,...D.freeze(s.a)})
   assert.deepEqual(roundTrip.a.g,s.a.g)
   for(const poly of section.barriers){
     const area=Math.abs(poly.reduce((v,p,j)=>v+p[0]*poly[(j+1)%poly.length][1]-p[1]*poly[(j+1)%poly.length][0],0))/2
     assert.ok(area>1&&Number.isFinite(area))
   }
 }
}
assert.equal(D.prepare({...rel,barrierShape:3}).error,'barrierShape')
for(const o of [{barrierShape:0,bend:1},{barrierShape:1,bend:25},{barrierShape:2,bend:0}])
 assert.equal(D.prepare({...rel,...o}).error,'bend')
for(const o of [{budget:3},{minIron:0},{linearMuR:500},{angle:90},{profiles:[]},{profiles:[2,2]},{allowPost:'false'}])
 assert.equal(O.solve({...built,options:{...options,...o}}).error,'options')
assert.equal(O.solve({x,options}).error,'geometry')
assert.equal(O.solve({...built,options},()=>false).error,'cancelled')
const race=[{id:0,accepted:true,torque:2,voltage:80,ripple:3},{id:1,accepted:true,torque:3,voltage:81,ripple:3},
 {id:2,accepted:true,torque:2,voltage:80,ripple:4},{id:3,accepted:false,torque:4,voltage:40,ripple:1}]
assert.deepEqual(O.pareto(race),[0,1])
const input={...built,options},seed=JSON.stringify(input),t=[]
const out=O.solve(input,p=>{t.push(p)})
assert.ok(out.ok,out.error)
assert.equal(JSON.stringify(input),seed)
assert.ok(t.every((v,j)=>v.done<=v.total&&(!j||t[j-1].done<=v.done)))
assert.equal(t.at(-1).done,t.at(-1).total)
assert.equal(out.history.length,4)
assert.deepEqual(out.history.map(r=>r.profile),[0,1,2,0])
assert.ok(out.history.every(r=>r.samples===12&&r.current===options.current&&Number.isFinite(r.ripple)))
assert.ok(out.history.at(-1).post>0)
assert.equal(out.selected,out.history[out.selected].id)
assert.deepEqual(out.pareto,O.pareto(out.history))
assert.equal(out.history[out.selected].accepted,out.accepted)
close(out.history[out.selected].torque,out.result.summary.torque)
assert.ok(out.geometry.ok&&out.result.mesh.order===2)
assert.ok(out.history.some(r=>r.accepted))
for(const h of out.history.filter(d=>d.accepted)){
 assert.ok(h.checks.length===0&&h.shaftPower>=rel.watts&&h.voltage<=rel.line)
 assert.ok(h.ligament>=out.constraints.minIron-1e-9)
}
if(!process.argv.includes('--quick')){
 const bad=O.solve({x:{...rel,line:12},options:{...options,profiles:[0],allowPost:false}})
 assert.ok(bad.ok&&!bad.accepted&&bad.pareto.length===0)
 assert.ok(bad.history.every(h=>h.checks.includes('voltage')&&h.profile===0&&!h.post))
 assert.notDeepEqual(bad.history[0].x.barriers,bad.history[1].x.barriers)
}
console.log('SynRM profile geometry, FE search and rejection checks passed',out.selected,out.pareto)
