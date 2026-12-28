// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const design = require('./design.js');
const {solve,fields,defaults,example}=design;
const env={};
vm.runInNewContext(fs.readFileSync(require.resolve('./design.js'),'utf8'),env);
assert.equal(JSON.stringify(env.MWDesign.solve(example)),JSON.stringify(solve(example)));
assert.equal(design,globalThis.MWDesign);
assert.equal(fields.length,new Set(fields.map(f=>f.id)).size);
for (const key of ['UN','NN','PN','TN','TPEAK','ILIM']) {
  assert.ok(fields.some(f=>f.id===key));
  assert.ok(!(key in defaults));
}
const find=(block,part)=>block.metrics.find(row=>row.label.includes(part));
const value=(block,part)=>find(block,part)?.value;
const solveCase=(changes={})=>solve({...example,...changes});
const [d,g]=solveCase().plans;
assert.equal(solve({}).plans.length,0);
assert.equal(value(solveCase(),'负载轴连续功率'),'62.83');
assert.equal(value(d,'连续转矩'),'2');
assert.equal(value(d,'连续轴功率'),'62.8');
assert.equal(value(d,'Ø40 mm'),'53.05');
assert.equal(value(d,'Ø60 mm'),'23.58');
assert.equal(value(g,'连续转速'),'3000');
assert.equal(value(g,'连续转矩'),'0.211–0.235');
assert.equal(value(g,'连续轴功率'),'66.1–73.9');
assert.equal(value(g,'连续损耗'),'3.3–11.1');
assert.ok(g.options.some(s=>s.includes('250 Hz')));
assert.equal(value(solve({PN:20*Math.PI,NN:300}),'连续转矩'),'2');
assert.equal(value(solve({PN:20*Math.PI,TN:2}),'连续转速'),'300');
assert.equal(value(solve({PN:'',TN:'2',NN:'300'}),'连续功率'),'62.83');
assert.equal(solveCase({PN:62.8}).issues.length,0);
assert.equal(solveCase({PN:100}).plans.length,0);
assert.ok(solveCase({ILIM:1}).plans.every(p=>p.status==='违反'));
assert.ok(solveCase({ILIM:1}).issues.some(s=>s.includes('母线')));
assert.deepEqual(solveCase({ILIM:1.35}).plans.map(p=>p.status),['有条件','违反']);
assert.ok(solveCase({ILIM:1.45}).plans[1].checks.some(c=>c.text.includes('仅部分')));
assert.equal(solveCase({ILIM:1.5,EDRIVE:80}).plans[0].status,'违反');
assert.equal(solveCase({NMAX:2999}).plans[1].status,'违反');
assert.ok(solveCase({FMAX:95}).plans[1].options.some(s=>s.includes('24 槽 2 极')));
assert.equal(solveCase({FMAX:49}).plans[1].status,'违反');
assert.equal(solveCase({FMAX:50}).plans[1].status,'有条件');
assert.equal(solveCase({DRMAX:40,LFEMAX:53}).plans[0].status,'违反');
assert.equal(solveCase({DRMAX:40,LFEMAX:54}).plans[0].status,'有条件');
const constrained=solveCase({DRMAX:50,LFEMAX:35}).plans[0];
assert.equal(value(constrained,'Ø50 mm'),'33.95');
assert.ok(find(constrained,'Ø40 mm').note.includes('排除'));
assert.equal(solveCase({DR1:40,DR2:40}).plans[0].metrics.filter(m=>m.label.includes('叠长')).length,1);
const [pd,pg]=solveCase({TPEAK:6,NPK:80,TPK:1,SHEARPK:30,IPKLIM:3}).plans;
assert.equal(value(pd,'Ø40 mm'),undefined);
assert.equal(value(pd,'峰值所需切向应力'),'30');
assert.equal(value(pd,'峰值点轴功率'),'50.3');
assert.equal(value(pg,'峰值转矩'),'0.632–0.706');
assert.equal(value(pg,'峰值时电机转速'),'800');
assert.equal(value(solveCase({TPEAK:6}).plans[0],'峰值所需切向应力'),'45');
assert.equal(value(solveCase({TPEAK:6}).plans[0],'峰值点轴功率'),undefined);
assert.equal(solveCase({TPEAK:6,NPK:80,IPKLIM:1}).plans[0].status,'违反');
assert.equal(value(solveCase({NN:0}).plans[1],'连续转矩'),undefined);
assert.equal(value(solveCase({NN:0}),'连续功率'),'0');
assert.equal(solveCase({NN:0}).plans[0].status,'待核实');
assert.equal(solveCase({NN:0,ILIM:0}).plans[0].status,'违反');
assert.equal(solveCase({SHEAR:''}).plans[0].metrics.some(m=>m.label.includes('叠长')),false);
assert.equal(solveCase({RATIO:null}).plans[1].status,'待核实');
assert.equal(solveCase({GMIN:90,GMAX:90}).plans[1].status,'有条件');
assert.equal(solveCase({ROUTE:'direct',GMAX:0}).plans.length,1);
assert.equal(solveCase({ROUTE:'gear'}).plans.length,1);
for (const x of [{NN:0,PN:5},{TN:-1},{RATIO:1},{GMAX:84},{TN:NaN},{ILIM:Infinity},{SHEAR:0},{TPEAK:1},{ROUTE:'bad'}])
  assert.ok(solveCase(x).issues.length);
let cases=0;
for (const TN of [undefined,0,2]) for (const NN of [undefined,0,300])
for (const PN of [undefined,0,62.83]) for (const TPEAK of [undefined,0,6])
for (const ILIM of [undefined,0,2]) for (const UN of [undefined,0,48]) {
  const result=solve({TN,NN,PN,TPEAK,ILIM,UN});
  assert.doesNotMatch(JSON.stringify(result),/NaN|Infinity|undefined/);
  for (const plan of result.plans) {
    assert.notEqual(plan.status,'通过');
    for (const c of plan.checks) assert.ok(['通过','违反','有条件','待核实'].includes(c.status));
  }
  cases++;
}
console.log('MWDesign 验证完成，含 '+cases+' 组空缺、零值和功率组合。');
