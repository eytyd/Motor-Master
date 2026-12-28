// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Independent, unfurled series. Synthetic dimensions; no manufacturer inputs.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const S=require('./pm-spatial-spectrum.js'),W=require('./winding-layout.js'),L=require('./pm-inductance.js')
const browser={}
for(const name of ['winding-layout','pm-spatial-spectrum'])
 vm.runInNewContext(fs.readFileSync(require.resolve('./'+name+'.js'),'utf8'),browser)
const pi=Math.PI
function near(a,b,t=2e-10){
 assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' vs '+b)
}
const sum=v=>v.reduce((s,x)=>s+x,0)
const rms=v=>Math.sqrt(sum(v.map(x=>x*x))/v.length)

function input(Q,poles,pitch=1,rotor='inner'){
 return {g:{Q,poles,rotor,bore:82,slotWidth:3.65,opening:1.52,gap:.55,magnet:2.8,
    slotDepth:10.5,stack:38,structure:'spm'},pitch,muR:1.09,carter:1.035}
}
function compare(x){
 const {g,pitch,muR,carter}=x,{rotor,Q,poles,stack,slotWidth,bore,opening,gap,magnet}=g
 const p=poles/2,w=W.solve({Q,POLES:poles,PITCH:pitch,LAYERS:2})
 const v=S.solve(x)
 assert.ok(w.ok&&v.ok)
 assert.equal(v.slots.length,Q)
 assert.equal(S.solve(x),v)
 assert.ok(Object.isFrozen(v)&&Object.isFrozen(v.slots[0])&&Object.isFrozen(v.harmonics[0]))
 const series=2*Q/3
 const l=L.solve({...x,kw:w.kw,series,mlt:2*stack+26,model:'spectral'})
 const base=4e-7*pi*3*series**2*stack*1e-3/Q
 near(v.main,l.main/base)
 near(v.differential,l.differential/base)
 assert.deepEqual(JSON.parse(JSON.stringify(v)),JSON.parse(JSON.stringify(browser.MMPMSpatialSpectrum.solve(x))))
 assert.ok(v.harmonics.length===12&&v.harmonics.every((h,i,a)=>h.order!==p&&(!i||h.fraction<=a[i-1].fraction)))
 assert.ok(sum(v.harmonics.map(h=>h.fraction))<=1+1e-12)
 near(v.dominantFraction,v.harmonics[0].fraction)
 assert.equal(v.dominantOrder,v.harmonics[0].order)
 assert.equal(v.dominantReverse,v.harmonics[0].reverse)
 for(const k of ['subFraction','reverseFraction','reverseSubFraction','aliasFraction'])
   assert.ok(v[k]>=0&&v[k]<=1+1e-12)
 assert.ok(v.aliasFraction<=v.reverseSubFraction+1e-12)
 // Build signed current snapshots from outgoing sides and return sides.
 const d=Array(Q).fill(0),q=Array(Q).fill(0)
 for(const coil of w.coils){
   const t=2*pi*'ABC'.indexOf(coil.phase)/3
   d[coil.start-1]+=coil.sign*Math.cos(t);d[coil.end-1]-=coil.sign*Math.cos(t)
   q[coil.start-1]+=coil.sign*Math.sin(t);q[coil.end-1]-=coil.sign*Math.sin(t)
 }
 const seq=(k,arr)=>arr.forEach((a,j)=>near(v.slots[j][k],a/rms(arr)))
 seq('cd',d);seq('cq',q)
 for(const [name,current] of [['wd',d],['wq',q]]){
   let step=0
   const f=current.map(c=>(step+=c))
   seq(name,f.map(a=>a-sum(f)/Q))
 }
 const cols=['cd','cq','wd','wq','md','mq','hd','hq']
 for(const k of cols){
   near(sum(v.slots.map(t=>t[k])),0)
   near(rms(v.slots.map(t=>t[k])),1)
 }
 for(const [j,t] of v.slots.entries()){
   assert.equal(t.index,j+1)
   near(t.slotAngle,2*pi*p*j/Q-v.reference)
   near(t.toothAngle-t.slotAngle,pi*p/Q)
 }
 // Direct radial propagation using reflection coefficients, followed by
 // exact interval averages of the sine wave in each tooth and both lips.
 const sign=rotor==='outer'?1:-1,rs=bore/2-sign*(carter-1)*(gap+magnet/muR)
 const rm=bore/2+sign*gap,rb=rm+sign*magnet,ratio=(a,b)=>Math.min(a,b)/Math.max(a,b)
 const rho=(muR-1)/(muR+1),ga=ratio(rs,rm),gm=ratio(rm,rb)
 const alpha=Math.asin(slotWidth/bore),a0=Math.asin(opening/bore)
 const samples=Array.from({length:Q},(_,j)=>{
   const z=2*pi*j/Q
   return [{a:z,b:z+2*pi/Q,d:0,q:0},{a:z-alpha,b:z-a0,d:0,q:0},{a:z+a0,b:z+alpha,d:0,q:0}]
 })
 const main=Array.from({length:Q},()=>({d:0,q:0}))
 for(let n=1;n<=v.orders;n++){
   let dc=0,ds=0,qc=0,qs=0
   for(let j=0;j<Q;j++){
     const theta=2*pi*((j*n)%Q)/Q,C=Math.cos(theta),B=Math.sin(theta)
     dc+=C*d[j];ds+=B*d[j];qc+=C*q[j];qs+=B*q[j]
   }
   if(Math.hypot(dc,ds,qc,qs)<1e-9)continue
   const r=gm**(2*n),wave=ga**(2*n)*(rho+r)/(1+rho*r)
   const factor=Math.sin(n*alpha)/(n*alpha)*(1+wave)/(1-wave)
   for(let j=0;j<Q;j++)for(const u of samples[j]){
     const ca=Math.cos(n*u.a),cb=Math.cos(n*u.b),sa=Math.sin(n*u.a),sb=Math.sin(n*u.b)
     const t=n===p?main[j]:u
     t.d+=factor*(dc*(ca-cb)-ds*(sb-sa))/(n*(u.b-u.a))
     t.q+=factor*(qc*(ca-cb)-qs*(sb-sa))/(n*(u.b-u.a))
     if(n===p)break
   }
 }
 for(const key of ['d','q']){
   seq('m'+key,main.map(r=>r[key]))
   seq('h'+key,samples.map(r=>r[0][key]))
   const avg=rms(samples.flatMap(t=>[t[1][key],t[2][key]]))
   for(const [j,t] of v.slots.entries()){
     near(t['lipMinus'+key.toUpperCase()],samples[j][1][key]/avg)
     near(t['lipPlus'+key.toUpperCase()],samples[j][2][key]/avg)
   }
 }
 return v
}
const outer=compare(input(12,14,1,'outer'))
assert.equal(outer.dominantOrder,5)
assert.ok(outer.dominantReverse&&outer.aliasFraction>.5)
near(outer.aliasFraction,outer.dominantFraction)
for(const x of [input(12,10),input(24,20),input(18,16),input(18,16,1,'outer'),input(24,4,5),input(9,8)]){
 const v=compare(x)
 near(v.aliasFraction,0)
}
const x=input(12,14)
assert.equal(S.solve({...x,g:{...x.g,opening:8}}).ok,false)
assert.equal(S.solve({...x,carter:.97}).ok,false)
assert.equal(S.solve({...x,muR:NaN}).ok,false)
assert.equal(S.solve({...x,pitch:0}).ok,false)
assert.equal(S.solve({}).ok,false)
assert.ok(S.solve({...x,g:{...x.g,opening:x.g.slotWidth}}).slots.every(t=>t.lipMinusD===0&&t.lipPlusQ===0))
console.log('Slot current, tooth MMF, radial harmonics, lip averages, travelling direction and browser checks passed')
