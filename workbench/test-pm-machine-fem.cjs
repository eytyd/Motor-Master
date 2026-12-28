// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const F=require('./pm-machine-fem.js')
// Generic B-H knots for deterministic tests, not a material data sheet.
const steel=[[0,0],[.5,52],[1.0,90],[1.2,145],[1.3,260],[1.4,680],[1.5,1900],[1.6,4400],[1.7,7600],[1.8,12000]]
const g={structure:'spm',rotor:'outer',slotShape:'rect',Q:18,poles:20,od:60,bore:48.6,statorYoke:2.1,
   slotDepth:6.1,slotWidth:2.12,opening:1.06,gap:.27,magnet:2.12,stack:36,arc:78,
   turns:2,branch:2,pitch:1,magnetization:'parallel',br:1.15,material:{muR:1.05,bh:steel}}
const inner={...g,rotor:'inner',poles:10,Q:12,bore:58,od:96,rotorBack:4,slotDepth:13,
  slotShape:'trap',slotWidth:7,slotBottom:8,wedge:1,turns:4,branch:1,magnetization:'radial'}
const base={g,id:-5.98,iq:18.2,count:180,tolerance:1e-11}
function near(a,b,eps,label='value'){
  assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=eps,label+' '+a+' != '+b+' ± '+eps)
}
function get(extra){
  const input={...base,...extra},r=F.solve(input)
  assert.equal(r.ok,true,r.error)
  assert.ok(r.residual<=input.tolerance)
  assert.equal(r.points.length,input.count)
  assert.ok(r.points.every(({br,bt,angle})=>[br,bt,angle].every(Number.isFinite)))
  assert.ok(r.Ldd>0&&r.Lqq>0&&r.Ldd*r.Lqq>r.Ldq**2)
  near(r.Ldq,r.Lqd,1e-15,'reciprocity')
  near(Object.values(r.regions).reduce((v,z)=>v+z.Ldq,0),r.Ldq,1e-15,'regional sum')
  return r
}
const r=get()
assert.ok(r.iterations>1&&r.extrapolatedFraction>0&&r.extrapolatedFraction<1)
near(r.regions.copper.area,g.Q*g.slotWidth*(g.slotDepth-.8)*1e-6,1e-15,'slot area')
// Use a local step. The former 1 mA perturbation crosses a material kink
// with the constant-polarization tail on this synthetic test case.
const h=.00005,dp=get({id:base.id+h}),dm=get({id:base.id-h}),qp=get({iq:base.iq+h}),qm=get({iq:base.iq-h})
for(const [a,b] of [[r.Ldd,(dp.psiD-dm.psiD)/(2*h)],[r.Lqq,(qp.psiQ-qm.psiQ)/(2*h)],
  [r.Ldq,(dp.psiQ-dm.psiQ)/(2*h)],[r.Ldq,(qp.psiD-qm.psiD)/(2*h)]]){
  near(a,b,1e-13,'differentiated linkage')
}
const neg=get({iq:-base.iq})
near(neg.psiD,r.psiD,1e-14);near(neg.psiQ,-r.psiQ,1e-14);near(neg.Ldq,-r.Ldq,1e-15)
const off=get({id:0,iq:0,g:{...g,br:0}})
assert.equal(off.iterations,0)
assert.ok(off.points.every(p=>p.br===0&&p.bt===0))
const linear={linearMuR:1e5},oc=get({...linear,id:0,iq:0}),on=get(linear)
assert.equal(on.iterations,1)
assert.ok(oc.psiD>0)
near(oc.psiQ,0,1e-13,'alignment')
near(on.psiD-oc.psiD,base.id*oc.Ldd+base.iq*oc.Ldq,1e-13)
near(on.psiQ-oc.psiQ,base.iq*oc.Lqq+base.id*oc.Lqd,1e-13)
// Galerkin refinement on this section approaches the smooth high-mu limit.
const fine=get({...linear,id:0,iq:0,level:2})
assert.ok(fine.nodes>oc.nodes&&fine.elements===4*oc.elements)
near(fine.psiD,oc.psiD,.01*oc.psiD)
near(fine.Lqq,oc.Lqq,.05*oc.Lqq)
const angle=.024,rot=get({g:inner,angle}),opp=get({g:inner,angle:angle+2*Math.PI/inner.poles})
near(rot.psiD,opp.psiD,1e-13)
near(rot.psiQ,opp.psiQ,1e-13)
for(const i of [0,13,105])near(rot.points[i].br,-opp.points[i].br,1e-10)
const height=inner.slotDepth-.8,top=inner.slotWidth+(inner.slotBottom-inner.slotWidth)*inner.wedge/height
near(rot.regions.copper.area,inner.Q*(inner.slotBottom+top)*(height-inner.wedge)/2*1e-6,1e-14,'taper')
for(const input of [null,{},...[
  {iq:NaN},{level:0},{angle:NaN},{linearMuR:-1},{count:1},{maxIterations:1},
  {g:{...g,arc:101}},{g:{...g,slotShape:'u'}},{g:{...g,opening:g.slotWidth+1}},
  {g:{...g,statorYoke:0}},{g:{...g,material:{muR:1,bh:[[0,0],[1,200],[2,100]]}}}
].map(v=>({...base,...v}))])assert.equal(F.solve(input).ok,false)
const sandbox=vm.createContext({MMPMSubdomain:require('./pm-subdomain.js')})
vm.runInContext(fs.readFileSync(path.join(__dirname,'pm-machine-fem.js'),'utf8'),sandbox)
const web=sandbox.PMMachineFEM.solve(base)
assert.equal(web.ok,true)
near(web.Ldq,r.Ldq,1e-17)
console.log('Machine FEM OK: area, symmetry, tangent matrix, linearity, refinement, bounds and browser.')
