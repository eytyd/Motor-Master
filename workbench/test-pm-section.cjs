// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const {svg,checkIPM,checkSlot,slotLimits}=require('./pm-section.js')
const slotGeometry=require('./slot-geometry.js')
const browser={}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-section.js'),'utf8'),browser)

const inner=Object.freeze({rotor:'inner',structure:'spm',od:100,bore:60,gap:.5,yoke:6,slotDepth:14,
  slotWidth:8,opening:2.4,magnet:3,arc:.82,back:6,shaft:20,Q:12,poles:14,stack:40,hollow:8})
const outer=Object.freeze({...inner,rotor:'outer',bore:85,magnet:3,back:4,shaft:15,hollow:0})
const flat=Object.freeze({...inner,structure:'flat',bore:56,shaft:16,back:19.5,arc:.65,Q:36,poles:8,
  yoke:8,slotWidth:2,opening:1})
const vee=Object.freeze({...flat,structure:'vee'})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' expected '+b)
const occurrences=(s,t)=>s.split(t).length-1
const part=(s,k)=>s.split('data-part="'+k+'">')[1].split('data-part=')[0]
const radius=(s,key)=>Number(part(s,key).match(/<circle r="([^"]+)"/)[1])

function example(g){
  const s=svg(g)
  assert.equal(s,browser.MMSection.svg(g))
  assert.match(s,/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" role="img".*<\/svg>$/)
  assert.doesNotMatch(s,/NaN|Infinity|undefined|<script|<text|<image|<style|href=|url\(| id=/)
  assert.equal(occurrences(s,'<g '),occurrences(s,'</g>'))
  assert.equal(occurrences(s,'fill="#e88b45"'),g.Q)
  const bars=g.structure==='vee'?2:1
  for(const color of ['#2066a8','#079888'])
    assert.equal(occurrences(part(s,'magnets'),'fill="'+color+'"'),bars*g.poles/2)
  const [x,y,w,h]=s.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number)
  near(w,h);near(x,-w/2);near(y,-h/2)
  assert.ok(g.od/w>.96&&g.od/w<1)
  near(radius(s,'shaft'),g.shaft/2)
  if(g.hollow)assert.ok(part(s,'shaft').includes('<circle r="'+g.hollow/2+'" fill="#fff"/>'))
  else assert.doesNotMatch(part(s,'shaft'),/fill="#fff"/)
  assert.equal(checkIPM(g),'')
  return s
}

const a=example(inner),b=example(outer)
near(radius(a,'stator'),50)
near(radius(a,'rotor'),26.5)
near(radius(a,'hub'),20.5)
near(radius(b,'rotor'),50)
near(radius(b,'stator'),42.5)
near(radius(b,'support'),22.5)
// First slot, from the working circle via the 0.8 mm throat to the bottom.
assert.match(part(a,'slots'),/V30\.8H-4V44H4V30\.8H1\.2V[0-9.]+A30 30 /)
assert.match(part(b,'slots'),/V41\.7H-4V28\.5H4V41\.7H1\.2V[0-9.]+A42\.5 42\.5 /)
assert.match(part(a,'magnets'),/A29\.5 29\.5 .*A26\.5 26\.5 /)
assert.match(part(b,'magnets'),/A46 46 .*A43 43 /)
assert.match(part(example({...inner,gap:.025}),'magnets'),/A29\.975 29\.975 /)
assert.equal(a,svg({...inner,mount:'bare',stack:500}))
assert.equal(b,svg({...outer,mount:'frame'}))
example({...inner,poles:2,arc:1,opening:0})
example({...inner,Q:72,poles:48,slotWidth:1.5,opening:.8})

// Rectangular slots keep the legacy flat bottom. A saved width from the
// trapezoid editor must have no effect on the other two shapes.
assert.equal(a,svg({...inner,slotShape:'rect',slotBottom:99,wedge:0}))
assert.equal(svg({...inner,slotShape:'u'}),svg({...inner,slotShape:'u',slotBottom:99}))
const trapIn={...inner,slotShape:'trap',slotBottom:14,wedge:1.2}
const trapOut={...outer,slotShape:'trap',slotBottom:6,wedge:1.2}
const uIn={...inner,slotShape:'u',wedge:1}
const uOut={...outer,slotShape:'u',wedge:1}
assert.match(part(example(trapIn),'slots'),/V30\.8H-4L-7 44H7L4 30\.8H1\.2V/)
assert.match(part(example(trapOut),'slots'),/V41\.7H-4L-3 28\.5H3L4 41\.7H1\.2V/)
assert.match(part(example(uIn),'slots'),/V30\.8H-4V40A4 4 0 0 0 4 40V30\.8H1\.2V/)
assert.match(part(example(uOut),'slots'),/V41\.7H-4V32\.5A4 4 0 0 1 4 32\.5V41\.7H1\.2V/)
near(slotLimits(inner).usefulY,50-Math.hypot(44,4))
near(slotLimits(trapIn).usefulY,50-Math.hypot(44,7))
near(slotLimits(uIn).usefulY,6)
near(slotLimits(uOut).usefulY,outer.yoke)

function slotCheck(g){
  const {error,tooth,usefulY}=slotLimits(g)
  assert.equal(error,'')
  assert.equal(checkSlot(g),'')
  assert.equal(browser.MMSection.checkSlot(g),'')
  assert.ok(tooth>0&&usefulY>0)
  const dom=part(example(g),'slots')
  const {slotShape:shape='rect',slotDepth,slotWidth:top,slotBottom:bottom,wedge=0,Q}=g
  const height=Number((slotDepth-.8).toPrecision(14)),sign=g.rotor==='outer'?-1:1
  const y0=g.bore/2+sign*.8,angle=Math.PI/Q
  const cavity=slotGeometry.geometry({shape,top,bottom,wedge,height})
  assert.ok(cavity.ok,cavity.error)
  // Independent projection of both side walls and the exact tangent point
  // of the rounded end. No polygon approximation of a clearance is used.
  const contour=[...cavity.outer]
  if(shape==='u'&&sign<0)contour.push([top/2*Math.cos(angle),height-top/2+top/2*Math.sin(angle)])
  if(g.opening)contour.push([g.opening/2,sign*(Math.sqrt(g.bore**2-g.opening**2)/2-y0)])
  near(tooth,2*Math.min(...contour.map(([x,z])=>(y0+sign*z)*Math.sin(angle)-Math.abs(x)*Math.cos(angle))))
  assert.equal(occurrences(dom,'fill="#6c859c"'),wedge?Q:0)
  const packet=dom.split('fill="#e88b45"')[1].match(/<path d="([^"]+)"/)[1]
  // All hatch endpoints must lie inside the same slot that is used to
  // pack the conductors, and entirely past the wedge in either direction.
  for(const [,x,y] of packet.matchAll(/[ML]([-\d.e+]+) ([-\d.e+]+)/g)){
    const z=sign*(Number(y)-y0)
    assert.ok(z>wedge&&z<height)
    if(shape==='u'){
      const late=Math.max(0,z-height+top/2)
      assert.ok(Math.hypot(Number(x),late)<top/2)
    }else{
      assert.ok(2*Math.abs(Number(x))<top+(cavity.bottom-top)*z/height)
    }
  }
}
for(const g of [inner,outer,trapIn,trapOut,uIn,uOut,
  {...inner,opening:8},{...inner,opening:0},
  {...uIn,wedge:11},{...uOut,wedge:11},
  {...uIn,slotDepth:2.8,slotWidth:4},{...flat,slotShape:'u',wedge:1},
  {...vee,slotShape:'trap',slotBottom:4,wedge:.4}])slotCheck(g)

// A tangent is stricter than checking only the two ends of the arc, and
// less restrictive than putting the whole rectangular box around it.
const tangency={...uOut,slotWidth:10,Q:24,slotDepth:9.1}
slotCheck(tangency)
assert.match(checkSlot({...tangency,slotShape:'rect'}),/齿距/)
assert.match(checkSlot({...tangency,slotDepth:9.34}),/圆弧/)
assert.match(checkSlot({...inner,slotDepth:19.95}),/槽底.*外径/)
slotCheck({...uIn,slotDepth:19.95})
for(const [g,re] of [
  [null,/槽/],[{},/槽/],[{...inner,slotShape:'bogus'},/槽/],[{...inner,slotShape:'trap'},/槽底/],
  [{...trapIn,slotBottom:0},/槽底/],[{...trapIn,slotBottom:Infinity},/槽底/],
  [{...uIn,slotDepth:4.79},/圆底槽/],[{...inner,wedge:13.2},/槽楔/],[{...outer,wedge:-1},/槽楔/],
  [{...inner,opening:15.6,slotWidth:16},/槽口.*弦长/],[{...inner,slotWidth:17},/槽肩.*齿距/],
  [{...trapIn,slotBottom:24},/槽底.*齿距/],[{...trapOut,slotBottom:16},/槽底.*齿距/],
  [{...trapIn,od:62.6,slotDepth:1,slotWidth:12,slotBottom:1,wedge:0},/槽肩.*外径/],
  [{...trapIn,slotDepth:19,slotBottom:22},/槽底.*外径/],
  [{...outer,Q:8,slotWidth:18},/槽肩.*气隙圆/],[{...trapOut,Q:3,slotBottom:65},/槽底.*气隙圆/],
  [{...uOut,slotDepth:30},/槽深.*轴/],[{...inner,shaft:60},/槽.*轴/]
]){
  assert.match(checkSlot(g),re)
  assert.equal(checkSlot(g),slotLimits(g).error)
  assert.equal(checkSlot(g),browser.MMSection.checkSlot(g))
  assert.equal(svg(g),'')
}

function checkBar(g){
  const s=example(g)
  const face=g.bore/2-g.gap
  near(radius(s,'rotor'),face)
  const d=part(s,'magnets').match(/<path d="M([^"]+)Z"/)[1]
  const corners=d.split('L').map(pair=>pair.split(' ').map(Number))
  assert.equal(corners.length,4)
  const [a,b,c,d0]=corners
  const length=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1])
  near(length(b,c),g.magnet)
  near(length(a,d0),g.magnet)
  near(length(a,b),length(c,d0))
  near((b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]),0)
  near(Math.max(...corners.map(([x,y])=>Math.hypot(x,y))),face-(g.bridge??1.2))
  near(Math.max(...corners.map(([x,y])=>Math.atan2(Math.abs(x),-y))),Math.PI*g.arc/g.poles)
  if(g.structure==='vee'){
    near(2*d0[0],g.web??1.2)
    near(180-360/Math.PI*Math.atan2(a[1]-b[1],b[0]-a[0]),g.vAngle??120)
    assert.equal(occurrences(s,'scale(-1 1)'),g.poles)
  }else{
    near(a[0],-b[0]);near(a[1],b[1])
  }
}
checkBar(flat);checkBar(vee)
checkBar({...flat,bridge:.75,magnet:2.3,poles:4})
checkBar({...vee,bridge:1.6,magnet:2,web:1.7,vAngle:108,poles:6})
assert.equal(svg(vee),svg({...vee,bridge:1.2,web:1.2,vAngle:120}))

for(const [g,re] of [
  [{...vee,rotor:'outer'},/内转子/],[{...vee,bridge:0},/外磁桥/],[{...vee,bridge:21},/径向空间/],
  [{...vee,vAngle:180},/夹角/],[{...vee,web:0},/中间磁桥/],[{...vee,web:20},/极宽/],
  [{...vee,shaft:46},/轴干涉/],[{...flat,shaft:40,poles:4,arc:.9},/轴干涉/],
  [{...flat,arc:1},/极弧/],[{...vee,poles:2,vAngle:70},/极弧/]
]){
  assert.match(checkIPM(g),re)
  assert.equal(checkIPM(g),browser.MMSection.checkIPM(g))
  assert.equal(svg(g),'')
}
for(const g of [null,{},...[
  {rotor:'<script>'},{Q:1e6},{Q:3.5},{poles:3},{poles:0},{hollow:21},{hollow:-1},
  {opening:9},{slotDepth:.8},{od:Infinity},{gap:NaN},{arc:'0.8'},{back:40}
].map(v=>({...inner,...v}))])assert.equal(svg(g),'')

// Older callers may still request annotations. They must receive the same
// compact section as the preview, without a text layer or extra margins.
function cleanSection(g){
  const s=example(g)
  assert.doesNotMatch(s,/data-part="dimensions"|data-dimension=|<text\b|<tspan\b|Ø|\d\s*mm\b/)
  for(const dimensions of [true,false]){
    assert.equal(svg(g,{dimensions}),s)
    assert.equal(browser.MMSection.svg(g,{dimensions}),s)
  }
  const [x,y,w,h]=s.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number)
  near(w,1.032*g.od);near(h,w);near(x,-w/2);near(y,-h/2)
}
const {generate,presets}=require('./pm-design.js')
for(const [key,preset] of Object.entries(presets)){
  const result=generate(preset)
  assert.ok(result.candidates.length,key)
  cleanSection(result.candidates[0].g)
}
cleanSection(inner)
cleanSection({...inner,stack:undefined})
assert.equal(svg({...vee,web:20},{dimensions:true}),'')
console.log('PM sections: standalone SVG, SPM/IPM, rectangular, trapezoidal and round-bottom slots, wedge, tooth and yoke clearances, unannotated sections on all presets passed')
