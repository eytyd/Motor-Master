// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const D=require('./drive-design.js')
const S=require('./slot-fill.js')
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' expected '+b)
const ring=['im3','bldc','syn','pmsm','axial']
const slot=Object.freeze({SLOT_SHAPE:'rect',SLOT_TOP:10,SLOT_HEIGHT:16,SLOT_WEDGE:1,
  SLOT_LINER:.2,SLOT_COAT:.03,SLOT_SEP:.2,SLOT_LIMIT:80})
const winding=Object.freeze({LAYERS:2,NC:10,NWIRE:2,DWIRE:.8,WIRE_FORM:'round'})
const base=Object.freeze({...slot,...winding})
const gross=160,body=150,net=9.6*14.4,copper=40*Math.PI*.4**2,coated=40*Math.PI*.43**2
for(const kind of [...ring,'im1','dc','linear','step']){
  for(const rotor of ['inner','outer']){
    const ids=D.fields(kind,rotor).map(f=>f.id)
    assert.equal(new Set(ids).size,ids.length,kind)
    for(const id of [...S.ids,'LAYERS','NC','NWIRE','DWIRE','WIRE_W','WIRE_H','WIRE_R']){
      assert.ok(ids.includes(id),kind+' missing '+id)
    }
  }
  for(const input of [D.example(kind),winding,{...winding,SLOT_TOP:'',SLOT_BOTTOM:12}]){
    assert.equal(D.solve(kind,input).slot,undefined)
  }
  const solved=D.solve(kind,base)
  assert.deepEqual(solved.issues,[])
  assert.deepEqual(solved.invalid,{})
  const {current,choices,geo,count}=solved.slot
  assert.equal(count,40)
  near(geo.gross,gross)
  near(geo.net,net)
  near(current.copper,copper)
  near(current.coated,coated)
  near(current.mechanical,100*coated/net)
  near(current.electrical,100*copper/body)
  near(current.grossCopper,100*copper/gross)
  assert.equal(current.packing.positions.length,count)
  assert.ok(current.ok&&choices.round.length&&choices.rect.length)
  // Switching forms leaves older dimensions in the draft. They must never
  // participate in the active wire algebra or slot packing after a selection.
  let draft=base
  for(const form of ['rect','round']){
    const item=choices[form][0]
    draft=Object.freeze({...draft,...S.sizeOverrides(item.row)})
    const switched=D.solve(kind,draft)
    assert.deepEqual(switched.issues,[])
    const {current:applied}=switched.slot
    assert.ok(applied.ok)
    near(applied.copper,item.copper)
    near(applied.mechanical,item.mechanical)
    near(switched.inferred.ACOND,item.row.area*2)
    for(const id of form==='rect'?['DWIRE']:['WIRE_W','WIRE_H','WIRE_R']){
      assert.ok(id in draft)
      assert.equal(switched.winding.params[id],undefined)
    }
  }
  const invalid=D.solve(kind,{...base,SLOT_COAT:-.1})
  assert.ok(invalid.invalid.SLOT_COAT)
  assert.equal(invalid.slot.current,undefined)
  assert.deepEqual(invalid.slot.choices,{round:[],rect:[]})
  const incomplete=D.solve(kind,{...base,SLOT_COAT:''})
  assert.ok(incomplete.slot.missing.includes('漆膜单边厚'))
  assert.ok(!incomplete.slot.preview)
}
for(const kind of ring){
  const phases={...slot,CONN:'Y',M:3,IL:10,BRANCH:2,NWIRE:2,DWIRE:.8,SLOT_JMAX:6}
  for(const [key,value] of Object.entries({LAYERS:2,NC:10,ZS:20})){
    const input={...phases,LAYERS:2,NC:10,ZS:20}
    delete input[key]
    const x=D.solve(kind,input)
    assert.deepEqual(x.issues,[])
    assert.equal(x.inferred[key],value)
    assert.equal(x.inferred.IP_WIRE,5)
    assert.equal(x.slot.branch,5)
    assert.equal(x.slot.count,40)
    near(x.slot.current.j,5/(2*Math.PI*.4**2))
    assert.ok(x.slot.choices.round.length)
    assert.ok(Object.values(x.slot.choices).flat().every(item=>item.j<=6&&item.ok))
    for(const blank of ['',null,undefined]){
      const cleared=D.solve(kind,{...input,[key]:blank})
      assert.equal(cleared.inferred[key],value)
      assert.deepEqual(cleared.slot.missing,[])
      assert.equal(cleared.slot.count,40)
    }
  }
  const one=D.solve(kind,{...phases,ZS:10,NC:10})
  assert.equal(one.inferred.LAYERS,1)
  near(one.slot.geo.separatorArea,0)
  assert.equal(one.slot.count,20)
  const trial=D.solve(kind,{...phases,Q:12,POLES:14,NC:10})
  assert.ok(trial.winding.assumptions.LAYERS)
  assert.ok(trial.slot.missing.includes('槽内层数'))
  assert.equal(trial.slot.current,undefined)
  const conflict=D.solve(kind,{...phases,NC:10,LAYERS:2,ZS:10})
  assert.ok(conflict.issues.length)
  assert.equal(conflict.slot,undefined)
}
console.log('Slot design: nine profiles, missing data, inferred winding counts, currents and size changes passed')
