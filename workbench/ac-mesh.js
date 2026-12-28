// SPDX-License-Identifier: GPL-3.0-only
// Full-section polar mesh, dimensions in mm. The geometry and current
// carriers are AC-specific. Only the P2 connectivity and moving gap
// operator are shared with the existing planar field solver.
(function(root){
 'use strict'
 const D=root.MMACDesign||require('./ac-design')
 const W=root.MMWindingLayout||require('./winding-layout')
 const S=root.MMPMSubdomain||require('./pm-subdomain')
 const P=root.PMIPMGrid||require('./pm-ipm-grid')
 const pi=Math.PI,tau=2*pi,cos=Math.cos,sin=Math.sin,hypot=Math.hypot
 const gcd=(a,b)=>b?gcd(b,a%b):a, polar=(r,t)=>[r*cos(t),r*sin(t)]
 const mix=([x,y],[u,v],f)=>[x+(u-x)*f,y+(v-y)*f]
 const rotate=([x,y],t)=>[x*cos(t)-y*sin(t),x*sin(t)+y*cos(t)]
 const dist=(a,b)=>hypot(a[0]-b[0],a[1]-b[1])
 const determinant=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(a-x)*(v-y)
 const fail=error=>({ok:false,error})
 function winding(g){
   const {Q,poles}=g,p=poles/2,layout=W.solve({Q,POLES:poles,LAYERS:2,PITCH:g.throw,BRANCH:1})
   if(!layout.ok)return null
   const basis=S.sheets(layout,Q,p),stator=Array.from({length:Q},()=>[null,null])
   const phases={A:[1,0],B:[-.5,Math.sqrt(.75)],C:[-.5,-Math.sqrt(.75)]}
   for(const {phase,start,end,sign}of layout.coils){
     const u=phases[phase].map(x=>x*sign)
     stator[start-1][0]=u
     stator[end-1][1]=u.map(x=>-x)
   }
   if(!basis||stator.some(s=>!s[0]||!s[1]))return null
   return {reference:basis.reference,stator,coils:layout.coils}
 }
 // Stitch unlike circumferential resolutions by ordering edge normals.
 function stitch(m,inner,outer,region){
   function cycle(ids){
     const angles=ids.map(i=>Math.atan2(m.nodes[i][1],m.nodes[i][0]))
     return ids.map((i,j)=>{
       const k=(j+1)%ids.length,a=angles[j],t=a+((angles[k]-a+tau)%tau)*.5
       return {i,next:ids[k],angle:(t+tau+1e-10)%tau}
     }).sort((a,b)=>a.angle-b.angle)
   }
   const u=cycle(inner),v=cycle(outer)
   let i=0,j=0,a=u[0].i,b=v[0].i
   while(i<u.length||j<v.length){
     if(j===v.length||i<u.length&&u[i].angle<=v[j].angle+1e-10){
       const n=u[i++].next
       m.elements.push([a,b,n,region]);a=n
     }else{
       const n=v[j++].next
       m.elements.push([a,b,n,region]);b=n
     }
   }
 }
 // Matched slot flanks. The first and last copper layer of each coil
 // are distinct integration domains, including with short-pitched windings.
 function slots(m,g,level,angle,cage){
   const n=cage?g.bars:g.Q,r=g.bore/2-(cage?g.gap:0),half=pi/n
   const slot=(cage?g.barWidth:g.slotWidth)/2,mouth=(cage?g.barOpening:g.opening)/2
   const lip=cage?r-g.barBridge:r+g.tip,base=cage?lip-g.barDepth:r+g.slotDepth
   const start=Math.asin(mouth/r),q=Math.atan2(slot,lip)
   const flange=mouth===slot?start:Math.min(half-.12*(half-start),Math.max(q,start+.75*(slot-mouth)/r))
   // Resolve the flux crossing the mouth, rather than only bounding
   // the sagitta of an empty circular air gap.
   const chord=Math.sqrt(.75*g.gap/r)
   const steps=[],safe=m.legacy?chord:Math.min(chord,Math.max(tau/(24*n*level),2.5*g.gap/(r*Math.sqrt(level))))
   function cut(u,v,min){
     if(v-u<1e-12)return
     const count=Math.max(min,Math.ceil((v-u)/safe))
     for(let i=0;i<count;i++)steps.push(u+(v-u)*i/count)
   }
   cut(0,start,level);cut(start,flange,level);cut(flange,half,level+1)
   const angles=[-half,...steps.slice(1).reverse().map(x=>-x),...steps]
   const row=[],rim=[],core=[]
   const layers=cage?m.slices:2
   const lipN=level,bodyN=layers*Math.ceil(2*(level+1)/layers),backN=cage?0:1+level
   const add=xy=>m.nodes.push(xy)-1
   for(let j=0;j<n;j++)for(const u of angles){
     const v=Math.abs(u),s=u<0?-1:1,f=(v-flange)/(half-flange)
     const y=v<=start?mouth*v/start:v<=flange?mouth+(slot-mouth)*(v-start)/(flange-start):slot
     const contour=x=>{
       const t=Math.atan2(slot,x)
       return v<=flange?[x,s*y]:polar(hypot(x,slot),s*(t+f*(half-t)))
     }
     const a=polar(r,u),b=contour(lip),c=contour(base),d=polar(g.od/2,Math.atan2(c[1],c[0]))
     const line=[],push=p=>line.push(add(rotate(p,angle+j*tau/n)))
     for(let i=0;i<lipN;i++)push(mix(a,b,i/lipN))
     for(let i=0;i<bodyN;i++)push(mix(b,c,i/bodyN))
     for(let i=0;i<backN;i++)push(mix(c,d,i/backN))
     push(cage?c:d)
     row.push(line);rim.push(line[0]);core.push(line.at(-1))
     if(!cage)m.outside.add(line.at(-1))
   }
   for(let i=0;i<row.length;i++){
     const k=i%angles.length,j=(i-k)/angles.length,u=(angles[k]+(angles[k+1]??half))*.5
     const x=row[i],y=row[(i+1)%row.length]
     for(let h=0;h<x.length-1;h++){
       const tip=h<lipN,back=h>=lipN+bodyN
       const air=Math.abs(u)<(tip?start:flange)
       const region=cage?(air?1:6):back?5:air?(tip?3:2):4
       const layer=tip?0:Math.min(layers-1,Math.floor((h-lipN)*layers/bodyN))
       const a=x[h],b=x[h+1],c=y[h+1],d=y[h]
       const tri=(a,b,c)=>m.elements.push(cage?[a,c,b,region,layer,0,j]:[a,b,c,region,layer,0,j])
       if(u<0){tri(a,b,c);tri(a,c,d)}
       else{tri(a,b,d);tri(b,c,d)}
     }
   }
   return {rim,core}
 }
 function cageRotor(m,g,level,angle){
   const {rim,core}=slots(m,g,level,angle,true)
   const r=g.bore/2-g.gap-g.barBridge-g.barDepth,shaft=g.shaft/2,unit=gcd(g.bars,g.poles)
   const center=m.nodes.push([0,0])-1
   m.inside.add(center)
   let inner=null
   // Less angular resolution is needed toward the shaft centre.
   const radial=Math.max(4,r/7)/level
   for(const [a,b,z]of [[0,shaft,7],[shaft,r,6]]){
     const n=Math.ceil((b-a)/radial)
     for(let i=1;i<=n;i++){
       const t=a+(b-a)*i/n
       if(z===6&&i===n){stitch(m,inner,core,z);break}
       // The first shaft ring has at least one spoke in every pole.
       const count=unit*Math.ceil(Math.max(10,tau*t/(.8*radial))/unit)
       const out=Array.from({length:count},(_,k)=>m.nodes.push(polar(t,angle+tau*k/count))-1)
       if(inner)stitch(m,inner,out,z)
       else for(let j=0;j<count;j++)m.elements.push([center,out[j],out[(j+1)%count],z])
       inner=out
       if(i===n)m.arcRings.push(out)
     }
   }
   return rim
 }
 // Incremental Delaunay construction on one SynRM pole. Segments are
 // recovered by splitting missing edges; unrecovered constraints reject
 // the solve. Polygons are not inferred from a colour at the nearest node.
 function triangulate(points,R){
   const N=points.length,pts=points.concat([[-12*R,-9*R],[12*R,-9*R],[0,14*R]])
   const scale=N+3,active=[],done=[]
   function face(i,j,k){
     const a=pts[i],b=pts[j],c=pts[k],d=2*determinant(a,b,c)
     if(Math.abs(d)<1e-11)return
     const u=b[0]-a[0],v=b[1]-a[1],x=c[0]-a[0],y=c[1]-a[1],s=u*u+v*v,t=x*x+y*y
     const dx=(s*y-t*v)/d,dy=(t*u-s*x)/d
     active.push({i,j:d<0?k:j,k:d<0?j:k,x:a[0]+dx,y:a[1]+dy,r2:dx*dx+dy*dy})
   }
   face(N,N+1,N+2)
   const order=points.map((_,i)=>i).sort((i,j)=>pts[i][0]-pts[j][0]||pts[i][1]-pts[j][1])
   for(const q of order){
     const [x,y]=pts[q],edges=new Map()
     function boundary(i,j){
       const k=Math.min(i,j)*scale+Math.max(i,j)
       if(edges.has(k))edges.delete(k);else edges.set(k,[i,j])
     }
     for(let h=active.length-1;h>=0;h--){
       const t=active[h],u=x-t.x,v=y-t.y
       if(u*u+v*v<=t.r2*(1+1e-12)){
         boundary(t.i,t.j);boundary(t.j,t.k);boundary(t.k,t.i)
       }else if(u>0&&u*u>t.r2*(1+1e-12))done.push(t)
       else continue
       active[h]=active.at(-1);active.pop()
     }
     for(const [i,j]of edges.values())face(i,j,q)
   }
   return done.concat(active).filter(t=>t.i<N&&t.j<N&&t.k<N).map(t=>[t.i,t.j,t.k])
 }
 function contains(p,x,y){
   let inside=false
   for(let j=0,i=p.length-1;j<p.length;i=j++){
     const [a,b]=p[i],[c,d]=p[j]
     if((b>y)!==(d>y)&&x<a+(y-b)*(c-a)/(d-b))inside=!inside
   }
   return inside
 }
 function pole(g,level,legacy){
   const n=g.poles,a=tau/n,r=g.bore/2-g.gap,b=g.shaft/2
   const h=Math.max(2.5,r/11)/(1+.65*(level-1))
   const p=[],cache=new Map(),segments=[],outer=[],shaft=[],left=[],right=[]
   function add(q){
     const key=q.map(u=>Math.round(u*1e8)).join('/')
     if(cache.has(key))return cache.get(key)
     const i=p.push(q)-1;cache.set(key,i)
     return i
   }
   const cuts=(u,v,N)=>Array.from({length:N},(_,i)=>u+(v-u)*i/N)
   const width=Math.min(h*.54,Math.sqrt(.70*r*g.gap))
   for(const [rad,ds,ids] of [[r,width,outer],[b,h*.68,shaft]]){
     const steps=Math.max(4,Math.ceil(rad*a/ds))
     for(let i=0;i<=steps;i++)ids.push(add(polar(rad,a*i/steps)))
     for(let j=0;j<steps;j++)segments.push([ids[j],ids[j+1],ids===outer?1:2])
   }
   const edgeStep=Math.min(h,Math.max(1,g.barriers[0].web*.5))
   for(const rad of [...cuts(0,b,Math.ceil(b/h)),...cuts(b,r,Math.ceil((r-b)/edgeStep)),r]){
     left.push(add([rad,0]));right.push(add(polar(rad,a)))
   }
   for(const ids of [left,right])for(let i=1;i<ids.length;i++)segments.push([ids[i-1],ids[i],1])
   const shapes=[],tips=[],walls=[]
   for(const layer of g.barriers){
    const face=D.barrierFace(g,layer)
    for(const [u,v]of [[face.low.t,face.high.t],[a-face.high.t,a-face.low.t]])tips.push({u,v,t:layer.bridge})
    for(const poly of D.barrierParts(g,layer,Math.min(h*.42,1/level))){
     const step=Math.min(h*.78,Math.max(1.2,Math.min(layer.inner,layer.outer)*1.2)/Math.sqrt(level))
     const ids=[]
     for(let j=0;j<poly.length;j++){
       const A=poly[j],B=poly[(j+1)%poly.length],count=Math.ceil(dist(A,B)/step)
       const dx=B[0]-A[0],dy=B[1]-A[1]
       if(count)walls.push([A[0],A[1],dx,dy,1/(dx*dx+dy*dy),Math.min(layer.inner,layer.outer)*.5])
       for(let i=0;i<count;i++)ids.push(add(mix(A,B,i/count)))
     }
     for(let j=0;j<ids.length;j++)segments.push([ids[j],ids[(j+1)%ids.length],2])
     shapes.push(poly)
    }
   }
   function nearWall(x,y,clear){
     for(const [a,b,u,v,w,h] of walls){
       const t=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)*w))
       if((x-a-t*u)**2+(y-b-t*v)**2<(clear??h)**2)return true
     }
     return false
   }
   if(!legacy){
     // Add one or more layers of points across each external bridge,
     // and grade the steel returns at both corners of every U.
     function seed(x,y,d){
       const rad=hypot(x,y)
       if(rad>r-d||rad<b+d||Math.atan2(y,x)>a||y<d||sin(a)*x-cos(a)*y<d||nearWall(x,y,d))return
       for(const q of p)if((q[0]-x)**2+(q[1]-y)**2<d*d)return
       add([x,y])
     }
     for(const {u,v,t} of tips){
       const n=Math.max(2,Math.ceil((v-u)*r/(Math.max(.5,t)*1.1)))
       for(let j=0;j<=n;j++)for(let i=1;i<=level;i++){
         const q=polar(r-t*i/(level+1),u+(v-u)*j/n)
         seed(q[0],q[1],.26*Math.min(.8,t/level))
       }
     }
     for(const poly of shapes)for(const [x,y]of poly){
       if(hypot(x,y)>r-.8*h)continue
       for(let j=0;j<6;j++){
         const t=tau*j/6,rad=h*.28
         seed(x+rad*cos(t),y+rad*sin(t),rad*.52)
       }
     }
     if(g.post)for(const layer of g.barriers)for(let i=0;i<=level+1;i++){
       const [x,y]=polar(layer.diameter/2+layer.inner*i/(level+1),a/2)
       seed(x,y,.24*Math.min(g.post,layer.inner/(level+1)))
     }
   }
   // A triangular interior lattice, with clearance from every prescribed
   // edge and corner. Optional fine levels subdivide both the iron and air.
   const count=p.length,dy=Math.sqrt(.75)*h
   for(let j=1;j*dy<r;j++){
     const y=j*dy
     for(let k=Math.floor(r*Math.min(0,cos(a))/h);k*h<r;k++){
       const x=h*(k+(j%2)*.5),q=[x,y],rad=hypot(x,y)
       if(rad>r-.55*h||Math.atan2(y,x)>a||Math.abs(rad-b)<.4*h||sin(a)*x-cos(a)*y<.52*h)continue
       let good=true
       for(let i=0;i<count;i++)if((x-p[i][0])**2+(y-p[i][1])**2<.3*h*h){good=false;break}
       if(good)add(q)
     }
   }
   const edge=(i,j)=>Math.min(i,j)*100000+Math.max(i,j)
   for(let pass=0;pass<12;pass++){
     if(p.length>12000)return null
     const T=triangulate(p,r),mult=new Map()
     for(const tri of T)for(let j=0;j<3;j++){
       const k=edge(tri[j],tri[(j+1)%3])
       mult.set(k,1+(mult.get(k)||0))
     }
     let complete=true
     for(let j=segments.length-1;j>=0;j--){
       const [u,v,target]=segments[j],key=edge(u,v)
       if(mult.get(key)===target)continue
       // Outer and radial boundaries must remain conformal on repetition.
       if(target===1||mult.has(key)||shaft.includes(u)&&shaft.includes(v))return null
       const h=add(mix(p[u],p[v],.5))
       if(h===u||h===v)return null
       segments[j]=[u,h,2];segments.push([h,v,2]);complete=false
     }
     if(!complete)continue
     if(Array.from(mult.values()).filter(v=>v===1).length!==outer.length-1+2*(left.length-1))return null
     for(const tri of T){
       const [A,B,C]=tri.map(i=>p[i]),x=(A[0]+B[0]+C[0])/3,y=(A[1]+B[1]+C[1])/3
       const rad=hypot(x,y),theta=Math.atan2(y,x)
       const bridge=!legacy&&tips.some(({u,v,t})=>rad>=r-t&&theta>=u-t/r&&theta<=v+t/r)
       tri.push(rad<b?7:shapes.some(s=>contains(s,x,y))?8:bridge?9:!legacy&&nearWall(x,y)?10:6)
     }
     return {p,T,left,right,outer,shaft}
   }
 }
 function synRotor(m,g,level,angle){
   const wedge=pole(g,level,m.legacy)
   if(!wedge)return null
   const {p,T,left,right,outer,shaft}=wedge,n=g.poles,rim=[],hub=[]
   const center=m.nodes.push([0,0])-1
   m.inside.add(center)
   const dup=Array.from({length:n},()=>new Int32Array(p.length).fill(-1))
   for(let j=0;j<n;j++){
     const row=dup[j],prev=dup[(j+n-1)%n]
     row[left[0]]=center
     for(let i=1;i<left.length;i++){
       const h=m.nodes.push(rotate(p[left[i]],angle+j*tau/n))-1
       row[left[i]]=h;prev[right[i]]=h
     }
   }
   for(let j=0;j<n;j++){
     const map=dup[j]
     for(let i=0;i<p.length;i++)if(map[i]<0)map[i]=m.nodes.push(rotate(p[i],angle+j*tau/n))-1
     for(const [a,b,c,z]of T)m.elements.push([map[a],map[b],map[c],z])
     for(let i=0;i<outer.length-1;i++)rim.push(map[outer[i]])
     for(let i=0;i<shaft.length-1;i++)hub.push(map[shaft[i]])
   }
   m.arcRings.push(hub)
   return rim
 }
 function assemble(g,level=1,delta=0,full=false,legacy=false,slices=2){
   if(!g||g.rotor!=='inner'||!['cage','synrm'].includes(g.structure)||![1,2,3].includes(level)||!Number.isFinite(delta))return fail('geometry')
   if(![g.slotDepth,g.slotWidth,g.opening,g.tip,g.throw,g.stackingFactor].every(Number.isFinite)||
      (g.structure==='cage'?![g.barWidth,g.barDepth,g.barBridge,g.barOpening,g.ringArea,g.ringDiameter,
        g.rho,g.rotorTemp].every(Number.isFinite):!Array.isArray(g.barriers)))return fail('geometry')
   if(g.structure==='cage'&&![1,2,4,6,8].includes(slices))return fail('options')
   const validation=D.prepare(g)
   if(!validation.ok)return validation
   const w=winding(g)
   if(!w)return fail('winding')
   const {Q,poles,gap}=g,cage=g.structure==='cage',R=g.bore/2,p=poles/2
   const repeat=cage?gcd(g.bars,poles):poles
   const sectors=full?1:repeat,anti=Boolean((poles/sectors)%2)
   const alpha=w.reference/p+delta
   // The periodic winding relation must hold for each layer independently.
   for(let i=0;i<Q;i++)for(let k=0;k<2;k++){
     const a=w.stator[i][k],b=w.stator[(i+Q/sectors)%Q][k],s=anti?-1:1
     if(hypot(a[0]-s*b[0],a[1]-s*b[1])>1e-10)return fail('winding')
   }
   const m={ok:true,R,sectors,anti,w,alpha,delta,level,legacy,slices,nodes:[],elements:[],arcRings:[],inside:new Set(),outside:new Set()}
   const rotor=cage?cageRotor(m,g,level,alpha):synRotor(m,g,level,alpha)
   if(!rotor)return fail('barrier-mesh')
   const {rim,core}=slots(m,g,level,0,false)
   const minimum=Math.max(rotor.length,rim.length,128*level,legacy?0:Math.min(2048,pi*R*Math.sqrt(level)/gap))
   const teeth=cage?g.bars:poles,common=Q*teeth/gcd(Q,teeth)
   const unit=legacy?repeat:common<=minimum*.65?common:Q
   const steps=Math.ceil(minimum/unit)*unit
   if(m.elements.length+4*steps>190000)return fail('size')
   const r1=R-.625*gap,r2=R-.375*gap
   const ring=(r,t)=>Array.from({length:steps},(_,k)=>m.nodes.push(polar(r,t+tau*k/steps))-1)
   const inner=ring(r1,alpha),outer=ring(r2,0)
   stitch(m,rotor,inner,0);stitch(m,outer,rim,0)
   m.arcRings.push(rotor,inner,outer,rim,core)
   m.band={inner,outer,r1,r2,angle:alpha}
   m.gapMesh={steps,layers:3,sliding:true,curved:true}
   return m
 }
 function build(g,level=1,delta=0,full=false,legacy=false,slices=2){
   const m=assemble(g,level,delta,full,legacy,slices)
   if(!m.ok)return m
   // The common fold keys quantise r to 1e-6 mm. A midpoint exactly
   // on a half bin can round in opposite directions in two sectors.
   // Retry with shifted bin boundaries, then undo the transformation.
   let z=P.discretize({...m,nodes:m.nodes.slice()},g)
   if(z.error==='symmetry'){
     const q=1+1.371e-10,t=1.971e-10,scale=(v,k,u)=>rotate([k*v[0],k*v[1]],u)
     z=P.discretize({...m,nodes:m.nodes.map(v=>scale(v,q,t))},g)
     if(z.ok){
       z.nodes=z.nodes.map(v=>scale(v,1/q,-t))
       z.slotArea=z.slotArea.map(v=>v/(q*q))
     }
   }
   return z
 }
 const api={assemble,build,winding}
 root.MMACMesh=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
