// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const {strict:assert}=require('node:assert')
const {solve}=require('./winding-layout.js')
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' differs from '+b)
const base={Q:12,POLES:10,M:3,PITCH:1,LAYERS:2,BRANCH:1}
function valid(values){
  const params={...base,...values}
  const r=solve(Object.freeze(params))
  assert.ok(r.ok,JSON.stringify([params,r.issues]))
  assert.equal(r.coils.length,r.Q*r.LAYERS/2)
  assert.equal(r.sequence.length,r.Q)
  assert.equal(r.slots.length,r.Q)
  assert.ok(r.slots.every(s=>s.top!=='-'&&(s.bottom==='-')===(r.LAYERS===1)))
  assert.ok(r.kw>0&&r.kw<=1)
  near(r.kw,r.kd*r.kp)
  for(const c of r.coils){
    assert.equal(c.end,1+(c.start-1+r.PITCH)%r.Q)
    const a=c.sign===1?c.phase:c.phase.toLowerCase()
    const b=c.sign===1?c.phase.toLowerCase():c.phase
    assert.equal(r.slots[c.start-1].top,a)
    assert.equal(r.slots[c.end-1][r.LAYERS===1?'top':'bottom'],b)
  }
  for(const [phase,paths] of Object.entries(r.branches)){
    const coils=r.coils.filter(c=>c.phase===phase)
    assert.equal(coils.length,r.coils.length/3)
    assert.equal(paths.length,r.BRANCH)
    assert.deepEqual(paths.flat().sort((a,b)=>a.start-b.start),coils)
    near(r.phaseKw[phase],r.kw)
    for(const {order,kw} of r.harmonics){
      // Check each parallel path with the coil-centre/pitch-factor method.
      const delta=order*Math.PI*r.POLES/r.Q
      const kp=Math.sin(delta*r.PITCH/2)
      const vectors=paths.map(path=>{
        assert.equal(path.length,coils.length/r.BRANCH)
        const xy=[Math.cos,Math.sin].map(f=>path.reduce((sum,c)=>
          sum+c.sign*kp*f(delta*(c.start-1+r.PITCH/2)),0)/path.length)
        near(Math.hypot(...xy),kw)
        return xy
      })
      for(const [x,y] of vectors){near(x,vectors[0][0]);near(y,vectors[0][1])}
    }
  }
  return r
}

const tooth=valid({BRANCH:2})
assert.equal(tooth.sequence,'AabBCcaABbcC')
assert.equal(tooth.q,2/5)
assert.equal(tooth.angle,150)
assert.equal(tooth.periods,1)
assert.equal(tooth.cogging,60)
assert.deepEqual(tooth.parallel,[1,2])
near(tooth.kw,(2+Math.sqrt(3))/4)
near(valid({POLES:14}).kw,tooth.kw)
near(valid({LAYERS:1}).kw,Math.cos(Math.PI/12))
const nine=valid({Q:9,POLES:12,BRANCH:3})
assert.deepEqual(nine.parallel,[1,3])
near(nine.kw,Math.sqrt(3)/2)
assert.equal(nine.periods,3)
assert.equal(nine.cogging,36)
const full=valid({Q:36,POLES:4,PITCH:9,BRANCH:4})
assert.deepEqual(full.parallel,[1,2,4])
near(full.kw,Math.sin(Math.PI/6)/(3*Math.sin(Math.PI/18)))
near(valid({Q:36,POLES:4,PITCH:8}).kw,full.kw*Math.cos(Math.PI/18))
near(valid({Q:36,POLES:4,PITCH:9,LAYERS:1,BRANCH:2}).kw,full.kw)
near(valid({Q:15,POLES:4,PITCH:3}).kw,0.9098541072587066)
assert.equal(solve({Q:36,POLES:4}).PITCH,9)
valid({Q:24,POLES:14,PITCH:6,LAYERS:1})
valid({Q:360,POLES:358})
const flipped=valid({sequence:'AacCBb aACcbB'})
near(flipped.kw,tooth.kw)
assert.ok(flipped.notes.some(s=>s.includes('相序')))
valid({LAYERS:1,sequence:'A-b-C-a-B-c-'})
for(const value of [null,{},0,Infinity,'12',{lo:12,hi:12},1e7]){
  assert.equal(solve(value).ok,false)
  assert.equal(solve({...base,Q:value}).ok,false)
}
for(const bad of [{Q:8},{Q:363},{Q:12,POLES:6},{POLES:3},{POLES:0},{POLES:24},{M:2},
   {LAYERS:3},{Q:9,LAYERS:1},{PITCH:0},{PITCH:7},{PITCH:1.5},{PITCH:4,LAYERS:1},
   {sequence:'AAAAAAAAAAAA'},{sequence:'AaBbcC'},
   {sequence:'AabBCcaABbc!'}, {sequence:'aabBCcaABbcC'},
   {sequence:'AabBCc------',LAYERS:1},{sequence:'------------',LAYERS:1}]){
  const r=solve({...base,...bad})
  assert.equal(r.ok,false,JSON.stringify(bad))
  assert.ok(r.issues.length>0&&!r.coils.length)
}
for(const BRANCH of [0,1.5,3,4]){
  const r=solve({...base,BRANCH})
  assert.equal(r.ok,false)
  assert.deepEqual(r.parallel,[1,2])
  assert.deepEqual(r.branches,{})
  assert.equal(r.kw,tooth.kw)
}
console.log('Winding layout: phase belts, spans, phasors, branches and custom sequences passed')
