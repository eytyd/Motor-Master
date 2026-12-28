// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design'),S=require('./pm-section'),M=require('./pm-ipm-mesh')
const F=require('./pm-ipm-field'),I=require('./pm-ipm')
const near=(a,b,tol=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b)
const length=([x,y],[u,v])=>Math.hypot(x-u,y-v)
const base={...D.presets.vee,bus:72,stack:65,watts:650}
const shape={barrierInner:.3,barrierOuter:.4,barrierAngle:4,barrierRadius:.12,layerGap:2}
const zero={barrierAngle:0,barrierRadius:0,layerGap:0}
const parameters=[...Object.keys(shape),'barrierShift']
function plan(extra={}){
 const o=D.generate({...base,...extra})
 assert.deepEqual(o.errors,[])
 const a=o.candidates[0]
 assert.ok(a,JSON.stringify(o.rejected))
 return {a,x:o.x}
}
// Absent and explicit zero inputs must produce the old identifiers,
// electromagnetic geometry and triangulation, including 0.21 end pockets.
for(const old of [{},{barrierInner:.2,barrierOuter:.3,barrierShift:.1}]){
 const {a}=plan(old),b=plan({...old,...zero}).a
 assert.equal(b.id,a.id)
 assert.deepEqual(b.g,a.g)
 assert.deepEqual(M.build({g:b.g}),M.build({g:a.g}))
 assert.equal(plan({...shape,...D.freeze(a)}).a.id,a.id)
}
const {a,x}=plan(shape),{g,circuit}=a
assert.ok(circuit.barWidth2>0&&circuit.barWidth2<circuit.barWidth)
assert.equal(plan(D.freeze(a)).a.id,a.id)
for(const k of parameters)assert.equal(g[k],shape[k]??0)
for(const k of Object.keys(zero))assert.notEqual(plan({...shape,[k]:0}).a.id,a.id)
for(const structure of ['spm','flat']){
 const o=D.generate({...base,...shape,structure,barrierAngle:'invalid',layerGap:'invalid'})
 for(const k of parameters)assert.equal(Object.hasOwn(o.x,k),false)
}
const svg=S.svg(g)
assert.ok(svg.includes('data-part="second-layer"'))
assert.equal((svg.match(/data-part="magnets"/g)||[]).length,2)
assert.equal((svg.match(/data-part="barrier-inner"/g)||[]).length,2)
assert.equal((svg.match(/data-part="barrier-outer"/g)||[]).length,2)
assert.doesNotMatch(svg,/<text|NaN|undefined/)
for(const patch of [
 {barrierInner:0,barrierOuter:0},{barrierAngle:-1},{barrierAngle:61},{barrierAngle:20},
 {barrierRadius:.4},{barrierRadius:Infinity},{barrierShift:-.2},{layerGap:-.05},
 {layerGap:NaN},{layerGap:28},{barrierInner:2,barrierOuter:2.3}
]){
 const bad={...g,...patch}
 assert.ok(S.checkIPM(bad),JSON.stringify(patch))
 assert.equal(S.svg(bad),'')
 assert.equal(M.build({g:bad}).error,'geometry')
 assert.equal(I.geometry({x,g:bad}).error,'geometry')
}
assert.ok(!S.checkIPM({...g,barrierShift:-.3}))
assert.ok(!S.checkIPM({...g,barrierShift:.4}))
assert.ok(D.generate({...base,barrierRadius:.2}).errors.length)
const sample=S.inserts(g)
assert.ok(sample.minBridge>g.bridge)
assert.ok(sample.minWeb>g.web)
// A rigid second layer moves along the pole axis. Measure the true
// separation by projecting onto the common magnet normal.
const [A,C]=sample.slot,w=length(A,C),u=(C[0]-A[0])/w,v=(C[1]-A[1])/w
const [a2,c2,b2,d2]=sample.second.slot
near(Math.atan2(c2[0],c2[1]),Math.PI*g.arc/g.poles)
near(length(c2,b2),g.magnet)
near((A[1]-d2[1])*u-(A[0]-d2[0])*v,g.layerGap)
near(a2[0],A[0])
near(sample.minWeb,sample.second.minWeb)
for(const o of [sample,sample.second]){
 const [l,h,j,k]=o.bar
 near(length(l,h),o===sample?circuit.barWidth:circuit.barWidth2)
 for(const [chain,sign,start,end] of [[o.airInner,-1,l,k],[o.airOuter,1,h,j]]){
   assert.deepEqual(chain[0],start)
   assert.deepEqual(chain.at(-1),end)
   const coordinates=([x,y])=>[sign*((x-start[0])*u+(y-start[1])*v),-(x-start[0])*v+(y-start[1])*u]
   const length=sign<0?o.inner:o.outer,alpha=g.barrierAngle*Math.PI/180,r=g.barrierRadius
   const d=r*(1+Math.sin(alpha))/Math.cos(alpha)
   near(coordinates(chain[1])[0],length-g.magnet*Math.tan(alpha))
   const center=[length-d,g.magnet-r]
   for(const p of chain.slice(2,-1))near(Math.hypot(...coordinates(p).map((q,i)=>q-center[i])),r)
 }
}
// Sweep both one- and two-layer meshes. Each physical material must
// remain conforming. Arc area errors should decrease with mesh density.
for(const layerGap of [0,2])for(const style of [{},{barrierAngle:0},{barrierRadius:0}]){
 const u={...g,...style,layerGap},nominal=S.inserts(u)
 let error=Infinity,count=0
 for(const level of [1,2,3]){
   const p=S.inserts(u,level),m=M.build({g:u,level})
   assert.ok(m.ok,m.error)
   near(p.minBridge,nominal.minBridge)
   near(p.minWeb,nominal.minWeb)
   const pockets=[p,p.second].filter(Boolean),each=2*g.poles
   const sum=f=>each*pockets.reduce((n,o)=>n+f(o),0)
   near(m.magnetArea,sum(o=>length(...o.bar)*g.magnet))
   near(m.innerAirArea,sum(o=>o.innerArea))
   near(m.outerAirArea,sum(o=>o.outerArea))
   const e=sum(o=>o.airLength*g.magnet)-m.innerAirArea-m.outerAirArea
   if(u.barrierRadius){
     assert.ok(e>0&&e<error)
     assert.ok(p.airOuter.length>count)
     count=p.airOuter.length
     error=e
   }else near(e,0)
   assert.equal(m.elements.length,2*m.nodes.length-m.inner.length-m.outer.length)
   assert.equal(m.layers.length,m.elements.length)
   const area=[0,0]
   for(const [i,[j,k,l,z,mx,my]] of m.elements.entries()){
     if(z!==1)continue
     near(Math.hypot(mx,my),1)
     const [[x,y],[a,b],[c,d]]=[j,k,l].map(n=>m.nodes[n])
     area[m.layers[i]]+=((a-x)*(d-y)-(b-y)*(c-x))/2
   }
   near(area[0],each*g.magnet*circuit.barWidth)
   near(area[1],layerGap?each*g.magnet*circuit.barWidth2:0)
   for(const cut of m.cuts){
     near(length(...cut.bridge.map(i=>m.nodes[i])),p.minBridge)
     near(length(...cut.web.map(i=>m.nodes[i])),p.minWeb/2)
     near(length(...cut.bar.map(i=>m.nodes[i])),circuit.barWidth)
     if(layerGap)near(length(...cut.bar2.map(i=>m.nodes[i])),circuit.barWidth2)
     else assert.equal(cut.bar2,undefined)
   }
 }
}
// Vary pole counts, angles, end profiles and layer spacing independently.
// A valid section must mesh without losing a material or crossing a seam.
let valid=0,invalid=0
for(const poles of [4,6,8,10,12])for(const vAngle of [110,120,140,160])
 for(const layerGap of [0,.5,2])for(const barrierAngle of [0,3,7])for(const barrierRadius of [0,.08,.24]){
   const model={...g,poles,vAngle,layerGap,barrierAngle,barrierRadius,barrierInner:.5,barrierOuter:.6,barrierShift:.05}
   if(S.checkIPM(model)){invalid++;continue}
   const mesh=M.build({g:model,level:1})
   assert.ok(mesh.ok,JSON.stringify({model,error:mesh.error}))
   assert.equal(mesh.cuts.length,2*poles)
   valid++
 }
assert.equal(valid+invalid,540)
assert.ok(valid>=500&&invalid>0)
console.log(valid+' fitted rotor meshes and '+invalid+' rejected geometries')
// The second layer must be present in the PDE solution, flux integrals
// and displayed PM arrows. This test is internal consistency, not a
// benchmark of measured/cross-solver accuracy.
const f=F.solve({x,a,id:-5,iq:12,level:1})
assert.ok(f.ok,f.error)
assert.equal(f.map.magnets.length,4*g.poles)
assert.ok(f.leakage.bar>0&&f.leakage.bar2>0&&f.leakage.bar!==f.leakage.bar2)
near(f.regions.magnet.area*1e6,(circuit.barWidth+circuit.barWidth2)*g.magnet*2*g.poles)
assert.ok(f.torque>0)
console.log('Angled and rounded ends, double V layering, clearance, mesh convergence, PM arrows and flux cuts passed')
