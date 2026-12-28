// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const drive=require('./pm-drive.js')
const {solve}=drive
const near=(value,target,tolerance=1e-11*Math.max(1,Math.abs(target)))=>{
  assert.ok(Number.isFinite(value)&&Math.abs(value-target)<=tolerance,value+' vs '+target)
}
const base=Object.freeze({control:'foc',rpm:3000,watts:1000,bus:48,poles:10,
  phaseLimit:25,resistance:0.045,ke:8,inductance:0.00012,util:0.9,otherLoss:0,driveEff:1})
const six=Object.freeze({...base,control:'six',inductance:undefined,ke:10,util:1,busLimit:25})
const sandbox={}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-drive.js'),'utf8'),sandbox)
assert.equal(globalThis.MMPMDrive,drive)
for(const point of [base,six])
  assert.equal(JSON.stringify(sandbox.MMPMDrive.solve(point)),JSON.stringify(solve(point)))

// Planning example 4.2. Only the reference table below is rounded.
function turns(n,bus=48){
  const k=n/10
  return solve({...base,bus,ke:8*k,resistance:0.045*k,inductance:0.00012*k*k})
}
for(const [n,current,voltage,margin,copper,violation] of [
  [8,30.07,21.99,8.56,97.66,'相电流超限'],
  [9,26.73,24.52,6.03,86.81,'相电流超限'],
  [10,24.06,27.04,3.51,78.13],
  [11,21.87,29.57,0.98,71.02],
  [12,20.05,32.09,-1.54,65.10,'驱动电压超限']
]){
  const r=turns(n)
  assert.deepEqual(r.errors,[])
  assert.deepEqual(r.violations,violation?[violation]:[])
  assert.equal(r.ok,!violation)
  for(const [id,v] of Object.entries({current,voltage,margin,copper}))near(r[id],v,0.00500001)
  near(r.hz,250)
  near(r.torque,10/Math.PI)
  near(r.peak,r.current*Math.SQRT2)
  near(r.available,48*0.9/Math.SQRT2)
  near(r.busCurrent,(1000+r.copper)/48)
}
assert.deepEqual([8,9,10,11,12].filter(n=>turns(n,44).ok),[10])
near(turns(10,44).margin,0.96,0.005)
near(turns(11,44).margin,-1.56,0.005)

// Independent peak-phase dq calculation, id=0. Include shaft-side and
// inverter losses once each. Sweep speed, pole pairs and phase resistance.
for(const rpm of [500,1500,9000])for(const p of [1,4,7])for(const resistance of [0,0.065]){
  const x={...base,rpm,poles:2*p,resistance,phaseLimit:null,otherLoss:48,driveEff:0.93}
  const r=solve(x),omega=rpm*Math.PI/30,we=p*omega
  const psi=x.ke*Math.sqrt(2/3)/(p*1000*Math.PI/30)
  const iq=(x.watts+x.otherLoss)/(omega*1.5*p*psi)
  const ud=-we*x.inductance*iq,uq=resistance*iq+we*psi
  near(r.electromagneticTorque,1.5*p*psi*iq)
  near(r.peak,iq)
  near(r.voltage,Math.sqrt(1.5)*Math.hypot(ud,uq))
  near(r.motorPower,1.5*uq*iq)
  near(r.busPower,r.motorPower/x.driveEff)
  near(r.busPower,x.watts+x.otherLoss+r.copper+r.driveLoss)
  near(r.efficiency,x.watts/r.motorPower)
  near(r.systemEfficiency,r.efficiency*x.driveEff)
}

// Planning example 4.3. Two phases carry the flat current at each instant,
// while any one phase is active for four of the six sectors.
const b=solve(six)
assert.deepEqual(b.errors,[])
assert.deepEqual(b.violations,['相电流超限'])
assert.equal(b.ok,false)
near(b.emf,30)
near(b.peak,100/3)
near(b.current,Math.sqrt(4*(100/3)**2/6))
near(b.copper,100)
near(b.voltage,33)
near(b.available,48)
near(b.margin,15)
near(b.duty,0.6875)
near(b.busCurrent,1100/48)
near(b.busCurrent,b.peak*b.duty)
near(b.commutationHz,1500)
const loaded=solve({...six,phaseLimit:32,driveEff:0.9,otherLoss:20,util:0.8})
assert.deepEqual(loaded.violations,['母线电流超限'])
near(loaded.peak,34)
near(loaded.motorPower,loaded.peak*loaded.voltage)
near(loaded.copper,3*loaded.current**2*six.resistance)
near(loaded.busCurrent,loaded.peak*loaded.duty/0.9)
near(loaded.available,38.4)
near(loaded.systemEfficiency,1000/(48*loaded.busCurrent))

// Limits use unrounded values. A zero limit is explicit, an empty limit is open.
for(const point of [base,six]){
  const r=solve(point)
  const at={...point,phaseLimit:r.current,busLimit:r.busCurrent,hzLimit:r.hz,
    util:r.voltage/point.bus*(point.control==='six'?1:Math.SQRT2)}
  assert.ok(solve(at).ok)
  assert.ok(solve({...point,phaseLimit:null,busLimit:undefined,hzLimit:''}).ok)
  const over=solve({...at,phaseLimit:r.current-1e-7,busLimit:r.busCurrent-1e-7,
    hzLimit:r.hz-1e-7,util:at.util-1e-7})
  assert.deepEqual(over.violations,['相电流超限','母线电流超限','基波频率超限','驱动电压超限'])
  assert.equal(solve({...point,phaseLimit:0,busLimit:0,hzLimit:0}).violations.length,3)
}
assert.deepEqual(solve({...base,poles:14,hzLimit:300}).violations,['基波频率超限'])
const underestimated=solve({...base,phaseLimit:24.05626})
assert.deepEqual(underestimated.violations,['相电流超限'])

for(const inductance of [null,undefined,'']){
  const partial=solve({...base,inductance})
  assert.equal(partial.ok,false)
  assert.match(partial.errors.join(''),/交轴电感/)
  assert.equal(partial.voltage,null)
  assert.equal(partial.margin,null)
  near(partial.emf,24)
  near(partial.copper,78.125)
  near(partial.current,solve(base).current)
  near(partial.voltageFloor,25.875)
  assert.deepEqual(solve({...base,inductance,bus:32}).violations,['驱动电压超限'])
}
near(solve({...base,inductance:0}).voltage,25.875)
for(const x of [null,undefined,[],{},false,'foc',...[
  {control:'other'},{poles:3},{poles:0},{poles:8.5},{poles:2**54},
  {rpm:0},{rpm:'3000'},{watts:0},{watts:-1},{bus:0},{bus:Infinity},{ke:0},
  {resistance:-1},{resistance:null},{inductance:-1},{inductance:NaN},
  {util:0},{util:1.1},{driveEff:0},{driveEff:95},{otherLoss:-1},{otherLoss:null},
  {phaseLimit:false},{busLimit:NaN},{hzLimit:-2},{rpm:Number.MIN_VALUE},
  {ke:Number.MAX_VALUE},{watts:Number.MAX_VALUE}
].map(changes=>({...base,...changes}))]){
  const r=solve(x)
  assert.equal(r.ok,false)
  assert.ok(r.errors.length)
  assert.deepEqual(r.violations,[])
  assert.equal(r.voltage,undefined)
}
console.log('永磁驱动工作点通过正弦 dq、六步电流、功率平衡、缺项与超限校核。')
