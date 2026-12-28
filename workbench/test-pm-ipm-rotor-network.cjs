// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict'),D=require('./pm-design')
const T=require('./pm-ipm-boundary'),E=require('./pm-ipm-steady')
const sum=a=>a.reduce((s,v)=>s+v,0),pi=Math.PI
const near=(v,z,e=1e-7)=>assert.ok(Number.isFinite(v)&&Math.abs(v-z)<=e*Math.max(1,Math.abs(z)),v+' vs '+z)
function design(p){
 const {x,candidates:[a]}=D.generate(p)
 assert(a)
 return {x,a}
}
const options={rotorNetwork:true,ambient:35,boundary:true,axial:true}
const v=[design(D.presets.flat),design(D.presets.vee),design({...D.presets.vee,
  bus:72,stack:65,watts:650,layerGap:2,barrierInner:.3,barrierOuter:.4,barrierAngle:4,barrierRadius:.12})]
const heat=[40,5,1],sources=[40,2,3,.3,.2,.5]
const rated={rpm:2800,seconds:1200,heat,sources},idle={rpm:0,seconds:300,heat:[0,0,0]}
for(const {x,a} of v){
 const run=(stages,extra={},initial)=>T.solve({x,a,options:{...options,...extra},stages,initial})
 const net=T.network(x,a,options),m=net.diagnostic,s=run([rated,idle])
 assert(s.ok&&s.axial&&s.rotorNetwork&&s.nodeNames.length===21&&s.rows.length===151)
 assert.deepEqual(run([rated],{rotorNetwork:false}),T.solve({x,a,stages:[rated]}))
 assert.deepEqual(s.assembly,T.assembly(x,a,options))
 near(sum(s.CNodes),sum(s.C))
 assert.equal(s.diagnostic.rotorStages.length,2)
 const {gap,Db,L}=net.c,R=Db/2-gap
 const get=rpm=>net.rotorPaths(rpm).gap
 const still=get(0),sample=get(1)
 near(still.Nu,2);near(still.Ta,0)
 near(still.G,2*pi*still.k*L/Math.log((R+gap)/R))
 assert.equal(get(35/sample.Ta).regime,'laminar')
 assert.equal(get(78/sample.Ta).regime,'vortex')
 assert.equal(get(126/sample.Ta).regime,'turbulent')
 near(get(78/sample.Ta).Nu,.212*78**.63*.71**.27)
 near(get(126/sample.Ta).Nu,.386*Math.sqrt(126)*.71**.27)
 assert(get(78/sample.Ta).G>still.G)
 near(T.network(x,a,{...options,gapMultiplier:2}).rotorPaths(0).gap.G,still.G*2)
 const seat=T.network(x,a,{...options,bearingEffectiveMM:.3}).diagnostic.bearings
 for(let i=0;i<2;i++){
   const h=m.bearings[i],g=seat[i]
   near(g.resistance-h.resistance,g.effectiveR)
   assert(g.innerV>0&&g.outerV>0&&g.displaced>0&&g.seatR>0)
   near(s.CNodes[17+i],(m.coverArea*s.assembly.coverMM*.001-g.displaced)*2790*833+g.outerV*7850*460)
 }
 for(const p of s.rows){
   near(p.rotorBalanceJ,0,1e-5);near(p.balanceJ,0,1e-5)
   near(p.outJ,p.convectionJ+p.radiationJ,1e-6)
   const t=s.nodeNames.map(k=>p[k])
   assert(p.endAirFront>=Math.min(...t)-1e-8&&p.endAirRear<=Math.max(...t)+1e-8)
 }
 assert(T.csv(s).startsWith('time,')&&T.csv(s).split('\n')[0].includes('rotorBalanceJ'))
 const r=s.rows[1],z=s.nodeNames.map(k=>r[k]-35)
 const q=[...Array(3).fill(40*net.ratio/3),...Array(2).fill(20*(1-net.ratio)),1,1,1,2/3,2/3,2/3,.5,.5,...Array(8).fill(0)]
 const links=net.edges(rated.rpm)
 assert.equal(new Set(links.map(([u,w])=>[u,w].sort().join('/'))).size,links.length)
 for(const [u,w,g] of links){
   assert(g>0&&u!==w)
   const f=g*(z[u]-z[w]);q[u]-=f;q[w]+=f
 }
 for(const [j,y] of net.external(z,35))q[j]-=z[j]*y
 q.forEach((p,i)=>near(p,net.CNodes[i]*z[i]/10))
 const hot=s.rows[120],cold=s.rows.at(-1)
 assert(cold.coil<hot.coil&&cold.gapTaylor===0&&hot.gapTaylor>0)
 const restart=run([idle],{},s.nodeNames.map(k=>hot[k]))
 restart.final.forEach((t,i)=>near(t,s.final[i]))
 const cb=run([{...rated,heat:()=>sources,sources:null}])
 cb.final.forEach((t,i)=>near(t,hot[s.nodeNames[i]]))
 const fine=run([rated],{timeStep:5})
 for(const k of ['coil','core','magnet'])near(fine.rows.at(-1)[k],hot[k],.002)
 const steady=E.prepare(x,a,options)(rated.rpm,0,5,1,()=>({dc:0,ac:40}),3,.5)
 assert(steady.ok);near(steady.balanceError,0,1e-6)
 const long=run([{...rated,seconds:180000}],{timeStep:60})
 for(const key of ['coil','core','magnet'])near(steady[key],long.rows.at(-1)[key],1e-6)
}
// Check plate intersection against an independent midpoint quadrature over
// one quadrant, including partial overlap, rounded shoulders and full cover.
const {x,a}=v[0]
for(const cornerCut of [0,20,40,75,100])for(const factor of [1,1.22,1.38,1.6]){
 const side=a.g.od+1,D=side*factor
 const o={...options,housingMM:D,flangeMM:side,cornerCut}
 const m=T.network(x,a,o),d=m.diagnostic
 const R=D/2000,b=R*(1-cornerCut/100),h=side/2000
 const area=q=>{
   let s=0
   for(let j=0;j<30000;j++){
     const v=(j+.5)*q/30000
     s+=Math.min(q,v<=b?R:Math.max(b,Math.sqrt(R*R-v*v)))
   }
   return 4*s*q/30000
 }
 near(d.frameProfile.area,area(R),1e-6)
 near(d.overlapArea,area(h),1e-6)
 near(d.frontExposedArea+d.overlapArea,d.frameProfile.area)
 near(d.plateFrontExposedArea+d.overlapArea,4*h*h)
 near(d.contactArea,d.overlapArea-pi*(d.plateOpeningMM/2000)**2)
 assert(m.CNodes.every(v=>v>0)&&m.edges(0).every(e=>e[2]>0))
}
for(const bad of [{rotorNetwork:1},{endAirRatio:-.1},{endAirRatio:1.1},{gapMultiplier:0},
  {gapMultiplier:NaN},{bearingEffectiveMM:-.01},{flangeMM:a.g.od-.1}]){
 assert(!T.solve({x,a,options:{...options,...bad},stages:[rated]}).ok)
}
console.log('Verified rotor energy, thermal seats, airgap correlations, plate intersections, restart and equilibrium.')
