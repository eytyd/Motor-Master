// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const M=require('./pm-design.js')
const transfer=require('./pm-transfer.js')
const {toPM,fixedInput,resolve,invalidated}=require('./pm-reuse.js')
const {servo,air}=M.presets
const copy=x=>JSON.parse(JSON.stringify(x))
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-10*Math.max(1,Math.abs(b)),a+' vs '+b)
const without=(v,k)=>{const d={...v};delete d[k];return d}
const manual=(d,kind='pmsm',rotor='inner')=>toPM(kind,rotor,d)
const rejected=(d,re)=>assert.match(manual(d).errors.join(' '),re)
const browser={MMPMDesign:M,MMPMTransfer:transfer}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-reuse.js'),'utf8'),browser)

// Missing design requirements must not inherit a sample's shaft or DC bus.
const empty=manual({})
assert.equal(empty.linked,false)
assert.deepEqual(empty.errors,[])
for(const key of ['dia','rpm','watts','bus']){
 assert.equal(empty.data[key],'')
 assert.ok(empty.needs.includes(M.schema[key][0]))
}
const ratings={NN:6000,PN:350,BV_MAX:25.2,BV_RATED:22.2,INOM:12,BIMAX:45,BPMAX:950,
  KV:900,KT:.01,U0:22,I0:.8,UN:400,IMAX:30,EDRIVE:88}
const bldc=manual(ratings,'bldc','outer')
assert.equal(bldc.data.control,'six')
assert.equal(bldc.data.rotor,'outer')
assert.equal(bldc.data.bus,'')
assert.equal(bldc.data.busMin,'')
assert.equal(bldc.data.dia,'')
assert.equal(bldc.data.busLimit,'')
assert.ok(!bldc.data.phaseLimit)
assert.notEqual(bldc.data.driveEff,'88')
for(const k of Object.keys(ratings).filter(k=>!['NN','PN'].includes(k)))assert.ok(bldc.retained.includes(k),k)
const bus=manual({...ratings,UDC:{lo:18.5,hi:22.2},ILIM:41,DRI:47.4,GAP:.3},'bldc','outer')
assert.deepEqual(bus.errors,[])
assert.equal(bus.data.bus,'22.2')
assert.equal(bus.data.busMin,'18.5')
assert.equal(bus.data.busLimit,'41')
near(+bus.data.bore,46.8)
assert.equal(bus.data.dia,'')
assert.equal(manual({UDC:48,BV_MAX:56,AC_U0:380}).data.bus,'')

const original=Object.freeze({PN:Math.PI*100,TN:2,UN:48,ROUTE:'both',DI:50,DR:49,
  M:3,CONN:'Y',LAYERS:2,POLES:10,Q:12,NC:8,PITCH:1,NWIRE:2,BRANCH:2,DWIRE:.7,
  SLOT_SHAPE:'trap',SLOT_HEIGHT:9.2,SLOT_TOP:4,SLOT_BOTTOM:5,SLOT_OPEN:1.6,SLOT_WEDGE:.4,
  SLOT_LINER:.18,SLOT_COAT:.02,SLOT_SEP:.12,SLOT_LIMIT:74,SLOT_JMAX:8,FMAX:400,LFEMAX:60})
const first=manual(original)
assert.deepEqual(first.errors,[])
assert.deepEqual(first.needs,[M.schema.dia[0]])
assert.equal(first.data.control,'foc')
assert.equal(first.data.slotShape,'trap')
assert.match(first.notes.join(' '),/直驱/)
for(const [key,v] of Object.entries({rpm:1500,bus:48,bore:50,gap:.5,Q:12,poles:10,turns:8,pitch:1,
  strands:2,branch:2,wire:.7,slotDepth:10,slotWidth:4,slotBottom:5,opening:1.6,wedge:.4,liner:.18,
  coat:.02,sep:.12,fill:74,jMax:8,hzLimit:400,stackMax:60}))near(+first.data[key],v)
near(+manual({DR:49,GAP:.5}).data.bore,50)
near(+manual({DS:50,DRI:51},'bldc','outer').data.gap,.5)
const point=manual({NN:{lo:3000,hi:3000},TN:2,UN:48})
assert.equal(point.data.demand,'torque')
assert.equal(point.data.torque,'2')
assert.equal(point.data.watts,'')
assert.equal(point.data.rpm,'3000')
assert.ok(manual({},'im3').errors.length)
assert.ok(manual({},'pmsm','invalid').errors.length)
rejected({ROUTE:'gear'},/减速/)
for(const d of [{M:2},{LAYERS:1},{CONN:'Δ'},{WIRE_FORM:'rect'},{WSEQ:'ABCabc'}])rejected(d,/三相|接法|绕组/)
for(const key of ['PN','TN','NN','DWIRE','ILIM','GAP','DI','SLOT_HEIGHT']){
 const v=manual({[key]:{lo:1,hi:3}})
 assert.ok(v.errors.some(s=>s.includes(key)&&s.includes('范围')),key)
}
for(const v of [{lo:null,hi:60},{lo:42,hi:null},{lo:48,hi:36}])rejected({UN:v},/母线/)
rejected({NN:3000,TN:2,PN:900},/不一致/)
rejected({NN:0,TN:2},/零速|正向/)
rejected({DR:49},/直径/)
rejected({DI:50,DR:49,GAP:.1},/气隙/)

function roundTrip(input,index=0){
 const out=M.generate(input)
 assert.deepEqual(out.errors,[])
 const a=out.candidates[index]
 assert.ok(a,JSON.stringify(out.rejected))
 const kind=a.control==='foc'?'pmsm':'bldc'
 const lock=fixedInput(input,a)
 assert.equal(lock.control,a.control)
 assert.equal(lock.rotor,a.g.rotor)
 assert.equal(lock.slotShape,a.g.slotShape)
 if(a.g.slotShape==='trap')near(+lock.slotBottom,a.g.slotBottom)
 const ref=resolve(copy(lock),kind)
 assert.ok(ref)
 assert.deepEqual(ref.d,transfer.toDesign(out.x,a).d)
 assert.equal(ref.a.id,a.id)
 assert.deepEqual(ref.a.result,a.result)
 assert.deepEqual(invalidated(ref,ref.rotor,copy(ref.d)),[])
 const before=JSON.stringify(ref)
 const back=toPM(kind,ref.rotor,copy(ref.d),ref)
 assert.equal(back.linked,true)
 assert.deepEqual(back.errors,[])
 assert.deepEqual(back.needs,[])
 assert.equal(JSON.stringify(ref),before)
 assert.equal(back.data.slotDepth,lock.slotDepth)
 assert.equal(back.data.demand,lock.demand)
 for(const k of ['rpm','bus','busMin','busLimit','phaseLimit','hzLimit','stackMax','dia','mount','arc','temp','br']){
   if(lock[k]!=null)assert.equal(back.data[k],lock[k],k)
 }
 const fresh=M.generate(back.data)
 assert.deepEqual(fresh.errors,[])
 assert.equal(fresh.candidates.length,1)
 assert.equal(fresh.candidates[0].id,a.id)
 assert.deepEqual(fresh.candidates[0].g,a.g)
 assert.deepEqual(fresh.candidates[0].result,a.result)
 assert.equal(resolve(lock,kind==='pmsm'?'bldc':'pmsm'),null)
 return ref
}

for(const source of [servo,air])for(const slotShape of ['rect','trap','u']){
 const ref=roundTrip({...source,slotShape,wedge:.1,busMin:source.bus*.92,busLimit:85,phaseLimit:100,
   hzLimit:1200,stackMax:130,demand:'torque',torque:source===servo?3.25:.4},1)
 if(source===air){
   const old=invalidated(ref,ref.rotor,{...ref.d,DWIRE:ref.d.DWIRE*1.1})
   assert.deepEqual(new Set(old),new Set(['IP','RPH','EDRIVE']))
 }
}
roundTrip({...servo,control:'auto',rotor:'auto',slotShape:'auto'},1)
roundTrip(M.presets.torque)

// A damaged saved snapshot must not silently turn back into a template.
const trap=roundTrip({...servo,slotShape:'trap',slotBottom:7.4,bus:46,watts:840})
for(const key of ['slotBottom','watts','bus','rpm','dia','turns','wire','Q','stack','arc','br','temp','slotShape','control']){
 assert.equal(resolve(without(trap.data,key),'pmsm'),null,key)
}
for(const override of [{control:'invalid'},{rotor:'auto'},{structure:'flat'},{slotShape:'auto'},
  {slotShape:'wrong'},{slotBottom:''},{turns:'2000'},{bus:'1'}]){
 assert.equal(resolve({...trap.data,...override},'pmsm'),null,JSON.stringify(override))
}
assert.equal(resolve(null,'pmsm'),null)
assert.equal(resolve(trap.data,'im3'),null)

// This fixed four-turn sample can also accept three turns without a
// different wire, envelope or material, so all changes can be checked.
const fixed={...servo,Q:18,poles:16,stack:62,bore:57.9,gap:.48,pitch:1,turns:4,
  branch:2,strands:3,wire:1.5,slotDepth:15.37,slotWidth:5.35,opening:1.93,magnet:2.9}
const ref=roundTrip(fixed)
const {d,rotor,kind}=ref
const changed={...d,NC:3}
const estimates=['IP','RPH','SY_KELL','EDRIVE','SHEAR']
for(const edit of [changed,{...d,NN:2600},{...d,GAP:.58},{...d,SLOT_WEDGE:.2}]){
 assert.deepEqual(new Set(invalidated(ref,rotor,edit)),new Set(estimates))
}
assert.deepEqual(new Set(invalidated(ref,'outer',d)),new Set(estimates))
for(const field of estimates){
 const user={...d,[field]:d[field]*1.1}
 assert.deepEqual(new Set(invalidated(ref,rotor,user)),new Set(estimates.filter(k=>k!==field)))
}
const overrides={...changed,IP:7.8,RPH:.1}
assert.deepEqual(new Set(invalidated(ref,rotor,overrides)),new Set(['SY_KELL','EDRIVE','SHEAR']))
const update=toPM(kind,rotor,overrides,ref)
assert.deepEqual(update.errors,[])
assert.equal(update.data.turns,'3')
assert.equal(update.data.stack,'62')
assert.equal(update.data.wire,'1.5')
const revised=resolve(update.data,kind)
assert.ok(revised)
assert.equal(revised.a.turns,3)
near(revised.a.ke,ref.a.ke*.75)
near(revised.a.resistance,ref.a.resistance*.75)
near(revised.a.fill,ref.a.fill*.75)
near(revised.a.result.current,ref.a.result.current/.75)
assert.equal(ref.d.NC,4)
assert.equal(toPM(kind,rotor,without(d,'NC'),ref).data.turns,'')
const detached=toPM(kind,'outer',{NN:3000,PN:1000},ref)
assert.equal(detached.linked,false)
assert.equal(detached.data.dia,'')
assert.equal(detached.data.bus,'')
const api=browser.MMPMReuse
assert.deepEqual(copy(api.toPM(kind,rotor,overrides,ref)),copy(update))
assert.deepEqual(copy(api.resolve(api.fixedInput(fixed,ref.a),kind).d),d)
assert.deepEqual(copy(api.invalidated(ref,rotor,changed)),invalidated(ref,rotor,changed))
console.log('PM reuse: independent requirements, manual transfer, three slot shapes, fixed candidates, stale estimates and round trips passed')
