// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const mesh=require('./pm-ipm-mesh.js'),section=require('./pm-section.js')
const pi=Math.PI,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const near=(a,b,tol=2e-10)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b)
const fixtures=[
 {poles:8,bore:56,magnet:3,gap:.48,arc:.78,bridge:.9,web:1,vAngle:140},
 {poles:4,bore:62,magnet:3.5,gap:.62,arc:.73,bridge:1.1,web:1.4,vAngle:132}
].flatMap(f=>['flat','vee'].map(structure=>({rotor:'inner',shaft:16,structure,...f})))
function audit(g,level,strict){
 const m=mesh.build({g,level})
 assert.ok(m.ok,m.error)
 const {nodes,elements,outer,inner,cuts}=m
 const vee=g.structure==='vee',R=g.bore/2-g.gap,r=g.shaft/2,h=2*pi/g.poles
 assert.equal(elements.length,2*nodes.length-outer.length-inner.length)
 assert.ok(m.minQuality>(strict?.4:.00001))
 if(strict)assert.ok(elements.length<=[0,4000,14000,30000][level])
 assert.equal(new Set(nodes.map(([x,y])=>[x.toFixed(8),y.toFixed(8)].join())).size,nodes.length)
 const edges=new Map(),areas={},counts={}
 function add(i,j){
   assert.ok(i!==j)
   const key=Math.min(i,j)*nodes.length+Math.max(i,j)
   const v=edges.get(key)||0
   assert.notEqual(v,2,'Non-manifold edge')
   assert.ok(v===0||Math.sign(j-i)===-v,'Incorrect orientation')
   edges.set(key,v===0?Math.sign(j-i):2)
 }
 function rim(list,radius,rev){
   assert.equal(new Set(list).size,list.length)
   let start=-Infinity,s=0
   for(const [j,a] of list.entries()){
     const b=list[(j+1)%list.length]
     const p=nodes[a],q=nodes[b]
     near(Math.hypot(...p),radius)
     const alpha=Math.atan2(p[1],p[0]),t=alpha<0?alpha+2*pi:alpha
     if(!j)near(t,0)
     assert.ok(t>start)
     start=t
     s+=.5*(p[0]*q[1]-p[1]*q[0])
     if(rev)add(a,b);else add(b,a)
   }
   return s
 }
 const fullArea=rim(outer,R,false)-rim(inner,r,true)
 const [A,C,B,D]=section.interior(g)
 const width=dist(A,C)/(vee?1:2)
 const b=vee?(180-g.vAngle)*pi/360:0,u=Math.cos(b),v=Math.sin(b)
 for(const [i,j,k,z,mx,my] of elements){
   add(i,j);add(j,k);add(k,i)
   const a=nodes[i],b=nodes[j],c=nodes[k]
   const d=((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))*.5
   assert.ok(d>0)
   areas[z]=(areas[z]||0)+d;counts[z]=(counts[z]||0)+1
   if(z!==1)continue
   const polar=Math.atan2(a[1]+b[1]+c[1],a[0]+b[0]+c[0])/h
   const pole=Math.round(polar),t=pole*h,side=polar>=pole?1:-1,sign=pole%2?-1:1
   near(mx,sign*Math.cos(t-side*(vee?(180-g.vAngle)*pi/360:0)))
   near(my,sign*Math.sin(t-side*(vee?(180-g.vAngle)*pi/360:0)))
   for(const p of [a,b,c]){
      const x=side*(p[1]*Math.cos(t)-p[0]*Math.sin(t))-(vee?A[0]:0)
      const y=p[0]*Math.cos(t)+p[1]*Math.sin(t)-A[1]
      const q=x*u+y*v,s=y*u-x*v
      assert.ok(q>=-1e-9&&q<=width+1e-9&&s>=-1e-9&&s<=g.magnet+1e-9)
   }
 }
 assert.ok([...edges.values()].every(t=>t===2),'Unmatched edges')
 near(fullArea,m.area)
 near(Object.values(areas).reduce((a,b)=>a+b,0),fullArea)
 near(areas[1],width*g.magnet*g.poles*2)
 near(m.magnetArea,areas[1])
 if(strict){
   for(const zone of vee?[8,9,10]:[8,10])assert.ok(areas[zone]/counts[zone]<areas[7]/counts[7])
   assert.equal(Boolean(counts[9]),vee)
 }
 // In a uniform unit B field, the Az difference along D-B must be
 // exactly the bar width, with the proper sign in each reflected half.
 assert.equal(cuts.length,2*g.poles)
 for(const {pole,side,bridge,bar,web} of cuts){
   near(dist(...bridge.map(id=>nodes[id])),g.bridge)
   assert.ok(outer.includes(bridge[1]))
   assert.equal(bar[1],bridge[0])
   const t=pole*h
   const ux=Math.cos(t),uy=Math.sin(t)
   const pmAngle=t-side*(vee?(180-g.vAngle)*pi/360:0)
   const potential=([x,y])=>y*Math.cos(pmAngle)-x*Math.sin(pmAngle)
   near(potential(nodes[bar[1]])-potential(nodes[bar[0]]),side*width)
   if(vee){
     assert.equal(web[0],bar[0])
     near(nodes[web[1]][1]*ux-nodes[web[1]][0]*uy,0)
     near(dist(...web.map(id=>nodes[id])),g.web/2)
   }else assert.equal(web,null)
   const [p,q]=nodes[bridge[0]]
   near(side*(q*ux-p*uy),B[0]);near(p*ux+q*uy,B[1])
   const [x,y]=nodes[bar[0]]
   near(side*(y*ux-x*uy),vee?D[0]:0);near(x*ux+y*uy,D[1])
 }
 return Math.abs(m.area/(pi*(R*R-r*r))-1)
}
for(const g of fixtures){
 let err=.001
 for(const level of [1,2,3]){
   const next=audit(Object.freeze(g),level,true)
   assert.ok(next<err)
   err=next
 }
}
for(const poles of [2,6,10,14,20])for(const structure of ['flat','vee']){
 const g={...fixtures[0],poles,structure,arc:.69,magnet:2.1,bridge:.45,web:.62,vAngle:poles===2?164:132}
 assert.equal(section.checkIPM(g),'')
 audit(g,1,false)
}
const g=fixtures[1],input={g,level:1}
for(const patch of [{rotor:'outer'},{structure:'spm'},{shaft:50},{bridge:0},{arc:1},{poles:5},{web:40}])
 assert.equal(mesh.build({g:{...g,...patch}}).ok,false)
for(const i of [null,{}, {g,level:0},{g,level:4}])assert.equal(mesh.build(i).ok,false)
const context=vm.createContext({})
for(const file of ['pm-section','pm-ipm-mesh'])vm.runInContext(fs.readFileSync(require.resolve('./'+file+'.js'),'utf8'),context)
assert.equal(JSON.stringify(context.PMIPMMesh.build(input)),JSON.stringify(mesh.build(input)))
console.log('IPM rotor meshes verified for conformity, cuts, winding sense, magnet area, local refinement and browser loading')
