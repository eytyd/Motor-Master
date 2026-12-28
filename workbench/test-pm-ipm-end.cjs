// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design'),L=require('./pm-inductance'),W=require('./winding-layout'),F=require('./pm-ipm-field')
const pi=Math.PI
function near(actual,expected,eps=2e-10){
  assert.ok(Math.abs(actual-expected)<=eps*Math.max(Math.abs(expected),1e-12),actual+' vs '+expected)
}
function example(Q,poles,pitch,opts={}){
  const plan=D.generate({...D.presets.flat,Q,poles,pitch,bus:96,watts:500,slotWidth:Q===36?2.28:Q===24?3.1:5.2,
    slotDepth:12,slotShape:'rect',gap:.48,od:95,opening:1.15,stack:65,arc:76,bridge:.9,...opts})
  assert.ok(plan.candidates.length)
  const a=plan.candidates[0]
  const request={g:{...a.g,structure:'spm',magnet:1e-8},kw:a.kw,pitch,series:a.series,muR:1,carter:a.circuit.carter,
    model:'spectral',endModel:'ipm',mlt:a.mlt}
  const l=L.solve(request)
  assert.ok(l.ok)
  const m=l.endDetail
  assert.equal(m.method,'diamond-image')
  near(m.end,m.direct+m.image);near(m.end,m.self+m.mutual)
  near(a.inductances.end,l.end)
  assert.ok(m.inner<m.outer&&m.rise>0)
  return {request,a,x:plan.x,m}
}
// Independently segment every coil with three times the production sampling.
// Use a real and imaginary excitation, both stack ends, and all ordered
// coil pairs. This calculation never uses the folded lag correlation.
function allPairs(v,reverse){
  const {a,m}=v,{Q,poles}=a.g
  const slots=W.solve({Q,POLES:poles,PITCH:a.pitch,LAYERS:2}).slots
  const n=3*m.n
  const points=slots.map(({top},i)=>{
    const phi=(reverse?-1:1)*'AcBaCb'.indexOf(top)*pi/3
    const xy=t=>{
      const theta=2*pi*(i+t*a.pitch)/Q,r=(1-t)*m.inner+t*m.outer
      return [r*Math.cos(theta),r*Math.sin(theta),2*m.rise*Math.min(t,1-t)]
    }
    let length=0
    const path=Array.from({length:n},(_,j)=>{
      const [x,y,z]=xy(j/n),[u,w,h]=xy((j+1)/n)
      length+=Math.hypot(u-x,w-y,h-z)
      return {x:(x+u)/2,y:(y+w)/2,z:(z+h)/2,dx:u-x,dy:w-y,dz:h-z}
    })
    near(length,a.mlt/2-a.g.stack,2e-5)
    return {r:Math.cos(phi),s:Math.sin(phi),path}
  })
  let direct=0,image=0
  for(const p of points)for(const q of points){
    const weight=p.r*q.r+p.s*q.s
    for(const u of p.path)for(const w of q.path){
      const r2=(u.x-w.x)**2+(u.y-w.y)**2+m.gmd**2
      direct+=weight*(u.dx*w.dx+u.dy*w.dy+u.dz*w.dz)/Math.sqrt(r2+(u.z-w.z)**2)
      image+=weight*(u.dx*w.dx+u.dy*w.dy-u.dz*w.dz)/Math.sqrt(r2+(u.z+w.z)**2)
    }
  }
  return 2e-10/3*(a.turns/a.branch)**2*(direct+image)
}
for(const v of [example(9,8,1),example(12,4,3),example(12,8,1,{slotShape:'trap',slotBottom:6,wedge:.3})]){
  const z=allPairs(v,false)
  near(z,allPairs(v,true))
  near(v.m.end,z,.003)
}
for(const v of [example(36,8,4),example(36,8,5),example(36,6,6),example(24,4,6),example(12,10,1)]){
  const {a,m,request:r}=v,{g}=r
  near(m.inner,g.bore/2+.8+(g.slotDepth-.8)/4)
  near(m.outer,g.bore/2+.8+3*(g.slotDepth-.8)/4)
  near(m.gmd,Math.exp(-.25)*Math.sqrt((g.slotDepth-.8)*g.slotWidth/(2*pi)))
  near(L.solve({...r,series:2*r.series}).end,4*m.end)
  const plus=L.solve({...r,g:{...g,stack:g.stack+5},mlt:r.mlt+10})
  near(plus.end,m.end)
  const x2={...g}
  for(const key of ['bore','stack','slotWidth','opening','gap','magnet'])x2[key]*=2
  // Scale the winding window about its inner boundary, excluding
  // the fixed 0.8 mm throat in the production slot model.
  x2.bore+=1.6;x2.slotDepth=2*g.slotDepth-.8
  near(L.solve({...r,g:x2,mlt:r.mlt*2}).end,2*m.end)
  const long=L.solve({...r,mlt:r.mlt+20})
  assert.ok(long.endDetail.rise>m.rise)
  const short=L.solve({...r,mlt:2*g.stack+1})
  assert.equal(short.endDetail.reason,'short');near(short.end,short.loop)
  const slender=L.solve({...r,mlt:r.mlt+1000})
  assert.equal(slender.endDetail.reason,'slender')
  assert.equal(L.solve({...r,endModel:'invalid'}).ok,false)
  assert.equal(L.solve({...r,endModel:undefined}).endDetail,undefined)
  assert.equal(a.inductances.endDetail.method,'diamond-image')
}
// Exercise actual series and parallel topology through the design engine.
const fixed={turns:3,wire:.8,strands:4}
const ends=[1,2,4].map(branch=>example(36,8,5,{...fixed,branch}).m.end)
near(ends[0],4*ends[1]);near(ends[0],16*ends[2])
near(ends[0],example(36,8,5,{...fixed,branch:1,strands:3}).m.end)
// A scalar end flux changes both diagonal terms by the same amount.
// It cannot change dq torque, cross derivatives or open-circuit flux.
const {x,a,m}=example(12,4,3)
function solve(end){
  const b=F.solve({x,a:{...a,inductances:{...a.inductances,end}},level:1,id:-7,iq:12,map:false})
  assert.ok(b.ok)
  return b
}
const loaded=solve(m.end),active=solve(0)
for(const k of ['Ld','Lq','Ldd','Lqq'])near(loaded[k]-active[k],m.end)
for(const k of ['torque','Ldq','Lqd','openD','openQ'])near(loaded[k],active[k])
console.log('IPM end turns passed: double-layer symmetry, short and long pitch, all-pair quadrature, length scaling and FEM separation')
