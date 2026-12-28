// SPDX-License-Identifier: GPL-3.0-only
// Isolate the new loss maps. A separate MSL pair supplies magnetic behaviour.
'use strict'
const assert=require('node:assert/strict'),E=require('../workbench/experimental-materials')
const S=require('../workbench/material-shelf'),D=require('../workbench/pm-design')
const open=S.openEntries()
const byName=name=>open.find(m=>m.name===name).id
const material=S.publicPair(byName('M350-50A'),byName('PlasticNdFeB'))
for(const control of ['foc','six']){
 const output={control,trials:0,feasible:0,screened:0,screenedAt:{},boundsRejected:0}
 for(const m of E.eligible){
   const losses={source:E.reference(m),density:m.density,frictionTorque:0,windageRef:0,lossTable:m.lossTable}
   for(const hz of [50,75,100,125]){
     const engine=D.generate({...D.presets.servo,control,watts:100,bus:48,dia:125,poles:8,Q:24,slotDepth:12,slotWidth:4,
       rpm:15*hz,magneticModel:'bh',magnetTemp:20,material,losses})
     assert.deepEqual(engine.errors,[])
     if(hz===125){
       assert.equal(engine.candidates.length,0)
       assert.ok(Object.keys(engine.rejected).some(k=>k.includes('频率超出铁损表范围')))
       output.boundsRejected++
       continue
     }
     output.trials++
     if(!engine.candidates.length){
       assert.ok(Object.keys(engine.rejected).length)
       output.screened++
       output.screenedAt[hz]=(output.screenedAt[hz]||0)+1
     }else output.feasible++
     for(const a of engine.candidates){
       assert.ok(a.result.ok&&a.losses.mode==='table')
       assert.equal(a.losses.source,losses.source)
       assert.ok(a.losses.iron>0&&Number.isFinite(a.losses.iron))
       assert.ok(a.result.efficiency>0&&a.result.efficiency<=1)
     }
   }
 }
 assert.equal(output.trials,81)
 assert.equal(output.boundsRejected,27)
 assert.ok(output.feasible>0)
 console.log(JSON.stringify(output))
}
