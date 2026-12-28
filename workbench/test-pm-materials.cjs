// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const M=require('./pm-materials.js')
const {example,validate,parseBH,formatBH,serialize,deserialize}=M
const context={}
vm.runInNewContext(fs.readFileSync(require.resolve('./pm-materials.js'),'utf8'),context)
const offline=context.MMPMMaterials
const copy=v=>JSON.parse(JSON.stringify(v))
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' vs '+b)
const table=[[0,0],[.5,45],[1.2,225]]
function rejected(r,pattern){
 assert.equal(r.ok,false)
 assert.equal(r.material,null)
 assert.equal(r.br,null)
 assert.ok(r.errors.length)
 if(pattern)assert.match(r.errors.join(' '),pattern)
}
function badRows(text,line){
 const r=parseBH(text)
 assert.equal(r.ok,false)
 assert.deepEqual(r.bh,[])
 assert.ok(r.errors.length)
 if(line)assert.ok(r.errors.some(t=>t.includes('第 '+line+' 行')),r.errors.join(' '))
}

assert.match(example.name+example.source,/合成/)
assert.match(example.source,/无对应真实牌号/)
assert.equal(example.br20,1.15)
assert.equal(example.alpha,-.11)
assert.equal(example.muR,1.05)
assert.deepEqual(example.bh[0],[0,0])
assert.equal(example.bh.at(-1)[0],2.2)
assert.deepEqual(validate(example),{ok:true,errors:[],material:example,br:1.15})
near(validate(example,120).br,1.15*.89)
near(validate(example,-40).br,1.15*1.066)
near(validate(example,250).br,1.15*.747)
const original=copy(example)
const v=validate({...example,name:'  手动数据  ',source:'  样机一\n第二次记录  ',br20:'1.2',
  alpha:'-1.1e-1',muR:'1.05',bh:table,br:99},'120')
assert.equal(v.ok,true)
near(v.br,1.068)
assert.deepEqual(v.material,{name:'手动数据',source:'样机一\n第二次记录',br20:1.2,alpha:-.11,muR:1.05,bh:table})
v.material.bh[1][1]=17
assert.equal(table[1][1],45)
assert.deepEqual(example,original)
for(const t of [null,'',true,NaN,Infinity,'0x10','1e-999',-40.1,250.1])rejected(validate(example,t),/磁体温度/)
for(const patch of [
 {name:' '},{name:'单行\n名称'},{name:'名'.repeat(81)},{source:''},{source:'值'.repeat(501)},
 {br20:0},{br20:1.61},{br20:NaN},{br20:'0x1'},{br20:'1.1 T'},{br20:true},{br20:[1]},
 {alpha:null},{alpha:1.01},{alpha:-1.1},{muR:.9},{muR:10.1},{muR:Infinity},{muR:'  '},
 {bh:null},{bh:[]},{bh:[[0,0]]},{bh:[[0,0],[1,1,2]]},{bh:[[0,0],['',2]]},
 {bh:[[0,0],[1,Infinity]]},{bh:[[0,0],[1,false]]},{bh:[[0,0],[1,0]]}
])rejected(validate({...example,...patch}))
for(const m of [null,undefined,[],true,{},'text'])rejected(validate(m))
rejected(validate({...example,alpha:-1},120),/修正/)
rejected(validate({...example,br20:1.6},-20),/修正/)
assert.ok(validate({...example,br20:.1,alpha:0,muR:1},250).ok)
assert.equal(validate({...example,br20:1,alpha:-1},110).br,.1)
assert.ok(validate({...example,br20:1.6,alpha:0,muR:10},-40).ok)

for(const text of [
 '0,0\n0.5,45\n1.2,225',
 '\uFEFFB(T), H(A/m)\r\n0,0\r\n.5,4.5E1\r\n1.2,+225\r\n',
 '"B","H"\n"0","0"\n".5","45"\n"1.2","225"',
 'B_T\tH_Am\n0\t0\n 0.5\t45\n1.2\t225',
 'B [T] H [A/m]\n0   0\n.5    45\n1.2 225',
 '磁通密度 B（T），磁场强度 H（A/m）\r0，0\r.5，45\r1.2，225',
 '\n\n0 0\n.5 45\n\n1.2 225\n',
 formatBH(table)
]){
 const parsed=parseBH(text)
 assert.deepEqual(parsed,{ok:true,errors:[],bh:table})
 assert.deepEqual(copy(offline.parseBH(text)),parsed)
}
assert.deepEqual(parseBH(formatBH(example.bh)).bh,example.bh)
assert.equal(formatBH([]),'')
for(const text of [null,'','B,H\n','0 0',[]])badRows(text)
for(const row of ['H,B','B(mT),H(A/m)','B[T],H[kA/m]','B,H(A)','bad data','1,2','0,4'])badRows(row+'\n0,0\n1,2',1)
for(const row of ['1.0,','1.0,,3','1,3,','1\t\t2','1 2 3','abc,1','1,NaN','1,Infinity','0x1,2',
  '0,20','-1,20','1,-10','3.01,10','1,10000001'])badRows('B,H\n0,0\n'+row,3)
badRows('\nB(T)\tH(A/m)\r\n\r\n0 0\n0.4 53\n.5 52',6)
badRows('0,0\n.5,40\n.5,41',3)
badRows('0,0\n.5,40\n.6,40',3)
badRows('0,0\n.5,40\n.4,41',3)
badRows('0,0\n1,1\n'+' '.repeat(262144))
assert.ok(parseBH('0 0\n3 10000000').ok)

const full=Array.from({length:2048},(_,i)=>[i/1024,i*37])
const oversized=full.concat([[2,2048*37]])
assert.deepEqual(parseBH(formatBH(full)).bh,full)
assert.deepEqual(deserialize(serialize({...example,bh:full})).material.bh,full)
badRows(oversized.map(row=>row.join(',')).join('\n'),2049)
rejected(validate({...example,bh:oversized}))
const str=serialize({...example,br:0,magnetTemp:100,notes:'extra',ignored:{bh:[]}})
assert.deepEqual(JSON.parse(str),example)
assert.deepEqual(deserialize('\uFEFF'+str),validate(example))
assert.deepEqual(copy(offline.deserialize(str)),validate(example))
assert.equal(offline.serialize(example),str)
assert.deepEqual(copy(offline.validate(example,100)),validate(example,100))
assert.equal(offline.formatBH(table),formatBH(table))
assert.throws(()=>serialize({...example,bh:[]}),TypeError)
for(const text of [null,'',str+'oops','null','{}','[]',JSON.stringify([example]),JSON.stringify({...example,alpha:null}),
                   str+' '.repeat(262144)])rejected(deserialize(text))
assert.deepEqual(example,original)
console.log('PM materials: synthetic example, temperature, strict B-H parsing, bounds and standalone JSON passed')
