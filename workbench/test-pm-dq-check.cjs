// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const M=require('./pm-design'),D=require('./pm-dq'),R=require('./pm-dq-check')
const {x,candidates}=M.generate({...M.presets.servo,magneticModel:'bh',material:require('./pm-materials').example})
const a=candidates[0]
const points=[25,50].map(deg=>{
 const rad=deg*Math.PI/180,id=-a.loaded.iq*Math.sin(rad),iq=a.loaded.iq*Math.cos(rad)
 return {...D.point({x,a,id,iq}),psiD0:D.point({x,a,id:0,iq}).psiD}
})
const r=R.bind(x,a,'Test',points)
assert.ok(r)
assert.deepEqual(R.clean(JSON.parse(JSON.stringify(r))),r)
assert.ok(R.matches(r,x,a))
const base={...r.design.data,emfModel:'smooth',inductanceModel:'uniform'}
const other=M.generate(base)
assert.ok(R.matches(r,other.x,other.candidates[0]))
for(const patch of [{temp:21},{magnetTemp:33},{rpm:1800},{turnExtra:1},{wire:1.3},{slotWidth:5.12}]){
 const t=M.generate({...base,...patch})
 assert.equal(R.matches(r,t.x,t.candidates[0]),false)
}
for(const change of [{id:0},{iq:0},{id:'3'},{psiD:NaN},{Ld:points[0].Ld*1.5},{torque:null},{psiD0:0},{Lq:-1}]){
 assert.equal(R.clean({...r,points:[{...points[0],...change}]}),null)
}
assert.equal(R.clean({...r,points:Array(31).fill(points[0])}),null)
assert.equal(R.clean({...r,method:'SPM-DQ-2'}),null)
console.log('Reference isolation, scheme switching, temperatures and invalid reference rejection passed')
