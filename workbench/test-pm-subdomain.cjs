// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Synthetic linear machines only. Run from any directory with Node.
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const S=require('./pm-subdomain.js'),I=require('./pm-inductance.js')
const base={Q:12,poles:10,rotor:'inner',structure:'spm',slotWidth:4.3,opening:2.3,slotDepth:12,bore:80,stack:45,gap:.65,magnet:3,turns:4,branch:2,pitch:1}
const opts={g:base,id:-7,iq:12,muR:1.17}

const pi=Math.PI,mu0=4e-7*pi
function near(a,b,rel=3e-11,abs=1e-15){
  assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=abs+rel*Math.max(Math.abs(a),Math.abs(b)),a+' != '+b)
}
function ok(result){assert.equal(result.ok,true,result.error);return result}
function reject(result,key){assert.deepEqual(result,{ok:false,error:key})}
const solve=(parameters={})=>ok(S.solve({...opts,...parameters}))

// Integrate B²/(2μ) over both physical annuli with angular Parseval and
// independent radial Simpson quadrature. Include r dr and length in metres.
function integrate(s,stack){
  const {stator,interface:rm,back}=s.radii
  let sum=0
  for(const [region,r1,r2] of [['gap',stator,rm],['magnet',rm,back]]){
    const n=256,h=(r2-r1)/n
    for(let i=0;i<=n;i++){
      const radius=i===n?r2:r1+i*h
      const a=ok(s.slice({radius,region}))
      const density=(a.brRms**2+a.btRms**2)/(2*mu0*a.muR)
      const weight=i===0||i===n?1:i%2?4:2
      sum+=weight*density*2*pi*radius*stack*Math.abs(h)*1e-9/3
    }
  }
  return sum
}

for(const rotor of ['inner','outer']){
  const sigma=rotor==='outer'?1:-1
  const g={...base,rotor,poles:sigma===1?14:10}
  const p=g.poles/2
  const s=solve({g}),{stator,back,interface:rm,midGap,midMagnet}=s.radii
  assert.equal(s.slots.length,g.Q)
  near(s.slots.reduce((n,v)=>n+v.ampereTurns,0),0,0,1e-13)
  assert.equal(s.harmonics.find(m=>m.order===p).direction,1)
  assert.equal(s.harmonics.find(m=>m.order===g.Q-p).direction,-1)
  near(s.energy,.75*s.total*(opts.id**2+opts.iq**2))
  const short=solve({g,orders:32})
  near(integrate(short,g.stack),short.energy,1e-9)
  // An independent single-medium closed form, evaluated in both layers.
  const homogeneous=solve({g,muR:1})
  const h=homogeneous.harmonics.find(v=>v.order===p)
  for(const [region,radius] of [['gap',midGap],['magnet',midMagnet]]){
    const v=ok(homogeneous.slice({region,radius})).modes.find(m=>m.order===p)
    const y=p*Math.abs(Math.log(back/radius))
    const c=mu0*p/(radius*.001)/Math.sinh(p*Math.abs(Math.log(back/stator)))
    near(v.brCos,sigma*c*Math.cosh(y)*h.mmfCos)
    near(v.brSin,sigma*c*Math.cosh(y)*h.mmfSin)
    near(v.btCos,-c*Math.sinh(y)*h.mmfSin)
    near(v.btSin,c*Math.sinh(y)*h.mmfCos)
  }
  // At the stator, σHθ = Kz. Sample a slot centre away from jump edges.
  const fine=solve({g,orders:4096})
  const slot=s.slots.reduce((a,b)=>Math.abs(a.ampereTurns)>Math.abs(b.ampereTurns)?a:b)
  const H=ok(fine.point({angle:slot.angle,radius:stator})).ht
  near(sigma*H,-slot.ampereTurns/(2*Math.asin(g.opening/g.bore)*stator*.001),.01)
  const d=solve({g,id:1,iq:0}),q=solve({g,id:0,iq:1})
  const twice=solve({g,turns:2*g.turns})
  near(twice.total,4*s.total)
  near(solve({g,id:0,iq:0}).energy,0)
  for(const angle of [0,.08,.43,2.123,3.7]){
    const gap=ok(s.point({radius:rm,region:'gap',angle}))
    const mag=ok(s.point({radius:rm,region:'magnet',angle}))
    near(gap.br,mag.br);near(gap.ht,mag.ht,1e-10,1e-8);near(gap.bt*opts.muR,mag.bt)
    near(ok(s.point({radius:back,region:'magnet',angle})).ht,0)
    const a=ok(d.point({angle})),b=ok(q.point({angle})),v=ok(s.point({angle}))
    for(const k of ['br','bt']){
      near(opts.id*a[k]+opts.iq*b[k],v[k])
      near(ok(twice.point({angle}))[k],2*v[k])
      near(ok(s.point({angle:angle+2*pi}))[k],v[k])
    }
  }
  const D=d.slice().modes.find(m=>m.order===p),Q=q.slice().modes.find(m=>m.order===p)
  near(D.brCos,D.brAmp*Math.cos(s.reference));near(D.brSin,D.brAmp*Math.sin(s.reference))
  near(Q.brCos,-D.brSin);near(Q.brSin,D.brCos)
  const profile=ok(s.profile({count:1200,offset:.17}))
  assert.equal(profile.resolved,true)
  assert.equal(s.profile({count:128}).resolved,false)
  for(const k of ['br','bt']){
    const mean=power=>profile.points.reduce((n,r)=>n+r[k]**power,0)/profile.points.length
    near(mean(1),0);near(Math.sqrt(mean(2)),profile[k+'Rms'])
  }
  const rows=S.csv(profile).trim().split(/\r?\n/)
  assert.equal(rows.length,1201)
  near(Number(rows[1].split(',')[3]),profile.points[0].br)

  // Energies converge monotonically. Mid-gap fields converge faster than
  // the field immediately on the source sheet.
  const low=solve({g,orders:128}),high=solve({g,orders:1024})
  assert.ok(low.total<s.total&&s.total<high.total&&high.total<fine.total)
  assert.ok(Math.abs(low.slice().brRms-fine.slice().brRms)>Math.abs(s.slice().brRms-fine.slice().brRms))
  near(high.total,fine.total,1e-4)
  near(high.slice().brRms,fine.slice().brRms,1e-9)
  // Regression only for the ring terms. Slot and end energy are absent.
  const body=solve({g,orders:8192,source:'body',carter:1.03})
  const prior=ok(I.solve({model:'spectral',g,series:body.series,kw:body.kw,pitch:g.pitch,muR:opts.muR,mlt:150,carter:1.03}))
  assert.equal(prior.orders,body.orders)
  near(prior.main,body.main);near(prior.differential,body.differential)
  assert.ok(Number.isFinite(body.slice({radius:body.radii.back,region:'magnet'}).brRms))
}

// The odd-slot winding must not lose the conjugate mechanical orders.
for(const poles of [8,10]){
  const g={...base,Q:9,poles,branch:1}
  const s=solve({g})
  assert.equal(s.harmonics.find(m=>m.order===4).direction,poles===8?1:-1)
  assert.equal(s.harmonics.find(m=>m.order===5).direction,poles===8?-1:1)
  near(s.energy,.75*s.total*(opts.id**2+opts.iq**2))
}
const browser=vm.createContext({})
for(const file of ['winding-layout.js','pm-subdomain.js'])vm.runInContext(fs.readFileSync(require.resolve('./'+file),'utf8'),browser)
const s=solve()
near(browser.MMPMSubdomain.solve(opts).point({angle:1}).br,s.point({angle:1}).br)
reject(S.solve(null),'geometry')
for(const g of [{structure:'ipm'},{rotor:'bad'},{gap:0},{magnet:41},{opening:5},{slotWidth:25,opening:24}]){
  reject(S.solve({...opts,g:{...base,...g}}),'geometry')
}
for(const arg of [{branch:3},{pitch:0},{turns:1.1},{series:4},{g:{...base,poles:11}}]){
  reject(S.solve({...opts,...arg}),'winding')
}
for(const [key,value,error] of [['muR',0,'geometry'],['carter',.9,'geometry'],['id',NaN,'current'],['iq','2','current'],
  ['orders',2,'orders'],['orders',Infinity,'orders'],['source','wire','source']]){
  reject(S.solve({...opts,[key]:value}),error)
}
reject(s.point({angle:Infinity}),'angle')
reject(s.point({angle:1,region:'magnet'}),'radius')
reject(s.slice({radius:0}),'radius')
reject(s.profile({count:1}),'samples')
reject(s.profile({offset:NaN}),'angle')
assert.throws(()=>S.csv({ok:true,points:[{}]}),TypeError)
console.log('PASS pm-subdomain: winding, annular fields, interfaces, energy, convergence, exports and input guards')
