// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const M=require('./pm-design'),registry=require('./motor-platform'),P=M.platform
const near=(a,b,t=2e-9)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<t*Math.max(1,Math.abs(b)),a+' ≠ '+b)
assert.deepEqual(P.catalog.map(m=>m.id),['spm','flat','vee'])
assert.ok(Object.isFrozen(P.catalog)&&Object.isFrozen(P.resolve('vee').controls))
assert.equal(P.resolve('toString'),undefined)
assert.equal(P.resolve('spm').rotors.length,2)
assert.ok(P.resolve('vee').features.includes('split'))
assert.ok(!P.resolve('flat').features.includes('field'))
assert.throws(()=>M.screen({},['spm','other']))
const toy={id:'test',family:'unit',controls:['ideal'],rotors:['fixture'],geometry:()=>({ok:true}),solve:()=>({ok:true})}
assert.throws(()=>registry.create([toy,toy]))
assert.throws(()=>registry.create([{...toy,geometry:null}]))
const custom=registry.create([toy]),x0={structure:'test'},a0={g:{structure:'test',rotor:'fixture'},control:'ideal'}
assert.equal(custom.point({x:x0,a:a0}).error,'unsupported')
assert.equal(custom.solve({x:x0,a:a0}).ok,true)
assert.equal(P.solve({x:x0,a:a0}).error,'topology')
assert.equal(P.sweep({points:[]}).error,'points')
assert.equal(P.sweep({points:Array(4100)}).error,'points')
const spec=Object.freeze({watts:1000,rpm:3000,bus:72,dia:100,ipmSearch:'explore'})
const all=M.screen(spec)
assert.equal(all.length,3)
for(const o of all){
  assert.deepEqual(o.errors,[])
  assert.equal(o.candidates.length,8)
  const {x,candidates:[a]}=o,z=a.loaded
  assert.ok(z.ok&&a.result.ok)
  const p=P.point({x,a,id:z.id,iq:z.iq})
  assert.ok(p.ok)
  near(p.torque,z.torque)
  assert.ok(new Set(o.candidates.map(a=>a.g.Q+'/'+a.g.poles)).size>=2)
  if(!o.ipm)continue
  assert.ok(new Set(o.candidates.map(a=>[a.g.arc,a.g.bridge,a.g.vAngle].join('/'))).size>=3)
  for(const v of o.candidates){
    const locks=M.freeze(v),fixed=M.generate({...x,...locks})
    assert.equal(locks.ipmSearch,'fixed')
    assert.equal(fixed.checked,1)
    assert.deepEqual(fixed.candidates,[v])
  }
  assert.equal(P.point({x:{...x,structure:'spm'},a,id:0,iq:0}).error,'topology')
  assert.equal(P.solve({x,a:{...a,control:'six'}}).error,'control')
  assert.equal(P.solve({x,a:{...a,g:{...a.g,rotor:'outer'}}}).error,'rotor')
  const rows=P.sweep({x,a,points:[{id:0,iq:0},{rpm:100,id:z.id,iq:z.iq,x:null,a:null},{id:'0',iq:0},null,{id:0,iq:0,rpm:-50}]}).rows
  assert.deepEqual(rows.map(p=>p.ok),[true,true,false,false,false])
  near(rows[0].psiD,z.psiPM)
  near(rows[1].torque,z.torque)
  const trial=M.generate({...M.presets[x.structure],busMin:45,bus:52})
  const top=trial.candidates[0]
  assert.ok(top.result.ok&&top.nominal.ok&&top.result.voltage<=top.result.available+1e-8)
  near(top.result.available/top.nominal.available,45/52)
}
assert.ok(M.screen({rotor:'outer'},['flat','vee']).every(o=>o.errors.length&&!o.candidates.length))
console.log('Machine routing, grouped search, locked geometry, series conductors, bus range and isolated sweeps passed')
