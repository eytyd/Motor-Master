// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict'),A=require('./pm-field-audit'),C=require('./pm-field-cycle'),F=require('./pm-machine-fem')
const g={Q:9,poles:10,branch:1,turns:2,pitch:1,magnetization:'parallel',arc:78,br:1.15,rotor:'outer',structure:'spm',
 bore:48.6,gap:.34,magnet:1.7,slotWidth:4.55,slotDepth:5.9,opening:1.44,od:60,statorYoke:3.8,stack:30,
 material:{muR:1.05,bh:[[0,0],[.9,95],[1.3,400],[1.5,1400],[1.7,7200],[1.8,12000]]}}
const eq=(a,b,e=1e-12)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<e,a+' vs '+b)
const period=C.period(g)
eq(period.mechanical,12)
const raw={ok:true,psiD:3,psiQ:-2,Ldd:8,Ldq:.3,Lqd:.1,Lqq:5,id:3,iq:4}
const torque=r=>r.psiD*r.iq-r.psiQ*r.id
for(const offset of [0,.5,Math.PI-1e-7,-Math.PI+1e-6,-Math.PI/2]){
 const a=A.project(raw,offset),b=A.project(a,-offset)
 for(const k of Object.keys(raw).slice(1))eq(b[k],raw[k])
 eq(a.Ldd+a.Lqq,13);eq(a.Ldd*a.Lqq-a.Ldq*a.Lqd,8*5-.03)
 eq(torque(a),torque(raw))
 const f={solve({id,iq,angle,refinement,map}){
   assert.equal(id,0);assert.equal(iq,0)
   assert.equal(refinement,undefined);assert.equal(map,false)
   const t=angle*2*Math.PI/period.radians
   const psiQ=.002*Math.sin(t),psiD=.13+.001*Math.cos(t)
   return {...A.project({psiD,psiQ},-offset),residual:1e-10,nodes:456}
 }}
 const job={g,id:5,iq:-3,angle:period.radians/4,map:true,refinement:{key:'bad'}}
 const calls=[],z=A.zero(job,f,e=>calls.push(e))
 assert.equal(calls.length,6);assert.equal(z.rows.length,6)
 eq(z.offset,offset);eq(z.mechanical,offset/5)
 eq(z.qRipple,.004);eq(z.alignedQ,.002);eq(z.uncertaintyDeg,0);eq(z.amplitude,.13)
 eq(z.rows.reduce((a,r)=>a+r.alignedQ,0),0)
 const one=A.zero({...job,zeroSamples:1},f)
 assert.ok(one.ok&&one.offset===null&&one.alignedQ===null)
 const e=A.zero({...job,zeroSamples:36,full:true},f)
 eq(e.offset,z.offset);eq(e.qRipple,z.qRipple)
}
assert.equal(A.zero({g,zeroSamples:2}).ok,false)
assert.equal(A.zero({g,zeroSamples:3}).ok,false)
assert.equal(A.zero({g},{solve(){return {ok:true,psiD:0,psiQ:0,residual:0}}}).error,'axis')
assert.equal(A.zero({g},{solve(){return {ok:false,error:'mesh'}}}).error,'mesh')
assert.equal(A.project({psiD:1,psiQ:2,Ldd:1},.2).ok,false)
assert.equal(A.driver(F,0),F)
assert.equal(A.driver(F,undefined),F)
assert.equal(A.driver(F,NaN).solve({id:0,iq:0}).ok,false)
const off=.4,feed=[]
const solver=A.driver({solve({id,iq,refinement}){
 feed.push([id,iq])
 return {ok:true,psiD:.03+2e-4*id+1e-5*iq,psiQ:1e-5*id+1e-4*iq,
   Ldd:2e-4,Lqq:1e-4,Ldq:1e-5,Lqd:1e-5,refinement,regions:{slot:{Ldq:1e-7}}}
}},off)
const input={g,id:-2,iq:8,refinement:{key:'paired'}},r=solver.solve(input),p=solver.solve({...input,id:0})
eq(feed[0][0],-2*Math.cos(off)-8*Math.sin(off))
eq(feed[1][0],-8*Math.sin(off))
assert.equal(r.refinement,input.refinement);assert.ok(!r.regions&&r.rawRegions)
eq((r.psiD-p.psiD)/input.id,r.Ldd)
eq((r.psiQ-p.psiQ)/input.id,r.Lqd)
eq(r.Ldq,r.Lqd)
const sol=(n,d,q)=>({ok:true,nodes:n,Ld:d*1e-6,Lq:q*1e-6,Ldq:1e-9,residual:1e-10})
const c=sol(20,5,6),m=sol(30,5.04,6.04),fine=sol(60,5.05,6.05)
const list=[c,m,fine],stable=A.check(list)
assert.equal(stable.status,'stable')
assert.ok(stable.pass);eq(stable.worstPct,100*.04/5.04)
assert.equal(A.check([c,m]).status,'provisional')
assert.equal(A.check([c,m]).pass,false)
assert.equal(A.check([c,m,sol(60,5.03,6.05)]).status,'oscillating')
assert.equal(A.check([c,m,sol(60,5.2,6.05)]).status,'drift')
assert.equal(A.check([c,m,sol(60,5.09,6.05)]).status,'drift')
assert.equal(A.check([c,c,m]).status,'incomplete')
assert.equal(A.check([c,m,{...fine,Lq:null}]).status,'incomplete')
assert.equal(A.check([c,m,{...fine,residual:1e-5}]).status,'residual')
assert.equal(A.check(list,{limitPct:.5}).status,'drift')
assert.ok(!A.check([c]).ok&&!A.check([c,m,{ok:false}]).ok)
let i=0
const study=A.study({...input,offset:off,order:2},row=>{
 assert.equal(row.offset,off);assert.equal(row.refinement,undefined);assert.equal(row.order,2)
 assert.equal(row.level,[1,1,2][i]);assert.equal(row.adaptive,i===1)
 assert.equal(row.id,input.id);assert.equal(row.iq,input.iq)
 return list[i++]
})
assert.equal(study.status,'stable')
assert.equal(A.study(input,()=>({ok:false,error:'size'})).error,'size')
const native={g,count:24,stackingFactor:.97,level:1}
const z=A.zero({...native,zeroSamples:6})
assert.ok(z.ok&&z.residual<1e-7&&z.amplitude>1e-4&&z.qRipple>1e-8)
eq(z.offset,0,1e-8)
const load={...native,id:-4,iq:12},a=A.driver(F,.008).solve(load),b=F.solve({...load,id:-4*Math.cos(.008)-12*Math.sin(.008),iq:12*Math.cos(.008)-4*Math.sin(.008)})
assert.ok(a.ok&&b.ok)
eq(torque({...a,id:load.id,iq:load.iq}),torque({...b,id:-4*Math.cos(.008)-12*Math.sin(.008),iq:12*Math.cos(.008)-4*Math.sin(.008)}))
eq(a.Ldq,a.Lqd,1e-15)
console.log('Open circuit, angular wrap, dq co-rotation, mesh checks and native outer-rotor solve verified')
