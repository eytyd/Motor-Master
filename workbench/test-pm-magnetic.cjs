// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const {solve}=require('./pm-magnetic.js')
const {slotLimits}=require('./pm-section.js')
const browser={}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-magnetic.js'),'utf8'),browser)

const mu0=4e-7*Math.PI
const near=(actual,expected,tol=1e-10)=>assert.ok(
  Math.abs(actual-expected)<=tol*Math.max(1,Math.abs(expected)),actual+' expected '+expected)
const inner=Object.freeze({structure:'spm',rotor:'inner',od:100,bore:60,gap:.5,magnet:3,arc:.82,
  back:6,yoke:6,shaft:20,Q:12,poles:14,opening:2.4,slotDepth:14,slotWidth:8})
const outer=Object.freeze({...inner,rotor:'outer',bore:85,back:4,shaft:15,slotDepth:11.2,slotWidth:5})
// Synthetic points for algebra and interpolation checks, not a material grade.
const curve=Object.freeze([[0,0],[1,300],[1.6,850],[2,2400]].map(p=>Object.freeze(p)))
function sample(g){
  const {error,tooth,usefulY}=slotLimits(g)
  assert.equal(error,'')
  return Object.freeze({g,tooth,usefulY,br:1.15,muR:1.05,bh:curve})
}
function valid(x){
  const r=solve(x)
  assert.equal(r.ok,true,r.error)
  assert.deepEqual({...browser.MMPMMagnetic.solve(x)},r)
  assert.ok(Object.values(r).every(v=>v===true||Number.isFinite(v)))
  assert.ok(Number.isInteger(r.iterations)&&r.iterations>=1&&r.iterations<=64)
  assert.ok(Math.abs(r.residual)<=1e-12*r.sourceMMF)
  near(r.residual,r.magnetMMF-r.gapMMF-r.ironMMF)
  near(r.ironMMF,r.toothMMF+r.statorMMF+r.rotorMMF)
  near(r.magnetMMF,(.86*x.br-r.Bg)*x.g.magnet/(1000*x.muR*mu0))
  near(r.gapMMF,1.15*x.g.gap*r.Bg/(1000*mu0))
  near(r.yokeB,Math.max(r.statorB,r.rotorB))
  assert.ok(Math.max(r.toothB,r.yokeB)<=x.bh.at(-1)[0])
  return r
}
function invalid(x,re){
  const r=solve(x)
  assert.equal(r.ok,false)
  assert.match(r.error,re)
  assert.deepEqual({...browser.MMPMMagnetic.solve(x)},r)
  assert.equal(r.Bg,undefined)
}

for(const g of [inner,outer]){
  const x=sample(g),r=valid(x)
  const D=g===inner?59.5:85.5
  near(r.D,D)
  const pitch=Math.PI*D/g.poles
  // Per unit axial length, a tooth collects one slot pitch, and one yoke
  // branch collects half a covered pole. Check flux rather than coefficients.
  near(r.toothB*x.tooth*.95,r.Bg*Math.PI*D/g.Q)
  near(r.statorB*x.usefulY*.95,r.Bg*pitch*g.arc/2)
  near(r.rotorB*g.back*.95,r.Bg*pitch*g.arc/2)
  assert.equal(r.yokeB,g===inner?r.statorB:r.rotorB)
  assert.deepEqual(solve({...x,g:{...g,stack:100}}),r)
  // Verify the three H values against explicit segments of the test curve.
  const H=b=>b<=1?300*b:b<=1.6?300+550*(b-1)/.6:850+1550*(b-1.6)/.4
  near(r.toothMMF,H(r.toothB)*g.slotDepth/1000)
  near(r.statorMMF,H(r.statorB)*pitch/2000)
  near(r.rotorMMF,H(r.rotorB)*pitch/2000)

  // Exact solution for linear iron with constant relative permeability.
  const muFe=1400,k=1/(muFe*mu0)
  const linear=valid({...x,bh:[[0,0],[2,2*k]]})
  const toothFluxRatio=Math.PI*D/(g.Q*.95*x.tooth)
  const branchFlux=pitch*g.arc/(2*.95)
  const ironLength=(toothFluxRatio*g.slotDepth+pitch/2*branchFlux*(1/x.usefulY+1/g.back))/muFe
  const closedForm=.86*x.br*g.magnet/(g.magnet+x.muR*(1.15*g.gap+ironLength))
  near(linear.Bg,closedForm,1e-12)
  // A strictly increasing curve can approach zero iron reluctance arbitrarily closely.
  const limit=valid({...x,bh:[[0,0],[2,1e-12]]})
  near(limit.Bg,.86*x.br*g.magnet/(g.magnet+x.muR*1.15*g.gap),1e-12)
  assert.ok(limit.ironMMF<1e-12&&linear.Bg<limit.Bg)
  assert.ok(valid({...x,br:.9}).Bg<r.Bg)
  assert.ok(valid({...x,muR:1.2}).Bg<r.Bg)
  assert.ok(valid({...x,g:{...g,gap:.8}}).Bg<r.Bg)
}

// Construct a solution with the tooth exactly on the last curve point.
// Lowering Br keeps the root inside, despite the no-iron upper bound being
// out of range. Raising Br puts the actual root outside the curve.
const x=sample(inner)
const limitB=1.6,pitch=Math.PI*59.5/inner.poles
const target=limitB*x.tooth*.95*inner.Q/(Math.PI*59.5)
const yokeFlux=target*inner.arc*pitch/(2*.95)
const drop=(850*inner.slotDepth+300*yokeFlux*(1/x.usefulY+1/inner.back)*pitch/2)/1000
const br=(target+x.muR*(1.15*inner.gap*target+1000*mu0*drop)/inner.magnet)/.86
const edge={...x,br,bh:curve.slice(0,3)}
const onEdge=valid(edge)
near(onEdge.Bg,target,1e-12)
near(onEdge.toothB,limitB,1e-12)
near(onEdge.ironMMF,drop)
assert.ok(valid({...edge,br:br-.001}).toothB<limitB)
invalid({...edge,br:br+.001},/曲线范围/)
invalid({...x,usefulY:1},/曲线范围/)
invalid({...x,g:{...inner,back:1}},/曲线范围/)
// An artificial, extremely steep segment defeats a finite precision search.
// Returning a partial iterate would report a large unbalanced MMF.
invalid({...x,bh:[[0,0],[1.4,300],[1.4+1e-15,1e15],[3,1e16]]},/未收敛/)
invalid({...x,bh:[[0,0],[5,1e30]]},/未收敛/)

for(const bh of [undefined,null,{},[],[[0,0]],[[0,1],[1,2]],[[.1,0],[1,2]],[[0,0],null],
  [[0,0],[1]],[[0,0],[1,50,60]],[[0,0],[1,NaN]],[[0,0],[Infinity,10]],[[0,0],['1',10]],
  [[0,0],[0,10]],[[0,0],[1,0]],[[0,0],[1,10],[.5,20]],[[0,0],[1,10],[2,9]]])
  invalid({...x,bh},/B-H/)
for(const patch of [{br:0},{muR:0},{muR:'1.05'},{br:NaN},{tooth:0},{usefulY:-1},{tooth:Infinity}])
  invalid({...x,...patch},/正数/)
for(const patch of [{structure:'flat'},{structure:'vee'},{rotor:'auto'},{Q:10},{Q:9.5},{poles:5},
  {poles:0},{gap:0},{magnet:NaN},{slotDepth:-1},{back:Infinity},{arc:82},{arc:0},{bore:15}])
  invalid({...x,g:{...inner,...patch}},/表贴|槽数|正数|冲突/)
for(const input of [null,undefined,{},[],{g:null}])invalid(input,/表贴/)
invalid({...x,br:Number.MAX_VALUE},/数值范围/)
console.log('Open-circuit PM magnetic model: inner/outer, linear and nonlinear iron, endpoint, range and convergence checks passed')
