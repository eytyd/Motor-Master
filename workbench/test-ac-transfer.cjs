// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const AC=require('./ac-design.js')
const {toAC}=require('./ac-transfer.js')
require('./drive-design.js')
const hand=globalThis.MMDriveDesign
assert.equal(globalThis.MMACTransfer.toAC,toAC)

for(const [kind,source,mode] of [['im3','im3','cage'],['synrm','syn','synrm']]){
 const sample=Object.freeze(hand.example(source,'inner'))
 const out=toAC(kind,'inner',sample)
 assert.equal(out.mode,mode)
 assert.deepEqual(out.errors,[])
 assert.deepEqual(out.data,{watts:sample.PN,line:sample.UN,hz:sample.FN,poles:sample.POLES,limit:sample.INOM})
 const doc=AC.clean({mode,[mode]:out.data})
 const result=AC.generate(mode,doc[mode])
 assert.ok(result.ok&&result.candidates.length)
 assert.ok(out.notes.some(s=>s.includes('转速')))
 assert.deepEqual(toAC(kind,'inner',{}).data,{})
 const inputs=Object.freeze({
   PN:{lo:800,hi:800},UN:'400',FN:'50',POLES:4,M:3,CONN:'Y',LAYERS:2,BRANCH:1,
   INOM:10,DI:80,DR:79,GAP:.5,Q:36,NC:14,PITCH:8,RPH:.52,SLOT_SHAPE:'rect',
   SLOT_TOP:4,SLOT_OPEN:2,SLOT_LIMIT:71,SLOT_HEIGHT:12,LPH:.003,NN:1450,NMAX:1900,
   IL:32,IP:27,UL:520,NT:420,PFN:.88,ETAN:90
 })
 const direct=toAC(kind,'inner',inputs)
 assert.deepEqual(direct.errors,[])
 assert.deepEqual(direct.data,{watts:800,line:400,hz:50,poles:4,limit:10,bore:80,gap:.5,
   Q:36,turns:14,throw:8,R:.52,slotWidth:4,opening:2})
 assert.ok(direct.notes.some(s=>s.includes('槽身高度')))
 assert.ok(AC.parse(mode,AC.clean({[mode]:direct.data})[mode]).ok)
 for(const partial of [{INOM:'',FN:' ',UN:null,DI:{lo:null,hi:null}},{TN:4,NN:1500},{IL:5,IP:5,UP:220,NT:300}]){
   const noGuess=toAC(kind,'inner',partial)
   assert.deepEqual(noGuess.data,{})
   assert.deepEqual(noGuess.errors,[])
 }
 for(const invalid of [{PN:0},{UN:{lo:220,hi:400}},{FN:{lo:40,hi:null}},{M:1},{CONN:'Δ'},{CONN:'YY'},
   {BRANCH:2},{LAYERS:1},{WSEQ:'ABC'},{POLES:3},{Q:37},{Q:48.5},{NC:0},{PITCH:10},
   {SLOT_SHAPE:'trap'},{SLOT_SHAPE:'u'},{SLOT_OPEN:5},{DR:77},{DR:{lo:78,hi:80}},{GAP:.05},{INOM:Infinity},{DI:true}]){
   const bad=toAC(kind,'inner',{...inputs,...invalid})
   assert.ok(bad.errors.length,JSON.stringify(invalid))
   assert.deepEqual(bad.data,{})
 }
 assert.ok(toAC(kind,'outer',sample).errors.length)
}
for(const kind of ['syn','im1','pmsm','bldc','unknown','constructor']){
 const unsupported=toAC(kind,'inner',{PN:1500})
 assert.ok(unsupported.errors.length)
 assert.equal(unsupported.mode,null)
 assert.deepEqual(unsupported.data,{})
}
const browser={MMACDesign:AC,MMI18n:{lang:'en'}}
vm.runInNewContext(fs.readFileSync(require.resolve('./ac-transfer.js'),'utf8'),browser)
assert.match(browser.MMACTransfer.toAC('im3','inner',{PN:2200}).notes[0],/three-phase/)
assert.match(browser.MMACTransfer.toAC('im3','inner',{UN:{lo:100,hi:120}}).errors[0],/one value/)
console.log('AC transfer passed for induction and synchronous reluctance, explicit values, optional locks, unsupported windings, units, limits and browser loading.')
