// SPDX-License-Identifier: GPL-3.0-only
// Synthetic, offline checks of measurement boundaries and reversible inference.
'use strict'
const assert=require('node:assert/strict')
const E=require('./engine.js'),J=require('./joint.js'),P=require('./profiles.js')
const range=(lo,hi)=>({lo,hi})
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-8*Math.max(1,Math.abs(y)),x+' vs '+y)
function solve(v,kind='bldc'){
 const out=E.solve({samples:[],models:[]},{},v,kind)
 return {...out,joint:J.solve(out.known,kind,out)}
}
function valid(v,kind){
 const out=solve(v,kind)
 assert.deepEqual(out.issues,[])
 assert.deepEqual(out.joint.issues,[])
 return out
}
function check(out,id,lo,hi=lo){
 assert.equal(out.byId[id].kind,'公式')
 for(const result of [out.byId[id],out.joint.ranges[id]]){
   near(result.lo,lo);near(result.hi,hi)
 }
}
function absent(out,...ids){
 for(const id of ids){
   assert.equal(out.byId[id],undefined,id)
   assert.equal(out.joint.ranges[id],undefined,id)
 }
}
const bus={BV_RATED:24,INOM:5,BIR_KIND:'bus'}
for(const id of [...Object.keys(bus),'ETAN','PIN_N'])assert.ok(P.profiles.bldc.plate.includes(id))
const supplied=valid(bus)
check(supplied,'PIN_N',120)
assert.equal(supplied.byId.PN,undefined)
assert.equal(supplied.byId.PN_MAX.kind,'界限')
absent(supplied,'UDC','IDC','PDC','POUT','IKT','TEM','NN','TN')
const rated=valid({...bus,ETAN:.8,NN:3000})
check(rated,'PN',96)
check(rated,'TN',96*60/(3000*2*Math.PI))
check(valid({...bus,PN:96}),'ETAN',.8)
check(valid({BIR_KIND:'bus',BV_RATED:24,PN:96,ETAN:.8}),'INOM',5)
check(valid({BIR_KIND:'bus',INOM:5,PIN_N:120}),'BV_RATED',24)
const uncertain=valid({BIR_KIND:'bus',BV_RATED:range(22,24),INOM:range(4,5),ETAN:range(.8,.9)})
check(uncertain,'PIN_N',88,120)
check(uncertain,'PN',70.4,108)
for(const BIR_KIND of ['motor','phase','',undefined]){
 const separate=valid({...bus,BIR_KIND,BI_KIND:'bus',BIMAX:20,KT:.05,ETAN:.8})
 absent(separate,'PIN_N','PN','TEM','IKT','PDC')
 // Explicit input power and system efficiency are still a valid, independent pair.
 const point=valid({BV_RATED:24,PIN_N:120,ETAN:.8,BIR_KIND})
 check(point,'PN',96)
 absent(point,'INOM')
}
const both=valid({...bus,UDC:20,IDC:3,ETAN:.8,ETASYS:.7,U0:23,I0:1})
for(const [id,value] of Object.entries({PIN_N:120,PN:96,PDC:60,POUT:42,P0DC:23}))check(both,id,value)
const redundant=valid({...bus,PIN_N:120,PN:96,ETAN:.8})
assert.equal(redundant.byId.PIN_N.kind,'校核')
assert.equal(redundant.byId.PIN_N.conflict,false)
assert.ok(redundant.byId.PIN_N.nodes.filter(n=>n.source==='公式').length>=2)
assert.ok(solve({...bus,BIR_KIND:'unknown'}).invalid.BIR_KIND)
for(const bad of [{...bus,PIN_N:121},{...bus,PN:121},{BIR_KIND:'bus',INOM:5,PIN_N:120,BV_MAX:23}]){
 const out=solve(bad)
 assert.ok(out.issues.length)
 assert.equal(out.joint.status,'infeasible')
}
const test={EMF_N:3000,SY_KELL:4,EMF_LL:12}
for(const kind of ['pmsm','axial','bldc']){
 for(const [id,target] of Object.entries(test)){
   assert.equal(P.primary(kind).filter(k=>k===id).length,1)
   const v={...test};delete v[id]
   check(valid(v,kind),id,target)
 }
 check(valid({EMF_LL:range(8,12),EMF_N:range(2000,4000)},kind),'SY_KELL',2,6)
 const conflict=solve({...test,EMF_LL:15},kind)
 assert.ok(conflict.byId.EMF_LL.conflict)
 assert.equal(conflict.joint.status,'infeasible')
 assert.equal(valid(test,kind).byId.SY_KELL.kind,'校核')
 absent(valid({EMF_LL:12,EMF_N:3000},kind),'KV','KV0','KT','TN','NN','N','N0','UDC','U0')
}
absent(valid({KV:1000,KT:.01,N:12000,N0:13000,NN:11000,U0:13,EMF_LL:12}),'EMF_N','SY_KELL')
for(const id of [...Object.keys(test),'INOM','ETAN','PIN_N']){
 for(const invalid of [0,-1,Infinity,range(0,5),range(5,3)])
   assert.ok(solve({[id]:invalid}).invalid[id],id)
}
for(const kind of ['im1','im3','step','linear','dc','syn','unknown']){
 const others=valid({...test,BIR_KIND:'bus'},kind)
 absent(others,...Object.keys(test))
 for(const id of [...Object.keys(test),'BIR_KIND'])assert.ok(!(id in others.known))
}
console.log('额定电流与功率、开路反电势、反算、区间、冗余校核和端口隔离测试通过。')
