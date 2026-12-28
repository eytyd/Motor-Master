// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const L=require('./pm-losses.js'),M=require('./pm-design.js')
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=2e-12*Math.max(1,Math.abs(b)),a+' vs '+b)
const copy=v=>JSON.parse(JSON.stringify(v))
function invalid(result,key,line){
  assert.equal(result.ok,false)
  assert.ok(result.errors.includes(key),key+' not in '+JSON.stringify(result))
  if(line)assert.equal(result.line,line)
  assert.ok(!result.settings&&!result.lossTable&&result.iron===undefined)
}
const {g}=M.generate(M.presets.servo).candidates[0]
const settings={source:'Validation grid',density:7600,frictionTorque:.003,windageRef:1,
  lossTable:[[50,.5,1],[50,1,4],[50,2,16],[200,.5,8],[200,1,32],[200,2,128]]}
const input=(hz,toothB,statorB,s=settings)=>({g,rpm:hz*120/g.poles,hz,toothB,statorB,settings:s})
const calc=(...args)=>L.solve(input(...args))
const uniform=calc(50,1,1)
assert.ok(uniform.ok)
assert.equal(uniform.mode,'table')
assert.equal(uniform.hysteresis,null)
assert.equal(uniform.eddy,null)
close(uniform.iron,4*(uniform.toothMass+uniform.yokeMass))
close(uniform.total,uniform.iron+uniform.mechanical)
const coeff=calc(50,1,1,L.example)
assert.equal(coeff.mode,'coefficients')
close(coeff.iron,coeff.hysteresis+coeff.eddy)
close(coeff.iron,coeff.toothIron+coeff.yokeIron)
close(uniform.mechanical,calc(50,1,1,{...L.example,windageRef:1}).mechanical)
const valid=L.validate(settings)
assert.deepEqual(valid.settings,settings)
assert.ok(Object.isFrozen(valid.settings.lossTable)&&Object.isFrozen(valid.settings.lossTable[0]))
assert.deepEqual(L.validate({...L.example,...settings,kh:'bad'}),valid)
assert.deepEqual(L.validate(L.clean(settings)),valid)
assert.deepEqual(L.validate({...L.example,lossTable:null}),L.validate(L.example))
assert.deepEqual(L.validate({...settings,lossTable:settings.lossTable.slice().reverse()}),valid)
const dirty=copy(settings),checked=L.validate(dirty)
dirty.lossTable[0][2]=2
assert.equal(checked.settings.lossTable[0][2],1)
close(calc(50,.5,.5,dirty).iron,2*(uniform.toothMass+uniform.yokeMass))
// Independent analytic surface. Intermediate points are withheld from both
// flux and frequency grids, with different B nodes on the two estimates.
const surface=(f,b)=>4*(f/50)**1.5*b*b
const ragged={...settings,lossTable:[[50,.25],[50,1],[50,2],[200,.5],[200,.9],[200,1.8]]
  .map(([f,b])=>[f,b,surface(f,b)])}
for(const hz of [50,63,100,150,199,200]){
  for(const b of [.5,.55,.9,1,1.13,1.8]){
    const out=calc(hz,b,.73,ragged)
    assert.ok(out.ok)
    close(out.toothIron,out.toothMass*surface(hz,b))
    close(out.yokeIron,out.yokeMass*surface(hz,.73))
    close(out.iron,out.toothIron+out.yokeIron)
  }
}
// At a measured frequency, only that curve limits B. Between curves use
// their common domain. No implicit zero knot, saturation clamp or extrapolation.
assert.ok(calc(50,.25,2,ragged).ok)
for(const [hz,b,y,key,min,max,value] of [
  [49.99,1,1,'tableFrequency',50,200,49.99],[200.1,1,1,'tableFrequency',50,200,200.1],
  [100,.49,1,'tableTooth',.5,1.8,.49],[100,1,1.81,'tableYoke',.5,1.8,1.81],
  [200,1,.25,'tableYoke',.5,1.8,.25],[50,2.1,1,'tableTooth',.25,2,2.1]
]){
  const out=calc(hz,b,y,ragged)
  invalid(out,key)
  assert.deepEqual([out.hz,out.min,out.max,out.value],[hz,min,max,value])
}
assert.equal(calc(100,0,0).iron,0)
assert.equal(calc(0,1,2).total,0)
const origin={...settings,lossTable:[[50,0,0],[200,0,0],...settings.lossTable]}
close(calc(50,.25,0,origin).toothIron,uniform.toothMass*.5)
close(calc(100,.25,0,origin).toothIron,uniform.toothMass*.5*2**1.5)
for(const field of ['source','density','frictionTorque','windageRef'])invalid(L.validate({...settings,[field]:''}),field)
for(const [table,code] of [
  [[], 'tablePoints'],[{},'tableFormat'],[[[50,1]],'tableFormat'],[[[50,1,4,1]],'tableFormat'],
  [settings.lossTable.slice(0,3),'tablePoints'],[[[50,0,0],...settings.lossTable.slice(2)],'tablePoints'],
  [[[50,.1,1],[50,.5,4],[100,1,5],[100,2,8]],'tablePoints'],
  [[...settings.lossTable,[50,.5,7]],'tableDuplicate'],
  [[[50,.5,5],...settings.lossTable.slice(1)],'tableOrder'],
  [[[50,.5,2],[50,1,6],[100,.5,1],[100,1,10]],'tableOrder'],
  // Crossing traces, even though the two frequency slices share no B nodes.
  [[[50,.5,2],[50,1,6],[100,.75,1],[100,1.5,10]],'tableOrder'],
  [Array(4097).fill([50,1,4]),'tableSize']
]){
  invalid(L.validate({...L.example,lossTable:table}),code)
  invalid(L.solve(input(50,1,1,{...L.example,lossTable:table})),code)
}
for(const pair of [[50,1,0],[50,0,1],[50,1,-1],[0,1,1],[-50,1,1],[50,-1,2],[NaN,1,1],[Infinity,1,1],
  [50,'',1],[50,false,1],[50,[1],2],[50,'1.0 T',1],[50,'0x1',1],[50,'1e-999',0],[50,1,'1e900']]){
  invalid(L.validate({...settings,lossTable:[pair,...settings.lossTable]}),'tableValue',1)
}
const csv=L.lossCSV(settings.lossTable)
assert.deepEqual(L.parseLossCSV(csv).lossTable,settings.lossTable)
assert.deepEqual(L.parseLossCSV(csv.split('\n').slice(1).join('\n')).lossTable,settings.lossTable)
for(const separator of ['\t',';',',','，']){
  const table='\ufeff\n\n"Frequency (Hz)","B (T)","Loss (W/kg)"\r\n200,2,128\n50,.5,1\n\n"50","1","4"\r50,2,1.6e+1\n200,.5,8\n200,1,32'
  assert.deepEqual(L.parseLossCSV(table.replaceAll(',',separator)).lossTable,settings.lossTable)
}
invalid(L.parseLossCSV(csv.replace('Hz,T','kHz,mT')),'tableValue',1)
invalid(L.parseLossCSV('Hz,T,W/kg\n\n20;1,2\n'+csv),'tableFormat',3)
invalid(L.parseLossCSV('Hz,T,W/kg\n\n50,.5,\n'+csv),'tableValue',3)
invalid(L.parseLossCSV(csv+'\n\n50,2,15'),'tableDuplicate',9)
invalid(L.parseLossCSV('1'.repeat(262145)),'tableSize')
invalid(L.parseLossCSV(Array(4097).fill('50,1,4').join('\n')),'tableSize',4097)
const example=L.tableExample
assert.ok(L.validate(example).ok)
assert.deepEqual(L.parseLossCSV(L.lossCSV(example.lossTable)).lossTable,example.lossTable)
for(const id of ['servo','air']){
  const d=M.presets[id],data={...d,watts:d.watts*.65,losses:example}
  const o=M.generate(data)
  assert.ok(o.candidates.length,JSON.stringify(o.errors))
  const a=o.candidates[0],locked=M.clean({...data,...M.freeze(a)})
  assert.equal(a.losses.mode,'table')
  close(a.result.converted,a.result.torque*o.x.rpm*Math.PI/30+a.losses.total+o.x.otherLoss)
  assert.deepEqual(M.generate(copy(locked)).candidates[0].losses,a.losses)
  const outside=M.generate({...locked,losses:settings})
  assert.equal(outside.candidates.length,0)
}
const context={}
for(const file of ['./pm-section.js','./pm-losses.js'])vm.runInNewContext(fs.readFileSync(require.resolve(file),'utf8'),context)
assert.deepEqual(copy(context.MMPMLosses.solve(input(100,1.3,1.1))),calc(100,1.3,1.1))
console.log('Specific steel loss maps passed: CSV, ranges, independent analytic surface, ragged grids, SPM geometry and round-trips')
