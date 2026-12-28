// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Synthetic records only. This also runs from the source review archive.
const assert=require('node:assert/strict')
const Advisor=require('./advisor.js'),MapData=require('./measurement-map.js')
const Engine=require('./engine.js'),Joint=require('./joint.js'),Interval=require('./interval.js')
const Plans=require('./candidates.js'),Evidence=require('./evidence.js'),Match=require('./match.js')
const outer={rotor:'outer'},inner={rotor:'inner'}
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y)
const forbidden=['DI','DR','SPLIT']
function solve(v,goal,kind='bldc',db={},options=outer){
  const core=Engine.solve(db,{},v,kind,options)
  // Rotor choice must propagate from the engine even when the caller does
  // not pass options again to the joint solver, candidate list or advisor.
  const joint=Joint.solve(core.known,kind,core)
  const plans=Plans.generate(db,core.known,kind,{joint},core)
  const advice=Advisor.rank(core,kind,joint,plans,{goal})
  return {core,plans,advice}
}
for(const kind of ['im3','im1','pmsm','bldc','syn','dc','step','unknown']){
  const goals=Advisor.goalsFor(kind,'outer')
  for(const id of forbidden)assert.ok(!goals[id])
  for(const id of ['DS','DRI','GAP','DAVG'])assert.ok(goals[id]&&MapData.items[id])
  assert.ok(!Advisor.goalsFor(kind,'inner').DRI)
  const v={DS:50,DI:30,DR:29,SPLIT:.6}
  const {advice,core}=solve(v,'GAP',kind)
  for(const id of forbidden)assert.equal(core.known[id],undefined)
  assert.equal(advice.items[0].id,'DRI',kind)
  assert.ok(advice.items[0].unlock.includes('GAP'))
  assert.ok(!advice.items.some(r=>forbidden.includes(r.id)||r.partners.some(id=>forbidden.includes(id))))
  const converse=solve({DRI:51},'GAP',kind).advice
  assert.equal(converse.items[0].id,'DS')
  assert.match(converse.items[0].note,/气隙侧/)
  const pair=solve({},'GAP',kind).advice
  assert.ok(pair.items.some(r=>r.id==='DS'&&r.partners.includes('DRI')))
  assert.ok(!pair.items.some(r=>r.type==='reference'))
}
for(const kind of ['axial','linear']){
  for(const id of ['GAP','DRI','DS','DI','DR'])assert.ok(!Advisor.goalsFor(kind,'outer')[id])
}
for(const opts of [outer,inner,outer]){
  const sets=opts===outer?[{DS:50,DRI:51},{DS:50,DAVG:50.5},{DRI:51,DAVG:50.5},
    {DS:50,GAP:.5},{DRI:51,GAP:.5},{GAP:.5,DAVG:50.5},{Q:12,POLES:8,DS:50}]:
    [{DI:50,DR:49},{DI:50,GAP:.5},{Q:12,POLES:8,DI:50}]
  for(const v of sets){
    const reachable=MapData.reach(Object.keys(v),'bldc',v,opts).sort()
    const paths=Interval.solve(v,'bldc',opts).paths.filter(n=>['输入','公式'].includes(n.source))
    assert.deepEqual(reachable,[...new Set(paths.map(n=>n.id))].sort())
  }
}
assert.ok(!MapData.reach(['DI','DR'],'im3',{},outer).includes('GAP'))
assert.ok(!MapData.reach(['DS','DRI'],'im3',{},inner).includes('GAP'))
const refined=solve({DS:{lo:49.98,hi:50.02},DRI:{lo:50.98,hi:51.02}},'GAP').advice
for(const id of ['DS','DRI'])near(refined.items.find(r=>r.id===id).effects[0].gain,40)
const pitch=solve({DS:50},'Q').advice.items.find(r=>r.id==='SLOTPITCH')
assert.match(pitch.note,/定子外圆/)
const record=(id,STRUCT,DRI=51)=>({id,type:'无刷直流',category:'永磁无刷',object:'样机',evidence:'假设',locator:id,
  params:{MODEL:'B1',STRUCT,DS:50,DRI,DI:32,DR:30,POLES:8,Q:12}})
const db={samples:[record('A','径向外转子'),record('B','径向内转子'),record('C','形式未记录'),record('D','内转子或外转子')]}
const model={MODEL:'B1'}
const snapshot=JSON.stringify(db)
const {core,plans}=solve(model,'GAP','bldc',db)
assert.deepEqual(core.match.matches.map(m=>m.id),['A'])
assert.deepEqual(Match.find(db,model,'bldc',outer).matches.map(m=>m.id),['A'])
assert.ok(!Match.find(db,model,'bldc',inner).matches.some(m=>['A','D'].includes(m.id)))
assert.ok(!Evidence.collect(db,{},model,'bldc',inner).paths.some(p=>p.rule==='A'||p.id==='DRI'))
for(const id of forbidden)assert.ok(!core.byId[id])
assert.deepEqual(plans.candidates.map(c=>c.sample),['A'])
const fields=plans.candidates[0].fields
near(fields.find(f=>f.id==='GAP').lo,.5)
near(fields.find(f=>f.id==='SLOTPITCH').lo,Math.PI*50/12)
assert.ok(!fields.some(f=>forbidden.includes(f.id)))
assert.equal(JSON.stringify(db),snapshot)
const invalid=solve(model,'GAP','bldc',{samples:[record('bad','外转子',49)]}).plans
assert.equal(invalid.candidates.length,0)
assert.match(invalid.rejected[0].reason,/外转子/)
const im={PN:5500,POLES:4,FN:50,Q:36,DS:130,DRI:131}
const exp={design:[{id:'D0014',key:'GAP'}]}
assert.ok(Evidence.collect({},exp,im,'im3',inner).paths.some(p=>p.rule==='D0014'))
const result=Evidence.collect({},exp,im,'im3',{...outer,series:'Y2'})
assert.deepEqual(result.paths,[])
assert.match(result.tips.join(''),/外转子/)
assert.match(Match.estimate({},im,'im3','Y2',outer).issues.join(''),/外转子/)
const winding=solve(im,'structure','im3').plans
assert.equal(winding.candidates.length,2)
for(const c of winding.candidates){
  assert.ok(!c.fields.some(f=>forbidden.includes(f.id)))
  assert.match(c.assumptions.join(''),/外转子/)
  near(c.fields.find(f=>f.id==='GAP').lo,.5)
}
console.log('内外转子测量建议、区间试算、样本筛选与槽极候选隔离通过。')
