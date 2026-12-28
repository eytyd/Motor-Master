// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const P=require('./physics.js');
const I=require('./interval.js');
const J=require('./joint.js');
const outer={rotor:'outer'},inner={rotor:'inner'};
const kind='bldc';
const r=(lo,hi)=>({lo,hi});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
const path=(out,id)=>out.paths.find(p=>p.id===id&&p.source==='公式');
const value=(out,id)=>out.results.find(p=>p.id===id)?.value;
const contains=(p,x)=>assert.ok(p&&p.lo<=x+1e-8&&p.hi>=x-1e-8,'range for '+x+' missing in '+JSON.stringify(p));
const sizes={DS:50,DRI:51,DAVG:50.5,GAP:.5};
const keys=Object.keys(sizes);
const pairs=keys.flatMap((a,i)=>keys.slice(i+1).map(b=>[a,b]));
for(const pair of pairs){
  const input=Object.fromEntries(pair.map(id=>[id,sizes[id]]));
  const p=P.solve(input,kind,outer),f=I.solve(input,kind,outer),j=J.solve(input,kind,f);
  assert.deepEqual([...p.issues,...f.issues,...j.issues],[]);
  assert.equal(j.status,'converged');
  for(const id of keys){
    if(pair.includes(id))continue;
    near(value(p,id),sizes[id]);
    const node=path(f,id);
    near(node.lo,sizes[id]);near(node.hi,sizes[id]);
    assert.match(node.note,/外转子/);
    assert.deepEqual(node.deps.map(d=>d.id).sort(),pair.slice().sort());
    near(j.ranges[id].lo,sizes[id]);near(j.ranges[id].hi,sizes[id]);
  }
}
const contaminated={DS:50,DRI:51,DI:80,DR:78,SPLIT:.35,Q:12,POLES:14};
for(const machine of ['bldc','pmsm','im3','im1','syn','dc','step','unknown']){
  const f=I.solve(contaminated,machine,outer);
  const p=P.solve(contaminated,machine,outer);
  const j=J.solve(contaminated,machine,null,outer);
  assert.deepEqual([...p.issues,...f.issues,...j.issues],[],machine);
  near(path(f,'GAP').lo,.5);near(value(p,'GAP'),.5);near(j.ranges.GAP.hi,.5);
  for(const id of ['DI','DR','SPLIT']){
    assert.ok(!f.paths.some(n=>n.id===id));
    assert.equal(j.ranges[id],undefined);
  }
  if(['im1','im3','syn','pmsm','bldc'].includes(machine)){
    for(const [id,n] of [['SLOTPITCH',12],['POLEPITCH',14]]){
      near(path(f,id).lo,50*Math.PI/n);
      near(value(p,id),50*Math.PI/n);near(j.ranges[id].hi,50*Math.PI/n);
      const rev=I.solve({[id]:50*Math.PI/n,Q:12,POLES:14},machine,outer);
      near(path(rev,'DS').hi,50);assert.equal(path(rev,'DI'),undefined);
    }
  }
}
for(const o of [undefined,inner]){
  const input={DS:80,DRI:81,DI:40,DR:38,Q:12,POLES:14};
  const f=I.solve(input,kind,o),j=J.solve(input,kind,null,o);
  near(path(f,'GAP').lo,1);near(path(f,'DAVG').lo,39);
  near(path(f,'SPLIT').lo,.5);near(path(f,'SLOTPITCH').lo,40*Math.PI/12);
  assert.equal(j.ranges.DRI,undefined);near(j.ranges.GAP.lo,1);
  assert.ok(!f.paths.some(n=>n.id==='DRI'));
}
for(const k of ['axial','linear']){
  const f=I.solve(contaminated,k,outer);
  const j=J.solve(contaminated,k,null,outer);
  assert.equal(value(P.solve(contaminated,k,outer),'GAP'),undefined);
  for(const id of [...keys,'DI','DR','SPLIT','SLOTPITCH','POLEPITCH']){
    assert.ok(!f.paths.some(n=>n.id===id));assert.equal(j.ranges[id],undefined);
  }
}
for(const invalid of [{DRI:50,DS:50},{DRI:40,DS:50},{DS:0,DRI:1},{DRI:0},
                      {DRI:2,GAP:1},{DS:50,DRI:51,GAP:.4},{GAP:.6,DAVG:.5},
                      {DRI:51,DAVG:20},{DAVG:49,DS:50}]){
  assert.ok(P.solve(invalid,kind,outer).issues.length,JSON.stringify(invalid));
  assert.ok(I.solve(invalid,kind,outer).issues.length,JSON.stringify(invalid));
  assert.equal(J.solve(invalid,kind,null,outer).status,'infeasible',JSON.stringify(invalid));
}
const overlap={DS:r(49,53),DRI:r(48,51)};
const trimmed=I.solve(overlap,kind,outer);
near(path(trimmed,'GAP').lo,0);near(path(trimmed,'GAP').hi,1);
assert.match(path(trimmed,'GAP').note,/极限端点/);
near(path(trimmed,'DAVG').lo,49);near(path(trimmed,'DAVG').hi,51);
const disjoint={DS:r(51,52),DRI:r(49,51)};
assert.ok(I.solve(disjoint,kind,outer).issues.some(x=>x.includes('外转子')));
assert.equal(J.solve(disjoint,kind,null,outer).status,'infeasible');
const reduced=J.solve({DS:r(48,53),DRI:51,GAP:r(.25,.5)},kind,null,outer);
near(reduced.ranges.DS.lo,50);near(reduced.ranges.DS.hi,50.5);
assert.ok(reduced.steps.some(s=>s.formula==='DRI = DS + 2 × GAP'));
// Check every inverse pair against feasible points near the open boundaries.
for(let i=1;i<=30;i++){
  const DS=i/10,GAP=(31-i)/10,point={DS,GAP,DRI:DS+2*GAP,DAVG:DS+GAP};
  for(const pair of pairs){
    const input=Object.fromEntries(pair.map(id=>[id,r(Math.max(.01,point[id]-.7),point[id]+1)]));
    const f=I.solve(input,kind,outer),j=J.solve(input,kind,f,outer);
    assert.deepEqual([...f.issues,...j.issues],[]);
    for(const id of keys){
      if(!pair.includes(id))contains(path(f,id),point[id]);
      contains(j.ranges[id],point[id]);
    }
  }
}
near(value(P.calculate('gapOuter',contaminated),'GAP'),.5);
near(path(I.calculate('gapOuter',contaminated),'GAP').hi,.5);
near(path(I.calculate('gap',contaminated),'GAP').hi,1);
near(path(I.calculate('gapOuter',{GAP:.4,DRI:51}),'DS').hi,50.2);
assert.equal(path(I.calculate('gapOuter',{DI:51,DR:50}),'GAP'),undefined);
assert.equal(path(I.calculate('gap',{DRI:51,DS:50}),'GAP'),undefined);
console.log('内外转子、单边气隙、工作圆节距、区间正反算与联合收缩验证通过。');
