// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const db=require('./experimental-materials'),L=require('./pm-losses'),shelf=require('./material-shelf')
assert.equal(db.records.length,40)
assert.equal(db.eligible.length,27)
const ids=new Set()
for(const m of db.records){
 assert.equal(m.license,'CC-BY-4.0')
 assert.ok(m.doi&&m.source&&m.notes&&m.notesEn&&m.id)
 assert.ok(!ids.has(m.id));ids.add(m.id)
 assert.equal(shelf.available(m),false)
 assert.ok(!m.bh&&!m.local)
 if(!m.verifiedLoss){
   assert.throws(()=>db.reference(m))
   assert.ok(!m.lossTable)
 }
}
const n={loss:0,cycles:0,raw:0,at1:0,sheets:0}
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b)
const rel=[]
for(const m of db.eligible){
 n.sheets++
 assert.equal(m.family,'UFSC')
 const {lossTable:t,amplitudeTable:amps,cycles,density,stressMPa}=m
 assert.deepEqual(db.bands(m).map(b=>b.hz),[50,100])
 assert.ok(L.validate({lossTable:t,source:db.reference(m),density,frictionTorque:0,windageRef:0}).ok)
 assert.equal(t.length,amps.length)
 const tab=L.parseLossCSV(L.lossCSV(t)).lossTable
 assert.deepEqual(tab,t)
 let last
 for(let i=0;i<t.length;i++){
   const [hz,b,p]=t[i], [f,peak,hp,bp,energy,diff]=amps[i]
   assert.equal(f,hz);assert.equal(b,peak)
   assert.ok(Math.abs(bp-b)<.002&&hp>0&&diff<=.05)
   if(last&&last[0]===f)assert.ok(last[2]<hp&&last[3]<bp)
   last=amps[i]
   near(Math.abs(hz*energy/(density*p)-1),diff)
   near(L.specificLoss(tab,hz,b).wattsPerKg,p)
   rel.push(diff)
   n.loss++
 }
 assert.equal(cycles.length,stressMPa===0?9:2)
 for(const c of cycles){
   const {frequency:f,peakB:b,points}=c
   assert.equal(points.length,({1:10000,50:2000,100:1000})[f])
   let sum=0
   for(let j=0;j<points.length;j++){
     const [h1,b1]=points[j],[h2,b2]=points[(j+1)%points.length]
     sum+=h1*b2-h2*b1
   }
   const area=Math.abs(sum)/2
   near(Math.abs(area/density/c.energyJkg-1),c.relativeError)
   assert.ok(c.relativeError<=.05)
   if(f===1){assert.equal(stressMPa,0);n.at1++}
   else {
     const i=t.findIndex(r=>r[0]===f&&r[1]===b)
     assert.ok(i>=0)
     near(t[i][2],f*c.energyJkg)
     near(amps[i][4],area)
   }
   n.cycles++
   n.raw+=points.length
 }
 const a=L.specificLoss(tab,50,.75),b=L.specificLoss(tab,100,.75),mid=L.specificLoss(tab,Math.sqrt(5000),.75)
 assert.ok(a.ok&&b.ok&&mid.ok)
 near(mid.wattsPerKg,Math.sqrt(a.wattsPerKg*b.wattsPerKg))
 for(const [f,b] of [[1,1],[49.99,.75],[101,.75],[75,1.6],[50,.0001],[75,-1],[NaN,1],[50,Infinity]])
   assert.equal(L.specificLoss(tab,f,b).ok,false)
 const hi=Math.min(...db.bands(m).map(r=>r.max))
 assert.equal(L.specificLoss(tab,75,hi).ok,true)
 assert.equal(L.specificLoss(tab,75,hi+1e-6).ok,false)
}
assert.deepEqual(n,{loss:1271,cycles:75,raw:189000,at1:9,sheets:27})
const rd=db.eligible.find(m=>m.orientation==='RD'&&!m.stressMPa)
near(L.specificLoss(rd.lossTable,50,.999844).wattsPerKg,1.08745)
near(L.specificLoss(rd.lossTable,100,.999732).wattsPerKg,2.907)
console.log('Verified',n,'max relative difference',Math.max(...rel))
