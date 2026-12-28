// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./ac-design')
const F=require('./ac-fem')
const material=require('./pm-materials').example
const close=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),a+' vs '+b)
const defaults=D.clean()
for(const k of D.kinds){
 const a=D.generate(k,defaults[k])
 assert.ok(a.ok&&a.passing>=2)
 assert.ok(!D.generate(k,{...defaults[k],Q:33}).ok)
 assert.ok(!D.generate(k,{...defaults[k],poles:5}).ok)
 const z=a.candidates[0]
 assert.ok(!z.checks.length)
 const locked=D.generate(k,{...defaults[k],...D.freeze(z)})
 assert.equal(locked.candidates.length,1)
 assert.deepEqual(locked.candidates[0],z)
 // The field selector must leave the operating point and the circuit core
 // loss untouched. User inputs also survive a library override and reload.
 const choose=fieldSteel=>D.clean({[k]:{...defaults[k],...D.freeze(z),core:19,material,fieldSteel}})[k]
 const source=choose(undefined),baseline=D.generate(k,source)
 assert.equal(D.steelID(source),'custom')
 assert.equal(D.steelID(a.x),'fit-m350-50a')
 assert.equal(D.fieldGrade(source).bh.length,material.bh.length)
 for(const id of [D.defaultSteel,...D.fieldGrades().map(g=>g.id)]){
   const fresh=D.clean(JSON.parse(JSON.stringify({[k]:choose(id)})))[k]
   assert.deepEqual(fresh.material,material)
   const loaded=D.generate(k,fresh)
   assert.deepEqual(loaded.candidates,baseline.candidates)
   assert.equal(D.fieldGrade(loaded.x).id,id)
   assert.equal(D.prepare({...fresh,structure:k}).x.fieldSteel,id)
 }
 const x=baseline.x
 const bad=id=>F.setup({x:{...x,fieldSteel:id},a:baseline.candidates[0]})
 assert.equal(bad('missing').error,'material')
 assert.equal(bad('cn-35w270').material.id,'cn-35w270')
 assert.equal(bad('custom').material.id,'custom')
 assert.equal(bad(D.defaultSteel).material.id,D.defaultSteel)
 function check(w){
   assert.ok(w.ok&&w.torque>=0&&w.current>=0&&w.pf>=0&&w.pf<=1+1e-9)
   close(w.input,w.output+w.iron+w.cu+w.rotorCu+w.drag)
   close(w.input,Math.sqrt(3)*w.voltage*w.current*w.pf)
   close(w.torque*w.rpm*Math.PI/30,w.output+w.drag)
 }
 for(const v of a.candidates){
   check(v.t);close(v.t.output,a.x.watts)
   assert.ok(v.t.airFlux>=0)
 }
 const rows=D.curve(a.x,z)
 rows.forEach(check)
 if(k==='cage'){
   close(rows[0].rotorCu,rows[0].gap)
   close(rows.at(-1).torque,0)
   assert.equal(D.cage(z.c,-.01).ok,false)
   assert.equal(D.generate(k,{...defaults[k],bars:36,Q:36}).error,'bars')
   const c=D.generate(k,{...defaults[k],...D.freeze(z),R2:z.c.R2*1.1}).candidates[0]
   assert.ok(c.t.slip>z.t.slip)
   close(D.cage(c.c,1.1*z.t.slip).torque,z.t.torque)
 }else{
   const variants=[2,3,4].map(layers=>D.generate(k,{...defaults[k],...D.freeze(z),layers}).candidates[0].c.Lq)
   assert.equal(new Set(variants).size,3)
   assert.equal(D.parse(k,{...defaults[k],Ld:10,Lq:10}).ok,false)
   assert.ok(!D.generate(k,{...defaults[k],...D.freeze(z),Ld:.03,Lq:.02}).candidates.length)
   assert.ok(rows.every(w=>w.voltage<=a.x.line+1e-8&&w.current<=a.x.limit+1e-8))
   close(D.sync(z.c,10,0,z.c.ns).torque,0)
   close(D.sync(z.c,10,3,z.c.ns).torque,45*z.c.p*(z.c.Ld-z.c.Lq))
 }
 assert.equal(D.clean({...defaults,[k]:{...defaults[k],pick:z.id}})[k].pick,z.id)
 console.log(k,a.passing,a.candidates.length,z.t.rpm,z.t.eta)
}
console.log('Magnet-free sizing, locks, limits and power balances passed')
