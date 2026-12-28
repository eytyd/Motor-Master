// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./ac-design'),F=require('./ac-fem')
const close=(a,b,tol=1e-8)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b)
const base={od:108,bore:62,stack:74,shaft:16,gap:.4,Q:12,poles:4,turns:25,slotDepth:13,slotWidth:7,opening:2.3,tip:.8}
const x={...base,structure:'cage',bars:8,barDepth:8,barWidth:4.5,barBridge:.7,barOpening:1.2}
const built=v=>{const z=D.prepare(v);assert.ok(z.ok,z.error);return z}
const p=built(x),q=built({...x,endExtension:3,barExtension:5,ringTemp:140})
const {g,c}=p.a
close(c.winding.turn,2*x.stack+Math.PI*Math.hypot(Math.PI*(x.bore+x.tip+x.slotDepth)*g.throw/x.Q,(x.slotDepth-x.tip)/2))
close(q.a.c.winding.turn-c.winding.turn,12)
close(q.a.c.R/c.R,q.a.c.winding.turn/c.winding.turn)
close(q.a.c.ring.barLength-c.ring.barLength,10)
close(c.ring.outer,x.bore-2*x.gap)
close(c.ring.height*c.ring.width,g.ringArea)
assert.ok(q.a.c.Lend>c.Lend&&q.a.c.ring.segmentR>c.ring.segmentR)
close(built({...x,endExtension:12,R:4}).a.c.R,4)
const lock=D.freeze(q.a)
assert.deepEqual(built({...x,...lock}).a.c,q.a.c)
assert.ok(!D.prepare({...x,ringHeight:70}).ok)
const full=F.setup({...p,options:{full:true,slices:4}}),red=F.setup({...p,options:{slices:4}})
assert.ok(full.ok&&red.ok&&red.m.anti)
const dot=(u,v)=>u.reduce((t,b,i)=>t+b*v[i],0)
for(const z of [full,red]){
 const n=z.zCount,L=z.ringL
 for(let i=0;i<n;i++)for(let j=0;j<n;j++)close(L[i][j],L[j][i],1e-18)
 for(let k=z.m.anti?0:1;k<n;k++){
   const u=Float64Array.from({length:n},(_,i)=>Math.cos(2*Math.PI*(k+(z.m.anti?.5:0))*i/n))
   assert.ok(dot(u,L.map(t=>dot(u,t)))>0)
 }
}
for(let j=0;j<red.zCount;j++){
 let t=0
 for(let i=j;i<full.zCount;i+=red.zCount)t+=full.ringL[0][i]*(Math.floor(i/red.zCount)%2?-1:1)
 close(red.ringL[0][j],t,1e-17)
}
const run=o=>{
 const z=F.solve({...p,options:{current:3.4,slip:1,hz:200,linearMuR:500,field:false,...o}})
 assert.ok(z.ok,z.error)
 const d=z.diagnostic.skin
 assert.equal(d.layers.length,o.slices)
 close(d.layers.reduce((t,r)=>t+r.area,0),z.mesh.barArea)
 close(d.layers.reduce((t,r)=>t+r.watts,0),z.summary.barCu)
 close(d.extraCu,z.summary.barCu-z.summary.dcCu)
 assert.ok(d.extraCu>=-1e-10)
 return z
}
const uniform=run({slices:1}),near=run({slices:4,slip:.01}),deep=run({slices:4}),refined=run({slices:8})
close(uniform.diagnostic.skin.ratio,1)
for(const v of [deep,refined]){
 const d=v.diagnostic.skin
 assert.ok(d.ratio>near.diagnostic.skin.ratio&&d.depth<near.diagnostic.skin.depth)
 assert.ok(d.layers[0].density>d.layers.at(-1).density)
}
const plain=run({slices:4,ringLeakage:false})
assert.ok(!plain.diagnostic.ring.leakage&&plain.summary.torque!==deep.summary.torque)
assert.equal(F.solve({...p,options:{slices:3}}).error,'options')
console.log('AC geometric ends, modal ring energy and skin losses passed',near.diagnostic.skin.ratio,deep.diagnostic.skin.ratio,refined.diagnostic.skin.ratio)
