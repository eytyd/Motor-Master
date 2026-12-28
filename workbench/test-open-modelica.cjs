// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const {records,units,license,version,toProjectBH}=require('./open-modelica')
const pm=require('./pm-materials')
const high=require('./pm-high-field')
const source=fs.readFileSync(require.resolve('./open-modelica'),'utf8')
require('../tools/modelica-source.cjs').run('--check')
assert.match(source,/Copyright \(c\) 1998-2020, Modelica Association and contributors/)
assert.match(source,/Copyright \(c\) 2005-2020, Modelica Association and contributors/)
assert.match(source,/BSD 3-Clause License/)
assert.match(source,/EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE/)
const isolated={}
vm.runInNewContext(source,isolated,{timeout:5000})
assert.equal(JSON.stringify(isolated.MMModelica.records),JSON.stringify(records))
assert.equal(version,'4.0.0')
assert.equal(license,'BSD-3-Clause')
assert.deepEqual(units.bh,['A/m','T'])
assert.deepEqual(units.loop,['A/m','T'])
assert.equal(units.alphaBr,'%/°C')
assert.equal(records.length,17)
assert.equal(new Set(records.map(r=>r.id)).size,17)
assert.ok(Object.isFrozen(records))
const byKind=k=>records.filter(r=>r.kind===k)
const steel=byKind('steel'),loops=byKind('hysteresis'),magnets=byKind('magnet')
assert.deepEqual([steel.length,loops.length,magnets.length],[5,5,7])
assert.equal(new Set(steel.concat(loops).map(r=>r.name)).size,9)
for(const r of records){
 assert.ok(Object.isFrozen(r))
 assert.equal(r.license,license)
 assert.match(r.source,/Modelica Standard Library 4\.0\.0/)
 assert.match(r.url,/^https:\/\/github\.com\/modelica\/ModelicaStandardLibrary\/blob\/v4\.0\.0\/Modelica\/Magnetic\/FluxTubes\/Material\/.+\.mo$/)
 assert.ok(r.notes.length>10)
 assert.equal(r.lossTable,undefined)
}
const mu0=4e-7*Math.PI
for(const s of steel){
 assert.equal(s.frequency,50)
 assert.ok(Object.isFrozen(s.bh)&&Object.isFrozen(s.fit))
 const rows=toProjectBH(s.id)
 assert.equal(rows.length,s.name==='M330-50A'?179:209)
 assert.deepEqual(rows[0],[0,0])
 let lastH=-1,lastJ=-1
 for(const [i,[b,h]] of rows.entries()){
   assert.ok(Object.isFrozen(s.bh[i]))
   assert.deepEqual(s.bh[i],[h,b])
   assert.equal(b,i/100)
   assert.ok(h>lastH&&b-mu0*h>lastJ)
   lastH=h
   lastJ=b-mu0*h
 }
 if(s.name==='M350-50A'){
   assert.deepEqual(rows,high.grades.find(g=>g.id==='fit-m350-50a').bh)
   assert.ok(Math.abs(rows[100][1]-114.46978879824772)<1e-9)
 }
 rows[1][0]=8
 assert.equal(toProjectBH(s.id)[1][0],0.01)
}
for(const r of loops){
 assert.equal(r.bh,undefined)
 assert.throws(()=>toProjectBH(r.id),RangeError)
 assert.ok(Object.isFrozen(r.loop)&&r.loop.every(Object.isFrozen))
 assert.equal(r.risingCount,101)
 assert.equal(r.loop.length,202)
 assert.ok(r.sigma>0)
 const up=r.loop.slice(0,101),down=r.loop.slice(101).reverse()
 assert.equal(up[0][0],-50000)
 assert.equal(up.at(-1)[0],50000)
 assert.ok(up.find(([h])=>h===0)[1]<0&&down.find(([h])=>h===0)[1]>0)
 for(const [i,[h,b]] of up.entries()){
   assert.ok(i===0||h>up[i-1][0])
   assert.equal(h,down[i][0])
   assert.ok(Number.isFinite(b)&&Number.isFinite(down[i][1]))
 }
}
assert.equal(loops.find(r=>r.name==='M400-50AP').loop[50][1],-1.15820720032109)
const nd=magnets.find(r=>r.name==='NdFeB')
assert.deepEqual([nd.br,nd.hc,nd.alphaBr,nd.tempC],[1.2,900000,-0.1,20])
for(const magnet of magnets){
 assert.equal(magnet.tempC,20)
 assert.ok(magnet.hc>0&&magnet.alphaBr<0&&magnet.br>0)
 assert.ok(Math.abs(magnet.br/(mu0*magnet.muR)-magnet.hc)<1e-6)
 assert.throws(()=>toProjectBH(magnet.id),RangeError)
 for(const s of steel){
   const mat={name:s.name+' · '+magnet.name,source:s.source+'\n'+magnet.source,
     bh:toProjectBH(s.id),br20:magnet.br,alpha:magnet.alphaBr,muR:magnet.muR}
   const checked=pm.validate(mat,60)
   assert.ok(checked.ok,checked.errors?.join(' '))
   assert.ok(Math.abs(checked.br-magnet.br*(1+0.4*magnet.alphaBr))<1e-12)
   assert.deepEqual(pm.deserialize(pm.serialize(mat)).material,mat)
 }
}
assert.throws(()=>toProjectBH('unknown'),RangeError)
console.log('Modelica 4.0.0 verified: 5 fits, 5 paired hysteresis loops, 7 permanent magnets, 35 PM round trips')
