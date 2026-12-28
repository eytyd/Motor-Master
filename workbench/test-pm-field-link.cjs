// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const M=require('./pm-design'),D=require('./pm-dq'),link=require('./pm-field-link')
const curves=require('./pm-materials').example
for(const preset of ['servo','air']){
 const {x,candidates:[a]}=M.generate({...M.presets[preset],material:curves,magneticModel:'bh',saturationModel:'coupled'})
 const g={...x,...M.freeze(a)},id=-2,iq=6
 const network=D.point({x,a,id,iq}),end=a.inductances.end
 const input={g,id,iq,network,mode:'all',count:120,end}
 const progress=[]
 const result=link.solve(input,event=>progress.push(event.phase))
 assert.ok(result.ok,JSON.stringify([result.error,result.sdm?.error,result.fem?.error]))
 const {sdm:s,fem:f}=result
 assert.deepEqual(progress,['fem'])
 assert.ok(result.fieldDifference>0&&Number.isFinite(result.fieldDifference))
 for(const v of [s,f]){
   assert.ok(v.Ld>0&&v.Lq>0&&v.residual<1e-7)
   assert.equal(v.points.length,120)
   assert.ok(Math.abs(v.psiD-v.psiD0-id*v.Ld)<1e-16)
   assert.ok(Math.abs(v.psiQ-iq*v.Lq)<1e-16)
 }
 const derived={Ld:s.Ld,Lq:s.Lq,psiD:s.psiD,psiQ:s.psiQ}
 const fast=link.solve({...input,mode:'auto',network:derived})
 assert.ok(fast.ok&&!fast.fem&&fast.reasons.length===0)
 const auto=link.solve({...input,mode:'auto',network:{...derived,Lq:2*s.Lq}})
 assert.ok(auto.ok&&auto.fem&&auto.reasons.includes('Lq'))
 assert.deepEqual(auto.fem,f)
 const open=link.solve({...input,id:0,iq:0,mode:'sdm'})
 assert.equal(open.sdm.Ld,null)
 assert.equal(open.sdm.Lq,null)
 const bare=link.solve({...input,end:0,mode:'sdm'}).sdm
 assert.ok(Math.abs(s.Lq-bare.Lq-end)<1e-15)
 assert.equal(link.solve({...input,level:3}).ok,false)
 assert.equal(link.solve({...input,g:{...g,structure:'vee'}}).ok,false)
}
console.log('Field link tests passed')
