// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design'),F=require('./pm-ipm-field'),Opt=require('./pm-ipm-opt')
const near=(a,b,t=1e-8)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' vs '+b)
// Analytic shear on an annulus. Br=C/r and Bt=D/r give an exact,
// radius-independent torque. A second non-gap triangle must be ignored.
const inner=20,outer=21,length=43,n=256,mu=4e-7*Math.PI
const nodes=[],elements=[],weights=[],Z=[],bx=[],by=[],C=.013,H=.0017
const ring=(r,i)=>[r*Math.cos(2*Math.PI*i/n),r*Math.sin(2*Math.PI*i/n)]
for(let i=0;i<n;i++){
 const p=ring(inner,i),q=ring(outer,i),s=ring(outer,i+1),t=ring(inner,i+1)
 for(const v of [[p,q,s],[p,s,t]]){
   const j=nodes.length
   elements.push([j,j+1,j+2]);nodes.push(...v);Z.push(0)
   const [[x,y],[a,b],[c,d]]=v
   weights.push(((a-x)*(d-y)-(b-y)*(c-x))*5e-7)
   for(const [u,w] of v){
     const X=(u/2+(x+a+c)/6)*.001,Y=(w/2+(y+b+d)/6)*.001,r2=X*X+Y*Y
     bx.push((C*X-H*Y)/r2);by.push((C*Y+H*X)/r2)
   }
 }
}
Z.push(1);elements.push([0,1,2]);weights.push(1000)
const evalStress=F.stress({ne:Z.length,nodes,elements,reps:Z.map((_,j)=>j),sectors:1},Z,weights,length,outer-inner)
const exact=length*.001*2*Math.PI*C*H/mu
near(evalStress(bx,by).stressTorque,exact,.0001)
near(evalStress(bx.map(x=>-x),by.map(x=>-x)).stressTorque,exact,.0001)
assert.equal(F.waveform([0,0,0,0]).ripple,null)
assert.equal(F.waveform([2]).peakToPeak,null)
assert.equal(F.waveform([2,4,2,4]).halfStep,1)
const {x,candidates:[a]}=D.generate({...D.presets.vee,watts:650,bus:72,barrierInner:.2,barrierOuter:.3,barrierShift:.1})
const req={x,a,id:-6,iq:18,level:1,map:false}
const sweep=F.solve({...req,samples:12}),whole=F.solve({...req,full:true})
assert.ok(sweep.ok&&whole.ok)
near(sweep.rows[0].stressTorque,whole.stressTorque,1e-6)
near(sweep.stressTorque,sweep.stress.mean)
near(sweep.cogging,sweep.coggingStats.mean)
near(sweep.rows[0].stressTorque,F.solve({...req,angle:sweep.span}).stressTorque,1e-6)
near(sweep.stressTorque,sweep.torque,.04)
assert.ok(sweep.stressTorque>0&&sweep.stress.ripple>0)
assert.ok(sweep.regions.barrierInner.area>0&&sweep.regions.barrierOuter.area>0)
assert.equal(sweep.regions.barrierOuter.saturatedArea,0)
const open=F.solve({...req,id:0,iq:0,angle:sweep.rows[1].angle})
near(open.stressTorque,sweep.rows[1].cogging)
assert.equal(open.torque,0)
const noEnd=F.solve({...req,a:{...a,inductances:{end:0}}})
near(noEnd.stressTorque,sweep.rows[0].stressTorque)
assert.equal(Opt.solve({x,a,options:{cycleSamples:5}}).error,'options')
console.log('Analytic gap integration, sign, sectors, open-circuit and periodic stress checks passed')
