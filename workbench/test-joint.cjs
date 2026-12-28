// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const Joint=require('./joint.js');
const interval=require('./interval.js');
const E=require('./engine.js');
assert.equal(Joint,globalThis.MMJoint);
const R=(lo,hi)=>({lo,hi});
function solve(values,kind='im3',options={}){
  const checked=E.check(values);assert.deepEqual(checked.invalid,{});
  const raw=interval.solve(checked.known,kind);
  const core=E.summary(raw.paths,raw.issues,raw.tips);
  const out=Joint.solve(checked.known,kind,core,options);
  return {out,core};
}
function encloses(d,x,msg){
  const eps=1e-8*Math.max(1,Math.abs(x));
  assert.ok(d&&d.lo<=x+eps&&d.hi>=x-eps,msg+' — '+JSON.stringify(d)+' / '+x);
  if(d?.discrete)assert.ok(d.discrete.includes(x),msg);
}
function one(d,x){encloses(d,x);assert.ok(Math.abs(d.hi-d.lo)<1e-8);}
const data=Object.freeze({PN:R(5400,5600),NN:R(1435,1450),FN:50,UN:380,INOM:R(11.4,11.65),POLES:R(4,8),FRAME:'132S'});
const snapshot=JSON.stringify(data);
const {out,core}=solve(data);
assert.equal(out.status,'converged');
assert.equal(out.converged,true);
assert.equal(out.feasible,null); // convergence alone is not an existence proof
assert.equal(core.byId.NS_N.lo,750);
assert.equal(core.byId.NS_N.hi,1500);
one(out.ranges.NS_N,1500);
one(out.ranges.POLES,4);
one(out.ranges.PP,2);
assert.ok(out.ranges.IM_SN_RATED.lo>core.byId.IM_SN_RATED.lo);
assert.ok(out.ranges.ETAN.lo>0.70);
assert.ok(out.ranges.PFN.lo>0.70);
assert.equal(out.ranges.PFN.hi,1);
assert.equal(out.ranges.ETAN.hi,1);
assert.ok(out.changes.some(x=>x.id==='NS_N'&&x.before.lo===750));
assert.ok(out.steps.some(x=>x.rule==='N.SLIP'));
assert.ok(out.steps.every(s=>s.rule&&s.formula&&Array.isArray(s.inputs)&&s.note&&s.after.lo<=s.after.hi));
assert.deepEqual(out.issues,[]);
assert.equal(JSON.stringify(data),snapshot);
assert.ok(!out.ranges.FRAME);
assert.ok(!out.ranges.POUT);
assert.ok(!out.ranges.N);
const fast=Joint.solve(data,'im3',core,{fast:true});
one(fast.ranges.POLES,4);
assert.equal(fast.boxes,1);
const cleared=Joint.solve({FN:50},'im3',core);
assert.ok(!cleared.ranges.PN&&!cleared.ranges.TN);
assert.equal(cleared.ranges.NN.hi,3000);
assert.equal(Joint.solve({},'im3',core).status,'insufficient');
assert.equal(Joint.solve({FRAME:'90L'},'im3').status,'insufficient');
const filtered=Joint.solve({PN:1000},'im3',{byId:{NN:{nodes:[{source:'样本',id:'NN',lo:700,hi:700}]}}});
assert.ok(!filtered.ranges.NN);
const slots=solve({Q:R(18,40),QSLOT:2,POLES:R(2,8)}).out;
const twoSpeeds=solve({FN:50,NN:1450}).out;
assert.deepEqual(twoSpeeds.ranges.NS_N.segments,[R(1500,1500),R(3000,3000)]);
assert.deepEqual(slots.ranges.Q.discrete,[24,36]);
assert.deepEqual(slots.ranges.POLES.discrete,[4,6]);
assert.ok(slots.excluded.length>0&&slots.excluded.length+slots.survivors===slots.boxes);
assert.ok(slots.steps.some(s=>s.rule==='DOMAIN.UNION'));
assert.ok(slots.excluded.every(x=>x.rule&&x.limits));
const quick=solve({Q:R(18,40),QSLOT:2,POLES:R(2,8)},'im3',{fast:true}).out;
assert.equal(quick.boxes,1);
assert.ok(quick.ranges.Q.lo<=24&&quick.ranges.Q.hi>=36);
one(solve({Q:R(35,37),QSLOT:3,POLES:R(2,8)}).out.ranges.Q,36);
for(const [values,kind] of [
  [{POLES:4,NN:1600,FN:50},'im3'], [{M:1,PN:7500},'im3'],
  [{POLES:R(4,6),Q:17,QSLOT:1},'im3'],
  [{DI:R(89,90),DR:R(90,91)},'im3'], [{DI:120,DR:119,GAP:1},'pmsm'],
  [{PIN:400,POUT:410},'dc'], [{NN:500,TN:1,PN:1000},'im3'],
  [{PN:1800,UN:230,INOM:5},'im1'], [{PN:100,UN:24,INOM:2},'dc'],
  [{N:0,POUT:3},'dc'], [{NN:1400,FN:50,POLES:4},'pmsm']
]){
  const r=solve(values,kind).out;
  assert.equal(r.status,'infeasible',JSON.stringify(values));assert.equal(r.feasible,false);
  assert.ok(r.conflicts.length&&r.conflicts[0].rule&&r.issues.length);
  assert.deepEqual(r.changes,[]);assert.deepEqual(r.ranges,{});
}
const dc=solve({UDC:24,IDC:2,N:3000},'dc').out;
one(dc.ranges.PDC,48);encloses(dc.ranges.POUT,0);encloses(dc.ranges.POUT,48);
assert.ok(Math.abs(dc.ranges.T.hi-48/(100*Math.PI))<1e-10);
assert.ok(!dc.ranges.PN);
const rest=solve({N:0,UDC:24,IDC:2},'dc').out;
one(rest.ranges.POUT,0);assert.ok(!rest.ranges.T);
const zero=solve({N:R(0,100),POUT:R(0,100)},'unknown').out;
assert.ok(!zero.ranges.T);
const ac=solve({UN:220,INOM:5,ETAN:0.8,PFN:0.75},'im1').out;
one(ac.ranges.PN,660);
one(solve({FN:100,NN:1500},'pmsm').out.ranges.POLES,8);
const wind=solve({DWIRE:1,ACOND:Math.PI/2},'im3').out;
one(wind.ranges.NWIRE,2);
const gear=solve({RATIO:5,JLOAD:.25,J:.01,JTR:.002}).out;
one(gear.ranges.JTOT,.022);
let seed=47961;
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
function uncertain(v){return R(v*(1-.08*rnd()),v*(1+.08*rnd()));}
let checked=0;
for(let k=0;k<320;k++){
  const p=1+Math.floor(rnd()*4),f=25+rnd()*55,s=.01+rnd()*.08;
  const n=60*f/p*(1-s),u=200+rnd()*240,i=3+rnd()*80,eta=.72+.23*rnd(),pf=.62+.34*rnd();
  const pin=Math.sqrt(3)*u*i*pf,pout=pin*eta,t=pout/(n*2*Math.PI/60);
  const dr=80+100*rnd(),delta=.2+rnd(),di=dr+2*delta;
  const gt={PP:p,POLES:2*p,FN:f,NN:n,UN:u,INOM:i,ETAN:eta,PFN:pf,PIN_N:pin,PN:pout,TN:t,
    NS_N:60*f/p,IM_SN_RATED:s,IM_F2_N:s*f,DI:di,DR:dr,GAP:delta};
  const values={POLES:R(2,10)};
  for(const key of ['FN','NN','UN','INOM','ETAN','PFN','PN','TN','DI','DR','GAP'])values[key]=uncertain(gt[key]);
  const z=Joint.solve(values,'im3',null,{splits:k%3===0?3:1});
  assert.notEqual(z.status,'infeasible',JSON.stringify([k,z.conflicts,gt]));
  for(const [id,x] of Object.entries(gt)){encloses(z.ranges[id],x,k+' '+id);checked++;}
}
const bench=fast=>{
  const start=performance.now();
  for(let i=0;i<250;i++)Joint.solve(data,'im3',core,{fast});
  return ((performance.now()-start)/250).toFixed(3);
};
console.log('通过联合收缩、分支、撤回、无解、零速及 '+checked+' 项保解检查。样例每次 '+bench(false)+' ms，快速模式 '+bench(true)+' ms。');
