// SPDX-License-Identifier: GPL-3.0-only
// node workbench/test-demo.cjs 可在不带资料快照的源代码包中运行。
'use strict'
const assert = require('node:assert/strict')
const {fields, calculators} = require('./physics.js')
const Engine = require('./engine.js')
const Joint = require('./joint.js')
const Candidates = require('./candidates.js')
const Advisor = require('./advisor.js')

// 模拟 HTML 内嵌数据经过序列化再读取。
const {dict, exp, db} = JSON.parse(JSON.stringify(require('./demo-data.cjs')))
const ids = new Set(dict.parameters.map(x => x.id))
assert.equal(ids.size, dict.parameters.length)
assert.ok(dict.parameters.every(x => x.id && x.name && x.group && x.unit && x.meaning))
assert.ok(Object.keys(fields).every(id => ids.has(id)))
for (const list of [dict.references, exp.references, db.references, exp.design,
  exp.stats, exp.fits, db.samples, db.models]) assert.deepEqual(list, [])

function solve(values, opts = {}) {
  const r = Engine.solve(db, exp, values, 'im3', opts)
  assert.deepEqual(r.issues, [])
  assert.deepEqual(r.conflicts, [])
  assert.deepEqual(r.match.matches, [])
  for (const result of Object.values(r.byId)) {
    assert.ok(result.nodes.every(n => !['经验','样本'].includes(n.source)), result.id)
  }
  const joint = Joint.solve(r.known, 'im3', r)
  const plans = Candidates.generate(db, r.known, 'im3', {...opts, joint}, r)
  const advice = Advisor.rank(r, 'im3', joint, plans, {goal:'TN'}, opts)
  return {...r, plans, advice}
}

// 保持经验、样本开关开启，确认初始示例只使用两条转矩公式和一条气隙公式。
const demo = solve({
  PN:{lo:5400,hi:5600}, NN:{lo:1435,hi:1450}, FN:50, POLES:4, FRAME:'132S',
  UN:380, INOM:{lo:11.4,hi:11.65}, PFN:0.84, ETAN:0.86,
  DI:{lo:135.98,hi:136.02}, DR:{lo:135.18,hi:135.22}
}, {series:'Y2', experience:true, samples:true})
const {TN, GAP} = demo.byId
assert.equal(TN.nodes.length, 2)
assert.equal(GAP.nodes.length, 1)
assert.equal(TN.lo.toFixed(4), '35.6969')
assert.equal(TN.hi.toFixed(4), '36.8610')
assert.ok(Math.abs(GAP.lo - 0.38) < 1e-8 && Math.abs(GAP.hi - 0.42) < 1e-8)
assert.deepEqual(demo.plans.candidates, [])
assert.ok(demo.advice.items.some(x => x.id === 'INOM'))

// 缺少实测直径时，不应从空库产生气隙估计。
for (const POLES of [2, 4]) {
  const r = solve({PN:5500, FN:50, POLES}, {series:'Y2'})
  assert.equal(r.byId.GAP, undefined)
}
const slots = solve({Q:{lo:18,hi:40}, QSLOT:2, POLES:{lo:2,hi:8}})
assert.equal(slots.plans.candidates.length, 4)
assert.ok(slots.plans.candidates.every(x => !x.sample && x.fields.every(f => ids.has(f.id))))
for (const c of calculators) {
  const r = Engine.calculate(c.id, c.example)
  assert.deepEqual(r.issues, [], c.id)
  assert.ok(r.results.length, c.id)
}
console.log('无外部资料测试通过。内置参数', ids.size, '项，计算器', calculators.length, '个。')
