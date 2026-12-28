// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const {geometry,pack}=require('./slot-geometry.js')
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b)
const rect={shape:'rect',top:4,height:10}
function valid(cfg){
  const g=geometry(Object.freeze(cfg))
  assert.ok(g.ok,g.error)
  near(g.gross,g.net+g.wedgeArea+g.linerArea+g.separatorArea)
  assert.ok(g.net>0&&g.net<=g.gross+1e-8)
  for(const p of [g.outer,g.wedgePoly,g.inner,g.split]){
    assert.ok(p.every(([x,y])=>Number.isFinite(x)&&y>=0&&y<=g.height+1e-9))
  }
  if(g.layers===2){
    const [a,b]=g.regions
    near(b.y0-a.y1,g.separator)
  }
  return g
}
const plain=valid(rect)
const d1={d:1},flat={w:2,h:1,r:.2}
near(plain.net,40)
assert.equal(pack(plain,d1,40).capacity,40)
assert.equal(pack(plain,d1,41).ok,false)
assert.equal(pack(plain,flat,20).capacity,20)
const insulated=valid({...rect,liner:.2,wedge:1,layers:2,separator:.3})
near(insulated.net,3.6*8.3)
near(insulated.wedgeArea,4)
near(insulated.linerArea,36-3.6*8.6)
near(insulated.separatorArea,3.6*.3)
near(insulated.regions[0].y1,5.35)
assert.equal(insulated.split.length,4)
assert.equal(pack(insulated,d1,1).ok,false)
assert.equal(valid({...rect,layers:1,separator:10}).separatorArea,0)
const trap=valid({shape:'trap',top:4,bottom:14,height:10,liner:.2,wedge:1,layers:2,separator:.3})
near(trap.gross,90)
near(trap.wedgeArea,4.5)
const area=(a,b)=>(4+(a+b)/2-.4*Math.hypot(1,.5))*(b-a)
near(trap.net,area(1.2,9.8)-trap.separatorArea)
for(const {y0,y1} of trap.regions)near(area(y0,y1),trap.net/2)
const u=valid({...rect,shape:'u',liner:.2,wedge:.5,separator:.2,layers:2})
near(u.gross,8*4+Math.PI*2)
near(u.net,3.6*(8-.5-.2-.2)+Math.PI*1.8**2/2)
near(u.net/2,(u.regions[0].y1-.7)*3.6)
const bowl=valid({shape:'u',top:4,height:2})
near(bowl.gross,2*Math.PI)
assert.ok(pack(bowl,{d:2},1).ok)
assert.ok(!pack(bowl,{d:2.01},1).ok)
const lip=valid({...rect,shape:'u',wedge:9})
near(lip.net,4*Math.PI/3-Math.sqrt(3))
const narrow=valid({shape:'rect',top:1,height:6,opening:1})
assert.match(pack(narrow,flat,3).pattern,/宽边竖排/)
assert.ok(pack(narrow,flat,3).ok)
assert.equal(pack(narrow,flat,4).capacity,3)
assert.equal(pack(narrow,d1,6).capacity,6)
const pinched=valid({...rect,opening:.99})
assert.match(pack(pinched,d1,1).reason,/槽口/)
assert.match(pack(pinched,flat,1).reason,/槽口/)
assert.ok(pack(valid({...rect,opening:''}),flat,4).ok)
assert.equal(pack(valid({...rect,top:1+Math.sqrt(3)/2,height:1.5}),d1,2).capacity,2)
assert.equal(pack(valid({...rect,top:1.5,height:1+Math.sqrt(3)/2}),d1,2).capacity,2)
assert.equal(pack(valid({...rect,top:2.5,height:1+Math.sqrt(3)/2}),d1,4).capacity,4)
// A sharp corner sticks out of the arc while a fully rounded one fits.
const capsule=valid({...rect,shape:'u',height:3})
assert.ok(pack(capsule,{w:4,h:3,r:0},1).ok===false)
const cylinder=valid({...rect,shape:'u',height:4})
assert.ok(pack(cylinder,{w:4,h:4,r:2},1).ok)
assert.ok(!pack(cylinder,{w:4,h:4,r:1},1).ok)
for(const cfg of [{shape:'bad'},{shape:'trap'},{shape:'u',height:1.99},{height:0},{top:Infinity},
  {opening:-1},{liner:-.1},{liner:2},{layers:3},{layers:2,separator:10},{wedge:10},
  {shape:'trap',top:1,bottom:10,liner:1},{shape:'u',liner:2}]){
  const g=geometry({...rect,...cfg})
  assert.ok(!g.ok&&g.error)
  assert.ok(!pack(g,d1,2).ok)
}
for(const wire of [{},null,{d:-1},{w:2,h:0},{w:2,h:1,r:.51},{d:NaN},{d:Infinity},{w:1,h:1,r:-.1}]){
  assert.ok(!pack(plain,wire,1).ok)
}
for(const qty of [-1,0,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.ok(!pack(plain,d1,qty).ok)
assert.equal(pack(plain,{d:.02},5000,true).positions.length,300)
assert.equal(pack(plain,{d:.02},100).positions.length,0)
assert.equal(pack(trap,{d:.0005},12,true).positions.length,12)
assert.ok(pack(trap,{d:.0005},12).capped)
const overfilled=pack(trap,d1,500,true)
assert.equal(overfilled.positions.length,overfilled.capacity)
assert.equal(overfilled.positions.filter(v=>v.layer===1).length,overfilled.capacity/2)

// Compare preview coordinates with independent containment and non-overlap
// checks across tapered slots (both directions), U bottoms and both layers.
let seed=47
const random=()=>((seed=seed*16807%2147483647)/2147483647)
const eps=1e-8
function check(g,wire){
  const p=pack(g,wire,2)
  if(p.capacity===0)return
  const qty=Math.min(160,p.capacity)
  const result=pack(g,wire,qty,true)
  assert.ok(result.ok)
  assert.equal(result.positions.length,qty)
  const {top,bottom,height,liner,shape}=g
  for(const [i,pos] of result.positions.entries()){
    const {x,y,w,h,r,layer}=pos
    const {y0,y1}=g.regions[layer-1]
    assert.ok(y-h/2>=y0-eps&&y+h/2<=y1+eps)
    for(const sign of [-1,1]){
      const cornerX=Math.abs(x)+w/2-r,cornerY=y+sign*(h/2-r)
      if(shape==='u'){
        const d=Math.hypot(cornerX,Math.max(0,cornerY-height+top/2))
        assert.ok(d+liner+r<=top/2+eps)
      }else{
        const distance=(height*(top/2-cornerX)+(bottom-top)*cornerY/2)/Math.hypot(height,(bottom-top)/2)
        assert.ok(distance>=liner+r-eps)
      }
    }
    for(let j=0;j<i;j++){
      const other=result.positions[j]
      const a=Math.abs(x-other.x)-w+2*r,b=Math.abs(y-other.y)-h+2*r
      if(r===0)assert.ok(a>=-eps||b>=-eps)
      else assert.ok(Math.hypot(Math.max(a,0),Math.max(b,0))>=2*r-eps)
    }
  }
}
for(let i=0;i<240;i++){
  const g=valid({shape:['rect','trap','u'][i%3],top:2+random()*8,bottom:2+random()*8,
    height:6+random()*10,wedge:random(),separator:random()*.4,liner:random()*.25,layers:1+i%2})
  check(g,{d:.25+random()*2})
  check(g,{w:.6+3*random(),h:.5+random(),r:i%5?random()*.25:0})
}
console.log('Slot geometry, insulation, openings, round/flat packing, preview clearance and invalid inputs passed')
