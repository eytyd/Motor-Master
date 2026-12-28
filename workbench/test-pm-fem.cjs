// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const F=require('./pm-fem.js')
const browser={}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-fem.js'),'utf8'),browser)
const near=(x,y,eps=3e-10)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=eps*Math.max(1,Math.abs(y)),x+' vs '+y)
function solve(data){
  const r=F.solve(data)
  assert.ok(r.ok,r.error)
  assert.ok(r.residual<=(data.tolerance??1e-10))
  assert.equal(r.fields.length,data.elements.length)
  assert.equal(r.Az.length,data.nodes.length)
  for(const [i,v] of data.fixed)assert.equal(r.Az[i],v)
  return r
}
function fail(data,error){
  const r=F.solve(data)
  assert.equal(r.ok,false)
  assert.equal(r.error,error)
  assert.ok(!('Az' in r)&&!('fields' in r))
  return r
}

// An affine patch must be exact with a skew interior point, mixed
// orientations and even obtuse triangles.
const affine=([x,y])=>.125+2*y-3*x
const nodes=[[0,0],[1,0],[1,1],[0,1],[.16,.8]]
const patch={nodes,regions:[{muR:17}],elements:[[0,1,4,0],[4,2,1,0],[2,3,4,0],[3,0,4,0]],
  fixed:nodes.slice(0,4).map((p,i)=>[i,affine(p)]),origin:[.5,.5]}
const before=structuredClone(patch)
const a=solve(patch)
assert.deepEqual(patch,before)
assert.equal(a.freeNodes,1)
near(a.Az[4],affine(nodes[4]))
for(const f of a.fields){
  near(f.Bx,2);near(f.By,3)
  const t=Math.atan2(f.y-.5,f.x-.5)
  near(f.Br,2*Math.cos(t)+3*Math.sin(t))
  near(f.Btheta,3*Math.cos(t)-2*Math.sin(t))
}
near(a.fields.reduce((s,f)=>s+f.area,0),1)
assert.deepEqual(JSON.parse(JSON.stringify(browser.MMPMFem.solve(patch))),a)
const shifted=solve({...patch,fixed:patch.fixed.map(([i,v])=>[i,v+2**25])})
assert.deepEqual(shifted.fields,a.fields)
const constant=solve({...patch,fixed:[[0,3]]})
assert.equal(constant.iterations,0)
assert.ok(constant.Az.every(v=>v===3))
assert.ok(constant.fields.every(f=>f.Bx===0&&f.By===0))
const triangle={nodes:[[-1,-1],[1,0],[0,1]],elements:[[0,1,2,0]],regions:[{muR:1}],
  fixed:[[0,-1],[1,0],[2,1]]}
const known=solve(triangle)
assert.equal(known.freeNodes,0)
assert.equal(known.fields[0].Br,null)
assert.equal(known.fields[0].Btheta,null)
near(known.fields[0].Bx,1);near(known.fields[0].By,0)

// With just one pinned node the natural condition is zero tangential H.
// A homogeneous remanence gives B = Brem throughout the patch.
const magnet=solve({...patch,fixed:[[1,0]],regions:[{muR:1.05,remanence:[-.26,.73]}]})
for(const f of magnet.fields){near(f.Bx,-.26);near(f.By,.73)}

function strip(N,L,regions,material,left,right){
  const nodes=[],elements=[]
  for(let i=0;i<=N;i++){
    const x=L*i/N
    nodes.push([x,0],[x,L/4])
    if(i<N){
      const j=2*i,k=material(i)
      elements.push([j,j+2,j+3,k],[j,j+3,j+1,k])
    }
  }
  return {nodes,elements,regions,fixed:[[0,left],[1,left],[2*N,right],[2*N+1,right]]}
}
// Uniform Jz, prescribed Az on vertical ends and natural horizontal sides.
// Nodal samples of the quadratic solution are exact on this uniform strip.
const L=.032,N=16,Jz=2.5e6,muR=12,muJ=F.mu0*muR*Jz
const current=strip(N,L,[{muR,Jz}],()=>0,0,0),s=solve(current)
for(const [i,[x]] of current.nodes.entries())near(s.Az[i],muJ*x*(L-x)/2,1e-12)
for(const [i,f] of s.fields.entries()){
  const xm=(Math.floor(i/2)+.5)*L/N
  near(f.Bx,0);near(f.By,muJ*(xm-L/2))
}
const stopped=fail({...current,maxIterations:1},'convergence')
assert.equal(stopped.iterations,1)
assert.ok(stopped.residual>1e-10)

// Integrated Neumann load on the right edge. Multiply the uniform sheet
// current K by the length and give half to each endpoint. Split one
// endpoint into signed contributions to check accumulation and units.
const K=12500,half=K*(L/4)/2,gradient=F.mu0*muR*K
const bar=strip(N,L,[{muR}],()=>0,0,0)
const loadCase={...bar,fixed:bar.fixed.slice(0,2),loads:[[2*N,2*half],[2*N,-half],[2*N+1,half]]}
const loaded=solve(loadCase)
for(const [i,[x]] of bar.nodes.entries())near(loaded.Az[i],gradient*x,1e-12)
for(const f of loaded.fields){near(f.Bx,0);near(f.By,-gradient)}
assert.deepEqual(JSON.parse(JSON.stringify(browser.MMPMFem.solve(loadCase))),loaded)
assert.deepEqual(solve({...patch,loads:[]}),a)
// A sheet inside the domain gives equal and opposite tangential fields.
const sheet=solve({...bar,loads:[[N,half],[N+1,half]]})
for(const f of sheet.fields)near(f.By,(f.x<L/2?-1:1)*gradient/2)
for(const loads of [null,[[0]],[[.5,0]],[[-1,5]],[[nodes.length,1]],[[0,Infinity]],[[0,NaN]],[[0,'1']]])
  fail({...patch,loads},'load')
fail({...patch,loads:Array(F.limits.loads+1)},'size')

// Tangential H must be continuous across a vertical material interface.
const muH=.02,b1=muH+.4,b2=5*muH
const jump=strip(N,L,[{muR:1,remanence:[0,.4]},{muR:5}],i=>i<N/2?0:1,0,-(b1+b2)*L/2)
const part=solve(jump)
for(const f of part.fields){
  near(f.Bx,0);near(f.By,f.x<L/2?b1:b2)
}

const two={nodes:[...triangle.nodes,[3,0],[4,0],[3,1]],elements:[...triangle.elements,[3,4,5,0]],
  regions:triangle.regions,fixed:[[0,1],[3,-2]]}
assert.deepEqual(solve(two).Az,[1,1,1,-2,-2,-2])
fail({...two,fixed:[[0,0]]},'unanchored')
fail(null,'input')
fail({...patch,origin:[NaN,0]},'input')
fail({...patch,nodes:Array(F.limits.nodes+1)},'size')
fail({...patch,maxIterations:F.limits.iterations+1},'options')
fail({...patch,tolerance:0},'options')
fail({...patch,tolerance:NaN},'options')
for(const fixed of [[],[[1,0],[1,0]],[[1,0],[1,2]],[[4,0]],[[5,0]],[[-1,0]],[[1,NaN]],[[1.5,0]]])
  fail({...patch,fixed},'boundary')
for(const material of [{muR:0},{muR:-1},{muR:Infinity},{muR:1,Jz:'1'},{muR:1,remanence:[0]},{muR:1,remanence:[1,NaN]}])
  fail({...patch,regions:[material]},'region')
for(const element of [[0,1,5,0],[0,1,1.5,0],[0,1,2,1],[0,1,2,-1],[0,1,2]])
  fail({...patch,elements:[element]},'element')
fail({...patch,nodes:[...nodes,[Infinity,0]]},'node')
fail({...patch,nodes:[...nodes,nodes[0]]},'node')
fail({...patch,nodes:[...nodes,[6,7]]},'unused')
fail({...patch,elements:[[0,0,1,0]]},'degenerate')
fail({...triangle,nodes:[[0,0],[1,1],[2,2+1e-14]]},'degenerate')
fail({...patch,elements:[...patch.elements,[4,1,0,0]]},'edge')
fail({...patch,elements:[[0,1,2,0],[0,1,3,0]]},'edge')
fail({...patch,regions:[{muR:Number.MIN_VALUE}]},'numeric')
console.log('Planar P1 FEM passed: affine patch, gauge, polar fields, uniform current, remanence, interface, browser parity and failures')
