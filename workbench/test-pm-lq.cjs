// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const M=require('./pm-design'),V=require('./pm-validation'),C=require('./pm-load-check'),B=require('./pm-materials')
require('./pm-loss-view');require('./pm-load-view');require('./pm-validation-view');require('./pm-view')
const view=global.MMPMView
const test={...M.presets.servo,slotWidth:5.35,opening:1.93,magneticModel:'bh',material:B.example,magnetization:'parallel',magnetTemp:20,
  Q:18,poles:16,od:95,bore:57.9,gap:.48,slotDepth:15.37,stack:62,rotorBack:2.83,magnet:2.9,
  branch:2,turns:4,strands:3,wire:1.5,pitch:1}
const o=M.generate(test),a=o.candidates[0]
assert.equal(o.x.inductanceModel,'spectral')
assert.ok(a.inductances.tipWidth>a.g.opening)
const v=C.example(test,a)
const at=(change,i=2)=>{
  const trial=structuredClone(v)
  Object.assign(trial.record.points[i],change)
  return C.evaluate(C.clean(trial))
}
const full=at({})
assert.ok(full.within&&full.complete)
const ok=at({lq:1e6*a.loaded.Lq}),bad=at({lq:2e6*a.loaded.Lq})
assert.equal(ok.within,true)
assert.equal(bad.within,false)
assert.ok(Math.abs(bad.maxError-50)<1e-8)
assert.equal(bad.points[2].rows.at(-1).key,'lq')
assert.equal(bad.points[2].rows.at(-1).within,false)
assert.deepEqual(ok.points[2].loaded,bad.points[2].loaded)
assert.deepEqual(ok.points[2].result,bad.points[2].result)
assert.deepEqual(ok.points[2].result,full.points[2].result)
for(const lq of ['-3',0,'3 mH','?','1e309'])assert.ok(at({lq}).points[2].errors.includes('lq'))
const hot=at({magTemp:90}).points[2]
const b=M.generate({...test,magnetTemp:90}).candidates[0]
assert.ok(b.inductances.tipWidth<a.inductances.tipWidth)
assert.ok(Math.abs(hot.loaded.Lq/b.loaded.Lq-1)<1e-9)
assert.ok(Math.abs(hot.loaded.Lq/a.loaded.Lq-1)>.001)
const oldData={...test,inductanceModel:'uniform'},prior=M.generate(oldData).candidates[0]
const loadCheck=C.example(oldData,prior),validation=V.example(oldData,prior)
for(const d of [oldData,loadCheck.data,validation.data])delete d.inductanceModel
for(const point of loadCheck.record.points)delete point.lq
const saved=view.clean({model:'PM 0.7',data:oldData,pick:prior.id,loadCheck,validation})
assert.equal(saved.data.inductanceModel,'uniform')
assert.equal(saved.model,'PM 0.29')
const copy=M.generate(saved.data)
assert.equal(copy.candidates[0].inductance,prior.inductance)
assert.ok(V.evaluate(saved.validation).complete)
assert.ok(C.evaluate(saved.loadCheck,copy.x,copy.candidates[0]).within)
assert.ok(!C.matches(saved.loadCheck,o.x,a))
console.log('Secant Lq, tolerance, temperature, record isolation and 0.7 migration passed')
