// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const lib=require('./material-library'),pack=require('./material-pack.cjs')
const M=require('./pm-materials'),L=require('./pm-losses'),G=require('./pm-magnet-db')
const D=require('./pm-design'),S=require('./pm-ipm-speed')
const {steels,magnets}=lib.snapshot()
const files=pack(),cat=JSON.parse(files.get('catalog.json'))
assert.deepEqual(cat,lib.snapshot())
const section=JSON.parse(files.get('sections.json'))
assert.deepEqual(section,lib.sections())
const ids=[...section.open.estimates,...section.open.modelica,...section.research]
assert.equal(new Set(ids).size,110)
assert.deepEqual(section.local,{storage:'local-only',included:false})
assert.equal(new Set(section.domestic.map(x=>x.id)).size,38)
for(const ref of section.domestic){
  assert.equal(ref.status,'reference-only')
  assert.ok(!ids.includes(ref.id))
  assert.deepEqual(Object.keys(ref).sort(),['contact','en','id','kind','name','source','status','url','vendor','zh'])
  assert.throws(()=>lib.pair(ref.name,'N42SH'))
  assert.throws(()=>lib.pair('35W270',ref.name))
}
assert.equal(cat.kind,'estimate')
assert.equal(cat.license,'GPL-3.0-only')
assert.equal(new Set([...steels,...magnets].map(g=>g.id)).size,53)
assert.equal(files.get('magnets.csv').trim().split('\n').length,41)
assert.equal(files.get('LICENSE'),fs.readFileSync(path.resolve(__dirname,'../LICENSE'),'utf8').replace(/\r\n/g,'\n'))
assert.deepEqual(files,pack())
const context=vm.createContext({})
for(const file of ['pm-grade-db','pm-magnet-db','material-library']){
 vm.runInContext(files.get('workbench/'+file+'.js'),context)
}
assert.deepEqual(JSON.parse(JSON.stringify(context.MMMaterialLibrary.snapshot())),cat)
let n=0
for(const s of steels){
 assert.equal(s.kind,'estimate')
 const bh=M.parseBH(files.get('steel/'+s.code+'.bh.csv'))
 assert.deepEqual(bh.bh,s.bh)
 const loss=L.parseLossCSV(files.get('steel/'+s.code+'.mm-loss.csv'))
 assert.deepEqual(loss.lossTable,s.lossTable)
 assert.ok(L.validate(lib.losses(s.code)).ok)
 for(const m of magnets){
   for(const basis of G.bases){
     const pair=lib.pair(s.code,m.code,basis)
     const copy=M.deserialize(M.serialize(pair))
     assert.ok(copy.ok)
     assert.deepEqual(copy.material,pair)
     assert.equal(G.match(copy.material).g.id,m.id)
     assert.equal(G.match(copy.material).basis,basis)
     assert.ok(pair.source.includes(s.modelVersion)&&pair.source.includes(m.modelVersion))
     assert.ok(M.validate(pair,60).ok)
     n++
   }
 }
}
assert.equal(n,1560)
for(const [file,body] of files)if(file.startsWith('pairs/')){
 const [mc,sc]=file.slice(6).split('.')[0].split('_')
 assert.deepEqual(M.deserialize(body).material,lib.pair(sc,mc))
}
assert.throws(()=>lib.pair('missing','N42SH'),RangeError)
assert.throws(()=>lib.pair('35W270','made-up'),RangeError)
assert.throws(()=>lib.pair('35W270','N42SH','catalog'),RangeError)
for(const preset of ['servo','air','torque','flat','vee']){
 const material=lib.pair('35W270','N42SH'),losses=lib.losses('35W270')
 const {x,candidates:[a],errors}=D.generate({...D.presets[preset],magneticModel:'bh',magnetTemp:60,material,losses})
 assert.deepEqual(errors,[])
 assert.ok(a?.result?.ok&&a.losses.iron>0,preset)
 if(['flat','vee'].includes(preset)){
   const options={points:3,loads:2,resolution:16,lossMode:'project'}
   const curve=S.solve({x,a,options})
   assert.ok(curve.ok&&curve.info.valid>0)
   assert.equal(curve.lossType,'table')
   assert.equal(curve.lossSource,losses.source)
   assert.equal(S.publicSheet(x),null)
 }
}
console.log('520 material pairs in 1560 scenarios, 4 exchange examples, design points and IPM project tables passed.')
