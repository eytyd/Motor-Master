// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./pm-design.js')
const M=require('./pm-materials.js')
const V=require('./pm-validation.js')

const copy=v=>JSON.parse(JSON.stringify(v))
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=1e-9*Math.max(1,Math.abs(y)),x+' vs '+y)
function first(data){
  const out=D.generate(data)
  assert.deepEqual(out.errors,[])
  assert.ok(out.candidates.length,JSON.stringify(out.rejected))
  return {a:out.candidates[0],x:out.x}
}
function row(o,key){return o.rows.find(r=>r.key===key)}
function fail(v,patch,code){
  const o=V.evaluate({...v,record:{...v.record,...patch}})
  assert.ok(o.errors.includes(code),JSON.stringify([code,patch,o.errors]))
  assert.equal(o.complete,false)
  assert.ok(o.rows.every(r=>[r.pred,r.obs,r.delta].every(Number.isFinite)))
  return o
}
for(const [preset,rotor,control,shape,thickness] of [
  ['servo','inner','foc','u','rotorBack'],['air','outer','six','trap','statorYoke']
]){
  for(const model of ['linear','bh']){
    const bh=model==='bh'
    const data={...D.presets[preset],slotShape:shape,wedge:.12,magneticModel:model}
    if(bh)Object.assign(data,{material:copy(M.example),magnetTemp:20})
    const {x,a}=first(data)
    assert.equal(a.control,control)
    assert.equal(a.g.rotor,rotor)
    const initial=copy(data),snapshot=copy(a)
    const stub=V.bind(data,a)
    assert.ok(V.matches(stub,x,a))
    assert.equal(V.evaluate(stub).complete,false)
    const fixed={...data,...D.freeze(a)}
    // Reference the same geometry at the test temperature. For direct Br
    // input, the original Ke already applies.
    const hot=first({...fixed,magnetTemp:80})
    assert.deepEqual(hot.a.g,a.g)
    const ke=hot.a.ke
    if(bh)assert.ok(ke<a.ke)
    else near(ke,a.ke)
    const r20=2000*a.R20
    // Deliberate model discrepancies. The second speed is a holdout and
    // must have no influence on the inferred scale.
    const raw={name:'Rig 2 · 样机 A',source:'bench',tol:5,coilTemp:65,
      line:r20*1.05*(1+.00393*45)+.23,leads:.23,
      rpm1:1100,rpm2:2600,emf1:ke*1.1*.80,emf2:ke*2.6*.84,magTemp:bh?80:''}
    const v=V.bind(data,a,raw),o=V.evaluate(v)
    assert.deepEqual(o.errors,[])
    assert.ok(o.complete)
    assert.equal(o.rawWithin,false)
    assert.equal(o.holdoutWithin,true)
    assert.deepEqual(o.rows.map(r=>r.key),['line20','raw1','raw2','holdout'])
    near(row(o,'line20').pred,r20)
    near(row(o,'line20').obs,r20*1.05)
    near(o.phase20,r20*1.05/2)
    near(o.rScale,1.05)
    near(o.ke,ke)
    near(o.keScale,.8)
    near(o.calibratedKe,ke*.8)
    near(row(o,'raw1').delta,25)
    near(row(o,'raw2').delta,100*(1/.84-1))
    near(row(o,'holdout').pred,ke*2.6*.8)
    near(row(o,'holdout').delta,100*(.8/.84-1))
    assert.deepEqual(V.clean(copy(v)),v)
    assert.deepEqual(V.evaluate(V.clean(copy(v))),o)
    assert.deepEqual(copy(a),snapshot)
    assert.deepEqual(data,initial)
    assert.equal(raw.name,v.record.name)
    assert.equal(v.method,V.method)
    if(bh)assert.notEqual(data.material.bh,v.data.material.bh)
    const alt=patch=>V.evaluate({...v,record:{...v.record,...patch}})
    const other=alt({emf2:ke*2.6})
    near(other.calibratedKe,o.calibratedKe)
    near(other.keScale,o.keScale)
    near(row(other,'holdout').pred,row(o,'holdout').pred)
    assert.equal(other.holdoutWithin,false)
    assert.equal(alt({tol:25}).rawWithin,true)
    const exact=alt({tol:0,source:'simulation',line:r20,leads:0,coilTemp:20,emf1:ke*1.1,emf2:ke*2.6})
    assert.ok(exact.rawWithin&&exact.holdoutWithin)
    const demo=V.evaluate(V.example(data,a))
    assert.ok(demo.complete&&!demo.rawWithin&&demo.holdoutWithin)
    assert.equal(demo.record.source,'demo')
    assert.ok(fail(v,{tol:101},'tol').rows.every(r=>r.within===null))
    fail(v,{tol:-1},'tol')
    fail(v,{source:'unknown'},'source')
    fail(v,{name:'   '},'source')
    for(const patch of [{line:0},{line:-4},{leads:raw.line},{leads:-.1},{coilTemp:251},{line:'1e500'},{line:'4 mΩ'}]){
      const bad=fail(v,patch,'resistance')
      assert.equal(row(bad,'line20'),undefined)
      assert.equal(bad.rScale,undefined)
    }
    for(const patch of [{rpm1:0},{emf1:''},{emf1:'1x'},{emf1:'NaN'}]){
      const bad=fail(v,patch,'point1')
      assert.equal(row(bad,'holdout'),undefined)
      assert.ok(row(bad,'raw2'))
      assert.equal(bad.calibratedKe,undefined)
    }
    assert.equal(row(fail(v,{rpm2:raw.rpm1},'same'),'holdout'),undefined)
    assert.equal(row(fail(v,{emf2:0},'point2'),'holdout'),undefined)
    if(bh){
      for(const magTemp of ['','bad',-41,251])assert.equal(fail(v,{magTemp},'temperature').ke,undefined)
      const short=copy(v)
      short.data.material.bh=[[0,0],[.1,18]]
      assert.ok(V.evaluate(short).invalid)
    }
    // Load, winding temperature and B-H temperature can vary. Changed
    // machine dimensions, drive convention, copper or steel detach the record.
    assert.ok(V.matches(v,hot.x,hot.a))
    const changedLoad=first({...fixed,temp:100,watts:+data.watts*.9})
    assert.ok(V.matches(v,changedLoad.x,changedLoad.a))
    const changedStack=first({...fixed,stack:fixed.stack+1})
    assert.equal(V.matches(v,changedStack.x,changedStack.a),false)
    assert.equal(V.matches(v,x,null),false)
    assert.equal(V.matches(v,x,{...a,turns:a.turns+1}),false)
    assert.equal(V.matches(v,x,{...a,control:control==='foc'?'six':'foc'}),false)
    if(bh){
      const edited=copy(x)
      edited.material.bh[1][1]+=1
      assert.equal(V.matches(v,edited,a),false)
    }else assert.equal(V.matches(v,{...x,br:x.br*.97},a),false)
    assert.equal(V.matches(v,x,a),true)
    for(const k of ['Q','poles','turns','wire','control','rotor','arc','hollow','slotShape','wedge','coat','liner','sep',
      'magneticModel',thickness,...(bh?['material','magnetTemp']:['br']),...(shape==='trap'?['slotBottom']:[])]){
      const corrupt=copy(v)
      delete corrupt.data[k]
      assert.equal(V.matches(corrupt,x,a),false)
      assert.ok(V.evaluate(corrupt).invalid)
      const loaded=V.clean(corrupt)
      assert.equal(loaded.invalid,true,k)
      assert.equal(V.baseline(loaded),null)
      assert.ok(V.evaluate(V.clean(copy(loaded))).invalid,k)
    }
    for(const line of [[2],{},true,null,Infinity,'2.'+'0'.repeat(35)])assert.equal(V.record({line}).line,'')
    for(const key of ['rotor','slotShape','structure','magneticModel']){
      const damaged=copy(v)
      damaged.data[key]='unknown'
      assert.equal(V.clean(damaged).invalid,true)
    }
    const old=V.clean({...v,method:'unknown'})
    assert.ok(V.evaluate(old).invalid)
    assert.equal(V.matches(old,x,a),false)
  }
}
for(const key of ['flat','vee']){
  const data=D.presets[key]
  assert.throws(()=>V.bind(data,first(data).a),/SPM/)
}
assert.equal(V.clean(null),null)
assert.equal(V.baseline({method:V.method}),null)
assert.ok(V.evaluate(null).invalid)
console.log('PM validation: both rotors and drives, temperature, lead correction, calibration, holdout, errors, identity and persistence passed')
