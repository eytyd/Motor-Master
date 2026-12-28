// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Render the comparison fragment without requiring a browser or changing project data.
const assert=require('node:assert/strict')
const M=require('./pm-design.js')
const L=require('./pm-load-check.js')
const V=require('./pm-load-view.js')
class Fragment {
  children=new Map()
  querySelector(k){
    if(!this.children.has(k))this.children.set(k,new Fragment())
    return this.children.get(k)
  }
  querySelectorAll(){return []}
  addEventListener(){}
}
function render(record,x,a){
  const host={firstElementChild:new Fragment()}
  V.mount(host,{state:{loadCheck:record},x,a})
  return i=>host.firstElementChild.querySelector('[data-load-card="'+i+'"]')
    .querySelector('[data-load-details]').innerHTML
}
const fmt=n=>String(+n.toPrecision(5))
for(const id of ['servo','air']){
  const data=M.presets[id],o=M.generate(data),a=o.candidates[0]
  const v=L.example(data,a)
  v.record.points[2].power=String(L.evaluate(v).points[2].result.busPower*.99)
  const before=JSON.stringify(v)
  const original=L.evaluate(v,o.x,a)
  for(const lang of ['en','zh']){
    globalThis.MMI18n={lang}
    const fragment=render(v,o.x,a),report=V.report(v,o.x,a)
    assert.equal(report.filter(s=>s.includes(lang==='en'?'(derived)':'（推导）')).length,3)
    for(const [i,p] of original.points.entries()){
      const motor=v.record.points[i].port==='motor'
      const label=lang==='en'?(motor?'Motor η (derived)':'System η (derived)'):(motor?'电机效率（推导）':'系统效率（推导）')
      const input=motor?p.result.motorPower:p.result.busPower
      const pred=p.watts/input,obs=p.watts/Number(v.record.points[i].power),pp=(pred-obs)*100
      const values=[label,fmt(100*pred)+'%',fmt(100*obs)+'%',(pp>0?'+':'')+fmt(pp)+(lang==='en'?' pp':' 个百分点')]
      assert.ok(report.includes(values.join(' | ')))
      const row=fragment(i).match(/<tr data-load-efficiency>(.*?)<\/tr>/)[1]
      assert.deepEqual([...row.matchAll(/>([^<>]+)</g)].map(match=>match[1]),values)
      assert.doesNotMatch(row,/ld-pass|ld-fail/)
    }
    assert.equal(JSON.stringify(v),before)
    assert.deepEqual(L.evaluate(v,o.x,a),original)
    for(const invalid of [{power:''},{power:'0'},{power:'NaN'},{port:''},{power:'1'},{iron:'1e7'},{current:''},{rpm:'0'}]){
      const w=L.clean(v)
      Object.assign(w.record.points[0],invalid)
      assert.doesNotMatch(render(w,o.x,a)(0),/data-load-efficiency/)
      assert.equal(V.report(w,o.x,a).filter(s=>s.includes(lang==='en'?'(derived)':'（推导）')).length,2)
    }
  }
}
console.log('Load efficiency rows and reports passed for both languages and power ports, signed pp and invalid observations.')
