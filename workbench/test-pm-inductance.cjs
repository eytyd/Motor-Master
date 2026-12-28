// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const W=require('./winding-layout.js'),I=require('./pm-inductance.js')
const browser={}
for(const name of ['winding-layout','pm-inductance']){
  vm.runInNewContext(fs.readFileSync(require.resolve('./'+name+'.js'),'utf8'),browser)
}
const pi=Math.PI,mu0=4e-7*pi
function near(actual,expected,tol=1e-10){
  assert.ok(Math.abs(actual-expected)<=tol*Math.max(Math.abs(expected),1e-18),
    actual+' expected '+expected)
}
function sample(Q,poles,pitch,extra={}){
  const g={Q,poles,rotor:'inner',structure:'spm',gap:.6,bore:76,magnet:3,
    slotShape:'rect',slotWidth:4.2,slotDepth:12.4,wedge:.3,opening:1.65,stack:56,...extra}
  const w=W.solve({Q,POLES:poles,PITCH:pitch})
  assert.ok(w.ok)
  return Object.freeze({g:Object.freeze(g),kw:w.kw,series:Q/3*4,pitch,muR:1.05,carter:1.12,mlt:160})
}
function solve(x){
  const r=I.solve(x)
  assert.ok(r.ok,r.error)
  assert.deepEqual({...browser.MMPMInductance.solve(x)},r)
  near(r.total,r.main+r.slot+r.differential+r.end)
  near(r.slot,r.slotBody+r.slotOpening+r.slotWedge)
  for(const k of ['main','slot','slotBody','end','differential','total'])assert.ok(r[k]>0,k)
  return r
}
function invalid(x){
  const r=I.solve(x)
  assert.equal(r.ok,false)
  assert.ok(['geometry','winding','range'].includes(r.error))
  assert.equal(r.total,undefined)
  assert.deepEqual({...browser.MMPMInductance.solve(x)},r)
}

// Independent summation of positive AND negative running spatial waves.
// Mechanical orders include subharmonics of the working pole pair count.
function spectrum(x,r){
  const {Q,poles,stack,bore,opening,rotor,gap}=x.g
  const phases={A:0,B:2*pi/3,C:-2*pi/3}
  const slots=W.solve({Q,POLES:poles,PITCH:x.pitch}).slots.map(({top,bottom,slot})=>{
    const cur=letter=>phases[letter.toUpperCase()]+(letter===letter.toUpperCase()?0:pi)
    return {angle:2*pi*(slot-1)/Q,re:Math.cos(cur(top))+Math.cos(cur(bottom)),
      im:Math.sin(cur(top))+Math.sin(cur(bottom))}
  })
  const D=bore+(rotor==='outer'?gap:-gap)
  const k=mu0*stack*.001*pi*D/((gap+x.g.magnet/x.muR)*x.carter)*(3*x.series/Q)**2/3
  const a=Math.asin(opening/bore)
  let main=0,rest=0
  for(let m=-8000;m<=8000;m++){
    if(!m)continue
    let re=0,im=0
    for(const s of slots){
      const c=Math.cos(s.angle*m),v=Math.sin(s.angle*m)
      re+=s.re*c+s.im*v
      im+=s.im*c-s.re*v
    }
    const energy=k*(re*re+im*im)*(Math.sin(m*a)/(m*a)/(2*pi*m))**2
    if(Math.abs(m)===poles/2)main+=energy
    else rest+=energy
  }
  near(r.main,main)
  near(r.differential,rest,2e-7)
}

// Independent depth slices and layer current phasors. Includes a wedge
// protruding into the curved bottom in a shallow U slot.
function layers(x,r){
  const {g,series}=x,h=g.slotDepth-.8-g.wedge
  const {slotWidth:w,slotBottom:b,slotShape:shape,stack,Q}=g
  const width=t=>shape==='u'&&t<w/2?2*Math.sqrt(t*(w-t)):
    shape==='trap'?b+(w-b)*t/(g.slotDepth-.8):w
  const slices=100000,dy=h/slices
  let area=0
  for(let i=0;i<slices;i++)area+=dy*width((i+.5)*dy)
  let body=0,taken=0,wedge=0
  for(let i=0;i<slices;i++){
    const v=width((i+.5)*dy)
    const f=(taken+v*dy/2)/area
    const bottom=Math.min(2*f,1),top=Math.max(2*f-1,0)
    body+=(bottom*bottom+top*top+2*r.coupling*bottom*top)*dy/v
    taken+=v*dy
    wedge+=g.wedge/slices/width(h+(i+.5)*g.wedge/slices)
  }
  const factor=mu0*stack*.001*3*series**2/Q
  near(r.slotBody,factor*body,5e-7)
  near(r.slotWedge,factor*2*(1+r.coupling)*wedge,1e-7)
  // Integrate the equivalent end loop directly by the Neumann integral.
  const radius=(x.mlt-2*stack)/(2*pi),d=Math.exp(-.25)*Math.sqrt(area/(2*pi))
  let sum=0
  for(let i=0;i<1024;i++){
    const theta=2*pi*i/1024
    sum+=Math.cos(theta)/Math.hypot(2*radius*Math.sin(theta/2),d)
  }
  near(r.end,3*series**2/Q*mu0*radius**2*.001*pi*sum/1024,5e-7)
}
for(const x of [sample(18,16,1),sample(36,4,9),sample(24,4,5),sample(12,14,1,{rotor:'outer'})]){
  const r=solve(x),g=x.g
  spectrum(x,r)
  // Analytic limits for flat bottom, parallel slot walls and a nonmagnetic wedge.
  const k=mu0*g.stack*.001*12*x.series**2/g.Q
  near(r.slotBody,k*(5+3*r.coupling)/8*(g.slotDepth-.8-g.wedge)/(3*g.slotWidth))
  near(r.slotOpening,k*(1+r.coupling)/2*.8/g.opening)
  near(r.slotWedge,k*(1+r.coupling)/2*g.wedge/g.slotWidth)
  near(r.effectiveGap,(g.gap+g.magnet/x.muR)*x.carter)
  // Doubling parallel paths at fixed turns per coil halves series turns.
  const parallel=solve({...x,series:x.series/2})
  for(const part of ['main','differential','slot','end','total'])near(parallel[part]*4,r[part])
  const longer=solve({...x,g:{...g,stack:g.stack*2},mlt:x.mlt+2*g.stack})
  for(const part of ['main','differential','slot'])near(longer[part],2*r[part])
  near(longer.end,r.end)
  const gap=solve({...x,carter:1.3})
  assert.ok(gap.main<r.main&&gap.differential<r.differential)
  near(gap.slot,r.slot);near(gap.end,r.end)
}
const x=sample(18,16,1),r=solve(x)
near(r.coupling,5/6)
near(solve(sample(36,4,9)).coupling,1)
near(solve({...x,g:{...x.g,slotShape:'trap',slotBottom:x.g.slotWidth}}).total,r.total)
near(solve({...x,g:{...x.g,slotShape:'trap',slotBottom:x.g.slotWidth+1e-10}}).total,r.total)
for(const shape of [
  {slotShape:'u'},{slotShape:'u',slotDepth:3,wedge:1.4},
  {slotShape:'trap',slotBottom:2.1,rotor:'outer'},{slotShape:'trap',slotBottom:6.4},
  {slotShape:'trap',slotBottom:.2},{slotShape:'rect',wedge:0}
]){
  const z={...x,g:{...x.g,...shape}}
  layers(z,solve(z))
}
for(const patch of [{carter:0},{muR:0},{mlt:112},{series:1.25},{pitch:0},{kw:1.1},
  {kw:x.kw*.98},{series:0},{pitch:2.5},{carter:Infinity},{muR:NaN}])invalid({...x,...patch})
for(const patch of [{rotor:'auto'},{structure:'vee'},{slotShape:'u',slotDepth:1.5},
  {slotShape:'trap',slotBottom:0},{slotShape:'other'},{poles:15},{Q:13},{slotDepth:.8},
  {wedge:18},{stack:0},{gap:0},{opening:0},{opening:5},{bore:6},{magnet:NaN}])
  invalid({...x,g:{...x.g,...patch}})
for(const raw of [null,undefined,{},[],{g:null}])invalid(raw)
console.log('PM positive-sequence inductance passed: spatial spectrum, layer coupling, three slot profiles, parallel paths, end-loop integral, browser and input bounds')
