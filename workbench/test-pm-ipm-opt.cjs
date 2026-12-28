// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design'),F=require('./pm-ipm-field'),O=require('./pm-ipm-opt')
const {example}=require('./pm-losses')
const near=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<tol*Math.max(1e-7,Math.abs(b)),a+' vs '+b)
const g={...D.presets.flat,Q:24,poles:8,pitch:3,bus:72,watts:600,bore:50,od:88,dia:96,stack:54,magnet:2.8,shaft:16,gap:.42,bridge:.85,slotDepth:11,slotWidth:3.1,opening:1.3,wire:.9,turns:3,strands:4,branch:1,losses:example,otherLoss:5}
const {x,candidates:[a]}=D.generate(g)
const lock={turns:false,current:false,stack:false,magnet:false}
for(const options of [{margin:-.1},{margin:16},{arcChange:13},{stackGrowth:61},{current:1},{magnetChange:NaN}]){
 assert.equal(O.solve({x,a,options}).error,'options')
}
assert.equal(O.solve({x,a,seed:{id:2,iq:3}}).error,'options')
assert.equal(O.solve({x,a,seed:{id:-2,iq:0}}).error,'options')
assert.equal(O.solve({x,a:null}).error,'geometry')
const failed=O.solve({x,a,options:lock,seed:{id:-2,iq:3}})
assert.ok(!failed.ok&&!failed.candidates.length&&failed.baseline.reason==='torque')
const phases=new Set(),req={x,a,options:{...lock,current:true,margin:2}}
const r=O.solve(req,p=>phases.add(p.phase))
assert.ok(r.ok,JSON.stringify(r.rejects))
assert.deepEqual([...phases],['baseline','search','verify'])
assert.equal(r.candidates.length,1)
const tiny=O.solve({...req,seed:{id:0,iq:.01}})
assert.ok(tiny.ok&&tiny.candidates[0].margin>=2)
near(tiny.baseline.iq,.01)
const b=r.candidates[0]
assert.ok(b.margin>=2&&b.margin<2.11&&b.stage==='verify'&&b.level===2&&b.ok)
assert.ok(b.J<=x.jMax&&b.voltage<=b.available&&b.fill<=x.fill)
assert.equal(b.turns,a.turns);assert.equal(b.strands,a.strands);assert.equal(b.wire,a.wire)
near(b.stack,a.g.stack);near(b.arc,100*a.g.arc);near(b.magnet,a.g.magnet)
const w=x.rpm*Math.PI/30,e=w*a.g.poles/2
near(b.current,Math.hypot(b.id,b.iq)/Math.SQRT2)
near(b.J,b.current*4/(a.strands*Math.PI*a.wire**2))
near(b.voltage,Math.sqrt(1.5)*Math.hypot(a.resistance*b.id-e*b.psiQ,a.resistance*b.iq+e*b.psiD))
near(b.busCurrent,(b.torque*w+b.copper)/(x.bus*x.driveEff/100))
const loss=require('./pm-ipm').point({x,a,id:b.id,iq:b.iq}).losses
near(b.target*w,g.watts+g.otherLoss+loss.total)
const closed=O.solve({x,a,seed:{id:b.id,iq:b.iq},options:{...lock,margin:2}})
assert.ok(closed.ok)
assert.equal(closed.candidates[0].id,b.id);assert.equal(closed.candidates[0].iq,b.iq)
const v=D.generate({...D.presets.vee,bus:72,magnet:3,stack:65,stackMax:80})
const va=v.candidates[0],original=JSON.stringify(v)
const full=O.solve({x:v.x,a:va})
assert.ok(full.ok&&full.candidates.length>0,JSON.stringify(full.rejects))
assert.equal(original,JSON.stringify(v))
assert.ok(full.checked>full.rows.length)
for(const row of full.candidates){
 const rebuilt=D.generate(row.data)
 assert.equal(rebuilt.candidates.length,1)
 const z=rebuilt.candidates[0]
 for(const key of ['Q','poles','slotShape','slotDepth','slotWidth','bridge','web','vAngle','gap','bore','od'])assert.equal(z.g[key],va.g[key])
 assert.equal(z.branch,va.branch);assert.equal(z.pitch,va.pitch)
 assert.ok(row.stack<=80&&row.stack>=65&&row.magnet>=2.4&&row.magnet<=3.6&&Math.abs(row.arc-va.g.arc*100)<=8+1e-8)
 assert.ok(row.J<=v.x.jMax&&row.voltage<=row.available&&row.margin>=4)
}
const pick=full.candidates[0],out=D.generate(pick.data)
const independent=F.solve({x:out.x,a:out.candidates[0],id:pick.id,iq:pick.iq,level:2,map:false})
for(const y of ['torque','Ld','Lq','psiD','psiQ'])near(pick[y],independent[y])
console.log('IPM optimization, locks, load losses, constraints and independent field replay passed')
