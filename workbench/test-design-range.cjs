// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {solve}=require('./design-range.js');
const base=require('./design.js');
const r=(lo,hi)=>({lo,hi});
const get=(p,label)=>p.metrics.find(m=>m.label.includes(label))?.value;
const example={TN:r(1,3),NN:r(300,600),PN:r(100,115),RATIO:r(6,10),SHEAR:r(12,18),
  DR1:40,DR2:60,UN:r(40,50),ILIM:r(2,2.2),GMIN:r(80,85),GMAX:r(90,95)};
const env={};
for (const id of ['./design.js','./design-range.js'])
  vm.runInNewContext(fs.readFileSync(require.resolve(id),'utf8'),env);
const out=solve(example);
assert.equal(JSON.stringify(env.MMDesignRange.solve(example)),JSON.stringify(out));
for (const arg of [{},base.example,{TN:2,PN:10},{ILIM:1,...base.example}])
  assert.deepEqual(solve(arg),base.solve(arg));
const [d,g]=out.plans;
assert.equal(out.issues.length,0);
assert.equal(get(out,'连续功率'),'100–115');
assert.equal(get(out,'连续转矩'),'1.5915–3');
assert.equal(get(out,'连续转速'),'318.3–600');
assert.equal(get(out,'母线连续功率'),'80–110');
assert.equal(get(d,'连续所需 D²L'),'56.289–159.16');
assert.equal(get(d,'Ø40'),'35.18–99.472');
assert.equal(get(g,'连续轴功率'),'105.26–143.75');
assert.equal(get(g,'电机连续转矩'),'0.16753–0.625');
assert.equal(get(g,'电机连续转速'),'1909.8–6000');
assert.equal(get(solve({...example,RATIO:r(1.1,12)}).plans[1],'连续轴功率'),get(g,'连续轴功率'));
assert.equal(d.checks[0].status,'有条件');
assert.equal(solve({...example,UN:40}).plans[0].status,'违反');
assert.equal(solve({...example,ROUTE:'gear',ILIM:2.05}).plans[0].status,'违反');
assert.equal(solve({...example,ILIM:5,EDRIVE:80}).plans[1].checks[0].status,'通过');
assert.equal(solve({...example,ILIM:2.1,EDRIVE:80}).plans[0].status,'违反');
assert.equal(solve({...example,NMAX:1500}).plans[1].status,'违反');
assert.equal(solve({...example,DRMAX:40,LFEMAX:30}).plans[0].status,'违反');
assert.equal(solve({...example,DRMAX:40,LFEMAX:80}).plans[0].status,'有条件');
assert.equal(solve({...example,FMAX:30}).plans[1].status,'违反');
assert.ok(get(solve({...example,NMAX:2500}).plans[1],'必要交集'));
assert.equal(solve({TN:r(1,2),NN:r(100,200),PN:20,DRMAX:40,LFEMAX:32,NMAX:110}).plans[0].status,'违反');
const pk=solve({...example,TPEAK:4,NPK:100,IPKLIM:3,SHEARPK:25,TPK:3});
assert.equal(get(pk,'峰值点机械功率'),'41.8879');
assert.equal(get(pk.plans[1],'峰值时电机转速'),'600–1000');
assert.ok(get(pk.plans[1],'两工况所需'));
assert.equal(get(solve({...example,TPEAK:5}),'峰值点机械功率'),undefined);
assert.equal(get(solve({TN:r(1,3),NN:300,TPEAK:2}),'连续转矩'),'1–2');
assert.equal(get(solve({PN:10,NN:r(0,100)}),'连续转矩'),undefined);
assert.ok(get(solve({PN:10,NN:r(0,100),TPEAK:2}),'连续转矩'));
assert.equal(get(solve({PN:0,NN:r(10,100)}),'连续转矩'),'0');
assert.equal(get(solve({NN:0,TN:r(1,2)}).plans[1],'电机连续转矩'),undefined);
assert.equal(get(solve({...example,UN:r(0,50)}),'理想连续电流'),undefined);
assert.equal(get(solve({...example,SHEAR:null}).plans[0],'叠长'),undefined);
assert.equal(get(solve({...example,RATIO:''}).plans[1],'电机连续转矩'),undefined);
assert.equal(solve({...example,GMIN:r(80,92),GMAX:r(91,95)}).issues.length,0);
for (const invalid of [{TN:r(2,1)},{NN:r(-1,500)},{UN:r(null,20)},{GMIN:r(96,99)},
  {PN:r(248,252)},{PN:0},{NN:0},{DR1:r(30,40)},{RATIO:r(1,2)},{SHEAR:r(0,12)},
  {ILIM:r(NaN,1)},{ILIM:r(10,20),IPKLIM:8},{TPEAK:1}])
  assert.ok(solve({...example,...invalid}).issues.length);
let cases=0;
const vals=[null,0,1,r(0,0),r(0,1),r(1,3)];
for (const TN of vals) for (const NN of vals) for (const PN of vals)
for (const UN of vals) {
  const result=solve({TN,NN,PN,UN,ILIM:r(0,2)});
  assert.doesNotMatch(JSON.stringify(result),/NaN|Infinity|undefined/);
  for (const plan of result.plans) {
    assert.ok(['违反','待核实','有条件'].includes(plan.status));
    for (const c of plan.checks) assert.ok(['违反','待核实','有条件','通过'].includes(c.status));
  }
  cases++;
}
console.log('MMDesignRange 通过单值兼容、区间交叉、工况与 '+cases+' 组边界组合校验。');
