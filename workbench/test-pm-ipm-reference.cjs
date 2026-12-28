// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict'), R=require('./pm-ipm-reference')
const g={Q:60,poles:10},p={id:-2,iq:4}
const traces=[720,1440,2160].map(gap=>{
 const open=Array.from({length:576},(_,j)=>.12*Math.sin(j*Math.PI/24))
 return {gap,key:'a',source:'MC',load:open.map(v=>3+v),open}
})
const csv=R.csv('a',g,traces,null,p,null)
const z=R.parse(csv,g)
assert.ok(z.ok&&z.check.passed&&z.count===576&&z.check.order===12)
for(const t of [csv.replace(',720,',''),csv.replace('0,3,0','1,3,0'),csv.replace('-2,4,','-2,5,'),csv+'=test','',csv.replaceAll(',1440,',',720,')]){
 assert.equal(R.parse(t,g).ok,false)
}
assert.equal(R.parse(csv,{...g,Q:75}).reason,'motor')
const rows=traces.map(t=>({key:'a',source:'Motor-CAD',gap:t.gap,rpm:3750,ok:true,iq:2,psiD:.035,psiQ:.009,torque:4}))
const s=R.csv('a',g,[],rows,p,10)
assert.ok(R.parse(s,g).check.passed)
assert.ok(!R.parse(s.trimEnd().slice(0,-1)+'2',g).check.passed)
assert.equal(R.parse(s.replace('3750','3000'),g).ok,false)
console.log('Independent reference trace and weak-field CSV checks passed')
