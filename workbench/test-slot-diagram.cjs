// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const {geometry,pack}=require('./slot-geometry.js')
const {render}=require('./slot-diagram.js')
const ctx={}
vm.runInNewContext(fs.readFileSync(require.resolve('./slot-diagram.js'),'utf8'),ctx)
function example(g,wire,count){
  assert.equal(g.ok,true)
  const p=wire?{...pack(g,wire,count,true),count}:null
  const s=render(g,wire,p)
  assert.equal(s,ctx.MMSlotDiagram.render(g,wire,p))
  assert.match(s,/^<svg .*xmlns="http:\/\/www.w3.org\/2000\/svg" role="img".*<\/svg>$/)
  assert.doesNotMatch(s,/NaN|Infinity|undefined|<script|href=|url\(/)
  return s
}
assert.equal(render(geometry({shape:'rect',top:1,height:2,liner:1})), '')
const trap=geometry({shape:'trap',top:6,bottom:10,height:15,liner:.25,wedge:1,separator:.4,layers:2})
const round={d:.8,coat:.04}
const full=example(trap,round,40)
for(const label of ['上宽 6 mm','底宽 10 mm','槽高 15 mm','槽楔','漆层','层间','槽绝缘','裸铜','双层 · 40 根'])
  assert.ok(full.includes(label),label)
assert.equal((full.match(/<polygon /g)||[]).length,5)
assert.doesNotMatch(example(trap,null),/漆层|裸铜| 根/)
// This cavity only accepts the wide rectangular wire turned on edge.
// Scale is 10 pixels per mm. Both sections must turn together.
const rect=geometry({shape:'rect',top:3,height:17.6,liner:.2})
const flat={w:4.2,h:2.2,r:.6,coat:.1}
const turned=example(rect,flat,2)
assert.match(turned,/净宽 2.6 mm/)
assert.match(turned,/width="22" height="42" rx="6"/)
assert.match(turned,/width="20" height="40" rx="5"/)
const u=geometry({shape:'u',top:6,height:12})
const bare=example(u,{d:1,coat:0},2)
assert.match(bare,/圆底 R 3 mm/)
assert.doesNotMatch(bare,/槽绝缘|层间|槽楔|漆层/)
assert.match(example(u,round,300),/试排未通过 · 显示 \d+ \/ 300 根/)
assert.match(example(u,{d:.2,coat:.01},400),/显示 300 \/ 400 根/)
assert.doesNotMatch(render(u,round,{...pack(u,round,2,true),count:'<script>',pattern:'<script>'}),/<script>/)
console.log('Standalone slot diagrams, dimensions, material layers, rotated flat wires and partial previews passed')
