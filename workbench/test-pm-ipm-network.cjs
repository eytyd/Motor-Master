// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design')
const T=require('./pm-ipm-thermal-network')
const H=require('./pm-ipm-housing')
const near=(x,y,t=1e-7)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=t*Math.max(1,Math.abs(y)),x+' vs '+y)
const sum=a=>a.reduce((s,x)=>s+x,0)
const seconds=1200,rpm=2800,heat=[40,5,1],stage={seconds,rpm,heat}
const rest={seconds:500,rpm:0,heat:[0,0,0]}
function motor(p){
 const {x,candidates:[a]}=D.generate(p)
 assert(a)
 return {x,a}
}
const vee=motor(D.presets.vee),flat=motor(D.presets.flat)
const dual=motor({...D.presets.vee,bus:72,stack:65,watts:650,layerGap:2,
 barrierInner:.3,barrierOuter:.4,barrierAngle:4,barrierRadius:.12})
const run=(v,stages,options={},initial)=>T.solve({...v,stages,options,initial})
for(const input of [flat,vee,dual]){
 const m=T.network(input.x,input.a)
 const z=run(input,[stage,rest]),hot=z.rows[120],last=z.rows.at(-1)
 assert(z.ok&&z.rows.length===171&&z.C.length===5&&z.CNodes.length===11)
 assert(z.CNodes.every(v=>Number.isFinite(v)&&v>0))
 near(sum(z.CNodes),sum(z.C))
 assert.equal(z.nodeNames.length,11)
 assert.equal(new Set(z.nodeNames).size,11)
 assert.deepEqual(z.final,z.nodeNames.map(k=>last[k]))
 near(hot.sourceJ,seconds*sum(heat))
 near(last.sourceJ,hot.sourceJ)
 assert(hot.coil>last.coil&&hot.tooth>hot.core&&hot.endCoil>hot.slotCoil)
 assert(hot.frontCover<hot.rearCover&&hot.rearCover<hot.caseTemp)
 assert(hot.coil>hot.slotCoil&&hot.coil<hot.endCoil)
 const cold=z.rows[0]
 assert(z.nodeNames.every(k=>cold[k]===35))
 for(const row of z.rows){
   near(row.balanceJ,0,1e-5)
   near(row.coil,m.ratio*row.slotCoil+(1-m.ratio)*row.endCoil)
   near(row.storageJ,sum(z.CNodes.map((v,i)=>v*(row[z.nodeNames[i]]-35))))
 }
 const fine=run(input,[stage],{timeStep:5}),finer=run(input,[stage],{timeStep:2.5})
 for(const k of ['coil','core','magnet']){
   const u=hot[k],v=fine.rows.at(-1)[k],w=finer.rows.at(-1)[k]
   assert(Math.abs(w-v)<Math.abs(w-u))
   near(u,w,.002)
 }
 const again=run(input,[rest],{},z.nodeNames.map(k=>hot[k]))
 again.final.forEach((v,i)=>near(v,z.final[i]))
 const local=run(input,[stage],{coilLimit:(hot.endCoil+hot.coil)/2})
 assert.equal(local.firstLimit,null)
 assert.equal(local.firstLocalLimit.node,'endCoil')
 assert.equal(run(input,[stage],{coilLimit:36}).firstLimit.node,'coil')
 const csv=T.csv(z).trim().split('\r\n')
 assert(csv[0].includes('slotCoil')&&csv.length===172)
 assert.equal(csv[0].split(',').length,csv[1].split(',').length)
}
// Rebalance every node independently at the very first implicit step.
const sources=[40,2,3,.3,.2,.5]
const m=T.network(vee.x,vee.a),regional=run(vee,[{...stage,sources}])
assert(regional.ok)
const row=regional.rows[1],power=[40*m.ratio,40*(1-m.ratio),3,2,.5,.5,0,0,0,0,0]
const temp=T.nodeNames.map(k=>row[k]-35)
for(const [u,v,g] of m.edges(rpm)){
 const q=g*(temp[u]-temp[v])
 power[u]-=q;power[v]+=q
}
power[7]-=H.cooling({...m.c,endFace:0},35,temp[7]).shell*temp[7]
power[9]-=H.cooling({...m.c,side:0},35,temp[9]).shell*temp[9]
power[10]-=temp[10]/(1/H.cooling(m.c,35,temp[10]).flange-m.c.rFlange)
power.forEach((q,i)=>near(q,m.CNodes[i]*temp[i]/10))
const onlyPM=run(vee,[{seconds:1,rpm,sources:[0,0,0,0,0,10]}])
assert(onlyPM.ok&&onlyPM.rows[1].magnet>onlyPM.rows[1].rotorCore)
assert(!run(vee,[{...stage,sources:[20,2,3,0,0,1]}]).ok)
const initial=[60,50,45,40,36]
const cool=run(vee,[{...rest,seconds:37}],{},initial)
assert(cool.ok&&cool.rows.length===5&&cool.rows.at(-1).time===37)
assert(cool.rows.at(-1).storageJ<0)
for(const k of ['slotCoil','endCoil'])near(cool.rows[0][k],60)
near(cool.rows.at(-1).balanceJ,0,1e-5)
const dynamic=run(vee,[{...stage,heat:t=>{
 assert.equal(t.length,5)
 return [40*(1+.00393*(t[0]-35)),5,1]
}}])
assert(dynamic.ok&&dynamic.rows.at(-1).sourceJ>seconds*46)
assert(dynamic.rows.every(r=>Math.abs(r.balanceJ)<1e-5))
const idle=run(vee,[rest],{ambient:-20})
assert(idle.ok&&idle.final.every(t=>t===-20))
for(const bad of [{rpm:-1},{seconds:0},{seconds:1e6},{heat:()=>null},{heat:[-1,2,3]},{sources:[0]}])
 assert(!run(vee,[{...stage,...bad}]).ok)
for(const bad of [{ambient:NaN},{stackingFactor:-1},{timeStep:0},{timeStep:Infinity},{flangeMM:1}])
 assert(!run(vee,[stage],bad).ok)
assert(!run(vee,[stage],{},[20,20,20,20,20]).ok)
assert(!run(vee,[stage],{},[35,35,35,35]).ok)
assert(!T.solve({stages:[stage]}).ok)
assert.equal(T.csv({ok:false}),'')
console.log('Verified 11-node thermal network, independent nodal balances, staged feedback, limits, restart and time refinement.')
