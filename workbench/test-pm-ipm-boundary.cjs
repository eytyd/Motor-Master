// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict'),D=require('./pm-design')
const T=require('./pm-ipm-boundary'),old=require('./pm-ipm-axial')
const sum=a=>a.reduce((s,v)=>s+v,0)
const near=(v,z,e=1e-7)=>assert.ok(Number.isFinite(v)&&Math.abs(v-z)<=e*Math.max(1,Math.abs(z)),v+' vs '+z)
function sample(p){
 const {x,candidates:[a]}=D.generate(p)
 assert(a)
 return {x,a}
}
const designs=[sample(D.presets.flat),sample(D.presets.vee),sample({...D.presets.vee,bus:72,stack:65,
 watts:650,layerGap:2,barrierInner:.3,barrierOuter:.4,barrierAngle:4,barrierRadius:.12})]
const heat=[40,5,1],sources=[40,2,3,.3,.2,.5]
const stage={rpm:2500,seconds:1200,heat,sources},stop={rpm:0,seconds:300,heat:[0,0,0]}
const run=(v,stages=[stage],extra={},initial)=>T.solve({...v,options:{boundary:true,...extra},stages,initial})
for(const v of designs){
 const {x,a}=v,m=T.network(x,a),s=run(v,[stage,stop]),hot=s.rows[120],end=s.rows.at(-1)
 assert(s.ok&&s.axial&&s.boundary&&s.nodeNames.length===21&&s.rows.length===151)
 assert.deepEqual(s.assembly,T.assembly(x,a))
 assert.equal(s.assembly.housingMM,x.dia)
 near(s.assembly.plateGapMM,.005)
 near(s.diagnostic.faceR,.000005/s.assembly.interfaceK)
 near(m.c.D,x.dia/1000)
 near(s.assembly.motorLengthMM,1000*m.c.shell+2*s.assembly.coverMM)
 near(sum(s.CNodes),sum(s.C))
 const g=old.network(x,a)
 near(s.C[0],g.C[0]);near(s.C[1],g.C[1])
 assert(s.C[3]!==g.C[3])
 const area=m.c.side+m.c.endFace+m.c.face+2*s.assembly.coverMM*.001*m.diagnostic.housingPerimeter+
   Math.PI*s.assembly.journalMM*s.assembly.shaftExtensionMM*1e-6
 near(area,m.diagnostic.exposedArea)
 const T0=35+273.15,sigma=5.670374419e-8
 for(const row of s.rows){
   const rad=sum(m.faces.map(f=>f.surface*sigma*f.e*((row[s.nodeNames[f.i]]+273.15)**4-T0**4)))
   near(row.radiationW,rad)
   near(row.balanceJ,0,1e-5)
   near(row.outJ,row.radiationJ+row.convectionJ,1e-6)
   assert(row.plateAirW>=0&&row.convectionW>=0&&row.radiationW>=0)
   near(row.storageJ,sum(s.CNodes.map((c,i)=>c*(row[s.nodeNames[i]]-35))))
 }
 assert(hot.coil>end.coil&&hot.caseFront<hot.caseRear)
 near(hot.sourceJ,stage.seconds*sum(heat))
 const restarted=run(v,[stop],{},s.nodeNames.map(k=>hot[k]))
 restarted.final.forEach((t,i)=>near(t,s.final[i]))
 const fine=run(v,[stage],{timeStep:5})
 for(const k of ['coil','core','magnet'])near(hot[k],fine.rows.at(-1)[k],.002)
 const fixed=run(v,[{...stage,sources:null,heat:()=>sources}])
 fixed.final.forEach((t,i)=>near(t,hot[s.nodeNames[i]]))
 const at=T.csv(s).trim().split('\r\n')
 assert(at[0].includes('radiationW')&&at.length===152)
 // Assemble the first backward-Euler balance independently at all 21 nodes.
 const r=s.rows[1],z=s.nodeNames.map(k=>r[k]-35)
 const q=[...Array(3).fill(40*m.ratio/3),...Array(2).fill(20*(1-m.ratio)),1,1,1,2/3,2/3,2/3,.5,.5,...Array(8).fill(0)]
 const links=m.edges(stage.rpm)
 assert.equal(new Set(links.map(([u,w])=>[u,w].sort().join('/'))).size,links.length)
 for(const [u,w,h] of links){
   assert(h>0&&u!==w)
   const f=h*(z[u]-z[w])
   q[u]-=f;q[w]+=f
 }
 for(const [j,y,c,d] of m.external(z,35)){near(y,c+d);q[j]-=z[j]*y}
 q.forEach((p,i)=>near(p,m.CNodes[i]*z[i]/10))
}
const v=designs[1],normal=run(v)
const conv=run(v,[stage],{contactHTC:normal.diagnostic.contactHTC})
conv.final.forEach((t,i)=>near(t,normal.final[i]))
assert(run(v,[stage],{statorGapMM:.1}).rows.at(-1).core>normal.rows.at(-1).core)
assert(run(v,[stage],{plateGapMM:.1}).rows.at(-1).plateTemp<normal.rows.at(-1).plateTemp)
assert(run(v,[stage],{plateEmissivity:0}).rows.at(-1).plateTemp>normal.rows.at(-1).plateTemp)
assert(run(v,[stage],{cornerCut:0}).diagnostic.frameWallArea>normal.diagnostic.frameWallArea)
assert(run(v,[stage],{plateThicknessMM:20}).C[4]>normal.C[4])
assert(run(v,[stop],{ambient:-20}).final.every(t=>t===-20))
for(const e of [{coverMM:-1},{plateEmissivity:1.1},{cornerCut:110},{plateGapMM:-1},{housingMM:10},
 {statorGapMM:Infinity},{plateGapMM:.005,contactHTC:1500},{flangeContact:0},{contactHTC:-1},{plateK:0}]){
 assert(!run(v,[stage],e).ok)
}
assert(!run(v,[{...stage,sources:[35,2,3,0,0,1]}]).ok)
assert(!T.solve({}).ok)
console.log('Verified thermal boundaries, geometry, contact gaps, radiation and convection, and all nodal balances.')
