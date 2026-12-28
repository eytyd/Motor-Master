// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const E=require('./engine.js')
const J=require('./joint.js')
const B=require('./battery.js')
const R=(lo,hi)=>({lo,hi})
assert.deepEqual(B.read({U0:3.45,BV_MAX:0,UN:2,UDC:'foo'}),{U0:3.45})
assert.deepEqual(B.voltage(R(4,6),3.7),R(14.8,22.2))
assert.deepEqual(B.series(R(16.8,25.2),4.2),R(4,6))
assert.deepEqual(B.voltage(R(4,null),3.7),R(14.8,null))
for(const cell of [3.2,3.7,3.85,4.2,4.35]){
  const cells={BV_MAX:cell}
  for(let count=1;count<=100;count++){
    const voltage=B.voltage(count,cell)
    assert.deepEqual(B.errors({BV_MAX:voltage},cells),{})
    assert.equal(B.series(voltage,cell),count)
  }
  for(const count of [0,-1,3.5,R(2,5.5)]){
    const values={KV:1000,BV_MAX:B.voltage(count,cell)}
    const inputErrors=B.errors(values,cells)
    assert.ok(inputErrors.BV_MAX)
    const result=E.solve({models:[],samples:[]},{},values,'bldc',{inputErrors})
    assert.ok(!result.byId.N0&&!result.known.BV_MAX&&result.invalid.BV_MAX)
  }
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b)
function solve(values,kind='bldc'){
  const core=E.solve({models:[],samples:[]},{},values,kind)
  return {...core,joint:J.solve(core.known,kind,core)}
}
function valid(values,kind){
  const r=solve(values,kind)
  assert.deepEqual(r.issues,[])
  assert.deepEqual(r.joint.issues,[])
  return r
}

// Each supply scenario gives a terminal speed estimate, never a measurement.
const supplies=['UDC','BV_RATED','BV_MAX','U0']
for(const id of supplies){
  const r=valid({KV:R(100,110),[id]:R(22,24),TN:2,POLES:4})
  const n=r.byId.N0
  assert.equal(n.kind,'候选')
  assert.deepEqual(n.value,R(2200,2640))
  assert.deepEqual(n.nodes[0].deps.map(p=>p.id),['KV',id])
  assert.ok(!r.joint.ranges.N0)
  for(const key of ['NN','N','PN','FN','F','KV0','POUT','PDC','P0DC'])
    assert.ok(!r.byId[key]&&!r.joint.ranges[key],id+' should not infer '+key)
}
const multi=valid({KV:100,UDC:R(22,24),BV_RATED:23,BV_MAX:25,U0:23})
assert.deepEqual(multi.byId.N0.segments,[R(2200,2400),R(2300,2300),R(2500,2500),R(2300,2300)])
assert.deepEqual(multi.byId.N0.nodes.map(n=>n.deps[1].id),supplies)
assert.equal(multi.byId.N0.value,null)
const loaded=valid({KV:100,BV_RATED:48,PN:200*Math.PI,TN:2})
close(loaded.byId.NN.value,3000)
close(loaded.byId.N0.value,4800)

// Actual no-load data stay independent of the rated and loaded operating points.
const measured=valid({KV:110,N0:2250,U0:25,I0:.4,UDC:24,IDC:12})
for(const [id,x] of Object.entries({N0:2250,KV0:90,P0DC:10,PDC:288})){
  close(measured.byId[id].value,x)
  close(measured.joint.ranges[id].lo,x)
}
assert.equal(measured.byId.N0.nodes.filter(p=>p.source==='候选').length,2)
assert.equal(valid({KV0:90,U0:25}).byId.N0.value,2250)
const reverse=valid({KV:110,N0:2250,KV0:90,I0:.4})
assert.equal(reverse.byId.U0.value,25)
assert.equal(reverse.byId.P0DC.value,10)
assert.equal(reverse.byId.N0,undefined) // no circular self-check
const power=valid({I0:R(.4,.5),P0DC:10,KV:100})
assert.deepEqual(power.byId.U0.value,R(20,25))
assert.deepEqual(power.byId.N0.value,R(2000,2500))
close(valid({U0:25,P0DC:10}).byId.I0.value,.4)
assert.equal(valid({U0:24,I0:0}).byId.P0DC.value,0)
assert.equal(valid({I0:0,P0DC:0}).byId.U0,undefined)
assert.equal(valid({KV:100,N0:2250}).byId.U0,undefined)
assert.equal(valid({KV:100,I0:1,UDC:24}).byId.P0DC,undefined)
assert.equal(valid({KV:100,N0:2250,UDC:24}).byId.KV0,undefined)

// Use phase values in SI. Do not substitute line-to-line resistance or d/q axes.
for(const kind of ['im1','im3','pmsm','syn','step','axial','linear','bldc']){
  const rl=valid({LPH:R(.0001,.0002),RPH:R(.05,.1)},kind)
  for(const result of [rl.byId.TAUE,rl.joint.ranges.TAUE]){
    close(result.lo,.001)
    close(result.hi,.004)
  }
  close(valid({TAUE:.002,RPH:.1},kind).byId.LPH.value,.0002)
  close(valid({TAUE:.002,LPH:.0002},kind).byId.RPH.value,.1)
}
assert.equal(valid({LPH:.001,RPH:.2},'dc').byId.TAUE,undefined)
assert.equal(valid({LPH:.001,RLL:.2}).byId.TAUE,undefined)
assert.equal(valid({RPH:.2,SY_LD:.001},'pmsm').byId.TAUE,undefined)
assert.equal(valid({U0:24,I0:3},'pmsm').byId.P0DC,undefined)

// Keep the no-load AC test in VA and the brushed test at the armature.
for(const kind of ['im1','im3','pmsm','syn','axial','dc']){
  const dc=kind==='dc',u=dc?'DC_U0':'AC_U0',p=dc?'DC_P0':'AC_S0'
  const k=dc||kind==='im1'?1:Math.sqrt(3)
  const run=valid({[u]:R(20,25),I0:R(2,3),U0:48},kind)
  for(const d of [run.byId[p],run.joint.ranges[p]]){
    close(d.lo,40*k)
    close(d.hi,75*k)
  }
  for(const id of ['PIN','PIN_N','PN','SAPP','PDC','P0DC','DC_PA','PLOSS',dc?'AC_S0':'DC_P0'])
    assert.ok(!run.byId[id]&&!run.joint.ranges[id],kind+' should not infer '+id)
  for(const [v,id,value] of [[{[p]:60*k,I0:2},u,30],[{[u]:30,[p]:60*k},'I0',2],[{[u]:30,I0:0},p,0]]){
    const r=valid(v,kind)
    close(r.byId[id].value,value)
    close(r.joint.ranges[id].lo,value)
  }
  assert.equal(valid({[p]:0,I0:0},kind).byId[u],undefined)
  assert.equal(solve({[p]:10,I0:0},kind).joint.status,'infeasible')
  assert.ok(solve({[u]:0},kind).invalid[u])
}
assert.equal(valid({AC_U0:24,I0:2,M:5},'pmsm').byId.AC_S0,undefined)
close(valid({AC_U0:24,I0:2,M:R(1,3)},'pmsm').byId.AC_S0.value,48*Math.sqrt(3))
assert.equal(valid({AC_U0:12,DC_U0:24,I0:1}).byId.P0DC,undefined)
for(const key of ['U0','BV_RATED','BV_MAX','LPH','RPH','TAUE','KV0','N0'])
  assert.ok(solve({[key]:0}).invalid[key])
for(const values of [
  {U0:20,I0:0,P0DC:10},{U0:20,N0:1800,KV0:100},
  {LPH:.001,RPH:.2,TAUE:.001},{BV_RATED:24,BV_MAX:22},
  {UDC:25,BV_MAX:24},{U0:25,BV_MAX:24},{I0:.4,P0DC:10,BV_MAX:24}
]){
  const r=solve(values)
  assert.ok(r.issues.length,JSON.stringify(values))
  assert.equal(r.joint.status,'infeasible')
}
const limited=valid({U0:R(22,25),BV_MAX:24,I0:1})
assert.equal(limited.joint.ranges.P0DC.hi,24)
assert.ok(limited.tips.some(x=>x.includes('最高母线电压')))

// Catalog limits are retained for separate review, never as working inputs.
const limits={BIMAX:R(15,20),BPMAX:500,BI_SEC:5,BP_SEC:R(10,30),BI_KIND:'motor',BP_KIND:'shaft'}
const working={KV:100,UDC:24,KT:.2,IDC:30,IKT:35,NN:3000,TN:2}
const original=valid(working)
const review=valid({...working,...limits})
assert.deepEqual(review.known,{...working,...limits})
assert.deepEqual(review.byId,original.byId)
assert.deepEqual(review.joint,original.joint)
assert.deepEqual(review.match,original.match)
assert.deepEqual(valid(limits).joint.ranges,{})
assert.deepEqual(valid(limits).byId,{})
assert.deepEqual(J.solve({...limits,BI_KIND:7,BP_KIND:{}},'bldc'),J.solve({},'bldc'))
const mixed=solve({BIMAX:0,BI_KIND:'motor',BPMAX:500,BP_KIND:'phase',BI_SEC:R(1,2)})
assert.deepEqual(mixed.known,{BI_KIND:'motor',BPMAX:500,BI_SEC:R(1,2)})
assert.deepEqual(Object.keys(mixed.invalid).sort(),['BIMAX','BP_KIND'])
for(const kind of ['dc','pmsm','im1','im3','syn','axial','linear','step','unknown']){
  assert.deepEqual(valid({...limits,BP_KIND:'bogus',BIMAX:-1},kind).known,{})
}
for(const area of ['est','design']){
  for(const BI_KIND of ['bus','motor','phase'])for(const BP_KIND of ['bus','shaft']){
    const data={...limits,BI_KIND,BP_KIND}
    assert.deepEqual(E.check(data,area),{known:data,invalid:{}})
  }
  assert.deepEqual(E.check({BI_KIND:null,BP_KIND:'',BIMAX:{lo:null,hi:null}},area),{known:{},invalid:{}})
  function reject(id,x){
    const data={[id]:x},r=area==='est'?solve(data):E.check(data,area)
    assert.ok(r.invalid[id],id+' should reject '+String(x))
    assert.deepEqual(r.known,{})
  }
  for(const id of ['BIMAX','BPMAX','BI_SEC','BP_SEC'])
    for(const x of [0,-1,Infinity,NaN,'5','bad',true,{},[1,2],R(2,1),R(0,1),R(1,null),R(1,Infinity)])reject(id,x)
  for(const id of ['BI_KIND','BP_KIND'])
    for(const x of [1,'BUS','bus ',false,R(1,2),['bus'],{},id==='BI_KIND'?'shaft':'phase'])reject(id,x)
}
console.log('无刷多电压独立推速、交直流空载试验、相绕组反算、区间及厂商上限输入隔离校核通过。')
