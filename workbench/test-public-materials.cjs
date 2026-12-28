// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const steel=require('./pm-grade-db')
const magnets=require('./pm-magnet-db')
const high=require('./pm-high-field')
const materials=require('./pm-materials')
const losses=require('./pm-losses')
const pm=require('./pm-design')
const speed=require('./pm-ipm-speed')
const spectrum=require('./pm-ipm-spectrum')
const rotor=require('./pm-ipm-rotor-loss')
const ac=require('./ac-design')
const fem=require('./ac-fem')

assert.equal(steel.grades.length,13)
assert.equal(magnets.grades.length,40)
for(const g of [...steel.grades,...magnets.grades]){
  assert.equal(g.kind,'estimate')
  assert.equal(g.license,'GPL-3.0-only')
  assert.ok(g.provenance && g.modelVersion)
}
assert.equal(magnets.match(materials.example),undefined)
assert.equal(high.grades.filter(g=>g.kind!=='estimate').length,4)
assert.equal(high.grades.length,4+steel.grades.length)
for(const g of high.grades){
  const r=high.prepare(materials.example,{id:g.id})
  assert.ok(r.ok&&r.info.license&&r.info.source&&r.info.url)
  assert.equal(high.identify(r.material).id,g.id)
  assert.equal(r.material.br20,materials.example.br20)
  assert.equal(r.material.lossTable,undefined)
}
assert.equal(high.prepare(materials.example,{id:'missing'}).error,'grade')

// User-entered B-H and loss data remain independent of the field-only fits.
const custom={...materials.example,name:'Test material',source:'Synthetic test',br20:1.13}
const imported=materials.deserialize(materials.serialize(custom))
assert.ok(imported.ok)
assert.deepEqual(imported.material,custom)
assert.equal(high.identify(imported.material),null)
assert.ok(losses.validate(losses.tableExample).ok)
const {x,candidates:[a]}=pm.generate({...pm.presets.flat,
  magneticModel:'bh',material:imported.material,losses:losses.example})
assert.ok(a)
assert.equal(speed.publicSheet(x),null)
const options={points:3,loads:2,resolution:16}
const curve=speed.solve({x,a,options})
assert.ok(curve.ok&&curve.info.valid>0)
assert.equal(speed.solve({x,a,options:{...options,lossMode:'sura350'}}).error,'loss')
assert.equal(speed.planMap({x,a,options:{spectral:true,rotorField:true,fieldLoss:true,slotField:true,positions:12}}),null)
assert.equal(spectrum.coefficients,null)
assert.equal(spectrum.loss(Array(15).fill(0),50),null)
assert.equal(rotor.evaluate(Array(18).fill(0),50,4,12,.95,{}).error,'loss')

// Exercise the actual nonlinear field model in both AC modes.
const base={od:108,bore:62,stack:74,shaft:16,gap:.4,Q:12,poles:4,turns:25,
  slotDepth:13,slotWidth:7,opening:2.3,tip:.8}
for(const spec of [
  {structure:'cage',bars:8,barDepth:8,barWidth:4.5,barBridge:.7,barOpening:1.2},
  {structure:'synrm',layers:2}
]){
  const design=ac.prepare({...base,...spec})
  assert.ok(design.ok,design.error)
  const result=fem.solve({...design,options:{current:3.4,angle:52,slip:.047,
    hz:50,field:false,positions:1,phases:4}})
  assert.ok(result.ok,result.error)
  assert.equal(result.diagnostic.material.id,'fit-m350-50a')
  assert.equal(result.diagnostic.material.mode,'monotone')
  assert.ok(Number.isFinite(result.summary.torque))
  const user=fem.setup({...design,x:{...design.x,material:imported.material}})
  assert.ok(user.ok,user.error)
  assert.equal(user.material.id,'custom')
}
console.log('Public materials, manual imports, IPM speed and both AC field solves passed.')
