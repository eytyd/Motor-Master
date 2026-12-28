// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const L=require('./limits.js')
const E=require('./engine.js')
const peak=v=>L.evaluate(v).torque
const metric=(v,k)=>peak(v)?.metrics.find(m=>m.key===k)
const range=(lo,hi)=>({lo,hi})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b)
const motor={BIMAX:40,BI_KIND:'motor',BI_SEC:30}
const ratedK={...motor,KT:.05,KV:190}
const shaft={BPMAX:900,BP_KIND:'shaft',BP_SEC:30,N:6000}
const combo={...ratedK,...shaft}
const bus={BIMAX:40,BI_KIND:'bus',BI_SEC:30,BV_MAX:25.2}
const dc={...bus,...shaft,BP_KIND:'bus'}
const powerTorque=900*60/(2*Math.PI*6000)
assert.equal(peak({BV_MAX:25.2}),undefined)
assert.equal(metric(ratedK,'em').lo,2)
assert.equal(metric(ratedK,'em').time,'30 s')
near(metric({...motor,KV:1000},'em').hi,40*60/(2*Math.PI*1000))
assert.equal(metric({...motor,KV0:1000},'em'),undefined)
for(const BI_KIND of ['bus','phase','',undefined])
  assert.equal(metric({...ratedK,BI_KIND},'em'),undefined)
for(const BP_KIND of [undefined,''])
  assert.equal(metric({...shaft,BP_KIND},'power'),undefined)
const em=metric({...ratedK,KT:range(.03,.05),BIMAX:range(20,40)},'em')
near(em.lo,.6);near(em.hi,2)
near(metric({...motor,KV:range(500,1000)},'em').lo,40*.06/(2*Math.PI))
near(metric(combo,'power').hi,powerTorque)
near(metric(combo,'combined').lo,powerTorque)
near(metric({...combo,N:3000},'combined').hi,2)
assert.deepEqual(peak(combo).cases.map(c=>c.value),['2','1.43239','0.95493'])
assert.deepEqual(peak(combo).cases.map(c=>c.selected),[false,true,false])
for(const N of [0,-1,range(0,12),range(-5,6),undefined]){
 const v={...combo,N,NN:5000,N0:5000,BV_MAX:24}
 assert.equal(metric(v,'power'),undefined)
 assert.equal(metric(v,'combined'),undefined)
 assert.equal(metric(v,'em').lo,2)
 if(N!=null)assert.deepEqual(peak(v).cases,[])
}
for(const BI_SEC of [null,15,range(10,30)]){
 const v={...combo,BI_SEC}
 assert.equal(metric(v,'combined'),undefined)
 assert.equal(peak(v).metrics.length,2)
 assert.equal(peak({...dc,BI_SEC}).metrics.length,2)
}
const uncertain={...combo,BPMAX:range(600,900),N:range(3000,6000)}
near(metric(uncertain,'power').lo,powerTorque*2/3)
near(metric(uncertain,'combined').hi,2)
assert.match(metric(dc,'power').label,/理想/)
near(metric(dc,'power').hi,powerTorque)
near(metric({...dc,UDC:20},'power').hi,powerTorque*800/900)
near(metric({...bus,N:6000},'power').hi,powerTorque*1008/900)
near(metric({...dc,ETASYS:0},'power').hi,0)
near(metric({...dc,ETASYS:range(.8,.9)},'power').lo,powerTorque*.8)
near(metric({...shaft,ETASYS:.5},'power').hi,powerTorque)
near(metric({...dc,BP_KIND:'shaft',ETASYS:.8},'combined').hi,powerTorque*1008*.8/900)
assert.equal(peak({...combo,T:1.5}).checks[0].status,'违反')
assert.equal(peak({...motor,KV:1000,T:2}).checks[0].status,'有条件')
assert.equal(peak({...combo,T:range(1,1.6)}).checks[0].status,'有条件')
assert.deepEqual(peak({...combo,T:1}).checks,[])
const solved=E.solve({samples:[],models:[]},{},combo,'bldc')
for(const id of ['T','T_MAX','TEM','PN','NN','TN','POUT','PDC','IKT'])
  assert.equal(solved.byId[id],undefined,id)
console.log('最大转矩、电流定义、转速边界、效率、不同限时与推断隔离验证通过。')
