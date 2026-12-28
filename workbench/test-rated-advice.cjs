// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const A=require('./advisor.js')
const E=require('./engine.js')
const I=require('./interval.js')
const J=require('./joint.js')
const M=require('./measurement-map.js')
const H=require('./profiles.js')
const {db,exp}=require('./demo-data.cjs')
const range=(lo,hi)=>({lo,hi})
const opts={experience:false,samples:false}
function rank(values,goal='auto',kind='bldc',settings={}){
 const core=E.solve(db,exp,values,kind,opts)
 const joint=J.solve(core.known,kind,core)
 const a=A.rank(core,kind,joint,{distinguish:[],candidates:[]},{goal,...settings},opts)
 assert.equal(a.prefs.goal,goal)
 return a
}
function parity(values,kind='bldc'){
 const paths=I.solve(values,kind).paths.filter(n=>n.source==='公式'||n.source==='输入')
 const reached=M.reach(Object.keys(values),kind,values)
 assert.deepEqual(new Set(reached),new Set(paths.map(n=>n.id)),kind+' '+JSON.stringify(values))
 return reached
}
const row=(a,id)=>a.items.find(x=>x.id===id)
const unlock=(a,id,target)=>assert.ok(row(a,id)?.unlock.includes(target),id+' → '+target)

const bus={BIR_KIND:'bus',BV_RATED:24}
const measured={...bus,INOM:10}
const nominal={...measured,ETAN:.8,PN:192}
assert.equal(M.items.BIR_KIND.level,1)
assert.match(A.goalsFor('bldc').ETAN,/系统/)
assert.match(A.goalsFor('bldc').PIN_N,/直流/)
assert.ok(parity(measured).includes('PIN_N'))
assert.ok(parity({...bus,PIN_N:240}).includes('INOM'))
assert.ok(parity({BIR_KIND:'bus',INOM:10,PIN_N:240}).includes('BV_RATED'))
assert.ok(parity({...measured,PN:192}).includes('ETAN'))
assert.ok(parity({...bus,PN:192,ETAN:.8}).includes('INOM'))
assert.ok(parity({...measured,ETAN:.8}).includes('PN'))
for(const BIR_KIND of ['phase','motor','',undefined,'bus','phase']){
 const v={...measured,BIR_KIND}
 assert.equal(parity(v).includes('PIN_N'),BIR_KIND==='bus')
 assert.equal(parity({BIR_KIND,BV_RATED:24,PIN_N:240}).includes('INOM'),BIR_KIND==='bus')
}
for(const extra of [{BIMAX:10,BI_KIND:'bus'},{IKT:10},{IDC:10},{I0:10}]){
 const known=parity({...bus,...extra})
 assert.ok(!known.includes('INOM')&&!known.includes('PIN_N'))
}
assert.equal(rank({BV_RATED:24,INOM:10}).items[0].id,'BIR_KIND')
assert.equal(rank({BV_RATED:24,PIN_N:240},'INOM').items[0].id,'BIR_KIND')
assert.ok(!row(rank(measured),'BIR_KIND'))
assert.ok(!row(rank({BV_RATED:24,INOM:10},'auto','bldc',{overrides:{BIR_KIND:6}}),'BIR_KIND'))
for(const BIR_KIND of ['phase','motor']){
 const a=rank({BV_RATED:24,PIN_N:240,BIR_KIND},'INOM')
 assert.equal(row(a,'INOM').type,'direct')
 assert.match(a.tips.join(' '),/电机侧/)
 assert.ok(!a.items.some(r=>r.unlock.includes('INOM')))
}
unlock(rank(bus,'PIN_N'),'INOM','PIN_N')
unlock(rank(bus,'INOM'),'PIN_N','INOM')
unlock(rank({BIR_KIND:'bus',INOM:10},'PIN_N'),'BV_RATED','PIN_N')
unlock(rank({BIR_KIND:'bus',INOM:10},'BV_RATED'),'PIN_N','BV_RATED')
unlock(rank({...bus,ETAN:.8},'PN'),'INOM','PN')
unlock(rank({...bus,PN:192},'INOM'),'ETAN','INOM')
assert.ok(row(rank({...bus,INOM:range(9,11)},'PIN_N'),'INOM').effects[0].gain>0)
assert.equal(rank(nominal,'ETAN').items.length,0)
const nominalConflict=rank({...measured,PIN_N:400})
assert.match(nominalConflict.tips.join(''),/额定电流类型/)
assert.ok(nominalConflict.items.length&&nominalConflict.items.every(r=>r.type==='review'))

const emf={SY_KELL:20,EMF_LL:60,EMF_N:3000}
for(const kind of Object.keys(H.names)){
 const applies=['bldc','pmsm','axial'].includes(kind)
 for(const key of ['emf',...Object.keys(emf)])assert.equal(!!A.goalsFor(kind)[key],applies)
 assert.equal(!!A.goalsFor(kind).BV_RATED,kind==='bldc')
 assert.equal(!!A.goalsFor(kind).INOM,!['linear','step','unknown'].includes(kind))
 if(!applies){assert.deepEqual(parity(emf,kind),[]);continue}
 for(const target of Object.keys(emf)){
   const readings=Object.keys(emf).filter(id=>id!==target)
   const v=Object.fromEntries(readings.map(id=>[id,emf[id]]))
   assert.ok(parity(v,kind).includes(target))
   assert.equal(rank(v,target,kind).items.length,0)
   const pair=rank({},target,kind)
   for(const id of readings){
     const other=readings.find(k=>k!==id)
     assert.deepEqual(row(pair,id).partners,[other])
     assert.deepEqual(row(pair,id).paired,[target])
     unlock(rank({[other]:v[other]},target,kind),id,target)
   }
 }
 unlock(rank({EMF_N:3000},'auto',kind),'EMF_LL','SY_KELL')
 unlock(rank({EMF_N:3000},'emf',kind),'SY_KELL','EMF_LL')
 const complete=rank(emf,'emf',kind)
 assert.match(complete.tips.join(''),/Ke/)
 assert.ok(row(rank({EMF_N:3000,EMF_LL:range(56,64)},'SY_KELL',kind),'EMF_LL').effects[0].gain>0)
 const conflict=rank({...emf,SY_KELL:30},'SY_KELL',kind)
 assert.match(conflict.tips.join(''),/线间基波有效值/)
 assert.deepEqual(conflict.items.map(r=>r.id).sort(),Object.keys(emf).sort())
 assert.ok(conflict.items.every(r=>r.type==='review'))
}
const unrelated={N:3000,NN:3000,N0:3000,KV:100,KT:.1,UDC:24,U0:24,BV_RATED:24}
assert.ok(!parity({...unrelated,EMF_LL:60}).includes('SY_KELL'))
assert.ok(!parity({...unrelated,EMF_N:3000}).includes('EMF_LL'))
assert.deepEqual(rank({...unrelated,EMF_LL:60},'SY_KELL').items.map(x=>x.id),['EMF_N'])
assert.ok(!parity(emf).includes('KV'))
console.log('额定电流端口、额定功率及开路反电势的补测建议和可达性通过。')
