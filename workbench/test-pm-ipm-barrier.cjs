// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const section=require('./pm-section'),mesh=require('./pm-ipm-mesh'),design=require('./pm-design')
const field=require('./pm-ipm-field')
const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1e-6,Math.abs(b)),a+' vs '+b)
const base={...design.presets.vee,bus:72,stack:65}
const zero={barrierInner:0,barrierOuter:0,barrierShift:0}
const lengths={barrierInner:.2,barrierOuter:.3,barrierShift:.1}
const original=design.generate(base).candidates[0]
const plain=design.generate({...base,...zero}).candidates[0]
assert.deepEqual(plain.g,original.g)
assert.equal(plain.id,original.id)
assert.deepEqual(section.interior(plain.g),section.pocket(original.g))
assert.doesNotMatch(section.svg(plain.g),/barrier/)
const locked={...base,...design.freeze(original)}
function plan(input){
 const out=design.generate(input)
 assert.deepEqual(out.errors,[])
 assert.ok(out.candidates.length,JSON.stringify(out.rejected))
 const a=out.candidates[0]
 return {a,x:out.x}
}
const {a,x}=plan({...locked,...lengths})
assert.notEqual(a.id,original.id)
const reload=plan({...x,...design.freeze(a)})
assert.equal(reload.a.id,a.id)
for(const k of Object.keys(lengths))assert.equal(reload.a.g[k],lengths[k])
near(a.circuit.barWidth,original.circuit.barWidth-.5)
assert.ok(a.circuit.B1<original.circuit.B1)
assert.ok(a.circuit.parallel<original.circuit.parallel)
assert.ok(design.generate({...base,...lengths,barrierShift:-.4}).errors.length)
for(const structure of ['flat','spm']){
 const o=design.generate({...design.presets.flat,structure,...lengths,barrierInner:'invalid'})
 assert.ok(!Object.hasOwn(o.x,'barrierInner'))
}
const g=a.g
for(const patch of [{barrierShift:.31},{barrierShift:-.21},{barrierInner:-1},{barrierOuter:Infinity},{barrierOuter:40}]){
 const bad={...g,...patch}
 assert.ok(section.checkIPM(bad))
 assert.equal(section.svg(bad),'')
 assert.equal(mesh.build({g:bad}).error,'geometry')
}
const pocket=section.pocket(g)
for(const shift of [-.2,0,.1,.3]){
 const u={...g,barrierShift:shift},insert=section.inserts(u),[A,C,B,D]=insert.bar
 assert.deepEqual(insert.slot,pocket)
 near(len(A,C),a.circuit.barWidth)
 near(len(C,B),g.magnet)
 near(len(B,D),a.circuit.barWidth)
 near(len(A,D),g.magnet)
 near(len(pocket[0],A),insert.inner);near(len(pocket[2],B),insert.outer)
 const svg=section.svg(u)
 assert.equal(svg.includes('data-part="barrier-inner"'),insert.inner>0)
 assert.equal(svg.includes('data-part="barrier-outer"'),insert.outer>0)
 assert.doesNotMatch(svg,/<text|NaN|undefined/)
 for(const level of [1,2,3]){
   const m=mesh.build({g:u,level})
   assert.ok(m.ok,m.error)
   const scale=2*g.poles*g.magnet
   near(m.magnetArea,scale*a.circuit.barWidth)
   near(m.innerAirArea,scale*insert.inner);near(m.outerAirArea,scale*insert.outer)
   assert.equal(m.elements.length,2*m.nodes.length-m.inner.length-m.outer.length)
   for(const [i,j,k,z,mx,my] of m.elements){
     if(z===11||z===12)assert.ok(mx==null&&my==null)
     if(z===1)near(Math.hypot(mx,my),1)
   }
   for(const c of m.cuts){
     near(len(...c.bar.map(i=>m.nodes[i])),a.circuit.barWidth)
     near(len(...c.bridge.map(i=>m.nodes[i])),g.bridge)
     near(len(...c.web.map(i=>m.nodes[i])),g.web/2)
   }
 }
}
const solve=shift=>{
 const model=plan({...locked,...lengths,barrierShift:shift})
 near(model.a.circuit.B1,a.circuit.B1)
 const f=field.solve({...model,id:-5,iq:12,level:1})
 assert.ok(f.ok,f.error)
 const scale=2*g.poles*g.magnet*1e-6
 near(f.regions.barrierInner.area,scale*(.2+shift))
 near(f.regions.barrierOuter.area,scale*(.3-shift))
 assert.ok(f.map.region.includes(11)&&f.map.region.includes(12))
 assert.ok(f.map.magnets.length===2*g.poles)
 assert.equal(f.regions.barrierInner.saturatedArea,0)
 assert.equal(f.regions.barrierOuter.saturatedArea,0)
 return f.torque
}
assert.ok(Math.abs(solve(0)-solve(.1))>1e-6)
console.log('V pocket dimensions, ends, translation, cuts and direct field response verified')
