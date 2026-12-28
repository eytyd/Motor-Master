// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const {solvePolar,operating}=require('./pm-magnetic'),M=require('./pm-design'),S=require('./pm-section'),L=require('./pm-losses')
const B=require('./pm-materials').example,V=require('./pm-validation'),C=require('./pm-load-check')
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps*Math.max(1,Math.abs(b)),a+' vs '+b)
// Project a single pole numerically. Parallel remanence points along the
// centreline of the block, independent of the observer's local polar basis.
// Composite Simpson quadrature avoids the solver's k-1 and k+1 formulas.
function remanence(g,n,br,mode){
 const p=g.poles/2,k=n*p,N=128*(n+1),step=Math.PI*g.arc/(2*p*N)
 let radial=0,tangent=0
 for(let i=0;i<=N;i++){
  const t=i*step,w=i===0||i===N?1:i%2?4:2
  radial+=w*(mode==='parallel'?Math.cos(t):1)*Math.cos(k*t)
  if(mode==='parallel')tangent-=w*Math.sin(t)*Math.sin(k*t)
 }
 const scale=4*p*br/Math.PI*step/3
 return [radial*scale,tangent*scale]
}
// RK4 integrates [A, dA/dr] in physical radius. Solve for the back-iron
// potential by shooting from two initial potentials with H_theta=0.
function shoot(g,n,br,mu,mode,extra=0){
 const {bore,magnet,gap,poles}=g,sign=g.rotor==='inner'?1:-1,R=bore/2
 const face=R-sign*gap,back=face-sign*magnet,k=n*poles/2
 const [mr,mt]=remanence(g,n,br,mode)
 function region(a,v,ri,ro,source){
  const N=250,h=(ro-ri)/N
  function acc(r,x,y){return (k*k*x/r-y-source)/r}
  for(let i=0;i<N;i++){
   const r=ri+i*h,u=r+h/2
   const a1=v,b1=acc(r,a,v),a2=v+b1*h/2,b2=acc(u,a+a1*h/2,a2)
   const a3=v+b2*h/2,b3=acc(u,a+a2*h/2,a3),a4=v+b3*h,b4=acc(r+h,a+a3*h,a4)
   a+=h*(a1+2*a2+2*a3+a4)/6
   v+=h*(b1+2*b2+2*b3+b4)/6
  }
  return [a,v]
 }
 function run(start){
  const [a,v]=region(start,-mt,back,face,k*mr+mt)
  return region(a,(v+mt)/mu,face,R+sign*extra,0)
 }
 const u=run(0),v=run(1),Ar=-u[1]/(v[1]-u[1]),result=run(Ar)
 near(result[1],0,1e-8)
 return {Ar,As:result[0],Bn:result[0]*k/R}
}
// Thin magnets keep the physical-radius initial-value problem well
// conditioned through n=127. Check the back-iron potential as well as
// stator-side flux. B1/B3/B5 alone cannot detect a wrong Ar correction.
function checkIntegratedFlux(x){
 const {g,br,muR,magnetization}=x,c=solvePolar(x)
 assert.ok(c.ok,c.error)
 let tooth=0,stator=0,rotor=0,center=0
 for(let n=1;n<=127;n+=2){
  const {Ar,As,Bn}=shoot(g,n,br,muR,magnetization,c.extraGap)
  center+=Bn
  tooth+=2*As*Math.sin(n*g.poles*Math.PI/(2*g.Q))
  stator+=As*Math.sin(n*Math.PI/2)
  rotor+=Ar*Math.sin(n*Math.PI/2)
 }
 near(c.Bg,center,2e-7)
 near(c.toothB,Math.abs(tooth)/(x.tooth*.95),2e-7)
 near(c.statorB,Math.abs(stator)/(x.usefulY*.95),2e-7)
 near(c.rotorB,Math.abs(rotor)/(g.back*.95),2e-7)
}
for(const rotor of ['inner','outer']){
 const g={structure:'spm',rotor,od:100,bore:70,shaft:13,slotWidth:4,slotDepth:10,slotShape:'rect',gap:.55,
  magnet:2.2,arc:.78,Q:18,opening:0,back:4,yoke:4}
 for(const magnetization of ['radial','parallel'])for(const poles of [2,8,16]){
  g.poles=poles
  const x={g,br:1.15,muR:1.08,magnetization,...S.slotLimits(g)}
  const c=solvePolar(x)
  assert.ok(c.ok,c.error)
  assert.equal(c.magnetization,magnetization)
  assert.deepEqual(operating({...x,fieldModel:'loaded'}),c)
  assert.deepEqual(operating({...x,fieldModel:'polar'}),c)
  if(magnetization==='radial')assert.deepEqual(solvePolar({...x,magnetization:undefined}),c)
  assert.equal(c.carter,1)
  for(const n of [1,3,5])near(c['B'+n],shoot(g,n,x.br,x.muR,magnetization).Bn,1e-8)
  const opened=solvePolar({...x,g:{...g,opening:2}})
  assert.ok(opened.carter>1&&opened.B1<c.B1&&opened.extraGap>0)
  near(opened.extraGap,(g.gap+g.magnet/x.muR)*(opened.carter-1))
  near(opened.B1,shoot(g,1,x.br,x.muR,magnetization,opened.extraGap).Bn,1e-8)
  near(solvePolar({...x,br:.575}).B1,c.B1/2)
  const saturated=solvePolar({...x,bh:[[0,0],[8,8000]]})
  assert.ok(saturated.scale<1&&saturated.B1<c.B1)
  near(saturated.ironMMF,saturated.sourceMMF*(1-saturated.scale))
  near(saturated.B1,c.B1*saturated.scale)
  assert.match(solvePolar({...x,bh:[[0,0],[.1,1]]}).error,/未作外推/)
  assert.equal(solvePolar({...x,g:{...g,opening:-1}}).ok,false)
  assert.equal(solvePolar({...x,magnetization:'unknown'}).ok,false)
  if(poles!==16)checkIntegratedFlux({...x,g:{...g,magnet:.24,gap:.07,opening:.18}})
  if(poles===2&&magnetization==='parallel'){
   // A fully covered parallel two-pole ring has uniform Cartesian
   // remanence. The magnet's volume source vanishes, the surface terms remain.
   const full={...g,arc:1},ring=solvePolar({...x,g:full})
   assert.ok(ring.ok&&ring.B1>0)
   near(ring.B1,shoot(full,1,x.br,x.muR,magnetization).Bn,1e-8)
   near(ring.B3,0)
   near(ring.B5,0)
   near(ring.Bg,ring.B1)
  }
 }
}
for(const preset of ['servo','air'])for(const magnetization of ['radial','parallel']){
 const x={...M.presets[preset],magnetization,fieldModel:'polar',magneticModel:'bh',material:B,magnetTemp:40,losses:L.tableExample}
 const o=M.generate(x),a=o.candidates[0]
 assert.ok(a,JSON.stringify(o.rejected))
 assert.equal(a.circuit.magnetization,magnetization)
 assert.equal(a.loaded,undefined)
 near(a.phi,2*a.circuit.B1*a.g.bore*a.g.stack*1e-6/a.g.poles)
 near(a.inductance,a.inductances.total)
 const locked={...x,...M.freeze(a)}
 const hot=M.generate({...locked,magnetTemp:65}).candidates[0]
 const check=V.bind(locked,a,{magTemp:65})
 near(V.evaluate(check).ke,hot.ke)
 const p={rpm:x.rpm,torque:a.result.torque,bus:x.bus,magTemp:65,coilTemp:x.temp,port:'motor',power:hot.result.motorPower,current:hot.result.current}
 const load=C.bind(locked,a,{source:'simulation',name:'hot',tol:5,points:[p,{...p,rpm:1}]})
 const result=C.evaluate(load)
 near(result.points[0].ke,hot.ke)
 near(result.points[0].result.motorPower,hot.result.motorPower)
 assert.deepEqual(result.points[1].errors,['tableFrequency'])
 assert.equal(result.within,null)
}
console.log('Radial and parallel magnetization, two-pole limit, RK4 harmonics and flux, Carter slotting, B-H and thermal checks passed')
