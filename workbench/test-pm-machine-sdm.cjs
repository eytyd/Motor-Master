// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const S=require('./pm-machine-sdm.js'),A=require('./pm-subdomain.js')
const base={Q:12,poles:10,rotor:'inner',structure:'spm',slotWidth:4.3,opening:2.3,slotDepth:9,bore:80,
 stack:45,gap:.65,magnet:3,turns:4,branch:1,pitch:1,arc:78,br:1.15,material:{muR:1.05}}
const pi=Math.PI,mu0=4e-7*pi
function near(a,b,rel=1e-9,abs=1e-13){
 assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=abs+rel*Math.max(Math.abs(a),Math.abs(b)),a+' != '+b)
}
const run=(g,opt={})=>{
 const x=S.solve({g,id:-7,iq:14,...opt})
 assert.ok(x.ok,x.error);assert.ok(x.residual<1e-11)
 return x
}

for(const rotor of ['inner','outer']){
 const s=rotor==='outer'?1:-1
 const g={...base,rotor,poles:s===1?20:8,Q:s===1?18:9}
 const p=g.poles/2
 const a=run(g),b=run(g,{id:0,iq:0}),c=run(g,{br:0})
 assert.ok(b.psiD>0);near(b.psiQ,0);near(b.torque,0)
 assert.ok(a.torque>0&&c.psiD<0&&c.psiQ>0)
 for(const k of ['psiD','psiQ'])near(a[k],b[k]+c[k])
 for(const [j,t] of a.points.entries()){
   for(const k of ['br','bt'])near(t[k],b.points[j][k]+c.points[j][k])
 }
 near(c.psiD/a.id,c.psiQ/a.iq)
 near(c.torque,0)
 // Constant port flux recovers the earlier annular solution in the gap.
 const flat=run(g,{modes:0,br:0})
 const ref=A.solve({g,id:a.id,iq:a.iq,muR:g.material.muR,orders:flat.orders})
 const pr=ref.profile({count:flat.points.length})
 pr.points.forEach((t,j)=>{
   near(flat.points[j].br,t.br);near(flat.points[j].bt,t.bt)
 })
 assert.ok(flat.psiQ>a.iq*ref.total) // includes the slot energy
 // Raising a nonconductive wedge in a rectangular cavity changes only
 // the mean potential. The change in integral is 2/3 wedge / width.
 const wedge=.55,wedged=run({...g,wedge})
 const change=a.slots.reduce((v,t)=>v+t.ampereTurns*t.qAT,0)
 near(wedged.psiQ-a.psiQ,4/9*g.stack*.001*mu0*change*wedge/g.slotWidth)
 near(wedged.torque,a.torque)
 const trap=run({...g,slotShape:'trap',slotBottom:g.slotWidth*.9,wedge})
 assert.ok(trap.psiQ>0)
 near(run({...g,slotShape:'trap',slotBottom:g.slotWidth*(1+1e-10),wedge}).psiQ,wedged.psiQ)
 // With modes disabled and no armature, independently integrate the
 // radial fundamental against a mixed homogeneous test solution.
 for(const poles of [2,g.poles]){
   const n=poles/2
   for(const magnetization of ['radial','parallel']){
     const u=run({...g,poles,magnetization},{modes:0,id:0,iq:0,orders:n})
     const R=g.bore/2,rm=R+s*g.gap,rb=rm+s*g.magnet,r=(rm+R)/2
     const h=Math.abs(Math.log(rb/rm)),a=Math.abs(Math.log(rm/R)),x=Math.abs(Math.log(r/R))
     const alpha=g.arc*.01*pi/(2*n),N=4096
     let C=0,T=0,Y=0
     for(let j=0;j<N;j++){
       const t=alpha*(j+.5)/N
       C+=Math.cos(n*t)*(magnetization==='radial'?1:Math.cos(t))/N
       if(magnetization==='parallel')T-=Math.sin(n*t)*Math.sin(t)/N
     }
     for(let j=0;j<N;j++){
       const t=h*(j+.5)/N
       Y+=rm*Math.exp(s*t)*(C*Math.cosh(n*(h-t))+s*T*Math.sinh(n*(h-t)))*h/N
     }
     const den=g.material.muR*Math.sinh(n*a)*Math.cosh(n*h)+Math.cosh(n*a)*Math.sinh(n*h)
     const fundamental=4*n*alpha*g.br/pi*Y*n*Math.cosh(n*x)/(den*r)
     near(u.fundamental,fundamental,1e-7)
     near(u.brRms,u.fundamental/Math.SQRT2)
     near(u.btRms,u.brRms*Math.tanh(n*x))
   }
 }
 // No aliasing in sampled stress when count > 2N. Rotating the magnets
 // at fixed phase currents differentiates the mutual coenergy.
 const angle=.013,step=1e-6,id=-10,iq=14
 const z=run(g,{id:0,iq:0,angle,orders:432})
 const load=run(g,{id,iq,angle,count:960,orders:432})
 const stress=load.points.reduce((sum,t)=>sum+t.br*t.bt,0)/load.points.length
 const R=(g.bore+s*g.gap)/2000
 near(load.torque,-s*stress*2*pi*R*R*(g.stack*.001)/mu0)
 const co=dt=>{
   const c=Math.cos(dt*p),v=Math.sin(dt*p)
   const a=run(g,{angle:angle+dt,id:c*id+v*iq,iq:c*iq-v*id,orders:432})
   return 1.5*(a.psiD*a.id+a.psiQ*a.iq)
 }
 near(load.torque-z.torque,(co(step)-co(-step))/(2*step),2e-7)
 const coarse=run(g,{level:1}),fine=run(g,{level:4})
 near(coarse.psiD,fine.psiD,.005);near(coarse.torque,fine.torque,.01)
 assert.ok(fine.orders>coarse.orders)
 const reversed=run(g,{angle:pi/p})
 near(reversed.psiD,a.psiD);near(reversed.psiQ,a.psiQ);near(reversed.torque,a.torque)
 for(const [i,t] of reversed.points.entries()){
   near(t.br,-a.points[i].br);near(t.bt,-a.points[i].bt)
 }
}
for(const opt of [{count:3},{angle:Infinity},{level:20},{g:{...base,slotDepth:.5}},
 {g:{...base,wedge:base.slotDepth}},{g:{...base,slotShape:'u'}},
 {g:{...base,magnetization:'unknown'}},{g:{...base,arc:101}},{orders:1},{br:-1},{modes:21}]){
 assert.equal(S.solve({g:base,id:1,iq:2,...opt}).ok,false)
}
const env=vm.createContext({})
for(const f of ['winding-layout.js','pm-subdomain.js','pm-machine-sdm.js']){
 vm.runInContext(fs.readFileSync(require.resolve('./'+f),'utf8'),env)
}
near(env.PMMachineSDM.solve({g:base,id:-7,iq:14}).torque,run(base).torque)
console.log('PM machine SDM passed · PM, aperture, slot, flux, stress, angle, convergence, UMD')
