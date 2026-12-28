// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const D=require('./drive-design.js')
const browser={}
for(const name of ['design','design-range','torque','limits','winding-parameters','winding-layout','winding-design','wire-sizes','slot-geometry','slot-fill','drive-design']){
  vm.runInNewContext(fs.readFileSync(require.resolve('./'+name+'.js'),'utf8'),browser)
}
const radial=['unknown','bldc','pmsm','im1','im3','syn','step','dc']
const range=(lo,hi)=>({lo,hi})
const ids=(kind,r)=>D.fields(kind,r).map(f=>f.id)
const solve=(kind,v,r='outer')=>D.solve(kind,v,'1s1r',r)
const metric=(o,key)=>o.metrics.find(m=>m.label===key)?.value
const near=(v,n)=>assert.ok(Math.abs(Number(v)-n)<1e-4,v+' vs '+n)
for(const k of radial){
  assert.deepEqual(ids(k),ids(k,'inner'))
  for(const rotor of ['inner','outer']){
    const outer=rotor==='outer',fields=ids(k,rotor)
    const nominal=outer?{DRI:61,DS:60}:{DI:61,DR:60}
    const hidden=outer?{DI:-1,DR:20}:{DRI:-1,DS:20}
    assert.equal(fields.length,new Set(fields).size)
    for(const key of ['GAP',...Object.keys(nominal)]){
      assert.ok(fields.includes(key),key)
      assert.ok(D.ranges(k,rotor).includes(key),key)
      assert.ok(solve(k,{[key]:range(-1,10)},rotor).invalid[key])
    }
    for(const key of Object.keys(hidden))assert.ok(!fields.includes(key))
    const example=D.example(k,rotor)
    assert.ok(Object.keys(example).every(id=>fields.includes(id)))
    assert.deepEqual(solve(k,D.defaults(k,rotor),rotor).plans,[])
    const data={...example,...nominal}
    const s=solve(k,data,rotor)
    assert.deepEqual(s.issues,[])
    assert.equal(metric(s,'单边机械气隙'),'0.5')
    assert.equal(metric(s,'气隙中径'),'60.5')
    assert.ok(s.plans.every(p=>p.subtitle.includes(outer?'外转子':'内转子')))
    assert.deepEqual(solve(k,{...data,...hidden},rotor),s)
    assert.equal(JSON.stringify(browser.MMDriveDesign.solve(k,data,'1s1r',rotor)),JSON.stringify(s))
    assert.ok(solve(k,{...data,GAP:.3},rotor).invalid.GAP)
  }
}
for(const k of ['axial','linear']){
  assert.ok(!ids(k,'outer').some(id=>['GAP','DI','DR','DRI','DS'].includes(id)))
  assert.deepEqual(solve(k,{...D.example(k),DRI:10,DS:100,GAP:-1}),D.solve(k,D.example(k)))
}
assert.ok(solve('bldc',{},'invalid').issues.length)
const bl=x=>solve('bldc',x)
assert.equal(metric(bl({DS:60,GAP:.5}),'转子气隙侧内径'),'61')
assert.equal(metric(bl({DRI:61,GAP:.5}),'定子铁心外径'),'60')
assert.equal(metric(solve('dc',{DR:60,GAP:.5},'inner'),'定子内径'),'61')
assert.equal(metric(solve('im3',{DI:61,GAP:.5},'inner'),'转子外径'),'60')
for(const input of [{DRI:60,DS:60},{DRI:59,DS:60},{DRI:60,GAP:30},{DRI:range(59,60),DS:60}]){
  const bad=bl(input)
  assert.ok(bad.issues.length)
  assert.deepEqual(bad.metrics,[])
  assert.deepEqual(bad.plans,[])
}
const partial=bl({DRI:range(59,61),DS:60})
assert.ok(partial.tips.some(t=>t.includes('干涉')))
assert.match(metric(partial,'单边机械气隙'),/0 < δ ≤ 0\.5/)
assert.equal(metric(partial,'气隙中径'),'60–60.5')
const tight=bl({DRI:range(60,61),DS:range(59,60),GAP:range(.1,.3)})
assert.equal(metric(tight,'转子气隙侧内径'),'60–60.6')
assert.equal(metric(tight,'定子铁心外径'),'59.4–60')
assert.equal(metric(tight,'气隙中径'),'59.7–60.3')
assert.deepEqual(bl({DRI:60.2,DS:60,GAP:.1}).issues,[])
const caps={KT:.05,BIMAX:40,BI_KIND:'motor',BPMAX:900,BP_KIND:'shaft',NN:6000,BP_SEC:30,BI_SEC:30}
assert.deepEqual(bl({...caps,DS:60,DRI:61}).torque,solve('bldc',caps,'inner').torque)
const pmsm=x=>solve('pmsm',{TN:2,NN:300,...x})
const size='所需有效叠长'
for(const id of ['DR1','DR2','DRMAX'])assert.ok(!ids('pmsm','outer').includes(id))
const unknown=pmsm({DR1:20,DR2:30,DRMAX:10,LFEMAX:25})
assert.doesNotMatch(JSON.stringify(unknown),/内转子|转子外径|转子 Ø|长径比/)
assert.equal(metric(unknown.plans[0],size),undefined)
near(metric(unknown.plans[0],'所需最小转子内径'),Math.sqrt(4e6/(Math.PI*15*25)))
const p=pmsm({DS:60,GAP:.5})
assert.equal(p.plans.length,2)
near(metric(p.plans[0],size),4e6/(Math.PI*15*61**2))
near(metric(p.plans[1],size),4e6/(Math.PI*15*61**2*10*.85))
assert.equal(pmsm({DRI:61,LFEMAX:22}).plans[0].status,'违反')
assert.equal(pmsm({DRI:61,LFEMAX:23}).plans[0].status,'有条件')
assert.equal(solve('pmsm',{NN:300,TN:2,DR:61,DRMAX:60},'inner').plans[0].status,'违反')
const bounded=pmsm({DRI:range(59,61),TN:range(2,3),LFEMAX:24})
const [l,h]=metric(bounded.plans[0],size).split('–').map(Number)
assert.ok(l<=4e6/(Math.PI*15*61**2)&&h>=6e6/(Math.PI*15*59**2))
assert.equal(bounded.plans[0].status,'有条件')
assert.doesNotMatch(JSON.stringify(bounded),/内转子|转子外径|转子 Ø|长径比|Infinity|NaN|undefined/)
const [gmin,gmax]=metric(pmsm({DRI:range(59,61)}).plans[1],size).split('–').map(Number)
assert.ok(gmin<=4e6/(Math.PI*15*61**2*10*.95)&&gmax>=4e6/(Math.PI*15*59**2*10*.85))
console.log('内外转子设计、尺寸投影、机型隔离和永磁同步直驱与减速选型测试通过。')
