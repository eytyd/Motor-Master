// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design')
const R=require('./pm-ipm-thermal-network')
const T=require('./pm-ipm-axial')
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
 assert(z.ok&&z.rows.length===171&&z.C.length===5&&z.CNodes.length===21)
 assert(z.CNodes.every(v=>Number.isFinite(v)&&v>0))
 near(sum(z.CNodes),sum(z.C))
 assert.equal(z.nodeNames.length,21)
 assert.equal(new Set(z.nodeNames).size,21)
 assert.deepEqual(z.final,z.nodeNames.map(k=>last[k]))
 near(hot.sourceJ,seconds*sum(heat))
 near(last.sourceJ,hot.sourceJ)
 assert(hot.coil>last.coil&&hot.tooth>hot.core&&hot.endCoil>hot.slotCoil)
 assert(hot.frontCover<hot.rearCover&&hot.caseFront<hot.caseRear&&hot.plateInner>hot.plateOuter)
 assert(hot.yokeFront<hot.yokeRear&&hot.toothFront<hot.toothRear)
 near(hot.endCoil,(hot.endFront+hot.endRear)/2)
 near(hot.core,(hot.yokeFront+hot.yokeMiddle+hot.yokeRear)/3)
 const base=R.network(input.x,input.a)
 z.C.forEach((x,i)=>near(x,base.C[i]))
 assert.equal(z.axial,true)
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
 assert.ok(['endFront','endRear'].includes(local.firstLocalLimit.node))
 assert.equal(run(input,[stage],{coilLimit:36}).firstLimit.node,'coil')
 const csv=T.csv(z).trim().split('\r\n')
 assert(csv[0].includes('slotCoil')&&csv.length===172)
 assert.equal(csv[0].split(',').length,csv[1].split(',').length)
}
// Rebalance every node independently at the very first implicit step.
const sources=[40,2,3,.3,.2,.5]
const m=T.network(vee.x,vee.a),regional=run(vee,[{...stage,sources}])
assert(regional.ok)
const row=regional.rows[1],power=[...Array(3).fill(40*m.ratio/3),...Array(2).fill(20*(1-m.ratio)),1,1,1,2/3,2/3,2/3,.5,.5,...Array(8).fill(0)]
const temp=T.nodeNames.map(k=>row[k]-35)
for(const [u,v,g] of m.edges(rpm)){
 const q=g*(temp[u]-temp[v])
 power[u]-=q;power[v]+=q
}
for(const [j,y] of m.external(temp,35))power[j]-=temp[j]*y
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
const six=run(vee,[{...stage,heat:()=>sources}])
assert.deepEqual(six.final,regional.final)
const from11=run(vee,[rest],{},Array(11).fill(51))
assert(from11.ok&&from11.rows[0].core===51)
const from5=run(vee,[rest],{},Array(5).fill(51))
assert.deepEqual(from5.final,from11.final)
for(const bad of [{impregnation:-.1},{flangeContact:0},{contactHTC:Infinity}]){
 assert(!run(vee,[stage],bad).ok)
}
const normal=run(vee,[stage],{axial:true}),dry=run(vee,[stage],{impregnation:0})
const poor=run(vee,[stage],{flangeContact:.1}),rough=run(vee,[stage],{contactHTC:150})
assert(normal.diagnostic.areaR<dry.diagnostic.areaR)
assert(dry.rows.at(-1).coil>normal.rows.at(-1).coil)
assert(poor.rows.at(-1).caseTemp>normal.rows.at(-1).caseTemp)
assert(poor.rows.at(-1).plateTemp<normal.rows.at(-1).plateTemp)
poor.final.forEach((v,i)=>near(v,rough.final[i]))
const dryR=dry.diagnostic.areaR-normal.diagnostic.areaR
near(dryR,.0001*(1/.028-1/.2))
const frame=normal.rows.at(-1),names=normal.nodeNames
near(frame.caseTemp,m.caseWeights.reduce((v,w,i)=>v+w*frame[names[i+14]],0))
near(frame.plateTemp,m.innerShare*frame.plateInner+(1-m.innerShare)*frame.plateOuter)
const wet=T.network(vee.x,vee.a)
for(const [i,j,y] of wet.edges(rpm)){
 assert(i!==j&&i>=0&&j>=0&&i<21&&j<21&&Number.isFinite(y)&&y>0)
}
assert.deepEqual(wet.edges(rpm),wet.edges(rpm))
console.log('Verified 21-node axial thermal network, node energy audits, contact assumptions, feedback, restart and time refinement.')
