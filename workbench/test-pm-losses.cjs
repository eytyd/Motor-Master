// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const L=require('./pm-losses.js')
const section=require('./pm-section.js')
const slots=require('./slot-geometry.js')
const material=require('./pm-materials.js')
const D=require('./pm-design.js')
const near=(a,b,tol=1e-10)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b)
const invalid=(out,key)=>{
  assert.equal(out.ok,false)
  assert.ok(out.errors.includes(key),key+' missing from '+JSON.stringify(out.errors))
  assert.equal(out.total,undefined)
}
const copy=v=>JSON.parse(JSON.stringify(v))
const settings=L.example
const normalized=L.clean({...settings,otherLoss:92})
assert.deepEqual(Object.keys(normalized),['source',...L.fields.map(([key])=>key)])
assert.deepEqual(L.validate(normalized),{ok:true,errors:[],settings})
assert.equal(L.clean(null).kh,'')
assert.equal(L.clean({kh:0}).kh,'0')
assert.equal(L.clean({ke:' 1.3e-2 '}).ke,'1.3e-2')
assert.equal(L.validate({...settings,ke:'1.3e-2'}).settings.ke,.013)
for(const [key,zh,en,unit,lo,hi] of L.fields){
  assert.ok(zh&&en&&typeof unit==='string'&&lo<hi)
  for(const value of [lo,hi])assert.equal(L.validate({...settings,[key]:value}).ok,true)
  for(const value of [undefined,null,'',' ','0x1','1,5','2 W','3.e9999','1e-900',[1],{},false,NaN,Infinity,lo-1,hi+1]){
    invalid(L.validate({...settings,[key]:value}),key)
  }
}
for(const source of ['',null,{},'  ','x'.repeat(501),'abc\0'])invalid(L.validate({...settings,source}),'source')

// Compare the analytical mouth correction against independently integrated strips.
// The slot-body area comes from the bare winding geometry, including wedge space.
function checkMass(g,out){
  const R=g.bore/2,outer=g.rotor==='outer'
  const body=slots.geometry({shape:g.slotShape,top:g.slotWidth,bottom:g.slotBottom,height:g.slotDepth-.8})
  assert.ok(body.ok)
  const steps=2000,dx=g.opening/steps
  let mouth=0
  for(let i=0;i<steps;i++){
    const u=dx*(i+.5)-g.opening/2
    const circle=Math.sqrt(R*R-u*u)
    mouth+=dx*(outer?circle-(R-.8):R+.8-circle)
  }
  const inner=outer?R-g.slotDepth-g.yoke:R
  const limit=outer?R:g.od/2
  const gross=Math.PI*(limit**2-inner**2)
  const steelVolume=(gross-g.Q*(mouth+body.gross))*g.stack
  const kg=steelVolume*1e-9*.95*settings.density
  near(out.toothMass+out.yokeMass,kg,1e-9)
  const slotBase=g.slotShape==='u'?R+g.slotDepth:Math.hypot(R+g.slotDepth,g.slotBottom/2)
  const continuousYoke=outer?Math.PI*((R-g.slotDepth)**2-inner**2):
    Math.PI*(limit**2-slotBase**2)
  near(out.yokeMass,continuousYoke*g.stack*1e-9*.95*settings.density)
}
let point
for(const fieldModel of ['polar','classic'])for(const preset of ['servo','air'])for(const bh of [false,true])for(const slotShape of ['rect','trap','u']){
  const data={...D.presets[preset],fieldModel,slotShape,wedge:.1}
  if(preset==='air')data.watts=200
  if(bh)Object.assign(data,{magneticModel:'bh',material:material.example,magnetTemp:60})
  const o=D.generate(data),a=o.candidates[0]
  assert.ok(a,JSON.stringify([o.errors,o.rejected]))
  const {g,toothB,yokeB}=a,{rpm}=o.x,hz=a.result.hz
  const args={settings,g,toothB,yokeB,statorB:a.circuit?.statorB,hz,rpm}
  const snapshot=copy(args)
  const out=L.solve(args)
  assert.ok(out.ok,JSON.stringify(out.errors))
  assert.deepEqual(copy(args),snapshot)
  assert.deepEqual(L.solve({...args,settings:normalized}),out)
  checkMass(g,out)
  const {usefulY}=section.slotLimits(g)
  const Dgap=g.bore+(g.rotor==='outer'?g.gap:-g.gap)
  const by=fieldModel==='polar'?a.circuit.statorB:a.Bg*Math.PI*Dgap*g.arc/(2*g.poles*usefulY*.95)
  near(out.statorB,by)
  if(bh&&fieldModel==='classic')near(L.solve({...args,statorB:undefined}).statorB,by)
  const {toothMass:mt,yokeMass:my}=out
  near(out.hysteresis,(mt*toothB**1.6+my*by**1.6)*.8*(hz/50))
  near(out.eddy,(mt*toothB**2+my*by**2)*.2*(hz/50)**2)
  near(out.friction,rpm/60*2*Math.PI*.003)
  near(out.windage,rpm**3*.6/(3000**3))
  near(out.iron,out.hysteresis+out.eddy)
  near(out.mechanical,out.friction+out.windage)
  near(out.total,out.iron+out.mechanical)
  assert.equal(out.source,settings.source)
  const doubled=L.solve({...args,hz:hz*2,rpm:rpm*2})
  for(const [key,factor] of Object.entries({hysteresis:2,eddy:4,friction:2,windage:8,toothMass:1,yokeMass:1}))
    near(doubled[key],factor*out[key])
  const longer=L.solve({...args,g:{...g,stack:2*g.stack}})
  near(longer.iron,2*out.iron)
  near(longer.mechanical,out.mechanical)
  assert.deepEqual(L.solve({...args,g:{...g,wedge:0}}),out)
  assert.deepEqual(L.solve({...args,otherLoss:56,settings:{...settings,otherLoss:56}}),out)
  near(L.solve({...args,hz:0,rpm:0}).total,0)
  near(L.solve({...args,statorB:0,toothB:0}).iron,0)
  const uniform=L.solve({...args,g:{...g,poles:2},statorB:1,toothB:1,hz:50,rpm:3000,
    settings:{source:'Rig A',density:settings.density,kh:1.2,ke:.44,alpha:1.9,frictionTorque:0,windageRef:0}})
  assert.equal(uniform.source,'Rig A')
  near(uniform.total,(mt+my)*1.64)
  if(preset==='servo'&&slotShape==='rect'&&!bh)point=args
}
// Only the stator field is needed when known. Thin rotor back iron must not
// force the higher rotor flux density into the stator loss model.
const thin={...point,g:{...point.g,back:section.slotLimits(point.g).usefulY*.5},yokeB:1.8}
near(L.solve(thin).statorB,.9)
near(L.solve({...thin,statorB:.87}).statorB,.87)
for(const opening of [0,.000001,point.g.opening*1.5]){
  const g={...point.g,opening}
  checkMass(g,L.solve({...point,g}))
}
for(const patch of [{structure:'flat'},{structure:'vee'},{Q:2},{poles:7},{stack:0},{back:0},{slotWidth:NaN},{opening:100}]){
  invalid(L.solve({...point,g:{...point.g,...patch}}),'geometry')
}
for(const patch of [{toothB:NaN},{yokeB:-1},{statorB:Infinity},{toothB:null},{yokeB:undefined}])
  invalid(L.solve({...point,...patch}),'flux')
for(const patch of [{rpm:-1},{hz:0},{rpm:undefined},{hz:NaN},{rpm:Infinity},{hz:point.hz*1.01}])
  invalid(L.solve({...point,...patch}),'speed')
invalid(L.solve({...point,settings:null}),'source')
invalid(L.solve({...point,settings:{...settings,ke:''}}),'ke')
invalid(L.solve({...point,toothB:1e305}),'range')
// Re-run each winding at both bus endpoints and with the other drive mode.
// Component loss and the user's separate allowance each enter the balance once.
for(const preset of ['servo','air']){
  const d=D.presets[preset]
  const data={...d,control:'auto',busMin:d.bus*.95,watts:d.watts*.65,otherLoss:3.5,losses:normalized}
  const out=D.generate(data)
  assert.ok(out.candidates.length)
  for(const a of out.candidates){
    const added=a.losses.total
    assert.ok(added>0)
    for(const p of [a.result,a.nominal,a.alternate.result]){
      near(p.converted,data.watts+(p===a.alternate.result?a.alternate.losses.total:added)+data.otherLoss)
      near(p.motorPower,p.converted+p.copper)
      near(p.busPower,p.motorPower+p.driveLoss)
    }
    const fixed=D.clean({...data,...D.freeze(a)})
    const saved=D.generate(copy(fixed))
    assert.equal(saved.candidates.length,1)
    assert.deepEqual(saved.candidates[0].losses,a.losses)
    const manual=D.generate({...fixed,losses:null,otherLoss:added+data.otherLoss})
    assert.equal(manual.candidates.length,1)
    near(manual.candidates[0].result.busPower,a.result.busPower)
  }
  const broken=D.generate({...data,losses:{...settings,kh:''}})
  assert.ok(broken.errors.length)
  assert.equal(broken.candidates.length,0)
}
const browser={}
for(const file of ['./pm-section.js','./pm-losses.js']){
  vm.runInNewContext(fs.readFileSync(require.resolve(file),'utf8'),browser)
}
assert.deepEqual(copy(browser.MMPMLosses.solve(point)),L.solve(point))
console.log('SPM losses passed for both rotors, three slots, two magnetic modes, steel mass, scaling, drag, validation and browser API')
