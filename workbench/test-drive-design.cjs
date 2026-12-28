// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const D=require('./drive-design.js')
const base=require('./design-range.js')
const browser={}
for(const name of ['design','design-range','torque','limits','winding-parameters','winding-layout','winding-design','wire-sizes','slot-geometry','slot-fill','drive-design']){
  vm.runInNewContext(fs.readFileSync(require.resolve('./'+name+'.js'),'utf8'),browser)
}
const range=(lo,hi)=>({lo,hi})
const metric=(s,key)=>[...s.metrics,...s.plans.flatMap(p=>p.metrics)].find(r=>r.label===key)?.value
const example=(kind,changes={},topology)=>D.solve(kind,{...D.example(kind),...changes},topology)
const status=s=>s.plans[0]?.status
const ids=k=>D.fields(k).map(f=>f.id)
const all=['unknown','pmsm','im3','im1','syn','step','dc','bldc','axial','linear']
for(const k of all){
  const keys=ids(k)
  assert.ok(keys.length&&keys.length===new Set(keys).size,k)
  assert.ok(D.ranges(k).every(id=>keys.includes(id)))
  assert.ok(Object.keys(D.example(k)).every(id=>keys.includes(id)))
  const s=example(k)
  assert.deepEqual(s.issues,[],k)
  assert.notEqual(status(s),'违反')
  assert.equal(JSON.stringify(s),JSON.stringify(browser.MMDriveDesign.solve(k,D.example(k))))
  assert.deepEqual(D.solve(k,D.defaults(k)).plans,[])
  if(k!=='pmsm')assert.doesNotMatch(JSON.stringify(s),/减速器|D²L|径向磁通/)
  for(const id of D.ranges(k)){
    if(k==='pmsm')continue
    const raw={...D.example(k),[id]:range(null,1)}
    assert.ok(D.solve(k,raw).invalid[id],id)
    raw[id]=range(2,1)
    assert.ok(D.solve(k,raw).invalid[id],id)
    raw[id]=range(-1,1)
    assert.ok(D.solve(k,raw).invalid[id],id)
  }
}
for(const [TN,PN] of [[2,20*Math.PI],[range(2,3),range(20*Math.PI,30*Math.PI)]]){
  const {inferred,redundant,conflicts,...sizing}=example('pmsm',{TN})
  assert.deepEqual(sizing,base.solve({...D.example('pmsm'),TN}))
  assert.deepEqual(inferred,{PN})
  assert.deepEqual(redundant,[])
  assert.deepEqual(conflicts,[])
}
assert.ok(D.solve('bad',{}).issues.length)

// The motor-current calculation and the bus power budget must remain independent.
const bl=example('bldc')
assert.ok(!ids('bldc').some(id=>['F','FN','FMAX','UN','PFN'].includes(id)))
assert.equal(metric(bl,'负载轴连续功率'),'628.319')
assert.equal(metric(bl,'所需电机电流'),'20')
assert.equal(metric(bl,'估计母线电流'),'15.4')
assert.equal(metric(bl,'理想空载转速'),'4800')
assert.equal(status(example('bldc',{ILIM:16})),'有条件')
for(const changes of [{ILIM:15},{UDC:24},{KV:50},{IMAX:19},{NMAX:2800}]){
  assert.equal(status(example('bldc',changes)),'违反')
}
const bRange=example('bldc',{KT:range(0.05,0.1),KV:range(70,100),UDC:range(40,48)})
assert.equal(metric(bRange,'所需电机电流'),'20–40')
assert.equal(metric(bRange,'理想空载转速'),'2800–4800')
assert.ok(bRange.plans[0].checks.some(c=>c.status==='有条件'))
assert.equal(metric(example('bldc',{KT:undefined,IDC:10}),'所需电机电流'),undefined)
assert.equal(metric(example('bldc',{KV:undefined}),'理想空载转速'),undefined)
assert.equal(metric(example('bldc',{EDRIVE:undefined}),'估计母线电流'),undefined)
assert.equal(status(example('bldc',{NN:0,UDC:0})),'违反')
assert.ok(example('bldc',{PN:200}).issues.length)
assert.ok(example('bldc',{KT:0}).issues.length)
assert.deepEqual(bl,example('bldc',{FN:50,PFN:1,AX_SIG:-1,LN_FORCE:-1}))
assert.ok(example('bldc',{IL:50,POLES:3}).invalid.POLES)
assert.deepEqual(example('bldc',{IL:50}).metrics,bl.metrics)

// Reference voltages give independent ideal speeds and never substitute a
// speed, a DC power budget, or a current at the loaded operating point.
const brushless=x=>D.solve('bldc',x)
// Manufacturer limits can be the entire input, including when the supplier
// doesn't identify an electrical port, output shaft or measurement duration.
const caps={BV_MAX:25.2,BIMAX:40,BPMAX:850}
const capOnly=brushless(caps)
assert.deepEqual(capOnly.issues,[])
assert.deepEqual(capOnly.tips,[])
assert.equal(metric(capOnly,'最大电流'),'40')
assert.equal(metric(capOnly,'最大功率'),'850')
assert.equal(status(capOnly),'待核实')
assert.doesNotMatch(JSON.stringify(capOnly),/补齐|连续转矩|连续转速|估计母线电流|母线供电功率上限|负载轴连续功率/)
assert.equal(JSON.stringify(capOnly),JSON.stringify(browser.MMDriveDesign.solve('bldc',caps)))
assert.deepEqual(ids('bldc').slice(0,4),['KV','UDC','BV_RATED','BV_MAX'])
for(const kind of all.filter(kind=>kind!=='bldc')){
  assert.ok(!ids(kind).some(id=>browser.MMLimits.ids.includes(id)))
}
for(const key of ['BI_KIND','BP_KIND']){
  assert.equal(D.ranges('bldc').includes(key),false)
  assert.ok(brushless({[key]:'invalid'}).invalid[key])
  assert.ok(brushless({[key]:range(1,2)}).invalid[key])
  assert.deepEqual(brushless({...caps,[key]:''}),capOnly)
}
for(const key of ['BIMAX','BPMAX','BI_SEC','BP_SEC']){
  assert.ok(D.ranges('bldc').includes(key))
  assert.ok(brushless({[key]:0}).invalid[key])
  assert.ok(brushless({[key]:range(0,1)}).invalid[key])
}
const busCaps={...caps,BI_KIND:'bus',BP_KIND:'bus',BI_SEC:15,BP_SEC:15}
assert.equal(metric(brushless(busCaps),'直流输入功率上界'),'850')
assert.equal(metric(brushless(busCaps),'最高电压下的电流上界'),'33.7302')
assert.equal(metric(brushless({...busCaps,BI_SEC:range(10,15)}),'直流输入功率上界'),undefined)
assert.equal(metric(brushless({...busCaps,BP_SEC:5}),'电压与电流给出的功率上界'),'1008')
assert.doesNotMatch(JSON.stringify(brushless(busCaps)),/区间按输入边界/)
assert.equal(JSON.stringify(brushless(busCaps)),JSON.stringify(browser.MMDriveDesign.solve('bldc',busCaps)))

// Only calculated demands at matching ports are compared. No efficiency
// implies neither a DC input power nor a DC current, even if PN is known.
const demanding={...busCaps,UDC:20,PN:780}
assert.notEqual(status(brushless(demanding)),'违反')
const overload=brushless({...demanding,EDRIVE:80})
assert.equal(status(overload),'违反')
assert.ok(overload.plans[0].checks.some(c=>c.status==='违反'&&/母线电流/.test(c.text)))
assert.ok(overload.plans[0].checks.some(c=>c.status==='违反'&&/直流输入功率/.test(c.text)))
assert.equal(metric(overload,'母线供电功率上限'),undefined)
const noActualVoltage=brushless({...busCaps,PN:780,EDRIVE:80})
assert.ok(!noActualVoltage.plans[0].checks.some(c=>c.text.startsWith('母线电流')))
assert.ok(noActualVoltage.plans[0].checks.some(c=>c.status==='违反'&&/直流输入功率/.test(c.text)))
assert.equal(status(brushless({...caps,BP_KIND:'shaft',TN:3,NN:3000})),'违反')
assert.equal(status(brushless({...caps,BI_KIND:'motor',KT:0.1,TN:5})),'违反')
assert.notEqual(status(brushless({...caps,BI_KIND:'phase',KT:0.1,TN:5})),'违反')
assert.ok(brushless({...busCaps,UDC:20,PN:range(600,780),EDRIVE:80}).plans[0].checks
  .some(c=>c.status==='有条件'&&/可能超过/.test(c.text)))

// Torque limits have their own result card. No duplicated card metrics and
// no substitution of a no-load or mechanical limit speed for the shaft speed.
const torqueRows=s=>s.torque?.metrics||[]
const torqueMetric=(s,label)=>torqueRows(s).find(m=>m.label===label)?.value
const motor={BIMAX:40,BI_KIND:'motor'}
const fromKt=brushless({...motor,KT:0.1,KV:1000})
assert.equal(torqueMetric(fromKt,'最大电磁转矩'),'4')
assert.equal(torqueMetric(fromKt,'最大电磁转矩（Kv 估算）'),undefined)
assert.equal(metric(fromKt,'最大电磁转矩'),undefined)
assert.equal(metric(fromKt,'电磁转矩上界'),undefined)
const fromKv=brushless({...motor,KV:1000})
assert.ok(Math.abs(Number(torqueMetric(fromKv,'最大电磁转矩（Kv 估算）'))-40*30/(1000*Math.PI))<1e-5)
assert.deepEqual(fromKv.tips,[])
assert.equal(JSON.stringify(fromKv),JSON.stringify(browser.MMDriveDesign.solve('bldc',{...motor,KV:1000})))
for(const BI_KIND of ['phase','bus','']){
  const other=brushless({BI_KIND,BIMAX:40,KV:1000,KT:0.1})
  assert.equal(torqueMetric(other,'最大电磁转矩'),undefined)
  assert.equal(torqueMetric(other,'最大电磁转矩（Kv 估算）'),undefined)
}
const mechMax={BP_KIND:'shaft',BPMAX:1000}
const shaftAtSpeed=brushless({...mechMax,NN:3000})
assert.deepEqual(shaftAtSpeed.tips,[])
const containsTorque=(s,moment)=>torqueRows(s).some(r=>r.unit==='N·m'&&Math.abs(r.lo-moment)<1e-9&&Math.abs(r.hi-moment)<1e-9)
assert.ok(containsTorque(shaftAtSpeed,10/Math.PI))
assert.ok(containsTorque(brushless({...mechMax,TN:2,PN:200*Math.PI}),10/Math.PI))
assert.ok(containsTorque(brushless({BP_KIND:'bus',BPMAX:1000,EDRIVE:80,NN:3000}),8/Math.PI))
const peak={...motor,KT:0.1,BP_KIND:'bus',BPMAX:1200,BI_SEC:10,BP_SEC:10,NN:3000,EDRIVE:range(80,90)}
const combined=torqueRows(brushless(peak)).find(m=>m.key==='combined')
assert.ok(Math.abs(combined.lo-9.6/Math.PI)<1e-9&&Math.abs(combined.hi-10.8/Math.PI)<1e-9)
assert.ok(!torqueRows(brushless({...peak,BP_SEC:12})).some(m=>m.key==='combined'))
for(const extra of [{N0:3000},{NMAX:3000},{NN:0},{NN:range(0,3000)},{KV:100,BV_MAX:30}]){
  assert.ok(!torqueRows(brushless({...mechMax,...extra})).some(m=>m.unit==='N·m'))
}
// This failure is only detected by comparing shaft torque to the ideal
// power-limited torque, since there is no ETA for a DC power comparison.
const torqueOnlyFailure=brushless({BP_KIND:'bus',BPMAX:500,NN:3000,PN:200*Math.PI})
assert.equal(status(torqueOnlyFailure),'违反')
assert.ok(torqueOnlyFailure.torque.checks.some(c=>c.status==='违反'))
assert.ok(!torqueOnlyFailure.plans[0].checks.some(c=>c.status==='违反'))
const approximate=brushless({...motor,KV:1000,TN:2})
assert.ok(approximate.torque.checks.some(c=>c.status==='有条件'))
assert.notEqual(status(approximate),'违反')

for(const volts of ['UDC','BV_RATED','BV_MAX','U0']){
  const reference=brushless({[volts]:range(22.2,25.2),KV:1000})
  assert.deepEqual(reference.issues,[])
  assert.equal(reference.metrics.length,1)
  assert.match(reference.metrics[0].label,/理想空载转速/)
  assert.equal(reference.metrics[0].value,'22200–25200')
  assert.doesNotMatch(reference.tips.join(''),/填写.*转速/)
  assert.match(reference.plans[0].checks[0].text,/可选填机械限速/)
}
const refs=brushless({KV:100,UDC:42,BV_RATED:48,BV_MAX:54,U0:50,TN:2,KT:0.1})
assert.equal(metric(refs,'理想空载转速'),'4200')
assert.equal(metric(refs,'额定电压下理想空载转速'),'4800')
assert.equal(metric(refs,'最高电压下理想空载转速'),'5400')
assert.equal(metric(refs,'试验电压下理想空载转速'),'5000')
assert.equal(metric(refs,'所需电机电流'),'20')
assert.equal(metric(refs,'负载轴连续转速'),undefined)
assert.equal(metric(refs,'负载轴连续功率'),undefined)
assert.equal(metric(brushless({KV:100,BV_MAX:54,ILIM:20}),'母线供电功率上限'),undefined)
assert.equal(metric(brushless({KV:100,BV_MAX:54,TN:2,PN:200*Math.PI}),'负载轴连续转速'),'3000')
assert.equal(status(brushless({UDC:48,BV_MAX:42})),'违反')
assert.equal(status(brushless({BV_RATED:48,BV_MAX:42})),'违反')
assert.equal(status(brushless({U0:48,BV_MAX:42})),'违反')
assert.ok(brushless({U0:48,BV_MAX:range(42,50)}).plans[0].checks.some(c=>c.status==='有条件'))
assert.ok(brushless({KV:100,BV_MAX:48,NMAX:4200}).plans[0].checks.some(c=>c.status==='有条件'&&/机械限速/.test(c.text)))
assert.equal(status(brushless({NN:4800,KV:100,BV_MAX:42})),'违反')
assert.notEqual(status(brushless({NN:4800,KV:100,BV_RATED:42,BV_MAX:52})),'违反')

// Bidirectional tests use the *measured* no-load constant. No implicit
// substitution of catalog Kv or substitution of bus / phase current.
const measured=brushless({U0:48,I0:0.5,N0:4680,KV:100,KT:0.1})
assert.equal(metric(measured,'表观空载转速常数'),'97.5')
assert.equal(metric(measured,'空载直流输入功率'),'24')
assert.equal(metric(measured,'试验电压下理想空载转速'),'4800')
assert.equal(metric(measured,'所需电机电流'),undefined)
assert.equal(metric(brushless({U0:48,P0DC:24}),'空载母线电流'),'0.5')
assert.equal(metric(brushless({N0:4680,KV0:97.5,P0DC:24}),'空载母线电流'),'0.5')
assert.equal(metric(brushless({I0:0.5,P0DC:24,KV0:97.5}),'空载试验转速'),'4680')
assert.equal(metric(brushless({U0:48,I0:0}),'空载直流输入功率'),'0')
assert.equal(metric(brushless({P0DC:0,I0:0}),'空载母线电压'),undefined)
assert.equal(metric(brushless({KV:100,N0:4680}),'空载母线电压'),undefined)
assert.equal(metric(brushless({KV:100,N0:4680,KV0:97.5}),'试验电压下理想空载转速'),undefined)
assert.equal(metric(brushless({KV0:100,BV_MAX:48}),'最高电压下理想空载转速'),undefined)
assert.equal(metric(brushless({U0:range(42,48),I0:range(0.5,1)}),'空载直流输入功率'),'21–48')
assert.equal(metric(brushless({N0:range(4200,4900),KV0:100,P0DC:range(22,24),I0:0.5}),'空载母线电压'),'44–48')
for(const invalid of [{U0:0},{KV0:0},{N0:0},{I0:-1},{P0DC:-1},{I0:0,P0DC:1},{P0DC:0,I0:1},
    {U0:48,P0DC:25,I0:0.5},{U0:48,KV0:90,N0:4680},{N0:4200,KV0:100,P0DC:24,I0:0.5}]){
  assert.ok(brushless(invalid).issues.length,JSON.stringify(invalid))
}

// Winding entries are SI inside the project and independently useful, with
// or without a shaft load or a linear trajectory.
for(const kind of ['bldc','axial','pmsm','im1','im3','syn','step','linear']){
  const phases=x=>D.solve(kind,x)
  for(const key of ['RPH','LPH','TAUE']){
    assert.ok(D.ranges(kind).includes(key))
    assert.ok(phases({[key]:0}).invalid[key])
  }
  assert.equal(metric(phases({RPH:0.08,LPH:0.00012}),'电气时间常数'),'1.5')
  assert.equal(metric(phases({RPH:range(0.08,0.1),LPH:0.00012}),'电气时间常数'),'1.2–1.5')
  assert.equal(metric(phases({RPH:0.08,TAUE:0.0015}),'相电感'),'0.12')
  assert.equal(metric(phases({LPH:0.00012,TAUE:0.0015}),'相电阻'),'0.08')
  assert.ok(phases({RPH:0.08,LPH:0.00012,TAUE:0.002}).issues.length)
}
assert.ok(!ids('dc').includes('RPH'))

// AC terminal RMS measurements are total VA. The DC armature uses W.
for(const kind of ['im1','im3','pmsm','syn','axial','dc']){
  const dc=kind==='dc',u=dc?'DC_U0':'AC_U0',p=dc?'DC_P0':'AC_S0'
  const label=dc?'空载电枢输入功率':'空载视在功率'
  const factor=dc||kind==='im1'?1:Math.sqrt(3)
  const test=values=>D.solve(kind,values)
  for(const key of [u,p,'I0'])assert.ok(D.ranges(kind).includes(key))
  assert.ok(!ids(kind).includes('U0'))
  const result=test({[u]:48,I0:2})
  assert.equal(metric(result,label),String(+(96*factor).toPrecision(6)))
  assert.equal(result.metrics.find(m=>m.label===label).unit,dc?'W':'VA')
  assert.equal(metric(result,'负载轴连续功率'),undefined)
  assert.equal(metric(test({[p]:96*factor,I0:2}),'空载电压'),'48')
  assert.equal(metric(test({[p]:96*factor,[u]:48}),'空载电流'),'2')
  assert.equal(metric(test({[p]:96*factor,[u]:range(24,48)}),'空载电流'),'2–4')
  assert.equal(metric(test({[u]:48,I0:0}),label),'0')
  assert.equal(metric(test({[u]:48,[p]:0}),'空载电流'),'0')
  assert.equal(metric(test({I0:0,[p]:0}),'空载电压'),undefined)
  assert.equal(metric(test({I0:2,U0:48,UN:48,UDC:48,DC_UA:48}),label),undefined)
  for(const wrong of [{[u]:0},{[p]:-1},{I0:-1},{I0:0,[p]:2},{I0:1,[p]:0},{[u]:48,I0:2,[p]:90}]){
    assert.ok(test(wrong).issues.length,kind+JSON.stringify(wrong))
  }
}

// Independent integration check: area × area-weighted lever × shear per face.
const single=example('axial')
const double=example('axial',{},'2s1r')
const twins=example('axial',{},'1s2r')
assert.equal(metric(single,'工作气隙面数'),'1')
assert.equal(metric(double,'工作气隙面数'),'2')
assert.match(double.plans[0].subtitle,/双定子单转子/)
assert.match(twins.plans[0].subtitle,/双转子单定子/)
assert.equal(metric(single,'盘面估算电磁转矩'),'27.4889')
assert.equal(metric(double,'盘面估算电磁转矩'),'54.9779')
assert.equal(metric(twins,'盘面估算电磁转矩'),metric(double,'盘面估算电磁转矩'))
assert.equal(metric(single,'电气基波频率'),'80')
assert.equal(status(example('axial',{TN:30})),'违反')
assert.equal(status(example('axial',{TN:30,ILIM:25},'2s1r')),'有条件')
assert.equal(status(example('axial',{FMAX:79})),'违反')
assert.ok(example('axial',{AX_RI:100}).invalid.AX_RO)
assert.ok(example('axial',{AX_RO:49}).issues.length)
assert.ok(example('axial',{},'bad').issues.length)
assert.equal(metric(example('axial',{AX_RO:undefined}),'所需有效外半径'),'91.3228')
const ax=example('axial',{AX_RO:range(90,100),AX_RI:range(40,50),AX_SIG:range(12000,16000)})
const [min,max]=metric(ax,'盘面估算电磁转矩').split('–').map(Number)
for(const ro of [0.09,0.095,0.10])for(const ri of [0.04,0.045,0.05])for(const sigma of [12000,15000,16000]){
  const area=Math.PI*(ro*ro-ri*ri),lever=(2/3)*(ro*ro+ri*ro+ri*ri)/(ro+ri)
  const t=area*lever*sigma
  assert.ok(t>=min&&t<=max)
}
assert.equal(metric(example('axial',{AX_RI:range(45,105)}),'所需平均切向应力'),undefined)

const line=example('linear')
assert.ok(!ids('linear').some(id=>['NN','TN','PN','POLES','FN','DR','NMAX'].includes(id)))
assert.doesNotMatch(JSON.stringify(line),/转速|转矩|r\/min|N·m|槽极/)
assert.equal(metric(line,'所需推力'),'100')
assert.equal(metric(line,'机械功率'),'150')
assert.equal(metric(line,'所需电机电流'),'4')
assert.equal(metric(line,'等速行程时间'),'0.5')
assert.equal(metric(example('linear',{LN_V:0}),'机械功率'),'0')
assert.equal(metric(example('linear',{LN_V:0}),'所需电机电流'),'4')
assert.equal(metric(example('linear',{LN_V:0}),'等速行程时间'),undefined)
assert.equal(metric(example('linear',{LN_ACC:0,LN_MASS:undefined}),'所需推力'),'60')
assert.equal(metric(example('linear',{LN_LOAD:undefined}),'所需推力'),undefined)
assert.equal(metric(example('linear',{LN_LOAD:0}),'所需推力'),'40')
assert.ok(example('linear',{LN_FORCE:101}).issues.length)
assert.ok(example('linear',{LN_POWER:155}).issues.length)
assert.equal(status(example('linear',{LN_VMAX:1})),'违反')
assert.equal(status(example('linear',{LN_CONT:80,LN_PEAK:90})),'违反')
assert.deepEqual(line,example('linear',{TN:-10,NN:5000,POLES:8,UN:500,FN:50}))
const l=D.solve('linear',{LN_POWER:range(100,120),LN_V:range(1,2),LN_FORCE:range(60,90),LN_KF:range(15,20)})
assert.equal(metric(l,'所需电机电流'),'3–6')
assert.equal(metric(l,'所需推力'),'60–90')
assert.equal(metric(D.solve('linear',{LN_POWER:10,LN_V:range(0,2)}),'所需推力'),undefined)
assert.equal(metric(D.solve('linear',{LN_POWER:10,LN_FORCE:20}),'运动速度'),'0.5')
assert.equal(metric(D.solve('linear',{LN_FORCE:10,LN_V:range(1,2),LN_POWER:15}),'运动速度'),'1.5')

assert.equal(metric(example('step'),'所需脉冲频率'),'16000')
assert.equal(status(example('step',{PULSE_MAX:15000})),'违反')
assert.ok(example('step',{MICRO:2.5}).issues.length)
assert.equal(metric(example('dc'),'所需电枢电流'),'3')
assert.equal(metric(example('im1'),'同步转速'),'1500')
assert.equal(metric(example('im3'),'所需转差率'),'4')
assert.equal(status(example('im3',{NN:1510})),'违反')
assert.equal(status(example('syn',{NN:1490})),'违反')
assert.ok(example('im3',{POLES:3}).issues.length)
assert.ok(example('im3',{PFN:1.1}).issues.length)

let cases=0
const values=[undefined,0,1,range(0,1),range(1,2)]
for(const k of ['linear','axial','bldc']){
  for(const a of values)for(const b of values)for(const p of values)for(const u of values){
    const args=k==='linear'?{LN_FORCE:a,LN_V:b,LN_POWER:p}:{TN:a,NN:b,PN:p}
    const s=D.solve(k,{...args,UDC:u,ILIM:5,AX_RO:100,AX_RI:0,AX_SIG:5000,KT:0.05,KV:200,LN_KF:20})
    assert.doesNotMatch(JSON.stringify(s),/NaN|Infinity|undefined|\[object Object\]/)
    cases++
  }
}
console.log('设计机型与拓扑测试通过，含 '+cases+' 个工作点边界组合。')
