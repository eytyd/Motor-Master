// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const db=require('./pm-magnet-db')
const M=require('./pm-materials')
const D=require('./pm-design')

const browser={}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-magnet-db'),'utf8'),browser)
assert.equal(JSON.stringify(browser.MMPMMagnetDB.grades),JSON.stringify(db.grades))
assert.ok(Object.isFrozen(db.grades))
assert.deepEqual(db.bases,['midpoint','min','max'])
const byCode=new Map(db.grades.map(g=>[g.code,g]))
assert.equal(db.grades.length,40)
assert.equal(byCode.size,db.grades.length)
assert.equal(new Set(db.grades.map(g=>g.id)).size,db.grades.length)
assert.equal(new Set(db.grades.map(g=>g.br20)).size,12)
assert.equal(new Set(db.grades.flatMap(g=>db.bases.map(b=>db.line(g,b)))).size,120)

// Independent cgs check for NdFeB. A coercivity suffix must never change
// the remanence estimate or silently add demagnetization data.
for(const n of [35,38,40,42,45,48,50,52]){
  for(const [suffix,cap] of Object.entries({'':80,M:90,H:100,SH:110,UH:120})){
    if(suffix.length===2&&n>48)continue
    const g=byCode.get('N'+n+suffix)
    assert.equal(g.family,'NdFeB')
    assert.equal(g.br20,Number((.1*Math.sqrt(4*1.05*n)).toFixed(3)))
    assert.deepEqual(g.alphaRange,[20,cap])
    assert.equal(g.alpha,-.11)
    assert.equal(g.energy,n)
    assert.equal(g.unit,'MGOe')
    if(suffix)assert.ok(g.aliases.includes(n+suffix))
  }
}
for(const [code,br,unit] of [['SmCo5',.917,'MGOe'],['Sm2Co17',1.084,'MGOe'],
    ['Y30',.398,'kJ/m³'],['Y35',.430,'kJ/m³']]){
  const g=byCode.get(code)
  assert.equal(g.br20,br)
  assert.equal(g.unit,unit)
}

for(const g of db.grades){
  assert.ok([g,g.aliases,g.alphaRange].every(Object.isFrozen))
  assert.equal(g.kind,'estimate')
  assert.equal(g.license,'GPL-3.0-only')
  assert.equal(g.modelVersion,'MM-Br-1')
  assert.ok(g.notes&&g.notesZh&&g.provenance.includes(g.url))
  assert.ok(g.source.includes(g.code)&&g.source.includes('estimate'))
  assert.ok(Math.abs((g.min+g.max)/2-g.br20)<1e-10)
  assert.ok(Math.abs(g.max-1.03*g.br20)<=.000500001)
  assert.ok(g.min<g.br20&&g.br20<g.max)
  for(const basis of db.bases){
    const line=db.line(g,basis)
    const values=db.values(g,basis)
    assert.notEqual(values.alphaRange,g.alphaRange)
    const m={...M.example,...values,name:g.name,source:'B-H · synthetic example\r\n'+line}
    assert.equal(M.validate(m,20).br,basis==='midpoint'?g.br20:g[basis])
    const top=g.alphaRange[1]
    const hot=M.validate(m,top)
    assert.ok(hot.ok&&Math.abs(hot.br-m.br20*(1+m.alpha*(top-20)/100))<1e-12)
    assert.equal(M.validate(m,top+.1).ok,false)
    assert.equal(M.validate(m,19.9).ok,false)
    const restored=M.deserialize(M.serialize(m)).material
    assert.deepEqual(restored,m)
    assert.equal(db.match(restored),db.fromLine(line))
    assert.equal(db.match(restored).g,g)
    assert.equal(db.match(restored).basis,basis)
    for(const changed of [{source:'unverified'},{br20:m.br20+.001},{alpha:-.087},
        {alphaRange:[20,top+1]},{muR:1.06}])assert.equal(db.match({...restored,...changed}),undefined)
  }
}
const g=byCode.get('N42SH')
assert.throws(()=>db.values({...g}),RangeError)
assert.throws(()=>db.values(g,'invalid'),RangeError)
assert.equal(db.match(M.example),undefined)
const material={...M.example,...db.values(g),source:db.line(g),name:g.name}
for(const preset of ['servo','air']){
  const input={...D.presets[preset],material,magneticModel:'bh',magnetTemp:80}
  const out=D.generate(input)
  assert.deepEqual(out.errors,[])
  assert.ok(out.candidates.length>0)
  assert.ok(Math.abs(out.x.br-1.240352)<1e-10)
  assert.ok(D.generate({...input,magnetTemp:111}).errors.length>0)
}
console.log('40 original magnet presets, 120 scenarios, browser parity, material round trips and both PM modes passed.')
