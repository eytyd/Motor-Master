// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const {series,rows}=require('./wire-sizes.js')
const get=key=>rows.find(row=>row.key===key)
const by=id=>rows.filter(row=>row.series===id)
const near=(a,b,epsilon=1e-10)=>assert.ok(Math.abs(a-b)<=epsilon,a+' differs from '+b)
assert.equal(new Set(series.map(s=>s.id)).size,8)
assert.equal(new Set(rows.map(s=>s.key)).size,rows.length)
for(const s of series){
  assert.ok(s.label&&s.note&&s.url.startsWith('https://'))
  assert.ok(by(s.id).length>0)
}
for(const row of rows){
  const type=series.find(s=>s.id===row.series)
  assert.ok(row.label&&/^[a-zA-Z0-9_]+$/.test(row.key)&&row.area>0)
  if(type.form==='round'){
    near(row.area,Math.PI*(row.d/2)**2)
    continue
  }
  const {w,h,r}=row
  assert.equal(type.form,'rect')
  assert.ok(w>=2&&w<=(row.series==='gbFlat'?16:31.5))
  assert.ok(h>=.8&&h<=(row.series==='gbFlat'?5.6:10))
  assert.ok(w/h>=1.4-1e-12&&w/h<=8)
  assert.ok(r>0&&2*r<=h)
  // Centre rectangle + two flat edges + four quarter-discs.
  near(row.area,(w-2*r)*h+2*r*(h-2*r)+Math.PI*r*r)
}
for(const family of ['gb','iec']){
  const preferred=by(family+'20').map(v=>v.d),intermediate=by(family+'40').map(v=>v.d)
  assert.equal(preferred.length,50)
  assert.equal(intermediate.length,49)
  assert.deepEqual([preferred[0],preferred.at(-1)],[.018,5])
  assert.deepEqual([intermediate[0],intermediate.at(-1)],[.019,4.75])
  assert.ok(intermediate.every((v,i)=>preferred[i]<v&&v<preferred[i+1]))
  assert.equal(get(family+'20_800').d,.8)
  assert.equal(get(family+'40_850').d,.85)
  assert.equal(get(family+'40_27').d,.027)
  assert.equal(get(family+'20_36').d,.036)
}
for(const [name,start,end] of [['awg',4,50],['swg',0,50]]){
  assert.equal(by(name).length,end-start+1)
  for(let g=start+1;g<=end;g++)assert.ok(get(name+'_'+g).d<get(name+'_'+(g-1)).d)
}
near(get('awg_36').d,.127)
near(get('awg_20').d,.81182,.00001)
near(get('awg_4').d,5.1894,.0001)
near(get('swg_20').d,.9144)
near(get('swg_40').d,.12192)
near(get('swg_50').d,.0254)
assert.equal(by('gbFlat').length,226)
assert.equal(by('iecFlat').length,313)
for(const a of by('gbFlat')){
  const b=get(a.key.replace('gbFlat','iecFlat'))
  assert.equal(a.area,b.area)
}
for(const [size,radius] of [['2000_800',.4],['2000_1000',.5],['2240_1600',.5],
    ['2800_1800',.65],['3150_2240',.65],['4000_2500',.8],['5000_3550',.8],
    ['6300_4000',1],['16000_5600',1],['18000_6300',1.25],['31500_10000',1.25]]){
  assert.equal(get('iecFlat_'+size).r,radius)
}
assert.equal(get('gbFlat_31500_10000'),undefined)
near(get('iecFlat_2800_1400').area,3.7053981634)
const sandbox={}
vm.runInNewContext(fs.readFileSync(require.resolve('./wire-sizes.js'),'utf8'),sandbox)
assert.equal(JSON.stringify(sandbox.MMWireSizes),JSON.stringify({series,rows}))
console.log('Wire selector: metric intervals, gauge conversion, radius boundaries and areas passed')
