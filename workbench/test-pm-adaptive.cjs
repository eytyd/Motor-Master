// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const M=require('./pm-design'),B=require('./pm-materials'),D=require('./pm-dq'),A=require('./pm-adaptive')
const local={}
for(const f of ['winding-layout','pm-section','pm-network','pm-spatial-spectrum','pm-spatial','pm-adaptive','pm-loaded','pm-dq'])
 vm.runInNewContext(fs.readFileSync(require.resolve('./'+f+'.js'),'utf8'),local)
const eq=(x,y,t=2e-12)=>assert.ok(Math.abs(x-y)<t,x+' vs '+y)
const json=o=>JSON.parse(JSON.stringify(o))
function audit(m){
 assert.ok(m.N===m.Q*3+m.refined&&m.bw<=12)
 const x=.051,y=-.063
 const a=A.evaluate(m,x,y)
 assert.ok(a&&a.residual<1e-10)
 // Check every nonlinear balance using an independent dense assembly.
 const H=Array.from({length:m.N},()=>new Float64Array(m.N))
 for(const [i,j,r] of m.edges){
   H[i][i]+=r;H[j][j]+=r;H[i][j]-=r;H[j][i]-=r
 }
 for(let i=0;i<m.N;i++){
   const drop=v=>m.weight[i]*v*(1+Math.abs(v)**m.n/(m.n+1))
   const sum=H[i].reduce((s,r,j)=>s+r*(a.x[j]-m.bias[j]),0)
   eq(drop(a.x[i])-drop(m.bias[i])+sum,m.d[i]*x+m.q[i]*y,2e-10)
   H[i][i]+=m.weight[i]*(1+Math.abs(a.x[i])**m.n)
 }
 function calc(rhs,b){
   const rows=H.map((r,i)=>[...r,rhs[i]])
   for(let k=0;k<m.N;k++){
     assert.ok(rows[k][k]>0)
     for(let j=m.N;j>=k;j--)rows[k][j]/=rows[k][k]
     for(let i=0;i<m.N;i++)if(i!==k)for(let j=m.N;j>=k;j--)rows[i][j]-=rows[i][k]*rows[k][j]
   }
   return rows.reduce((v,r,i)=>v+b[i]*r[m.N],0)/m.Q
 }
 eq(calc(m.d,m.d),a.dd);eq(calc(m.q,m.q),a.qq)
 eq(calc(m.d,m.q),a.dq);eq(calc(m.q,m.d),a.dq)
 const last=m.columns.at(-1)
 for(const f of ['t','h','y'])assert.ok(m.edges.some(e=>e[0]===last[f]&&e[1]===m.columns[0][f]))
}
for(const k of ['servo','air']){
 const input={...M.presets[k],material:B.example,magneticModel:'bh',saturationModel:'adaptive'}
 const {x,candidates:[a]}=M.generate(input)
 const mesh=a.inductances.adaptive
 audit(mesh)
 const fixed={...input,...M.freeze(a)}
 const pri=M.generate({...fixed,saturationModel:'spatial'}).candidates[0]
 assert.ok(!pri.loaded.network.adaptive&&a.loaded.network.adaptive)
 const I=a.loaded.iq
 const at=(d,q)=>{
   const p=D.point({x,a,id:d,iq:q})
   assert.ok(p.ok,p.error)
   const z=p.network,r=z.adaptive
   assert.ok(r.nodes===mesh.N&&r.branches===mesh.N+mesh.edges.length)
   assert.equal(r.layers,mesh.refined?4:3)
   assert.ok(r.residual<1e-10&&r.iterations<=30)
   eq(p.Ldq,z.coreLdq+z.harmonicLdq+z.mixedLdq+r.deltaDQ)
   assert.ok(p.Ldd>0&&p.Ldd*p.Lqq>p.Ldq**2)
   return p
 }
 eq(at(0,0).psiD,a.loaded.psiPM)
 eq(at(0,I).Lq,a.loaded.Lq)
 for(const [u,v] of [[0,0],[-.49,.34],[.18,.7],[-.27,-.47],[0,.42],[.21,0]]){
   const d=u*I,q=v*I,h=I*1e-5
   const p=at(d,q),m=at(d,-q),dl=at(d-h,q),dh=at(d+h,q),ql=at(d,q-h),qh=at(d,q+h)
   eq(p.Ldq,-m.Ldq);eq(p.psiD,m.psiD);eq(p.psiQ,-m.psiQ)
   eq((dh.psiD-dl.psiD)/(2*h),p.Ldd);eq((qh.psiQ-ql.psiQ)/(2*h),p.Lqq)
   eq((dh.psiQ-dl.psiQ)/(2*h),p.Ldq);eq((qh.psiD-ql.psiD)/(2*h),p.Ldq)
   assert.deepEqual(json(p),json(local.MMPMDQ.point({x,a,id:d,iq:q})))
 }
 assert.equal(A.solve(a.inductances,a.circuit,0,0,0),null)
 assert.ok(!D.point({x,a,id:1e5,iq:1e5}).ok)
}
console.log('Adaptive balances, dense independent tangent solve, derivatives, topology and browser parity passed')
