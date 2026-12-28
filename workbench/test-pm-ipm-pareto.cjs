// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design'),F=require('./pm-ipm-field'),O=require('./pm-ipm-opt')
const {example}=require('./pm-losses')
const g={...D.presets.flat,Q:24,poles:8,pitch:3,bus:72,watts:600,bore:50,od:88,dia:96,stack:54,magnet:2.8,shaft:16,gap:.42,bridge:.85,slotDepth:11,slotWidth:3.1,opening:1.3,wire:.9,turns:3,strands:4,branch:1,losses:example,otherLoss:5}
const {x,candidates:[a]}=D.generate(g)
const options={turns:false,current:true,stack:false,magnet:false,pareto:true,margin:2,paretoBudget:3}
const near=(l,r)=>assert.ok(Number.isFinite(l)&&Math.abs(l-r)<=1e-6*Math.max(1e-6,Math.abs(r)),l+' vs '+r)

// A strict improvement in one objective and ties in all the rest suffice.
// Tied alternatives stay together. An incomparable pair cannot knock each other out.
const row=(...values)=>Object.fromEntries(O.objectives.map((k,i)=>[k,values[i]]))
const first=row(1,3,1,1),tied=row(1,3,1,1),trade=row(3,1,1,1),bad=row(1,3,2,1),last=row(3,4,2,1)
assert.deepEqual(O.layers([bad,first,last,trade,tied]),[[first,trade,tied],[bad],[last]])
assert.deepEqual(O.layers([]),[])
assert.throws(()=>O.layers([row(1,NaN,3,4)]),RangeError)
assert.equal(O.defaults.pareto,false)
for(const change of [{pareto:1},{paretoBudget:2},{paretoBudget:4.1},{paretoBudget:9},{partCurrent:96},{partSpeed:0},
   {partTorque:101},{rippleLimit:-1},{cycleSamples:1},{barrierTravel:2.1},{barrierSearch:true,magnet:true}]){
 assert.equal(O.solve({x,a,options:{...options,...change}}).error,'options')
}
const phases=[],before=JSON.stringify({x,a,options})
const out=O.solve({x,a,options},s=>phases.push(s))
assert(out.ok,JSON.stringify(out.rejects))
assert.equal(JSON.stringify({x,a,options}),before)
assert.equal(out.cycleChecks,1)
const c=out.candidates[0]
assert.equal(c.paretoRank,1)
assert.equal(c.traces.length,12)
assert.equal(c.level,2)
assert.equal(c.stage,'verify')
assert(out.rows.some(r=>r.paretoRank===1&&r.id===c.id))
assert.equal(phases.filter(s=>s.phase==='cycle'&&s.cycleChecks===1&&s.budget===3).length,12)
const restored=D.generate(c.data)
assert.equal(restored.candidates.length,1)
assert.equal(c.partRpm,.8*x.rpm)
near(c.partId,.6*c.id);near(c.partIq,.6*c.iq)
near(c.partCopper,.6**2*c.copper)
near(c.meanCopper,(c.copper+c.partCopper)/2)
near(c.activeVolume,Math.PI*g.od**2*g.stack/4000)
near(c.magnetVolume,g.magnet*g.poles*c.width*g.stack/1000)
const small=c.traces[5],mesh=F.setup({x:restored.x,a:restored.candidates[0],level:2},small.angle)
near(small.rated,mesh.state(c.id,c.iq).stressTorque)
near(small.part,mesh.state(c.partId,c.partIq).stressTorque)
for(const part of [false,true]){
 const t=c.traces.map(u=>part?u.part:u.rated)
 const pp=Math.max(...t)-Math.min(...t),mean=t.reduce((v,y)=>v+y,0)/t.length
 near(mean,part?c.partCycleTorque:c.cycleTorque)
 near(pp,part?c.partCyclePP:c.cyclePP)
 near(pp/Math.abs(mean)*100,part?c.partCycleRipple:c.cycleRipple)
 const id=part?c.partId:c.id,iq=part?c.partIq:c.iq
 const rpm=part?c.partRpm:x.rpm,w=rpm*Math.PI/30,power=part?0.4*x.watts:x.watts
 const loss=require('./pm-ipm').point({x,a,id,iq,rpm}).losses.total+x.otherLoss
 near((power+loss)*1.02/w,part?c.partGoal:c.goal)
 near(100*(w*mean-loss)/(w*mean+(part?c.partCopper:c.copper)),part?c.partEfficiency:c.cycleEfficiency)
 assert(mean>=(part?c.partGoal:c.goal))
 assert((part?c.partVoltage:c.cycleVoltage)<=c.available)
}
near(c.maxRipple,Math.max(c.cycleRipple,c.partCycleRipple))
// A valid nameplate solution alone never bypasses either second-load
// constraints or a ripple cap. A rejected row retains the actual measurements.
for(const [change,reason] of [[{partTorque:100},'part-torque'],[{rippleLimit:c.maxRipple*.8},'ripple']]){
 const failed=O.solve({x,a,seed:{id:c.id,iq:c.iq},options:{...options,current:false,...change}})
 assert(!failed.ok&&!failed.candidates.length)
 assert.equal(failed.rejects[reason],1)
 assert(failed.rows.some(r=>r.reason===reason&&r.cycleTorque>=r.goal&&r.traces.length===12))
}
// A two-layer V has two pieces per pole in each layer, with distinct
// widths. Test even a deliberately rejected baseline without using a fit.
const dual=D.generate({...D.presets.vee,bus:72,stack:65,watts:650,layerGap:2,
  barrierInner:.3,barrierOuter:.4,barrierAngle:4,barrierRadius:.12})
const v=dual.candidates[0]
const locked=O.solve({x:dual.x,a:v,seed:{id:0,iq:1},
  options:{turns:false,current:false,stack:false,magnet:false}})
const b=locked.baseline
assert(!locked.ok&&b.width2>0&&b.width>b.width2)
near(b.barrierInner,.3);near(b.barrierOuter,.4)
near(b.magnetVolume,2*v.g.poles*v.g.stack*v.g.magnet*(v.circuit.barWidth+v.circuit.barWidth2)/1000)
console.log('Pareto dominance, two direct FEM waves, loss budgets, dual-layer volume, ripple and part-load rejection passed.')
