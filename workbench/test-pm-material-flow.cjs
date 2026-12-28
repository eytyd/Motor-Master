// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design.js')
const M=require('./pm-materials.js')
const magnetic=require('./pm-magnetic.js')
const section=require('./pm-section.js')
const R=require('./pm-reuse.js')

const copy=v=>JSON.parse(JSON.stringify(v))
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10*Math.max(1,Math.abs(expected)),actual+' vs '+expected)
function omit(v,...keys){
  const data={...v}
  for(const k of keys)delete data[k]
  return data
}
function first(input,fixed=false){
  const out=D.generate(input)
  assert.deepEqual(out.errors,[])
  if(fixed)assert.equal(out.candidates.length,1,JSON.stringify(out.rejected))
  const a=out.candidates[0]
  assert.ok(a,JSON.stringify(out.rejected))
  return {x:out.x,a}
}
function sameMachine(a,b){
  assert.deepEqual(a.g,b.g)
  for(const key of ['id','control','turns','pitch','branch','strands','wire','series','kw','mlt','fill','R20'])
    assert.equal(a[key],b[key],key)
}
function checkCircuit(x,a){
  const {g}=a,{tooth,usefulY}=section.slotLimits(g)
  const {muR,bh,br20,alpha}=x.material
  near(x.br,br20*(1+alpha*(x.magnetTemp-20)/100))
  const circuit=magnetic.solve({g,br:x.br,muR,tooth,usefulY,bh})
  assert.equal(circuit.ok,true,circuit.error)
  assert.deepEqual(a.circuit,circuit)
  for(const key of ['Bg','toothB','yokeB'])near(a[key],circuit[key])
  near(a.phi,8/Math.PI*a.Bg*Math.sin(g.arc*Math.PI/2)*circuit.D/g.poles*g.stack*1e-6)
}
function roundTrip(data,kind,a){
  const snapshot=copy(data)
  // A loaded project first validates the review, then resolves the saved link.
  const reviewed=R.reviewInput(copy(snapshot),kind)
  assert.ok(reviewed)
  const r=R.resolve(copy(reviewed),kind)
  assert.ok(r)
  assert.deepEqual(r.a,a)
  near(r.d.IP,a.result.current)
  near(r.d.RPH,a.resistance)
  if(kind==='pmsm')near(r.d.SY_KELL,a.ke)
  const back=R.toPM(kind,r.rotor,copy(r.d),r)
  assert.equal(back.linked,true)
  assert.deepEqual(back.errors,[])
  assert.deepEqual(back.needs,[])
  for(const key of ['material','magnetTemp','magneticModel','rotorBack','statorYoke'])
    assert.deepEqual(back.data[key],reviewed[key],key)
  assert.deepEqual(first(back.data,true).a,a)
  assert.deepEqual(copy(data),snapshot)
  return r
}

const steel={...M.example,name:'测试用合成曲线',bh:M.example.bh.map(([b,h])=>[b,h*3])}
const short={...M.example,bh:[[0,0],[.5,90]]}
const steep={...M.example,bh:[[0,0],[1.4,300],[1.400000000000001,1e6],[3,1e7]]}
for(const [preset,slotShape,kind,thickness] of [
  ['servo','u','pmsm','rotorBack'],['air','trap','bldc','statorYoke']
]){
  const source={...D.presets[preset],fieldModel:'classic',slotShape,wedge:.12,magneticModel:'bh',material:M.example}
  const {x,a}=first(source)
  checkCircuit(x,a)
  const lock=R.fixedInput(source,a)
  near(+lock[thickness],kind==='pmsm'?a.g.back:a.g.yoke)
  assert.deepEqual(lock.material,M.example)
  assert.notEqual(lock.material.bh,M.example.bh)
  const snapshot=copy(lock)
  function change(patch){
    const v=first({...lock,...patch},true)
    sameMachine(a,v.a)
    if(v.x.magneticModel==='bh')checkCircuit(v.x,v.a)
    return v.a
  }
  assert.deepEqual(change({}),a)
  // The quick mode ignores latent curve data and magnet temperature. Its Br
  // is already the operating value. The two modes share the same geometry.
  const linear=change({magneticModel:'linear'})
  assert.equal(linear.circuit,null)
  near(linear.Bg,.86*x.br*a.g.magnet/(a.g.magnet+1.05*1.15*a.g.gap))
  assert.ok(linear.Bg>a.Bg)
  assert.deepEqual(change({magneticModel:'linear',material:{bh:[]},magnetTemp:'bad'}),linear)
  assert.deepEqual(change({br:'ignored'}),a)
  assert.ok(change({magneticModel:'linear',br:1.1}).Bg<linear.Bg)

  const hot=change({magnetTemp:100})
  const steelChange=change({material:M.deserialize(M.serialize(steel)).material})
  for(const next of [hot,steelChange]){
    assert.ok(next.Bg<a.Bg&&next.ke<a.ke&&next.result.copper>a.result.copper)
    near(next.ke/a.ke,next.Bg/a.Bg)
    near(next.result.current/a.result.current,a.ke/next.ke)
    near(next.result.copper/a.result.copper,(a.ke/next.ke)**2)
    near(next.resistance,a.resistance)
    near(next.inductance,a.inductance)
  }
  assert.ok(steelChange.circuit.ironMMF>a.circuit.ironMMF)
  const warmWinding=change({temp:115})
  assert.deepEqual(warmWinding.circuit,a.circuit)
  assert.ok(warmWinding.resistance>a.resistance)
  near(warmWinding.result.current,a.result.current)
  const recoil=change({material:{...M.example,muR:1.07}})
  assert.ok(recoil.inductance>a.inductance&&recoil.Bg<a.Bg)
  assert.deepEqual(lock,snapshot)

  // A bad material is an input error. A valid but insufficient curve or
  // current limit must explicitly reject the fixed design, never re-size it.
  for(const [patch,re] of [
    [{material:null},/材料/],[{material:{...M.example,bh:[[0,0],[1,20],[1,25]]}},/递增/],
    [{magnetTemp:250,material:{...M.example,alpha:-1}},/剩磁/],[{magneticModel:'unknown'},/选项/]
  ]){
    const failed=D.generate({...lock,...patch})
    assert.match(failed.errors.join(' '),re)
    assert.equal(failed.candidates.length,0)
  }
  for(const [patch,re] of [
    [{material:short},/曲线范围/],[{material:steep},/未收敛/],
    [{magnetTemp:100,jMax:(a.J+hot.J)/2},/电流密度/]
  ]){
    const input={...lock,...patch},failed=D.generate(input)
    assert.deepEqual(failed.errors,[])
    assert.equal(failed.candidates.length,0)
    assert.match(Object.keys(failed.rejected).join(' '),re)
    assert.equal(R.resolve(input,kind),null)
  }

  roundTrip(lock,kind,a)
  roundTrip({...lock,magnetTemp:'100'},kind,hot)
  roundTrip({...lock,material:steel},kind,steelChange)
  const quick=omit({...lock,magneticModel:'linear'},'material')
  roundTrip(quick,kind,linear)
  for(const k of ['material','magnetTemp','magneticModel',thickness])
    assert.equal(R.resolve(omit(lock,k),kind),null,k)
  assert.equal(R.resolve({...lock,material:{...M.example,bh:[]}},kind),null)
  assert.equal(R.resolve(omit(quick,thickness),kind),null)
  assert.equal(R.resolve(omit(quick,'br'),kind),null)
  // Older snapshots were quick-mode only. Their original sizing rule
  // must reconstruct the missing iron dimension before the next save.
  const old=omit(quick,'magneticModel','magnetTemp','rotorBack','statorYoke')
  const migrated=roundTrip(old,kind,linear)
  assert.equal(migrated.data.magneticModel,'linear')
  assert.equal(migrated.data[thickness],quick[thickness])
  assert.deepEqual(R.resolve(copy(old),kind).a,linear)
  assert.deepEqual(R.resolve(copy(migrated.data),kind).a,linear)
}
// Interior magnets reject truncated steel data and use the buried circuit.
for(const preset of [D.presets.flat,D.presets.vee]){
  const invalid=D.generate({...preset,magneticModel:'bh',material:short})
  assert.equal(invalid.passed,0)
  assert.match(Object.keys(invalid.rejected).join(),/内埋主磁路.*B-H/)
  const {a}=first({...preset,magneticModel:'bh',material:M.example})
  assert.ok(a.circuit.ipm&&a.loaded.ok)
  assert.equal(a.circuit.polar,undefined)
}
console.log('PM materials: fast and B-H modes, frozen inner/outer candidates, temperature, steel, rejection paths and saved review migration passed')
