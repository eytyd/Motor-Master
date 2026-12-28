// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./ac-design'),M=require('./ac-mesh'),F=require('./ac-fem')
const close=(x,y,t=1e-7)=>assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=t*Math.max(1,Math.abs(y)),x+' ≠ '+y)
const base={od:108,bore:62,stack:74,shaft:16,gap:.4,Q:12,poles:4,turns:25,slotDepth:13,slotWidth:7,opening:2.3,tip:.8}
const im={...base,structure:'cage',bars:8,barDepth:8,barWidth:4.5,barBridge:.7,barOpening:1.2}
const rel={...base,structure:'synrm',layers:2}
const prepared=x=>{const p=D.prepare(x);assert.equal(p.ok,true,p.error);return p}
const run=(input,options)=>{const z=F.solve({...input,options});assert.equal(z.ok,true,z.error);return z}
const statorArea=base.slotWidth*(base.slotDepth-base.tip)
const relModel=prepared(rel),imModel=prepared(im)
for(const model of [relModel,imModel]){
 const g=model.a.g,sec=D.section(g),m=M.assemble(g)
 assert.equal(sec.stator.length,g.Q);assert.equal(sec.copper.length,g.Q)
 assert.equal(sec.bars.length,g.bars??0)
 assert.equal(sec.barriers.length,g.layers?g.layers*g.poles:0)
 assert.equal(m.w.coils.length,g.Q)
 assert.equal(m.w.stator.length,g.Q)
 for(const s of m.w.stator)for(const [d,q]of s)close(Math.hypot(d,q),1)
 const area=Array.from({length:g.Q},()=>[0,0]),nodes=m.nodes
 for(const [i,j,k,z,l,,q]of m.elements){
   const [x,y]=nodes[i],[u,v]=nodes[j],[a,b]=nodes[k]
   const A=((u-x)*(b-y)-(v-y)*(a-x))/2
   assert.ok(A>0)
   if(z===2)area[q][l]+=A
 }
 for(const v of area)for(const A of v)close(A,statorArea/2,1e-11)
 assert.equal(F.solve({...model,options:{level:0}}).ok,false)
 assert.equal(F.solve({...model,options:{samples:49}}).ok,false)
 assert.equal(F.solve({...model,options:{current:-1}}).ok,false)
 assert.equal(F.solve({...model,x:{...model.x,material:{bh:[[0,0],[1,-1]]}}}).ok,false)
 assert.equal(F.solve(model,()=>false).error,'cancelled')
}
for(const x of [{...im,barOpening:5},{...im,barDepth:25},{...im,slotWidth:20},{...im,throw:4},
 {...rel,barriers:[{diameter:30,inner:2,outer:2,web:2,bridge:1},{diameter:31,inner:2,outer:2,web:3,bridge:1}]}])
 assert.ok(!D.prepare(x).ok)
assert.equal(F.solve({...relModel,options:{angle:-1}}).error,'angle')
assert.equal(F.solve({...imModel,options:{slip:1.01}}).error,'slip')
const short=prepared({...rel,throw:2})
assert.ok(short.a.c.kw<relModel.a.c.kw)
assert.ok(M.winding(short.a.g).stator.some(([u,v])=>Math.abs(u[1]-v[1])>1e-4))
const custom={...rel,barriers:relModel.a.g.barriers}
const frozen=D.freeze(prepared(custom).a)
assert.deepEqual(prepared({...rel,...frozen}).a.g.barriers,custom.barriers)
for(const structure of D.kinds){
 const z=D.generate({structure,poles:2})
 assert.ok(z.ok&&z.passing>0)
}
function checkMap(z,tag){
 const {field:f,mesh:m}=z
 assert.equal(f.xy.length,2*m.nodes);assert.equal(f.az.length,m.nodes)
 assert.equal(f.tri.length,3*f.b.length);assert.equal(f.b.length,f.region.length)
 assert.ok(f.tri.every(i=>i<m.nodes)&&f.az.every(Number.isFinite)&&f.b.every(Number.isFinite))
 assert.ok(f.region.includes(tag)&&f.region.includes(2)&&f.region.includes(4)&&f.region.includes(7))
 assert.ok(m.dof>0&&m.minQuality>0&&m.minJacobian>0&&m.order===2)
 close(m.slotArea,statorArea,1e-10)
 let area=0
 for(let h=0;h<f.tri.length;h+=3){
   const i=f.tri[h]*2,j=f.tri[h+1]*2,k=f.tri[h+2]*2
   const x=f.xy[i],y=f.xy[i+1],A=(f.xy[j]-x)*(f.xy[k+1]-y)-(f.xy[k]-x)*(f.xy[j+1]-y)
   assert.ok(A>0)
   area+=A/2
 }
 close(area,Math.PI*(base.od/2)**2,.0006)
}
const point={current:3.4,angle:52,position:.7}
const syn=run(relModel,{...point,field:true,check:true}),s=syn.summary
checkMap(syn,8)
assert.ok(s.torque>0&&s.Ld>s.Lq&&s.Ldd>0&&s.Lqq>0)
assert.ok(s.Ldd*s.Lqq>s.Ldq*s.Lqd)
close(s.Ldq,s.Lqd,1e-10)
assert.ok(s.residual<=1e-8&&s.peakT>0)
assert.ok(syn.check.mesh.nodes>syn.mesh.nodes&&syn.check.low===1&&syn.check.high===2)
assert.equal(s.ripple,null)
const full=run(relModel,{...point,field:false,full:true})
assert.equal(full.mesh.sectors,1)
for(const k of ['torque','psiD','psiQ','Ld','Lq'])close(full.summary[k],s[k],1e-7)
const weak=run(relModel,{current:0,angle:45,field:false})
assert.equal(weak.summary.torque,0)
assert.ok(Math.abs(weak.summary.Ldd-s.Ldd)>1e-6)
// Differentiate coenergy with fixed *stator* current. The rotor-frame
// d/q coordinates therefore counter-rotate when the rotor moves.
const pos=.019,h=1e-5
function fixed(theta){
 const m=F.setup(relModel,theta)
 assert.ok(m.ok)
 const u=(theta-pos)*base.poles/2,c=Math.cos(u),s=Math.sin(u)
 const v=m.field(3*c+4*s,4*c-3*s)
 assert.ok(v.ok)
 return v.stat
}
close((fixed(pos+h).coenergy-fixed(pos-h).coenergy)/(2*h),fixed(pos).stressTorque,2e-6)
const ip={current:3.25,slip:.047,hz:50}
const ind=run(imModel,{...ip,field:true}),t=ind.summary
checkMap(ind,1)
const r=im.bore/2-im.gap,b=im.barOpening/2
const exact=im.barDepth*im.barWidth+b*Math.sqrt(r*r-b*b)+r*r*Math.asin(b/r)-2*b*(r-im.barBridge)
close(ind.mesh.barArea,exact,1e-8)
assert.equal(ind.barPhasors.length,im.bars)
assert.ok(t.circuitResidual<2e-7&&t.rotorBalance<1e-5&&t.kcl<1e-8&&t.statorCu>0&&t.rotorCu>0)
close(t.barCu+t.ringCu,t.rotorCu)
close(t.rotorCu,t.powerGap*ip.slip)
close(t.torque*Math.PI*t.rpm/30,t.output)
close(t.powerGap,t.output+t.rotorCu)
close(t.input,t.statorCu+t.output+t.rotorCu+t.powerMismatch)
const linear=run(imModel,{...ip,field:false,linearMuR:500,slices:1})
const all=run(imModel,{...ip,field:false,linearMuR:500,slices:1,full:true})
close(linear.summary.torque,all.summary.torque,2e-7)
close(linear.summary.torque,linear.summary.dqTorque,2e-7)
const sync=run(imModel,{...ip,slip:0,field:false}).summary
assert.equal(sync.rotorCu,0);assert.equal(sync.powerTorque,0)
const blocked=run(imModel,{...ip,slip:1,field:false}).summary
close(blocked.rotorCu,blocked.powerGap);close(blocked.output,0)
// Fundamental of the discrete ring Laplacian has a closed-form resistance.
const net=F.setup({...imModel,options:{slices:1}})
const rc=F.cageCircuit(net),C=Float64Array.from({length:net.count},(_,i)=>Math.cos(Math.PI*im.poles*i/im.bars))
const power=rc.losses(C,new Float64Array(net.count))
close(power.ringCu/power.barCu,rc.endR/(2*Math.sin(Math.PI*im.poles/(2*im.bars))**2*rc.barR[0]),1e-9)
const periodic=run(prepared({...im,bars:10}),{...ip,phases:3,field:false})
assert.ok(!periodic.mesh.antiPeriodic&&periodic.summary.kcl<1e-8)
console.log('AC P2 geometry, material, work derivative, folding, KCL, slip and losses passed')
