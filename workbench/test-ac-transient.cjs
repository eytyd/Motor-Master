// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./ac-design'),F=require('./ac-fem')
const close=(a,b,tol=1e-8)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b)
const base={od:108,bore:62,stack:74,shaft:16,gap:.4,Q:12,poles:4,turns:25,slotDepth:13,slotWidth:7,opening:2.3,tip:.8}
const x={...base,structure:'cage',bars:8,barDepth:8,barWidth:4.5,barBridge:.7,barOpening:1.2}
const T=require('./ac-transient')
const options={current:3.25,slip:.07,hz:50,steps:24,cycles:2,linearMuR:500,field:false}
for(const o of [{steps:10},{steps:24.5},{cycles:0},{cycles:25},{check:true},{full:true},{initialization:'bad'}])
 assert.equal(T.solve({x,options:{...options,...o}}).error,'transient-options')
assert.equal(T.solve({x:{...base,structure:'synrm',layers:2}}).error,'motion')
assert.equal(T.solve({x,options},()=>false).error,'cancelled')
assert.equal(T.solve({x,options:{...options,initialization:'zero'}},v=>v.done!==1).error,'cancelled')
function run(extra={},change={}){
 const o={...options,...extra,physics:'transient'},progress=[]
 const input={x:{...x,...change},options:o},frozen=JSON.stringify(input)
 const z=F.solve(input,p=>{progress.push(p)})
 assert.ok(z.ok,z.error)
 assert.equal(JSON.stringify(input),frozen)
 const t=z.summary,d=z.diagnostic.transient,L=z.rows.length,win=d.windows.at(-1)
 assert.equal(z.diagnostic.method,'rotating-p2-trapezoid')
 assert.equal(z.diagnostic.primary,'stressTorque')
 assert.equal(L,o.steps*o.cycles)
 assert.equal(z.trace.length,L)
 assert.equal(z.mesh.order,2)
 assert.ok(z.trace.every(t=>t.length===d.filaments*d.independentBars&&t.every(Number.isFinite)))
 assert.ok(progress.every((p,i)=>p.done<=p.total&&(!i||progress[i-1].done<=p.done)))
 assert.equal(progress.at(-1).done,L)
 close(z.rows.at(-1).time,o.cycles/o.hz)
 close(z.rows.at(-1).position,o.cycles*360*(1-o.slip)*2/x.poles)
 close(win.stressTorque,t.stressTorque)
 close(t.barCu+t.ringCu,t.rotorCu)
 close(t.input,t.statorCu+t.output+t.rotorCu+t.storedRate+t.powerMismatch)
 close(t.harmonicTorque,z.gapModes.reduce((a,v)=>a+v.torque,0))
 close(t.barCu,z.diagnostic.skin.layers.reduce((s,v)=>s+v.watts,0))
 assert.ok(t.residual<=2e-8&&t.kcl<1e-7&&t.rotorBalance<1e-6&&t.circuitResidual<1e-6)
 assert.ok(z.rows.every(r=>Math.abs(r.rotorCu-r.rotorEmf)<1e-6*Math.max(1,r.rotorCu)))
 if(o.field){
   const f=z.field
   assert.ok(f.xy.length===z.mesh.nodes*2&&f.az.every(Number.isFinite))
   for(let j=0;j<f.tri.length;j+=3){
     const a=2*f.tri[j],b=2*f.tri[j+1],c=2*f.tri[j+2],xy=f.xy
     assert.ok((xy[b]-xy[a])*(xy[c+1]-xy[a+1])>(xy[c]-xy[a])*(xy[b+1]-xy[a+1]))
   }
 }else assert.equal(z.field,null)
 return z
}
// Linear stationary rotor with exact trapezoidal work balance, including
// separately stored ring energy. No division by zero mechanical speed.
const zero=run({slip:1,steps:12,cycles:1,current:0,initialization:'zero'})
close(zero.summary.torque,0)
const locked=run({slip:1,cycles:1})
assert.equal(locked.summary.powerTorque,null)
assert.ok(Math.abs(locked.summary.powerMismatch)<1e-6)
assert.ok(locked.summary.rotorCu>0)
const moving=run({field:true})
assert.ok(moving.summary.torque>0&&moving.summary.rotorCu>0)
assert.ok(moving.rows.some(r=>Math.abs(r.torque-moving.summary.torque)>.001))
assert.ok(moving.diagnostic.transient.windows[1].torqueChange>=0)
assert.ok(moving.diagnostic.transient.slotSamples>=4)
assert.ok(moving.summary.torque!==moving.summary.powerTorque)
if(!process.argv.includes('--quick')){
 const z=run({steps:12,cycles:1,initialization:'zero',linearMuR:undefined,current:1.75},{bars:10})
 assert.ok(!z.mesh.antiPeriodic)
 assert.ok(z.summary.iterations>1&&z.summary.rotorCu>0&&z.summary.ringCu>0)
 assert.ok(!z.diagnostic.transient.settled)
 const check=run({steps:48,cycles:2})
 assert.ok(Math.abs(check.summary.powerMismatch)<Math.abs(moving.summary.powerMismatch))
}
console.log('AC transient P2, KCL, stored energy and motion passed',moving.summary.torque,moving.summary.rotorCu)
