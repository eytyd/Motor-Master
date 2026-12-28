// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const api = require('./measurement-map.js');
const {items,reach} = api;
const interval = require('./interval.js');

assert.equal(api,globalThis.MMMeasureMap);
const browser={};
vm.runInNewContext(fs.readFileSync(require.resolve('./measurement-map.js'),'utf8'),browser);
assert.deepEqual([...browser.MMMeasureMap.reach(['N','T'])].sort(),['N','POUT','T','W']);
assert.equal(Object.keys(items).length,Object.keys(browser.MMMeasureMap.items).length);
for (const [id,v] of Object.entries(items)) {
  assert.match(id,/^[A-Z][A-Z0-9_]*$/);
  assert.ok(Number.isInteger(v.level) && v.level>=1 && v.level<=5);
  assert.ok(v.how.trim() && v.note.trim());
  // BV_MAX is the declared supply rating. Computed power and torque bounds
  // remain terminal results and must never be requested as measurements.
  if (id.endsWith('_MAX')) assert.equal(id,'BV_MAX');
}
for (const id of 'MODEL FRAME MAKER LAYERS PITCH COILS NT KW BRANCH RPH LSTACK IM_Q2 SY_HM DC_SEG SR_NR ST_ANGLE LN_GAP BV_RATED BV_MAX U0 I0 N0 KV0 P0DC LPH TAUE'.split(' ')) {
  assert.ok(items[id],id);
}

function same(values,kind) {
  const actual=reach(Object.keys(values),kind,values);
  const solved=interval.solve(values,kind);
  const expected=solved.paths.filter(p=>['输入','公式'].includes(p.source)).map(p=>p.id);
  assert.deepEqual(actual.sort(),[...new Set(expected)].sort(),kind+' '+JSON.stringify(values));
}
same({PN:7500,NN:1450,UN:400,INOM:15,FN:50,PFN:0.84},'im3');
same({PN:7500,NN:1450,UN:400,INOM:15,FN:50,POLES:4,ETAN:0.88},'im3');
same({F:50,N:1450,POLES:4,IL:8,UL:400,T:20,PF:0.8},'im3');
same({F:50,N:1450},'im3');
same({F:50,IM_F2:2,NS:1500},'im1');
same({NN:1400,FN:50,N:1710,F:60,POLES:4},'im1');
same({UN:230,INOM:3.2,PN:500,PFN:0.9},'im1');
same({UN:230,INOM:3.2,M:3},'im1');
same({UN:230,INOM:3.2,M:{lo:1,hi:3}},'im3');
same({M:3,POLES:8,F:100,T:1.5,UL:110,IL:3,PF:0.8},'pmsm');
same({M:{lo:3,hi:3},F:100,N:1500,UL:400,IL:3},'syn');
same({M:1,UN:230,INOM:3,PP:3,FN:50},'pmsm');
same({UL:110,IL:3,PF:0.8},'pmsm');
same({M:3,UL:110,IL:3,PF:0.8,N:1000,F:100},'bldc');
same({UDC:48,IDC:4,ETADRV:0.9,ETA:0.85,T:2},'bldc');
same({UDC:48,KV:150,KT:0.2,IKT:6},'bldc');
same({KV:300,BV_RATED:44.4,BV_MAX:50.4,U0:45,I0:0.7},'bldc');
const maxima={BIMAX:55,BPMAX:900,BI_KIND:'bus',BP_KIND:'shaft',BI_SEC:30,BP_SEC:15};
for(const id of Object.keys(maxima))assert.equal(items[id].level,1,id);
assert.ok(!items.B_TMAX);
const peak={...maxima,BI_KIND:'motor',BV_MAX:25.2,KV:1200,KT:0.02,N:2600};
const peakReach=reach(Object.keys(peak),'bldc',peak);
for(const id of ['B_TMAX','T_MAX','TEM','T','TN','POUT','PN'])assert.ok(!peakReach.includes(id),id);
same({...maxima,BV_MAX:25.2,KV:1200},'bldc');
for(const BI_KIND of ['bus','phase','motor']){
  for(const BP_KIND of ['bus','shaft']){
    const values={...maxima,BI_KIND,BP_KIND,UDC:24,KT:0.12};
    assert.deepEqual(reach(Object.keys(values),'bldc',values).sort(),['KT','UDC']);
  }
}
same({KV:300,U0:45,N0:13000,I0:{lo:0.6,hi:0.8}},'bldc');
same({N0:13000,KV0:290,P0DC:35},'bldc');
same({P0DC:35,I0:0.8,KV0:290},'bldc');
same({P0DC:0,I0:0},'bldc');
same({U0:45,KV0:290,P0DC:0},'bldc');
for(const kind of ['im1','im3','pmsm','syn','axial']){
  const M=kind==='im1'?1:3;
  same({AC_U0:230,I0:0.4},kind);
  same({AC_U0:230,AC_S0:120,M},kind);
  same({I0:0.4,AC_S0:120,M:{lo:1,hi:3}},kind);
  same({AC_U0:230,I0:0.4,M:M===1?3:1},kind);
  assert.ok(!reach(['UN','I0'],kind).includes('AC_S0'));
  assert.ok(!reach(['U0','I0'],kind).includes('AC_S0'));
  assert.ok(!reach(['AC_U0','I0'],kind).includes('P0DC'));
}
same({DC_U0:24,I0:0.5},'dc');
same({DC_P0:12,I0:0.5},'dc');
same({DC_P0:12,DC_U0:24},'dc');
assert.ok(!reach(['DC_UA','I0'],'dc').includes('DC_P0'));
assert.ok(!reach(['DC_U0','I0'],'bldc').includes('P0DC'));
for(const kind of ['unknown','bldc','pmsm','im1','im3','syn','step','axial','linear']){
  same({RPH:0.1,LPH:0.0001},kind);
  same({LPH:0.0001,TAUE:0.001},kind);
  same({RPH:{lo:0.05,hi:0.1},TAUE:0.001},kind);
}
same({TEM:1.2,IKT:6},'bldc');
same({TEM:0,IKT:0},'bldc');
same({DC_UA:24,DC_KN:200,DC_IA:3,DC_KT:0.1},'dc');
same({ST_ANGLE:1.8,ST_FREQ:4000,ST_MICRO:8},'step');
same({AX_N:1,AX_RO:100,AX_RI:50,AX_SIG:12000},'axial');
same({AX_N:2,AX_RO:100,AX_RI:50,KT:0.45,IKT:16},'axial');
same({M:3,UL:36,IL:10,PF:0.9,Q:12,POLES:8,NN:600},'axial');
same({LN_MASS:10,LN_ACC:3,LN_LOAD:8,LN_V:2,LN_KF:5},'linear');
same({LN_ACC:0,LN_LOAD:8,LN_V:2},'linear');
same({LN_V:0},'linear');
same({LN_V:0,LN_POWER:0},'linear');
same({LN_KF:8,IKT:3,LN_V:2,UDC:48,IDC:2},'linear');
same({LN_FORCE:75,LN_V:0.4,ETASYS:0.75,UDC:20},'linear');
same({PIN:200,ETADRV:0.91,ETASYS:0.72,PLOSS:200-200*0.72/0.91},'unknown');
same({DC_UA:100,DC_IA:25,UN:100,INOM:25,ETAN:0.9,NN:1200},'dc');
same({DC_UA:100,DC_IA:25,UN:100,INOM:25,POLES:4},'step');
same({DI:100,DR:99,DS:200,Q:36,POLES:4,M:3},'im3');
same({DI:100,GAP:0.5,Q:36,POLES:4,M:3},'srm');
same({DI:100,DR:99,Q:36,QSLOT:3,POLES:4,UL:400,IL:10},'pmsm');
same({DR:100,GAP:0.5,DS:170,Q:24,POLES:4,M:3},'syn');
same({PLOSS:12,PIN:100},'unknown');
same({PLOSS:12,POUT:88},'unknown');
same({PLOSS:12,ETA:0.88},'unknown');
same({PN:1500,LOADR:0.9,N:1460},'im3');
same({PN:1500,NN:1470,UL:380,IL:5},'unknown');

assert.deepEqual(reach([]),[]);
assert.deepEqual(reach(['MODEL','MODEL','FRAME','LAYERS','PITCH','COILS','NT','BRANCH']),['MODEL','FRAME','LAYERS','PITCH','COILS','NT','BRANCH']);
assert.ok(!reach(['F','N'],'im3').includes('PP')); // 异步候选不能当成证据
assert.ok(!reach(['PN','UN','INOM'],'im3').includes('ETAN'));
assert.ok(!reach(['PN','NN','TN'],'dc').includes('POUT'));
assert.ok(!reach(['UL','IL','M'],'syn').includes('SAPP'));
assert.ok(!reach(['DC_UA','DC_IA'],'dc').includes('PIN'));
assert.ok(!reach(['N','F'],'step').includes('PP'));
assert.ok(!reach(['ST_ANGLE','ST_FREQ','ST_MICRO'],'step').includes('N'));
assert.ok(!reach(['UDC','KV'],'bldc').includes('N0'));
for(const v of ['UDC','BV_RATED','BV_MAX','U0']){
  const ideal=reach([v,'KV'],'bldc');
  assert.ok(!['N0','N','NN','KV0'].some(id=>ideal.includes(id)));
}
assert.ok(!reach(['U0','N0'],'bldc').includes('KV'));
assert.ok(!reach(['UDC','I0'],'bldc').includes('P0DC'));
assert.ok(!reach(['U0','IDC'],'bldc').includes('P0DC'));
assert.ok(!reach(['U0','I0'],'dc').includes('P0DC'));
assert.ok(!reach(['LPH','RPH'],'dc').includes('TAUE'));
assert.ok(!reach(['LPH','RLL'],'bldc').includes('TAUE'));
assert.ok(!reach(['P0DC','I0'],'bldc',{I0:{lo:0,hi:0.8}}).includes('U0'));
assert.ok(!reach(['KT','IDC'],'bldc').includes('TEM'));
assert.ok(!reach(['KT','IKT'],'bldc').includes('T'));
assert.ok(!reach(['AX_RO','AX_RI','AX_SIG'],'axial').includes('TEM'));
assert.ok(!reach(['DI','DR'],'axial').includes('GAP'));
assert.ok(!reach(['N','T'],'linear').includes('POUT'));
assert.ok(!reach(['N','T','F','POLES'],'syn').includes('IM_S'));
assert.ok(!reach(['PIN','N'],'dc').includes('T_MAX'));
const many = Array.from({length:64},(_,i)=>'EXTRA_'+i);
const all = reach(['UL',...many,'IL','PF','PIN_N'],'im3');
assert.ok(all.includes('PIN') && all.includes('SAPP') && many.every(id=>all.includes(id)));
console.log('测量字段 '+Object.keys(items).length+' 项，浏览器、Node 与公式图一致性测试通过。');
