// SPDX-License-Identifier: GPL-3.0-only
// Exercise only single-valued MSL fits and the seven generic linear magnet examples.
'use strict'
const assert=require('node:assert/strict')
const {records}=require('../workbench/open-modelica')
const {publicPair}=require('../workbench/material-shelf')
const PM=require('../workbench/pm-design')
for(const machine of ['servo','air']){
 const stats={trials:0,feasible:0,infeasible:0,candidates:0}
 for(const steel of records.filter(x=>x.kind==='steel'))for(const magnet of records.filter(x=>x.kind==='magnet')){
   const material=publicPair(steel.id,magnet.id)
   const result=PM.generate({...PM.presets[machine],material,magneticModel:'bh',magnetTemp:20})
   assert.deepEqual(result.errors,[])
   stats.trials++
   if(!result.candidates.length){
     assert.ok(Object.keys(result.rejected).length)
     stats.infeasible++
   }else stats.feasible++
   for(const c of result.candidates){
     assert.ok(c.result.ok&&Number.isFinite(c.result.current)&&c.result.current>0&&Number.isFinite(c.Bg)&&c.Bg>0)
     stats.candidates++
   }
 }
 assert.equal(stats.trials,35)
 assert.ok(stats.feasible>0)
 console.log('Modelica 20 C',machine,JSON.stringify(stats))
}
