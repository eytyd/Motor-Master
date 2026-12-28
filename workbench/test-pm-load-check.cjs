// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const D=require('./pm-design.js')
const C=require('./pm-load-check.js')
const L=require('./pm-losses.js')
const mat=require('./pm-materials.js')
const copy=v=>JSON.parse(JSON.stringify(v))
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),a+' vs '+b)
function first(d){
  const o=D.generate(d)
  assert.deepEqual(o.errors,[])
  assert.ok(o.candidates.length,JSON.stringify(o.rejected))
  return {x:o.x,a:o.candidates[0]}
}
function change(v,i,patch){
  const w=copy(v)
  Object.assign(w.record.points[i],patch)
  return w
}
const calc=(v,i,patch)=>C.evaluate(change(v,i,patch)).points[i]
const row=(p,key)=>p.rows.find(t=>t.key===key)

for(const id of ['servo','air'])for(const bh of [false,true])for(const split of [false,true]){
  const d={...D.presets[id],fieldModel:'polar',slotShape:id==='servo'?'u':'trap',wedge:.12,otherLoss:2,
    ...(split?{losses:copy(L.example)}:{}),
    ...(bh?{magneticModel:'bh',material:copy(mat.example),magnetTemp:20}:{})}
  const {a,x}=first(d),inputs=copy(d),candidate=copy(a)
  const v=C.bind(d,a),blank=C.evaluate(v)
  assert.ok(C.matches(v,x,a))
  assert.equal(blank.points.length,3)
  assert.equal(blank.complete,false)
  assert.equal(blank.counted,0)
  assert.equal(blank.maxError,null)
  assert.ok(blank.errors.includes('source'))
  // Predictions are available without supplying any measured data.
  const full=blank.points[2]
  near(full.result.busPower,a.result.busPower)
  near(full.result.motorPower,a.result.motorPower)
  near(full.result.current,a.result.current)
  near(full.result.copper,3*a.result.current**2*a.resistance)
  near(full.result.converted,x.watts+2+(split?a.losses.total:0))
  near(full.result.motorPower,full.result.converted+full.result.copper)
  near(full.result.busPower*x.driveEff/100,full.result.motorPower)
  if(split){
    for(const k of ['iron','mechanical','friction','windage','hysteresis','eddy','total'])near(full.losses[k],a.losses[k])
    near(blank.points[0].losses.friction,full.losses.friction/2)
    near(blank.points[0].losses.windage,full.losses.windage/8)
    near(blank.points[0].losses.hysteresis,full.losses.hysteresis/2)
    near(blank.points[0].losses.eddy,full.losses.eddy/4)
  }else assert.equal(full.losses,null)
  v.record.name='Lab #2'
  v.record.source='simulation'
  v.record.tol='0'
  for(const p of blank.points){
    const sample=v.record.points[p.index]
    sample.port=p.index===1?'motor':'dc'
    sample.power=String(sample.port==='dc'?p.result.busPower:p.result.motorPower)
    sample.current=String(p.result.current)
    if(split){
      sample.iron=String(p.losses.iron)
      sample.mechanical=String(p.losses.mechanical)
    }
  }
  const exact=C.evaluate(v)
  assert.ok(exact.complete&&exact.within)
  assert.equal(exact.counted,3)
  assert.equal(exact.passed,3)
  near(exact.maxError,0)
  for(const p of exact.points){
    assert.equal(p.rows.length,split?4:2)
    for(const r of p.rows){near(r.pred,r.obs);near(r.delta,0);assert.equal(r.within,true)}
  }
  const bench=copy(v)
  Object.assign(bench.record,{source:'bench',tol:'5'})
  const high=change(bench,0,{current:blank.points[0].result.current/1.1})
  const diff=C.evaluate(high)
  assert.ok(diff.complete&&!diff.within)
  assert.equal(diff.passed,2)
  near(diff.maxError,10)
  near(row(diff.points[0],'current').delta,10)
  near(diff.points[0].result.current,blank.points[0].result.current)
  near(diff.points[0].result.busPower,blank.points[0].result.busPower)
  high.record.tol='10'
  assert.ok(C.evaluate(high).within)
  near(row(calc(v,1,{port:'dc'}),'power').delta,(1/(x.driveEff/100)-1)*100)
  const obs=calc(v,0,{iron:0,mechanical:0})
  assert.equal(row(obs,'iron').delta,null)
  assert.equal(row(obs,'iron').within,split?false:null)
  if(!split)assert.equal(row(obs,'iron').pred,null)

  // Cross-check the same locked build in the independent design flow.
  const p=v.record.points[1],test=calc(v,1,{coilTemp:60,magTemp:80})
  const recalc=first({...v.data,demand:'torque',rpm:p.rpm,torque:p.torque,bus:p.bus,temp:60,magnetTemp:80})
  assert.deepEqual(recalc.a.g,a.g)
  near(test.ke,recalc.a.ke)
  near(test.result.current,recalc.a.result.current)
  near(test.result.busPower,recalc.a.result.busPower)
  near(test.resistance,a.R20*(1+.00393*40))
  if(split)near(test.losses.total,recalc.a.losses.total)
  if(bh)assert.ok(test.ke<a.ke)
  else near(test.ke,a.ke)
  const demo=C.example(x,a),sample=C.evaluate(demo)
  assert.ok(sample.synthetic&&sample.complete&&sample.within)
  demo.record.source='bench'
  assert.equal(C.clean(demo).record.source,'demo')
  assert.deepEqual(C.clean(copy(v)),v)
  assert.deepEqual(C.evaluate(C.clean(copy(v))),exact)
  assert.deepEqual(copy(d),inputs)
  assert.deepEqual(copy(a),candidate)
  const revised=first({...v.data,otherLoss:3,...(split?{losses:{...L.example,kh:L.example.kh*.8}}:{})})
  const updated=C.refresh(v,revised.x,revised.a)
  assert.ok(updated)
  assert.deepEqual(updated.record,v.record)
  assert.notEqual(updated.data.otherLoss,v.data.otherLoss)
  near(C.evaluate(v,revised.x,revised.a).points[2].result.busPower,revised.a.result.busPower)
  near(C.evaluate(updated).points[2].result.busPower,revised.a.result.busPower)
  near(C.evaluate(v).points[2].result.busPower,a.result.busPower)
  const stale=first(id==='servo'?D.presets.air:D.presets.servo)
  assert.equal(C.matches(v,stale.x,stale.a),false)
  assert.equal(C.refresh(v,stale.x,stale.a),null)
  assert.ok(C.evaluate(v,stale.x,stale.a).mismatch)
}

// This overload exercises the 0.9 current-density limit. Local saturation may run out of B-H data first.
const d={...D.presets.servo,saturationModel:'shared',magneticModel:'bh',material:mat.example,losses:L.example}
const {a,x}=first(d)
const v=C.example(d,a)
for(const [key,value] of Object.entries({rpm:'1e-999',bus:'0.02',torque:'-1',power:'25 W',current:'1,2',port:'phase',coilTemp:'',magTemp:260,iron:-1,mechanical:'NaN'})){
  const o=C.evaluate(change(v,0,{[key]:value}))
  assert.ok(o.points[0].errors.includes(key),key)
  assert.ok(o.points[0].excluded)
  assert.equal(o.counted,2)
  assert.equal(o.excluded,1)
  assert.equal(o.complete,false)
  assert.equal(o.within,null)
}
assert.ok(calc(v,0,{power:1}).errors.includes('balance'))
assert.ok(calc(v,0,{iron:1000}).errors.includes('balance'))
assert.ok(calc(v,0,{bus:.5}).violations.includes('voltage'))
assert.ok(calc(v,0,{current:3000}).violations.includes('density'))
assert.ok(calc(v,0,{torque:50}).violations.includes('density'))
const repeated=calc(v,1,{...v.record.points[0],torque:Number(v.record.points[0].torque).toFixed(13),port:'motor'})
assert.deepEqual(repeated.errors,['duplicate'])
assert.ok(repeated.excluded)
const limited=copy(v)
Object.assign(limited.data,{hzLimit:String(a.result.hz+1),speedLimit:String(x.rpm+1),
  phaseLimit:String(a.result.current*1.1),busLimit:String(a.result.busCurrent*1.1)})
const overspeed=calc(limited,0,{rpm:2*x.rpm})
assert.ok(overspeed.violations.includes('frequency')&&overspeed.violations.includes('speed'))
assert.ok(calc(limited,0,{current:2*a.result.current}).violations.includes('phase'))
assert.ok(calc(limited,0,{power:2*a.result.busPower}).violations.includes('bus'))
assert.ok(!calc(limited,0,{power:2*a.result.busPower,port:'motor'}).violations.includes('bus'))
const high=C.evaluate(change(limited,0,{current:2*a.result.current}))
assert.ok(high.points[0].excluded&&high.maxError<5)
assert.equal(high.within,null)
const badCurve=copy(v)
badCurve.data.material.bh=[[0,0],[.1,1]]
assert.ok(C.evaluate(badCurve).invalid)
const badLoss=copy(v)
delete badLoss.data.losses.alpha
assert.ok(C.evaluate(badLoss).invalid)
assert.ok(C.evaluate({...v,method:'other'}).invalid)
const missing=copy(v)
delete missing.data.rotorBack
assert.ok(C.evaluate(C.clean(missing)).invalid)
assert.equal(C.baseline(null),null)
assert.equal(C.clean({}),null)
assert.throws(()=>C.bind(D.presets.vee,first(D.presets.vee).a))
const overflow=copy(v)
overflow.record.points=Array.from({length:C.maxPoints+1},()=>v.record.points[0])
const capped=C.clean(overflow)
assert.equal(capped.record.points.length,C.maxPoints)
assert.ok(C.evaluate(capped).errors.includes('points'))
const one=copy(v)
one.record.points.length=1
assert.ok(C.evaluate(one).errors.includes('points'))
const noTol=copy(v)
noTol.record.tol=101
const result=C.evaluate(noTol)
assert.ok(result.errors.includes('tol')&&result.within===null&&result.points.every(p=>p.within===null))
assert.ok(C.evaluate({...v,record:{...v.record,name:'  '}}).errors.includes('source'))
assert.ok(C.evaluate({...v,record:{...v.record,source:'unknown',synthetic:false}}).errors.includes('source'))
const context={}
vm.createContext(context)
for(const file of ['winding-layout','wire-sizes','slot-geometry','pm-section','pm-drive','pm-materials','pm-magnetic','pm-inductance','pm-losses','pm-network','pm-spatial-spectrum','pm-spatial','pm-loaded','pm-operating','pm-loss-path','pm-dq','motor-platform','pm-ipm','pm-topologies','pm-design','pm-validation','pm-load-check'])
  vm.runInContext(fs.readFileSync(require.resolve('./'+file+'.js'),'utf8'),context)
assert.ok(context.MMPMLoadCheck.evaluate(copy(v)).within)
console.log('Multi-point load checks passed: SPM inner/outer, both drives, reference binding, thermal and loss models, meters, exclusions, observation integrity and offline loading.')
