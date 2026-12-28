// SPDX-License-Identifier: GPL-3.0-only
// Standalone estimator checks. All sample rows below are synthetic.
'use strict'
const assert=require('node:assert/strict')
const E=require('./engine.js')
const J=require('./joint.js')
const C=require('./candidates.js')
const R=(lo,hi)=>({lo,hi})
const close=(actual,expected)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-9*Math.max(1,Math.abs(expected)),actual+' vs '+expected)
const encloses=(r,n)=>assert.ok(r&&r.lo<=n+1e-9&&r.hi>=n-1e-9,JSON.stringify(r)+' should include '+n)
function solve(kind,v,options={},db={samples:[],models:[]}){
  const out=E.solve(db,{},v,kind,options)
  const joint=J.solve(out.known,kind,out)
  return {...out,joint}
}
function valid(kind,v,options,db){
  const r=solve(kind,v,options,db)
  assert.deepEqual(r.issues,[])
  assert.deepEqual(r.joint.issues,[])
  for(const result of Object.values(r.byId)){
    assert.ok(Number.isFinite(result.lo)&&Number.isFinite(result.hi)&&result.lo<=result.hi)
    for(const node of result.nodes){
      const proof=E.explain(node)
      assert.ok(proof.every(p=>p.source==='输入'||p.formula&&p.note&&p.deps.length))
    }
  }
  return r
}

// A voltage-based ideal speed must never act as a shaft observation.
const brushless=valid('bldc',{UDC:R(46,48),IDC:15,KV:100,KT:0.1,IKT:R(18,20),N:3000})
assert.deepEqual(brushless.byId.N0.value,R(4600,4800))
assert.equal(brushless.byId.N0.kind,'候选')
assert.deepEqual(brushless.byId.PDC.value,R(690,720))
assert.deepEqual(brushless.byId.TEM.value,R(1.8,2))
for(const id of ['TN','T','POUT','PN','NN'])assert.equal(brushless.byId[id],undefined)
assert.equal(brushless.joint.ranges.N0,undefined)
assert.equal(valid('bldc',{UDC:24,IDC:4,KT:.2}).byId.TEM,undefined)
assert.equal(valid('bldc',{KV:200,IKT:3}).byId.KT,undefined)
const measured=valid('bldc',{UDC:48,KV:100,N0:4500})
assert.equal(measured.byId.N0.value,4500)
assert.equal(measured.byId.N0.conflict,false)
close(valid('bldc',{KT:.1,TEM:1.5}).byId.IKT.value,15)
assert.equal(solve('bldc',{KT:.2,TEM:1.5,IKT:10}).byId.TEM.conflict,true)
assert.ok(solve('bldc',{KV:0,KT:-1}).invalid.KV)
const brushed=valid('dc',{DC_UA:24,DC_IA:2,DC_KT:.08,DC_KN:110})
close(brushed.byId.TEM.value,.16)
assert.equal(brushed.byId.N0.value,2640)
assert.equal(brushed.byId.N0.kind,'候选')
const step=valid('step',{ST_FREQ:8000,ST_MICRO:8,ST_ANGLE:1.8})
assert.equal(step.byId.ST_NCMD.value,300)
assert.equal(step.byId.N,undefined)
assert.ok(solve('step',{ST_MICRO:2.5}).invalid.ST_MICRO)

// The two mechanical arrangements with two equal working faces produce
// equal integral estimates. Do not turn electromagnetic torque into shaft torque.
const disk={AX_RO:100,AX_RI:50,AX_SIG:15000,AX_G:.8,NN:600,TN:20,POLES:10}
const expected=15000*2*Math.PI/3*(.1**3-.05**3)
for(const [topology,faces] of [['1s1r',1],['2s1r',2],['1s2r',2]]){
  const r=valid('axial',{...disk,DI:90,DR:100,LSTACK:120},{topology})
  assert.equal(r.known.AX_N,faces)
  close(r.byId.AX_AREA.value,Math.PI*.0075)
  close(r.byId.AX_RM.value,700/9)
  close(r.byId.TEM.value,expected*faces)
  close(r.byId.PN.value,400*Math.PI)
  close(r.byId.FN.value,50)
  for(const id of ['DI','DR','GAP','SLOTPITCH','LSTACK'])assert.ok(!r.known[id]&&!r.byId[id]&&!r.joint.ranges[id])
  const inverse=valid('axial',{AX_RO:100,AX_RI:50,TEM:faces*expected},{topology})
  close(inverse.byId.AX_SIG.value,15000)
  close(inverse.joint.ranges.AX_SIG.lo,15000)
  assert.equal(inverse.byId.TN,undefined)
}
const twoRoutes=valid('axial',{...disk,KT:expected/4,IKT:4},{topology:'1s1r'})
assert.equal(twoRoutes.byId.TEM.nodes.length,2)
assert.ok(solve('axial',{...disk,AX_N:2},{topology:'1s1r'}).invalid.AX_N)
assert.ok(solve('axial',{...disk,AX_N:3}).invalid.AX_N)
assert.equal(solve('axial',{...disk,AX_N:1,TEM:300}).joint.status,'infeasible')
assert.equal(solve('axial',{AX_RO:50,AX_RI:50,AX_N:1}).joint.status,'infeasible')
const overlap=valid('axial',{AX_RO:R(80,100),AX_RI:R(70,90),AX_N:1,TEM:10})
assert.equal(overlap.byId.AX_SIG,undefined)
assert.ok(overlap.tips.some(s=>s.includes('内外半径')))
const geometry=valid('axial',{AX_RO:R(80,100),AX_RI:R(0,60),AX_N:2,AX_SIG:R(10000,16000)})
for(const ro of [80,85,90,100])for(const ri of [0,10,35,60])for(const tau of [10000,12000,16000]){
  const A=Math.PI*(ro**2-ri**2)*1e-6,rm=2/3*(ro**3-ri**3)/(ro**2-ri**2),t=2*A*tau*rm/1000
  for(const values of [geometry.byId,geometry.joint.ranges]){
    encloses(values.AX_AREA,A)
    encloses(values.AX_RM,rm)
    encloses(values.TEM,t)
  }
}

const linear=valid('linear',{LN_V:1.5,LN_MASS:20,LN_ACC:2,LN_LOAD:60,LN_KF:25,LN_CONT:80,LN_PEAK:200,
  UDC:48,IDC:4,NN:1440,T:30,FN:50,DI:20,DR:15,POLES:4})
for(const [id,n] of Object.entries({LN_FA:40,LN_FORCE:100,LN_POWER:150,IKT:4,PDC:192,ETASYS:150/192})){
  close(linear.byId[id].value,n)
  close(linear.joint.ranges[id].lo,n)
}
for(const id of ['NN','T','TN','N','POLES','FN','W','DI','DR','PN','POUT','GAP','T_MAX'])
  assert.ok(!linear.known[id]&&!linear.byId[id]&&!linear.joint.ranges[id])
const still=valid('linear',{LN_ACC:0,LN_LOAD:50,LN_KF:20,LN_V:0})
close(still.byId.IKT.value,2.5)
close(still.byId.LN_POWER.value,0)
const inverse=valid('linear',{LN_V:2,LN_POWER:200,LN_LOAD:60,LN_MASS:20,LN_KF:25})
close(inverse.byId.LN_ACC.value,2)
close(inverse.byId.IKT.value,4)
const bounded=valid('linear',{LN_V:R(1,2),LN_ACC:R(1,2),LN_MASS:R(20,30),LN_LOAD:40,LN_KF:10})
assert.deepEqual(bounded.byId.LN_FORCE.value,R(60,100))
assert.deepEqual(bounded.byId.LN_POWER.value,R(60,200))
assert.deepEqual(bounded.byId.IKT.value,R(6,10))
assert.equal(valid('linear',{LN_ACC:1,LN_MASS:20}).byId.LN_FORCE,undefined)
assert.equal(valid('linear',{LN_KF:10,IDC:4}).byId.LN_FORCE,undefined)
assert.equal(valid('linear',{LN_V:R(0,1),LN_POWER:200}).byId.LN_FORCE,undefined)
for(const input of [{LN_V:0,LN_POWER:50},{LN_FORCE:70,LN_PEAK:65},{LN_CONT:50,LN_PEAK:40},
  {LN_LOAD:50,LN_ACC:0,LN_FORCE:10},{LN_POWER:100,UDC:24,IDC:4}])
  assert.equal(solve('linear',input).joint.status,'infeasible',JSON.stringify(input))

const sample=(id,object,faces)=>({id,object,type:faces?'轴向磁通永磁同步':'径向永磁同步',category:'永磁同步及伺服',
  condition:'综合测试',locator:'模拟',evidence:'模拟',params:{Q:12,AX_N:faces,AX_G:.8,DI:60,DR:80,POLES:8}})
const db={models:[],samples:[sample('a','单面',1),sample('b','双定子',2),sample('c','双转子',2),sample('d','径向',0)]}
for(const [topology,key] of [['1s1r','a'],['2s1r','b'],['1s2r','c']]){
  const r=valid('axial',{Q:12},{topology},db)
  assert.deepEqual(r.match.matches.map(x=>x.id),[key])
  assert.ok(!r.byId.DI&&!r.byId.DR&&!r.byId.GAP)
  const plans=C.generate(db,r.known,'axial',{topology,joint:r.joint},r)
  assert.deepEqual(plans.candidates.map(x=>x.id),[key])
  assert.ok(plans.candidates[0].fields.every(x=>!['DI','DR','GAP'].includes(x.id)))
}
assert.deepEqual(valid('pmsm',{Q:12},{},db).match.matches.map(x=>x.id),['d'])
console.log('预估机型测试通过。无刷、有刷、步进、三种轴向组合、直线推力与功率、区间和样本隔离。')
