// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const {records,license,version,doi,units}=require('./hefmag-data')
const code=fs.readFileSync(require.resolve('./hefmag-data'),'utf8')
require('../tools/hefmag-source.cjs').run('--check')
assert.match(code,/Massimo Pasquale \(INRIM\)/)
assert.match(code,/https:\/\/creativecommons.org\/licenses\/by\/4\.0\//)
assert.equal(license,'CC-BY-4.0')
assert.equal(doi,'10.5281/zenodo.5910893')
assert.equal(version,'1')
assert.deepEqual(units.loop,['A/m','T'])
assert.deepEqual(units.loopJ,['A/m','T'])
assert.equal(units.energyJm3,'J/m³')
assert.equal(units.lossWm3,'W/m³')
assert.ok(Object.isFrozen(records))
assert.equal(records.length,6)
assert.equal(new Set(records.map(r=>r.id)).size,6)
const context={}
vm.runInNewContext(code,context,{timeout:5000})
assert.equal(JSON.stringify(context.MMHEFMAG.records),JSON.stringify(records))
// Independent reference from Python math.fsum() on the original two .dat files.
const samples=[
 ['NO',0.50068903,0.500762791143097,45.99860705619104],
 ['NO',0.99911654,0.999253900020602,144.72197093058645],
 ['NO',1.5092237,1.511165561151471,345.47188923298677],
 ['GO',1.49978168,1.4998054466927744,114.55580584852387],
 ['GO',1.70011361,1.7001663651516208,152.09988213090548],
 ['GO',1.80080301,1.8009517246280737,188.44521011985287]
]
function shoelace(curve){
 return curve.reduce((sum,[x,y],i)=>{
   const [a,b]=curve[(i+1)%curve.length]
   return sum+(x*b-y*a)/2
 },0)
}
function close(x,y,tolerance=1e-9){
 assert.ok(Number.isFinite(x)&&Math.abs(x-y)<tolerance,x+' ≠ '+y)
}
for(const [i,m] of records.entries()){
 const [orientation,j,b,energy]=samples[i]
 assert.equal(m.orientation,orientation)
 assert.equal(m.kind,'hysteresis')
 assert.equal(m.license,license)
 assert.equal(m.frequency,50)
 assert.equal(m.thickness,orientation==='NO'?0.2:undefined)
 assert.ok(m.source.includes(doi))
 for(const key of ['bh','lossTable','density'])assert(!Object.hasOwn(m,key))
 assert.ok(Object.isFrozen(m)&&Object.isFrozen(m.loopJ)&&Object.isFrozen(m.loop))
 for(const c of [m.loop,m.loopJ]){
   assert.equal(c.length,4000)
   assert.ok(c.every(Object.isFrozen))
   close(shoelace(c),energy)
 }
 close(m.energyJm3,energy)
 close(m.lossWm3,50*energy)
 close(m.peakJ,j,1e-12)
 close(m.peakB,b,1e-12)
 close(m.peakH,Math.max(...m.loopJ.map(p=>Math.abs(p[0]))))
 for(const [k,[h,value]] of m.loopJ.entries()){
   const [field,flux]=m.loop[k]
   assert.equal(h,field)
   close(flux-value,mu0H(h),1e-14)
 }
}
function mu0H(h){return 4*Math.PI*1e-7*h}
assert.deepEqual(records[0].loopJ[2533],[5.548058,0.33468338])
assert.deepEqual(records[0].loopJ[2548],[3.89548,0.32579775])
assert.deepEqual(records[5].loopJ.at(-1),[-118.84656019,-1.80080002])
console.log('HEFMAG verified. 24,000 H/J points, 6 H/B conversions, 12 closed-area checks, no implicit density.')
