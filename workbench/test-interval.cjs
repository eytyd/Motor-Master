// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const base=require('./physics.js');
const mm=require('./interval.js');
assert.equal(mm,globalThis.MMInterval);
const {solve,calculate}=mm;
const range=(lo,hi)=>({lo,hi});
const by=(r,id,source='公式')=>r.paths.filter(p=>p.id===id&&p.source===source);
function contains(p,n){
  const e=1e-9*Math.max(1,Math.abs(n));return p.lo<=n+e&&p.hi>=n-e;
}
function expect(r,id,n,source){
  const group=by(r,id,source);
  assert.ok(group.some(p=>contains(p,n)),id+' '+n+' '+JSON.stringify(group.map(x=>[x.lo,x.hi]))+' '+r.issues.join('；'));
}
const leaves=p=>p.deps.length?p.deps.flatMap(leaves):[p.id];
function validate(r){
  const seen=new Set();
  function visit(p,above=new Set()){
    assert.ok(!above.has(p.id),'循环 '+p.id);
    assert.ok(base.fields[p.id]&&Number.isFinite(p.lo)&&Number.isFinite(p.hi)&&p.lo<=p.hi,p.id);
    assert.ok(p.rule&&p.formula&&p.note&&Array.isArray(p.deps),p.id);
    assert.equal(p.source==='输入',!p.deps.length);
    for(const a of p.deps){assert.ok(seen.has(a));visit(a,new Set([...above,p.id]));}
  }
  for(const p of r.paths){visit(p);seen.add(p);}
}
let seed=128931;
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
const discrete=new Set(['POLES','M','Q','NWIRE','PP','IM_Q2']);
let tested=0;
for(const spec of base.calculators){
  const scalar=base.calculate(spec.id,spec.example);
  const all={...spec.example,...Object.fromEntries(scalar.results.map(n=>[n.id,n.value]))};
  const r=calculate(spec.id,spec.example);
  validate(r);
  assert.deepEqual(r.issues,[],spec.id+' '+r.issues);
  for(const p of scalar.results)if(p.kind==='公式')expect(r,p.id,p.value);
  for(const id of Object.keys(spec.example)){
    const v={...all};delete v[id];
    const reverse=calculate(spec.id,v);
    expect(reverse,id,all[id]);
  }
  const wide=Object.fromEntries(Object.entries(spec.example).map(([k,v])=>[k,discrete.has(k)||v===0?v:range(v*.98,v*1.02)]));
  const interval=calculate(spec.id,wide);
  validate(interval);
  for(let i=0;i<48;i++){
    const point=Object.fromEntries(Object.entries(wide).map(([k,x])=>[k,typeof x==='number'?x:x.lo+rnd()*(x.hi-x.lo)]));
    const out=base.calculate(spec.id,point);
    for(const p of out.results)if(p.kind==='公式'){expect(interval,p.id,p.value);tested++;}
  }
}
const example=Object.freeze({PN:range(5400,5600),NN:range(1435,1450),FN:50,POLES:4,FRAME:'132S',UN:380,INOM:range(11.4,11.65),PFN:0.84,ETAN:0.86});
const r=solve(example,'im3');
validate(r);assert.deepEqual(r.issues,[]);
assert.equal(by(r,'FRAME','输入').length,0);
const two=by(r,'TN');
assert.equal(two.length,2);
assert.ok(two.some(p=>leaves(p).sort().join(' ')==='NN PN'));
assert.ok(two.some(p=>leaves(p).sort().join(' ')==='ETAN INOM NN PFN UN'));
assert.equal(by(r,'PN','输入').length,1);
assert.equal(by(r,'PN').length,1);
assert.equal(by(solve({...example,PFN:undefined},'im3'),'TN').length,1);
assert.equal(by(solve({...example,PFN:undefined,PN:undefined},'im3'),'TN').length,0);
assert.equal(by(solve(example,'im3'),'TN').length,2);
expect(r,'IM_F2_N',50-1450*2/60);
for(let i=0;i<300;i++){
  const n=1435+15*rnd();
  assert.ok(contains(two[0],(5400+200*rnd())*60/(2*Math.PI*n)));
  assert.ok(contains(two[1],Math.sqrt(3)*380*(11.4+.25*rnd())*.84*.86*60/(2*Math.PI*n)));
}
const conflict=solve({...example,PN:9000},'im3');
assert.ok(conflict.issues.length);assert.ok(by(conflict,'TN').length===2);
const dc=solve({UDC:range(23,25),IDC:range(1,2),N:range(2800,3200)},'dc');
validate(dc);expect(dc,'PDC',23);expect(dc,'PDC',50);
expect(dc,'T_MAX',50*60/(2*Math.PI*2800),'界限');
assert.ok(!dc.paths.some(x=>['PIN','T','POUT','PN','NN'].includes(x.id)));
const guess=solve({FN:50,NN:range(1420,1470)},'im3');
validate(guess);expect(guess,'POLES',4,'候选');expect(guess,'IM_SN_RATED',.04,'候选');
assert.equal(by(guess,'POLES').length,0);
assert.equal(by(solve({NN:1450,F:50},'im3'),'POLES','候选').length,0);
expect(solve({UN:220,INOM:5,ETAN:0.8,PFN:0.75},'im1'),'PN',660);
expect(solve({POLES:4,FN:range(48,50)},'pmsm'),'NN',1440);
assert.ok(solve({M:1,UN:220,INOM:5},'im3').issues.length);
const d=solve({POLES:range(3,7),Q:range(35.2,36.2)},'im3');
assert.deepEqual(by(d,'POLES','输入').map(p=>[p.lo,p.hi]),[[4,6]]);
assert.equal(by(d,'Q','输入')[0].lo,36);
const zero=calculate('shaft',{N:range(0,1200),POUT:1200});
assert.ok(!by(zero,'T').length&&zero.tips.length);
const crossing=calculate('resistance',{R20:1,RPH:1.1,TEMP:range(15,35)});
assert.ok(!by(crossing,'ALPHA20').length&&crossing.tips.length);
const negative=calculate('resistance',{R20:1,ALPHA20:0.004,TEMP:range(-20,30)});
expect(negative,'RPH',.84);expect(negative,'RPH',1.04);
const gap=calculate('gap',{DI:range(100,101),DR:range(98,99)});
expect(gap,'GAP',.5);expect(gap,'GAP',1.5);
for(const vals of [{PN:NaN},{NN:range(10,1)},{IM_S:3},{POLES:3},{M:2.3},{DR:102,DI:100},{ETA:range(.8,1.2)},{F:50,N:1600,POLES:4}])assert.ok(solve(vals,'im3').issues.length,JSON.stringify(vals));
const dense=Object.fromEntries(Object.keys(base.fields).map(id=>[id,id==='POLES'?4:id==='M'?3:1]));
const stress=solve(dense,'im3');
validate(stress);
assert.ok(stress.paths.length<400);
assert.ok(stress.tips.some(t=>t.includes('限制')));
const start=performance.now();
for(let i=0;i<100;i++)solve(example,'im3');
const ordinary=(performance.now()-start)/100;
const end=performance.now();
for(let i=0;i<15;i++)solve(dense,'im3');
const full=(performance.now()-end)/15;
console.log(base.calculators.length+' 个计算器，随机包络校验 '+tested+' 项。常规 '+ordinary.toFixed(2)+' ms/次，密集输入 '+full.toFixed(2)+' ms/次。');
