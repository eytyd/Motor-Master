// SPDX-License-Identifier: GPL-3.0-only
// Current-fed, magnet-free, nonlinear 2-D A_z finite elements.
// All circuit quantities are per phase, SI, peak d/q and RMS terminals.
// IM configurations share spatial field and circuit operators. Motion
// sidebands are opt-in and supplied separately by ac-motion.js.
(function(root){
 'use strict'
 const M=root.MMACMesh||require('./ac-mesh')
 const D=root.MMACDesign||require('./ac-design')
 const num=(root.PMMachineFEM||require('./pm-machine-fem')).numerics
 const Band=root.PMIPMBand||require('./pm-ipm-band')
 const Steel=root.PMIPMSteel||require('./pm-ipm-steel')
 const pi=Math.PI,tau=2*pi,mu=4e-7*pi,rt2=Math.SQRT2,hypot=Math.hypot
 const array=n=>new Float64Array(n),zeros=(n,m=n)=>Array.from({length:n},()=>array(m))
 const fail=(error,more)=>({ok:false,error,...more})
 const dot=(x,y)=>{let s=0;for(let i=0;i<x.length;i++)s+=x[i]*y[i];return s}
 const sum=x=>x.reduce((u,v)=>u+v,0),mean=x=>sum(x)/x.length
 const range=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
 const basis=[[2/3,1/6,1/6],[1/6,2/3,1/6],[1/6,1/6,2/3]]
 function steel(x,g,o){
   const grade=D.fieldGrade(x),data=grade?.bh
   if(!data?.length)return fail('material')
   const fit=Steel.prepare(data,o.steelMode??'monotone')
   const fill=g.stackingFactor
   if(!fit.ok||!range(fill,.8,1))return fail('material')
   const bh=num.steel(fit.bh,fill,'constantJ')
   if(!bh)return fail('material')
   const measured=fill*fit.measured[0]+(1-fill)*mu*fit.measured[1]
   const {id,kind,modelVersion,source,license}=grade
   const reference=kind==='custom'?{kind}:{kind,source,license,...(modelVersion?{modelVersion}:{})}
   const info={id,mode:fit.mode,fill,measured,shaftSteel:x.shaftSteel!==false,linearMuR:o.linearMuR??null,...reference}
   return {ok:true,id,mode:fit.mode,bh,fill,measured,info}
 }
 // Integral of all six quadratic shape functions over a curved conductor.
 // The degree-four rule includes the physical isoparametric Jacobian.
 function weights(xy,area,curved){
   if(!curved)return [0,0,0,area/3,area/3,area/3]
   const load=array(6),X=array(6),Y=array(6)
   for(const [f,w]of [[.445948490915965,.223381589678011],[.091576213509771,.109951743655322]])
     for(let k=0;k<3;k++){
       const l=[f,f,f];l[k]=1-2*f
       const a=w*.5*Band.shape(xy,l,X,Y,0)
       for(let j=0;j<3;j++){
         load[j]+=l[j]*(2*l[j]-1)*a
         load[j+3]+=4*l[j]*l[(j+1)%3]*a
       }
     }
   return load
 }
 function setup(input,delta=0){
   const {x,a,options:o={}}=input||{},g=a?.g
   if(!g||!o||g.structure!==x?.structure||!D.kinds.includes(g.structure)||!a.c||
      ![a.c.Lend,a.c.R,a.c.N,a.c.D,a.c.L,a.c.kw,a.c.p,a.c.sy].every(v=>Number.isFinite(v)&&v>0))return fail('geometry')
   const cage=g.structure==='cage',level=o.level??1
   const material=steel(x,g,o)
   if(!material.ok)return material
   const {fill,bh,measured}=material
   const slices=cage?o.slices??(o.physics==='legacy'?2:4):0
   if(cage&&![1,2,4,6,8].includes(slices)||o.linearMuR!=null&&!range(o.linearMuR,1,1e6))return fail('options')
   const legacy=o.physics==='legacy'
   const m=M.build(g,level,delta,o.full===true,legacy,slices)
   if(!m.ok)return m
   const {nodes,elements,display,reps,U,orientation,n,ne,sectors,w}=m
   const p=g.poles/2,L=g.stack*.001,phase=cage?0:p*delta,co=Math.cos(phase),si=Math.sin(phase)
   const zCount=cage?g.bars/sectors:0,count=zCount*slices
   if(count*(n+1)>24e6||count>384)return fail('size')
   const shapeX=array(18*ne),shapeY=array(18*ne),Z=new Uint8Array(ne),area=array(ne)
   const conductorArea=array(count),dLoad=array(n+1),qLoad=array(n+1),rotorLoads=Array.from({length:count},()=>new Map())
   const xy6=i=>Array.from(display.subarray(6*reps[i],6*reps[i]+6),h=>nodes[h])
   const index=(j,l)=>(j%zCount)*slices+(slices===1?0:l)
   for(let i=0;i<ne;i++){
     const z=elements[reps[i]][3],xy=xy6(i)
     Z[i]=z===8||z===7&&x.shaftSteel===false?0:z
     let t=0
     for(let k=0;k<3;k++){
       const J=Band.shape(xy,basis[k],shapeX,shapeY,18*i+6*k)
       if(!(J>0))return fail('jacobian')
       t+=J/6
     }
     area[i]=t
   }
   const rule=Band.geometry(m,Z,area,shapeX,shapeY,!legacy)
   if(!rule)return fail('jacobian')
   const zone=array(11)
   for(let i=0;i<ne;i++){
     const [,,,z,l,,j]=elements[reps[i]]
     zone[z]+=area[i]*sectors*1e6
     if(z===1)conductorArea[index(j,l)]+=area[i]
   }
   if(conductorArea.some(v=>v<=0))return fail('cage')
   for(let i=0;i<ne;i++){
     const [,,,z,l,,j]=elements[reps[i]]
     if(z!==1&&z!==2)continue
     const ids=display.subarray(6*reps[i]+3,6*reps[i]+6)
     const load=weights(xy6(i),area[i],ids.some(k=>m.arc.has(k)))
     if(z===2){
       const [d,q]=w.stator[j][l],scale=-mu*g.turns*2/m.slotArea[j]
       for(let r=0;r<6;r++){
         const k=6*i+r,f=load[r]*scale*(orientation?orientation[k]:1)
         dLoad[U[k]]+=f*(co*d+si*q)
         qLoad[U[k]]+=f*(co*q-si*d)
       }
     }else{
       const t=index(j,l),b=rotorLoads[t]
       const scale=(m.anti&&Math.floor(j/zCount)%2?1:-1)*mu/conductorArea[t]
       for(let r=0;r<6;r++){
         const k=6*i+r
         const j=U[k]
         if(j<n)b.set(j,(b.get(j)??0)+load[r]*scale*(orientation?orientation[k]:1))
       }
     }
   }
   // Integrals of P2 basis functions over one filament have compact
   // support. Use the same ordered coefficients for load and flux.
   for(let i=0;i<count;i++){
     const b=rotorLoads[i],keys=Array.from(b.keys()).sort((a,b)=>a-b)
     rotorLoads[i]={ids:Int32Array.from(keys),values:Float64Array.from(keys,k=>b.get(k))}
   }
   const symbolic=num.sparse(m.strip.graph,n)
   if(!symbolic)return fail('size')
   const band=Band.operator(m,symbolic,g,0)
   const config={n,ne,U,Z,area,dLoad,qLoad,orientation,shapeX,shapeY,fill,bh,muR:1,
     linearMuR:o.linearMuR,band,integration:rule,symbolic,tolerance:1e-8,maxIterations:70}
   const end=o.endLeakage===false?0:a.c.Lend
   const ringL=cage&&o.ringLeakage!==false?ringInductance(g,m,zCount):null
   const flux=(b,A)=>dot(b,A)*2*L*sectors/(3*mu)
   const lambda=A=>Float64Array.from(rotorLoads,({ids,values})=>{
     let total=0
     for(let j=0;j<ids.length;j++)total+=values[j]*A[ids[j]]
     return L/mu*total
   })
   const mesh={level,order:2,nodes:nodes.length,elements:elements.length,dof:n,sectors,
     antiPeriodic:m.anti,minQuality:m.minQuality,minJacobian:rule.minJ,steps:m.band.inner.length,
     barArea:cage?zone[1]/g.bars:0,slotArea:zone[2]/g.Q,barrierArea:zone[8],barSlices:slices,
     coilCount:w.coils.length,rotorAngle:m.alpha*180/pi,statorAxis:w.reference/p*180/pi,
     bridgeArea:zone[9],ribArea:zone[10],refinedIron:rule.refined}
   const ringFlux=I=>{
     const total=array(zCount)
     for(let i=0;i<count;i++)total[Math.floor(i/slices)]+=I[i]
     return Float64Array.from(ringL,row=>dot(row,total))
   }
   function field(id,iq,bars=null,initial=null,tangent=false){
     const run=warm=>{
       const rhs=array(n+1)
       if(bars)for(let k=0;k<count;k++){
         const I=bars[k],{ids,values}=rotorLoads[k]
         for(let j=0;j<ids.length;j++)rhs[ids[j]]+=I*values[j]
       }
       return num.nonlinear({...config,rhs,id,iq,initial:warm})
     }
     let state=run(initial)
     if(!state.ok&&initial)state=run()
     if(!state.ok)return state
     const {Az,dz,qz,vx,vy,residual,iterations}=state
     const psiD=flux(dLoad,Az)+end*id,psiQ=flux(qLoad,Az)+end*iq
     let peakT=0,iron=0,beyond=0,saturated=0
     const local=Array.from({length:11},()=>({area:0,saturated:0,nuD:0,peakT:0}))
     for(let i=0;i<ne;i++)if(Z[i]>=4){
       const region=local[Z[i]]
       iron+=area[i]
       for(let j=3*i;j<3*i+3;j++){
         const b=hypot(vx[j],vy[j])
         if(b>measured)beyond+=rule.three[j]
         peakT=Math.max(peakT,b)
         const w=rule.three[j]
         region.area+=w;region.peakT=Math.max(region.peakT,b)
         region.nuD+=w*(state.nu[j]+b*b*state.extra[j])
         if(b>1.8){region.saturated+=w;saturated+=w}
       }
     }
     const stat={id,iq,psiD,psiQ,Ldd:flux(dLoad,dz)+end,Lqq:flux(qLoad,qz)+end,
       Ldq:flux(dLoad,qz),Lqd:flux(qLoad,dz),dqTorque:1.5*p*(psiD*iq-psiQ*id),
       coenergy:-state.energy*L*sectors/mu,peakT,beyondFraction:beyond/iron,residual,iterations,...band.stress(Az)}
     stat.saturatedFraction=saturated/iron
     for(const [i,name] of [[4,'tooth'],[5,'yoke'],[6,'rotor'],[9,'bridge'],[10,'rib']]){
       const v=local[i]
       if(v.area){
         stat[name+'PeakT']=v.peakT
         stat[name+'Fraction']=v.saturated/v.area
         stat[name+'MuDiff']=v.area/v.nuD
       }
     }
     if(!Object.values(stat).every(Number.isFinite))return fail('numeric')
     const result={ok:true,stat,Az,vx,vy}
     if(cage){
       result.lambda=lambda(Az)
       if(tangent){
         // Each column uses the current tangent, before another field
         // solve can replace its sparse numerical factorization.
         result.M=zeros(count)
         const unit=array(n+1)
         for(let i=0;i<count;i++){
           const {ids,values}=rotorLoads[i]
           for(let j=0;j<ids.length;j++)unit[ids[j]]=values[j]
           const column=lambda(state.matrix.back(unit))
           for(let j=0;j<ids.length;j++)unit[ids[j]]=0
           for(let j=0;j<count;j++)result.M[j][i]=column[j]
         }
         result.D=lambda(dz);result.Q=lambda(qz)
       }
       if(ringL){
         if(bars){
           const u=ringFlux(bars)
           for(let i=0;i<count;i++){
             const add=u[Math.floor(i/slices)]
             result.lambda[i]+=add
             stat.coenergy+=.5*sectors*bars[i]*add
           }
         }
         if(tangent)for(let i=0;i<count;i++)for(let j=0;j<count;j++)
           result.M[i][j]+=ringL[Math.floor(i/slices)][Math.floor(j/slices)]
       }
     }
     return result
   }
   return {ok:true,g,x,a,m,mesh,material,field,count,zCount,slices,conductorArea,end,ringL,
     ...(o.physics==='transient'?{dynamic:{config,rotorLoads,dLoad,qLoad,lambda,flux,ringFlux}}:{})}
 }
 // Dense, scaled-pivot solve of the reduced bar circuit only. The field
 // Jacobian has already been eliminated with sparse triangular solves.
 function dense(H,b){
   const n=H.length
   for(let i=0;i<n;i++){
     const scale=Math.max(...H[i].map(Math.abs))
     if(!(scale>0))return null
     for(let j=0;j<n;j++)H[i][j]/=scale
     b[i]/=scale
   }
   for(let j=0;j<n;j++){
     let p=j
     for(let k=j+1;k<n;k++)if(Math.abs(H[k][j])>Math.abs(H[p][j]))p=k
     if(Math.abs(H[p][j])<1e-13)return null
     if(p!==j){
       const row=H[p],v=b[p];H[p]=H[j];b[p]=b[j];H[j]=row;b[j]=v
     }
     for(let i=j+1;i<n;i++){
       const t=H[i][j]/H[j][j]
       if(!t)continue
       for(let k=j+1;k<n;k++)H[i][k]-=t*H[j][k]
       b[i]-=t*b[j]
     }
   }
   for(let i=n-1;i>=0;i--){
     for(let j=i+1;j<n;j++)b[i]-=H[i][j]*b[j]
     b[i]/=H[i][i]
   }
   return b.every(Number.isFinite)?b:null
 }
 // Partial inductance of two identical coaxial rings, including the
 // opposite current in the far ring. Integrate the regularised Neumann
 // kernel over actual adjacent arcs and eliminate segment currents with
 // the exact inverse incidence eigenvalues of the discrete cage.
 function ringInductance(g,m,zCount){
   const z=g.bars,k=tau/z,ring=D.ringEnd(g),r=.0005*g.ringDiameter
   const h=ring.separation*.001,gmr2=g.ringArea*1e-6/pi*Math.exp(-.5)
   const q=[[-.861136311594053,.347854845137454],[-.339981043584856,.652145154862546],
     [.339981043584856,.652145154862546],[.861136311594053,.347854845137454]]
   const arcs=array(z)
   for(let i=0;i<=z/2;i++){
     let value=0
     for(const [a,u]of q)for(const [b,v]of q){
       const t=k*(i+(a-b)/2),d=gmr2+4*r*r*Math.sin(t/2)**2
       value+=u*v*Math.cos(t)*(1/Math.sqrt(d)-1/Math.sqrt(d+h*h))
     }
     arcs[i]=arcs[(z-i)%z]=2e-7*value*(k*r/2)**2
   }
   const L=array(z)
   // The homogeneous ring current (order zero) is unforced.
   for(let i=1;i<=z/2;i++){
     let eigenvalue=0
     for(let j=0;j<z;j++)eigenvalue+=arcs[j]*Math.cos(k*j*i)
     const scale=eigenvalue*(2*i===z?1:2)/(4*z*Math.sin(pi*i/z)**2)
     for(let j=0;j<z;j++)L[j]+=scale*Math.cos(k*j*i)
   }
   const out=zeros(zCount)
   for(let i=0;i<zCount;i++)for(let j=i;j<zCount;j++){
     let v=0
     for(let t=0;t<m.sectors;t++)v+=(m.anti&&t%2?-1:1)*L[j-i+t*zCount]
     out[j][i]=out[i][j]=v
   }
   return out
 }
 // Two identical end rings. The zero-mean inverse of the cycle graph
 // Laplacian maps injected bar currents to ring potentials. Retain the
 // complete discrete network rather than its fundamental scaling factor.
 function cageCircuit(model){
   const {g,m,conductorArea,count:n,slices,zCount}=model,z=g.bars
   const rho=g.rho*(1+.00375*(g.rotorTemp-20))
   const ring=D.ringEnd(g),barR=conductorArea.map(A=>rho*ring.barLength*.001/A)
   const endR=ring.segmentR
   const dcR=1/sum(barR.slice(0,slices).map(v=>1/v))
   const R=zeros(n)
   for(let i=0;i<n;i++)for(let j=0;j<n;j++){
     const a=Math.floor(i/slices),b=Math.floor(j/slices)
     let t=0
     for(let k=0;k<m.sectors;k++){
       const d=Math.abs(a-b-k*zCount)
       const inv=(z*z-1)/(12*z)-d*(z-d)/(2*z)
       t+=(m.anti&&k%2?-1:1)*inv
     }
     R[i][j]=2*endR*t+(i===j?barR[i]:0)
   }
   function losses(C,S){
     const cos=array(z),sin=array(z)
     let barCu=0
     for(let k=0;k<m.sectors;k++)for(let i=0;i<n;i++){
       const sign=m.anti&&k%2?-1:1,j=k*zCount+Math.floor(i/slices)
       barCu+=.5*barR[i]*(C[i]*C[i]+S[i]*S[i])
       cos[j]+=sign*C[i];sin[j]+=sign*S[i]
     }
     function ring(x){
       const y=array(z)
       for(let j=1;j<z;j++)y[j]=y[j-1]+x[j]
       const offset=mean(y)
       return y.map(v=>v-offset)
     }
     const U=ring(cos),V=ring(sin),ringCu=endR*(dot(U,U)+dot(V,V))
     const barCurrent=Math.sqrt((dot(cos,cos)+dot(sin,sin))/(2*z))
     const ringCurrent=Math.sqrt((dot(U,U)+dot(V,V))/(2*z))
     const barMax=Math.max(...cos.map((x,i)=>hypot(x,sin[i])))/rt2
     const kcl=hypot(sum(cos),sum(sin))/Math.max(1,z*barCurrent)
     const dcCu=dcR*z*barCurrent**2
     const layers=Array.from({length:slices},(_,l)=>{
       let total=0
       for(let i=l;i<n;i+=slices)total+=.5*(C[i]**2+S[i]**2)
       const area=conductorArea[l]*1e6,current=Math.sqrt(total/zCount)
       return {layer:l+1,area,density:current/area,current,watts:m.sectors*total*barR[l]}
     })
     return {barCu,ringCu,rotorCu:barCu+ringCu,barCurrent,barMax,ringCurrent,kcl,layers,dcCu,
       barPhasors:Array.from(cos,(v,j)=>[v,sin[j]])}
   }
   return {R,endR,barR,losses,dcR,ring,ringL:model.ringL}
 }
 // True common angular period after relabelling the rotor bars and
 // rotating the phase belts. A finite half-cycle quadrature is translated
 // by the corresponding electrical phase modulo its quadrature spacing.
 function period(g,K=2){
   const gcd=(a,b)=>b?gcd(b,a%b):a
   if(g.structure!=='cage')return {span:360/(3*g.poles),phase:0}
   const Z=g.bars,P=g.poles,d=gcd(P,Z)
   const B=gcd(3*P,Z)===d?3*P:P,N=B/d
   let k=0
   while(k<N&&(k*Z/d-1)%N!==0)k++
   const phase=k*pi*P/B
   return {span:360/(N*Z),belt:B,phase:phase-Math.round(phase*K/pi)*pi/K}
 }
 // Solve Laplace's equation separately for each observable spatial
 // mode between the two circular FE traces. No numerical stress or
 // electrical power enters the independent Maxwell torque integral.
 function gapSpectrum(model,states){
   const {m,g}=model,{ir,os,h}=m.strip,N=ir.length
   const scale=pi*g.stack*.001/mu,values=array(N/2),p=g.poles/2
   for(const {Az} of states){
     const read=i=>m.sign[i]*Az[m.master[i]]
     const x=Float64Array.from(ir,read),y=Float64Array.from(os,read)
     for(let n=1;n<N/2;n++){
       if((n-p)%m.sectors)continue
       const t=tau*n/N,c=Math.cos(t),s=Math.sin(t)
       let a=0,b=0,d=0,e=0,u=1,v=0
       for(let j=0;j<N;j++){
         a+=u*x[j];b+=v*x[j];d+=u*y[j];e+=v*y[j]
         const q=u*c-v*s;v=v*c+u*s;u=q
       }
       const U=Math.cos(n*m.alpha),V=Math.sin(n*m.alpha)
       const cross=(a*U-b*V)*e-(a*V+b*U)*d
       values[n]+=scale*(2*n/N)**2*cross/(Math.sinh(n*h)*states.length)
     }
   }
   return values
 }
 // Resolve currents in the discrete cage itself. Spatial order is
 // observable here only modulo Z. A standing-rotor field assigns the
 // same imposed slip frequency to every mode. The signed speed column
 // describes kinematics only, unless the moving solver is selected.
 function barSpectrum(model,o,C,S,resistances){
   const {g,slices,zCount,m}=model,{barR,endR}=resistances,z=g.bars,p=g.poles/2
   const out=[]
   for(let n=-z/2;n<z/2;n++){
     if((n-p)%m.sectors)continue
     let a=0,b=0,barCu=0
     for(let l=0;l<slices;l++){
       let u=0,v=0
       for(let j=0;j<z;j++){
         const k=(j%zCount)*slices+l,t=tau*j*n/z
         const w=(m.anti&&Math.floor(j/zCount)%2?-1:1)/z
         u+=w*(C[k]*Math.cos(t)+S[k]*Math.sin(t))
         v+=w*(S[k]*Math.cos(t)-C[k]*Math.sin(t))
       }
       barCu+=z*.5*barR[l]*(u*u+v*v)
       a+=u;b+=v
     }
     const current=hypot(a,b)/rt2,ringCu=n?z*endR*current**2/(2*Math.sin(pi*n/z)**2):0
     out.push({order:n,current,barCu,ringCu,relativeHz:o.hz*(1-n*(1-o.slip)/p),appliedHz:o.hz*o.slip})
   }
   return out
 }
 function cage(model,o,pulse){
   const {count:n,m,field}=model,{R,losses}=cageCircuit(model)
   const J=rt2*o.current,ws=tau*o.hz*o.slip,K=o.phases,balanced=!m.anti
   const size=2*n+(balanced?2:0)
   // C and S are peak cosine and sine bar currents. Project each real
   // nonlinear solution and its tangent on the fundamental at slip speed.
   function assemble(C,S,A,B,CC,SS,CS){
     const H=zeros(size),b=array(size),u=array(n),v=array(n),r=array(n),s=array(n)
     for(let i=0;i<n;i++){
       r[i]=dot(R[i],C);s[i]=dot(R[i],S)
       u[i]=r[i]+ws*B[i];v[i]=s[i]-ws*A[i]
       for(let j=0;j<n;j++){
         H[i][j]=R[i][j]+ws*CS[i][j];H[i][j+n]=ws*SS[i][j]
         H[i+n][j]=-ws*CC[i][j];H[i+n][j+n]=R[i][j]-ws*CS[i][j]
       }
       if(balanced){
         H[i][2*n]=H[2*n][i]=H[i+n][2*n+1]=H[2*n+1][i+n]=1
       }
     }
     if(balanced){b[2*n]=-sum(C);b[2*n+1]=-sum(S)}
     const a0=balanced?mean(u):0,b0=balanced?mean(v):0
     for(let i=0;i<n;i++){b[i]=a0-u[i];b[n+i]=b0-v[i]}
     const err=Math.sqrt(dot(b,b))/Math.max(1e-18,Math.sqrt(dot(r,r)+dot(s,s)))
     return {err,H,b}
   }
   let C=array(n),S=array(n)
   if(ws*J){
     // Small-signal start at zero field. This gives the exact answer for
     // linear steel, then the secants are replaced with true tangents.
     const init=field(0,0,null,null,true)
     if(!init.ok)return init
     const {H,b}=assemble(C,S,init.D.map(v=>J*v),init.Q.map(v=>J*v),init.M,init.M,zeros(n))
     const trial=dense(H,b)
     if(!trial)return fail('cage-matrix')
     C=trial.slice(0,n);S=trial.slice(n,2*n)
   }
   let warm=[],last,iter=0,fieldSolves=0,newtonSteps=0
   for(let attempt=0;attempt<24;attempt++){
     const states=[],A=array(n),B=array(n),CC=zeros(n),SS=zeros(n),CS=zeros(n)
     let psiD=0,psiQ=0
     for(let k=0;k<K;k++){
       if(!pulse(iter,k))return fail('cancelled')
       const t=pi*k/K+(o.phaseShift??0),co=Math.cos(t),si=Math.sin(t)
       const bars=C.map((v,i)=>v*co+S[i]*si)
       const sol=field(J*co,J*si,bars,warm[k],ws*J!==0)
       if(!sol.ok)return sol
       fieldSolves++;newtonSteps+=sol.stat.iterations
       states.push(sol)
       psiD+=(sol.stat.psiD*co+sol.stat.psiQ*si)/K
       psiQ+=(sol.stat.psiQ*co-sol.stat.psiD*si)/K
       if(ws*J)for(let i=0;i<n;i++){
         A[i]+=2*co*sol.lambda[i]/K;B[i]+=2*si*sol.lambda[i]/K
         for(let j=0;j<n;j++){
           const t=2*sol.M[i][j]/K
           CC[i][j]+=co*co*t;SS[i][j]+=si*si*t;CS[i][j]+=co*si*t
         }
       }
     }
     const {H,b,err}=assemble(C,S,A,B,CC,SS,CS)
     if(!Number.isFinite(err))return fail('cage-numeric')
     if(err<2e-7){
       const r=losses(C,S)
       const rotorWatts=(dot(A,S)-dot(B,C))*ws*m.sectors*.5
       const rotorBalance=Math.abs(rotorWatts-r.rotorCu)/Math.max(1e-12,r.rotorCu)
       if(r.kcl>1e-8||rotorBalance>1e-5)return fail('cage-balance',{rotorBalance,kcl:r.kcl})
       const modes=barSpectrum(model,o,C,S,cageCircuit(model))
       return {ok:true,states,psiD,psiQ,r,modes,C,S,rotorBalance,circuitResidual:err,circuitIterations:iter,
         fieldSolves,newtonSteps}
     }
     if(last&&err>=last.err*.999&&last.step>1/64){
       last.step*=.5
     }else{
       const direction=dense(H,b)
       if(!direction)return fail('cage-matrix')
       warm=states.map(s=>s.Az)
       last={C,S,err,direction,step:1};iter++
     }
     C=last.C.map((x,j)=>x+last.step*last.direction[j])
     S=last.S.map((x,j)=>x+last.step*last.direction[j+n])
   }
   return fail('cage-convergence',{circuitIterations:iter,circuitResidual:last?.err})
 }
 function display(m,state){
   const {nodes,elements,display,reps,copies,master,sign,strip}=m,{Az,vx,vy}=state
   const xy=array(2*nodes.length),az=array(nodes.length)
   const count=4*elements.length+2*strip.ir.length
   const tri=new Uint32Array(3*count),b=array(count),region=new Uint8Array(count)
   for(let i=0;i<nodes.length;i++){
     xy.set(nodes[i],2*i);az[i]=Az[master[i]]*sign[i]
   }
   for(let i=0;i<elements.length;i++){
     const [a,c,d,e,f,h]=display.subarray(6*i,6*i+6),k=i*4,n=copies[i],j=3*n
     tri.set([a,e,h,e,c,f,h,f,d,e,f,h],3*k)
     region.fill(elements[i][3],k,k+4)
     const r=6*reps[n]
     for(let l=0;l<3;l++){
       const v=master[display[6*i+3+(l+1)%3]]
       const p=j+(v===master[display[r+4]]?0:v===master[display[r+5]]?1:2)
       b[k+l]=hypot(vx[p],vy[p])
     }
     b[k+3]=hypot(vx[j]+vx[j+1]+vx[j+2],vy[j]+vy[j+1]+vy[j+2])/3
   }
   // Bridge the nonmatching moving traces for visualisation only.
   const {ir,os,dt}=strip,N=os.length,offset=Math.round(m.alpha/dt)
   let k=4*elements.length
   function gap(i,j,l){
     tri.set([i,j,l],3*k)
     const x=nodes[j][0]-nodes[i][0],y=nodes[j][1]-nodes[i][1],u=nodes[l][0]-nodes[i][0],v=nodes[l][1]-nodes[i][1]
     const a=az[j]-az[i],c=az[l]-az[i]
     b[k++]=1000*hypot(v*a-y*c,x*c-u*a)/Math.abs(x*v-y*u)
   }
   for(let i=0;i<N;i++){
     const j=((i-offset)%N+N)%N
     gap(ir[j],os[i],ir[(j+1)%N]);gap(ir[(j+1)%N],os[i],os[(i+1)%N])
   }
   return {xy,az,tri,b,region}
 }
 function row(model,o,detail,pulse,motion){
   const {g,m,a}=model,cageMode=g.structure==='cage',p=g.poles/2,w=tau*o.hz
   const speed=w/p,J=rt2*o.current,R=a.c.R
   let states,psiD,psiQ,circuit={},bars=null,modes=null,skin=null
   if(cageMode){
     const z=motion||cage(model,o,pulse)
     if(!z.ok)return z
     states=z.states;psiD=z.psiD;psiQ=z.psiQ
     const {barPhasors,layers,...r}=z.r
     skin=layers
     bars=barPhasors;modes=z.modes
     circuit={...r,rotorBalance:z.rotorBalance,circuitResidual:z.circuitResidual,
       circuitIterations:z.circuitIterations,fieldSolves:z.fieldSolves,newtonSteps:z.newtonSteps}
     if(modes){
       const total=sum(modes.map(t=>t.barCu+t.ringCu)),fund=modes.find(t=>t.order===p)
       circuit.modalLossResidual=Math.abs(total-r.rotorCu)/Math.max(1e-10,r.rotorCu)
       circuit.harmonicLossFraction=total>1e-10?Math.max(0,1-((fund?.barCu??0)+(fund?.ringCu??0))/total):0
     }
   }else{
     const u=o.angle*pi/180,state=model.field(J*Math.cos(u),J*Math.sin(u))
     if(!state.ok)return state
     states=[state];psiD=state.stat.psiD;psiQ=state.stat.psiQ
   }
   const avg=k=>mean(states.map(s=>s.stat[k])),max=k=>Math.max(...states.map(s=>s.stat[k]))
   const id=cageMode?J:avg('id'),iq=cageMode?0:avg('iq')
   const vd=R*id-w*psiQ,vq=R*iq+w*psiD
   const voltage=hypot(vd,vq)*Math.sqrt(1.5),input=1.5*(vd*id+vq*iq)
   const pf=voltage&&o.current?input/(Math.sqrt(3)*voltage*o.current):0
   const statorCu=3*R*o.current**2,rotorCu=circuit.rotorCu??0
   const stressTorque=avg('stressTorque'),dqTorque=avg('dqTorque'),arkkioTorque=avg('arkkioTorque')
   const powerGap=motion?motion.powerGap:cageMode?(o.slip?rotorCu/o.slip:0):stressTorque*speed
   const powerTorque=motion?motion.powerTorque:powerGap/speed,torque=cageMode?powerTorque:stressTorque
   const output=powerGap-rotorCu
   const current=o.current,angle=cageMode?null:o.angle,slip=cageMode?o.slip:0
   const rpm=o.hz*60/p*(1-slip)
   const Ld=cageMode?null:Math.abs(id)>1e-8?psiD/id:avg('Ldd')
   const Lq=cageMode?null:Math.abs(iq)>1e-8?psiQ/iq:avg('Lqq')
   const Ldd=cageMode?null:avg('Ldd'),Lqq=cageMode?null:avg('Lqq')
   const Ldq=cageMode?null:avg('Ldq'),Lqd=cageMode?null:avg('Lqd')
   const gap=gapSpectrum(model,states)
   const data={hz:o.hz,position:m.delta*180/pi,rotorAngle:model.mesh.rotorAngle,
     harmonicTorque:sum(gap),fundamentalTorque:gap[p],spaceHarmonicTorque:sum(gap)-gap[p],
     torque,stressTorque,dqTorque,powerTorque,arkkioTorque,current,voltage,pf,statorCu,rotorCu,
     powerGap,input,output,powerMismatch:input-statorCu-powerGap,rpm,slip,angle,id,iq,vd,vq,
     Ld,Lq,Ldd,Lqq,Ldq,Lqd,psiD,psiQ,peakT:max('peakT'),beyondFraction:avg('beyondFraction'),
     residual:max('residual'),iterations:max('iterations'),...circuit}
   for(const key of Object.keys(states[0].stat))if(/(Fraction|PeakT|MuDiff)$/.test(key)){
     if(key.endsWith('PeakT'))data[key]=max(key)
     else if(key.endsWith('MuDiff'))data[key]=1/mean(states.map(v=>1/v.stat[key]))
     else data[key]=avg(key)
   }
   if(!Object.values(data).every(v=>v===null||Number.isFinite(v)))return fail('numeric')
   return {ok:true,data,bars,gap,modes,skin,field:detail?display(m,states[0]):null}
 }
 function options(input){
   const {x,a,options:v={}}=input,g=a.g,t=a.t,cage=g.structure==='cage'
   const o={...v}
   o.physics??='resolved'
   if(!['resolved','legacy','moving','transient'].includes(o.physics))return fail('physics')
   o.level??=1;o.samples??=1;o.hz??=x.hz;o.position??=0
   o.current??=(cage?t?.current:t?.activeCurrent)??x.limit
   if(!range(o.current,0,3000))return fail('current')
   if(!range(o.hz,.1,1000))return fail('hz')
   if(!range(o.position,-360,360)||!Number.isInteger(o.samples)||!range(o.samples,1,48)||![1,2,3].includes(o.level))return fail('options')
   if(cage){
     o.slip??=t?.slip??.03;o.phases??=o.physics==='transient'?4:2
     if(o.physics==='moving'&&(!root.MMACMotion||!range(o.samples,3,8)||o.full))return fail('motion')
     if(!range(o.slip,0,1))return fail('slip')
     if(!Number.isInteger(o.phases)||!range(o.phases,2,12))return fail('phases')
   }else{
     if(['moving','transient'].includes(o.physics))return fail('motion')
     o.angle??=t?.angle??50
     if(!range(o.angle,0,90))return fail('angle')
   }
   return {ok:true,o}
 }
 function solve(input,progress){
   if(!input||typeof input!=='object')return fail('input')
   if(!input.a){
     const built=D.prepare(input.x??input)
     if(!built.ok)return built
     input={x:built.x,a:built.a,options:input.options}
   }
   const {x,a}=input,g=a.g
   if(!x||!g||!a.c||g.structure!==x.structure||!D.kinds.includes(g.structure))return fail('geometry')
   const parsed=options(input)
   if(!parsed.ok)return parsed
   const {o}=parsed,cage=g.structure==='cage'
   if(o.physics==='transient'){
     const T=root.MMACTransient||(typeof require==='function'?require('./ac-transient'):null)
     return T?T.run({x,a,options:o},progress):fail('transient')
   }
   // One stator phase belt (SynRM) or one common phase-belt/bar period
   // (IM). A position spread is not dynamic torque ripple.
   const cycle=period(g,o.phases),legacy=o.physics==='legacy'
   const span=cage&&legacy?360/g.bars:cycle.span
   const total=o.samples*(o.check?2:1)
   let done=0
   function scan(level,detail){
     const rows=[],layers=[]
     let mesh,field=null,barPhasors=null,material,end,bandModes,barModes,moving
     const report=(stage,extra={})=>!progress||progress({stage,done,total,level,...extra})!==false
     const make=k=>setup({x,a,options:{...o,level}},(o.position+span*k/o.samples)*pi/180)
     if(o.physics==='moving'){
       moving=root.MMACMotion.positions(make,o,cycle,report)
       if(!moving.ok)return moving
     }
     for(let k=0;k<o.samples;k++){
       if(!report('mesh'))return fail('cancelled')
       const model=moving?moving.models[k]:make(k)
       if(!model.ok)return {...model,sample:k,level}
       if(!report('field'))return fail('cancelled')
       const phaseShift=legacy?0:cycle.phase*k/o.samples
       const z=row(model,{...o,phaseShift},detail&&k===0,(iter,phase)=>report('circuit',{iter,phase}),moving?.points[k])
       if(!z.ok)return {...z,sample:k,level}
       if(z.skin)layers.push(z.skin)
       if(!bandModes)bandModes=array(z.gap.length)
       for(let i=0;i<z.gap.length;i++)bandModes[i]+=z.gap[i]/o.samples
       if(z.modes){
         if(!barModes)barModes=z.modes.map(v=>({...v,current:0,barCu:0,ringCu:0}))
         for(let j=0;j<z.modes.length;j++){
           const v=z.modes[j],u=barModes[j]
           u.current+=v.current*v.current/o.samples
           u.barCu+=v.barCu/o.samples;u.ringCu+=v.ringCu/o.samples
         }
       }
       if(!k){
         mesh=model.mesh;field=z.field;barPhasors=z.bars;end=model.end
         material=model.material.info
       }else{
         mesh.minQuality=Math.min(mesh.minQuality,model.mesh.minQuality)
         mesh.minJacobian=Math.min(mesh.minJacobian,model.mesh.minJacobian)
       }
       rows.push(z.data);done++
       if(!report('sample'))return fail('cancelled')
     }
     const max=['peakT','residual','iterations','circuitIterations','circuitResidual','kcl','rotorBalance','barMax']
     const summary={samples:o.samples}
     for(const k of Object.keys(rows[0])){
       if(k==='position'||k==='rotorAngle')continue
       if(rows[0][k]===null){summary[k]=null;continue}
       const v=rows.map(r=>r[k])
       summary[k]=max.includes(k)||k.endsWith('PeakT')||k==='modalLossResidual'?Math.max(...v):
         k==='barCurrent'||k==='ringCurrent'?Math.sqrt(mean(v.map(t=>t*t))):
         k.endsWith('MuDiff')?1/mean(v.map(t=>1/t)):v.every(t=>t===v[0])?v[0]:mean(v)
     }
     summary.peakVoltage=Math.max(...rows.map(t=>t.voltage))
     summary.airFlux=Math.max(...rows.map(t=>hypot(t.psiD-end*t.id,t.psiQ-end*t.iq)))*a.c.p/(a.c.N*a.c.kw*a.c.D*a.c.L)
     summary.yoke=summary.airFlux*g.bore/(2*a.c.p*g.stackingFactor*a.c.sy)
     const y=rows.map(z=>z.stressTorque)
     summary.peakToPeak=o.samples>1?Math.max(...y)-Math.min(...y):null
     summary.ripple=o.samples>1&&Math.abs(summary.stressTorque)>1e-6?100*summary.peakToPeak/Math.abs(summary.stressTorque):null
     const diagnostic={physics:o.physics,method:moving?'spatial-slip-coupled':cage?'slip-harmonic-balance':'synchronous-dq',primary:cage?'powerTorque':'stressTorque',
       span,material,endLeakage:end,R:a.c.R,phases:cage?o.phases:1,check:null,
       phaseShift:cage&&!legacy?cycle.phase*180/pi:0,
       residual:summary.residual,circuitResidual:summary.circuitResidual??null,
       stressMinusDQ:summary.stressTorque-summary.dqTorque,
       stressMinusPower:summary.stressTorque-summary.powerTorque,
       stressMinusHarmonic:summary.stressTorque-summary.harmonicTorque,
       torqueSpread:Math.abs(summary.torque)>1e-8?100*Math.abs(summary.stressTorque-summary.powerTorque)/Math.abs(summary.torque):null,
       powerResidual:Math.abs(summary.powerMismatch)/Math.max(1,Math.abs(summary.powerGap)),
       ...(moving?{motion:moving.diagnostic}:{}),
       beyondMeasured:summary.beyondFraction>0,voltageLimited:summary.peakVoltage>x.line,currentLimited:summary.current>x.limit}
     diagnostic.winding=a.c.winding??D.windingEnd(g)
     if(cage){
       diagnostic.ring={...D.ringEnd(g),leakage:o.ringLeakage!==false}
       if(layers.length){
         const profile=layers[0].map(({layer,area},k)=>{
           const current=Math.sqrt(mean(layers.map(z=>z[k].current**2)))
           return {layer,area,current,density:current/area,watts:mean(layers.map(z=>z[k].watts))}
         })
         const dc=summary.dcCu,rho=g.rho*(1+.00375*(g.rotorTemp-20))
         const f=o.slip*o.hz
         diagnostic.skin={layers:profile,dcCu:dc,extraCu:summary.barCu-dc,
           ratio:dc>1e-12?summary.barCu/dc:null,slipHz:f,depth:f?1e3*Math.sqrt(rho/(pi*f*mu)):null}
       }
     }
     if(barModes)for(const t of barModes)t.current=Math.sqrt(t.current)
     const gapModes=Array.from(bandModes,(torque,order)=>({order,torque})).filter(v=>Math.abs(v.torque)>1e-12)
     return {ok:true,summary,rows,mesh,field,barPhasors,barModes,gapModes,diagnostic}
   }
   const result=scan(o.level,o.field!==false)
   if(!result.ok||!o.check)return result
   const other=scan(o.level===3?2:o.level+1,false)
   if(!other.ok)return {...other,checking:true}
   const [lo,hi]=o.level===3?[other,result]:[result,other],differences={}
   for(const k of ['torque','stressTorque','dqTorque','voltage','psiD','psiQ','peakT','Ld','Lq','rotorCu','barCurrent']){
     const a=lo.summary[k],b=hi.summary[k]
     if(!Number.isFinite(a)||!Number.isFinite(b))continue
     differences[k]={low:a,high:b,absolute:Math.abs(a-b),percent:Math.abs(b)>1e-10?100*Math.abs(a-b)/Math.abs(b):null}
   }
   const meshCheck={low:lo.mesh.level,high:hi.mesh.level,differences,
     torque:differences.torque.percent,voltage:differences.voltage.percent,reference:other.summary,mesh:other.mesh}
   result.diagnostic.check=meshCheck;result.check=meshCheck
   return result
 }
 // Fixed-geometry correction. The quick sizing model proposes a start;
 // only field solutions are eligible for selection or confirmation.
 function refine(input,progress){
   const {x,a}=input||{},g=a?.g,c=a?.c
   if(!x||!g||!c||x.structure!==g.structure)return fail('geometry')
   // Reject stale locks and edited current-density, drag or end-leakage
   // constants. The feedback decision must use a real candidate.
   for(const k of Object.keys(g))if(Number.isFinite(g[k])&&x[k]!=null&&x[k]!==g[k])return fail('geometry')
   const rebuilt=D.prepare({...x,...g})
   if(!rebuilt.ok||['R','area','friction','Lend','D','L','ns','p','kw','N','sy'].some(k=>c[k]!==rebuilt.a.c[k]))return fail('geometry')
   const base=options(input)
   if(!base.ok)return base
   const o=base.o,budget=o.budget??6
   if(!Number.isInteger(budget)||!range(budget,4,12)||o.linearMuR!=null||o.endLeakage===false||['moving','transient'].includes(o.physics)||
      !range(x.limit,.1,2000)||!range(x.watts,50,2e5)||!range(x.line,12,1200))return fail('options')
   const cage=g.structure==='cage',Imax=Math.min(x.limit,c.area*7),target=x.watts
   const clip=(x,a,b)=>Math.max(a,Math.min(x,b))
   const control=cage?'slip':'angle',seed=cage?clip(o.slip,.004,.12):clip(o.angle,15,84)
   const trials=cage?[seed,seed*1.5,seed*.72,seed*2.25,.12]:[seed,seed+7,seed-7,seed+14,seed+21]
   const controls=[...new Set(trials.map(t=>cage?clip(t,.003,.12):clip(t,10,86)))]
   const ns=cage?1:Math.min(4,g.Q/(3*g.poles)+1),verify=Math.max(o.samples,cage?3:12)
   // A one-position cage probe cannot see the accepted 5% dispersion
   // between torque estimators. Retain that margin before verification.
   const reserve=cage?1.06:1.038
   const history=[]
   let offset=0,total=budget*ns+(o.check?2:1)*verify,best=null,score=Infinity
   const notify=phaseName=>v=>!progress||progress({...v,phaseName,done:offset+v.done,total})!==false
   function assess(t,level,stage){
     const speed=t.rpm*pi/30,drag=c.friction*(t.rpm/c.ns)**2
     const torques=[t.torque,t.stressTorque,t.dqTorque]
     const shaftPower=t.torque*speed-drag,verifiedPower=Math.min(...torques)*speed-drag
     const targetTorque=(target+drag)/speed
     const agreement=100*(Math.max(...torques)-Math.min(...torques))/Math.max(Math.abs(t.torque),1e-9)
     const J=t.current/c.area,reasons=[]
     if(verifiedPower<target)reasons.push('power')
     if(shaftPower>1.1*target)reasons.push('excess')
     if(agreement>5)reasons.push('agreement')
     if(t.peakVoltage>x.line+1e-9)reasons.push('voltage')
     if(t.current>x.limit+1e-9)reasons.push('limit')
     if(J>7+1e-9)reasons.push('current')
     if(t.airFlux>1.05||t.yoke>1.9)reasons.push('flux')
     if(cage&&t.slip>.12)reasons.push('slip')
     return {stage,level,samples:t.samples,hz:t.hz,angle:t.angle,slip:t.slip,current:t.current,torque:t.torque,
       stressTorque:t.stressTorque,dqTorque:t.dqTorque,shaftPower,verifiedPower,targetTorque,targetPower:target,
       agreement,J,currentLimit:Imax,airFlux:t.airFlux,yoke:t.yoke,voltage:t.voltage,peakVoltage:t.peakVoltage,reasons}
   }
   // Seek a small operating reserve. Use a log secant in current and
   // a separate control sweep for field weakening and torque per ampere.
   let next=clip(o.current||Imax*.7,.01,Imax)
   for(const u of controls){
     let previous
     for(let k=0;k<3&&history.length<budget;k++){
       const current=next
       const probe={...o,current,[control]:u,level:1,samples:ns,check:false,field:false}
       const z=solve({x,a,options:probe},notify('screen'))
       if(!z.ok)return z
       offset+=ns
       const t=z.summary,row=assess(t,1,'screen')
       history.push(row)
       const torque=cage?t.powerTorque:t.dqTorque
       const q=torque/row.targetTorque
       const overload=Math.max(t.peakVoltage/x.line,t.airFlux/1.05,t.yoke/1.9)
       const penalty=8*Math.max(0,overload-.99)+3*Math.max(0,1.01-q,q-1.075)+
         Math.abs(q-reserve)+.025*current/Imax+.008*overload
       if(penalty<score){best=row;score=penalty}
       let elasticity=2
       if(previous&&q>0&&previous.q>0&&Math.abs(Math.log(current/previous.current))>.005)
         elasticity=clip(Math.log(q/previous.q)/Math.log(current/previous.current),.6,2.4)
       previous={q,current}
       next=clip(current*clip((reserve/Math.max(.02,q))**(1/elasticity),.55,1.75),.01,Imax)
       if(Math.abs(q-reserve)<=.02&&overload<=.995||Math.abs(next-current)<.002*current)break
       if(overload>1&&next>=current)break
     }
     if(history.length>=budget||score<.042&&history.length>=3)break
     if(best)next=clip(best.current*(best.targetTorque*reserve/Math.max(.02,cage?best.torque:best.dqTorque))**.5,.01,Imax)
   }
   const selected={...o,current:best.current,[control]:best[control],samples:verify}
   delete selected.budget
   total=offset+verify*(o.check?2:1)
   const result=solve({x,a,options:selected},notify('verify'))
   if(!result.ok)return result
   const review=assess(result.summary,o.level,'verify')
   if(result.check){
     const other=assess(result.check.reference,result.check.mesh.level,'check')
     history.push(other)
     const check=result.check
     if(other.reasons.length||check.torque==null||check.torque>5||check.voltage==null||check.voltage>5)
       review.reasons.push('mesh')
     review.verifiedPower=Math.min(review.verifiedPower,other.verifiedPower)
   }
   history.push(review)
   return {ok:true,...review,accepted:review.reasons.length===0,history,options:selected,result}
 }
 const api={setup,solve,cageCircuit,refine,numerics:Object.freeze({dense,period,cage,display,gapSpectrum})}
 root.MMACFEM=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
