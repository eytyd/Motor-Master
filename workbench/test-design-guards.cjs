// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./drive-design.js')
const interval=require('./interval.js')
const range=(lo,hi)=>({lo,hi})
const solve=(input,kind='pmsm',rotor='inner')=>D.solve(kind,input,'1s1r',rotor)
const check=(card,status,pattern)=>card.checks.some(c=>c.status===status&&pattern.test(c.text))
const item=(card,label)=>card.metrics.find(m=>m.label===label)
const load=Object.freeze({TN:2,NN:3000,ROUTE:'direct',POLES:10,FMAX:100})

// The frequency limit is binding before slot selection, and still applies
// if the trial layout has not been confirmed.
for(const extra of [{},{Q:12},{Q:5},{NN:range(2900,3000)}]){
  const s=solve({...load,...extra})
  assert.deepEqual(s.issues,[])
  assert.equal(s.plans[0].status,'违反')
  assert.equal(s.plans[0].options.length,1)
  assert.match(s.plans[0].options[0],/10 极.*250 Hz.*超/)
  assert.doesNotMatch(JSON.stringify(s),/NaN|undefined|Infinity/)
}
assert.notEqual(solve({...load,FMAX:250}).plans[0].status,'违反')
assert.notEqual(solve({...load,NN:range(1000,3000)}).plans[0].status,'违反')
assert.equal(solve({...load,NN:300,TPEAK:4,NPK:3000}).plans[0].status,'违反')
assert.ok(solve({...load,POLES:9}).invalid.POLES)

// A 100 Hz limit with ten poles caps speed at 1200 rpm (i <= 4).
// With D=25 and L<=20, sizing instead requires i>=6.79.
const gear=Object.freeze({...load,NN:300,ROUTE:'gear',RATIO:range(3,15),
  GMIN:100,GMAX:100,DR:25,LFEMAX:20,SHEAR:15})
for(const extra of [{},{Q:12,M:3,LAYERS:2,PITCH:1}]){
  const p=solve({...gear,...extra}).plans[0]
  assert.equal(p.status,'违反')
  assert.ok(check(p,'违反',/减速比.*没有共同取值/))
  assert.equal(item(p,'减速比必要交集'),undefined)
  const feasible=solve({...gear,...extra,LFEMAX:60}).plans[0]
  assert.equal(item(feasible,'减速比必要交集').value,'3–4')
  assert.notEqual(feasible.status,'违反')
}

const wire=Object.freeze({TN:2,NN:300,LAYERS:2,NC:10,NWIRE:1,DWIRE:.8,
  SLOT_SHAPE:'rect',SLOT_TOP:9,SLOT_HEIGHT:10,SLOT_LINER:.2,SLOT_COAT:.05})
for(const kind of ['pmsm','bldc']){
  for(const [extra,reason] of [[{SLOT_LIMIT:10},/机械槽满率/],
    [{SLOT_OPEN:.89},/含漆导线/],[{SLOT_JMAX:5,IP_WIRE:4},/电流密度/]]){
    const s=solve({...wire,...extra},kind)
    assert.equal(s.slot.current.ok,false)
    assert.ok(s.plans.length&&s.plans.every(p=>p.status==='违反'&&check(p,'违反',reason)))
  }
  const partial=solve({...wire,SLOT_JMAX:5,IP_WIRE:range(1,4)},kind)
  assert.ok(check(partial.slot,'有条件',/电流密度/))
  assert.ok(partial.plans.every(p=>p.status!=='违反'))
  const trial=solve({...wire,LAYERS:1,NC:3,DWIRE:1,SLOT_LINER:0,SLOT_COAT:0,SLOT_TOP:1.8,SLOT_HEIGHT:1.7},kind)
  assert.equal(trial.slot.current.packing.ok,false)
  assert.ok(trial.plans.every(p=>p.status==='待核实'&&check(p,'待核实',/试排/)))
  const preview=solve({...wire,DWIRE:undefined},kind)
  assert.ok(preview.slot.preview)
  assert.ok(preview.plans.every(p=>p.status!=='违反'))

  // The same 25 mm stator tooth circle can be inferred from either rotor.
  const teeth={...wire,POLES:10,Q:12,SLOT_OPEN:8}
  for(const [rotor,dims] of [['inner',{DR:24,GAP:.5}],['outer',{DRI:26,GAP:.5}],
      ['inner',{DI:range(24,40),DR:24,GAP:.5}],['outer',{DS:25}]]){
    const s=solve({...teeth,...dims},kind,rotor)
    assert.ok(s.slot.current.ok)
    assert.ok(s.plans.every(p=>p.status==='违反'&&check(p,'违反',/槽距 6\.54498 mm/)))
  }
  assert.ok(check(solve({...teeth,DI:range(25,40)},kind).slot,'有条件',/槽距/))
  assert.ok(check(solve({...teeth,DI:40},kind).slot,'通过',/槽距/))
  assert.ok(!solve({...teeth},kind).slot.checks.some(c=>/槽距/.test(c.text)))
}
assert.ok(!solve({...wire,DI:25,Q:12,SLOT_OPEN:8},'axial').slot.checks.some(c=>/槽距/.test(c.text)))

// 628.319 W shaft output plus 675 W copper requires more than 48 V x 20 A.
for(const kind of ['pmsm','bldc']){
  const input={TN:2,NN:3000,ROUTE:'direct',M:3,CONN:'Y',IP:15,RPH:1,ILIM:20,
    [kind==='pmsm'?'UN':'UDC']:48}
  for(const SAME_WORK of [undefined,'no',true]){
    const s=solve({...input,SAME_WORK},kind)
    assert.equal(s.inferred.PCU,675)
    assert.notEqual(s.plans[0].status,'违反')
    assert.ok(s.tips.some(t=>/同一工况/.test(t)))
    assert.equal(item(s.plans[0],'连续输入功率下界'),undefined)
  }
  const confirmed=Object.freeze({...input,SAME_WORK:'yes'})
  for(const extra of [{},{RPH:undefined,LPH:.01,TAUE:.01},{RPH:undefined,RLL:2},
    {IP:undefined,RPH:undefined,PCU:675},{IP:range(14,15),ILIM:range(19,21)}]){
    const s=solve({...confirmed,...extra},kind)
    assert.deepEqual(s.issues,[])
    assert.equal(s.plans[0].status,'违反')
    assert.ok(check(s.plans[0],'违反',/铜耗.*超过供电上限/))
  }
  assert.equal(item(solve(confirmed,kind).plans[0],'连续输入功率下界').value,'1303.32')
  assert.ok(check(solve({...confirmed,IP:range(5,15)},kind).plans[0],'有条件',/铜耗/))
  assert.ok(check(solve({...confirmed,IP:10,EDRIVE:75},kind).plans[0],'通过',/铜耗/))
  assert.ok(check(solve({...confirmed,NN:0,ILIM:10},kind).plans[0],'违反',/铜耗/))
}
const routes=solve({PN:600,NN:3000,UN:48,ILIM:20,PCU:300,SAME_WORK:'yes',GMIN:80,GMAX:80})
assert.deepEqual(routes.plans.map(p=>item(p,'连续输入功率下界').value),['900','1050'])
assert.deepEqual(routes.plans.map(p=>p.status),['有条件','违反'])
assert.equal(item(solve({PN:600,PCU:300,SAME_WORK:'yes',BV_RATED:40,ILIM:20},'bldc').plans[0],'连续输入功率下界'),undefined)

// Both power/loss pairs determine efficiency without using the same original
// measurement twice. Interval extremes are paired in opposite directions.
const eta=values=>interval.calculate('efficiency',values).paths.filter(p=>p.id==='ETA')
for(const [values,lo,hi] of [
  [{PIN:1000,PLOSS:100},.9,.9],[{POUT:900,PLOSS:100},.9,.9],
  [{PIN:range(900,1000),PLOSS:range(50,100)},1-100/900,.95],
  [{POUT:range(800,900),PLOSS:range(50,100)},800/900,900/950],
  [{POUT:0,PLOSS:5},0,0],[{PIN:100,PLOSS:0},1,1]
]){
  const paths=eta(values)
  assert.equal(paths.length,1)
  const p=paths[0]
  assert.ok(Math.abs(p.lo-lo)<1e-12&&Math.abs(p.hi-hi)<1e-12)
  assert.deepEqual(p.deps.map(d=>d.id).sort(),Object.keys(values).sort())
}
for(const values of [{PIN:0,PLOSS:0},{POUT:0,PLOSS:0},{POUT:range(0,10),PLOSS:range(0,3)}])
  assert.deepEqual(eta(values),[])
console.log('Design guards passed: poles, gearing, slot limits, pitch, copper budget and efficiency')
