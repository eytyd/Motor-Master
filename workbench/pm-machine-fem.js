// SPDX-License-Identifier: GPL-3.0-only
// Two-dimensional surface-PM machine FEM. SI internally, millimetres at input.
// The slot winding convention is shared with the analytic model. No magnetic
// field, inductance or fitted correction from another model enters this solve.
(function(root){
 'use strict'
 const winding=root.MMPMSubdomain||require('./pm-subdomain.js')
 const pi=Math.PI,tau=2*pi,mu0=4e-7*pi
 const pos=x=>Number.isFinite(x)&&x>0
 const mod=(a,b)=>a-Math.floor(a/b)*b
 const fail=error=>({ok:false,error})
 const array=n=>new Float64Array(n)
 const names=['gap','magnet','copper','mouth','shoulder','tooth','yoke','back']

 // Piecewise-linear H(B). Beyond the final measured sample hold
 // polarization constant. The older extrapolation remains opt-in.
 function steel(points,fill,tail){
   if(!Array.isArray(points)||points.length<2||points.length>4096)return
   const B=[],H=[],D=[],W=[0]
   function append(b,h){
     const i=B.length
     B.push(b);H.push(h)
     if(i){
       D.push((h-H[i-1])/(b-B[i-1]))
       W.push(W[i-1]+.5*(h+H[i-1])*(b-B[i-1]))
     }
   }
   for(const row of points){
     if(!Array.isArray(row)||row.length!==2||!row.every(Number.isFinite))return
     const [b,h]=row
     if(!B.length?(b!==0||h!==0):!(b>B[B.length-1]&&h>H[H.length-1]))return
     // In-plane flux density is area weighted at common tangential H.
     append(fill*b+(1-fill)*h*mu0,h*mu0)
   }
   const last=B.length-1
   if(tail==='legacy')append(B[last]+.2,H[last]+D[last-1]*.2)
   D.push(1)
   return {B,H,D,W,limit:B[last]}
 }

 // Fold the annulus around its seam. With only radial nearest neighbours
 // within columns this keeps the bandwidth independent of the slot count.
 function factor(M,n,w){
   const stride=w+1
   for(let i=0;i<n;i++){
     const a=i*stride,end=Math.min(w,n-i-1)
     if(!(M[a]>0))return false
     const f=1/Math.sqrt(M[a])
     M[a]=f
     for(let j=1;j<=end;j++)M[a+j]*=f
     for(let j=1;j<=end;j++){
       const v=M[a+j],b=a+j*w
       if(v!==0)for(let k=j;k<=end;k++)M[b+k]-=v*M[a+k]
     }
   }
   return true
 }
 function substitute(M,w,b){
   const n=b.length,x=b.slice(),stride=w+1
   for(let i=0;i<n;i++){
     const a=i*stride,v=x[i]*=M[a],end=Math.min(w,n-i-1)
     for(let j=1;j<=end;j++)x[i+j]-=v*M[a+j]
   }
   for(let i=n-1;i>=0;i--){
     const a=i*stride,end=Math.min(w,n-i-1)
     let s=x[i]
     for(let j=1;j<=end;j++)s-=M[a+j]*x[i+j]
     x[i]=s*M[a]
   }
   // Dirichlet nodes share the final zero in the extended vector.
   const out=array(n+1);out.set(x)
   return out
 }

 // Nested dissection of the doubled lattice (all vertex and edge DOFs).
 // An even cut follows a complete row of parent edges, so no off-cut
 // shape functions overlap across it. Leave the periodic seam until last.
 function ordering(nx,ny){
   const pitch=ny+1,n=nx*(ny-1),order=new Int32Array(nx*pitch).fill(n)
   let next=0
   function tile(x,y,w,h){
     if(w<=0||h<=0)return
     if(w<=5&&h<=5){
       for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++)order[i*pitch+j]=next++
     }else if(w>=h){
       const cut=(x+(w>>1))&~1
       tile(x,y,cut-x,h);tile(cut+1,y,x+w-cut-1,h)
       for(let j=y;j<y+h;j++)order[cut*pitch+j]=next++
     }else{
       const cut=(y+(h>>1))&~1
       tile(x,y,w,cut-y);tile(x,cut+1,w,y+h-cut-1)
       for(let i=x;i<x+w;i++)order[i*pitch+cut]=next++
     }
   }
   tile(1,1,nx-1,ny-1)
   for(let j=1;j<ny;j++)order[j]=next++
   return order
 }
 // Symbolic Cholesky for the union of the 6x6 element supports. Traverse
 // each elimination-tree path just once per column. Numeric updates and
 // both tangent solves reuse the same sparsity pattern throughout Newton.
 function sparse(U,n){
   const int=k=>new Int32Array(k),parent=int(n).fill(-1),stamp=int(n)
   const first=int(n).fill(-1),prev=int(U.length)
   for(let k=0;k<U.length;k++){
     const i=U[k]
     if(i!==n){prev[k]=first[i];first[i]=k}
   }
   const ptr=int(n+1),from=int(n+1),at=int(n)
   let col,source,start
   function symbolic(fill){
     stamp.fill(-1)
     let count=0
     for(let i=0;i<n;i++){
       from[i]=count
       for(let p=first[i];p>=0;p=prev[p]){
         const a=p-p%6
         for(let t=a;t<a+6;t++){
           let j=U[t]
           while(j<i&&stamp[j]!==i){
             stamp[j]=i
             if(fill){
               const u=at[j]++
               col[u]=i;source[count]=j;start[count]=u
             }else{
               if(parent[j]===-1)parent[j]=i
               ptr[j+1]++
             }
             count++
             j=parent[j]
           }
         }
       }
     }
     from[n]=count
     return count
   }
   const nnz=symbolic(false)
   if(nnz>6500000)return
   let ops=0
   for(let i=0;i<n;i++){
     const m=ptr[i+1]+1
     ops+=m*(m+1)/2
     ptr[i+1]=ptr[i]+m;at[i]=ptr[i]+1
   }
   if(ops>7e8)return
   col=int(ptr[n]);source=int(nnz);start=int(nnz)
   symbolic(true)
   const diag=ptr[n],data=array(diag+1),buffer=array(n)
   for(let i=0;i<n;i++)col[ptr[i]]=i
   const positions=int(U.length/6*21)
   let cursor=0
   for(let t=0;t<U.length;t+=6)for(let j=t;j<t+6;j++)for(let k=j;k<t+6;k++){
     let a=U[j],b=U[k]
     if(a>b){const tmp=a;a=b;b=tmp}
     if(b===n){positions[cursor++]=diag;continue}
     let l=ptr[a],r=ptr[a+1]
     while(l<r){const i=(l+r)>>1;if(col[i]<b)l=i+1;else r=i}
     if(l===ptr[a+1]||col[l]!==b)return
     positions[cursor++]=l
   }
   function factorize(){
     for(let i=0;i<n;i++){
       const a=ptr[i],end=ptr[i+1]
       for(let t=a;t<end;t++)buffer[col[t]]=data[t]
       for(let t=from[i];t<from[i+1];t++){
         const p=start[t],v=data[p],stop=ptr[source[t]+1]
         if(v!==0)for(let j=p;j<stop;j++)buffer[col[j]]-=v*data[j]
       }
       if(!(buffer[i]>0))return false
       const d=1/Math.sqrt(buffer[i]);data[a]=d
       for(let t=a+1;t<end;t++)data[t]=d*buffer[col[t]]
     }
     return true
   }
   function back(rhs){
     const x=rhs.slice();x[n]=0
     for(let i=0;i<n;i++){
       const p=ptr[i],v=x[i]*=data[p],stop=ptr[i+1]
       for(let j=p+1;j<stop;j++)x[col[j]]-=data[j]*v
     }
     for(let i=n-1;i>=0;i--){
       const p=ptr[i],stop=ptr[i+1]
       let v=x[i]
       for(let j=p+1;j<stop;j++)v-=data[j]*x[col[j]]
       x[i]=v*data[p]
     }
     return x
   }
   return {data,positions,factorize,back,nnz:diag}
 }

 function solve(input={}){
   const order=input?.order??1
   if(order!==1&&order!==2)return fail('order')
   const p2=order===2
   const {g,id,iq,level=1,count=360,angle=0,maxIterations=45,tolerance=1e-9,linearMuR}=input||{}
   if(!g||!['rect','trap'].includes(g.slotShape??'rect'))return fail('slot')
   if(!Number.isInteger(level)||level<1||level>4||!Number.isInteger(count)||count<4||count>65536||
      !Number.isInteger(maxIterations)||maxIterations<1||maxIterations>100||
      !(pos(tolerance)&&tolerance<.01)||!Number.isFinite(angle)||Math.abs(angle)>1e5||
      linearMuR!=null&&!pos(linearMuR))return fail('options')
   const muR=g.material?.muR??g.muR,br=g.br
   const fill=input.stackingFactor??g.stackingFactor??1
   if(!(pos(fill)&&fill<=1))return fail('stacking')
   const tail=input.tail??g.tail??'constantJ'
   if(!['constantJ','legacy'].includes(tail))return fail('tail')
   const bh=steel(g.material?.bh??g.bh,fill,tail)
   if((linearMuR==null&&!bh)||!pos(muR)||!Number.isFinite(br)||br<0)return fail('material')
   const magnetization=g.magnetization??'parallel'
   if(!['parallel','radial'].includes(magnetization))return fail('magnetization')
   const {Q,poles,slotDepth:depth,gap,magnet,stack}=g
   const base=winding.solve({g,id:0,iq:0,orders:poles/2,muR})
   if(!base.ok)return base
   if(![id,iq].every(Number.isFinite)||Math.max(Math.abs(id),Math.abs(iq))>1e5)return fail('current')
   const p=poles/2,L=.001*stack,arc=g.arc>1?g.arc/100:g.arc
   const R=g.bore/2,s=g.rotor==='outer'?1:-1
   const yoke=g.yoke??(s>0?g.statorYoke:g.od/2-R-depth)
   const back=g.back??(s>0?g.od/2-R-gap-magnet:g.rotorBack)
   const throat=g.throat??.8
   if(!pos(throat))return fail('geometry')
   const h=depth-throat,neck=R-s*throat,end=R-s*depth,Rs=end-s*yoke,Rm=R+s*gap,Rb=Rm+s*magnet,Rr=Rb+s*back
   const m=g.opening/2,w=g.slotWidth/2,b=g.slotShape==='trap'?g.slotBottom/2:w
   const half=pi/Q,pitch=2*half,pa=pi/p,wedge=g.wedge??0
   const mouth=Math.asin(m/R),top=Math.atan2(w,neck),bottom=Math.atan2(b,end)
   if(![h,b,Rs,Rr,arc,yoke,back].every(pos)||arc>1||Math.max(mouth,top,bottom)>=half||
      !(Number.isFinite(wedge)&&wedge>=0&&wedge<h)||
      s>0&&Math.hypot(neck,w)>=R||s<0&&Math.max(Math.hypot(neck,w),Math.hypot(end,b))>=Rs)
     return fail('geometry')
   // Besides fitting straight slot walls, reserve angular space at the
   // mouth for each shoulder even on an inward-facing slot.
   const A=m===w?mouth:Math.max(mouth+Math.min((half-mouth)/3,(w-m)/R),top)
   // Align sector edges exactly with every PM edge, slot lip and shoulder.
   const pm0=base.reference/p+mod(angle,tau),pmHalf=pa*arc/2
   const keys=[]
   const lip=Math.min(mouth,A-mouth||half-mouth,half-mouth)/3
   for(let j=0;j<Q;j++){
     for(const t of [0,mouth,A,half,pitch-A,pitch-mouth])keys.push(j*pitch+t)
     if(lip>1e-6&&(!p2||level>=2))for(const t of [mouth,pitch-mouth])keys.push(j*pitch+t-lip,j*pitch+t+lip)
   }
   // Very close rotor and stator corners used to create an arbitrarily
   // thin sliver through the entire depth of both stacks. Fit both edges
   // exactly and bridge their small angular separation inside the gap.
   const borders=[]
   for(let j=0;j<poles;j++)for(const sign of [-1,1])borders.push(mod(pm0+j*pa+sign*pmHalf,tau))
   const stator=Array.from(new Set(keys)).sort((a,b)=>a-b)
   const drift=new Map()
   for(const rotor of borders){
     let low=0,high=stator.length
     while(low<high){const i=(low+high)>>1;if(stator[i]<rotor)low=i+1;else high=i}
     const right=stator[low]??tau,left=stator[low-1]??0
     const nearest=rotor-left<right-rotor?left:right,t=nearest===tau?0:nearest
     const delta=rotor-nearest
     if(Math.abs(delta)<1e-9)continue
     if(!drift.has(t)&&Math.abs(delta)<Math.min(gap/(4*R),(right-left)/4,pa*Math.min(arc,arc===1?1:1-arc)/4))
       drift.set(t,delta)
     else keys.push(rotor)
   }
   keys.sort((a,b)=>a-b)
   const knots=[]
   for(const a of keys)if((!knots.length||a-knots[knots.length-1]>1e-9)&&tau-a>1e-9)knots.push(a)
   knots.push(tau)
   const coarse=[],coarseShift=[]
   for(let i=1;i<knots.length;i++){
     const d=knots[i]-knots[i-1],steps=p2?Math.max(1,Math.ceil(d*(level+1)/Math.min(pi/24,half/2,pa/3)-1e-9)):level*Math.max(1,Math.ceil(d/Math.min(pi/72,half/5,pa/8)-1e-9))
     const a=drift.get(knots[i-1])||0,b=drift.get(knots[i]===tau?0:knots[i])||0
     for(let k=0;k<steps;k++){
       coarse.push(knots[i-1]+d*k/steps)
       coarseShift.push(a+(b-a)*k/steps)
     }
   }
   // Refinement is a transferable deterministic plan. Pairing two currents
   // on the very same mesh is essential for subtracting large PM linkages.
   const key=(p2?'p2/':'')+[Q,poles,R,s,w,m,b,depth,throat,wedge,yoke,back,gap,magnet,arc,pm0,level].join('/')
   const plan=input.refinement
   const baseLayers=p2?[level+1,level*2+1,wedge?1:0,level+1,2*Math.ceil(level/2),level+1,level+1]:[3,6,wedge?1:0,3,2,3,3].map(n=>n*level)
   const nRad=baseLayers.reduce((a,b)=>a+b,0)
   function valid(a,n){return Array.isArray(a)&&a.length<=n&&a.every((x,i)=>Number.isInteger(x)&&x>=0&&x<n&&(!i||x>a[i-1]))}
   if(plan!=null&&(plan.key!==key||!valid(plan.columns,coarse.length)||!valid(plan.layers,nRad)||!Number.isFinite(plan.indicator)))return fail('refinement')
   const angular=new Set(plan?.columns),radialSplit=new Set(plan?.layers)
   const gapStart=baseLayers.slice(0,4).reduce((a,b)=>a+b,0)
   if(plan?.layers.some(i=>i>=gapStart&&i<gapStart+baseLayers[4]))return fail('refinement')
   const theta=[],shift=[]
   for(let j=0;j<coarse.length;j++){
     theta.push(coarse[j]);shift.push(coarseShift[j])
     if(angular.has(j)){
       theta.push((coarse[j]+(coarse[j+1]??tau))/2)
       shift.push((coarseShift[j]+coarseShift[(j+1)%coarse.length])/2)
     }
   }
   const thetaMid=theta.map((t,j)=>t+shift[j]/2)
   let globalLayer=0
   const spacing=baseLayers.map((n,k)=>{
     const f=t=>k===1?1-(1-t)**1.5:k===3?(1-Math.cos(pi*t))/2:t
     const list=[]
     for(let j=0;j<n;j++){
       list.push(f(j/n))
       if(radialSplit.has(globalLayer++)){
         list.push((f(j/n)+f((j+1)/n))/2)
       }
     }
     return list
   })
   function ring(r,t){return [r*Math.cos(t),r*Math.sin(t)]}
   function mix(a,b,f){return [a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]}
   // One sector column from the stator back face to the rotor back face.
   // In the slot frame x is radial, y is tangential.
   function column(t,j){
     const c=Math.round(t/pitch)*pitch,u=Math.abs(t-c),sign=t<c?-1:1
     const rotate=([x,y])=>[.001*(x*Math.cos(c)-sign*y*Math.sin(c)),.001*(x*Math.sin(c)+sign*y*Math.cos(c))]
     const v=u<=mouth?m*u/mouth:u<=A?m+(w-m)*(u-mouth)/(A-mouth):w
     const a=Math.min(1,Math.max(0,(u-A)/(half-A)))
     const head=u<=A?[neck,v]:ring(Math.hypot(neck,w),top+a*(half-top))
     const foot=u<=A?[end,v*b/w]:ring(Math.hypot(end,b),bottom+a*(half-bottom))
     const bore=ring(R,u),out=[]
     const ya=ring(Rs,Math.atan2(foot[1],foot[0]))
     function line(x,y,zone){
       for(const f of spacing[zone])out.push(rotate(mix(x,y,f)))
     }
     line(ya,foot,0)
     if(nw){
       const z=mix(head,foot,wedge/h)
       line(foot,z,1);line(z,head,2)
     }else line(foot,head,1)
     line(head,bore,3)
     const delta=sign*shift[j],vR=u+delta
     for(const f of spacing[4])out.push(rotate(ring(R+s*gap*f,u+delta*f)))
     line(ring(Rm,vR),ring(Rb,vR),5)
     line(ring(Rb,vR),ring(Rr,vR),6)
     out.push(rotate(ring(Rr,vR)))
     return out
   }
   const nx=theta.length,[ny,nc,nw,nt,ng,nm,nr]=spacing.map(s=>s.length)
   const stat=ny+nc+nw+nt,mid=stat+ng/2,rows=stat+ng+nm+nr-1
   const n=nx*rows,width=2*rows+1,stride=width+1,ne=2*nx*(rows+1)
   if(p2?2*nx*(2*rows+1)>112000:n>55000||n*stride>6000000||n*width*width>5e8)return fail('size')
   const cols=theta.map(column)
   if(p2||input.map||input.adaptive&&!plan)for(let j=0;j<nx;j++)for(let k=0;k<rows+2;k++)cols[j][k].push(j*(rows+2)+k)
   function index(j,k){
     if(k===0||k===rows+1)return n
     j=(j+nx)%nx
     const col=2*j<nx?2*j:2*(nx-j)-1
     return col*rows+k-1
   }
   const U=new Int32Array(ne*3),X=array(ne*3),Y=array(ne*3),Z=new Uint8Array(ne)
   const estimate=!!input.adaptive&&!plan
   const tri=p2||estimate||input.map?new Uint32Array(3*ne):null
   const srcX=p2||estimate?array(ne):null,srcY=p2||estimate?array(ne):null
   let minQuality=1
   const area=array(ne),slot=new Int32Array(ne),slotArea=array(Q),pm=array(n+1)
   let e=0,invalid=false
   function triangle(x,y,z,i,j,k,region,col,mx,my){
     const dx=y[0]-x[0],dy=y[1]-x[1],ex=z[0]-x[0],ey=z[1]-x[1]
     const det=dx*ey-ex*dy,aa=Math.abs(det)/2,a=3*e
     if(!(s*det>0)){invalid=true;return}
     area[e]=aa;Z[e]=region;slot[e]=col
     const q=4*Math.sqrt(3)*aa/(dx*dx+dy*dy+ex*ex+ey*ey+(ex-dx)**2+(ey-dy)**2)
     if(q<minQuality)minQuality=q
     if((p2||estimate)&&region===1){srcX[e]=mx/muR;srcY[e]=my/muR}
     if(region===2)slotArea[col]+=aa
     U[a]=i;U[a+1]=j;U[a+2]=k
     X[a+1]=-ex/det;X[a+2]=dx/det;X[a]=-X[a+1]-X[a+2]
     Y[a+1]=-ey/det;Y[a+2]=dy/det;Y[a]=-Y[a+1]-Y[a+2]
     if(region===1)for(let t=a;t<a+3;t++)pm[U[t]]+=aa*(mx*X[t]+my*Y[t])/muR
     e++
   }
   for(let j=0;j<nx;j++){
     const l=cols[j],r=cols[(j+1)%nx],t=(theta[j]+(theta[j+1]??tau))/2
     const tr=t+(shift[j]+shift[(j+1)%nx])/2
     const pole=Math.round((tr-pm0)/pa),axis=pm0+pole*pa,sign=pole%2?-1:1
     const inPM=Math.abs(tr-axis)<pmHalf,dir=magnetization==='parallel'?axis:tr
     const mx=sign*br*Math.cos(dir),my=sign*br*Math.sin(dir)
     const c=Math.round(t/pitch),u=t-c*pitch,col=c%Q
     for(let k=0;k<=rows;k++){
       const z=k<ny?6:k<ny+nc+nw?(Math.abs(u)<A?(k<ny+nc?2:3):5):
         k<stat?(Math.abs(u)<mouth?3:4):k<stat+ng?0:k<stat+ng+nm?(inPM?1:0):7
       const i=index(j,k),a=index(j,k+1),b=index(j+1,k+1),d=index(j+1,k)
       // Mirror the cell diagonal across each slot axis.
       if(u<0){
         if(tri)tri.set([l[k][2],l[k+1][2],r[k+1][2],l[k][2],r[k+1][2],r[k][2]],e*3)
         triangle(l[k],l[k+1],r[k+1],i,a,b,z,col,mx,my)
         triangle(l[k],r[k+1],r[k],i,b,d,z,col,mx,my)
       }else{
         if(tri)tri.set([l[k][2],l[k+1][2],r[k][2],l[k+1][2],r[k+1][2],r[k][2]],e*3)
         triangle(l[k],l[k+1],r[k],i,a,d,z,col,mx,my)
         triangle(l[k+1],r[k+1],r[k],a,b,d,z,col,mx,my)
       }
     }
   }
   if(invalid||e!==ne||!slotArea.every(pos))return fail('mesh')
   if(p2)return quadratic()
   const dLoad=array(n+1),qLoad=array(n+1),rhs=array(n),cos=Math.cos(p*angle),sin=Math.sin(p*angle)
   for(e=0;e<ne;e++)if(Z[e]===2){
     const {dAT,qAT}=base.slots[slot[e]]
     const f=-mu0*area[e]/(3*slotArea[slot[e]])
     const d=f*(dAT*cos+qAT*sin),q=f*(qAT*cos-dAT*sin)
     for(let t=e*3;t<e*3+3;t++){dLoad[U[t]]+=d;qLoad[U[t]]+=q}
   }
   let norm=0
   for(let i=0;i<n;i++){
     rhs[i]=pm[i]+id*dLoad[i]+iq*qLoad[i]
     norm+=rhs[i]*rhs[i]
   }
   norm=Math.sqrt(norm)||1
   const Az=array(n+1),res=array(n+1),M=array(n*stride)
   const vx=array(ne),vy=array(ne),nu=array(ne),extra=array(ne)
   const B=bh?.B,H=bh?.H,D=bh?.D,W=bh?.W
   // G is the residual of curl H = J. The tangent constitutive tensor is
   // nu I + (dH/dB - nu) b b^T for unit flux direction b.
   function evaluate(x,assemble){
     res.set(rhs);res[n]=0
     if(assemble)M.fill(0)
     let energy=0
     for(let e=0;e<ne;e++){
       const a=3*e,b=a+1,c=a+2
       const f=x[U[b]]-x[U[a]],g=x[U[c]]-x[U[a]]
       const bx=X[b]*f+X[c]*g,by=Y[b]*f+Y[c]*g
       const r2=bx*bx+by*by,aa=area[e]
       let v=Z[e]===1?1/muR:1,h=0
       if(Z[e]>=4&&linearMuR==null){
         const r=Math.sqrt(r2)
         let l=0,u=B.length
         while(l+1<u){const m=(l+u)>>1;if(B[m]<=r)l=m;else u=m}
         const d=r-B[l],s=D[l],value=H[l]+d*s
         v=r?value/r:D[0]
         h=r2?(s-v)/r2:0
         energy+=aa*(W[l]+d*(H[l]+value)/2)
       }else{
         if(Z[e]>=4)v=1/(fill*linearMuR+1-fill)
         energy+=aa*v*r2/2
       }
       for(let j=a;j<=c;j++){
         const i=U[j],dot=X[j]*bx+Y[j]*by
         res[i]-=aa*v*dot
         if(!assemble||i===n)continue
         for(let k=a;k<=c;k++){
           const t=U[k]
           if(t<i||t===n)continue
           M[i*stride+t-i]+=aa*(v*(X[j]*X[k]+Y[j]*Y[k])+h*dot*(X[k]*bx+Y[k]*by))
         }
       }
       if(assemble){vx[e]=bx;vy[e]=by;nu[e]=v;extra[e]=h}
     }
     let sum=0
     for(let i=0;i<n;i++){sum+=res[i]*res[i];energy-=x[i]*rhs[i]}
     return {energy,residual:Math.sqrt(sum)/norm}
   }
   let residual=Infinity,iterations=0
   const trial=array(n+1)
   for(;;){
     const state=evaluate(Az,true)
     residual=state.residual
     if(!Number.isFinite(residual)||!factor(M,n,width))return fail('matrix')
     if(residual<=tolerance)break
     if(iterations>=maxIterations)return {ok:false,error:'convergence',residual,iterations}
     const delta=substitute(M,width,res.subarray(0,n))
     let slope=0
     for(let i=0;i<n;i++)slope+=delta[i]*res[i]
     // Armijo line search uses integrated piecewise H(B), including the
     // permanent magnet and current work, to avoid knee oscillation.
     let accepted=false
     for(let t=1;t>1e-8;t*=.5){
       for(let i=0;i<n;i++)trial[i]=Az[i]+t*delta[i]
       const next=evaluate(trial,false)
       if(next.residual<=tolerance||next.energy<=state.energy-1e-4*t*slope||
         (next.residual<residual*.8&&residual<1e-6)){
         Az.set(trial);accepted=true;break
       }
     }
     if(!accepted)return {ok:false,error:'line search',residual,iterations}
     iterations++
   }
   const dz=substitute(M,width,dLoad.subarray(0,n)),qz=substitute(M,width,qLoad.subarray(0,n))
   const scale=L*2/(3*mu0)
   function linkage(load,x){
     let sum=0
     for(let i=0;i<n;i++)sum+=load[i]*x[i]
     return sum*scale
   }
   const psiD=linkage(dLoad,Az),psiQ=linkage(qLoad,Az)
   const Ldd=linkage(dLoad,dz),Lqq=linkage(qLoad,qz),Ldq=linkage(dLoad,qz),Lqd=linkage(qLoad,dz)
   if(![psiD,psiQ,Ldd,Lqq,Ldq,Lqd].every(Number.isFinite)||!(Ldd*Lqq>Ldq*Ldq))return fail('numeric')
   const regions=Object.fromEntries(names.map(name=>[name,{area:0,peakT:0,beyondArea:0,Ldq:0,anisotropy:0}]))
   let peakT=0,beyondArea=0,steelArea=0
   for(let e=0;e<ne;e++){
     const z=regions[names[Z[e]]],r=Math.hypot(vx[e],vy[e])
     z.peakT=Math.max(z.peakT,r);z.area+=area[e]
     if(Z[e]>=4){
       peakT=Math.max(peakT,r);steelArea+=area[e]
       if(linearMuR==null&&r>bh.limit){z.beyondArea+=area[e];beyondArea+=area[e]}
     }
     let dx=0,dy=0,qx=0,qy=0
     for(let t=e*3;t<e*3+3;t++){
       const i=U[t]
       dx+=X[t]*dz[i];dy+=Y[t]*dz[i];qx+=X[t]*qz[i];qy+=Y[t]*qz[i]
     }
     const a=extra[e]*(vx[e]*dx+vy[e]*dy)*(vx[e]*qx+vy[e]*qy)
     z.Ldq+=scale*area[e]*(nu[e]*(dx*qx+dy*qy)+a)
     z.anisotropy+=scale*area[e]*a
   }
   // Quadratic derivative at nonuniform angles, centered across the mid-gap.
   const radial=array(nx),tangent=array(nx),radius=(R+s*gap/2)*.001,dr=s*gap*.001/ng
   for(let j=0;j<nx;j++){
     const left=thetaMid[j]-(j?thetaMid[j-1]:thetaMid[nx-1]-tau),right=(thetaMid[j+1]??thetaMid[0]+tau)-thetaMid[j]
     const a=Az[index(j,mid)],u=(a-Az[index(j-1,mid)])/left,v=(Az[index(j+1,mid)]-a)/right
     radial[j]=(right*u+left*v)/(left+right)/radius
     tangent[j]=(Az[index(j,mid-1)]-Az[index(j,mid+1)])/(2*dr)+radial[j]*radius*shift[j]/(ng*dr)
   }
   const result=complete({psiD,psiQ,Ldd,Lqq,Ldq,Lqd,residual,iterations,peakT,regions,
     extrapolatedFraction:beyondArea/steelArea,nodes:n+nx*2,elements:ne},radial,tangent)
   if(estimate)return refine(result,vx,vy,nu,cos,sin)
   if(input.map){
     const xy=array(2*result.nodes),az=array(result.nodes),b=array(ne)
     for(let i=0;i<ne;i++)b[i]=Math.hypot(vx[i],vy[i])
     for(let j=0;j<nx;j++)for(let k=0;k<rows+2;k++){
       const [x,y,t]=cols[j][k]
       xy[t*2]=x*1e3;xy[t*2+1]=y*1e3;az[t]=Az[index(j,k)]
     }
     result.map={xy,az,tri,b,region:Z}
   }
   return result

   function complete(fields,radial,tangent){
     let cell=-1
     const points=Array.from({length:count},(_,j)=>{
       const angle=tau*j/count
       while(cell+1<nx&&thetaMid[cell+1]<=angle)cell++
       const lo=thetaMid[cell]??thetaMid[nx-1]-tau
       const f=(angle-lo)/((thetaMid[cell+1]??thetaMid[0]+tau)-lo)
       const sample=v=>(1-f)*v[(cell+nx)%nx]+f*v[(cell+1)%nx]
       return {angle,br:sample(radial),bt:sample(tangent)}
     })
     const meshInfo={columns:nx,radial:rows+1,addedColumns:angular.size,addedLayers:radialSplit.size,
       minQuality,bridgedEdges:drift.size,stackingFactor:fill,tail,throat,indicator:plan?.indicator??0}
     if(p2)meshInfo.order=2
     const result={ok:true,...fields,points,meshInfo}
     if(plan)result.refinement=plan
     return result
   }
   function refine(result,vx,vy,nu,cos,sin){
     const {psiD,psiQ,Ldd,Lqq,Ldq,Lqd,iterations,residual,meshInfo}=result
     // Maxwell jump estimator: tangential H must be continuous on a
     // shared edge without surface current, even across magnet faces.
     // Flux density alone would spuriously refine all steel interfaces.
     const colsScore=array(nx),rowScore=array(nRad),edges=new Map()
     const dim=result.nodes
     let total=0
     const point=i=>cols[Math.floor(i/(rows+2))][i%(rows+2)]
     for(let i=0;i<ne;i++){
       for(let k=0;k<3;k++){
         const a=tri[3*i+k],b=tri[3*i+(k+1)%3],hash=a<b?a*dim+b:b*dim+a
         const prev=edges.get(hash)
         if(prev===undefined){edges.set(hash,3*i+k);continue}
         const j=Math.floor(prev/3),u=p2?3*i+k:i,v=p2?prev:j
         edges.delete(hash)
         const A=point(a),B=point(b)
         const tangential=(nu[u]*vx[u]-srcX[i]-nu[v]*vx[v]+srcX[j])*(B[0]-A[0])+
           (nu[u]*vy[u]-srcY[i]-nu[v]*vy[v]+srcY[j])*(B[1]-A[1])
         const score=tangential*tangential/(nu[u]+nu[v])
         total+=score
         for(const index of [Math.floor(i/2),Math.floor(j/2)]){
           colsScore[Math.floor(index/nRad)]+=score
           rowScore[index%nRad]+=score
         }
       }
     }
     function mark(a,limit,eligible){
       const ids=Array.from(a.keys()).filter(eligible).sort((i,j)=>a[j]-a[i])
       const target=.6*ids.reduce((v,i)=>v+a[i],0)
       let sum=0
       const marked=[]
       for(const i of ids){
         if(marked.length>=limit||sum>=target)break
         marked.push(i);sum+=a[i]
       }
       return marked.sort((a,b)=>a-b)
     }
     // Keep the middle gap probe centred. Keep refinements inside the
     // same strict solver memory envelope as an ordinary solve.
     const capacity=r=>p2?Math.floor(112000/(4*r+2)):Math.floor(Math.min(55000/r,6000000/(r*(2*r+2)),5e8/(r*(2*r+1)**2)))
     let allowed=level===1?4:2
     while(allowed>0&&capacity(rows+allowed)<nx*1.1)allowed--
     const layers=mark(rowScore,allowed,i=>i<stat||i>=stat+ng)
     const budget=Math.max(0,Math.min(Math.floor(nx*.5),capacity(rows+layers.length)-nx))
     // Group reflected columns whenever the pole and winding axes admit
     // a common symmetry. Otherwise a single unpaired marked lip can
     // generate a fictitious q flux at open circuit. A nonzero load may
     // give the two sides different scores; the marking uses their sum.
     let mirror=-1
     for(let j=0;j<Q;j++){
       const pol=Math.cos((j*pitch-2*pm0)*p)
       if(Math.abs(pol)<1-1e-11)continue
       const sign=Math.sign(pol)
       let compatible=true
       for(let i=0;i<Q;i++){
         const a=base.slots[i],b=base.slots[(j-i+Q)%Q]
         // Test mirror symmetry in the rotating dq frame, not the
         // original phase axes. This preserves equivalent sector endpoints.
         const d=(a.dAT+sign*b.dAT)*cos+(a.qAT+sign*b.qAT)*sin
         const q=(a.qAT-sign*b.qAT)*cos-(a.dAT-sign*b.dAT)*sin
         if(Math.abs(d)>1e-8||Math.abs(q)>1e-8){compatible=false;break}
       }
       if(compatible){mirror=theta.findIndex(t=>Math.abs(t-j*pitch)<1e-9);break}
     }
     const other=j=>(mirror+nx-1-j)%nx
     const span=j=>(theta[j+1]??tau)-theta[j]
     if(mirror>=0&&theta.some((v,j)=>Math.abs(span(j)-span(other(j)))>1e-9))mirror=-1
     let columns
     if(mirror>=0){
       const scores=colsScore.map((v,j)=>v+colsScore[other(j)])
       const pairs=mark(scores,Math.floor(budget/2),i=>i<other(i)&&span(i)>1e-6)
       columns=pairs.concat(pairs.map(other)).sort((a,b)=>a-b)
     }else columns=mark(colsScore,budget,i=>span(i)>1e-6)
     const refinement={key,columns,layers,indicator:Math.sqrt(total)}
     const out=solve({...input,refinement})
     if(!out.ok)return out
     out.before={psiD,psiQ,Ldd,Lqq,Ldq,Lqd,iterations,residual,nodes:result.nodes,elements:ne,meshInfo}
     return out
   }

   // Six-node, straight-sided Lagrange triangles. The geometry nodes of an
   // edge are shared by adjacent elements, including on the annular seam.
   function quadratic(){
     const ny=2*(rows+1),pitch=ny+1,n=2*nx*(ny-1),nodes=2*nx*pitch
     const order=ordering(nx*2,ny),N=6*ne
     const U=new Int32Array(N),shapeX=array(3*N),shapeY=array(3*N)
     const display=input.map&&!estimate?new Uint32Array(N):null
     const azIndex=t=>2*(Math.floor(t/(rows+2))*pitch+t%(rows+2))
     function middle(a,b){
       // The last and first columns are consecutive on the annulus.
       return (a+b+(Math.abs(a-b)>nodes/2?nodes:0))/2
     }
     const dLoad=array(n+1),qLoad=array(n+1),rhs=array(n+1)
     const c=Math.cos(p*angle),sine=Math.sin(p*angle)
     for(let i=0;i<ne;i++){
       const a=i*3,u=i*6
       const v0=azIndex(tri[a]),v1=azIndex(tri[a+1]),v2=azIndex(tri[a+2])
       const ids=[v0,v1,v2,middle(v0,v1),middle(v1,v2),middle(v2,v0)]
       if(display)display.set(ids,u)
       for(let j=0;j<6;j++)U[u+j]=order[ids[j]]
       // Positive degree-2 rule, permutations of (2/3,1/6,1/6).
       // N_i = lambda_i(2 lambda_i-1), N_ij = 4 lambda_i lambda_j.
       for(let r=0;r<3;r++){
         const idx=(a+r)*6
         for(let j=0;j<3;j++){
           const k=(j+1)%3,f=j===r?8/3:2/3,g=k===r?8/3:2/3
           shapeX[idx+j]=(f-1)*X[a+j]
           shapeY[idx+j]=(f-1)*Y[a+j]
           shapeX[idx+3+j]=g*X[a+j]+f*X[a+k]
           shapeY[idx+3+j]=g*Y[a+j]+f*Y[a+k]
         }
       }
       if(Z[i]===1){
         // PM source = integral of curl(N) dot Br / muR.
         for(let j=0;j<6;j++){
           const k=a*6+j
           const bx=shapeX[k]+shapeX[k+6]+shapeX[k+12]
           const by=shapeY[k]+shapeY[k+6]+shapeY[k+12]
           rhs[U[u+j]]+=area[i]/3*(bx*srcX[i]+by*srcY[i])
         }
       }
       if(Z[i]===2){
         // Integral of each vertex basis function is zero, that of each
         // edge function is area/3. Use identical weights in reciprocity.
         const {dAT,qAT}=base.slots[slot[i]]
         const f=-mu0*area[i]/(3*slotArea[slot[i]])
         const d=f*(dAT*c+qAT*sine),q=f*(qAT*c-dAT*sine)
         for(let j=u+3;j<u+6;j++){dLoad[U[j]]+=d;qLoad[U[j]]+=q}
       }
     }
     const state=nonlinear({n,ne,U,Z,area,dLoad,qLoad,rhs,id,iq,muR,fill,bh,linearMuR,shapeX,shapeY,tolerance,maxIterations})
     if(!state.ok)return state
     const {matrix,Az,vx,vy,nu,extra,dz,qz,iterations,residual}=state
     const B=bh?.B,H=bh?.H,D=bh?.D
     const scale=L*2/(3*mu0)
     function linkage(load,x){
       let sum=0
       for(let i=0;i<n;i++)sum+=load[i]*x[i]
       return sum*scale
     }
     const psiD=linkage(dLoad,Az),psiQ=linkage(qLoad,Az)
     const Ldd=linkage(dLoad,dz),Lqq=linkage(qLoad,qz),Ldq=linkage(dLoad,qz),Lqd=linkage(qLoad,dz)
     if(![psiD,psiQ,Ldd,Lqq,Ldq,Lqd].every(Number.isFinite)||!(Ldd*Lqq>Ldq*Ldq))return fail('numeric')
     const regions=Object.fromEntries(names.map(name=>[name,{area:0,peakT:0,beyondArea:0,Ldq:0,anisotropy:0}]))
     let peakT=0,beyondArea=0,steelArea=0
     for(let i=0;i<ne;i++){
       const z=regions[names[Z[i]]],aa=area[i]/3
       z.area+=area[i]
       for(let r=i*3;r<i*3+3;r++){
         const mag=Math.hypot(vx[r],vy[r])
         z.peakT=Math.max(z.peakT,mag)
         if(Z[i]>=4){
           peakT=Math.max(peakT,mag);steelArea+=aa
           if(linearMuR==null&&mag>bh.limit){z.beyondArea+=aa;beyondArea+=aa}
         }
         let dx=0,dy=0,qx=0,qy=0
         for(let t=0;t<6;t++){
           const j=U[i*6+t],sx=shapeX[r*6+t],sy=shapeY[r*6+t]
           dx+=sx*dz[j];dy+=sy*dz[j];qx+=sx*qz[j];qy+=sy*qz[j]
         }
         const v=extra[r]*(vx[r]*dx+vy[r]*dy)*(vx[r]*qx+vy[r]*qy)
         z.Ldq+=scale*aa*(nu[r]*(dx*qx+dy*qy)+v)
         z.anisotropy+=scale*aa*v
       }
     }
     // The mid-gap ring and adjacent radial edge midpoints are part of
     // the original P2 field. Average one-sided derivatives across edges.
     const radial=array(nx),tangent=array(nx),radius=(R+s*gap/2)*.001,dr=s*gap*.001/ng
     const gapNode=(j,k)=>Az[order[((j+2*nx)%(2*nx))*pitch+2*mid+k]]
     for(let j=0;j<nx;j++){
       const left=thetaMid[j]-(j?thetaMid[j-1]:thetaMid[nx-1]-tau),right=(thetaMid[j+1]??thetaMid[0]+tau)-thetaMid[j]
       const i=2*j,a=gapNode(i,0)
       const u=(3*a-4*gapNode(i-1,0)+gapNode(i-2,0))/left
       const v=(-3*a+4*gapNode(i+1,0)-gapNode(i+2,0))/right
       radial[j]=(u+v)/(2*radius)
       tangent[j]=(4*(gapNode(i,-1)-gapNode(i,1))-gapNode(i,-2)+gapNode(i,2))/(2*dr)+radial[j]*radius*shift[j]/(ng*dr)
     }
     const result=complete({psiD,psiQ,Ldd,Lqq,Ldq,Lqd,residual,iterations,peakT,regions,
       extrapolatedFraction:beyondArea/steelArea,nodes,elements:ne},radial,tangent)
     result.meshInfo.quadrature=3
     result.meshInfo.displayElements=ne*4
     result.meshInfo.nonzeros=matrix.nnz
     if(estimate){
       // Evaluate the interelement tangential H jump at each edge midpoint
       // using the affine B field, not the element-average scalar density.
       for(let i=0;i<ne;i++){
         const a=i*3,bx=(vx[a]+vx[a+1]+vx[a+2])*2/3,by=(vy[a]+vy[a+1]+vy[a+2])*2/3
         const ex=[bx-vx[a+2],bx-vx[a],bx-vx[a+1]],ey=[by-vy[a+2],by-vy[a],by-vy[a+1]]
         for(let j=0;j<3;j++){
           const mag=Math.hypot(ex[j],ey[j])
           let v=Z[i]===1?1/muR:1
           if(Z[i]>=4){
             if(linearMuR!=null)v=1/(fill*linearMuR+1-fill)
             else{
               let l=0,u=B.length
               while(l+1<u){const m=(l+u)>>1;if(B[m]<=mag)l=m;else u=m}
               v=mag?(H[l]+(mag-B[l])*D[l])/mag:D[0]
             }
           }
           nu[a+j]=v;vx[a+j]=ex[j];vy[a+j]=ey[j]
         }
       }
       return refine(result,vx,vy,nu,c,sine)
     }
     if(display){
       const xy=array(nodes*2),az=array(nodes),b=array(4*ne)
       const out=new Uint32Array(ne*12),region=new Uint8Array(ne*4)
       for(let i=0;i<nodes;i++)az[i]=Az[order[i]]
       for(let j=0;j<nx;j++)for(let k=0;k<rows+2;k++){
         const [x,y,t]=cols[j][k],v=2*azIndex(t)
         xy[v]=x*1000;xy[v+1]=y*1000
       }
       for(let i=0;i<ne;i++){
         const t=i*6,a=i*3,k=i*4
         const A=display[t],B=display[t+1],C=display[t+2]
         const D=display[t+3],E=display[t+4],F=display[t+5]
         out.set([A,D,F,D,B,E,F,E,C,D,E,F],i*12)
         for(let j=0;j<3;j++){
           const from=display[t+j]*2,to=display[t+(j+1)%3]*2,m=display[t+3+j]*2
           xy[m]=(xy[from]+xy[to])/2;xy[m+1]=(xy[from+1]+xy[to+1])/2
           b[k+j]=Math.hypot(vx[a+j],vy[a+j])
         }
         region.fill(Z[i],k,k+4)
         b[k+3]=Math.hypot(vx[a]+vx[a+1]+vx[a+2],vy[a]+vy[a+1]+vy[a+2])/3
       }
       result.map={xy,az,tri:out,b,region}
     }
     return result
   }
 }
 // Shared P2 energy, Newton tangent and two differential excitations.
 // +/- orientation enforces antiperiodic constraints without a penalty.
 function nonlinear({n,ne,U,Z,area,dLoad,qLoad,rhs,id,iq,muR,fill,bh,linearMuR,shapeX,shapeY,tolerance,maxIterations,initial,symbolic,orientation,integration,band}){
     let norm=0
     for(let i=0;i<n;i++){
       rhs[i]+=id*dLoad[i]+iq*qLoad[i]
       norm+=rhs[i]*rhs[i]
     }
     rhs[n]=0
     norm=Math.sqrt(norm)||1
     const matrix=symbolic||sparse(U,n)
     if(!matrix)return fail('size')
     const {data:M,positions}=matrix
     const Az=initial?initial.slice():array(n+1),res=array(n+1),trial=array(n+1)
     const vx=array(ne*3),vy=array(ne*3),nu=array(ne*3),extra=array(ne*3)
     const B=bh?.B,H=bh?.H,D=bh?.D,W=bh?.W
     const local=array(6),dot=array(6)
     function evaluate(x,assemble){
       res.set(rhs)
       if(assemble)M.fill(0)
       let energy=0
       for(let i=0;i<ne;i++){
         const a=i*6,z=Z[i],fine=integration&&z>=4
         const X=fine?integration.x:shapeX,Y=fine?integration.y:shapeY
         const start=fine?integration.start[i]:3*i,end=fine&&integration.end?integration.end[i]:start+(fine?7:3)
         const zero=x[U[a]]*(orientation?orientation[a]:1)
         for(let j=1;j<6;j++)local[j]=x[U[a+j]]*(orientation?orientation[a+j]:1)-zero
         for(let r=start;r<end;r++){
           const k=r*6,aa=integration?.three?(fine?integration.weights[r]:integration.three[r]):fine?area[i]*integration.weights[r-start]:area[i]/3
           let bx=0,by=0
           for(let j=1;j<6;j++){
             bx+=X[k+j]*local[j]
             by+=Y[k+j]*local[j]
           }
           const r2=bx*bx+by*by
           let v=z===1?1/muR:1,h=0
           if(z>=4&&linearMuR==null&&integration?.degradation?.[r]){
             const mag=Math.sqrt(r2),g=integration.degradation[r]
             let l=0,u=B.length
             while(l+1<u){const m=(l+u)>>1;if(B[m]+g*H[m]<=mag)l=m;else u=m}
             const d=mag-(B[l]+g*H[l]),s=D[l]*(1+g)/(1+g*D[l]),base=(1+g)*H[l],value=base+d*s
             v=mag?value/mag:s
             h=r2?(s-v)/r2:0
             energy+=aa*((1+g)*(W[l]+g*H[l]*H[l]*.5)+d*(base+value)/2)
           }else if(z>=4&&linearMuR==null){
             const mag=Math.sqrt(r2)
             let l=0,u=B.length
             while(l+1<u){const m=(l+u)>>1;if(B[m]<=mag)l=m;else u=m}
             const d=mag-B[l],s=D[l],value=H[l]+d*s
             v=mag?value/mag:D[0]
             h=r2?(s-v)/r2:0
             energy+=aa*(W[l]+d*(H[l]+value)/2)
           }else{
             if(z>=4)v=1/(fill*linearMuR+1-fill)
             energy+=aa*v*r2/2
           }
           const av=aa*v,ah=aa*h
           for(let j=0;j<6;j++){
             const f=X[k+j]*bx+Y[k+j]*by
             const vj=orientation?orientation[a+j]:1
             res[U[a+j]]-=av*f*vj;dot[j]=f*vj
           }
           if(!assemble)continue
           let m=i*21
           for(let j=0;j<6;j++){
             const factor=orientation?orientation[a+j]*av:av
             const xj=factor*X[k+j],yj=factor*Y[k+j],hj=ah*dot[j]
             for(let t=j;t<6;t++)M[positions[m++]]+=(xj*X[k+t]+yj*Y[k+t])*(orientation?orientation[a+t]:1)+hj*dot[t]
           }
           if(!fine){vx[r]=bx;vy[r]=by;nu[r]=v;extra[r]=h}
         }
       }
       if(band)energy+=band.apply(x,res,assemble?M:null)
       let sum=0
       for(let i=0;i<n;i++){sum+=res[i]*res[i];energy-=x[i]*rhs[i]}
       return {energy,residual:Math.sqrt(sum)/norm}
     }
     let residual=Infinity,iterations=0,energy
     for(;;){
       const state=evaluate(Az,true)
       energy=state.energy
       residual=state.residual
       if(!Number.isFinite(residual)||!matrix.factorize())return fail('matrix')
       if(residual<=tolerance)break
       if(iterations>=maxIterations)return {ok:false,error:'convergence',residual,iterations}
       const delta=band?.back?band.back(res,Math.min(.012,Math.max(1e-6,residual*.4))):matrix.back(res)
       if(!delta)return fail('Krylov')
       let slope=0
       for(let i=0;i<n;i++)slope+=delta[i]*res[i]
       let accepted=false
       for(let t=1;t>1e-8;t*=.5){
         for(let i=0;i<n;i++)trial[i]=Az[i]+t*delta[i]
         const next=evaluate(trial,false)
         if(next.residual<=tolerance||next.energy<=state.energy-1e-4*t*slope||
           (next.residual<residual*.8&&residual<1e-6)){
           Az.set(trial);accepted=true;break
         }
       }
       if(!accepted)return {ok:false,error:'line search',residual,iterations}
       iterations++
     }
     // Match the three standard display/area probes after using the
     // seven-point rule for the potential, residual and tangent matrix.
     if(integration)for(let i=0;i<ne;i++)if(Z[i]>=4){
       const a=i*6,base=Az[U[a]]*(orientation?orientation[a]:1)
       for(let r=3*i;r<3*i+3;r++){
         let bx=0,by=0
         for(let j=1;j<6;j++){
           const u=Az[U[a+j]]*(orientation?orientation[a+j]:1)-base
           bx+=shapeX[6*r+j]*u;by+=shapeY[6*r+j]*u
         }
         vx[r]=bx;vy[r]=by
         if(linearMuR!=null)nu[r]=1/(fill*linearMuR+1-fill)
         else if(integration.edgeProbe?.[r]){
           const mag=Math.hypot(bx,by),law=(root.PMIPMPunch||require('./pm-ipm-punch')).point(bh,mag,integration.edgeProbe[r])
           nu[r]=mag?law.value/mag:law.slope
           extra[r]=mag?(law.slope-nu[r])/(mag*mag):0
         }else{
           const mag=Math.hypot(bx,by)
           let l=0,u=B.length
           while(l+1<u){const m=(l+u)>>1;if(B[m]<=mag)l=m;else u=m}
           const slope=D[l]
           nu[r]=mag?(H[l]+(mag-B[l])*slope)/mag:D[0]
           extra[r]=mag?(slope-nu[r])/(mag*mag):0
         }
       }
     }
     const dz=band?.back?band.back(dLoad,1e-9):matrix.back(dLoad),qz=band?.back?band.back(qLoad,1e-9):matrix.back(qLoad)
     if(!dz||!qz)return fail('Krylov')
     return {ok:true,matrix,Az,vx,vy,nu,extra,dz,qz,iterations,residual,energy}
 }
 const api={solve,numerics:Object.freeze({steel,sparse,nonlinear})}
 root.PMMachineFEM=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
