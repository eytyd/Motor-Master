// SPDX-License-Identifier: GPL-3.0-only
// Linear 2D surface-PM motor, Fourier modes matched to two sectors per slot.
// Modal potentials are Az in T m. Slot ports carry negative x derivatives.
(function(root){
 'use strict'
 const annulus=root.MMPMSubdomain||require('./pm-subdomain.js')
 const pi=Math.PI,tau=2*pi,mu0=4e-7*pi
 const fail=error=>({ok:false,error})
 const pos=x=>Number.isFinite(x)&&x>0
 const valid=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max
 const vec=n=>new Float64Array(n)
 const matrix=n=>Array.from({length:n},()=>vec(n))
 const sinc=x=>Math.abs(x)<1e-9?1:Math.sin(x)/x
 // Fourier projection of 1, sqrt(2) cos(m pi (y/w+1/2)).
 // An extra factor i is understood on the odd columns.
 function project(m,v){
   if(!m)return sinc(v)
   const b=m*pi/2
   return (m&2?-1:1)*Math.SQRT1_2*(sinc(v-b)+(m&1?-1:1)*sinc(v+b))
 }
 // Magnet-only cosine/sine remanence. A homogeneous recoil layer spans
 // the pole gaps. The remanent source itself is zero outside the arcs.
 function magnet(n,p,half,Br,parallel,b,s,rm,den,phase){
   if(!Br||n%p||!(n/p&1))return [0,0]
   const f=4*p*half*Br/pi
   const lo=sinc((n-1)*half),hi=sinc((n+1)*half)
   const r=parallel?f*(lo+hi)/2:f*sinc(n*half)
   const tang=parallel?f*(hi-lo)/2:0
   // cosh/sinh Green function integrals divided by cosh(n b).
   const expint=k=>k?Math.expm1(k*b)/k:b
   const left=expint(s-n),right=Math.exp((s-n)*b)*expint(-s-n)
   const source=rm*((left+right)*r+s*(left-right)*tang)/(1+Math.exp(-2*n*b))
   // Return complex amplitude divided by exp(-n a). The true potential
   // at x=0 is exp(-n a) times this number.
   const h=source/den
   return [-h*Math.sin(n*phase),-h*Math.cos(n*phase)]
 }
 // Projection into the wider winding cavity and its cosine impedance.
 function chamber(w,W,h,M,K){
   const z=matrix(M+1)
   for(let k=1;k<=K;k++){
     const u=k*pi/W,a=vec(M+1),factor=w/W/(u*Math.tanh(u*h))
     for(let m=k&1;m<=M;m+=2)a[m]=(k&2?-1:1)*Math.SQRT2*project(m,u*w/2)
     for(let m=k&1;m<=M;m+=2)
       for(let j=k&1;j<=M;j+=2)z[m][j]+=factor*a[m]*a[j]
   }
   return z
 }
 // The winding cavity constant mode uses its actual width versus depth.
 // Uniform J fills the area below the nonmagnetic wedge. Across each
 // strip H is approximated by its mean from the enclosed ampere-turns.
 function meanImpedance(top,bottom,depth,wedge){
   if(top===bottom)return (wedge+(depth-wedge)/3)/top
   const width=t=>top+(bottom-top)*t/depth
   const area=t=>(depth-t)*(width(t)+bottom)*.5
   const total=area(wedge)
   function integrate(a,b,active){
     if(a===b)return 0
     let sum=0
     for(let i=0;i<=128;i++){
       const t=a+(b-a)*i/128,v=active?area(t)/total:1
       sum+=v*v/width(t)*(i===0||i===128?1:i&1?4:2)
     }
     return sum*(b-a)/384
   }
   return integrate(0,wedge,false)+integrate(wedge,depth,true)
 }
 // Both quadratures of the port equation share one real SPD matrix.
 function cholesky(A,a,b){
   const N=A.length,L=matrix(N)
   for(let i=0;i<N;i++){
     for(let j=0;j<=i;j++){
       let sum=A[i][j]
       for(let k=0;k<j;k++)sum-=L[i][k]*L[j][k]
       if(i===j&&!(sum>0))return null
       L[i][j]=i===j?Math.sqrt(sum):sum/L[j][j]
     }
   }
   let err=0,norm=0
   function solve(rhs){
     const x=rhs.slice()
     for(let i=0;i<N;i++){
       for(let j=0;j<i;j++)x[i]-=L[i][j]*x[j]
       x[i]/=L[i][i]
     }
     for(let i=N-1;i>=0;i--){
       for(let j=i+1;j<N;j++)x[i]-=L[j][i]*x[j]
       x[i]/=L[i][i]
     }
     for(let i=0;i<N;i++){
       let r=-rhs[i]
       for(let j=0;j<N;j++)r+=A[i][j]*x[j]
       err+=r*r;norm+=rhs[i]*rhs[i]
     }
     return x
   }
   const re=solve(a),im=solve(b)
   return {re,im,residual:Math.sqrt(err/(norm||1))}
 }

 function solve(input){
   const {g,id,iq,level=1,count=360,angle=0}=input||{}
   if(!g||!valid(level,1,8)||!valid(count,4,65536))return fail('input')
   if(!Number.isFinite(angle)||Math.abs(angle)>1e6)return fail('angle')
   const {Q,poles,slotDepth,slotWidth,magnetization='parallel'}=g
   const p=poles/2,mu=input.muR??g.material?.muR??g.muR
   const Br=input.br??g.br??g.material?.br20*(1+((g.magnetTemp??20)-20)*(g.material?.alpha??0)/100)
   const arc=g.arc>1?g.arc/100:g.arc
   if(!pos(arc)||arc>1||!Number.isFinite(Br)||Br<0||
      !['parallel','radial'].includes(magnetization))return fail('magnet')
   const layout=annulus.solve({g,id,iq,muR:mu,orders:p})
   if(!layout.ok)return layout
   const s=g.rotor==='outer'?1:-1,delta=p*angle
   const phase=(layout.reference+delta)/p
   const c=Math.cos(delta),v=Math.sin(delta)
   const slots=layout.slots.map(t=>{
     const dAT=c*t.dAT+v*t.qAT,qAT=c*t.qAT-v*t.dAT
     return {...t,dAT,qAT,ampereTurns:id*dAT+iq*qAT,az:0}
   })
   const R=g.bore/2000,rm=layout.radii.interface*.001,rb=layout.radii.back*.001
   const r=(rm+R)*.5,ell=g.stack*.001
   const neck=.8,rc=R-s*neck*.001,rf=R-s*slotDepth*.001
   const bottom=g.slotShape==='trap'?g.slotBottom:slotWidth
   const wedge=g.wedge??0
   if(!pos(rf)||!pos(bottom)||!['rect','trap'].includes(g.slotShape??'rect')||
      !(Number.isFinite(wedge)&&wedge>=0&&wedge<slotDepth-neck))return fail('slot')
   const w=2*Math.asin(g.opening/g.bore)
   const W=Math.max(w,2*Math.atan(slotWidth*.0005/rc))
   if(Math.max(W,2*Math.atan(bottom*.0005/rf))>=tau/Q)return fail('slot')
   const h=Math.abs(Math.log(rf/rc)),d=Math.abs(Math.log(rc/R))
   const a=Math.abs(Math.log(rm/R)),b=Math.abs(Math.log(rb/rm)),x=Math.abs(Math.log(r/R))
   if(![a,b,d,h,x].every(pos))return fail('geometry')
   const M=input.modes??(level*2+1)
   const N=input.orders??Math.min(32768,Math.max(12*p,256,Math.ceil((M+1)*tau/w)))
   if(!valid(M,0,20)||!valid(N,p,32768))return fail('resolution')
   const K=Math.min(2048,Math.ceil(12*(M+1)*W/w))
   const z=chamber(w,W,h,M,K)
   const scale=w*Q/tau,body=d+w*meanImpedance(slotWidth,bottom,slotDepth-neck,wedge)
   const bins=Array.from({length:Q},()=>[])
   const spectrum=new Array(N+1)
   for(let n=1;n<=N;n++){
     const t=Math.tanh(n*b),ea=Math.exp(-n*a)
     const den=mu*(-Math.expm1(-2*n*a))+t*(1+ea*ea)
     const Z=(mu*(1+ea*ea)+t*(1-ea*ea))/(n*den)
     const [pr,pii]=magnet(n,p,arc*pi/(2*p),Br,magnetization==='parallel',b,s,rm,den,phase)
     spectrum[n]={t,den,pr,pii,ur:0,ui:0}
     for(const sign of [1,-1]){
       const P=vec(M+1)
       for(let m=0;m<=M;m++)P[m]=project(m,sign*n*w/2)
       bins[((n*sign)%Q+Q)%Q].push({P,Z,n,sign,sr:pr*ea,si:sign*pii*ea})
     }
   }
   let residual=0
   for(let bin=0;bin<Q;bin++){
     // DFT diagonalises all translation-invariant slot couplings.
     let ur=0,ui=0
     for(const slot of slots){
       const u=-mu0*slot.ampereTurns/(Q*w),theta=bin*slot.angle
       ur+=u*Math.cos(theta);ui-=u*Math.sin(theta)
     }
     const A=matrix(2*M),re=vec(2*M),im=vec(2*M)
     for(let j=1;j<=M;j++){
       const k=pi*j/w,coth=1/(k*Math.tanh(k*d)),csch=1/(k*Math.sinh(k*d))
       const l=j-1,r=l+M
       A[l][l]=A[r][r]=coth;A[l][r]=A[r][l]=-csch
       for(let m=1;m<=M;m++)A[r][m+M-1]+=z[j][m]
       re[r]=-z[j][0]*ur;im[r]=-z[j][0]*ui
     }
     for(const {P,Z,sr,si} of bins[bin]){
       for(let j=1;j<=M;j++){
         const y=P[j]*scale*Z
         re[j-1]-=y*P[0]*ur+P[j]*sr;im[j-1]-=y*P[0]*ui+P[j]*si
         for(let m=1;m<=M;m++)A[j-1][m-1]+=y*P[m]
       }
     }
     const sol=cholesky(A,re,im)
     if(!sol)return fail('singular')
     residual=Math.max(residual,sol.residual)
     let mr=(body+z[0][0])*ur,mi=(body+z[0][0])*ui
     for(let j=1;j<=M;j++){
       mr+=z[0][j]*sol.re[j-1+M];mi+=z[0][j]*sol.im[j-1+M]
     }
     for(const {P,Z,sr,si,n,sign} of bins[bin]){
       let tr=P[0]*ur,ti=P[0]*ui
       for(let j=1;j<=M;j++){
         tr+=P[j]*sol.re[j-1];ti+=P[j]*sol.im[j-1]
       }
       tr*=scale;ti*=scale
       mr+=P[0]*(Z*tr+sr);mi+=P[0]*(Z*ti+si)
       if(sign===1){spectrum[n].ur=tr;spectrum[n].ui=ti}
     }
     for(const slot of slots){
       const theta=bin*slot.angle
       slot.az+=mr*Math.cos(theta)-mi*Math.sin(theta)
     }
   }
   let psiD=0,psiQ=0
   for(const t of slots){
     psiD-=2/3*ell*t.dAT*t.az;psiQ-=2/3*ell*t.qAT*t.az
   }
   // Evaluate the mid-gap field and the exact angular stress integral
   // of the retained harmonics. Fold the spectrum only for plotting.
   const coeff=Array.from({length:count},()=>[0,0,0,0])
   let br2=0,bt2=0,stress=0,fundamental=0
   for(let n=1;n<=N;n++){
     const {t,den,pr,pii,ur,ui}=spectrum[n]
     const f=Math.exp(-n*(a-x)),g2=Math.exp(-n*(a+x)),j=Math.exp(-n*x)/den
     const k=Math.exp(-2*n*(a-x))
     const p0=n*(f+g2)/2,p1=n*(f-g2)/2
     const u0=j*(mu*(1+k)+t*(1-k)),u1=-j*(mu*(1-k)+t*(1+k))
     const brC=-2*(p0*pii+u0*ui)/r,brS=-2*(p0*pr+u0*ur)/r
     const btC=-s*2*(p1*pr+u1*ur)/r,btS=s*2*(p1*pii+u1*ui)/r
     if(n===p)fundamental=Math.hypot(brC,brS)
     br2+=brC*brC+brS*brS;bt2+=btC*btC+btS*btS
     stress+=brC*btC+brS*btS
     const idx=n%count,flip=idx>count/2?-1:1
     const row=coeff[flip<0?count-idx:idx]
     row[0]+=brC;row[1]+=flip*brS;row[2]+=btC;row[3]+=flip*btS
   }
   const torque=-s*pi*r*r*ell*stress/mu0
   if(![psiD,psiQ,torque,residual,br2,bt2].every(Number.isFinite))return fail('range')
   const limit=Math.min(N,Math.floor(count/2))
   if(count*limit>3e7)return fail('samples')
   const points=Array.from({length:count},(_,i)=>{
     let br=0,bt=0
     const angle=tau*i/count
     for(let k=0;k<=limit;k++){
       const row=coeff[k],c=Math.cos(k*angle),v=Math.sin(k*angle)
       br+=row[0]*c+row[1]*v;bt+=row[2]*c+row[3]*v
     }
     return {angle,br,bt}
   })
   return {ok:true,id,iq,angle,psiD,psiQ,torque,points,slots,reference:layout.reference,
     brRms:Math.sqrt(br2/2),btRms:Math.sqrt(bt2/2),fundamental,residual,
     orders:N,modes:M,chamberModes:K,slotAngle:W,openingAngle:w,resolved:count>2*N}
 }
 const api={solve}
 root.PMMachineSDM=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
