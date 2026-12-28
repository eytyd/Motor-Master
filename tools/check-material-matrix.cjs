// SPDX-License-Identifier: GPL-3.0-only
// Exhaustive PM integration exercise, separate from quick and unit tests.
'use strict'
const assert=require('node:assert/strict')
const lib=require('../workbench/material-library')
const M=require('../workbench/pm-materials'),L=require('../workbench/pm-losses'),pm=require('../workbench/pm-design')
const {steels,magnets}=lib.snapshot()
const summary={}
for(const machine of ['servo','air']){
 const counts=summary[machine]={trials:0,feasible:0,infeasible:0,candidates:0}
 for(const s of steels){
   const loss=lib.losses(s.code)
   const parsed=L.parseLossCSV(L.lossCSV(loss.lossTable))
   assert.ok(parsed.ok)
   const losses={...loss,lossTable:parsed.lossTable}
   for(const m of magnets){
     const label=[machine,s.code,m.code].join(' / ')
     const input=lib.pair(s.code,m.code)
     const material=M.deserialize(M.serialize(input)).material
     assert.deepEqual(material,input,label)
     const r=pm.generate({...pm.presets[machine],magneticModel:'bh',material,magnetTemp:60,losses})
     assert.deepEqual(r.errors,[],label)
     counts.trials++
     if(!r.candidates.length){
       assert.ok(Object.values(r.rejected).some(n=>n>0),label)
       counts.infeasible++
       continue
     }
     assert.deepEqual(r.x.material,material,label)
     assert.deepEqual(r.x.losses.lossTable,losses.lossTable,label)
     counts.feasible++
     for(const a of r.candidates){
       assert.ok(a.result.ok&&a.result.current>0&&Number.isFinite(a.result.current)&&
         a.losses.iron>0&&Number.isFinite(a.losses.iron)&&a.result.efficiency>0&&a.result.efficiency<=1,label)
       counts.candidates++
     }
   }
 }
 assert.equal(counts.trials,steels.length*magnets.length)
 assert.ok(counts.feasible>0)
 console.log(machine,JSON.stringify(counts))
}
