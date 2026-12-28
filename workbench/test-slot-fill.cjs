// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const {solve,active,sizeOverrides}=require('./slot-fill.js')
const pi=Math.PI
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9, x+' differs from '+y)
const base=Object.freeze({SLOT_TOP:10,SLOT_HEIGHT:15,SLOT_WEDGE:1,SLOT_LINER:.5,
  SLOT_SEP:1,SLOT_COAT:.05,LAYERS:2,NC:5,NWIRE:2})
function run(values={},inferred={}){
  const entered={...base,...values}
  for(const id of Object.keys(entered))if(entered[id]===undefined)delete entered[id]
  const result=solve('pmsm',Object.freeze(entered),Object.freeze(inferred))
  assert.deepEqual(result.invalid,{})
  assert.deepEqual(result.missing,[])
  return result
}
const keys=list=>list.map(o=>o.row.key)
const empty=o=>assert.deepEqual(o.choices,{round:[],rect:[]})

// 10 × 15 gross, 10 × 14 below the wedge, 9 × (13 − 1) between liners.
// Two winding layers of 5 turns with two strands each. Parallel branches do
// not split the number of physical conductors in a slot.
const round=run({DWIRE:1,BRANCH:2,IP_WIRE:3*pi})
const c=round.current
near(round.geo.gross,150)
near(round.body,140)
near(round.geo.net,108)
assert.equal(round.zs,10)
assert.equal(round.count,20)
assert.equal(run({BRANCH:1}).count,20)
assert.equal(run({ZS:10,NC:undefined}).count,20)
assert.equal(run({NC:undefined},{NC:5,ZS:10}).count,20)
near(c.wire.d,1.1)
near(c.copper,5*pi)
near(c.coated,6.05*pi)
near(c.electrical,100*5*pi/140)
near(c.grossCopper,100*5*pi/150)
near(c.mechanical,100*6.05*pi/108)
near(c.j,6)
assert.ok(c.ok)
assert.equal(c.packing.positions.length,20)
const single=run({LAYERS:1,SLOT_SEP:100,SLOT_BOTTOM:-1,DWIRE:1})
near(single.geo.net,117)
assert.equal(single.count,10)
near(single.current.copper,2.5*pi)
assert.equal(active({LAYERS:1},'SLOT_SEP'),false)
assert.equal(active({SLOT_SHAPE:'rect'},'SLOT_BOTTOM'),false)
assert.equal(active({SLOT_SHAPE:'trap'},'SLOT_BOTTOM'),true)
const trap=run({SLOT_SHAPE:'trap',SLOT_BOTTOM:16})
near(trap.body,(10.4+16)*14/2)
const u=run({SLOT_SHAPE:'u'})
near(u.body,10*9+25*pi/2)

// The finished rectangular wire has a larger radius as well as larger sides.
const rect={WIRE_FORM:'rect',WIRE_W:2.8,WIRE_H:1.4,WIRE_R:.5}
const bare=2.8*1.4-(4-pi)*.5**2
const insulated=2.9*1.5-(4-pi)*.55**2
const flat=run({...rect,DWIRE:99}).current
near(flat.wire.w,2.9)
near(flat.wire.h,1.5)
near(flat.wire.r,.55)
near(flat.copper,20*bare)
near(flat.coated,20*insulated)
near(flat.electrical,100*20*bare/140)
near(flat.mechanical,100*20*insulated/108)
assert.ok(flat.ok)
const sharp=run({...rect,WIRE_R:0,SLOT_COAT:0}).current
near(sharp.coated,20*2.8*1.4)
near(sharp.copper,sharp.coated)
assert.equal(run({...rect,WIRE_R:undefined}).current,undefined)
assert.equal(run({DWIRE:{lo:.7,hi:1}}).current,undefined)

// Reject invalid data and keep absent insulation distinct from zero.
for(const [k,v] of Object.entries({SLOT_TOP:0,SLOT_HEIGHT:-2,SLOT_LINER:-.1,SLOT_COAT:-.01,
  SLOT_LIMIT:101,SLOT_JMAX:0,SLOT_WEDGE:Infinity,SLOT_OPEN:0,SLOT_SEP:-1,
  SLOT_SHAPE:'other',SLOT_SERIES:'other',NC:.5,LAYERS:3,NWIRE:0,ZS:9})){
  const bad=solve('pmsm',{...base,[k]:v})
  assert.ok(bad.invalid[k],k)
  empty(bad)
}
for(const change of [{SLOT_LINER:5},{SLOT_WEDGE:15},{SLOT_SEP:13},
                     {SLOT_SHAPE:'trap',SLOT_BOTTOM:0},{NWIRE:Number.MAX_SAFE_INTEGER}]){
  const bad=solve('pmsm',{...base,...change})
  assert.ok(Object.keys(bad.invalid).length)
  empty(bad)
}
for(const change of [{SLOT_SHAPE:'trap'},{SLOT_LINER:undefined},{SLOT_COAT:undefined},
                     {NC:undefined},{LAYERS:undefined},{NWIRE:undefined}]){
  const incomplete=solve('pmsm',{...base,...change})
  assert.ok(incomplete.missing.length)
  empty(incomplete)
}
const inferred=run({NWIRE:undefined,DWIRE:1},{NWIRE:2})
assert.equal(inferred.count,20)
assert.ok(inferred.current.ok&&inferred.blocked)
empty(inferred)

// Rank by single-strand copper area only among sizes passing both tests.
const all=run()
for(const list of Object.values(all.choices)){
  assert.equal(list.length,3)
  const shapes=new Set()
  for(const [i,o] of list.entries()){
    if(i)assert.ok(list[i-1].wire.bare>=o.wire.bare)
    assert.ok(o.ok&&o.packing.ok&&o.packing.capacity>=20&&o.mechanical<=all.limit)
    shapes.add(JSON.stringify(sizeOverrides(o.row)))
    const applied=run(sizeOverrides(o.row)).current
    assert.ok(applied.ok)
    near(applied.mechanical,o.mechanical)
    near(applied.electrical,o.electrical)
  }
  assert.equal(shapes.size,list.length)
}
assert.equal(all.preview.row.key,all.choices.round[0].row.key)
assert.equal(run({WIRE_FORM:'rect'}).preview.row.key,all.choices.rect[0].row.key)
for(const series of ['gb20','gb40','iec20','iec40','awg','swg','gbFlat','iecFlat']){
  const o=run({SLOT_SERIES:series}),flat=series.endsWith('Flat')
  const list=flat?o.choices.rect:o.choices.round
  assert.equal((flat?o.choices.round:o.choices.rect).length,0)
  assert.equal(list.length,3)
  assert.ok(list.every(c=>c.row.series===series))
}
// 20 finished wires in 54 mm² allow d <= sqrt(10.8/π) ≈ 1.854 mm.
const limit={SLOT_SERIES:'gb20',SLOT_LIMIT:50}
assert.deepEqual(keys(run(limit).choices.round),['gb20_1600','gb20_1400','gb20_1250'])
assert.equal(run({...limit,SLOT_COAT:0}).choices.round[0].row.d,1.8)
assert.ok(!run({...limit,DWIRE:1.8}).current.ok)
const crowded=run({SLOT_SERIES:'gb20',DWIRE:2.24})
assert.ok(crowded.current.mechanical<crowded.limit&&!crowded.current.packing.ok)
assert.equal(crowded.choices.round[0].row.d,2)
const open=run({SLOT_SERIES:'gb20',SLOT_OPEN:1.1,DWIRE:1})
assert.ok(open.current.ok)
assert.equal(open.choices.round[0].row.d,1)
assert.ok(!run({SLOT_OPEN:1.09,DWIRE:1}).current.ok)
const narrow=run({SLOT_SERIES:'gbFlat',SLOT_OPEN:.9}).choices.rect
assert.ok(narrow.length&&narrow.every(c=>c.row.h===.8))
empty(run({SLOT_SERIES:'gbFlat',SLOT_OPEN:.89}))

// Check the high end of a current interval, never the midpoint.
const amps=run({...limit,IP_WIRE:{lo:1,hi:16},SLOT_JMAX:4,DWIRE:1.4})
assert.deepEqual(keys(amps.choices.round),['gb20_1600'])
near(amps.choices.round[0].j,16/(2*pi*.8**2))
assert.ok(!amps.current.ok)
const noCurrent=run({SLOT_JMAX:5})
assert.ok(noCurrent.blocked)
empty(noCurrent)
empty(run({...limit,IP_WIRE:100,SLOT_JMAX:2}))
assert.deepEqual(keys(run({ACOND:pi/2}).choices.round),['gb20_1000'])
assert.deepEqual(keys(run({ACOND:2*bare}).choices.rect),['gbFlat_2800_1400'])
assert.deepEqual(keys(run({JCU:6,IP_WIRE:3*pi}).choices.round),['gb20_1000'])
// A fixed density implies a different branch current for each wire size.
// Do not reuse the current inferred from the original wire when resizing.
empty(run({JCU:8,DWIRE:1,SLOT_JMAX:4},{IP_WIRE:4*pi,ACOND:pi/2}))
const density=run({JCU:4,DWIRE:1,SLOT_JMAX:4},{IP_WIRE:2*pi,ACOND:pi/2})
assert.ok(density.choices.round.length&&density.choices.rect.length)
for(const list of Object.values(density.choices))for(const item of list)near(item.j,4)
console.log('Slot fill: area definitions, insulation, winding counts, limits, series and sizing passed')
