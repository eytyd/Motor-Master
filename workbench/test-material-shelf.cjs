// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const S=require('./material-shelf'),D=require('./pm-design'),M=require('./pm-materials')
const {parse}=require('./material-import')
const all=S.openEntries(),steel=all.filter(r=>r.kind==='steel'),magnets=all.filter(r=>r.kind==='magnet')
assert.equal(all.length,70+require('./experimental-materials').records.length)
assert.equal(new Set(all.map(r=>r.id)).size,all.length)
assert.equal(steel.length,18)
assert.equal(magnets.length,47)
for(const a of steel)for(const b of magnets){
 const p=S.publicPair(a.id,b.id)
 assert.ok(M.deserialize(M.serialize(p)).ok)
 assert.deepEqual(p.bh,a.bh.map(([h,b])=>[b,h]))
 assert.equal(p.br20,b.br)
 assert.equal(p.alpha,b.alphaBr)
}
for(const c of all.filter(r=>r.kind==='hysteresis')){
 assert.ok(!S.available(c))
 assert.throws(()=>S.publicPair(c.id,magnets[0].id))
}
const name='Local synthetic magnet 416'
const local={...parse('test.mdb','['+name+']\nMagnetRefTemp=20\nMagnetBrValue=1.19\nMagnetTempCoefBr=-0.11\nMagneturValue=1.05').records[0],local:true}
assert.ok(S.available(local))
assert.ok(!S.available({...local,tempC:60}))
assert.ok(!S.available({...local,muR:undefined}))
assert.throws(()=>S.publicPair(steel[0].id,local))
const active=structuredClone(D.presets.servo),snapshot=JSON.stringify(active)
const selected=steel.find(r=>r.name==='35W270')
const a=S.trial(active,selected,local,true),b=S.trial(active,selected,{...local,br:1.11},true)
assert.ok(a.ok&&b.ok&&a.iron>0&&a.flux>0&&a.current>0&&a.emf>0)
assert.notEqual(a.flux,b.flux)
assert.ok(!JSON.stringify(a).includes(name))
assert.equal(JSON.stringify(active),snapshot)
assert.throws(()=>S.trial(active,steel[0],local,true))
assert.equal(S.keyOf(local),S.keyOf({...local,name:name.toUpperCase()}))
assert.notEqual(S.keyOf(local),S.keyOf({...local,source:'Maxwell'}))
const pack=require('./material-pack.cjs')()
assert.deepEqual(JSON.parse(pack.get('modelica.json')).records,require('./open-modelica').records)
for(const [file,body] of pack){
 assert.ok(!/shelf|material-import|\.mdb$|\.amat$|\.gdb$/i.test(file))
 assert.ok(!body.includes(name))
}
console.log('846 public combinations, local isolation, loss and PM trials passed.')
