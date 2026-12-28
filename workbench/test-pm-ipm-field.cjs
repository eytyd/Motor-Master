// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design'),F=require('./pm-ipm-field'),G=require('./pm-ipm-grid')
const near=(a,b,eps=1e-8)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=eps*Math.max(1e-7,Math.abs(a),Math.abs(b)),a+' vs '+b)
function get(kind,Q){
 const plan=D.generate({...D.presets[kind],Q,poles:Q===36?8:4,shaft:16,...(Q===24?{bore:62,od:115,dia:125,stack:72,magnet:3.5,arc:73,bridge:1.1,vAngle:132,web:1.4,gap:.62,slotWidth:3.5,slotDepth:15}:{}),watts:600})
 assert.ok(plan.candidates.length)
 return {x:plan.x,a:plan.candidates[0],id:-8,iq:18,level:1,angle:.077}
}
const vs=get('vee',36),fs=get('flat',24)
for(const o of [vs,fs]){
 const {a,id,iq}=o
 const r=F.solve(o),q=F.solve({...o,map:false,full:true})
 assert.ok(r.ok&&q.ok,JSON.stringify([r.error,q.error]))
 assert.equal(r.meshInfo.sectors,4)
 assert.equal(r.meshInfo.anti,a.g.Q===24)
 assert.equal(q.meshInfo.sectors,1)
 assert.ok(r.residual<=1e-8&&r.Ld>0&&r.Lq>0&&r.Ldd*r.Lqq>r.Ldq*r.Lqd)
 near(r.Ldq,r.Lqd,1e-6)
 near(r.Ld,(r.psiD-r.psiD0)/id)
 near(r.Lq,r.psiQ/iq)
 near(r.torque,.75*a.g.poles*(r.psiD*iq-r.psiQ*id))
 for(const y of ['Ld','Lq','psiD','psiQ','Ldd','Lqq','Ldq','torque','openD','openQ'])near(r[y],q[y],1e-6)
 for(const y of ['bar','bridge','web'])near(r.leakage[y],q.leakage[y],1e-6)
 assert.equal(r.leakage.web>0,a.g.structure==='vee')
 assert.ok(r.leakage.bar>r.leakage.bridge&&r.leakage.bridge>0)
 assert.ok(r.regions.shoe.area>0&&r.regions.bridge.peakT>=r.regions.bridge.meanT)
 assert.equal(r.map.xy.length,r.nodes*2)
 assert.equal(r.map.b.length,4*r.elements)
 assert.ok(r.map.az.every(Number.isFinite)&&r.map.b.every(v=>Number.isFinite(v)&&v>=0))
 assert.equal(r.map.tri.length,12*r.elements)
 assert.ok(r.map.tri.every(i=>i<r.nodes))
 for(const z of Object.values(r.regions))assert.ok(z.area+1e-15>=z.saturatedArea&&z.area+1e-15>=z.beyondArea)
 // Check physical area, winding current integrals, and P2 nodal gradients.
 const mesh=G.assemble(a.g,a,o.angle,1),m=G.discretize(mesh,a.g)
 const slot=(a.g.slotDepth-.8-a.g.wedge)*a.g.slotWidth*1e-6
 for(const area of m.slotArea)near(area,slot)
 const sum=Object.values(r.regions).reduce((t,z)=>t+z.area,0)
 near(sum,Math.PI*(a.g.od*a.g.od-a.g.shaft*a.g.shaft)*.25e-6,.006)
 // Differential tensor versus a separate pair of two-sided derivatives.
 const model=F.setup(o,o.angle)
 const h=.0002
 const p=model.state(id+h,iq),b=model.state(id-h,iq),u=model.state(id,iq+h),v=model.state(id,iq-h)
 near((p.psiD-b.psiD)/(2*h),r.Ldd,2e-3)
 near((u.psiQ-v.psiQ)/(2*h),r.Lqq,2e-3)
 near((p.psiQ-b.psiQ)/(2*h),r.Lqd,.04)
 near((u.psiD-v.psiD)/(2*h),r.Ldq,.04)
 const zero=F.solve({...o,id:0,iq:0,map:false})
 assert.equal(zero.Ld,null);assert.equal(zero.Lq,null)
 assert.ok(Math.abs(zero.torque)<1e-12)
 near(zero.psiD,r.openD,1e-6)
}
const s=F.solve({...vs,samples:4,map:false})
assert.ok(s.ok&&s.rows.length===4)
near(s.span,Math.PI/12)
near(s.torque,s.rows.reduce((a,b)=>a+b.torque/4,0))
const series=F.batch({...vs,map:false},[{id:0,iq:0},{id:-8,iq:18}])
assert.ok(series.ok&&!series.results[0].map)
near(series.results[1].psiQ,s.rows[0].psiQ)
const test=F.solve({...fs,x:{...fs.x,br:0},linearMuR:2000,map:false})
assert.ok(test.ok&&test.openD===0&&test.openQ===0)
near(test.Ld,test.Ldd,1e-6)
for(const invalid of [{level:4},{samples:3},{x:{}},{iq:NaN},{angle:NaN},{a:{}},{stackingFactor:1.1},{a:{...vs.a,g:{...vs.a.g,slotShape:'u'}}}]){
 assert.equal(F.solve({...vs,...invalid}).ok,false)
}
console.log('P2 interior field, flux cuts, symmetry and antiperiodic constraints, Jacobian, current axes, maps and scan passed')
