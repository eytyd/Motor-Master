// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Independent check of harmonic fields. Run directly with Node, also offline.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const W=require('./winding-layout.js'),I=require('./pm-inductance.js')
const pi=Math.PI,mu0=4e-7*pi
const browser={}
for(const name of ['winding-layout','pm-inductance'])
  vm.runInNewContext(fs.readFileSync(require.resolve('./'+name+'.js'),'utf8'),browser)

function near(v,r,tol=1e-10){
  assert.ok(Number.isFinite(v)&&Math.abs(v-r)<=tol*Math.max(1e-15,Math.abs(r)),v+' vs '+r)
}
function sample(Q,poles,pitch,rotor,patch={}){
  const g={Q,poles,rotor,structure:'spm',bore:86,stack:48,gap:.62,magnet:3.15,
    slotShape:'rect',slotDepth:12.4,slotWidth:4,opening:1.38,wedge:.25,...patch}
  const layout=W.solve({Q,POLES:poles,PITCH:pitch,LAYERS:2})
  assert.ok(layout.ok)
  return {g,series:2*Q/3,kw:layout.kw,pitch,carter:1.036,muR:1.08,mlt:2*g.stack+36,model:'spectral'}
}

// Scalar potential in each nonconducting annulus is a superposition of
// r^n and r^-n. Follow the reflected radial wave back to the stator.
// Each round trip across a layer contributes (r_min/r_max)^(2 n).
function reference(x){
  const {g,series,muR,carter,pitch}=x
  const {Q,poles,bore,opening,slotWidth,stack,gap,magnet}=g
  const sign=g.rotor==='inner'?-1:1
  const rs=bore/2-sign*(carter-1)*(gap+magnet/muR)
  const rm=bore/2+sign*gap,rb=rm+sign*magnet
  const ratio=(a,b)=>Math.min(a,b)/Math.max(a,b)
  const gapRatio=ratio(rs,rm),magRatio=ratio(rm,rb)
  const reflection=(muR-1)/(muR+1)
  const half=Math.asin(slotWidth/bore)
  assert.ok(half>0&&opening<=slotWidth)
  const factor=mu0*(stack/1000)*3*series**2/Q*(2*pi/Q)
  // Use coil starts and returns for two real balanced current snapshots.
  // Summing the energies of these orthogonal snapshots and doubling
  // accounts for both travelling directions, including subharmonics.
  const current={A:[1,0],B:[-.5,Math.sqrt(.75)],C:[-.5,-Math.sqrt(.75)]}
  const coils=W.solve({Q,POLES:poles,PITCH:pitch,LAYERS:2}).coils
  let main=0,diff=0,first=0
  for(let n=1;n<=16384;n++){
    let ca=0,sa=0,cb=0,sb=0
    for(const coil of coils){
      const a=2*pi*((n*(coil.start-1))%Q)/Q,b=2*pi*((n*(coil.end-1))%Q)/Q
      const c=coil.sign*(Math.cos(a)-Math.cos(b)),s=coil.sign*(Math.sin(a)-Math.sin(b))
      const [i,j]=current[coil.phase]
      ca+=c*i;sa+=s*i;cb+=c*j;sb+=s*j
    }
    const energy=2*(ca**2+sa**2+cb**2+sb**2)*(Math.sin(n*half)/(2*pi*n*n*half))**2
    const magnetTrip=magRatio**(2*n)
    const reflected=gapRatio**(2*n)*(reflection+magnetTrip)/(1+reflection*magnetTrip)
    const inductance=factor*energy*n*(1+reflected)/(1-reflected)
    if(2*n===poles)main+=inductance
    else diff+=inductance
    if(n===8192)first=diff
  }
  near(first,diff,4e-5)
  return {main,diff,first}
}
function check(x){
  const result=I.solve(x)
  assert.ok(result.ok,result.error)
  for(const k of ['main','differential','slot','end','total'])assert.ok(result[k]>0&&Number.isFinite(result[k]))
  near(result.total,result.slot+result.main+result.differential+result.end)
  return result
}
function checkEnd(x,r,legacy){
  const {g,mlt,pitch,series}=x
  const radius=(mlt-2*g.stack)/(2*pi)
  const height=g.slotDepth-.8-g.wedge
  const coilsPerPhase=g.Q/3
  const solenoid=1.2*mu0*coilsPerPhase*(series/coilsPerPhase)**2*pi*radius**2/(1000*height)
  const w=pitch===1?Math.min(1,Math.max(0,2*height/radius-1)):0
  near(r.endWeight,w)
  near(r.end,w*solenoid+(1-w)*legacy.end)
}
const fields=['main','differential','slot','end','total']
for(const x of [
  sample(18,16,1,'outer'),
  sample(18,16,1,'inner'),
  sample(12,14,1,'inner',{slotShape:'trap',slotBottom:5.6}),
  sample(9,8,1,'outer',{slotShape:'u'}),
  sample(24,4,5,'outer',{slotShape:'trap',slotBottom:2.7}),
  sample(36,4,9,'inner'),
  sample(36,2,18,'outer'),
  sample(30,40,1,'inner',{slotWidth:3.2})
]){
  const {g}=x
  const legacy=check({...x,model:undefined})
  assert.deepEqual(legacy,check({...x,model:'uniform'}))
  const r=check(x),ref=reference(x)
  const client=browser.MMPMInductance.solve(x)
  assert.ok(client.ok)
  for(const field of fields)near(r[field],client[field])
  assert.ok(r.spectral&&r.orders>=8192)
  near(r.main,ref.main,1e-9)
  near(r.differential,ref.diff,4e-5)
  if(r.orders===8192)near(r.differential,ref.first,1e-9)
  for(const field of ['slotBody','slotOpening','slotWedge','slot'])near(r[field],legacy[field])
  checkEnd(x,r,legacy)
  const doubled=check({...x,series:x.series*2})
  for(const field of fields)near(doubled[field],4*r[field])
  const longer=check({...x,g:{...g,stack:2*g.stack},mlt:x.mlt+2*g.stack})
  for(const field of ['slot','main','differential'])near(longer[field],2*r[field])
  near(longer.end,r.end)
  // Translating an interface between two regions of identical permeability
  // leaves the field unchanged when both outer radii are fixed.
  const homogeneous=check({...x,muR:1})
  const shifted=check({...x,muR:1,g:{...g,gap:g.gap+.25,magnet:g.magnet-.25}})
  for(const field of fields)near(homogeneous[field],shifted[field],1e-8)
  // Holding Carter fixed decouples winding sheet width from throat leakage.
  const narrower=check({...x,g:{...g,opening:g.opening*.75}})
  near(narrower.main,r.main)
  near(narrower.differential,r.differential)
  near(narrower.slotOpening,r.slotOpening/.75)
  assert.ok(check({...x,carter:1.15}).main<r.main)
}
const basis=sample(18,16,1,'outer',{slotDepth:5.8,wedge:0})
for(const aspect of [.35,.5,.5001,.75,.9999,1,1.4]){
  const x={...basis,mlt:2*basis.g.stack+2*pi*5/aspect}
  checkEnd(x,check(x),check({...x,model:'uniform'}))
}
// Synthetic steel brackets a known polarization at 10 kA/m. Verify that
// only throat permeance changes, with no invented high-field extension.
const bh=[[0,0],[1.45+mu0*8000,8000],[1.75+mu0*12000,12000]]
const weak=check({...basis,bh,Bg:.5}),full=check({...basis,bh,Bg:1.15})
const incomplete=check({...basis,bh:bh.slice(0,2),Bg:1.15})
const plain=check(basis)
for(const invalid of [null,[],Array(2),[null,bh[2]],[bh[0],bh[2],bh[1]],
    [bh[0],bh[1],bh[1],bh[2]],[bh[0],[NaN,500],bh[2]],[bh[0],[1,Infinity]]]){
  assert.deepEqual(I.tipOpening(basis.g,invalid,1.15),{width:basis.g.opening})
  near(check({...basis,bh:invalid,Bg:1.15}).slotOpening,plain.slotOpening)
}
near(full.tipReference,1.6)
near(full.tipWidth,basis.g.slotWidth-2*.95*.8*1.6/1.15)
near(weak.tipWidth,basis.g.opening)
near(incomplete.total,plain.total)
near(full.uncorrectedOpening,plain.slotOpening)
near(full.slotOpening,plain.slotOpening*basis.g.opening/full.tipWidth)
for(const k of ['slotBody','slotWedge','end','main','differential'])near(full[k],weak[k])
assert.ok(full.total<weak.total)
near(check({...basis,bh,Bg:1.15,model:'uniform'}).total,check({...basis,model:'uniform'}).total)
for(const patch of [{model:'unknown'},{muR:0},{carter:Infinity},{series:0},{kw:.01},{pitch:0}])
  assert.equal(I.solve({...basis,...patch}).ok,false)
for(const patch of [{magnet:0},{slotWidth:0},{opening:0},{stack:0},{gap:0},
    {rotor:'inner',magnet:basis.g.bore},{slotWidth:basis.g.bore}])
  assert.equal(I.solve({...basis,g:{...basis.g,...patch}}).ok,false)
console.log('PM spectral inductance passed: reflected fields, signed coils, both rotor positions, winding scaling, end transitions, tooth tips and browser')
