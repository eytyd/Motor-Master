// SPDX-License-Identifier: GPL-3.0-only
// Conforming P2 stator and rotating IPM mesh. Input distances in mm.
// A complete revolution is retained for inspection, only identical copies
// of a verified winding/rotor symmetry are removed from the linear solve.
(function(root){
 'use strict'
 const rotor=root.PMIPMMesh||require('./pm-ipm-mesh.js')
 const section=root.MMSection||require('./pm-section.js')
 const layouts=root.MMWindingLayout||require('./winding-layout.js')
 const sheets=(root.MMPMSubdomain||require('./pm-subdomain.js')).sheets
 const pi=Math.PI,tau=2*pi,cos=Math.cos,sin=Math.sin
 const mod=(a,b)=>a-b*Math.floor(a/b)
 const fail=error=>({ok:false,error})
 function winding(g,a){
   const {Q,poles}=g,p=poles/2
   if(!Number.isInteger(a.turns)||a.turns<1||a.turns>1500||!Number.isInteger(a.pitch)||!Number.isInteger(a.branch)||a.branch<1)return
   const layout=layouts.solve({Q,POLES:poles,LAYERS:2,PITCH:a.pitch,BRANCH:a.branch})
   if(!layout.ok||!layout.parallel.includes(a.branch))return
   const w=sheets(layout,Q,p)
   if(!w)return
   let sectors=1,steps=1
   for(let k=1;k<Q;k++){
     if(Q%k)continue
     const t=tau*p*k/Q,c=cos(t),s=sin(t)
     if(!w.d.every((d,i)=>Math.hypot(d*c-w.q[i]*s-w.d[(i+k)%Q],d*s+w.q[i]*c-w.q[(i+k)%Q])<1e-8))continue
     if(steps===1)steps=Q/k
     if(poles%(Q/k)===0){sectors=Q/k;break}
   }
   const gcd=(a,b)=>b?gcd(b,a%b):a
   const span=tau*gcd(steps,poles)/(steps*poles)
   return {w,sectors,span,sign:(poles/sectors)%2?-1:1,amp:a.turns/a.branch}
 }
 // Merge the two angle lists by the polar midpoints of their edges.
 // The last two advances terminate at the same seam, even when it rotates.
 function join(nodes,elements,inner,outer){
   const list=ring=>{
     const a=ring.map(i=>mod(Math.atan2(nodes[i][1],nodes[i][0]),tau))
     const s=ring.map((i,k)=>{
       const j=(k+1)%ring.length
       return {i,j:ring[j],t:mod(a[k]+mod(a[j]-a[k],tau)/2+1e-10,tau)}
     })
     return s.sort((a,b)=>a.t-b.t)
   }
   const x=list(inner),y=list(outer)
   let i=0,j=0,u=x[0].i,v=y[0].i
   while(i<x.length||j<y.length){
     if(j===y.length||i<x.length&&x[i].t<=y[j].t+1e-11){
       const a=x[i++]
       elements.push([u,v,a.j,0]);u=a.j
     }else{
       const b=y[j++]
       elements.push([u,v,b.j,0]);v=b.j
     }
   }
 }
 function assemble(g,a,angle,level,r,full,resolveGap=false,poleStudy=false,virtualGap=false,sliding=false,punch=null,graded=false){
   if(!['flat','vee'].includes(g?.structure)||g.rotor!=='inner'||!['rect','trap'].includes(g.slotShape))return fail('geometry')
   const {Q,poles,bore,slotWidth,slotDepth,opening,od,gap,wedge=0}=g
   if(!Number.isInteger(Q)||Q<3||Q>180||Q%3||poles>180||section.checkIPM(g)||section.slotLimits(g).error||
      ![bore,slotWidth,slotDepth,opening,od,gap,g.stack].every(t=>t>0&&Number.isFinite(t)))return fail('geometry')
   if(graded&&(!sliding||![1,2,3].includes(level)))return fail('options')
   const wind=winding(g,a)
   if(!wind)return fail('winding')
   const {w,span,amp}=wind
   const sectors=full?1:wind.sectors,anti=!full&&wind.sign===-1
   const alpha=w.reference*2/poles+angle,c=cos(alpha),s=sin(alpha)
   r=r||rotor.build({g,level,resolveGap,poleStudy})
   if(!r.ok)return r
   const nodes=r.nodes.map(([x,y])=>[c*x-s*y,s*x+c*y])
   const elements=r.elements.map(([i,j,k,z,x=0,y=0])=>[i,j,k,z,c*x-s*y,s*x+c*y])
   const ring=(t,R)=>[R*cos(t),R*sin(t)]
   const forming=punch?(root.PMIPMPunch||require('./pm-ipm-punch.js')):null
   const P=punch?forming.plan(g,punch):null
   if(punch&&(!sliding||!P))return fail('punch')
   const tip=P?.tip??.8,radius=P?.radius||0,arcN=radius?level+1:0
   const R=bore/2,Rs=od/2,neck=R+tip,foot=R+slotDepth
   const slope=Math.tan((P?.taper||0)*pi/180),heel=neck+slope*(slotWidth-opening)/2
   // Area-preserving circular boundaries on a straight-sided P2 mesh.
   // Each vertex carries half the area defect of its two adjacent chords.
   function correct(ids){
     const a=ids.map(i=>Math.atan2(nodes[i][1],nodes[i][0]))
     const d=a.map((t,i)=>Math.abs(Math.atan2(sin(t-a[(i+1)%a.length]),cos(t-a[(i+1)%a.length]))))
     for(let i=0;i<ids.length;i++){
       const l=d[(i+d.length-1)%d.length],h=d[i]
       const f=Math.sqrt((l+h)/(sin(l)+sin(h)))
       nodes[ids[i]][0]*=f;nodes[ids[i]][1]*=f
     }
   }
   if(virtualGap&&!sliding)correct(r.outer)
   const m=opening/2,top=slotWidth/2,base=g.slotShape==='trap'?g.slotBottom/2:top
   const half=pi/Q,mouth=Math.asin(m/R),head=Math.atan2(top,heel),bottom=Math.atan2(base,foot)
   const A=m===top?mouth:Math.max(mouth+Math.min((half-mouth)/3,(top-m)/R),head)
   if(!(Math.max(A,head,bottom)<half&&Math.hypot(foot,base)<Rs&&wedge>=0&&wedge<slotDepth-tip))return fail('slot')
   const cuts=[]
   const segment=(a,b,n)=>{if(b>a)for(let j=0;j<n;j++)cuts.push(a+(b-a)*j/n)}
   // Resolve both lips of every slot and the rounded bore of each tooth.
   // Retain the original vertices at the mouth and at the slot shoulder.
   const divisions=(u,v,n)=>resolveGap?Math.min(n+5,Math.max(n,Math.ceil((v-u)*R/gap-1e-9))):n
   segment(0,mouth,divisions(0,mouth,level+Number(virtualGap)+(resolveGap?1:0)))
   segment(mouth,A,divisions(mouth,A,level+Number(virtualGap)+(poleStudy?1:0)))
   segment(A,half,divisions(A,half,level+1))
   // Grade the lip and shoulder without changing either physical corner.
   if(P)for(let i=1;i<cuts.length;i++){
     const t=cuts[i],lo=t<mouth?0:t<A?mouth:A,hi=t<mouth?mouth:t<A?A:half
     if(t===lo)continue
     const u=(t-lo)/(hi-lo)
     const f=t<mouth?u*(1+.45*(1-u)):t<A?u-.46*Math.sin(2*pi*u)/(2*pi):u*(1-.42*(1-u))
     cuts[i]=lo+(hi-lo)*f
   }
   if(radius){
     const arcAt=v=>v<=m?mouth*v/m:mouth+(A-mouth)*(v-m)/(top-m)
     const step=radius/arcN
     for(let i=0;i<arcN;i++){
       const t=arcAt(top-radius+i*step)
       if(cuts.every(u=>Math.abs(t-u)*R>step*.2))cuts.push(t)
     }
     cuts.sort((a,b)=>a-b)
   }
   const angles=[-half,...cuts.slice(1).reverse().map(t=>-t),...cuts]
   const layers=[level+1,wedge?1:0,level*2+2+arcN,level+1]
   const first=radius?forming.floor(top,top,foot,radius):null,turn=radius?Math.atan2(first[1],first[0]):bottom
   const lower=Math.atan2(base,foot-radius)
   const shoulder=(u,v,frac)=>u<=A?[neck+Math.max(0,v-m)*slope,v]:ring(head+frac*(half-head),Math.hypot(heel,top))
   const outside=new Set(),rim=[],cols=[]
   const index=point=>nodes.push(point)-1
   for(let j=0;j<Q;j++){
     const ang=j*2*half
     for(const t of angles){
       const u=Math.abs(t),side=t<0?-1:1,frac=(u-A)/(half-A)
       const v=u<=mouth?m*u/mouth:u<=A?m+(top-m)*(u-mouth)/(A-mouth):top
       const start=shoulder(u,v,frac)
       const end=u<=A?[foot-radius,v*base/top]:ring(lower+frac*(half-lower),Math.hypot(foot-radius,base))
       const final=!radius?end:u<=A?forming.floor(v,base,foot,radius):ring(turn+frac*(half-turn),Math.hypot(...first))
       const mix=(a,b,f)=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]
       // Keep the wedge thickness along the slot axis constant on
       // inclined shoulders. Continue that ratio through the tooth.
       const rise=Math.max(0,v-m)*slope
       const local=[ring(u,R),start,mix(start,end,wedge/(slotDepth-tip-radius-rise)),final,ring(Math.atan2(final[1],final[0]),Rs)]
       const col=[]
       const add=([x,y])=>col.push(index([x*cos(ang)-side*y*sin(ang),x*sin(ang)+side*y*cos(ang)]))
       for(let z=0;z<4;z++)for(let k=0;k<layers[z];k++){
         const n=z===2?layers[z]-arcN:layers[z],f=k/n
         if(z===2&&k>=n){
           const u=(k-n)/arcN
           if(frac>0){
             const [a,b]=forming.corner([foot-radius,base],first,u),h=Math.atan2(b,a)
             add(ring(h+frac*(half-h),Math.hypot(a,b)))
           }else add(forming.corner(end,final,u))
         }else add(mix(local[z],z===2?end:local[z+1],z===2?f**(P?1.65:1.35):P&&z===0?f-.4*Math.sin(2*pi*f)/(2*pi):f))
       }
       add(local[4]);outside.add(col.at(-1));rim.push(col[0]);cols.push(col)
     }
   }
   if(virtualGap&&!sliding)correct(rim)
   for(let j=0;j<cols.length;j++){
     const i=Math.floor(j/angles.length),k=j%angles.length
     const u=(angles[k]+(angles[k+1]??half))/2,d=Math.abs(u)
     const x=cols[j],y=cols[(j+1)%cols.length]
     let h=0
     for(let z=0;z<4;z++)for(let t=0;t<layers[z];t++,h++){
       const region=z===0?(d<mouth?3:4):z===3?6:d<A?(z===1?3:2):5
       if(u<0)elements.push([x[h],x[h+1],y[h+1],region,0,0,i],[x[h],y[h+1],y[h],region,0,0,i])
       else elements.push([x[h],x[h+1],y[h],region,0,0,i],[x[h+1],y[h+1],y[h],region,0,0,i])
     }
   }
   // Uniform mid-gap circle, commensurate with the slot and pole repetition.
   const gcd=(a,b)=>b?gcd(b,a%b):a
   const coggingOrder=Q*poles/gcd(Q,poles)
   const advance=Math.round(tau/span)*24
   // A 24-position scan advances by integer node pitches on the fixed
   // interior circle. For very high orders prefer bounded memory.
   const common=coggingOrder*advance/gcd(coggingOrder,advance)
   const unit=resolveGap&&common<=2304?common:virtualGap&&advance<=4608&&advance%sectors===0?advance:sectors
   const stride=unit
   // Study grid. Unlike a rounded interface count derived from the teeth,
   // each refinement increases both the angular and radial resolution.
   // Anti-periodic repetitions and a 24-point sweep stay exactly aligned.
   const pitch=advance%sectors===0?advance:advance*sectors/gcd(advance,sectors)
   const gapBase=Math.ceil(Math.max(8*Q,tau*R/gap,64)/pitch)
   const steps=graded?pitch*(gapBase+level-1):Math.ceil(Math.max(rim.length,r.outer.length,64)/stride)*stride
   let prev=r.outer
   const ng=resolveGap?Math.min(5,level+1):level===3?4:2
   if((graded?2*level+1:ng)*steps>(graded?63000:32000))return fail('size')
   if(sliding){
     const sides=graded?level:1,layers=2*sides+1
     const r1=R-gap*(graded?(sides+1)/layers:.625),r2=R-gap*(graded?sides/layers:.375)
     const circle=(r,t)=>Array.from({length:steps},(_,k)=>index(ring(t+tau*k/steps,r)))
     const inside=circle(r1,angle),out=circle(r2,0)
     // Stagger adjacent rings by half a cell to avoid winding the strip
     // preferentially in the positive direction. Every edge is a P2 arc.
     const rings=[]
     let rotorSide=inside,statorSide=out
     for(let j=1;j<sides;j++){
       const shift=(j%2)*pi/steps
       const a=circle(r1-gap*j/layers,angle+shift),b=circle(r2+gap*j/layers,shift)
       join(nodes,elements,a,rotorSide);join(nodes,elements,statorSide,b)
       rings.push(a,b);rotorSide=a;statorSide=b
     }
     join(nodes,elements,prev,rotorSide);join(nodes,elements,statorSide,rim)
     const band={inner:inside,outer:out,r1,r2,angle}
     return {ok:true,nodes,elements,outside,inside:new Set(r.inner),cuts:r.cuts,sectors,anti,span,amp,w,R,rotor:r,alpha,band,...(P?{punch:P}:{}),
       arcRings:[r.inner,r.outer,inside,out,rim,Array.from(outside),...rings],gapMesh:{steps,layers,...(graded?{graded:true,bandMM:r2-r1}:{}),curved:true,sliding:true,
       resolveGap,coggingOrder,aligned:steps%advance===0}}
   }
   for(let i=1;i<ng;i++){
     const mid=Array.from({length:steps},(_,k)=>index(ring(tau*k/steps,R-gap*(1-i/ng))))
     join(nodes,elements,prev,mid);prev=mid
   }
   join(nodes,elements,prev,rim)
   return {ok:true,nodes,elements,outside,inside:new Set(r.inner),cuts:r.cuts,sectors,anti,span,amp,w,R,rotor:r,alpha,gapMesh:{steps,layers:ng,...(virtualGap?{areaCorrected:true}:{}),resolveGap,coggingOrder,aligned:steps%advance===0}}
 }

 // Order the unknowns by recursive graph separators in an unwrapped annulus.
 // Edges crossing the periodic seam are included in the separator too.
 function ordering(coords,connect){
   const n=coords.length,adj=Array.from({length:n},()=>[])
   for(let k=0;k<connect.length;k+=6)for(let i=k;i<k+6;i++)if(connect[i]<n)
     for(let j=k;j<k+6;j++)if(i!==j&&connect[j]<n)adj[connect[i]].push(connect[j])
   const side=new Int8Array(n),out=new Int32Array(n+1)
   let cursor=0
   function split(ids){
     if(ids.length>55){
       let a=Infinity,b=-a,c=a,d=b
       for(const i of ids){const [x,y]=coords[i];a=Math.min(a,x);b=Math.max(b,x);c=Math.min(c,y);d=Math.max(d,y)}
       const dim=b-a>d-c?0:1,cut=dim?(c+d)/2:(a+b)/2
       for(const i of ids)side[i]=coords[i][dim]<cut?-1:1
       const left=[],right=[],border=[]
       for(const i of ids){
         if(side[i]<0)left.push(i)
         else if(adj[i].some(j=>side[j]===-1))border.push(i)
         else right.push(i)
       }
       for(const i of ids)side[i]=0
       if(left.length&&right.length){
         split(left);split(right)
         for(const i of border)out[i]=cursor++
         return
       }
     }
     for(const i of ids)out[i]=cursor++
   }
   split(coords.map((_,i)=>i));out[n]=n
   return out
 }

 // Build six-node connectivity and identify rotational copies. The sign
 // belongs to each node, including the midpoint of edges crossing the seam.
 function discretize(m,g){
   const {nodes,elements,R,sectors,anti,inside,outside}=m
   if(elements.length>(m.gapMesh?.graded?270000:m.gapMesh?.sliding?190000:m.gapMesh?.areaCorrected?120000:93000))return fail('size')
   const folds=new Map(),period=tau/sectors,coords=[],master=[],sign=[],edges=new Map()
   const nb=nodes.length
   const ring=m.band?new Uint8Array(nb):null,arc=new Set()
   if(ring)m.arcRings.forEach((ids,z)=>{for(const i of ids)ring[i]=z+1})
   function assign(i,fixed){
     const [x,y]=nodes[i],t=Math.atan2(y,x),r=Math.hypot(x,y)
     const k=Math.floor(t/period+1e-9),u=t-k*period
     const key=Math.round(u*1e8)+'/'+Math.round(r*1e6)
     sign.push(anti&&k%2?-1:1)
     if(fixed){master.push(-1);return}
     if(!folds.has(key))folds.set(key,coords.push([R*u,r])-1)
     master.push(folds.get(key))
   }
   for(let i=0;i<nb;i++)assign(i,inside.has(i)||outside.has(i))
   function middle(i,j){
     const key=Math.min(i,j)*nb+Math.max(i,j)
     if(edges.has(key))return edges.get(key)
     const a=nodes[i],b=nodes[j]
     const k=nodes.push([(a[0]+b[0])/2,(a[1]+b[1])/2])-1
     if(ring&&ring[i]&&ring[i]===ring[j]){
       const h=nodes[k],ratio=Math.hypot(...a)/Math.hypot(...h)
       h[0]*=ratio;h[1]*=ratio;arc.add(k)
     }
     assign(k,inside.has(i)&&inside.has(j)||outside.has(i)&&outside.has(j))
     edges.set(key,k);return k
   }
   const reps=[],seen=new Map(),copies=new Int32Array(elements.length),display=new Int32Array(6*elements.length)
   const slotArea=new Float64Array(g.Q)
   let minQuality=1
   for(let i=0;i<elements.length;i++){
     const [a,b,c,z,,,slot]=elements[i],x=nodes[a],y=nodes[b],v=nodes[c]
     const dx=y[0]-x[0],dy=y[1]-x[1],ex=v[0]-x[0],ey=v[1]-x[1],det=dx*ey-ex*dy
     if(!(det>1e-14))return fail('mesh')
     minQuality=Math.min(minQuality,Math.sqrt(12)*det/(dx*dx+dy*dy+ex*ex+ey*ey+(ex-dx)**2+(ey-dy)**2))
     if(z===2)slotArea[slot]+=det*5e-7
     const ids=[a,b,c,middle(a,b),middle(b,c),middle(c,a)]
     display.set(ids,i*6)
     const key=ids.slice(3).map(h=>master[h]).sort((a,b)=>a-b).join('/')+'/'+z
     if(!seen.has(key))seen.set(key,reps.push(i)-1)
     copies[i]=seen.get(key)
   }
   const n=coords.length,ne=reps.length
   if(ne*sectors!==elements.length||n*sectors!==master.filter(k=>k>=0).length)return fail('symmetry')
   if(!slotArea.every(v=>v>0)||n>100000)return fail('size')
   const U=new Int32Array(ne*6),orientation=anti?new Int8Array(ne*6):null
   for(let i=0;i<ne;i++)for(let j=0;j<6;j++){
     const h=display[reps[i]*6+j]
     U[i*6+j]=master[h]===-1?n:master[h]
     if(anti)orientation[i*6+j]=sign[h]
   }
   const strip=m.band?(root.PMIPMBand||require('./pm-ipm-band')).prepare(m.band,middle,master,sign,sectors,U):null
   if(nodes.length!==master.length||n!==coords.length)return fail('band')
   const perm=strip?(root.PMIPMBand||require('./pm-ipm-band')).order(n,strip.graph):ordering(coords,U)
   if(strip)for(let i=0;i<strip.graph.length;i++)strip.graph[i]=perm[strip.graph[i]]
   for(let i=0;i<U.length;i++)U[i]=perm[U[i]]
   for(let i=0;i<master.length;i++)master[i]=master[i]<0?n:perm[master[i]]
   return {...m,...(strip?{strip,arc}:{}),n,ne,reps,master,sign,display,copies,slotArea,U,orientation,minQuality}
 }
 const api={assemble,discretize,winding}
 root.PMIPMGrid=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
