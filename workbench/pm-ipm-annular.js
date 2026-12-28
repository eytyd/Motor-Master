// SPDX-License-Identifier: GPL-3.0-only
// A concentric harmonic air-gap element with independent periodic P2 traces.
// Solve Laplace in u=log(r/r1), theta. Linear slot cliques are only a
// preconditioner, never part of the residual, energy, or reported torque.
;(function(root){
 'use strict'
 const tau=2*Math.PI,mu=4e-7*Math.PI,vec=n=>new Float64Array(n)
 // Mixed-radix Cooley-Tukey, real/imaginary buffers. No resampling or padding.
 function transform(n){
   const stages=[],perm=new Int32Array(n)
   let m=n
   while(m>1){
     let r=2
     while(r*r<=m&&m%r)r++
     if(m%r)r=m
     const b=m/r,cs=vec(r*m),sn=vec(r*m)
     for(let j=0;j<m;j++)for(let h=0;h<r;h++){
       const t=-tau*((j*h)%m)/m
       cs[r*j+h]=Math.cos(t);sn[r*j+h]=Math.sin(t)
     }
     stages.unshift({m,r,b,cs,sn});m=b
   }
   for(let k=0;k<n;k++){
     let u=k,v=0
     for(const {r} of stages){v=v*r+u%r;u=Math.floor(u/r)}
     perm[k]=v
   }
   const xr=vec(n),xi=vec(n)
   return function run(re,im,inverse=false){
     const sign=inverse?-1:1
     for(let j=0;j<n;j++){xr[j]=re[perm[j]];xi[j]=im[perm[j]]*sign}
     let R=xr,I=xi,S=re,T=im
     for(const {m,r,b,cs,sn}of stages){
       for(let k=0;k<n;k+=m){
         if(r===2){
           for(let j=0;j<b;j++){
             const a=k+j,h=a+b,c=cs[2*j+1],s=sn[2*j+1],x=R[h]*c-I[h]*s,y=R[h]*s+I[h]*c
             S[a]=R[a]+x;S[h]=R[a]-x;T[a]=I[a]+y;T[h]=I[a]-y
           }
         }else for(let j=0;j<m;j++){
           let x=0,y=0,p=k+j%b,q=r*j
           for(let h=0;h<r;h++,q++,p+=b){x+=R[p]*cs[q]-I[p]*sn[q];y+=R[p]*sn[q]+I[p]*cs[q]}
           S[k+j]=x;T[k+j]=y
         }
       }
       let v=R;R=S;S=v;v=I;I=T;T=v
     }
     if(inverse)for(let j=0;j<n;j++){re[j]=R[j]/n;im[j]=-I[j]/n}
     else if(R!==re){re.set(R);im.set(I)}
   }
 }
 function kernel(n,repeat,angle,h){
   const fft=transform(n),kmax=Math.floor(n/2)
   const a=vec(kmax+1),b=vec(kmax+1),c=vec(kmax+1),s=vec(kmax+1),P=vec(kmax+1),Q=vec(kmax+1)
   a[0]=b[0]=Q[0]=1/h;c[0]=1
   for(let k=1;k<=kmax;k++){
     const w=k*repeat,u=w*h
     a[k]=w/Math.tanh(u)
     // Nyquist has no independent sine partner. Keep its positive
     // self-energy, omit transmission instead of assigning an arbitrary phase.
     if(2*k===n)continue
     b[k]=w/Math.sinh(u);c[k]=Math.cos(w*angle);s[k]=Math.sin(w*angle)
     P[k]=w/(2*Math.cosh(u/2));Q[k]=w/(2*Math.sinh(u/2))
   }
   return (x,y,fields=false)=>{
     fft(x,y)
     // x+i y packs both real traces. Extract, rotate, then repack.
     let torque=0
     for(let k=0;k<=kmax;k++){
       const j=k?n-k:0
       const u=(x[k]+x[j])/2,v=(y[k]-y[j])/2,z=(y[k]+y[j])/2,t=(x[j]-x[k])/2
       const gr=c[k]*u+s[k]*v,gi=c[k]*v-s[k]*u
       let ar,ai,br,bi
       if(fields){
         ar=-P[k]*(gi+t);ai=P[k]*(gr+z)
         br=Q[k]*(z-gr);bi=Q[k]*(t-gi)
         torque+=2*k*repeat*b[k]*(gi*z-gr*t)
       }else{
         ar=a[k]*u-b[k]*(c[k]*z-s[k]*t);ai=a[k]*v-b[k]*(s[k]*z+c[k]*t)
         br=a[k]*z-b[k]*gr;bi=a[k]*t-b[k]*gi
       }
       x[k]=ar-bi;y[k]=ai+br
       if(j!==k){x[j]=ar+bi;y[j]=br-ai}
     }
     fft(x,y,true)
     return torque*tau/(n*n)
   }
 }
 const dot=(a,b,n)=>{let t=0;for(let i=0;i<n;i++)t+=a[i]*b[i];return t}
 // B is the sparse local strip tangent plus solid tangent. B p obeys
 // the same search recurrence as p. Only (A-B)p needs a fresh product.
 function iterative(M,diff,n){
   const delta=vec(n+1)
   return (rhs,tol=1e-8)=>{
     const r=rhs.slice(),x=vec(n+1)
     r[n]=0
     const norm=dot(r,r,n)
     if(!norm)return x
     let p,h,last=0
     for(let j=0;j<64;j++){
       const z=M.back(r),rho=dot(r,z,n)
       if(!(rho>0&&Number.isFinite(rho)))return null
       if(!j){p=z;h=r.slice()}
       else{
         const beta=rho/last
         for(let i=0;i<n;i++){p[i]=z[i]+beta*p[i];h[i]=r[i]+beta*h[i]}
       }
       diff(p,delta)
       let denom=0
       for(let i=0;i<n;i++){delta[i]+=h[i];denom+=p[i]*delta[i]}
       if(!(denom>0))return null
       const alpha=rho/denom
       let rem=0
       for(let i=0;i<n;i++){x[i]+=alpha*p[i];r[i]-=alpha*delta[i];rem+=r[i]*r[i]}
       if(rem<=tol*tol*norm)return x
       last=rho
     }
     return null
   }
 }
 function operator(m,M,g,groups,local){
   const {ir,os,h,dt}=m.strip,{master,sign,sectors,anti}=m
   const count=ir.length/sectors,n=anti?2*count:count,repeat=ir.length/n
   if(!Number.isInteger(count)||!Number.isInteger(repeat)||n<4)throw Error('ring symmetry')
   const K=kernel(n,repeat,m.band.angle,h),r=vec(n),z=vec(n),tmp=vec(m.n+1)
   const R=Int32Array.from(ir.slice(0,count),v=>master[v]),S=Int32Array.from(os.slice(0,count),v=>master[v])
   const sr=Int8Array.from(ir.slice(0,count),v=>sign[v]),ss=Int8Array.from(os.slice(0,count),v=>sign[v])
   function set(x){
     for(let k=0;k<count;k++){r[k]=sr[k]*x[R[k]];z[k]=ss[k]*x[S[k]]}
     if(anti)for(let k=0;k<count;k++){r[k+count]=-r[k];z[k+count]=-z[k]}
   }
   function apply(x,res,mat){
     if(mat){tmp.fill(0);local.apply(x,tmp,mat)}
     set(x);K(r,z)
     let E=0
     for(let k=0;k<count;k++){
       const u=dt*sr[k]*r[k],v=dt*ss[k]*z[k]
       res[R[k]]-=u;res[S[k]]-=v;E+=u*x[R[k]]+v*x[S[k]]
     }
     return E/2
   }
   const back=iterative(M,(p,d)=>{
     d.fill(0)
     // local.apply subtracts the local matrix product.
     local.apply(p,d,null)
     set(p);K(r,z)
     for(let k=0;k<count;k++){d[R[k]]+=dt*sr[k]*r[k];d[S[k]]+=dt*ss[k]*z[k]}
   },m.n)
   function stress(x){
     set(x)
     const scale=g.stack*.001/mu
     const sum=K(r,z,true)*scale
     const slots=groups?Array(groups).fill(0):null,zone=groups?[0,0,0]:null
     let shear=0,abs=0
     for(let k=0;k<count;k++){
       const t=-scale*dt*sectors*r[k]*z[k]
       shear+=t;abs+=Math.abs(t)
       if(groups){
         const u=g.Q*k*dt/tau,v=Math.round(u),w=g.bore*Math.sin(tau*Math.abs(u-v)/g.Q)
         slots[v%groups]+=t;zone[w<g.opening?0:w<g.slotWidth?1:2]+=t
       }
     }
     if(Math.abs(sum-shear)>1e-7*Math.max(1,abs))throw Error('air-gap energy balance')
     return {stressTorque:sum,gapTorque:sum,arkkioTorque:local.stress(x).arkkioTorque,annulusTorque:shear,absoluteShear:abs,...(groups?{slots,zone}:{})}
   }
   return {apply,stress,back,orders:Math.floor((n-1)/2),repeat}
 }
 const lib={operator,kernel,transform,iterative}
 root.PMIPMAnnular=lib
 if(typeof module!=='undefined'&&module.exports)module.exports=lib
})(globalThis)
