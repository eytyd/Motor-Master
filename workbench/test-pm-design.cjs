// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design.js')
const section=require('./pm-section.js')
const layout=require('./winding-layout.js')
const geometry=require('./slot-geometry.js')
const {generate,freeze,presets}=D
const pi=Math.PI
function near(a,b){
  assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),a+' vs '+b)
}
function accepted(input,min=1){
  const r=generate(input)
  assert.deepEqual(r.errors,[])
  assert.ok(r.candidates.length>=min,JSON.stringify(r.rejected))
  assert.ok(r.shapes>0&&r.checked>=r.passed)
  assert.ok(r.passed>=r.candidates.length)
  assert.equal(new Set(r.candidates.map(a=>a.id)).size,r.candidates.length)
  return r
}
function denied(input,why){
  const r=generate(input)
  assert.deepEqual(r.candidates,[])
  assert.equal(r.passed,0)
  const reason=[...r.errors,...Object.keys(r.rejected)].join(' ')
  assert.match(reason,why)
  assert.doesNotMatch(reason,/NaN|Infinity|undefined/)
  return r
}
function validatePoint({x,reserve},a){
  const {g,result:r}=a
  assert.equal(r.ok,true)
  assert.equal(g.structure,'spm')
  assert.ok(g.od+2*reserve<=x.dia+1e-8)
  assert.ok(g.hollow>=0&&g.hollow<g.shaft&&g.shaft<g.bore&&g.bore<g.od)
  assert.ok(g.gap>0&&g.magnet>0&&g.slotWidth>=g.opening&&g.opening>=a.wire+2*x.coat-1e-10)
  assert.ok(g.stack>0&&g.stack<=(x.stackMax??2000))
  assert.ok(g.Q%3===0&&g.poles%2===0)
  if(g.rotor==='outer'){
    near(g.od,g.bore+2*(g.gap+g.magnet+g.back))
    assert.ok(g.bore-2*(g.slotDepth+g.yoke)>=g.shaft-1e-8)
  }else{
    near(g.od,g.bore+2*(g.slotDepth+g.yoke))
    assert.ok(g.bore-2*(g.gap+g.magnet+g.back)>=g.shaft-1e-8)
  }
  assert.ok(a.toothB>0&&a.toothB<=1.95&&a.yokeB>0&&a.yokeB<=1.9)
  const w=layout.solve({Q:g.Q,POLES:g.poles,BRANCH:a.branch,PITCH:a.pitch,LAYERS:2})
  assert.ok(w.ok)
  near(w.kw,a.kw)
  assert.equal(a.series,w.branches.A[0].length*a.turns)
  assert.equal(a.series*a.branch*3,g.Q*a.turns)
  const cavity=D.cavity(x,g),coated=a.wire+2*x.coat,perSlot=2*a.strands*a.turns
  assert.ok(geometry.pack(cavity,{d:coated},perSlot).ok)
  near(a.fill,100*perSlot*pi*coated**2/4/cavity.net)
  assert.ok(a.fill<=x.fill+1e-9)
  const area=pi*(a.wire/2)**2*a.strands
  near(a.J,r.current/a.branch/area)
  assert.ok(a.J<=x.jMax+1e-9)
  near(a.R20,0.01724*a.mlt/1000*a.series/(a.branch*area))
  near(a.resistance,a.R20*(1+0.00393*(x.temp-20)))
  near(r.copper,3*r.current**2*a.resistance)

  // Reconstruct the fundamental from phase flux linkage and electrical speed.
  const omega=x.rpm*pi/30,we=omega*g.poles/2
  near(r.hz,we/(2*pi))
  const phasePeak=we*a.phi*a.series*a.kw
  near(r.emf,phasePeak*(a.control==='foc'?Math.sqrt(1.5):pi*pi/6))
  near(r.emf,a.ke*x.rpm/1000)
  near(r.torque*omega,x.watts)
  near(r.electromagneticTorque*omega,x.watts+x.otherLoss)
  near(r.busCurrent*x.bus,x.watts+x.otherLoss+r.copper+r.driveLoss)
  near(r.systemEfficiency,r.efficiency*x.driveEff/100)
  near(r.available,x.bus*x.util/100/(a.control==='foc'?Math.SQRT2:1))
  near(r.margin,r.available-r.voltage)
  assert.ok(r.margin>=-1e-10)
  for(const [v,lim] of [[r.hz,x.hzLimit],[r.current,x.phaseLimit],[r.busCurrent,x.busLimit]])
    if(lim!=null)assert.ok(v<=lim+1e-10)
}

// Exercise the two rotor orientations, both controls, and the hollow-shaft
// variant. Freezing the winner must reproduce it without searching other wires.
for(const [name,rotor,control] of [['servo','inner','foc'],['air','outer','six'],['torque','inner','foc']]){
  const input=Object.freeze({...presets[name]})
  const r=accepted(input,3)
  assert.deepEqual(generate(D.clean(input)),r)
  assert.equal(r.reserve===0,input.mount==='bare')
  for(const a of r.candidates){
    assert.equal(a.g.rotor,rotor)
    assert.equal(a.control,control)
    assert.equal(a.g.hollow,input.hollow)
    assert.ok(D.wireList.includes(a.wire))
    validatePoint(r,a)
  }
  const a=r.candidates[0]
  assert.match(section.svg(a.g),/data-part="magnets"/)
  const fixed=accepted({...input,...freeze(a)})
  assert.equal(fixed.checked,1)
  assert.deepEqual(fixed.candidates,[a])
}
const comparison={control:'auto',rotor:'auto'}
denied({speedLimit:2999},/轴限速/)
denied({bore:60,rotorLimit:58,gap:.5},/直径超限/)
for(const a of accepted({speedLimit:3000,rotorLimit:50}).candidates)assert.ok(a.g.bore-2*a.g.gap<=50+1e-8)
for(const p of [presets.servo,presets.air,presets.torque,presets.flat,presets.vee]){
  const mix=accepted({...p,slotShape:'auto',wedge:.15},3)
  assert.deepEqual(new Set(mix.candidates.map(a=>a.g.slotShape)),new Set(['rect','trap','u']))
  for(const a of mix.candidates){
    if(!mix.ipm)validatePoint(mix,a)
    const fixed=accepted({...mix.x,...freeze(a)})
    assert.deepEqual(fixed.candidates,[a])
    assert.equal(a.g.wedge,.15)
  }
}
denied({...presets.flat,slotShape:'trap',slotBottom:20},/槽底/)
denied({...presets.vee,slotShape:'u',slotDepth:1,slotWidth:3,opening:1},/圆底/)
denied({...presets.vee,slotShape:'rect',slotDepth:2,wedge:1.2},/槽楔/)
const all=accepted(comparison,4)
for(const a of all.candidates){
  const other=a.alternate
  assert.notEqual(other.control,a.control)
  near(other.result.torque,a.result.torque)
  near(other.result.copper,3*a.resistance*other.result.current**2)
  const replay=generate({...comparison,...freeze(a),control:other.control})
  if(other.issues.length)assert.equal(replay.candidates.length,0)
  else near(other.result.voltage,replay.candidates[0].result.voltage)
}
const sag=accepted({busMin:44})
for(const a of sag.candidates){
  near(a.result.available,44*.9/Math.SQRT2)
  near(a.nominal.available,48*.9/Math.SQRT2)
  near(a.result.voltage,a.nominal.voltage)
  near(44*a.result.busCurrent,48*a.nominal.busCurrent)
  assert.ok(a.result.margin>=0&&a.result.margin<a.nominal.margin)
}
denied({busMin:52},/最低母线/)
denied({busMin:44,busLimit:23},/母线供电/)
const torqueOnly=accepted({demand:'torque',torque:10/pi,watts:''})
near(torqueOnly.x.watts,1000)
near(torqueOnly.candidates[0].result.torque,10/pi)
denied({demand:'torque',torque:''},/转矩/)
assert.deepEqual(generate(comparison),all)
const physical=all.candidates.map(a=>{const v=freeze(a);delete v.control;return JSON.stringify(v)})
assert.equal(new Set(physical).size,physical.length)
assert.deepEqual(new Set(all.candidates.map(a=>a.g.rotor+'-'+a.control)),
  new Set(['inner-foc','inner-six','outer-foc','outer-six']))
for(const [goal,metric] of [['copper',a=>a.result.copper],['short',a=>a.g.stack],['margin',a=>-a.result.margin]]){
  const list=accepted({goal},3).candidates
  near(metric(list[0]),Math.min(...list.map(metric)))
}

// Keep user locks at full precision. The same winding may be evaluated
// under another control but must appear only once in a physical shortlist.
const picked=accepted({Q:'12',poles:10,turns:10,wire:1.4,strands:2,branch:2,hzLimit:250})
for(const a of picked.candidates){
  assert.deepEqual([a.g.Q,a.g.poles,a.turns,a.strands,a.wire,a.branch,a.series],[12,10,10,2,1.4,2,20])
  near(a.result.hz,250)
}
const reference=picked.candidates[0]
const locked=Object.freeze({...picked.x,...freeze(reference)})
assert.deepEqual(accepted(locked).candidates,[reference])
assert.deepEqual(accepted({...locked,phaseLimit:'  '}).candidates,[reference])
assert.deepEqual(accepted({...locked,fill:reference.fill,jMax:reference.J,
  phaseLimit:reference.result.current,busLimit:reference.result.busCurrent}).candidates,[reference])
const custom=accepted({...locked,wire:1.39937,gap:0.49781}).candidates[0]
assert.equal(custom.wire,1.39937)
assert.equal(custom.g.gap,0.49781)
assert.notEqual(custom.R20,reference.R20)
assert.notEqual(custom.ke,reference.ke)
assert.equal(accepted({...locked,control:'auto'}).candidates.length,1)
const six=accepted({...locked,control:'six'}).candidates[0]
near(six.R20,reference.R20)
near(six.ke/reference.ke,pi*pi/(6*Math.sqrt(1.5)))
const wound=accepted({...locked,turns:9}).candidates[0]
near(wound.ke/reference.ke,0.9)
near(wound.resistance/reference.resistance,0.9)
near(wound.inductance/reference.inductance,0.81)
const hot=accepted({...locked,temp:120,otherLoss:35})
validatePoint(hot,hot.candidates[0])
assert.ok(hot.candidates[0].result.copper>reference.result.copper)
const limit=accepted({hzLimit:300,phaseLimit:32,busLimit:25,stackMax:75})
for(const a of limit.candidates)validatePoint(limit,a)

// A locked value at the boundary already works. The search must also try
// that boundary when every unconstrained shear-based length is too long.
const compact={...presets.torque,stackMax:10}
const atLimit=accepted({...compact,stack:10})
const underLimit=accepted(compact)
assert.ok(underLimit.candidates.every(a=>a.g.stack<=compact.stackMax))
assert.ok(underLimit.candidates.some(a=>a.g.stack===10))
assert.ok(atLimit.candidates.every(a=>a.g.stack===10))
// Never round an automatically chosen OD upwards across a hard envelope.
for(const dia of [120.12345,100.00001]){
  const within=accepted({dia})
  for(const a of within.candidates)assert.ok(a.g.od+2*within.reserve<=dia+1e-12)
  const first=within.candidates[0]
  assert.deepEqual(accepted({dia,...freeze(first)}).candidates,[first])
}

// Distinguish invalid inputs, provable power / geometry conflicts and
// bounded search failures. An empty set must always carry a reason.
for(const [input,why] of [
  [{bus:''},/母线/],[{watts:-1},/轴端功率/],[{rpm:'nan'},/转速/],
  [{rotor:'invalid'},/选项/],[{Q:NaN},/槽数/],[{poles:Infinity,hzLimit:200},/总极数/],
  [{bus:0,busLimit:25},/母线/],[{driveEff:0,busLimit:25},/逆变器/],
  [{turns:[10]},/匝数/],[{wire:'1.'.padEnd(44,'0')},/裸径/],
  [{Q:11},/槽数/],[{poles:7},/总极数/],[{turns:1.5},/匝数/],
  [{poles:14,hzLimit:200},/350 Hz.*200 Hz.*1714/],[{hzLimit:50},/基波频率/],
  [{busLimit:20},/母线供电/],[{phaseLimit:0},/相电流/],
  [{Q:12,poles:10,branch:3},/支路/],[{Q:12,poles:10,pitch:7},/跨距/],
  [{hollow:20,shaft:20},/通孔/],[{shaft:93,bore:55},/轴径/],
  [{od:101},/外径/],[{od:96},/装配余量/],[{stack:100,stackMax:99},/叠长/],
  [{stackMax:1},/叠长/],[{slotDepth:48},/槽深/],
  [{...locked,turns:1400},/反电势/],[{...locked,opening:1.42},/槽口/],
  [{...locked,fill:1},/槽/],[{...locked,jMax:0.1},/电流密度/],
  [{...locked,bus:reference.result.voltage*Math.SQRT2/(locked.util/100)*.99},/电压/],[{...locked,busLimit:22},/母线电流/],
  [{...locked,phaseLimit:reference.result.current-1e-6},/相电流/]
])denied(input,why)

// Buried magnets must use their own solver and the same hard limits.
for(const kind of ['flat','vee']){
  const x={...presets[kind],hollow:8}
  const r=accepted(x,3)
  assert.equal(r.ipm,true)
  assert.ok(r.checked>=r.passed)
  for(const a of r.candidates){
    assert.equal(a.g.structure,kind)
    assert.equal(a.g.hollow,8)
    assert.equal(section.checkIPM(a.g),'')
    assert.match(section.svg(a.g),/内埋/)
    assert.ok(a.result.ok&&a.loaded.Ld>0&&a.loaded.Lq>0&&a.ke>0&&a.J>0&&a.fill>0)
  }
  denied({...x,busLimit:0},/母线供电/)
  const blocked=denied({...x,phaseLimit:0},/相电流/)
  assert.ok(section.svg(blocked.drawing.g).includes('内埋'))
  denied({...x,rotor:'outer'},/内转子/)
  denied({...x,control:'six'},/FOC/)
  denied({...x,shaft:52},/轴|磁桥/)
}
denied({...presets.vee,web:30},/磁桥/)
// Hidden fields stay in the form for later use, but cannot invalidate the
// active structure's drawing or silently constrain its operating point.
accepted({...presets.servo,vAngle:'',web:-8,bridge:''})
accepted({...presets.flat,vAngle:'',web:0})
denied({...presets.flat,pitch:-7},/跨距/)
denied({...presets.vee,vAngle:''},/夹角/)
console.log('自动设计已核对内外转子、两种驱动、锁参复算、机械与电气边界及内埋截面。')
