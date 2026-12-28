// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert = require('node:assert/strict')
const {estimate} = require('./drone-ranges.js')

// Fictional data only. The public test suite runs without manufacturer data.
const sample = (family, KV, MASS, BIMAX, maxS = 5) => ({
  id: family + KV, title: family, url: 'https://example.invalid/' + family,
  family, KV, MASS, BIMAX, minS: 3, maxS
})
const droneSamples = [
  sample('a', 500, .12, 15), sample('a', 590, .12, 16),
  sample('b', 540, .13, 17), sample('c', 470, .15, 19),
  sample('d', 800, .16, 33), sample('e', 500, .30, 40, 7)
]
const run = (known, opts = {}, kind = 'bldc') => estimate(known,kind,{rotor:'outer',droneSamples,...opts})
const input = Object.freeze({KV:500, BV_MAX:21})
const ranges = run(input)
assert.deepEqual(ranges.map(r=>[r.id,r.lo,r.hi,r.grade]), [['MASS',.12,.15,'较低'],['BIMAX',15,19,'低']])
for (const row of ranges) {
  assert.equal(row.n,4)
  assert.deepEqual(row.refs,['a500','a590','b540','c470'])
  assert.match(row.note,/多旋翼无人机/)
  assert.match(row.formula,/4\.2 V/)
  assert.match(row.reason,/3 种机型/)
}
assert.match(ranges[1].note,/未注明端口和持续时间/)
assert.deepEqual(run({KV:{lo:499,hi:501},BV_MAX:{lo:20,hi:22}}),ranges)
assert.deepEqual(run({KV:500,BV_MAX:21.75},{cells:{BV_MAX:4.35}}).map(r=>r.refs),ranges.map(r=>r.refs))
assert.deepEqual(run({KV:500,BV_RATED:18.5,BV_MAX:21}).map(r=>r.refs),ranges.map(r=>r.refs))
assert.equal(run({KV:500})[0].grade,'低')
assert.deepEqual(run({BIMAX:17,BV_MAX:21}).map(r=>r.id),['MASS','KV'])
assert.deepEqual(run({...input, MASS:.13}).map(r=>r.id),['BIMAX'])
for (const detail of [{BI_SEC:30},{BI_KIND:'bus'},{BI_KIND:'phase'},{BI_KIND:'motor'}]) {
  assert.deepEqual(run({...input,...detail}).map(r=>r.id),['MASS'])
  assert.deepEqual(run({BIMAX:17,BV_MAX:21,...detail}),[])
}
assert.deepEqual(run(input,{rotor:'inner'}),[])
assert.deepEqual(run(input,{},'pmsm'),[])
assert.deepEqual(estimate(input,'bldc',{droneSamples}),[])
assert.deepEqual(run(input,{droneSamples:undefined}),[])
assert.deepEqual(run(input,{droneSamples:[droneSamples[0],droneSamples[1],droneSamples[1]]}),[])
assert.deepEqual(run(input,{droneSamples:[...droneSamples,droneSamples[1],null,{}]}),ranges)
for (const known of [{},{BV_MAX:21},{BPMAX:500},{KV:0},{KV:800},{KV:500,BV_MAX:29.4},
  {KV:500,BV_MAX:17},{KV:500,BV_RATED:7.4},{KV:{lo:600,hi:400}},{KV:{lo:500}}]) {
  assert.deepEqual(run(known),[])
}
console.log('Drone ranges: OK')
