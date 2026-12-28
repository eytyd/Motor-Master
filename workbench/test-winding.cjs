// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const H=require('./profiles.js'),D=require('./drive-design.js'),P=require('./physics.js')
const E=require('./engine.js'),G=require('./input-guide.js'),{db,exp}=require('./demo-data.cjs')
const solve=(k,v)=>E.solve(db,exp,v,k,{experience:false,samples:false})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' differs from '+b)
assert.deepEqual(H.tabs,['plate','shape','winding','run','extra'])
for(const kind of Object.keys(H.names)){
 for(const rotor of ['inner','outer']){
  const primary=H.primary(kind,rotor),form=H.sections(kind,rotor)
  assert.equal(primary.length,new Set(primary).size,kind)
  assert.deepEqual(form.winding,H.windingGroups(kind).flatMap(g=>g[1].split(' ')))
  assert.ok(form.winding.every(id=>H.allowed(kind,P.fields,rotor).includes(id)))
  for(const id of ['NWIRE','DWIRE','ACOND','IP_WIRE','JCU','R20','RLL'])assert.ok(form.winding.includes(id))
  for(const id of ['RPH','LPH','TAUE','CONN','M'])assert.equal(form.winding.includes(id),kind!=='dc')
  for(const id of ['IECODE','ICCODE','Q','POLES'])assert.ok(!form.winding.includes(id))
  if(!['unknown','dc'].includes(kind)){
   assert.deepEqual(D.fields(kind,rotor).filter(f=>f.group==='绕组设置').map(f=>f.id),['RPH','LPH','TAUE'])
  }
 }
 const wire=solve(kind,{NWIRE:2,DWIRE:.8,IP_WIRE:5})
 const area=.32*Math.PI
 near(wire.byId.ACOND.value,area)
 near(wire.byId.JCU.value,5/area)
 assert.equal(wire.known.ACOND,undefined)
 const hot=solve(kind,{R20:1,ALPHA20:.004,TEMP:70,LPH:.012})
 if(kind==='dc'){
  assert.equal(hot.byId.RPH,undefined)
  assert.equal(hot.byId.TAUE,undefined)
 }else{
  near(hot.byId.RPH.value,1.2)
  near(G.inspect(hot).inferred.TAUE,.01)
 }
}
assert.deepEqual(H.driveGroups.flatMap(g=>g[1].split(' ')),H.profiles.bldc.plate)
const v={NWIRE:2,DWIRE:{lo:.8,hi:1},IP_WIRE:5}
const result=solve('im3',v)
near(result.byId.ACOND.lo,.32*Math.PI)
near(result.byId.ACOND.hi,.5*Math.PI)
near(result.byId.JCU.hi,5/(.32*Math.PI))
assert.deepEqual(result.byId.JCU.value,E.calculate('wire',v).byId.JCU.value)
const conflict=solve('im3',{...v,ACOND:.5})
assert.ok(conflict.byId.ACOND.conflict)
assert.deepEqual(G.inspect(conflict).inferred,{})
assert.equal(solve('bldc',{CONN:'Y',RLL:.16,LPH:.00012}).byId.RPH,undefined)
assert.equal(solve('bldc',{M:3,Q:36,POLES:4}).byId.QSLOT.value,3)
assert.ok(solve('im3',{NWIRE:2.5}).invalid.NWIRE)
console.log('Winding sections, machine filtering, wire area, temperature, RL, units and conflicts passed')
