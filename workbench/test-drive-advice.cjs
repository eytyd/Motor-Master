// SPDX-License-Identifier: GPL-3.0-only
// Machine-aware measurements without external catalog data.
'use strict'
const assert=require('node:assert/strict')
const Profiles=require('./profiles.js'),Physical=require('./physics.js')
const E=require('./engine.js'),J=require('./joint.js'),C=require('./candidates.js')
const A=require('./advisor.js'),MapData=require('./measurement-map.js')
const {db,exp}=require('./demo-data.cjs')
const allowed=kind=>Profiles.allowed(kind,Physical.fields)
function advise(kind,values={},goal='auto',inputs=allowed(kind),prefs={}){
 const opts={samples:false,experience:false,allowed:inputs}
 const original=JSON.stringify(values)
 const r=E.solve(db,exp,values,kind,opts)
 const j=J.solve(r.known,kind,r)
 const c=C.generate(db,r.known,kind,{...opts,joint:j},r)
 const advice=A.rank(r,kind,j,c,{goal,...prefs},opts)
 assert.equal(JSON.stringify(values),original)
 for(const row of [...advice.items,...advice.blocked]){
   assert.ok(Number.isFinite(row.score))
   for(const id of [row.id,...row.partners]){
     assert.ok(inputs.includes(id)&&allowed(kind).includes(id),kind+' / '+goal+' / '+id)
     assert.notEqual(id,'AX_N')
   }
 }
 return advice
}
const row=(a,id)=>a.items.find(r=>r.id===id)
const opens=(a,id,target)=>assert.ok(row(a,id)?.unlock.includes(target),id+' -> '+target)

for(const kind of Object.keys(Profiles.names)){
 const goals=A.goalsFor(kind)
 assert.equal(goals.auto,A.goals.auto)
 assert.equal(goals.B_TMAX,kind==='bldc'?'最大转矩':undefined)
 assert.ok(!allowed(kind).includes('B_TMAX'))
 for(const goal of Object.keys(goals)){
   const a=advise(kind,kind==='axial'?{AX_N:2}:{},goal)
   assert.equal(a.prefs.goal,goal)
   if(['dc','step','bldc','linear'].includes(kind)){
     assert.ok(!a.items.some(t=>[t.id,...t.partners].some(id=>['FN','F','PF','PFN'].includes(id))))
   }
 }
}
assert.equal(advise('linear',{},'TN').prefs.goal,'auto')
assert.equal(advise('axial',{AX_N:1},'GAP').prefs.goal,'auto')
assert.equal(advise('step',{},'rated').prefs.goal,'auto')
assert.doesNotMatch(Object.values(A.goalsFor('linear')).join(' '),/转速|转矩|轴端|极数|槽数|绕组|转差/)
for(const id of allowed('linear')){
 const m=MapData.items[id]
 if(m)assert.doesNotMatch(m.how+m.note,/转矩|转速|轴端|极数|转子槽/,id)
}

opens(advise('bldc',{UDC:48},'N0'),'KV','N0')
opens(advise('bldc',{KV:250},'N0'),'UDC','N0')
const ideal=advise('bldc',{UDC:48,KV:250},'N0')
assert.equal(ideal.items.length,0)
assert.match(ideal.tips.join(''),/理想空载/)
for(const voltage of ['BV_RATED','BV_MAX','UDC','U0']){
 const values={[voltage]:24,KV:250}
 opens(advise('bldc',{[voltage]:24},'N0'),'KV','N0')
 opens(advise('bldc',{KV:250},'N0'),voltage,'N0')
 const speed=advise('bldc',values,'N0')
 assert.equal(speed.items.length,0)
 assert.match(speed.tips.join(''),/理想空载/)
 for(const goal of ['auto','run']){
   const rows=advise('bldc',{...values,PN:500},goal).items
   assert.ok(!rows.some(r=>[r.id,...r.partners].some(id=>['N0','N','NN'].includes(id))))
 }
}
const specs=advise('bldc',{KV:100},'N0',allowed('bldc'),{maxLevel:1})
assert.deepEqual(specs.items.map(r=>r.id).sort(),['BV_MAX','BV_RATED'])
// Incomplete drone catalogs provide limits, not a measured operating point.
const maxima={BV_MAX:25.2,BIMAX:55,BPMAX:950}
const catalog={...maxima,KV:1250}
const adviceIds=v=>advise('bldc',v).items.map(t=>t.id)
assert.deepEqual(adviceIds({KV:1250}),['BV_MAX'])
assert.deepEqual(adviceIds({BV_MAX:25.2}),['KV'])
opens(advise('bldc',maxima),'KV','N0')
assert.deepEqual(adviceIds(maxima),['KV','BI_KIND','BP_KIND','BI_SEC','BP_SEC'])
assert.deepEqual(adviceIds(catalog),['BI_KIND','BP_KIND','BI_SEC','BP_SEC'])
assert.deepEqual(adviceIds({...catalog,BI_KIND:'bus',BP_KIND:'shaft',BI_SEC:15}),['BP_SEC'])
assert.deepEqual(adviceIds({...catalog,BI_KIND:'phase',BP_KIND:'bus',BP_SEC:30}),['BI_SEC'])
const motorSpec={...catalog,BI_KIND:'motor',BP_KIND:'bus',BI_SEC:15,BP_SEC:30}
assert.deepEqual(adviceIds(motorSpec),['KT'])
assert.match(row(advise('bldc',motorSpec),'KT').reason,/电磁转矩上界/)
assert.deepEqual(adviceIds({...motorSpec,KT:0.04}),[])
assert.ok(!row(advise('bldc',maxima,'auto',allowed('bldc'),{overrides:{KV:6}}),'KV'))
assert.ok(row(advise('bldc',{...maxima,BI_SEC:-1}),'BI_SEC').type==='repair')
assert.ok(row(advise('bldc',{...maxima,BI_KIND:'bad'}),'BI_KIND').type==='repair')
assert.deepEqual(row(advise('bldc',maxima,'PDC'),'UDC').partners,['IDC'])
opens(advise('bldc',{...motorSpec,KT:0.04},'TEM'),'IKT','TEM')
opens(advise('bldc',{...maxima,PN:500},'TN'),'NN','TN')
for(const v of [{BIMAX:55},{BPMAX:950},{...maxima,POLES:14,MODEL:'UAV'},catalog,motorSpec]){
 const advice=advise('bldc',v)
 for(const t of advice.items){
   assert.ok(['BV_MAX','KV','BI_KIND','BP_KIND','BI_SEC','BP_SEC','KT'].includes(t.id))
   assert.ok(t.unlock.every(id=>id==='N0'))
 }
 assert.match(advice.tips.join(''),/不一定同时达到/)
}
// The maximum torque goal uses only documented limits and explicit speed.
// It does not turn a reference calculation into a new observation.
const peak=v=>{
 const a=advise('bldc',v,'B_TMAX')
 assert.deepEqual(a.targets,['B_TMAX'])
 for(const r of [...a.items,...a.blocked]){
   assert.ok(!['NN','PN','TN','N0','BV_RATED','IKT','IDC','T','TEM'].includes(r.id))
   assert.equal(r.unlock.length,0)
   assert.equal(r.effects.length,0)
 }
 return a
}
const peakIds=v=>peak(v).items.map(r=>r.id)
const peakTips=v=>peak(v).tips.join(' ')
assert.deepEqual(peakIds({}),['BIMAX','BPMAX'])
assert.deepEqual(peakIds(catalog),['BI_KIND','BP_KIND','BI_SEC','BP_SEC'])
const current={BIMAX:40,BI_SEC:30,BI_KIND:'motor'}
assert.deepEqual(peakIds(current),['KT','KV'])
assert.deepEqual(peakIds({...current,KV:920}),['KT'])
assert.match(peakTips({...current,KV:920}),/最大转矩.*理想参考.*互易.*电压.*电流/)
assert.match(peakTips({...current,KT:0.01}),/最大转矩.*最大电磁转矩/)
assert.deepEqual(peakIds({...current,KT:0.01,KV:920}),[])
for(const BI_KIND of ['','phase','bus']){
 const data={...current,BI_KIND,KV:920,KT:0.01}
 assert.ok(!peakIds(data).some(id=>['KT','KV'].includes(id)))
 assert.doesNotMatch(peakTips(data),/最大电磁转矩/)
 if(BI_KIND!=='bus')assert.deepEqual(peakIds(data),['BI_KIND'])
}
const supply={...current,BI_KIND:'bus',N:5500}
assert.deepEqual(peakIds({...supply,U0:24,BV_RATED:24}).sort(),['BV_MAX','UDC'])
for(const voltage of ['UDC','BV_MAX']){
 const data={...supply,[voltage]:25.2}
 assert.deepEqual(peakIds(data),['ETASYS'])
 assert.match(peakTips(data),/轴转矩上界.*理想无损/)
 assert.deepEqual(peakIds({...data,ETASYS:0.82}),[])
}
const shaftPower={BPMAX:900,BP_KIND:'shaft',BP_SEC:10}
for(const N of [undefined,0,{lo:0,hi:5000}]){
 const spec={...shaftPower,KV:920,BV_MAX:25.2,N0:22000,NN:14000,N}
 assert.deepEqual(peakIds(spec),['N'])
 assert.match(row(peak(spec),'N').reason,/带载转速/)
 assert.doesNotMatch(peakTips(spec),/卡片/)
}
assert.deepEqual(peakIds({...shaftPower,POUT:500,T:1}),['N'])
assert.deepEqual(peakIds({...shaftPower,N:{lo:2000,hi:2200}}),[])
assert.match(peakTips({...shaftPower,N:1800}),/最大转矩.*轴转矩上界/)
assert.deepEqual(peakIds({...shaftPower,N:1800,BP_KIND:'bus'}),['ETASYS'])
assert.deepEqual(peakIds({...shaftPower,N:1800,BP_KIND:'bus',ETASYS:0.9}),[])
assert.match(peakTips({...current,KT:0.01,...shaftPower,N:1800}),/最大电磁转矩.*轴转矩上界/)
assert.equal(advise('im3',{},'B_TMAX').prefs.goal,'auto')
assert.equal(advise('bldc',shaftPower,'B_TMAX',allowed('bldc'),{maxLevel:1}).blocked[0].id,'N')
const derived=advise('bldc',{P0DC:12,I0:0.5,KV:250},'N0')
assert.equal(derived.items.length,0)
assert.match(derived.tips.join(''),/理想空载/)
// A numerical Kv estimate doesn't count as a test result for the apparent Kv.
const apparent=advise('bldc',{KV:250,U0:24},'KV0')
opens(apparent,'N0','KV0')
assert.match(row(apparent,'N0').reason,/实际读数/)
opens(advise('bldc',{N0:5500},'KV0'),'U0','KV0')
opens(advise('bldc',{KV0:230},'N0'),'U0','N0')
assert.match(row(advise('bldc',{KV0:230},'N0'),'U0').reason,/表观常数/)
opens(advise('bldc',{U0:24},'P0DC'),'I0','P0DC')
opens(advise('bldc',{I0:0.5},'P0DC'),'U0','P0DC')
opens(advise('bldc',{P0DC:12},'U0'),'I0','U0')
opens(advise('bldc',{P0DC:12},'I0'),'U0','I0')
const loadPair=advise('bldc',{UDC:24,IDC:0.5},'P0DC')
assert.deepEqual(row(loadPair,'U0').partners,['I0'])
assert.equal(advise('bldc',{U0:24,I0:0},'P0DC').items.length,0)
assert.ok(row(advise('bldc',{U0:24,I0:{lo:0.4,hi:0.6}},'P0DC'),'I0').effects[0].gain>0)
const conflict=advise('bldc',{U0:24,I0:0.5,P0DC:120})
assert.deepEqual(conflict.items.map(r=>r.id).sort(),['I0','P0DC','U0'])
assert.ok(conflict.items.every(r=>r.type==='review'))
for(const kind of Object.keys(Profiles.names)){
 const goals=A.goalsFor(kind)
 for(const goal of ['U0','P0DC','KV0'])assert.equal(Object.hasOwn(goals,goal),kind==='bldc')
 const ac=['im1','im3','pmsm','syn','axial'].includes(kind)
 for(const goal of ['AC_U0','AC_S0'])assert.equal(Object.hasOwn(goals,goal),ac)
 for(const goal of ['DC_U0','DC_P0'])assert.equal(Object.hasOwn(goals,goal),kind==='dc')
 assert.equal(Object.hasOwn(goals,'I0'),ac||kind==='dc'||kind==='bldc')
 if(goals.I0){
   const u=ac?'AC_U0':kind==='dc'?'DC_U0':'U0'
   const p=ac?'AC_S0':kind==='dc'?'DC_P0':'P0DC'
   const port=kind==='im1'?'端电流':ac?'线电流':kind==='dc'?'电枢电流':'母线电流'
   const test=advise(kind,{[u]:24})
   opens(test,'I0',p)
   assert.ok(goals.I0.includes(port)&&row(test,'I0').how.includes(port))
   opens(advise(kind,{I0:0.5},p),u,p)
   opens(advise(kind,{[p]:12},u),'I0',u)
   opens(advise(kind,{[p]:12},'I0'),u,'I0')
   assert.equal(advise(kind,{[u]:24,I0:0.5},p).items.length,0)
   if(ac||kind==='dc'){
     const ordinary=advise(kind,{UN:220,INOM:2})
     assert.ok(!ordinary.items.some(r=>[u,p,'I0'].includes(r.id)))
     assert.deepEqual(row(advise(kind,{UN:220,INOM:2},p),'I0').partners,[u])
   }
 }
 for(const goal of ['RPH','LPH','TAUE','winding'])assert.equal(Object.hasOwn(goals,goal),kind!=='dc')
 if(kind==='dc')continue
 opens(advise(kind,{RPH:0.1}),'LPH','TAUE')
 opens(advise(kind,{TAUE:0.001},'LPH'),'RPH','LPH')
 opens(advise(kind,{LPH:0.0001},'RPH'),'TAUE','RPH')
 assert.deepEqual(row(advise(kind,{},'TAUE'),'RPH').partners,['LPH'])
 assert.equal(advise(kind,{LPH:0.0001,RPH:0.1},'TAUE').items.length,0)
}
assert.ok(row(advise('bldc',{LPH:0.0001,RPH:{lo:0.1,hi:0.2}},'TAUE'),'RPH').effects[0].gain>0)
const torque=advise('bldc',{KT:0.12,IDC:8},'TEM')
opens(torque,'IKT','TEM')
assert.equal(row(torque,'IDC'),undefined)
assert.deepEqual(row(advise('bldc',{},'TEM'),'KT').partners,['IKT'])
assert.equal(advise('bldc',{KT:0.12,IKT:8},'TEM').items.length,0)
const gain=row(advise('bldc',{KT:{lo:0.1,hi:0.2},IKT:8},'TEM'),'KT').effects[0]
assert.ok(Math.abs(gain.gain-80)<1e-6)
assert.equal(advise('bldc',{},'TEM',['KT']).items.length,0)
assert.equal(advise('bldc',{KT:0.1},'TEM',[],{maxLevel:1}).blocked.length,0)
assert.equal(advise('bldc',{KT:0.1},'TEM',['IKT'],{maxLevel:1}).blocked[0].id,'IKT')
opens(advise('dc',{DC_UA:24},'N0'),'DC_KN','N0')
opens(advise('dc',{DC_KT:0.1},'TEM'),'DC_IA','TEM')
opens(advise('step',{ST_ANGLE:1.8,ST_MICRO:8},'ST_NCMD'),'ST_FREQ','ST_NCMD')
assert.deepEqual(row(advise('step',{},'ST_NCMD'),'ST_ANGLE').partners,['ST_FREQ','ST_MICRO'])

for(const {faces:AX_N} of Object.values(Profiles.topologies)){
 const ring={AX_RO:100,AX_RI:50,AX_N}
 opens(advise('axial',{AX_RO:100,AX_N},'AX_AREA'),'AX_RI','AX_AREA')
 opens(advise('axial',ring,'TEM'),'AX_SIG','TEM')
 opens(advise('axial',ring,'AX_SIG'),'TEM','AX_SIG')
 assert.equal(advise('axial',{...ring,AX_SIG:12000},'TEM').items.length,0)
 const narrowed=advise('axial',{...ring,AX_RI:{lo:40,hi:50},AX_SIG:12000},'TEM')
 assert.ok(row(narrowed,'AX_RI').effects[0].gain>0)
 const impossible=advise('axial',{...ring,AX_RO:45})
 assert.deepEqual(impossible.items.map(t=>t.id).sort(),['AX_RI','AX_RO'])
 assert.ok(impossible.items.every(t=>t.type==='review'))
}

opens(advise('linear',{LN_FORCE:80},'LN_POWER'),'LN_V','LN_POWER')
opens(advise('linear',{LN_MASS:8,LN_ACC:2,LN_V:3},'LN_POWER'),'LN_LOAD','LN_POWER')
opens(advise('linear',{LN_V:3,LN_ACC:0},'LN_POWER'),'LN_LOAD','LN_POWER')
opens(advise('linear',{LN_FORCE:80},'IKT'),'LN_KF','IKT')
opens(advise('linear',{LN_POWER:40,UDC:48,IDC:1},'LN_V'),'LN_FORCE','LN_V')
assert.equal(advise('linear',{LN_V:0},'LN_POWER').items.length,0)
const load=advise('linear',{LN_MASS:10,LN_ACC:2,LN_LOAD:30,LN_KF:10},'IKT')
assert.equal(load.items.length,0)
assert.ok(advise('linear',{LN_PEAK:10,LN_CONT:30}).items.every(r=>r.type==='review'))
console.log('Machine-specific measurement advice passed for all profiles, topology choices, goal filters and reachability checks.')
