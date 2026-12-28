// SPDX-License-Identifier: GPL-3.0-only
// Full interior-PM rotor, with a single mirrored half-pole triangulation.
// Distances in mm. Angles CCW from +x. Node numbers are not solver DOFs.
(function(root){
 'use strict'
 const section=root.MMSection||require('./pm-section.js')
 const pi=Math.PI,sq=x=>x*x,len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
 const mix=(a,b,f)=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]
 const polar=(r,t)=>[r*Math.sin(t),r*Math.cos(t)]
 const fail=error=>({ok:false,error})
 const edge=(i,j)=>i<j?i*65536+j:j*65536+i
 // Incremental empty-circle insertion. Edges on the physical boundaries
 // are protected beforehand by splitting until their closed diameter
 // disks are empty. Thus these edges must be in any Delaunay completion.
 function triangulate(points,R,size,limit){
   const pts=[[-32*R,-16*R],[32*R,-16*R],[0,32*R]]
   const active=new Set()
   function triangle(i,j,k){
     const [x,y]=pts[i],u=pts[j][0]-x,v=pts[j][1]-y
     const s=pts[k][0]-x,t=pts[k][1]-y
     const d=2*(u*t-s*v)
     if(!(d>R*R*1e-18))throw Error('mesh')
     const a=(u*u+v*v)/d,b=(s*s+t*t)/d
     const h=a*t-b*v,l=b*u-a*s
     active.add({i,j,k,x:x+h,y:y+l,r2:h*h+l*l})
   }
   triangle(0,1,2)
   function add(p){
     const [x,y]=p,edges=new Map(),m=pts.length
     function push(i,j){
       const key=edge(i,j)
       if(!edges.delete(key))edges.set(key,[i,j])
     }
     for(const f of active){
       if(sq(f.x-x)+sq(f.y-y)>f.r2*(1+2e-12))continue
       active.delete(f)
       push(f.i,f.j);push(f.j,f.k);push(f.k,f.i)
     }
     if(!edges.size)throw Error('mesh')
     pts.push(p)
     for(const [i,j] of edges.values())triangle(i,j,m)
   }
   for(const p of points)add(p)
   // Insert the largest deficient circumcentres first, omitting any
   // whose original support has already been retriangulated.
   for(;;){
     const queue=[]
     for(const f of active){
       if(f.i<3||f.j<3||f.k<3||f.tested)continue
       f.tested=true
       const s=size(f.x,f.y,f.r2)
       if(s>1){f.score=s;queue.push(f)}
     }
     if(!queue.length)break
     queue.sort((a,b)=>b.score-a.score)
     for(const f of queue)if(active.has(f)){
       if(points.length>=limit)throw Error('size')
       const p=[f.x,f.y];points.push(p);add(p)
     }
   }
   const result=[]
   for(const {i,j,k} of active)if(i>=3&&j>=3&&k>=3)result.push([i-3,j-3,k-3])
   return result
 }
 // Material boundaries are constrained segments. Once they are verified
 // in the triangulation, a centroid test assigns the whole triangle.
 function inside(poly,x,y){
   let hit=false
   for(let i=0,j=poly.length-1;i<poly.length;j=i++){
     const [a,b]=poly[i],[c,d]=poly[j]
     if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))hit=!hit
   }
   return hit
 }
 function sector(g,level,inserts,refine,local=false){
   const r=g.shaft/2,R=g.bore/2-g.gap,h=pi/g.poles,vee=g.structure==='vee'
   const unit=R/28,step=unit/level,bridge=inserts.shaped?inserts.minBridge:g.bridge??1.2
   // Local axes x=tangential, y=radial. A-C and D-B are the long faces.
   let [A,C,B,D]=inserts.slot
   if(!vee){A=[0,C[1]];D=[0,B[1]]}
   const w=len(A,C),u=(C[0]-A[0])/w,v=(C[1]-A[1])/w
   const {inner:left,outer:right}=inserts
   const [L,H,J,K]=vee?inserts.bar:[A,C,B,D]
   const second=inserts.second,profiles=inserts.shaped||second?[inserts,second].filter(Boolean):null
   if(inserts.shaped){B=inserts.outerPoint;D=inserts.innerPoint}
   const tb=Math.atan2(B[0],B[1]),rb=Math.hypot(...B)
   const points=[],idx=new Map(),outer=new Set(),inner=new Set(),dAxis=new Set(),qAxis=new Set()
   const limit=Math.min(5600,Math.floor(48000/g.poles))
   const eps=1e-11*R
   function node(p){
     const key=Math.round(p[0]/eps)+':'+Math.round(p[1]/eps)
     if(idx.has(key))return idx.get(key)
     if(points.length>=limit)throw Error('size')
     const i=points.push(p)-1;idx.set(key,i)
     return i
   }
   const idB=node(B),idD=node(D),outB=node(polar(R,tb))
   const mid=vee?node([0,D[1]>r+eps?D[1]:Math.hypot(...D)]):idD
   let segments=[]
   function segment(a,b,tag=null){
     if(a===b)return
     if(tag){tag.add(a);tag.add(b)}
     segments.push([a,b,tag])
   }
   function curve(tag,radius,start,end,H){
     const n=Math.max(1,Math.ceil((end-start)*radius/H-1e-9))
     let previous=node(polar(radius,start))
     for(let j=1;j<=n;j++){
       const next=node(polar(radius,start+(end-start)*j/n))
       segment(previous,next,tag);previous=next
     }
   }
   function line(p,q,H,tag=null,graded=false){
     const n=Math.max(1,Math.ceil(len(p,q)/H-1e-9))
     let previous=node(p)
     for(let i=1;i<=n;i++){
       const f=graded&&n>2&&i<n?(i-.5)/(n-1):i/n
       const next=i===n?node(q):node(mix(p,q,f))
       segment(previous,next,tag);previous=next
     }
   }
   curve(inner,r,0,h,2.8*step)
   const edgeStep=local?Math.min(.69*step,.85*g.gap):refine?Math.min(.82*step,1.1*g.gap):1.04*step
   curve(outer,R,0,tb,edgeStep);curve(outer,R,tb,h,edgeStep)
   // Conform the mesh to the air/PM end faces. Keep the physical
   // outer-bridge and center-post cuts on the steel/pocket interface.
   if(profiles){
     for(const o of profiles){
       const [l,h,j,k]=o.bar
       line(l,h,1.25*step,null,true);line(j,k,1.15*step,null,true)
       line(l,k,.75*step,null,true);line(h,j,.75*step,null,true)
       // Each end chain starts and ends on a PM edge already supplied.
       for(const edge of [o.airInner,o.airOuter])
         for(let i=1;i<edge.length;i++)line(edge[i-1],edge[i],.82*step)
     }
   }else{
     if(left){line(A,L,step);line(L,K,.75*step,null,true);line(K,D,step)}
     if(right){line(C,H,step);line(H,J,.75*step,null,true);line(J,B,step)}
     line(L,H,1.25*step,null,true)
     line(C,B,.82*step,null,true)
     line(J,K,1.15*step,null,true)
     if(vee)line(D,A,.77*step,null,true)
   }
   // Place explicit radial flux cuts. An endpoint difference in Az is
   // the integral of normal B along any path between these two points.
   function cut(a,b,n){
     for(let i=1;i<n;i++)node(mix(points[a],points[b],i/n))
   }
   cut(idB,outB,Math.max(2,Math.ceil(bridge/((local?.36:.58)*step))))
   if(vee)cut(idD,mid,Math.max(1,Math.ceil(len(D,points[mid])/((local?.38:.6)*step))))
   const d0=vee?Math.max(r,A[1]):A[1],d1=points[mid][1]
   line([0,r],[0,d0],2.2*step,dAxis,true)
   line([0,d0],[0,d1],(vee?.74:1.12)*step,dAxis)
   line([0,d1],[0,R],1.18*step,dAxis)
   const cq=Math.max(r,Math.hypot(...C)-unit)
   line(polar(r,h),polar(cq,h),2.35*step,qAxis,true)
   line(polar(cq,h),polar(R,h),1.2*step,qAxis)
   function encroaches(p,a,b){
     return (p[0]-a[0])*(p[0]-b[0])+(p[1]-a[1])*(p[1]-b[1])<=sq(eps)
   }
   for(let iteration=0;;iteration++){
     const before=segments;segments=[]
     for(const [i,j,tag] of before){
       const a=points[i],b=points[j]
       if(points.some((p,k)=>i!==k&&j!==k&&encroaches(p,a,b))){
         let m=mix(a,b,.5)
         if(tag===inner||tag===outer){
           const scale=(tag===inner?r:R)/Math.hypot(...m)
           m=[m[0]*scale,m[1]*scale]
         }
         const k=node(m)
         if(k===i||k===j)throw Error('mesh')
         segment(i,k,tag);segment(k,j,tag)
       }else segment(i,j,tag)
     }
     if(segments.length===before.length)break
     if(iteration>25)throw Error('mesh')
   }
   const cs=Math.cos(h),sn=Math.sin(h)
   function size(x,y,r2){
     const radius=Math.hypot(x,y)
     if(x<eps||y*sn-x*cs<eps||radius<r+eps||radius>R-eps)return 0
     const p=[x,y],dx=x-A[0],dy=y-A[1]
     const q=dx*u+dy*v,z=-dx*v+dy*u
     const distance=Math.hypot(Math.max(-q,0,q-w),Math.max(-z,0,z-g.magnet))
     const target=Math.min(2.95*unit,1.22*unit+.43*distance,1.16*unit+.41*(R-radius),
       Math.min((refine?.23:.36)*unit,.43*bridge)+(refine?.40:.5)*len(p,B),
       vee?Math.min(.4*unit,.4*(g.web??1.2))+.44*len(p,D):Infinity,
       .6*unit+.52*len(p,C),vee?.58*unit+.52*len(p,A):Infinity)
     const nearSecond=second?Math.min(.58*unit+.52*len(p,second.innerPoint),.58*unit+.52*len(p,second.outerPoint),
       .6*unit+.52*len(p,second.slot[0]),.6*unit+.52*len(p,second.slot[1])):Infinity
     const corner=local?Math.min(
       Math.min(.16*unit,.21*bridge)+.39*len(p,B),
       vee?Math.min(.18*unit,.2*(g.web??1.2))+.37*len(p,D):Infinity,
       .31*unit+.48*len(p,C),vee?.31*unit+.48*len(p,A):Infinity,
       second?.bar?Math.min(...second.bar.map(t=>.27*unit+.45*len(p,t))):Infinity):Infinity
     const score=r2*level*level/sq(.85*Math.min(target,nearSecond,corner))
     if(score<=1)return 0
     for(const [i,j] of segments)if(encroaches(p,points[i],points[j]))return 0
     return score
   }
   const faces=triangulate(points,R,size,limit)
   const incidence=new Map()
   let minQuality=1,area=0,magnetArea=0,innerAir=0,outerAir=0
   function count(i,j){
     const key=edge(i,j);incidence.set(key,(incidence.get(key)||0)+1)
   }
   const elements=[],areas=[[0,0,0],[0,0,0]]
   for(const [i,j,k] of faces){
     if(inner.has(i)&&inner.has(j)&&inner.has(k))continue
     const a=points[i],b=points[j],c=points[k]
     const x=(a[0]+b[0]+c[0])/3,y=(a[1]+b[1]+c[1])/3
     const z=-(x-A[0])*v+(y-A[1])*u,q=(x-A[0])*u+(y-A[1])*v
     const aa=((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2
     const quality=4*Math.sqrt(3)*aa/(sq(len(a,b))+sq(len(b,c))+sq(len(c,a)))
     minQuality=Math.min(minQuality,quality)
     const pocket=q>0&&q<w&&z>0&&z<g.magnet
     // 11 and 12 are real air. Regions 7-10 use nonlinear rotor steel.
     const outerBridge=Math.abs(x*B[1]-y*B[0])/rb<Math.min(1.4*bridge,.55*g.magnet)
       &&Math.hypot(x,y)>rb-.5*bridge
     const web=vee&&((q<0&&y>A[1]&&y<D[1])||(second&&y>second.slot[0][1]&&
       y<second.innerPoint[1]&&(x-second.slot[0][0])*u+(y-second.slot[0][1])*v<0))
     const shoe=z>g.magnet&&x*B[1]<y*B[0]
     let region=outerBridge?8:web?9:shoe?10:7,layer=0
     if(profiles){
       for(const o of profiles){
         const tag=inside(o.bar,x,y)?1:inside(o.airInner,x,y)?11:inside(o.airOuter,x,y)?12:0
         if(!tag)continue
         region=tag;layer=o===second?1:0
         areas[layer][tag===1?0:tag-10]+=aa
         break
       }
     }else if(pocket)region=q<left?11:q>w-right?12:1
     area+=aa
     if(region===1)magnetArea+=aa
     if(region===11)innerAir+=aa
     if(region===12)outerAir+=aa
     elements.push([i,j,k,region,layer])
     count(i,j);count(j,k);count(k,i)
   }
   const perimeter=new Set()
   for(const [i,j,tag] of segments){
     const k=edge(i,j)
     if(incidence.get(k)!==(tag?1:2))throw Error('mesh')
     if(tag)perimeter.add(k)
   }
   for(const [k,n] of incidence)if(n!==(perimeter.has(k)?1:2))throw Error('mesh')
   if(!(minQuality>1e-7))throw Error('mesh')
   if(profiles){
     profiles.forEach((o,i)=>{
       const exact=[len(o.bar[0],o.bar[1])*g.magnet,o.innerArea,o.outerArea]
       for(let j=0;j<3;j++)if(Math.abs(areas[i][j]-exact[j])>1e-8*Math.max(1e-4,exact[j]))throw Error('mesh')
     })
   }else for(const [actual,width] of [[magnetArea,w-left-right],[innerAir,left],[outerAir,right]])
     if(Math.abs(actual-width*g.magnet)>1e-8*width*g.magnet)throw Error('mesh')
   const byX=(i,j)=>points[i][0]-points[j][0]
   return {points,elements,outer:[...outer].sort(byX),inner:[...inner].sort(byX),
     dAxis,qAxis,idB,idD,outB,mid,idK:node(K),idJ:node(J),
     idK2:second?node(second.bar[3]):-1,idJ2:second?node(second.bar[2]):-1,u,v,minQuality,area,magnetArea,innerAir,outerAir}
 }
 function build(input={}){
   const {g,level=1}=input||{}
   if(!g||!['flat','vee'].includes(g.structure)||!Number.isInteger(level)||level<1||level>3)return fail('options')
   const inserts=section.inserts(g,level)
   if(typeof inserts==='string')return fail('geometry')
   let s
   try{s=sector(g,level,inserts,input.resolveGap===true,input.poleStudy===true)}catch(e){return fail(e.message==='size'?'size':'mesh')}
   const nodes=[],elements=[],layers=[],outer=[],inner=[],cuts=[],seams=new Map()
   const poles=g.poles
   // Half pole in +azimuth follows its d axis. The reflected half extends
   // from q to the d axis of the next pole. Both share each seam vertex.
   for(let j=0;j<2*poles;j++){
     const side=j%2?-1:1,pole=Math.floor((j+1)/2)%poles,polarity=pole%2?-1:1
     const t=2*pi*pole/poles,c=Math.cos(t),d=Math.sin(t)
     const ids=s.points.map(([x,y],i)=>{
       const seam=s.dAxis.has(i)?2*pole:s.qAxis.has(i)?j|1:null
       if(seam!=null){
         const key=seam*65536+i
         if(seams.has(key))return seams.get(key)
         seams.set(key,nodes.length)
       }
       return nodes.push([y*c-side*x*d,y*d+side*x*c])-1
     })
     for(const [a,b,k,z,layer] of s.elements){
       // Local (tangent,radial) to global Cartesian flips orientation
       // on the CCW half; rotate the magnet normal in the same frame.
       const e=side===1?[ids[a],ids[k],ids[b],z]:[ids[a],ids[b],ids[k],z]
       if(z===1)e.push(polarity*(s.u*c+side*s.v*d),polarity*(s.u*d-side*s.v*c))
       elements.push(e);layers.push(layer)
     }
     for(const [arr,source] of [[outer,s.outer],[inner,s.inner]]){
       for(let i=0;i<source.length-1;i++)arr.push(ids[source[side===1?i:source.length-1-i]])
     }
     cuts.push({pole,side,bridge:[ids[s.idB],ids[s.outB]],web:g.structure==='vee'?[ids[s.idD],ids[s.mid]]:null,
       bar:[ids[s.idK],ids[s.idJ]],...(s.idK2>=0?{bar2:[ids[s.idK2],ids[s.idJ2]]}:{})})
   }
   return {ok:true,nodes,elements,layers:Uint8Array.from(layers),outer,inner,cuts,minQuality:s.minQuality,
     area:s.area*2*poles,magnetArea:s.magnetArea*2*poles,
     innerAirArea:s.innerAir*2*poles,outerAirArea:s.outerAir*2*poles}
 }
 root.PMIPMMesh={build}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.PMIPMMesh
})(globalThis)
