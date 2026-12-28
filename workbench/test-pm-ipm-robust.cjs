// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design'),F=require('./pm-ipm-field'),O=require('./pm-ipm-opt')
const {example}=require('./pm-losses')
const g={...D.presets.flat,Q:24,poles:8,pitch:3,bus:72,watts:600,bore:50,od:88,dia:96,stack:54,magnet:2.8,shaft:16,gap:.42,bridge:.85,slotDepth:11,slotWidth:3.1,opening:1.3,wire:.9,turns:3,strands:4,branch:1,losses:example,otherLoss:5}
const {x,candidates:[a]}=D.generate(g)
const options={turns:false,current:true,stack:false,magnet:false,pareto:true,margin:2,paretoBudget:3}
const opt={...options,robust:true,rippleLimit:60}
const near=(l,r,tol=1e-6)=>assert(Number.isFinite(l)&&Math.abs(l-r)<=tol*Math.max(1e-6,Math.abs(r)),l+' vs '+r)
assert.equal(O.defaults.robust,false)
assert.deepEqual(O.bounds(103,8,O.defaults),{torque:100,ripple:10})
assert.throws(()=>O.bounds(1,1,{torqueError:0,rippleError:100}),RangeError)
for(const change of [{robust:1},{pareto:false},{torqueError:-1},{torqueError:31},{rippleError:81},
   {rippleError:NaN},{gapTolerance:-.1},{magnetTolerance:3.1},{stackTolerance:11}]){
 assert.equal(O.solve({x,a,options:{...opt,...change}}).error,'options')
}
const first={worstCopper:1,guardRipple:4,magnetVolume:1,activeVolume:1,meanCopper:1,maxRipple:2}
const second={...first,guardRipple:3,meanCopper:2}
assert.deepEqual(O.layers([first,second]),[[first],[second]])
assert.deepEqual(O.layers([first,second],O.robustObjectives),[[second],[first]])
const phases=[],snapshot=JSON.stringify({x,a,opt})
const out=O.solve({x,a,options:opt},p=>phases.push(p))
assert(out.ok,JSON.stringify(out.rejects))
assert.equal(JSON.stringify({x,a,opt}),snapshot)
assert(out.robust&&out.cycleChecks===1&&out.candidates.length===1)
const c=out.candidates[0],o=out.robustOptions
assert.equal(c.paretoRank,1);assert.equal(c.caseCount,3)
assert.deepEqual(c.cases.map(u=>u.scenario),['nominal','wide','narrow'])
assert.equal(phases.filter(s=>s.caseCount===3&&s.n===12).length,36)
assert(c.searchGoal>c.goal&&c.safeMargin>=opt.margin&&c.safePartMargin>=opt.margin)
const [nominal,wide,narrow]=c.cases
assert(wide.gap>nominal.gap&&narrow.gap<nominal.gap)
assert(wide.magnet<nominal.magnet&&narrow.magnet>nominal.magnet)
assert(wide.stack<nominal.stack&&narrow.stack>nominal.stack)
for(const sample of c.cases){
 assert.equal(sample.id,c.id);assert.equal(sample.iq,c.iq)
 assert.equal(sample.partId,c.partId);assert.equal(sample.partIq,c.partIq)
 assert(sample.traces.length===12&&sample.reason==='')
 assert(sample.safeTorque>=sample.goal&&sample.safePartTorque>=sample.partGoal)
 assert(sample.cycleVoltage<=sample.available&&sample.partVoltage<=sample.available)
 near(sample.safeMargin,100*(sample.safeTorque*(1+opt.margin/100)/sample.goal-1))
 near(sample.safePartMargin,100*(sample.safePartTorque*(1+opt.margin/100)/sample.partGoal-1))
 for(const part of [false,true]){
   const y=sample.traces.map(t=>part?t.part:t.rated)
   const mean=y.reduce((s,v)=>s+v,0)/y.length,ripple=100*(Math.max(...y)-Math.min(...y))/Math.abs(mean)
   near(mean/(1+o.torqueError/100),part?sample.safePartTorque:sample.safeTorque)
   near(ripple/(1-o.rippleError/100),part?sample.upperPartRipple:sample.upperRipple)
 }
}
near(c.worstCopper,Math.max(...c.cases.map(t=>t.meanCopper)))
near(c.guardRipple,Math.max(...c.cases.flatMap(t=>[t.upperRipple,t.upperPartRipple])))
near(c.safeTorque,Math.min(...c.cases.map(t=>t.safeTorque)))
near(c.safePartTorque,Math.min(...c.cases.map(t=>t.safePartTorque)))
const rebuilt=D.generate({...c.data,gap:wide.gap,stack:wide.stack,magnet:wide.magnet})
assert.equal(rebuilt.candidates.length,1)
const t=wide.traces[7],m=F.setup({x:rebuilt.x,a:rebuilt.candidates[0],level:2},t.angle)
near(t.rated,m.state(c.id,c.iq).stressTorque)
near(t.part,m.state(c.partId,c.partIq).stressTorque)
const fixed={...opt,current:false,gapTolerance:0,magnetTolerance:0,stackTolerance:0}
const limit=(nominal.maxRipple+Math.max(nominal.upperRipple,nominal.upperPartRipple))/2
for(const [changes,reason] of [[{torqueError:30},'safeTorque'],[{rippleLimit:limit},'safeRipple'],
    [{gapTolerance:1,magnetTolerance:3},'toleranceGeometry']]){
 const r=O.solve({x,a,seed:{id:c.id,iq:c.iq},options:{...fixed,...changes}})
 assert(!r.ok&&!r.candidates.length)
 const row=r.rows.find(p=>p.cases)
 assert(row&&row.cycleTorque>=row.goal&&row.partCycleTorque>=row.partGoal)
 assert.equal(row.reason,reason)
 if(reason==='toleranceGeometry'){
   assert.equal(row.cases.length,3)
   assert(row.cases[1].reason&&row.cases[2].reason)
   assert.equal(row.failedCase,'wide')
 }else{
   assert.equal(row.cases.length,1)
   assert.equal(row.failedCase,'nominal')
 }
}
console.log('Robust FEM checks passed for fixed currents, tolerance samples, loss budgets, error bounds, rejection and dominance.')
