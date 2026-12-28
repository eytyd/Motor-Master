// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const M=require('./pm-design'),V=require('./pm-validation'),C=require('./pm-load-check')
const S=require('./pm-section'),F=require('./pm-magnetic'),B=require('./pm-materials')
const L=require('./pm-losses'),O=require('./pm-operating'),A=require('./pm-loaded')
const near=(v,ref,tol=1e-8)=>assert.ok(Number.isFinite(v)&&Math.abs(v-ref)<=tol*Math.max(1e-12,Math.abs(ref)),v+' vs '+ref)
const material=B.example
for(const preset of ['servo','air'])for(const magnetization of ['radial','parallel'])for(const table of [false,true]){
 const data={...M.presets[preset],magnetization,magneticModel:'bh',material,magnetTemp:50,
   busMin:M.presets[preset].bus*.97,losses:table?L.tableExample:L.example,otherLoss:2}
 const {x,candidates}=M.generate(data),a=candidates[0]
 assert.ok(a?.loaded&&x.fieldModel==='loaded')
 const {result:r,loaded:z,circuit:c,losses}=a
 assert.equal(c.magnetization,magnetization)
 near(c.toothPath.reduce((s,[l])=>s+l,0),a.g.slotDepth*.001)
 near(z.torque*x.rpm*Math.PI/30,x.watts+x.otherLoss+losses.total)
 near(z.current,r.current)
 near(z.psiD,a.kw*a.series*a.phi*z.torqueFactor)
 near(z.psiQ,z.iq*z.Lq)
 near(r.emf,a.ke*x.rpm/1000)
 near(r.loadedEmf,r.emf*z.torqueFactor)
 near(a.nominal.current,r.current)
 assert.ok(z.toothB>=c.toothB&&z.iterationsCurrent>1&&z.torqueFactor>0)
 if(!z.network)assert.ok(z.torqueFactor<=1)
 else{
   // Opposing shoulder fields can increase d-axis linkage under q load.
   // Integrate the incremental coupling rather than assuming its sign.
   let excess=0
   for(let j=0;j<200;j++)excess+=A.solve({x,a,current:r.current*(j+.5)/200}).Ldq*z.iq/200
   near(z.torqueFactor,1+excess/z.psiPM,2e-6)
 }
 assert.ok(Math.abs(z.powerResidual)<1e-7)
 if(a.control==='foc')near(r.voltage,Math.hypot(r.voltageFloor,Math.sqrt(3)*Math.PI*2*r.hz*z.Lq*r.current))
 const again=L.solve({settings:x.losses,g:a.g,rpm:x.rpm,hz:r.hz,toothB:z.toothB,statorB:z.statorB,yokeB:z.yokeB})
 near(again.iron,losses.iron)
 const v=C.bind(data,a)
 const full=C.evaluate(v).points[2]
 near(full.result.current,r.current)
 near(full.loaded.toothB,z.toothB)
 near(full.loaded.Lq,z.Lq)
 const p=v.record.points[2]
 p.magTemp='80'
 const hot=C.evaluate(v).points[2]
 assert.ok(hot.result.current>r.current&&hot.loaded.psiD<z.psiD)
 p.current='1234';p.power='99999';p.iron='123'
 assert.deepEqual(C.evaluate(v).points[2].loaded,hot.loaded)
 const fixed={...data,...M.freeze(a),magnetTemp:80}
 const b=M.generate(fixed).candidates[0]
 if(b)near(b.loaded.toothB,hot.loaded.toothB)
 const dI=r.current*1e-4
 const [lo,hi]=[-1,1].map(s=>A.solve({x,a,current:r.current+s*dI}))
 near((hi.psiQ-lo.psiQ)/(hi.iq-lo.iq),z.LqIncremental,1e-5)
 near((hi.psiD-lo.psiD)/(hi.iq-lo.iq),z.Ldq,1e-4)
 assert.equal(O.solve({x,a,watts:1e9}).error,'loadedRange')
 const old=V.bind({...data,fieldModel:'polar'},a)
 delete old.data.magnetization
 assert.equal(V.clean(old).data.magnetization,'radial')
 assert.equal(V.clean(old).data.fieldModel,'polar')
 if(a.control==='six'){
   const reading=V.example(data,a)
   reading.record.emfBasis='fundamental'
   const rms=V.evaluate(reading)
   near(rms.ke,a.ke*Math.sqrt(1.5)*6/Math.PI**2)
   assert.equal(V.clean(reading).record.emfBasis,'fundamental')
   delete reading.record.emfBasis
   near(V.evaluate(reading).ke,a.ke)
 }
 assert.equal(A.solve({x,a,current:1,circuit:{...c,toothPath:Array(1)}}).error,'geometry')
 const other={...x,magnetization:magnetization==='parallel'?'radial':'parallel'}
 assert.equal(C.matches(v,other,a),false)
}
// Independent dense path integration using a linear H(B), including a U slot
// with zero straight body and two rectangular-to-tapered limiting cases.
for(const rotor of ['inner','outer'])for(const shape of ['u','rect','trap']){
 const g={rotor,structure:'spm',bore:70,od:110,shaft:10,slotWidth:4,opening:1.5,slotShape:shape,
   slotBottom:3,slotDepth:shape==='u'?2.8:8,Q:18,poles:16,magnet:1.9,back:5,yoke:5,gap:.3,arc:.78}
 const limits=S.slotLimits(g)
 assert.equal(limits.error,'')
 const x={g,...limits,fieldModel:'loaded',bh:[[0,0],[10,1e4]],br:1.15}
 const c=F.operating(x)
 assert.ok(c.ok,c.error)
 const sign=rotor==='outer'?-1:1
 let v=0
 for(let i=0;i<70000;i++){
   const h=g.slotDepth/70000,z=h*(i+.5)
   const w=z<.8?1.5:shape==='u'?2*Math.sqrt(4-(z-.8)**2):shape==='trap'?4-(z-.8)/7.2:4
   const width=(g.bore+sign*2*z)*Math.sin(Math.PI/18)-w*Math.cos(Math.PI/18)
   v+=h*c.toothB*limits.tooth/width
 }
 near(c.toothMMF,v,2e-4)
 assert.equal(F.operating({...x,g:{...g,slotShape:'rect',slotWidth:14}}).ok,false)
}
console.log('Loaded operating points, coupled losses, temperature, derivatives, tooth paths and record isolation passed')
