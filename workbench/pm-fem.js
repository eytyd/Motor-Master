// SPDX-License-Identifier: GPL-3.0-only
// Standalone SI planar magnetostatics. Piecewise linear Az, constant
// isotropic material and current in each triangle. See pm-fem.md.
(function(root){
 'use strict'
 const mu0=4e-7*Math.PI
 const limits=Object.freeze({nodes:50000,elements:100000,regions:4096,loads:300000,iterations:4000})
 const finite=Number.isFinite
 const pair=v=>Array.isArray(v)&&v.length===2&&finite(v[0])&&finite(v[1])
 const fail=(error,index)=>index===undefined?{ok:false,error}:{ok:false,error,index}

 // Diagonal-preconditioned conjugate gradients on the free nodes. One
 // entry per undirected edge stores both symmetric off-diagonal entries.
 function iterate(free,diag,rhs,left,right,value,count,tol,limit){
   const n=diag.length,x=new Float64Array(n)
   let scale=0
   for(const i of free)scale=Math.max(scale,Math.abs(rhs[i]))
   if(!finite(scale))return fail('numeric')
   if(scale===0)return {ok:true,x,iterations:0,residual:0}
   const p=new Float64Array(n),Ap=new Float64Array(n),r=new Float64Array(n)
   let norm=0
   for(const i of free){
     r[i]=rhs[i]/scale
     norm+=r[i]*r[i]
   }
   function product(v){
     for(const i of free)Ap[i]=diag[i]*v[i]
     for(let k=0;k<count;k++){
       const a=left[k],b=right[k],w=value[k]
       Ap[a]+=w*v[b]
       Ap[b]+=w*v[a]
     }
   }
   let prev=0
   for(let iterations=1;iterations<=limit;iterations++){
     let rho=0
     for(const i of free)rho+=r[i]*(r[i]/diag[i])
     if(!(rho>0&&finite(rho)))return fail('numeric')
     const beta=prev?rho/prev:0
     for(const i of free)p[i]=r[i]/diag[i]+beta*p[i]
     product(p)
     let denom=0
     for(const i of free)denom+=p[i]*Ap[i]
     if(!(denom>0&&finite(denom)))return fail('numeric')
     const alpha=rho/denom
     let sum=0
     for(const i of free){
       x[i]+=alpha*p[i]
       r[i]-=alpha*Ap[i]
       sum+=r[i]*r[i]
     }
     if(!finite(sum))return fail('numeric')
     prev=rho
     if(sum<=tol*tol*norm||iterations===limit){
       // Confirm using the assembled operator. Restart if accumulated
       // roundoff made the recursively updated residual too optimistic.
       product(x)
       sum=0
       for(const i of free){
         r[i]=rhs[i]/scale-Ap[i]
         sum+=r[i]*r[i]
       }
       const residual=Math.sqrt(sum/norm)
       if(!finite(residual))return fail('numeric')
       if(residual<=tol){
         for(const i of free)x[i]*=scale
         return {ok:true,x,iterations,residual}
       }
       if(iterations===limit)return {ok:false,error:'convergence',iterations,residual}
       prev=0
     }
   }
 }

 function solve(input){
   if(!input||typeof input!=='object')return fail('input')
   const {nodes,elements,regions,fixed,loads=[],origin=[0,0],tolerance=1e-10,maxIterations=2000}=input
   if(![nodes,elements,regions,fixed].every(Array.isArray)||!pair(origin))return fail('input')
   const n=nodes.length
   if(n<3||n>limits.nodes||!elements.length||elements.length>limits.elements||
      !regions.length||regions.length>limits.regions)return fail('size')
   if(!fixed.length||fixed.length>n)return fail('boundary')
   if(!Array.isArray(loads))return fail('load')
   if(loads.length>limits.loads)return fail('size')
   if(!(finite(tolerance)&&tolerance>0&&tolerance<1&&Number.isInteger(maxIterations)&&
     maxIterations>=1&&maxIterations<=limits.iterations))return fail('options')
   const mat=[]
   for(let i=0;i<regions.length;i++){
     const region=regions[i]
     if(!region||typeof region!=='object')return fail('region',i)
     const {muR,Jz=0,remanence=[0,0]}=region
     if(!finite(muR)||muR<=0||!finite(Jz)||!pair(remanence))return fail('region',i)
     mat.push({muR,Jz,remanence})
   }
   const parent=new Int32Array(n),coordinates=new Set()
   for(let i=0;i<n;i++){
     if(!pair(nodes[i]))return fail('node',i)
     const key=nodes[i].join(',')
     if(coordinates.has(key))return fail('node',i)
     coordinates.add(key)
     parent[i]=i
   }
   function find(i){
     while(parent[i]!==i){
       parent[i]=parent[parent[i]]
       i=parent[i]
     }
     return i
   }
   const valid=i=>Number.isInteger(i)&&i>=0&&i<n
   const diag=new Float64Array(n),rhs=new Float64Array(n)
   const edges=new Map(),dets=new Float64Array(elements.length)
   for(let t=0;t<elements.length;t++){
     const ids=elements[t]
     if(!Array.isArray(ids)||ids.length!==4)return fail('element',t)
     const [a,b,c,region]=ids
     if(!valid(a)||!valid(b)||!valid(c)||!Number.isInteger(region)||region<0||region>=mat.length)
       return fail('element',t)
     const [x,y]=nodes[a],dx=nodes[b][0]-x,dy=nodes[b][1]-y,ex=nodes[c][0]-x,ey=nodes[c][1]-y
     const det=dx*ey-ex*dy
     const size=Math.max(dx*dx+dy*dy,ex*ex+ey*ey,(dx-ex)**2+(dy-ey)**2)
     if(!finite(det)||!(Math.abs(det)>1e-12*size))return fail('degenerate',t)
     dets[t]=det
     const area=Math.abs(det)/2
     const {muR,Jz,remanence:[rx,ry]}=mat[region]
     // Scale the weak form by mu0. Curl(N_i e_z)=(gy_i,-gx_i).
     const gx=[(dy-ey)/det,ey/det,-dy/det],gy=[(ex-dx)/det,-ex/det,dx/det]
     const w=area/muR,load=mu0*Jz*area/3
     if(!(w>0&&finite(w)))return fail('numeric',t)
     for(let i=0;i<3;i++){
       const j=(i+1)%3,u=ids[i],v=ids[j]
       diag[u]+=w*(gx[i]*gx[i]+gy[i]*gy[i])
       rhs[u]+=load+w*(rx*gy[i]-ry*gx[i])
       const k=w*(gx[i]*gx[j]+gy[i]*gy[j])
       if(!finite(k)||!finite(diag[u])||!finite(rhs[u]))return fail('numeric',t)
       const key=Math.min(u,v)*n+Math.max(u,v)
       const side=(u<v?1:-1)*Math.sign(det)
       const edge=edges.get(key)
       if(!edge)edges.set(key,{u,v,side,k})
       else{
         // A second triangle must lie on the opposite side. Reject a
         // duplicate, overlap on a shared edge, or third incident face.
         if(edge.side!==-side)return fail('edge',t)
         edge.side=0
         edge.k+=k
       }
     }
     parent[find(b)]=find(a)
     parent[find(c)]=find(a)
   }
   // Already integrated nodal currents in amperes, including flux
   // boundaries and internal current sheets. Shared nodes accumulate.
   for(let j=0;j<loads.length;j++){
     const f=loads[j]
     if(!pair(f)||!valid(f[0]))return fail('load',j)
     rhs[f[0]]+=mu0*f[1]
     if(!finite(rhs[f[0]]))return fail('numeric',j)
   }
   const boundary=new Uint8Array(n),locked=new Uint8Array(n)
   for(const {u,v,side} of edges.values())if(side)boundary[u]=boundary[v]=1
   const gauge=new Float64Array(n).fill(NaN),A=new Float64Array(n)
   for(let j=0;j<fixed.length;j++){
     const f=fixed[j]
     if(!pair(f)||!valid(f[0])||!boundary[f[0]]||locked[f[0]])return fail('boundary',j)
     locked[f[0]]=1
     A[f[0]]=f[1]
   }
   // Subtract a common potential per component, including from the fixed
   // values. A large arbitrary constant should not dominate the residual.
   for(let i=0;i<n;i++)if(locked[i]&&!finite(gauge[find(i)]))gauge[find(i)]=A[i]
   const free=[]
   for(let i=0;i<n;i++){
     if(!(diag[i]>0))return fail('unused',i)
     const base=gauge[find(i)]
     if(!finite(base))return fail('unanchored',i)
     if(locked[i])A[i]-=base
     else free.push(i)
   }
   const left=new Int32Array(edges.size),right=new Int32Array(edges.size),value=new Float64Array(edges.size)
   let count=0
   for(const {u,v,k} of edges.values()){
     if(locked[u])rhs[v]-=k*A[u]
     else if(locked[v])rhs[u]-=k*A[v]
     else if(k!==0){left[count]=u;right[count]=v;value[count++]=k}
   }
   const solution=iterate(free,diag,rhs,left,right,value,count,tolerance,maxIterations)
   if(!solution.ok)return solution
   for(const i of free)A[i]=solution.x[i]
   const Az=new Array(n)
   for(let i=0;i<n;i++){
     Az[i]=A[i]+gauge[find(i)]
     if(!finite(Az[i]))return fail('numeric',i)
   }
   for(const [i,v] of fixed)Az[i]=v
   const fields=[]
   for(let t=0;t<elements.length;t++){
     const [a,b,c]=elements[t],det=dets[t]
     const [x0,y0]=nodes[a],dx=nodes[b][0]-x0,dy=nodes[b][1]-y0,ex=nodes[c][0]-x0,ey=nodes[c][1]-y0
     const u=A[b]-A[a],v=A[c]-A[a]
     const Bx=(dx*v-ex*u)/det,By=(dy*v-ey*u)/det
     const x=x0+(dx+ex)/3,y=y0+(dy+ey)/3
     const X=x-origin[0],Y=y-origin[1],r=Math.hypot(X,Y)
     if(![Bx,By,x,y,r].every(finite))return fail('numeric',t)
     const Br=r?Bx*(X/r)+By*(Y/r):null
     const Btheta=r?By*(X/r)-Bx*(Y/r):null
     if(r&&(!finite(Br)||!finite(Btheta)))return fail('numeric',t)
     fields.push({x,y,area:Math.abs(det)/2,Bx,By,Br,Btheta})
   }
   return {ok:true,Az,fields,freeNodes:free.length,iterations:solution.iterations,residual:solution.residual}
 }
 const api={solve,mu0,limits}
 root.MMPMFem=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
