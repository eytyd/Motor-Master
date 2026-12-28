// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const pack=require('./experiment-pack.cjs')
const {records,bands}=require('./experimental-materials')
const {parseLossCSV,validate}=require('./pm-losses')
const {parseBH}=require('./pm-materials')
const files=new Map()
pack(files)
assert.equal(files.size,155)
const index=JSON.parse(files.get('experiments/index.json'))
const {csvColumns}=index
assert.equal(index.format,'MotorMaster/ExperimentalMaterials/1')
assert.equal(index.license,'CC-BY-4.0')
assert.deepEqual(index.records.map(r=>r.id),records.map(r=>r.id))
assert.equal(index.records.length,40)
assert.equal(new Set([...files.keys()].map(k=>k.toLowerCase())).size,files.size)
const referenced=new Set()
for(const [name,text] of files){
 assert.match(name,/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/)
 assert.ok(!name.includes('..')&&text.length>0&&!text.includes('\r'))
 if(!name.startsWith('experiments/')){
   const original=fs.readFileSync(path.resolve(__dirname,'..',name),'utf8').replace(/\r\n/g,'\n')
   assert.equal(text,original,name)
 }
}
// Reparse the tabular outputs exactly as an independent consumer would.
function read(name,kind){
 const text=files.get(name)
 assert.ok(text,name)
 referenced.add(name)
 const [header,...rows]=text.trimEnd().split('\n')
 assert.equal(header,csvColumns[kind],name)
 assert.ok(rows.length>0)
 assert.equal(parseBH(text).ok,false,name+' is not a single-valued B–H curve')
 if(kind!=='lossTable')assert.equal(parseLossCSV(text).ok,false,name+' is not an iron loss input')
 return rows.map(row=>row.split(',').map((value,k)=>
   k===0&&header.startsWith('id,')?value:Number(value)))
}
let nodes=0,cycles=0,points=0,loops=0,hePoints=0,pressure=0,ribbons=0,ribbonPoints=0
for(const [i,m] of records.entries()){
 const r=index.records[i]
 assert.ok(!m.local&&!r.local&&r.doi===m.doi&&r.source===m.source)
 assert.equal(r.license,index.license)
 assert.ok(files.get(r.notice)?.includes(m.doi),r.notice)
 assert.equal(r.verifiedLoss,m.family==='UFSC')
 assert.equal(r.referenceOnly,!r.verifiedLoss)
 assert.equal(!!r.files.lossTable,r.verifiedLoss)
 for(const key of ['lossTable','amplitudeTable','bh','loop','loopJ','ribbonTable'])assert(!Object.hasOwn(r,key))
 if(m.family==='UFSC'){
   assert.equal(r.density,m.density)
   assert.equal(r.thickness,m.thickness)
   assert.equal(r.angle,m.angle)
   assert.equal(r.stressMPa,m.stressMPa)
   assert.deepEqual(r.bands,bands(m))
   assert.deepEqual(r.bands.map(b=>b.hz),[50,100])
   assert.match(r.files.lossTable,/\.mm-loss\.csv$/)
   const table=read(r.files.lossTable,'lossTable')
   assert.deepEqual(table,m.lossTable)
   const got=parseLossCSV(files.get(r.files.lossTable))
   assert.ok(got.ok,r.id)
   assert.deepEqual(got.lossTable,m.lossTable)
   assert.ok(validate({source:r.source,density:r.density,lossTable:got.lossTable,frictionTorque:0,windageRef:0}).ok)
   const amp=read(r.files.amplitudeTable,'amplitudeTable')
   assert.deepEqual(amp,m.amplitudeTable)
   assert.deepEqual(amp.map(row=>row.slice(0,2)),table.map(row=>row.slice(0,2)))
   nodes+=table.length
   assert.equal(r.cycles.length,m.stressMPa===0?9:2)
   for(const [j,cycle] of r.cycles.entries()){
     const origin=m.cycles[j]
     for(const field of ['frequency','peakB','energyJkg','relativeError'])assert.equal(cycle[field],origin[field])
     const rows=read(cycle.file,'cycle')
     assert.equal(rows.length,cycle.count)
     assert.equal(rows.length,origin.points.length)
     for(const [k,[n,h,b]] of rows.entries()){
       assert.equal(n,k+1)
       assert.equal(h,origin.points[k][0])
       assert.equal(b,origin.points[k][1])
     }
     points+=rows.length
     cycles++
   }
 }else if(m.family==='HEFMAG'){
   const rows=read(r.files.loop,'loop')
   assert.equal(rows.length,4000)
   assert.equal(r.density,undefined)
   const v=read(r.files.volumeLoss,'volumeLoss').find(a=>a[0]===r.id)
   assert.deepEqual(v,[r.id,m.frequency,m.peakJ,m.peakB,m.peakH,m.energyJm3,m.lossWm3])
   for(const [k,[h,j,b]] of rows.entries()){
     assert.equal(h,m.loop[k][0])
     assert.equal(b,m.loop[k][1])
     assert.equal(j,m.loopJ[k][1])
     assert.ok(Math.abs(b-j-4e-7*Math.PI*h)<1e-14)
   }
   hePoints+=rows.length
   loops++
 }else if(m.family==='Stress'){
   const actual=read(r.files.pressure,'pressure').find(a=>a[0]===r.id)
   assert.deepEqual(actual,[r.id,m.stressMPa,m.frequency,m.peakB,m.lossWkg,m.lossStdWkg,...m.replicatesWkg])
   pressure++
 }else{
   const rows=read(r.files.ribbon,'ribbon')
   assert.equal(r.thicknessUm,m.thicknessUm)
   assert.equal(r.density,m.densityKgM3)
   assert.deepEqual(rows,m.ribbonTable)
   ribbonPoints+=rows.length
   ribbons++
 }
}
assert.deepEqual([nodes,cycles,points],[1271,75,189000])
assert.deepEqual([loops,hePoints,pressure,ribbons,ribbonPoints],[6,24000,3,4,96])
assert.equal([...files.keys()].filter(k=>k.endsWith('.mm-loss.csv')).length,27)
assert.deepEqual(referenced,new Set([...files.keys()].filter(k=>k.endsWith('.csv'))))
// Do not overwrite an earlier bundle entry or partially append on a collision.
const conflict=new Map([['experiments/index.json','other']])
assert.throws(()=>pack(conflict),/duplicate/)
assert.deepEqual([...conflict],[['experiments/index.json','other']])
console.log('Experiment pack verified. 27 importable loss CSVs, 1271 nodes, 81 loop files with 213000 points, 3 compression conditions and 96 ribbon points.')
