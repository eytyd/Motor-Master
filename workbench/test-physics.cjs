// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert = require('node:assert/strict');
const api = require('./physics.js');
const {fields, solve, calculators, calculate} = api;
assert.equal(globalThis.MWPhysics, api);

function index(out) {
  assert.ok(Array.isArray(out.issues) && Array.isArray(out.tips));
  const result = {};
  for (const x of out.results) {
    assert.ok(!result[x.id], '重复结果 '+x.id);
    assert.ok(fields[x.id] && x.formula && x.inputs.every(id => fields[id]), x.id);
    assert.ok(['公式','候选','界限'].includes(x.kind), x.kind);
    assert.ok(Number.isFinite(x.value), x.id);
    result[x.id] = x;
  }
  return result;
}
function check(out, expected, kind='公式') {
  assert.deepEqual(out.issues, []);
  const got = index(out);
  for (const [id,n] of Object.entries(expected)) {
    assert.equal(got[id]?.kind, kind, id+' '+JSON.stringify(out));
    assert.ok(Math.abs(got[id].value-n)<=1e-8*Math.max(1,Math.abs(n)), id+' '+got[id].value+' vs '+n);
  }
  return got;
}
function absent(result,...ids) {for(const id of ids) assert.equal(result[id],undefined,id);}
assert.ok(calculators.length>=12);
assert.equal(calculators.length, new Set(calculators.map(c=>c.id)).size);
for(const c of calculators) {
  assert.ok(c.fields.every(id=>fields[id]?.unit && fields[id]?.label), c.id);
  assert.ok(Object.keys(c.example).every(id=>c.fields.includes(id)),c.id);
  const got = check(calculate(c.id,c.example),{});
  assert.ok(Object.keys(got).length,c.id);
  const vals = {...c.example,...Object.fromEntries(Object.values(got).map(r=>[r.id,r.value]))};
  for (const id of Object.keys(c.example)) {
    const rev={...vals};delete rev[id];
    check(calculate(c.id,rev),{[id]:c.example[id]});
  }
  index(calculate(c.id,Object.fromEntries(c.fields.map(id=>[id,0]))));
}
assert.ok(calculate('bogus',{}).issues.length);
const nameplate={PN:7500,NN:1450,FN:50,UN:380,ETAN:0.91,PFN:0.84};
let out=solve(Object.freeze(nameplate),'im3');
const current=7500/(Math.sqrt(3)*380*0.91*0.84);
let got=check(out,{INOM:current,TN:7500*60/(2*Math.PI*1450),PIN_N:7500/0.91});
check(out,{POLES:4,NS_N:1500,IM_SN_RATED:1/30},'候选');
absent(got,'IM_F2_N','N','PIN','T','W','ETA','POUT','IM_S');
check(solve({...nameplate,POLES:4},'im3'),{PP:2,NS_N:1500,IM_F2_N:50/30});
check(solve({UN:380,INOM:current,ETAN:0.91,PFN:0.84,TN:got.TN.value},'im3'),{PN:7500,NN:1450});
check(solve({UN:220,INOM:5,ETAN:0.8,PFN:0.75},'im1'),{PN:660,PIN_N:825});
check(solve({UN:24,INOM:2,ETAN:0.8,NN:3000},'dc'),{PN:38.4,PIN_N:48});
check(solve({POLES:8,FN:200,PN:2500},'pmsm'),{NN:3000,TN:2500/(100*Math.PI)});
check(solve({FN:100,NN:1500},'syn'),{PP:4,POLES:8});
check(solve({F:60,POLES:4,N:1728},'im3'),{NS:1800,IM_S:0.04,IM_F2:2.4});
check(solve({FN:50,POLES:4,IM_SN_RATED:0.05},'im3'),{NN:1425});
check(solve({UN:400,INOM:10},'im3'),{PN_MAX:4000*Math.sqrt(3)},'界限');
got=check(solve({UN:400,INOM:10,PN:5000},'im3'),{PROD_N:5000/(4000*Math.sqrt(3))});
absent(got,'ETAN','PFN','PIN_N');
check(solve({UL:230,IL:4,PF:0.8,ETA:0.75},'im1'),{POUT:552,PIN:736});
check(solve({DI:130,DR:129,DS:200},'im3'),{GAP:0.5,SPLIT:0.65});
check(solve({DR:129,GAP:0.5},'im3'),{DI:130});
for (const kind of ['dc','bldc','unknown']) {
  out=solve({UDC:24,IDC:2,N:3000},kind);
  got=check(out,{PDC:48,W:100*Math.PI});
  check(out,{POUT_MAX:48,T_MAX:48/(100*Math.PI)},'界限');
  absent(got,'PIN','POUT','T','PN','TN','NN');
}
check(solve({DC_UA:24,DC_IA:2,N:3000},'dc'),{DC_PA:48});
check(solve({UDC:24,IDC:2,ETADRV:0.9,ETA:0.8},'bldc'),{PIN:43.2,POUT:34.56,ETASYS:0.72});
absent(index(solve({UN:24,INOM:2,NN:3000},'bldc')),'PIN_N','PN','TN');
absent(index(solve({NN:1450,F:50},'im3')),'POLES','IM_S');
absent(index(solve({FN:50,NN:1500},'im3')),'POLES','IM_SN_RATED');
absent(index(solve({POLES:4,FN:50},'step')),'NN','NS_N');
got=check(solve({N:0,UDC:24,IDC:2},'dc'),{POUT:0,W:0});
absent(got,'T','T_MAX');
check(solve({N:0,POLES:4,F:50},'im3'),{IM_S:1,IM_F2:50});
for(const v of [{N:0,POUT:100},{POLES:3},{POLES:4,PP:4},{FN:50,POLES:4,NN:1600},{PN:1000,NN:1000,TN:1},{UN:380,INOM:1,PN:5000},{ETAN:92},{DI:10,DR:15},{GAP:2,DI:130,DR:129},{PN:NaN},{UDC:Infinity},{IL:-1},{POUT:60,PIN:50},{PN:'100'}]){
  const response=solve(v,'im3');
  index(response);assert.ok(response.issues.length,JSON.stringify(v));
}
check(calculate('gear',{RATIO:10,ETAG:0.9,NLOAD:120,TLOAD:90}),{N:1200,T:10});
check(calculate('inertia',{RATIO:5,JLOAD:0.25,J:0.01,JTR:0.002}),{JREF:0.01,JTOT:0.022});
check(calculate('radius',{MROT:2,RGYR:40}),{J:0.0032});
check(calculate('efficiency',{PLOSS:200,ETA:0.8}),{PIN:1000,POUT:800});
console.log('通过字段、正反算、边界与冲突测试，共 '+calculators.length+' 个计算器、'+Object.keys(fields).length+' 个字段。');
