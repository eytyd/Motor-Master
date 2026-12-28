// SPDX-License-Identifier: GPL-3.0-only
// Steady rotating harmonic balance, circular squirrel cage. The
// mechanical derivative couples all sampled positions and all bars.
// Frequencies are signed. No torque output is used to infer a current.
(function(root){
 'use strict'
 const F=root.MMACFEM||require('./ac-fem')
 const {dense,period}=F.numerics
 const pi=Math.PI,tau=2*pi,rt2=Math.SQRT2
 const array=n=>new Float64Array(n)
 const zeros=n=>Array.from({length:n},()=>array(n))
 const sum=xs=>xs.reduce((a,b)=>a+b,0),mean=xs=>sum(xs)/xs.length
 const fail=(error,detail)=>({ok:false,error,...detail})
 // The angular basis is sampled on J closely spaced positions and
 // m bar centres within the independent sector. The phase belt permits
 // n = p mod B. Since gcd(B/sectors,m) = 1, all J*m columns are
 // orthogonal even though the samples do not form a uniform circle.
 function transform(g,J,hz,slip){
   const p=g.poles/2,Z=g.bars
   const gcd=(a,b)=>b?gcd(b,a%b):a,sectors=gcd(g.poles,Z)
   const {belt:B,span}=period(g),m=Z/sectors,N=J*m,w=tau*hz,wm=w*(1-slip)/p
   const re=zeros(N),im=zeros(N),modes=[]
   for(let k=0;k<N;k++){
     const n=p+B*(k-Math.floor(N/2)),relative=w-n*wm
     const c=array(N),s=array(N)
     for(let j=0;j<N;j++){
       const u=n*(tau*(j%m)/Z+span*pi/180*Math.floor(j/m)/J)
       c[j]=Math.cos(u);s[j]=Math.sin(u)
     }
     modes.push({n,relative,c,s})
     // Omega = U diag(omega_e - n*omega_m) U*. Separate the scalar
     // electrical frequency to avoid a roundoff floor at standstill.
     const speed=-n*wm/N
     for(let i=0;i<N;i++)for(let j=0;j<N;j++){
       re[i][j]+=speed*(c[i]*c[j]+s[i]*s[j])
       im[i][j]+=speed*(s[i]*c[j]-c[i]*s[j])
     }
   }
   for(let i=0;i<N;i++)re[i][i]+=w
   return {modes,re,im,N,m,Z,sectors,w,wm}
 }
 function project(mode,geometry,inputC,inputS,l,stride){
   const {N}=geometry,{c,s}=mode
   let u=0,v=0
   for(let j=0;j<N;j++){
     const k=j*stride+l,x=inputC[k],y=inputS[k]
     u+=x*c[j]+y*s[j];v+=y*c[j]-x*s[j]
   }
   return [u/N,v/N]
 }
 function phase(model,o,C,S,initial,shift,pulse){
   const I=rt2*o.current,K=o.phases,n=model.count
   const A=array(n),B=array(n),CC=zeros(n),SS=zeros(n),CS=zeros(n),states=[]
   let psiD=0,psiQ=0,steps=0
   for(let k=0;k<K;k++){
     if(!pulse(k))return fail('cancelled')
     const t=pi*k/K+shift,c=Math.cos(t),s=Math.sin(t)
     const bars=C.map((v,i)=>v*c+S[i]*s)
     const z=model.field(I*c,I*s,bars,initial?.[k],true)
     if(!z.ok)return z
     steps+=z.stat.iterations;states.push(z)
     psiD+=(z.stat.psiD*c+z.stat.psiQ*s)/K
     psiQ+=(z.stat.psiQ*c-z.stat.psiD*s)/K
     for(let i=0;i<n;i++){
       A[i]+=2*c*z.lambda[i]/K;B[i]+=2*s*z.lambda[i]/K
       for(let j=0;j<n;j++){
         const v=2*z.M[i][j]/K
         CC[i][j]+=v*c*c;SS[i][j]+=v*s*s;CS[i][j]+=v*c*s
       }
     }
   }
   return {ok:true,states,A,B,CC,CS,SS,psiD,psiQ,steps}
 }
 function system(G,rings,states,C,S,slices,constrain){
   const {N,m,re,im}=G,n=m*slices,L=N*slices,J=states.length
   const M=2*L+(constrain?2*J:0),H=zeros(M),b=array(M)
   let scale=0
   for(let r=0;r<J;r++){
     const offset=r*n,R=rings[r].R
     for(let i=0;i<n;i++){
       const row=offset+i,loc=Math.floor(row/slices),l=i%slices
       let u=0,v=0
       for(let j=0;j<n;j++){
         const q=offset+j
         u+=R[i][j]*C[q];v+=R[i][j]*S[q]
         H[row][q]=H[row+L][q+L]=R[i][j]
       }
       scale+=u*u+v*v
       // I = C+iS and lambda = A+iB multiply exp(-i omega_e t).
       // KVL = R I - i Omega lambda + a common ring potential.
       for(let t=0;t<J;t++){
         const z=states[t]
         for(let h=0;h<m;h++){
           const idx=t*m+h,j=h*slices+l,X=re[loc][idx],Y=im[loc][idx]
           u+=Y*z.A[j]+X*z.B[j];v+=Y*z.B[j]-X*z.A[j]
           for(let a=0;a<n;a++){
             const q=t*n+a
             H[row][q]+=Y*z.CC[j][a]+X*z.CS[j][a]
             H[row][q+L]+=Y*z.CS[j][a]+X*z.SS[j][a]
             H[row+L][q]+=Y*z.CS[j][a]-X*z.CC[j][a]
             H[row+L][q+L]+=Y*z.SS[j][a]-X*z.CS[j][a]
           }
         }
       }
       b[row]=-u;b[row+L]=-v
       if(constrain){
         const k=2*(L+r)
         H[k][row]=H[row][k]=H[k+1][row+L]=H[row+L][k+1]=1
         b[k]-=C[row];b[k+1]-=S[row]
       }
     }
     if(constrain)for(const a of [offset,offset+L]){
       const q=mean(b.subarray(a,a+n))
       for(let i=0;i<n;i++)b[a+i]-=q
     }
   }
   let norm=0
   for(let i=0;i<2*L;i++)norm+=b[i]*b[i]
   return {H,b,error:Math.sqrt(norm/Math.max(1e-32,scale))}
 }
 // Resolve Ohmic losses from the bar currents and the two end rings.
 // The second expression for each term (I x lambda) checks the signed
 // modal emf independently. A zero-frequency mode has zero induced I.
 function powers(G,rings,states,C,S,slices){
   const {Z,N,m,w,wm}=G,J=states.length
   const A=array(N*slices),B=array(N*slices)
   const local=[],modes=[]
   for(let j=0;j<J;j++){
     const i=j*m*slices,e=i+m*slices
     A.set(states[j].A,i);B.set(states[j].B,i)
     local.push(rings[j].losses(C.subarray(i,e),S.subarray(i,e)))
   }
   const {barR,endR}=rings[0]
   let barCu=0,ringCu=0,powerGap=0,powerTorque=0,imbalance=0,outer=0
   for(const z of G.modes){
     const {n,relative:u}=z
     let a=0,b=0,bar=0,flux=0
     for(let j=0;j<slices;j++){
       const [c,s]=project(z,G,C,S,j,slices),[d,q]=project(z,G,A,B,j,slices)
       a+=c;b+=s
       bar+=.5*Z*barR[j]*(c*c+s*s)
       flux+=.5*Z*(s*d-c*q)
     }
     const current=Math.hypot(a,b)/rt2
     const ring=n%Z===0?0:Z*endR*current**2/(2*Math.sin(pi*n/Z)**2)
     const dissipation=bar+ring
     const transfer=Math.abs(u)>1e-9*w?dissipation/u:0
     barCu+=bar;ringCu+=ring
     powerGap+=w*transfer;powerTorque+=n*transfer
     imbalance+=Math.abs(u*flux-dissipation)
     if(Math.abs(n)>.8*Math.max(Math.abs(G.modes[0].n),Math.abs(G.modes.at(-1).n)))outer+=dissipation
     modes.push({order:n,current,barCu:bar,ringCu:ring,relativeHz:u/tau,appliedHz:u/tau,
       powerGap:w*transfer,torque:n*transfer,emfPower:u*flux})
   }
   const avg=k=>mean(local.map(v=>v[k])),max=k=>Math.max(...local.map(v=>v[k]))
   const rms=k=>Math.sqrt(mean(local.map(v=>v[k]**2)))
   const rotorCu=avg('rotorCu'),den=Math.max(1e-10,rotorCu)
   const r={barCu:avg('barCu'),ringCu:avg('ringCu'),rotorCu,
     barCurrent:rms('barCurrent'),ringCurrent:rms('ringCurrent'),barMax:max('barMax'),kcl:max('kcl')}
   const rotorBalance=imbalance/den
   const diagnostic={modes:N,firstOrder:modes[0].order,lastOrder:modes.at(-1).order,
     modalLossResidual:(Math.abs(barCu-r.barCu)+Math.abs(ringCu-r.ringCu))/den,
     powerBalance:Math.abs(powerGap-rotorCu-wm*powerTorque)/Math.max(1,Math.abs(powerGap),rotorCu),
     outerFraction:outer/den,rotorBalance}
   const worst=Math.max(rotorBalance,diagnostic.powerBalance,diagnostic.modalLossResidual,r.kcl)
   if(!(worst<2e-4))return fail('motion-balance',diagnostic)
   return {ok:true,modes,powerGap,powerTorque,local,r,diagnostic,rotorBalance}
 }

 // Assemble every position in the same step. A simultaneous Newton
 // direction is essential: motion mixes the local tangent blocks.
 function positions(make,o,cycle,report){
   const J=o.samples,K=o.phases,models=[],rings=[],start=[]
   const steps=array(J),peak=rt2*o.current
   for(let j=0;j<J;j++){
     if(!report('mesh',{position:j}))return fail('cancelled')
     const model=make(j)
     if(!model.ok)return {...model,sample:j}
     const n=model.count
     if(n*J>288||model.m.n*J>240000||model.m.n*n*J>17500000)return fail('motion-size')
     models.push(model);rings.push(F.cageCircuit(model))
     const z=model.field(0,0,null,null,true)
     if(!z.ok)return z
     start.push({A:z.D.map(v=>v*peak),B:z.Q.map(v=>v*peak),CC:z.M,SS:z.M,CS:zeros(n)})
   }
   const {g,count:n,slices,m}=models[0],L=J*n,constrain=!m.anti
   const G=transform(g,J,o.hz,o.slip)
   if(G.N*slices!==L)return fail('motion-sector')
   let C=array(L),S=array(L)
   const {H,b}=system(G,rings,start,C,S,slices,constrain),first=dense(H,b)
   if(!first)return fail('motion-matrix')
   C=first.slice(0,L);S=first.slice(L,2*L)
   let last,warm=[],iter=0
   for(let attempt=0;attempt<24;attempt++){
     const states=[]
     for(let r=0;r<J;r++){
       const cut=x=>x.subarray(r*n,(r+1)*n)
       const z=phase(models[r],o,cut(C),cut(S),warm[r],cycle.phase*r/J,
         k=>report('circuit',{iter,phase:k,position:r}))
       if(!z.ok)return {...z,sample:r}
       states.push(z);steps[r]+=z.steps
     }
     const {H,b,error}=system(G,rings,states,C,S,slices,constrain)
     if(!Number.isFinite(error))return fail('motion-numeric')
     if(error<2e-6){
       const p=powers(G,rings,states,C,S,slices)
       if(!p.ok)return p
       const points=states.map((s,r)=>({ok:true,states:s.states,psiD:s.psiD,psiQ:s.psiQ,
         r:{...p.r,barPhasors:p.local[r].barPhasors,layers:p.local[r].layers,dcCu:p.local[r].dcCu},modes:p.modes,powerGap:p.powerGap,powerTorque:p.powerTorque,
         rotorBalance:p.rotorBalance,circuitResidual:error,circuitIterations:iter,fieldSolves:K*(attempt+1),newtonSteps:steps[r]}))
       return {ok:true,models,points,diagnostic:p.diagnostic}
     }
     if(last&&error>=last.error*.999&&last.step>1/64)last.step*=.5
     else{
       const direction=dense(H,b)
       if(!direction)return fail('motion-matrix')
       warm=states.map(s=>s.states.map(f=>f.Az))
       last={C,S,error,direction,step:1};iter++
     }
     C=last.C.map((x,j)=>x+last.step*last.direction[j])
     S=last.S.map((x,j)=>x+last.step*last.direction[j+L])
   }
   return fail('motion-convergence',{circuitIterations:iter,circuitResidual:last?.error})
 }
 function solve(input,progress){
   if(!input||typeof input!=='object')return fail('input')
   return F.solve({...input,options:{samples:3,phases:4,...input.options,physics:'moving'}},progress)
 }
 const api={positions,solve,transform}
 root.MMACMotion=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
