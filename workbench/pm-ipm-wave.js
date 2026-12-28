// SPDX-License-Identifier: GPL-3.0-only
// Independent annular-gap torque and spectral diagnostics. SI except
// for nodal positions and lengths on input (mm). Angles in radians.
(function(root){
 'use strict'
 const pi=Math.PI,tau=2*pi,mu=4*pi*1e-7
 function spectrum(v,order=1,keep=6){
   const n=v.length
   if(n<4)return []
   const harmonics=[]
   for(let j=1;j<=n/2;j++){
     let x=0,y=0
     for(let k=0;k<n;k++){
       x+=v[k]*Math.cos(tau*j*k/n)
       y+=v[k]*Math.sin(tau*j*k/n)
     }
     const nyquist=j*2===n
     harmonics.push({order:j*order,amplitude:Math.hypot(x,y)*(nyquist?1:2)/n,
       phase:nyquist?null:Math.atan2(-y,x)*180/pi,nyquist})
   }
   return harmonics.sort((a,b)=>b.amplitude-a.amplitude).slice(0,keep)
 }
 // Reference choice for a synchronous scan. The two phase belts contain
 // equal turns with opposite current directions. Changing which side sets
 // the slot datum changes the angular label by the signed departure from
 // a full pole pitch. No fitted time shifts or trace correlation.
 function origin(g,a,mode='magnetic'){
   if(!['magnetic','return','belt'].includes(mode))return null
   if(!Number.isInteger(g.Q)||g.Q<3||g.Q>180||!(g.poles>0))return null
   const polePairs=g.poles/2
   const span=a.pitch*tau*polePairs/g.Q
   const shift=Math.atan2(Math.sin(pi-span),Math.cos(pi-span))
   // Construct a double-layer winding indexed from the leading edge of
   // an A belt. Sum the signed first harmonic of its outgoing and return
   // sides. The bore tooth datum lies half a slot from slot 1.
   let x=0,y=0
   const theta=tau*polePairs/g.Q
   for(let i=0;i<g.Q;i++){
     const belt=Math.floor((6*i*polePairs% (6*g.Q))/g.Q)
     const sign=belt===0?1:belt===3?-1:0
     x+=sign*(Math.cos(i*theta)-Math.cos((i+a.pitch)*theta))
     y+=sign*(Math.sin(i*theta)-Math.sin((i+a.pitch)*theta))
   }
   const offset=Math.atan2(y,x)+theta/2
   const delta=mode==='belt'?pi/6-offset:mode==='return'?shift:0
   const electrical=Math.abs(delta)<1e-12?0:delta
   return {mode,electrical,mechanical:electrical/polePairs,offset}
 }
 // Coenergy is sampled with synchronous currents. Differentiating the
 // rotating source contributes -T_dq, so add T_dq back. The Nyquist
 // cosine has a zero derivative at the nodes. Subtract the mean first.
 function virtualWork(rows,span){
   const n=rows.length
   if(n<4||!(span>0)||!rows.every(v=>Number.isFinite(v.coenergy)&&Number.isFinite(v.torque)))return null
   const out=rows.map(v=>v.torque)
   const mean=rows.reduce((s,v)=>s+v.coenergy,0)/n
   for(let j=1;j<n/2;j++){
     const f=tau*j/n
     let x=0,y=0
     for(let i=0;i<n;i++){
       const w=rows[i].coenergy-mean
       x+=w*Math.cos(f*i)
       y+=w*Math.sin(f*i)
     }
     for(let i=0;i<n;i++)out[i]+=2*f/span*(y*Math.cos(f*i)-x*Math.sin(f*i))
   }
   return out
 }
 function fft(a){
   const n=a.length,b=new Float64Array(n)
   for(let i=1,j=0;i<n;i++){
     let bit=n>>1
     while(bit&j){j^=bit;bit>>=1}
     j^=bit
     if(i<j){const t=a[j];a[j]=a[i];a[i]=t}
   }
   for(let size=2;size<=n;size*=2){
     const c=Math.cos(tau/size),s=Math.sin(tau/size)
     for(let i=0;i<n;i+=size){
       let x=1,y=0
       for(let j=i;j<i+size/2;j++){
         const k=j+size/2,r=x*a[k]-y*b[k],t=y*a[k]+x*b[k]
         a[k]=a[j]-r;b[k]=b[j]-t;a[j]+=r;b[j]+=t
         const u=x*c-y*s;y=x*s+y*c;x=u
       }
     }
   }
   return {a,b}
 }
 // a,b are cosine and sine coefficients apart from common factor 2/N.
 // Radial transport of a harmonic in a source-free annulus is analytic
 // in log(r). Use the two Dirichlet traces, never a numerical derivative.
 function annulus(inner,outer,r1,r2,length){
   const n=inner.length
   if(n!==outer.length||n<8||(n&(n-1))||!(r2>r1&&r1>0&&length>0))return null
   const u=fft(Float64Array.from(inner)),v=fft(Float64Array.from(outer))
   const h=Math.log(r2/r1),factor=4*pi*length/(mu*n*n)
   let torque=0,tail=0
   const terms=[]
   for(let j=1;j<n/2;j++){
     const t=factor*j*j*(u.a[j]*v.b[j]-u.b[j]*v.a[j])/Math.sinh(j*h)
     torque+=t
     if(j>=n/4)tail+=Math.abs(t)
     if(Math.abs(t)>1e-11)terms.push({order:j,torque:t})
   }
   return {torque,tail,terms:terms.sort((a,b)=>Math.abs(b.torque)-Math.abs(a.torque)).slice(0,8),n}
 }
 function build(m,g){
   const {nodes,elements,display}=m
   let n=1024
   while(n<32*Math.max(g.Q,g.poles)&&n<8192)n*=2
   const dt=tau/n,R=g.bore/2
   // Fixed internal radii avoid material boundaries and the moving seam.
   const radii=[R-g.gap*.75,R-g.gap*.25]
   const x=Array.from({length:n},(_,k)=>Math.cos(k*dt)),y=Array.from({length:n},(_,k)=>Math.sin(k*dt))
   const idx=new Int32Array(2*n).fill(-1),w=new Float64Array(n*12)
   let remaining=2*n
   for(let i=0;i<elements.length;i++){
     if(elements[i][3]!==0)continue
     const [a,b,c]=elements[i],p=nodes[a],q=nodes[b],s=nodes[c]
     const dx=q[0]-p[0],dy=q[1]-p[1],ex=s[0]-p[0],ey=s[1]-p[1],det=dx*ey-ex*dy
     const t=Math.atan2(p[1],p[0]),local=v=>Math.atan2(p[0]*v[1]-p[1]*v[0],p[0]*v[0]+p[1]*v[1])
     const l=local(q),r=local(s)
     const from=Math.floor((t+Math.min(l,r,0))/dt),to=Math.ceil((t+Math.max(l,r,0))/dt)
     for(let k=from;k<=to;k++){
       const j=(k+n)%n
       for(let z=0;z<2;z++){
         const u=j+z*n
         if(idx[u]>=0)continue
         const X=x[j]*radii[z]-p[0],Y=y[j]*radii[z]-p[1]
         const B=(X*ey-Y*ex)/det,C=(Y*dx-X*dy)/det,A=1-B-C
         if(Math.min(A,B,C)<-1e-8)continue
         idx[u]=6*i
         w.set([A*(2*A-1),B*(2*B-1),C*(2*C-1),4*A*B,4*B*C,4*C*A],u*6)
         remaining--
       }
     }
   }
   if(remaining)return null
   return val=>{
     const samples=new Float64Array(2*n)
     for(let j=0;j<2*n;j++){
       let v=0
       for(let k=0;k<6;k++)v+=w[6*j+k]*val(display[idx[j]+k])
       samples[j]=v
     }
     return annulus(samples.subarray(0,n),samples.subarray(n),radii[0],radii[1],g.stack*.001)
   }
 }
 const api={annulus,build,spectrum,origin,virtualWork}
 root.PMIPMWave=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
