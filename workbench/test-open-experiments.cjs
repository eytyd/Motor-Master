// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createHash } = require('node:crypto')
const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const stress = require('./open-stress')
const ribbon = require('./open-ribbon')
const web = vm.createContext({})
const ids = new Set()

for (const [file, key, api] of [['stress', 'MMStress', stress], ['ribbon', 'MMRibbon', ribbon]]) {
  const script = fs.readFileSync(path.join(__dirname, 'open-' + file + '.js'), 'utf8')
  const notice = fs.readFileSync(path.join(__dirname, '../third-party/' + file + '-notices.txt'), 'utf8')
  vm.runInContext(script, web)
  assert.equal(JSON.stringify(web[key]), JSON.stringify(api))
  assert.ok(Object.isFrozen(api) && Object.isFrozen(api.records))
  assert.ok(notice.includes(api.doi) && notice.includes(api.url))
  assert.ok(notice.includes('https://creativecommons.org/licenses/by/4.0/'))
  for (const row of api.records) {
    assert.ok(row.id && row.name && !ids.has(row.id))
    ids.add(row.id)
    for (const prop of ['source', 'url', 'doi', 'license']) assert.equal(row[prop], api[prop])
    assert.equal(row.license, 'CC-BY-4.0')
    assert.ok(Object.isFrozen(row) && row.referenceOnly && row.notes && row.notesEn)
    for (const key of ['bh', 'loop', 'br', 'hc', 'lossTable']) assert.ok(!(key in row))
  }
}

assert.equal(stress.doi, '10.17632/fb6jp8t374.2')
assert.deepEqual(stress.records.map(r => r.stressMPa), [0, 2, 4])
assert.equal(digest(stress.records.map(r => [r.stressMPa, r.lossWkg, r.lossStdWkg, r.replicatesWkg])),
  'a3e60ffe34f5d9401d0850cb54a662156406ea45d498af2007d705215eb6e2aa')
for (const row of stress.records) {
  assert.equal(row.kind, 'loss')
  assert.equal(row.frequency, 60)
  assert.equal(row.peakB, 1.7)
  const samples = row.replicatesWkg
  assert.ok(Object.isFrozen(samples) && samples.length === 3)
  const mean = x => x.reduce((a, b) => a + b, 0) / x.length
  const avg = mean(samples)
  const sd = Math.sqrt(mean(samples.map(x => (x - avg) ** 2)))
  assert.ok(Math.abs(avg - row.lossWkg) <= 5e-6)
  assert.ok(Math.abs(sd - row.lossStdWkg) <= 5e-6)
}

assert.equal(ribbon.doi, '10.5281/zenodo.8292861')
assert.deepEqual(ribbon.records.map(r => r.thicknessUm), [13.65, 25, 12.9, 20.3])
assert.deepEqual(ribbon.records.map(r => r.densityKgM3), [7730, 7730, 7200, 7200])
assert.equal(digest(ribbon.records.map(r => r.ribbonTable)),
  '175f33f49e5b0bc0b7e8856a67dc5c13f66036d67832dcc1ca93ec9c750816c4')
for (const row of ribbon.records) {
  assert.equal(row.kind, 'ribbon')
  assert.ok(Object.isFrozen(row.ribbonTable))
  const grid = [50, 100, 200, 500, 1000, 2000].flatMap(f => [0.05, 0.1, 0.2, 0.5].map(p => [f, p]))
  assert.deepEqual(row.ribbonTable.map(point => point.slice(0, 2)), grid)
  for (const point of row.ribbonTable) {
    assert.ok(Object.isFrozen(point) && point.length === 4 && point.every(x => Number.isFinite(x) && x > 0))
    const [frequency, , energy, power] = point
    assert.ok(Math.abs(power - frequency * energy) < 1e-10)
  }
}
assert.deepEqual(ribbon.records[0].ribbonTable[0], [50, 0.05, 0.00639, 0.3195])
assert.deepEqual(ribbon.records[3].ribbonTable.at(-1), [2000, 0.5, 2.81212, 5624.24])
console.log('Open experiments verified: 3 pressure conditions, 4 ribbon specimens, 96 ribbon operating points.')
