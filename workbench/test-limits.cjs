// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const {evaluate}=require('./limits.js')
const E=require('./engine.js')
const H=require('./profiles.js')
const D=require('./drive-design.js')
const R=(lo,hi)=>({lo,hi})
const declared={BV_MAX:25.2,BIMAX:40,BPMAX:900}
const both={...declared,BI_KIND:'bus',BP_KIND:'bus',BI_SEC:30,BP_SEC:30}
const metric=(s,label)=>s.metrics.find(m=>m.label===label)?.value
const failed=s=>s.checks.filter(c=>c.status==='违反')
const core=data=>E.solve({samples:[],models:[]},{},data,'bldc')
const unknown=evaluate(declared)
assert.equal(unknown.active,true)
assert.deepEqual(unknown.metrics.map(m=>m.value),['25.2','40','900'])
assert.ok(unknown.checks.some(c=>c.status==='待核实'))
assert.equal(evaluate({UDC:48,IDC:10,KV:100}).active,false)
assert.ok(!core(declared).results.length)
assert.deepEqual(core(declared).known,declared)
const columns=H.primary('bldc')
assert.equal(new Set(columns).size,columns.length)
for(const id of Object.keys(both)){
 assert.ok(columns.includes(id))
 assert.ok(D.fields('bldc').some(f=>f.id===id))
}
const dc=evaluate(both)
assert.equal(metric(dc,'直流输入功率上界'),'900')
assert.equal(metric(dc,'最高电压下的电流上界'),'35.7143')
assert.equal(metric(evaluate({...both,BIMAX:30}),'直流输入功率上界'),'756')
assert.equal(metric(evaluate({...both,UDC:20}),'直流输入功率上界'),'800')
assert.equal(metric(evaluate({...both,UDC:R(20,25)}),'当前母线电压下的电流上界'),'36–40')
assert.equal(metric(evaluate({...both,UDC:R(20,25)}),'直流输入功率上界'),'800–900')
assert.equal(metric(evaluate({...both,BIMAX:R(25,42),BPMAX:R(830,900)}),'直流输入功率上界'),'630–900')
for(const t of [null,10,R(15,30)]){
 const separate=evaluate({...both,BI_SEC:t})
 assert.equal(metric(separate,'直流输入功率上界'),undefined)
 assert.ok(separate.notes.some(n=>n.includes('分别核对')))
}
for(const k of ['PN','NN','TN','PDC','POUT','TEM','IKT','N','IDC','UDC','INOM','UN'])
 assert.equal(core({...both,KV:920,KT:.1}).byId[k],undefined,k)
assert.equal(core({...both,KV:920}).byId.N0.value,23184)
assert.equal(failed(evaluate({...both,UDC:24,IDC:41})).length,2)
assert.equal(failed(evaluate({...both,UDC:24,IDC:37.5})).length,0)
assert.equal(failed(evaluate({...both,UDC:24,IDC:R(37,42)})).length,0)
assert.equal(failed(evaluate({...both,BI_KIND:'phase',BP_KIND:'shaft',UDC:24,IDC:50})).length,0)
assert.equal(failed(evaluate({...both,BI_KIND:'motor',BP_KIND:'shaft',IKT:41,POUT:910})).length,2)
assert.equal(metric(evaluate({...both,KT:.05,BI_KIND:'motor'}).torque,'最大电磁转矩'),'2')
assert.equal(metric(evaluate({...both,KT:.05,BI_KIND:'phase'}).torque,'最大电磁转矩'),undefined)
for(const key of ['BI_SEC','BP_SEC','BIMAX','BPMAX']){
 for(const bad of [0,-1,Infinity,R(12,1),R(0,10)]){
  assert.ok(core({...both,[key]:bad}).invalid[key])
 }
}
console.log('厂家上限、端口、时限与实际工况隔离测试通过。')
