// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const W=require('./pm-ipm-wave'),F=require('./pm-ipm-field'),D=require('./pm-design')
const near=(u,v,t=1e-9)=>assert.ok(Math.abs(u-v)<t*Math.max(1,Math.abs(v)),u+' vs '+v)
const tau=2*Math.PI,n=256,mu=4e-7*Math.PI,length=.054
const values=f=>Array.from({length:n},(_,k)=>f(k*tau/n))
for(const j of [1,4,37,87]){
 const a=.0005,b=.00017
 const x=values(t=>.03+a*Math.cos(t*j)),y=values(t=>-.4+b*Math.sin(t*j))
 const expected=Math.PI*length/mu*j*j*a*b/Math.sinh(j*Math.log(21/20))
 const s=W.annulus(x,y,20,21,length)
 near(s.torque,expected)
 near(W.annulus(y,x,20,21,length).torque,-expected)
 near(W.annulus(y,y,20,21,length).torque,0)
 assert.equal(s.terms[0].order,j)
}
assert.equal(W.annulus([1],[1],20,21,length),null)
const spectrum=W.spectrum(values(t=>3+Math.cos(4*t+tau/6)+.7*Math.sin(2*t)+.1*Math.cos(n*t/2)),6)
near(spectrum[0].phase,60);near(spectrum[1].phase,-90)
near(spectrum[0].order,24);near(spectrum[1].amplitude,.7)
assert.equal(spectrum[2].phase,null);near(spectrum[2].amplitude,.1)
const P=tau/24
const torque=W.virtualWork(values(t=>({coenergy:9+.012*Math.cos(4*t)+.001*Math.sin(t),torque:3})),P)
values(t=>3+24*(-.048*Math.sin(4*t)+.001*Math.cos(t))).forEach((v,i)=>near(v,torque[i]))
for(const [Q,poles,pitch,belt,back] of [[36,8,5,-20,-20],[54,12,4,0,20],[48,8,6,0,0],[30,10,3,0,0]]){
 for(const [mode,expected] of [['belt',belt],['magnetic',0],['return',back]]){
   const o=W.origin({Q,poles},{pitch},mode)
   near(o.electrical*360/tau,expected);near(o.mechanical*poles/2,o.electrical)
 }
}
const {x,candidates:[a]}=D.generate({...D.presets.vee,watts:650,bus:72})
const req={x,a,id:-6,iq:18,level:1,map:false}
const sweep=F.solve({...req,samples:8,origin:'belt'})
assert.ok(sweep.ok&&sweep.harmonic&&sweep.virtual)
near(sweep.virtual.mean,sweep.torque)
near(sweep.harmonic.mean,sweep.stressTorque,.04)
const direct=F.solve({...req,angle:sweep.angle,full:true})
near(sweep.rows[0].harmonicTorque,direct.harmonicTorque,1e-5)
near(sweep.rows[0].coenergy,direct.rows[0].coenergy,1e-6)
assert.ok(sweep.rows[0].gapModes.terms.length>0)
assert.equal(F.solve({...req,origin:'invalid'}).ok,false)
assert.equal(F.solve({...req,harmonics:false}).harmonic,null)
console.log('Two-circle torque, synchronous virtual work, spectrum, pitch and angular datums passed')
