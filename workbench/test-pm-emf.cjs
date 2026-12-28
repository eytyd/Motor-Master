// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const v=require('./pm-magnetic'), S=require('./pm-section'), B=[[0,0],[.5,70],[1.2,180],[1.55,1200],[1.75,9000],[1.85,12000],[2.6,500000]]
const sample=(rotor='inner',slotShape='rect',w=5.3,opening=1.4,br=1.13,bh=B)=>{
const g={rotor,structure:'spm',Q:18,poles:16,bore:rotor==='inner'?67:86,od:rotor==='inner'?113:105,gap:.5,slotWidth:w,slotShape,slotDepth:11.5,slotBottom:slotShape==='trap'?w*.95:w,opening,magnet:3.2,back:4.1,arc:.8,yoke:5.2,shaft:12,hollow:0}
return {fieldModel:'loaded',emfModel:'slot',g,...S.slotLimits(g),br,muR:1.05,bh,magnetization:'parallel'}}

const env={}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-magnetic.js'),'utf8'),env)
function near(a,b,eps=5e-10){assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),a+' vs '+b)}
const smooth=x=>v.operating({...x,emfModel:'smooth'})
function result(x){
  const r=v.operating(x)
  assert.ok(r.ok,r.error)
  assert.deepEqual(JSON.parse(JSON.stringify(env.MMPMMagnetic.operating(x))),JSON.parse(JSON.stringify(r)))
  return r
}
const H=(bh,b)=>{
  const i=bh.findIndex(x=>x[0]>=b)
  assert.ok(i>0,'B out of range')
  const [b0,h0]=bh[i-1],[b1,h1]=bh[i]
  return h0+(h1-h0)*(b-b0)/(b1-b0)
}
// Reconstruct the scalar gap solution at a trial width using a linear
// annulus and the original, unmodified steel path. Bracket both unknowns
// independently of the production aperture solver.
function check(x){
  const r=result(x), base=smooth(x)
  assert.deepEqual(base,v.operating({...x,emfModel:undefined}))
  const {g,bh,usefulY}=x,{bore,poles,opening,slotWidth:w}=g
  const R=bore/2,s=g.rotor==='inner'?1:-1,rb=R-s*(g.gap+g.magnet)
  const lengthS=Math.PI*(R+s*(g.slotDepth+usefulY/2))/poles/1000
  const lengthR=Math.PI*(rb-s*g.back/2)/poles/1000
  const j=1.75+(1.85-1.75)/3-4*Math.PI*1e-3
  const strength=(b,F)=>Math.sqrt((F/.95)**2+(F*(w-b)/(.95*1.6))**2)
  function field(b){
    const u=smooth({...x,bh:null,g:{...g,opening:b}})
    assert.ok(u.ok)
    let lo=0,hi=Math.min(1,bh.at(-1)[0]/Math.max(u.toothB,u.yokeB))
    for(let n=0;n<43;n++){
      const t=(lo+hi)/2
      const tooth=base.toothPath.reduce((sum,[l,k])=>sum+l*H(bh,u.toothB*t*k),0)
      const mmf=tooth+lengthS*H(bh,u.statorB*t)+lengthR*H(bh,u.rotorB*t)
      if(mmf>(1-t)*u.sourceMMF)hi=t
      else lo=t
    }
    return u.B1*(lo+hi)/2
  }
  let lo=opening,hi=w
  for(let n=0;n<35;n++){
    const b=(lo+hi)/2
    if(strength(b,field(b))>j)lo=b
    else hi=b
  }
  near(r.slotLimit,j)
  near(r.slotDemand,strength(opening,base.B1))
  near(r.slotAperture,(lo+hi)/2)
  near(r.B1,field(r.slotAperture))
  near(r.slotRatio,r.B1/base.B1)
  assert.deepEqual(r.toothPath,base.toothPath)
  assert.equal(x.g.opening,1.4)
  assert.ok(r.slotAperture>=opening&&r.slotAperture<=w)
  if(w===2.9){
    assert.equal(r.slotIterations,0)
    assert.equal(r.slotRatio,1)
    for(const k of Object.keys(base))assert.deepEqual(r[k],base[k])
  }else{
    assert.ok(r.slotIterations>0&&r.slotIterations<=64)
    assert.ok(r.slotRatio<1&&r.carter>base.carter)
    near(r.slotResidual,0)
  }
}
for(const rotor of ['inner','outer'])for(const slotShape of ['rect','trap','u']){
  for(const width of [2.9,5.3])check(sample(rotor,slotShape,width))
}
const x=sample()
check({...x,magnetization:'radial'})
for(const bh of [null,[[0,0],[1.2,150],[2.5,9500]]]){
  const linear={...x,bh}, c=result(linear)
  assert.equal(c.slotLimit,null)
  assert.equal(c.slotRatio,1)
  assert.equal(c.B1,smooth(linear).B1)
}
const hot=result({...x,br:.94})
assert.ok(hot.slotAperture<result(x).slotAperture)
const open=result(sample('inner','rect',x.g.slotWidth,x.g.slotWidth))
assert.equal(open.slotRatio,1)
const low=result({...x,bh:[[0,0],[.55,10000],[2.7,22500]]})
assert.equal(low.slotAperture,x.g.slotWidth)
assert.ok(low.slotResidual>0)
const fixed=result({...x,fieldModel:'polar'})
assert.deepEqual(fixed,smooth({...x,fieldModel:'polar'}))
for(const bh of [[[0,0],[1,18000]],[[0,0],[1.2,6000],[1.4,4000]]])
  assert.equal(v.operating({...x,bh}).ok,false)
assert.equal(v.solvePolar({}).ok,false)
// Changing temperature re-solves the aperture and the associated
// main-path inductance, for both available inductance models.
const design=require('./pm-design'),material=require('./pm-materials').example
const V=require('./pm-validation'),C=require('./pm-load-check')
for(const inductanceModel of ['spectral','uniform']){
  const data={...design.presets.servo,emfModel:'slot',fieldModel:'loaded',magnetization:'parallel',
    inductanceModel,material,magneticModel:'bh',magnetTemp:20,
    od:95,bore:57.9,stack:62,slotDepth:15.37,slotWidth:5.35,opening:1.93,
    gap:.48,magnet:2.9,rotorBack:2.83,arc:78,poles:16,Q:18,
    branch:2,turns:4,strands:3,wire:1.5,pitch:1,fill:85}
  const cold=design.generate(data).candidates[0]
  const hot=design.generate({...data,magnetTemp:95}).candidates[0]
  const legacy=design.generate({...data,emfModel:undefined}).candidates[0]
  assert.ok(hot.circuit.slotAperture<cold.circuit.slotAperture)
  assert.equal(legacy.circuit.slotAperture,undefined)
  near(cold.ke/legacy.ke,cold.circuit.slotRatio)
  near(V.evaluate(V.bind(data,cold,{magTemp:95})).ke,hot.ke)
  const p={rpm:data.rpm,torque:cold.result.torque,bus:data.bus,magTemp:95,coilTemp:data.temp,port:'motor',
    power:hot.result.motorPower,current:hot.result.current,lq:hot.loaded.Lq*1e6}
  const q=C.evaluate(C.bind(data,cold,{source:'simulation',name:'hot',tol:5,points:[p]})).points[0]
  near(q.ke,hot.ke)
  near(q.loaded.Lq*1e6,hot.loaded.Lq*1e6)
  near(q.result.current,hot.result.current)
}
console.log('Slot permeance, independent nested brackets, temperature and B-H boundaries passed')
