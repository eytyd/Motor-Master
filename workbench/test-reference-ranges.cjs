// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const {estimate}=require('./reference-ranges.js')
const db={samples:[],models:[{id:'model1',series:'Test',target:'LSTACK',nFrame:9,n:21,med:4.5,p90:12,source:'stub'}]}
const exp={design:[['D0004',1.5,2],['D0005',1,1.25],['D0057',.5,.75],['D0117',21000,48000]].map(([id,lo,hi])=>({
 id,lo,hi,condition:'test',formula:'test',unit:'1',name:'test'
}))}
const run=(known={},kind='im3',opts={},more={})=>estimate(db,exp,{known,...more},kind,{rotor:'inner',...opts})
const k=Object.freeze({DI:100})
const trial=run(k,'im3',{scenarioPoles:6})
assert.equal(trial.assumedPoles,6)
assert.equal(trial.items[0].id,'LSTACK')
assert.ok(trial.items[0].different)
assert.ok(trial.items[0].rows.every(r=>r.grade==='低'&&r.note.includes('假设 6 极')))
assert.equal(k.POLES,undefined)
const input=Object.freeze({DI:100,POLES:4})
const fixed=run(input,'im3',{scenarioPoles:6})
assert.equal(fixed.assumedPoles,null)
assert.equal(fixed.items[0].rows[0].hi,Math.PI*50)
for(const kind of ['unknown','axial','linear','bldc','dc'])assert.deepEqual(run(input,kind).items,[])
for(const opts of [{rotor:'outer'},{experience:false},{joint:{status:'infeasible'}},
 {joint:{ranges:{LSTACK:{lo:10,hi:11}}}},{joint:{ranges:{LSTACK:{lo:123,hi:123}}}}])assert.deepEqual(run(input,'im3',opts).items,[])
for(const core of [{invalid:{NN:'error'}},{conflicts:[{}]},{issues:['bad']},{byId:{LSTACK:{kind:'公式',value:125}}}])
 assert.deepEqual(run(input,'im3',{},core).items,[])
assert.deepEqual(run({...input,LSTACK:115}).items,[])
const first=run({DS:{lo:110,hi:120}},'im1').items[0].rows[0]
assert.deepEqual([first.id,first.lo,first.hi,first.grade],['DI',55,90,'低'])
const motor=run({DI:80},'pmsm',{}, {byId:{TN:{kind:'公式',value:10}}}).items[0].rows[0]
assert.equal(motor.id,'LFE')
assert.ok(motor.lo>20&&motor.hi<48)
assert.equal(run({DI:80},'pmsm',{}, {byId:{TN:{kind:'样本',value:10}}}).items.length,0)
const x={id:'LSTACK',lo:210,hi:255,source:'经验',formula:'test',note:'test',rule:'model1'}
const core={results:[{id:'LSTACK',nodes:[x]}]}
assert.equal(run({PN:3000,POLES:4},'im3',{},core).items[0].rows[0].grade,'中等')
assert.equal(run(input,'im3',{},core).items[0].rows[0].grade,'低')
assert.equal(run(input,'im3',{experience:false},core).items.length,0)
assert.equal(x.grade,undefined)
console.log('Read-only reference estimates, distinct assumptions, formula precedence and conflict guards passed')
