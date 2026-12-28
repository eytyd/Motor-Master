// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Synthetic input only. No solver reference or commercial project required.
const F=require('./pm-machine-fem')
const assert=require('node:assert/strict')
const near=(u,v,t=1e-13)=>assert.ok(Number.isFinite(u)&&Math.abs(u-v)<t,u+' vs '+v+' ± '+t)
const g={structure:'spm',rotor:'outer',slotShape:'rect',Q:15,poles:16,bore:48.6,od:60,
  statorYoke:2.7,slotDepth:6.4,throat:.74,opening:1.33,slotWidth:2.67,gap:.32,magnet:1.89,
  stack:29,arc:81,br:1.15,turns:1,pitch:1,branch:1,magnetization:'parallel',
  material:{muR:1.05,bh:[[0,0],[.5,52],[1,90],[1.2,145],[1.3,260],[1.4,680],[1.5,1900],[1.6,4400],[1.7,7600],[1.8,12000]]}}
const init={g,id:-5.25,iq:18.25,stackingFactor:.97,adaptive:true,map:true,count:90}
const run=input=>{
 const r=F.solve(input)
 assert.equal(r.ok,true,r.error)
 assert.ok(r.residual<=1e-9)
 assert.ok(r.meshInfo.minQuality>0&&r.meshInfo.minQuality<=1)
 return r
}
const r=run(init),{xy,tri,b,az,region}=r.map
assert.equal(xy.length,r.nodes*2);assert.equal(az.length,r.nodes)
assert.equal(tri.length,r.elements*3);assert.equal(region.length,r.elements);assert.equal(b.length,r.elements)
assert.equal(r.meshInfo.tail,'constantJ')
assert.equal(r.meshInfo.stackingFactor,.97)
assert.ok(r.meshInfo.bridgedEdges>0)
assert.ok(r.meshInfo.addedColumns>0&&r.meshInfo.addedLayers>0&&r.meshInfo.indicator>0)
assert.ok(r.before.nodes<r.nodes&&r.before.elements<r.elements)
const area=new Float64Array(8)
for(let e=0;e<r.elements;e++){
 const i=tri[3*e],j=tri[3*e+1],k=tri[3*e+2]
 assert.ok(i<r.nodes&&j<r.nodes&&k<r.nodes)
 const dx=xy[2*j]-xy[2*i],dy=xy[2*j+1]-xy[2*i+1],ex=xy[2*k]-xy[2*i],ey=xy[2*k+1]-xy[2*i+1]
 const det=dx*ey-dy*ex,v=az[j]-az[i],w=az[k]-az[i]
 assert.ok(det>0)
 area[region[e]]+=det*5e-7
 near(Math.hypot(v*ey-w*dy,w*dx-v*ex)*1e3/det,b[e],1e-9)
}
Object.values(r.regions).forEach((o,i)=>near(area[i],o.area))
near(area[2],g.Q*g.slotWidth*(g.slotDepth-g.throat)*1e-6)
const ri=g.bore/2-g.slotDepth-g.statorYoke,ro=g.od/2
const full=Math.PI*(ro**2-ri**2)*1e-6
near(area.reduce((x,y)=>x+y)/full,1,.001)
const fixed={...init,adaptive:false,refinement:JSON.parse(JSON.stringify(r.refinement))}
const reuse=run({...fixed,id:0}),same=run(fixed)
assert.deepEqual(reuse.map.xy,xy)
assert.deepEqual(reuse.map.tri,tri)
assert.deepEqual(reuse.map.region,region)
assert.deepEqual(same.map.az,az)
assert.equal(same.before,undefined)
assert.ok((r.psiD-reuse.psiD)/init.id>0)
const open=run({...init,map:false,id:0,iq:0})
assert.equal(open.map,undefined)
near(open.psiQ,0)
const lin=run({...fixed,map:false,linearMuR:500})
const equivalent=run({...fixed,map:false,linearMuR:.97*500+.03,stackingFactor:1})
near(lin.psiD,equivalent.psiD);near(lin.psiQ,equivalent.psiQ)
const changes=run({...fixed,map:false,tail:'legacy'})
assert.ok(Math.abs(changes.psiD-r.psiD)>1e-10)
const noDrive=run({...init,g:{...g,br:0},id:0,iq:0,map:false})
assert.equal(noDrive.meshInfo.indicator,0);assert.equal(noDrive.nodes,noDrive.before.nodes)
for(const x of [{stackingFactor:0},{stackingFactor:1.1},{tail:'unknown'},{level:2},{angle:.003},
    {g:{...g,throat:0}},{refinement:{...r.refinement,columns:[-1]}},
    {refinement:{...r.refinement,layers:[12]}},{refinement:{...r.refinement,columns:[2,2]}}])
 assert.equal(F.solve({...fixed,...x}).ok,false)
console.log('Mesh 0.16 passed: geometry, projected fill, magnetic tail, adaptive pairing, symmetry, map recovery.')
