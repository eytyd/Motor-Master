// SPDX-License-Identifier: GPL-3.0-only
/* node workbench/test-catalog-ranges.cjs [本地 Motor Master.html]
 * 默认测试只用人为构造的数据，不要求联网或安装资料库。 */
'use strict'
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const {estimate}=require('./catalog-ranges.js')
const browser={}
vm.runInNewContext(fs.readFileSync(require.resolve('./catalog-ranges.js'),'utf8'),browser)
assert.equal(typeof browser.MMCatalogRanges.estimate,'function')
const base={source:'C01',topic:'M3BP IE3',coolingCode:'IC411',poles:4,nominalRPM:1500,
  nMinRPM:1400,nMaxRPM:1480,pMinKW:1,pMaxKW:10}
const fit={...base,id:'F1',key:'INOM',name:'额定线电流',unit:'A',n:20,levels:10,a:2,b:1,
  ratio10:0.8,ratio90:1.2,p90Error:18,relation:{operator:'power_law',input:'PN',scaleInput:0.001,
    inputMinW:1000,inputMaxW:10000}}
const stat={...base,id:'S1',key:'ETAN',name:'额定效率',unit:'%',n:5,lo:75,hi:95,p10:80,p90:90,
  pMinKW:3,pMaxKW:6,powerExtentW:[3000,6000]}
const exp={fits:[fit,
  {...fit,id:'F2',key:'IM_S',name:'额定转差率',unit:'%',a:10,b:-1},
  {...fit,id:'F3',key:'X_C_LOSSR',name:'损耗比',unit:'%',a:50,b:-1},
  {...fit,id:'F4',key:'J',name:'惯量',unit:'kg·m²',p90Error:34}],
  stats:[stat,
    {...stat,id:'S2',key:'INOM',name:'额定线电流',unit:'A',lo:5,hi:15,p10:6,p90:13},
    {...stat,id:'S3',key:'COSPHI',name:'基波位移因数',unit:'1',lo:0.7,hi:0.9,p10:0.75,p90:0.86},
    {...stat,id:'S4',key:'J',name:'惯量',unit:'kg·m²',n:3,lo:0.05,hi:0.2,p10:null,p90:null}]}
const k={PN:5000,POLES:4,FN:50}
const snapshot=JSON.stringify([exp,k])
const run=(v={},opts={},data=exp)=>estimate(data,{...k,...v},'im3',opts)
const get=(rows,id)=>rows.find(x=>x.id===id)
const almost=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,'实际 '+x+'，应为 '+y)
const expected=(rows,id,lo,hi,ref)=>{
  const row=get(rows,id)
  assert.ok(row,id)
  almost(row.lo,lo)
  almost(row.hi,hi)
  assert.deepEqual(row.refs,[ref])
}
const rows=run()
assert.equal(rows.length,7)
assert.equal(new Set(rows.map(x=>x.id)).size,rows.length)
assert.ok(rows.every(x=>x.grade&&x.reason&&x.formula&&x.note.includes('M3BP')&&x.n))
assert.ok(!get(rows,'PFN')&&!get(rows,'IM_S'))
expected(rows,'INOM',8,12,'F1')
expected(rows,'IM_SN_RATED',0.016,0.024,'F2')
expected(rows,'NN',1464,1476,'F2')
expected(rows,'TN',150000/(Math.PI*1476),150000/(Math.PI*1464),'F2')
expected(rows,'ETAN',1/1.12,1/1.08,'F3')
expected(rows,'COSPHI',0.75,0.86,'S3')
expected(rows,'J',0.05,0.2,'S4')
assert.equal(get(rows,'J').grade,'低')
assert.equal(get(rows,'INOM').grade,'较低')
assert.equal(get(run({MODEL:'ABB M3BP 132',UN:400,ICCODE:'IC411'}),'INOM').grade,'中等')
assert.ok(run({PP:2,POLES:undefined}).length)
assert.ok(run({NN:1450,POLES:undefined}).every(x=>!['NN','TN','IM_SN_RATED'].includes(x.id)))
assert.ok(!get(run({INOM:{lo:10,hi:11}}),'INOM'))
assert.ok(!get(run({ETAN:0.9}),'ETAN'))
const lower=run({UN:380})
expected(lower,'ETAN',0.8,0.9,'S1')
assert.ok(lower.every(x=>x.grade==='低'&&x.reason.includes('380 V')&&x.refs[0].startsWith('S')))
assert.ok(!get(lower,'INOM'))
const intervals=run({PN:{lo:4000,hi:5000}})
expected(intervals,'INOM',6.4,12,'F1')
expected(intervals,'NN',1455,1476,'F2')
expected(intervals,'TN',120000/(Math.PI*1476),150000/(Math.PI*1455),'F2')
assert.equal(get(run({PN:{lo:2500,hi:5000}}),'J'),undefined)
for(const bad of [{PN:null,PN_MAX:5000},{PN:0},{PN:NaN},{PN:{lo:5000,hi:4000}},
  {PN:{lo:5000,hi:10001}},{PN:{lo:999,hi:5000}},{POLES:null},{POLES:6},{POLES:{lo:4,hi:6}},
  {PP:3},{M:1},{FN:60},{UN:230},{NN:1500},{NS_N:3000},{ICCODE:'IC71W'},
  {MODEL:'Y2'},{MAKER:'OTHER'},{IECODE:'IE2'}])assert.deepEqual(run(bad),[])
for(const opt of [{experience:false},{series:'Y2'},{rotor:'outer'}])assert.deepEqual(run({},opt),[])
for(const kind of ['im1','pmsm','syn','dc','linear','axial','bldc','step','unknown'])
  assert.deepEqual(estimate(exp,k,kind),[])
for(const bad of [{levels:7},{ratio10:null},{n:1},{b:NaN},{unit:'kA'},{p90Error:31},{topic:'Other'},
  {relation:{...fit.relation,input:'POUT'}},{relation:{...fit.relation,inputMaxW:4500}}])
  assert.deepEqual(run({},{},{fits:[{...fit,...bad}]}),[])
assert.deepEqual(run({},{},{stats:[{...stat,n:1},{...stat,p10:null},{...stat,p10:92}]}),[])
const pm={stats:[{...stat,source:'C04',topic:'M2BJX IE5',poles:6}]}
const pmRun=v=>estimate(pm,{PN:5000,NN:1500,...v},'pmsm')
expected(pmRun({UN:365,FN:75}),'ETAN',0.8,0.9,'S1')
assert.deepEqual(pmRun({FN:50}),[])
assert.deepEqual(pmRun({UN:400}),[])
assert.deepEqual(pmRun({POLES:4}),[])
const rel={stats:[{...stat,source:'C03',topic:'M3AL / M3BL IE5'}]}
assert.deepEqual(estimate(rel,k,'syn'),[])
assert.ok(estimate(rel,{...k,MODEL:'M3BL'},'syn').length)
const water={stats:[{...stat,source:'C02',topic:'M3LP IE2',coolingCode:'IC71W'}]}
assert.deepEqual(run({},{},water),[])
assert.ok(run({UN:690},{},water).length)
assert.deepEqual(run({UN:690,ICCODE:'IC411'},{},water),[])
assert.equal(JSON.stringify([exp,k]),snapshot)

// 可选真实目录回归检查。仅访问指定文件中的 JSON，不执行其中的脚本。
if(process.argv[2]){
  const page=fs.readFileSync(process.argv[2],'utf8')
  const real=JSON.parse(page.match(/<script[^>]+id=["']records["'][^>]*>([\s\S]*?)<\/script>/)[1]).exp
  const measured=run({PN:5500},{},real)
  assert.ok(['INOM','MASS','ETAN','J','COSPHI','NN','IM_SN_RATED','TN'].every(id=>get(measured,id)))
  assert.equal(get(measured,'NN').n,get(measured,'TN').n)
  assert.ok(get(measured,'NN').hi<1500&&get(measured,'NN').lo>1400)
  assert.ok(get(measured,'ETAN').hi<1&&get(measured,'ETAN').lo>0.75)
  assert.ok(get(measured,'INOM').lo>8&&get(measured,'INOM').hi<15)
  assert.ok(get(measured,'TN').lo>34&&get(measured,'TN').hi<40)
  assert.ok(get(run({PN:5500,UN:380},{},real),'TN').grade==='低')
}
console.log('目录回归、统计分档、单位换算与适用条件校验通过')
