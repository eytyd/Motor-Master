// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const db=require('./pm-grade-db'),materials=require('./pm-materials'),loss=require('./pm-losses')
const steel=require('./pm-ipm-steel'),field=require('./pm-high-field'),pm=require('./pm-design')
const browser={}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-grade-db'),'utf8'),browser)
assert.equal(JSON.stringify(browser.MMPMGradeDB),JSON.stringify(db))
assert.ok(Object.isFrozen(db)&&Object.isFrozen(db.grades))
assert.equal(db.modelVersion,'MM-NOES-1')
const codes=['35W230','35W250','35W270','35W300','50W350','50W400','50W470','50W600','50W800','50W1300',
  'MM-020','MM-015','MM-010']
assert.deepEqual(db.grades.map(g=>g.code).sort(),codes.sort())
for(const key of ['id','bh','lossTable']){
  assert.equal(new Set(db.grades.map(g=>JSON.stringify(g[key]))).size,codes.length)
}
const geometry=pm.generate(pm.presets.servo).candidates[0].g
const close=(x,y,tolerance)=>assert.ok(Math.abs(x-y)<tolerance,`${x} ≠ ${y}`)
for(const g of db.grades){
  const {code,bh,lossTable,limits}=g
  for(const object of [g,bh,lossTable,...bh,...lossTable,g.aliases,limits])assert.ok(Object.isFrozen(object))
  assert.equal(g.kind,'estimate')
  assert.equal(g.license,'GPL-3.0-only')
  assert.ok(g.source.includes(db.modelVersion)&&g.source.includes('估算')&&g.source.includes(code))
  assert.ok(g.notesZh&&g.notes&&g.provenance&&g.url==='docs/steel-model.md')
  if(g.thin){
    assert.equal(g.thickness,Number(code.slice(3))/100)
    assert.equal(limits.maxHz,3000)
    assert.equal(g.p15_50,({'MM-020':2.2,'MM-015':1.85,'MM-010':1.60})[code])
  }else{
    const [thickness,grade]=code.split('W')
    assert.equal(g.thickness,+thickness/100)
    assert.equal(g.p15_50,+grade/100)
    assert.ok(g.aliases.includes('B'+thickness+'A'+grade))
    assert.equal(limits.maxHz,thickness==='35'?1500:1000)
  }
  const material={...materials.example,name:code,source:g.source,bh}
  assert.deepEqual(materials.parseBH(materials.formatBH(bh)).bh,bh)
  assert.deepEqual(materials.deserialize(materials.serialize(material)).material,material)
  assert.ok(steel.valid(bh))
  assert.ok(steel.prepare(bh,'monotone').ok)
  const record=field.identify(material)
  assert.equal(record.id,g.id)
  assert.equal(record.kind,'estimate')
  assert.equal(record.license,g.license)
  assert.equal(record.measuredMaxH,null)
  assert.equal(record.measuredMaxB,null)
  assert.equal(record.maxH,200000)
  assert.ok(record.minDeltaJ>0)
  const [,anchorH]=bh.find(([b])=>b===g.anchorB)
  close(g.anchorB-4e-7*Math.PI*anchorH,1.5,1e-9)
  assert.equal(lossTable.find(([f,b])=>f===50&&b===g.anchorB)[2],g.p15_50)
  assert.deepEqual(loss.parseLossCSV(loss.lossCSV(lossTable)).lossTable,lossTable)
  const settings={source:g.source,density:g.density,lossTable,frictionTorque:0,windageRef:0}
  const run=(hz,b)=>loss.solve({settings,g:geometry,hz,rpm:120*hz/geometry.poles,toothB:b,statorB:b})
  // All steel at the anchor must give exactly the nominal specific loss.
  const ref=run(50,g.anchorB)
  assert.ok(ref.ok)
  close(ref.iron/(ref.toothMass+ref.yokeMass),g.p15_50,1e-10)
  assert.equal(run(0,g.anchorB).iron,0)
  assert.ok(run(325,1).ok)
  assert.ok(run(limits.maxHz,1).ok)
  assert.equal(run(limits.minHz-1,1).errors[0],'tableFrequency')
  assert.equal(run(limits.maxHz+1,1).errors[0],'tableFrequency')
  assert.equal(run(limits.maxHz,1.8).errors[0],'tableTooth')
  assert.equal(run(50,2).errors[0],'tableTooth')
  if(code==='35W270'){
    // Fixed regression targets for the model equations, not measured targets.
    close(anchorH,988.365957,1e-6)
    close(lossTable.find(([f,b])=>f===400&&b===g.anchorB)[2],42.93109031,1e-8)
  }
  for(const preset of ['servo','air']){
    const result=pm.generate({...pm.presets[preset],magneticModel:'bh',magnetTemp:60,material,losses:settings})
    assert.deepEqual(result.errors,[])
    assert.ok(result.candidates.length,`${code} · ${preset}`)
    for(const a of result.candidates){
      assert.ok(Number.isFinite(a.losses.iron)&&a.losses.iron>0)
      assert.equal(a.losses.mode,'table')
      assert.equal(a.losses.source,g.source)
    }
  }
}
console.log('MM-NOES-1: 10 W classes and 3 thin-strip scenarios passed, including both PM drive modes.')
