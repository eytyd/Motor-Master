// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const PM=require('./pm-design.js')
const {toDesign}=require('./pm-transfer.js')
const design=require('./drive-design.js')
const engine=require('./engine.js')
const browser={}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-transfer.js'),'utf8'),browser)
const {servo,air,torque,flat,vee}=PM.presets
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),a+' vs '+b)
const seen=new Set()

function compare(x,a){
 const {g,result:r}=a,outer=g.rotor==='outer',foc=a.control==='foc'
 const input=JSON.stringify([x,a])
 const {kind,rotor,d,notes}=toDesign(x,a)
 const offline=browser.MMPMTransfer.toDesign(x,a)
 assert.deepEqual(JSON.parse(JSON.stringify(offline)),{kind,rotor,d,notes})
 assert.equal(JSON.stringify([x,a]),input)
 assert.equal(kind,foc?'pmsm':'bldc')
 assert.equal(rotor,g.rotor)
 assert.match(notes.join(' '),/初算值/)
 seen.add(kind+'/'+rotor+'/'+g.slotShape)

 // Only values that survive both the form whitelist and the project file.
 const schema=design.fields(kind,rotor)
 for(const [k,value] of Object.entries(d)){
   const f=schema.find(row=>row.id===k)
   assert.ok(f,k+' unavailable for '+kind)
   if(f.choices)assert.ok(f.choices.some(([id])=>id===value),k)
   if(typeof value==='object')assert.ok(design.ranges(kind,rotor).includes(k),k)
 }
 const {known,invalid}=engine.check(JSON.parse(JSON.stringify(d)),'design')
 assert.deepEqual(invalid,{})
 assert.deepEqual(known,d)
 const o=design.solve(kind,known,'1s1r',rotor)
 assert.deepEqual(o.issues,[])
 assert.deepEqual(o.invalid,{})
 assert.equal(o.plans.length,1)
 assert.notEqual(o.plans[0].status,'违反')
 const v={...known,...o.inferred}
 const moving=g.bore+(outer?2:-2)*g.gap
 near(d[outer?'DS':'DI'],g.bore)
 near(d.GAP,g.gap)
 near(o.inferred[outer?'DRI':'DR'],moving)
 assert.equal(outer?'DI' in d:'DS' in d,false)
 near(v.NN,x.rpm)
 near(v.PN,x.watts)
 near(v.TN,r.torque)
 near(v.POLES*v.NN/120,r.hz)
 assert.equal(x.demand==='torque'?'PN' in d:'TN' in d,false)
 assert.equal(d.ILIM,x.busLimit)
 assert.equal(d.NMAX,x.speedLimit)
 assert.equal(d.DRMAX,foc&&!outer?x.rotorLimit:undefined)
 const bus=d[foc?'UN':'UDC']
 if(x.busMin!=null&&x.busMin<x.bus)assert.deepEqual(bus,{lo:x.busMin,hi:x.bus})
 else assert.equal(bus,x.bus)
 near(d.EDRIVE,100*r.systemEfficiency)
 near(v.PN/(d.EDRIVE/100)/(x.busMin??x.bus),r.busCurrent)
 if(a.nominal)near(v.PN/(d.EDRIVE/100)/x.bus,a.nominal.busCurrent)
 if(foc){
   assert.equal(d.ROUTE,'direct')
   assert.equal(d.SY_KELL,a.ke)
   assert.equal(d.FMAX,x.hzLimit)
   assert.equal(d.LFEMAX,x.stackMax)
   near(2e6*v.TN/(Math.PI*moving**2*d.SHEAR),g.stack)
   assert.equal(o.plans[0].options.length,1)
   assert.match(o.plans[0].options[0],new RegExp(g.Q+' 槽 '+g.poles+' 极'))
   assert.ok(o.plans[0].options[0].includes(String(+r.hz.toFixed(2))+' Hz'))
   assert.ok(!('UDC' in d))
 }else{
   for(const k of ['SY_KELL','FMAX','LFEMAX','SHEAR','ROUTE','UN'])assert.ok(!(k in d),k)
   assert.match(notes.join(' '),/平台/)
   if(x.hzLimit)assert.match(notes.join(' '),/基波上限/)
 }
 // No simulation result may be reinterpreted as a meter reading, test,
 // nameplate value, manufacturer limit or an unrelated inductance.
 for(const k of ('EMF_N EMF_LL BV_RATED BV_MAX INOM BIR_KIND PIN_N KT KV IMAX BIMAX BPMAX BI_KIND BP_KIND '+
                 'AC_U0 AC_S0 I0 U0 P0DC N0 KV0 IPKLIM LPH TAUE UL UP SAME_WORK').split(' '))
   assert.ok(!(k in d),k)
 if(x.phaseLimit)assert.match(notes.join(' '),/相电流有效值上限/)

 const w=o.winding.layout
 assert.ok(w.ok)
 assert.equal(w.Q,g.Q)
 assert.equal(w.POLES,g.poles)
 assert.equal(w.PITCH,a.pitch)
 assert.equal(w.BRANCH,a.branch)
 assert.equal(w.M,3)
 assert.equal(w.LAYERS,2)
 assert.equal(d.CONN,'Y')
 near(o.inferred.NT,a.series)
 near(o.inferred.KW,a.kw)
 assert.equal(d.NC,a.turns)
 assert.equal(d.NWIRE,a.strands)
 assert.equal(d.DWIRE,a.wire)
 near(d.IP,r.current)
 near(d.RPH,a.resistance)
 near(o.inferred.IP_WIRE,r.current/a.branch)
 near(o.inferred.PCU,r.copper)
 near(o.inferred.JCU,a.J)
 assert.equal(d.SLOT_SHAPE,g.slotShape)
 assert.equal(d.SLOT_TOP,g.slotWidth)
 assert.equal(d.SLOT_BOTTOM,g.slotShape==='trap'?g.slotBottom:undefined)
 assert.equal(d.SLOT_OPEN,g.opening)
 near(d.SLOT_HEIGHT+.8,g.slotDepth)
 assert.equal(d.SLOT_WEDGE,x.wedge)
 assert.equal(d.SLOT_LINER,x.liner)
 assert.equal(d.SLOT_SEP,x.sep)
 assert.equal(d.SLOT_COAT,x.coat)
 assert.equal(d.SLOT_LIMIT,x.fill)
 assert.equal(d.SLOT_JMAX,x.jMax)
 assert.ok(o.slot.current.ok)
 assert.equal(o.slot.count,2*a.turns*a.strands)
 const source=PM.cavity(x,g)
 near(o.slot.geo.net,source.net)
 near(o.slot.geo.gross,source.gross)
 near(o.slot.current.mechanical,a.fill)
 near(o.slot.current.j,a.J)
 if(x.busLimit){
   const same=design.solve(kind,{...d,SAME_WORK:'yes'},'1s1r',rotor)
   assert.notEqual(same.plans[0].status,'违反')
   assert.ok(same.plans[0].checks.some(check=>check.text.includes('加铜耗')))
 }
}

for(const preset of [servo,air])for(const slotShape of ['rect','trap','u']){
 const o=PM.generate({...preset,slotShape,wedge:.15,otherLoss:3})
 assert.deepEqual(o.errors,[])
 assert.ok(o.candidates.length,JSON.stringify(o.rejected))
 for(const a of o.candidates)compare(o.x,a)
}
assert.equal(seen.size,6)
for(const input of [
 torque,
 {...servo,speedLimit:3500,rotorLimit:63},
 {...air,speedLimit:6500,rotorLimit:52},
 {...servo,rotor:'auto',control:'auto',slotShape:'auto'},
 ...['foc','six'].map(control=>({...servo,control,rotor:control==='foc'?'outer':'inner',
   demand:'torque',torque:2.1,watts:77,otherLoss:5,busMin:42,hzLimit:650,phaseLimit:80,busLimit:50,stackMax:75}))
]){
 const o=PM.generate(input)
 assert.deepEqual(o.errors,[])
 assert.ok(o.candidates.length,JSON.stringify(o.rejected))
 for(const a of o.candidates)compare(o.x,a)
}
for(const preset of [flat,vee]){
 const o=PM.generate(preset)
 assert.ok(o.candidates.length)
 assert.throws(()=>toDesign(o.x,o.candidates[0]),/表贴/)
}
const {x,candidates:[first]}=PM.generate(servo)
assert.throws(()=>toDesign(x,null),/表贴/)
assert.throws(()=>toDesign({...x,rpm:x.rpm+1},first),/不一致/)
assert.throws(()=>toDesign(x,{...first,resistance:NaN}),/不完整/)
assert.throws(()=>toDesign(x,{...first,result:{...first.result,ok:false}}),/表贴/)
console.log('PM transfer: both drives and rotors, all slot shapes, winding, losses, bus range, limits and project fields passed')
