// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Generic synthetic material and dimensions. No reference project is required.
const assert=require('node:assert/strict')
const F=require('./pm-machine-fem.js')
const steel=[[0,0],[.5,52],[1,90],[1.2,145],[1.3,260],[1.4,680],[1.5,1900],[1.6,4400],[1.7,7600],[1.8,12000]]
const g={structure:'spm',rotor:'outer',slotShape:'rect',Q:9,poles:10,bore:48.6,od:60,
  statorYoke:3.4,slotDepth:6.1,throat:.77,opening:1.43,slotWidth:4.45,gap:.34,magnet:1.72,
  stack:30,arc:78,br:1.15,turns:2,pitch:1,branch:1,magnetization:'parallel',
  material:{muR:1.05,bh:steel}}
const inner={...g,rotor:'inner',poles:10,Q:12,bore:58,od:96,rotorBack:4,slotDepth:13,
  slotShape:'trap',slotWidth:7,slotBottom:8,wedge:1,turns:4,magnetization:'radial'}
const init={g,id:-7.26,iq:12.55,stackingFactor:.97,order:2,count:48,tolerance:1e-11}
function near(x,y,eps=1e-13){assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=eps,x+' vs '+y+' ± '+eps)}
function run(o={}){
 const r=F.solve({...init,...o})
 assert.equal(r.ok,true,r.error)
 assert.equal(r.meshInfo.order,2);assert.equal(r.meshInfo.quadrature,3)
 assert.ok(r.residual<=init.tolerance)
 assert.ok(r.Ldd>0&&r.Lqq>0&&r.Ldd*r.Lqq>r.Ldq*r.Ldq)
 near(r.Lqd,r.Ldq,1e-15)
 near(Object.values(r.regions).reduce((a,b)=>a+b.Ldq,0),r.Ldq,1e-15)
 assert.ok(r.points.every(p=>Number.isFinite(p.br+p.bt)))
 return r
}
// Independently recover the gradient from the six interpolation values
// using centered differences. For a quadratic the difference is exact.
function recover(r){
 const {xy,az,b,tri,region}=r.map
 assert.equal(xy.length,2*r.nodes);assert.equal(az.length,r.nodes)
 assert.equal(b.length,4*r.elements);assert.equal(tri.length,12*r.elements)
 assert.equal(region.length,b.length);assert.equal(r.meshInfo.displayElements,b.length)
 let steelArea=0,integral=0,curvature=0
 const used=new Set()
 for(let i=0;i<r.elements;i++){
   const t=12*i,A=tri[t],B=tri[t+4],C=tri[t+8],D=tri[t+9],E=tri[t+10],F=tri[t+11]
   assert.deepEqual([...tri.subarray(t,t+12)],[A,D,F,D,B,E,F,E,C,D,E,F])
   for(const p of [A,B,C,D,E,F]){assert.ok(p<r.nodes);used.add(p)}
   for(const [a,m,c] of [[A,D,B],[B,E,C],[C,F,A]]){
     for(let k=0;k<2;k++)near(xy[2*m+k],(xy[2*a+k]+xy[2*c+k])/2)
     curvature=Math.max(curvature,Math.abs(az[a]+az[c]-2*az[m]))
   }
   const dx=xy[2*B]-xy[2*A],dy=xy[2*B+1]-xy[2*A+1]
   const ex=xy[2*C]-xy[2*A],ey=xy[2*C+1]-xy[2*A+1]
   const det=dx*ey-dy*ex
   assert.ok(det>0)
   const z=region[i*4],area=det*5e-7
   if(z>=4)steelArea+=area
   function field(u,v){
     const w=1-u-v
     return w*(2*w-1)*az[A]+u*(2*u-1)*az[B]+v*(2*v-1)*az[C]+
       4*(w*u*az[D]+u*v*az[E]+v*w*az[F])
   }
   const x=[1/6,2/3,1/6,1/3],y=[1/6,1/6,2/3,1/3]
   for(let j=0;j<4;j++){
     const u=x[j],v=y[j],du=field(u+.5,v)-field(u-.5,v),dv=field(u,v+.5)-field(u,v-.5)
     const mag=Math.hypot(ey*du-dy*dv,-ex*du+dx*dv)*1000/det
     near(mag,b[4*i+j],1e-9)
     if(j<3)integral+=area/3*mag**2/(z>=4?(.97*600+.03):z===1?g.material.muR:1)
   }
 }
 assert.ok(curvature>1e-10)
 assert.equal(used.size,r.nodes)
 near(steelArea,Object.values(r.regions).slice(4).reduce((a,b)=>a+b.area,0))
 return integral
}
const r=run({map:true})
recover(r)
near(r.regions.copper.area,g.Q*g.slotWidth*(g.slotDepth-g.throat)*1e-6)
const h=.0001
for(const [k,d,q] of [['id',r.Ldd,r.Lqd],['iq',r.Ldq,r.Lqq]]){
 const a=run({[k]:init[k]-h}),b=run({[k]:init[k]+h})
 near((b.psiD-a.psiD)/(2*h),d,2e-13)
 near((b.psiQ-a.psiQ)/(2*h),q,2e-13)
}
const opposite=run({iq:-init.iq})
near(opposite.psiD,r.psiD);near(opposite.psiQ,-r.psiQ);near(opposite.Ldq,-r.Ldq)
const open=run({id:0,iq:0})
near(open.psiQ,0)
assert.ok(open.psiD>0)
const off=run({g:{...g,br:0},id:0,iq:0})
assert.equal(off.iterations,0)
const linear=run({linearMuR:600,g:{...g,br:0},map:true})
assert.equal(linear.iterations,1)
near(linear.psiD,init.id*linear.Ldd+init.iq*linear.Ldq)
near(linear.psiQ,init.id*linear.Lqd+init.iq*linear.Lqq)
// Magnetic energy = 3/4 times the balanced peak-current dot product.
near(.5*g.stack*.001*recover(linear)/(4e-7*Math.PI),.75*(init.id*linear.psiD+init.iq*linear.psiQ),1e-12)
const adapt=run({adaptive:true,map:true}),same=run({map:true,refinement:adapt.refinement,id:0})
assert.ok(adapt.before.nodes<adapt.nodes&&adapt.meshInfo.indicator>0)
assert.deepEqual(adapt.map.xy,same.map.xy)
assert.deepEqual(adapt.map.tri,same.map.tri)
assert.ok((adapt.psiD-same.psiD)/init.id>0)
const fine=run({level:2})
assert.ok(fine.nodes>r.nodes&&fine.elements>r.elements)
const angle=.024,rot=run({g:inner,angle}),opp=run({g:inner,angle:angle+2*Math.PI/inner.poles})
near(rot.psiD,opp.psiD);near(rot.psiQ,opp.psiQ)
for(const i of [0,13,37])near(rot.points[i].br,-opp.points[i].br,1e-9)
for(const extra of [{order:3},{order:.5},{order:1,refinement:adapt.refinement},{level:2,refinement:adapt.refinement},{maxIterations:1}])
 assert.equal(F.solve({...init,...extra}).ok,false)
console.log('P2 verified: map gradients, energy, tangent, linearity, symmetry, angle and adaptive pairing.')
