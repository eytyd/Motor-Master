// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const M=require('./pm-design'),S=require('./pm-section'),L=require('./pm-loaded')
const F=require('./pm-magnetic'),B=require('./pm-materials')
const near=(a,b,tol=1e-9,floor=1e-12)=>assert.ok(
  Number.isFinite(a)&&Math.abs(a-b)<=Math.max(Math.abs(b)*tol,floor),a+' vs '+b)
const browser={}
for(const s of ['pm-section','winding-layout','pm-network','pm-spatial-spectrum','pm-spatial','pm-loaded']){
  vm.runInNewContext(fs.readFileSync(require.resolve('./'+s+'.js'),'utf8'),browser)
}

function study(preset,material=null){
  const x={...M.presets[preset],fieldModel:'polar',
    ...(material?{magneticModel:'bh',material,magnetTemp:20}:{magneticModel:'linear'})}
  const o=M.generate(x),a=o.candidates[0]
  assert.ok(a,JSON.stringify([o.errors,o.rejected]))
  return {x:o.x,a}
}
function calc(o,current){
  const state=L.solve({...o,current})
  assert.ok(state.ok,state.error)
  assert.ok(Object.values(state).every(v=>v===true||Number.isFinite(v)))
  assert.ok(state.Ld*state.LqIncremental-state.Ldq**2>0)
  near(state.psiQ,state.iq*state.Lq)
  near(state.psiD,state.psiPM*state.torqueFactor)
  assert.equal(state.id,0)
  near(state.torque,state.psiD*o.a.g.poles/2*current*
    (o.a.control==='six'?Math.sqrt(1.5)*Math.PI**2/6:1.5*Math.SQRT2))
  return state
}
function denied(o,why){
  const state=L.solve(o)
  assert.deepEqual(state,{ok:false,error:why})
}

// Independently solve the normalized radial law by bisection, including
// off-axis perturbations only to verify the local Jacobian at id = 0.
function reference({x,a},d,q){
  const c=a.circuit,g=a.g,main=a.inductances.main,leak=a.inductances.total-main
  const pm=a.phi*a.kw*a.series/c.scale
  const ux=pm+d*main,uy=q*main,r=Math.hypot(ux,uy)/pm
  const H=b=>{
    const curve=x.material.bh
    for(let j=1;j<curve.length;j++){
      const [b0,h0]=curve[j-1],[b1,h1]=curve[j]
      if(b<=b1)return h0+(h1-h0)*(b-b0)/(b1-b0)
    }
    throw Error('Reference outside B-H support')
  }
  const s=g.rotor==='inner'?1:-1
  const ls=(g.bore+s*(2*g.slotDepth+S.slotLimits(g).usefulY))*Math.PI/(2*g.poles)
  const lr=(g.bore-s*(2*g.gap+2*g.magnet+g.back))*Math.PI/(2*g.poles)
  let low=0,high=Math.min(r/c.scale,x.material.bh.at(-1)[0]/Math.max(c.statorB,c.toothB,c.rotorB))
  for(let t=0;t<56;t++){
    const f=(high+low)/2
    const iron=(H(c.toothB*f)*g.slotDepth+H(c.statorB*f)*ls+H(c.rotorB*f)*lr)/1000
    if(iron+c.sourceMMF*f*c.scale>c.sourceMMF*r)high=f
    else low=f
  }
  const ratio=(high+low)/2,scale=ratio*c.scale/r
  return {d:ux*scale+d*leak,q:uy*scale+q*leak,ratio}
}

for(const preset of ['servo','air']){
  const linear=study(preset),{a}=linear
  const current=a.result.current
  const flow=calc(linear,current),idle=calc(linear,0)
  assert.equal(flow.torqueFactor,1)
  assert.equal(idle.torque,0)
  assert.equal(idle.armatureB,0)
  assert.equal(flow.Lq,a.inductance)
  assert.equal(flow.Ld,a.inductance)
  assert.equal(flow.Ldq,0)
  near(flow.iq,current*Math.SQRT2*(a.control==='six'?3/Math.PI:1))
  near(flow.torque,a.result.electromagneticTorque)
  near(flow.B1,Math.hypot(idle.B1,flow.armatureB))
  near(flow.armatureB,flow.main*flow.iq*gToField(a))
  function gToField(a){return 1e6*a.g.poles/(2*a.g.bore*a.g.stack*a.series*a.kw)}
  near(flow.torque/flow.fundamentalTorque,a.control==='six'?Math.PI**3/(18*Math.sqrt(3)):1)
  assert.ok(flow.toothB>idle.toothB)
  const finite=study(preset,{...B.example,bh:[[0,0],[3,3000]]})
  const ratio=finite.a.circuit.scale
  const rl=calc(finite,current)
  near(rl.main,ratio*finite.a.inductances.main)
  near(rl.Ld,rl.Lq)
  near(rl.LqIncremental,rl.Lq)
  near(rl.Ldq,0)
  near(rl.torqueFactor,1)

  const nonlinear=study(preset,B.example),n=nonlinear.a,c=n.circuit
  const zero=calc(nonlinear,0),point=calc(nonlinear,n.result.current)
  for(const k of ['toothB','statorB','rotorB','yokeB','B1','ironMMF'])near(zero[k],c[k])
  assert.equal(zero.torqueFactor,1)
  near(zero.psiD,n.kw*n.series*n.phi)
  near(zero.Lq,zero.leakage+c.scale*n.inductances.main)
  near(zero.Lq,zero.LqIncremental)
  const over=calc(nonlinear,n.result.current*10)
  assert.ok(over.ironMMF>point.ironMMF&&over.B1>point.B1&&over.scale<point.scale)
  assert.ok(over.Lq<point.Lq&&over.LqIncremental<over.Lq)
  assert.ok(over.torqueFactor<point.torqueFactor&&point.torqueFactor<=1)
  assert.equal(point.leakage,over.leakage)
  for(const r of [zero,point,over]){
    const q=r.iq,h=.002
    const exact=reference(nonlinear,0,q)
    near(exact.ratio,r.fieldRatio)
    near(r.psiD,exact.d)
    near(r.psiQ,exact.q)
    near(r.residual,0,0,c.sourceMMF*5e-12)
    const slope=(axis1,axis2)=>(
      reference(nonlinear,axis2==='d'?h:0,q+(axis2==='q'?h:0))[axis1]-
      reference(nonlinear,axis2==='d'?-h:0,q+(axis2==='q'?-h:0))[axis1])/(2*h)
    near(slope('d','d'),r.Ld,1e-6)
    near(slope('q','q'),r.LqIncremental,1e-6)
    near(slope('d','q'),r.Ldq,1e-6)
    near(slope('q','d'),r.Ldq,1e-6)
  }
  const g=n.g
  const hot=F.solvePolar({g,...S.slotLimits(g),br:B.validate(B.example,100).br,muR:c.muR,bh:B.example.bh})
  assert.ok(hot.ok)
  const hotter=calc({...nonlinear,circuit:hot},current)
  assert.ok(hotter.psiD<point.psiD)
  near(hotter.psiPM,zero.psiPM*hot.B1/c.B1)
  const input={...nonlinear,current}
  const before=JSON.stringify(input)
  assert.deepEqual({...browser.MMPMLoaded.solve(input)},L.solve(input))
  assert.equal(JSON.stringify(input),before)
  for(const current of [-1,'2',NaN,Infinity,undefined])denied({...input,current},'current')
  denied({...input,current:1e7},'curve')
  for(const bh of [null,[],[[0,0],[.1,100]],[[0,0],[1,100],[.9,130]],[[0,0],[1,Infinity]],
    B.example.bh.map(([b,h])=>[b,2*h])]){
    denied({...input,x:{...input.x,material:{bh}}},'curve')
  }
  denied({...input,a:{...n,control:'other'}},'winding')
  denied({...input,a:{...n,g:{...g,structure:'flat'}}},'geometry')
}
console.log('Loaded polar model passed linear and no-load limits, torque, B-H response, reciprocity, thermal correction, field limits and browser tests')
