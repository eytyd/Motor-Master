// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./drive-design.js')
const solve=(x,kind='bldc',rotor='inner')=>D.solve(kind,x,'1s1r',rotor)
const fields=(kind,rotor)=>D.fields(kind,rotor).map(f=>f.id)
const range=(lo,hi)=>({lo,hi})
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),a+' vs '+b)
const expectHint=(x,id,value,kind='bldc',rotor='inner')=>{
  const s=solve(x,kind,rotor)
  assert.deepEqual(s.issues,[])
  assert.ok(!Object.hasOwn(x,id))
  if(typeof value==='object'){
    near(s.inferred[id]?.lo,value.lo)
    near(s.inferred[id]?.hi,value.hi)
  }else near(s.inferred[id],value)
  return s
}
const expectConflict=(x,kind='bldc')=>{
  const s=solve(x,kind)
  assert.ok(s.issues.length)
  assert.ok(s.conflicts.length)
  assert.ok(s.conflicts.every(msg=>s.issues.includes(msg)))
  assert.deepEqual(s.inferred,{})
  assert.deepEqual(s.redundant,[])
}
const expectMatch=(x,kind='bldc')=>{
  const s=solve(x,kind)
  assert.deepEqual(s.issues,[])
  assert.ok(s.redundant.length)
  for(const id of Object.keys(x))assert.ok(!Object.hasOwn(s.inferred,id))
}

const bus={BIR_KIND:'bus'}
for(const id of ['BV_RATED','INOM','PIN_N']){
  assert.ok(D.ranges('bldc').includes(id))
  for(const value of [0,-1,Infinity,range(0,2),range(3,2)])assert.ok(solve({[id]:value}).invalid[id])
}
assert.ok(!D.ranges('bldc').includes('BIR_KIND'))
assert.ok(solve({BIR_KIND:'ac'}).invalid.BIR_KIND)
assert.deepEqual(solve({BIR_KIND:'ac'}).conflicts,[])
assert.deepEqual(solve({EMF_N:range(null,5)}).conflicts,[])
assert.deepEqual(solve({NN:-1},'pmsm').conflicts,[])
expectHint({...bus,INOM:20,BV_RATED:36},'PIN_N',720)
expectHint({...bus,INOM:range(10,20),BV_RATED:36},'PIN_N',range(360,720))
expectHint({...bus,INOM:range(10,20),PIN_N:480},'BV_RATED',range(24,48))
expectHint({...bus,BV_RATED:48,PIN_N:960},'INOM',20)
expectMatch({...bus,INOM:20,BV_RATED:36,PIN_N:720})
expectConflict({...bus,INOM:20,BV_RATED:36,PIN_N:700,TN:2,NN:3000})
assert.deepEqual(solve({...bus,INOM:range(18,20),BV_RATED:36,PIN_N:range(700,740)}).redundant,[])
for(const BIR_KIND of ['','motor','phase',undefined]){
  const x={BIR_KIND,INOM:20,BV_RATED:36,BI_KIND:'bus',IKT:20,KT:.1}
  assert.deepEqual(solve(x).inferred,{})
  assert.deepEqual(solve({...x,PIN_N:500}).issues,[])
}
const nominal=solve({...bus,INOM:20,BV_RATED:36,KT:.1,KV:100,NN:3000})
assert.deepEqual(nominal.inferred,{PIN_N:720})
assert.equal(nominal.torque,undefined)
assert.deepEqual(solve({BV_MAX:48,BIMAX:30,BPMAX:1200,BI_KIND:'bus',BP_KIND:'bus'}).inferred,{})

for(const kind of ['bldc','axial','pmsm']){
  for(const id of ['EMF_LL','EMF_N','SY_KELL']){
    assert.ok(fields(kind,'outer').includes(id))
    assert.ok(D.ranges(kind).includes(id))
    assert.ok(solve({[id]:0},kind).invalid[id])
  }
  expectHint({EMF_N:3000,EMF_LL:45},'SY_KELL',15,kind,'outer')
  expectHint({SY_KELL:15,EMF_LL:range(30,45)},'EMF_N',range(2000,3000),kind)
  expectHint({SY_KELL:range(15,16),EMF_N:range(2000,3000)},'EMF_LL',range(30,48),kind)
  expectMatch({EMF_N:3000,EMF_LL:45,SY_KELL:15},kind)
  expectConflict({EMF_N:3000,EMF_LL:25,SY_KELL:15},kind)
  const isolated=solve({EMF_N:3000,KV:1000,KT:.05,UDC:48,NN:2500,N0:4800},kind)
  assert.deepEqual(isolated.inferred,{})
}
for(const kind of ['step','linear','dc','im1','im3','syn']){
  assert.ok(!fields(kind).some(id=>['EMF_N','EMF_LL','SY_KELL','BIR_KIND','PIN_N'].includes(id)))
}
for(const kind of ['bldc','pmsm','dc','im3','im1','syn','step','axial']){
  expectHint({TN:2,NN:3000},'PN',200*Math.PI,kind)
  expectHint({PN:200*Math.PI,TN:2},'NN',3000,kind)
  expectHint({PN:200*Math.PI,NN:range(1500,3000)},'TN',range(2,4),kind)
  expectMatch({TN:2,NN:3000,PN:200*Math.PI},kind)
  expectConflict({TN:2,NN:3000,PN:100},kind)
  assert.equal(solve({PN:0,NN:0},kind).inferred.TN,undefined)
}
expectHint({LN_V:1.5,LN_MASS:20,LN_ACC:2,LN_LOAD:60},'LN_FORCE',100,'linear')
expectHint({LN_V:1.5,LN_MASS:20,LN_ACC:2,LN_LOAD:60},'LN_POWER',150,'linear')
expectMatch({LN_V:1.5,LN_FORCE:100,LN_POWER:150},'linear')
expectHint({DS:60,DRI:61},'GAP',.5,'pmsm','outer')
expectHint({DR:60,GAP:.5},'DI',61)
expectMatch({DI:61,DR:60,GAP:.5})
assert.equal(solve({DI:range(59,61),DR:60}).inferred.GAP,undefined)
expectHint({LPH:.00012,RPH:.08},'TAUE',.0015)
expectHint({TAUE:.0015,RPH:.08},'LPH',.00012)
expectMatch({TAUE:.0015,LPH:.00012,RPH:.08})
expectHint({AC_U0:48,I0:2},'AC_S0',96*Math.sqrt(3),'pmsm')
expectHint({AC_U0:48,AC_S0:96},'I0',2,'im1')
expectHint({DC_P0:96,I0:2},'DC_U0',48,'dc')
expectHint({U0:48,I0:.5},'P0DC',24)
expectHint({P0DC:24,I0:.5,KV0:97.5},'N0',4680)
expectHint({P0DC:24,I0:.5,N0:4680},'KV0',97.5)
expectMatch({P0DC:24,I0:.5,U0:48})
expectConflict({P0DC:24,I0:.5,U0:42})
console.log('设计额定电流、开路反电势、独立工况、推算提示与冗余核对测试通过。')
