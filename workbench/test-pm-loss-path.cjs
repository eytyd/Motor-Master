// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const path=require('./pm-loss-path.js'),L=require('./pm-losses.js')
const M=require('./pm-design.js'),materials=require('./pm-materials.js')
const near=(a,b,t=2e-11)=>assert.ok(Math.abs(a-b)<t*Math.max(1,Math.abs(b)),a+' vs '+b)
const length={g:{rotor:'inner',bore:60,slotDepth:12,Q:18},stack:40,pitch:1,mlt:120}
for(const rotor of ['inner','outer']){
  const args={...length,g:{...length.g,rotor}}
  const baseline=path.length(args)
  near(baseline.arc,80+Math.PI**2*(rotor==='inner'?72:48)/18)
  for(const extra of [-2,0,7]){
    const z=path.length({...args,extra})
    assert.ok(z.ok)
    near(z.mm,120+extra)
    near(z.arc,baseline.arc)
    const corrected=path.length({...args,extra:baseline.arc-120})
    near(corrected.mm,baseline.arc)
  }
}
for(const patch of [{g:null},{g:{}},{extra:-16},{extra:'0'},{extra:NaN},{extra:Infinity},
  {extra:-120},{pitch:0},{pitch:18},{pitch:.5},{stack:-1},{mlt:0},{mlt:null}]){
  assert.deepEqual(path.length({...length,...patch}),{ok:false,mm:null,arc:null})
}
const rows=[100,200,400,800,1600].flatMap(f=>[.05,.5,1,1.5,2].map(b=>[f,b,f*.1*b*b]))
const settings={source:'synthetic p=0.1fB²',density:7650,frictionTorque:.002,windageRef:.55,lossTable:rows}
let fixture
for(const key of ['servo','air'])for(const slotShape of ['rect','u','trap']){
  const inputs={...M.presets[key],slotShape,magneticModel:'bh',material:materials.example,magnetTemp:60}
  if(key==='air')inputs.watts=200
  const o=M.generate(inputs),a=o.candidates[0]
  assert.ok(a,JSON.stringify([key,slotShape,o.errors,o.rejected]))
  const {g,circuit,loaded}=a
  const args={g,settings,toothB:loaded.toothB,statorB:loaded.statorB,hz:a.result.hz,rpm:o.x.rpm}
  const full=L.solve(args)
  const part={...args,lossModel:'distributed',toothPath:circuit.toothPath}
  const result=L.solve(part)
  assert.ok(full.ok&&result.ok)
  assert.equal(full.distribution,undefined)
  assert.equal(result.distribution,'distributed')
  assert.equal(result.mode,'table')
  near(result.peakToothIron,full.toothIron)
  near(result.yokeIron,full.yokeIron)
  near(result.toothMass,full.toothMass)
  near(result.mechanical,full.mechanical)
  near(result.total,result.toothIron+result.yokeIron+result.mechanical)
  assert.ok(result.toothIron<full.toothIron)
  assert.ok(result.minToothB>0&&result.minToothB<loaded.toothB)
  const s1=circuit.toothPath.reduce((s,[dl,r])=>s+dl*r,0)
  const s2=circuit.toothPath.reduce((s,[dl,r])=>s+dl/r,0)
  near(result.toothIron,full.toothIron*s1/s2)
  const one=L.solve({...part,toothPath:[[g.slotDepth/1000,1]]})
  near(one.total,full.total)
  const stop=L.solve({...part,hz:0,rpm:0})
  near(stop.total,0)
  near(stop.peakToothIron,0)
  near(L.solve({...part,toothB:0}).toothIron,0)
  // Two equal lengths, width ratio 1:2. The second part has twice the
  // mass and one quarter of the specific loss. Total = (1+2/4)/3.
  const dl=g.slotDepth/2000
  const two=L.solve({...part,toothPath:[[dl,1],[dl,.5]]})
  near(two.toothIron,full.toothIron/2)
  near(two.minToothB,loaded.toothB/2)
  fixture=part
}
const {g}=fixture,dl=g.slotDepth/1000
for(const toothPath of [[],null,{},[null],[[dl]],[[dl,NaN]],[[dl,2]],[[dl,-1]],
   [[dl/2,1]],[[dl,1],[0,.1]],[[dl,1],[-dl,.3]],Array(4100).fill([dl/4100,1])]){
  assert.deepEqual(L.solve({...fixture,toothPath}).errors,['geometry'])
}
assert.deepEqual(L.solve({...fixture,settings:L.example}).errors,['geometry'])
for(const [toothB,ratio] of [[2.1,.1],[1,.01]]){
  const result=L.solve({...fixture,toothB,toothPath:[[dl,ratio]]})
  assert.deepEqual(result.errors,['tableTooth'])
  near(result.value,toothB>2?toothB:toothB*ratio)
}
const C=require('./pm-load-check.js')
for(const key of ['servo','air']){
  const data={...M.presets[key],magneticModel:'bh',material:materials.example,magnetTemp:60,
    watts:key==='air'?200:500,losses:L.tableExample,lossModel:'distributed'}
  const q=M.generate(data),a=q.candidates[0]
  assert.ok(a,JSON.stringify([q.errors,q.rejected]))
  assert.equal(a.losses.distribution,'distributed')
  assert.ok(a.losses.toothIron<a.losses.peakToothIron)
  const fixed={...data,...M.freeze(a)}
  const b=M.generate({...fixed,turnExtra:2}).candidates[0]
  near(b.mlt,a.mlt+2)
  near(b.mltArc,a.mltArc)
  near(b.R20/a.R20,b.mlt/a.mlt)
  near(b.resistance/a.resistance,b.mlt/a.mlt)
  near(b.result.copper,3*b.resistance*b.result.current**2)
  assert.notEqual(b.inductances.end,a.inductances.end)
  const cases=C.evaluate(C.example(fixed,a))
  assert.equal(cases.points.length,3)
  for(const p of cases.points){
    assert.deepEqual(p.errors,[])
    assert.equal(p.losses.distribution,'distributed')
    near(p.result.motorPower*(1-p.result.efficiency),p.result.copper+p.losses.total)
  }
  for(const patch of [{fieldModel:'polar'},{losses:L.example},{losses:null},{magneticModel:'linear'}]){
    assert.ok(M.generate({...fixed,...patch}).errors.length)
  }
  assert.equal(M.generate({...fixed,turnExtra:-a.mlt}).candidates.length,0)
}
console.log('Turn corrections and mass-weighted stator loss integration passed')
