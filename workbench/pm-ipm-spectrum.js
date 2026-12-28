// SPDX-License-Identifier: GPL-3.0-only
// Vector iron loss from material-frame field histories. An electrical
// sector is not a periodic time history at a single piece of steel.
(function(root){
 'use strict'
 const tau=2*Math.PI
 const mod=(v,n)=>v-n*Math.floor(v/n)
 // A rotation by k slots advances the synchronous pattern by one sampled
 // sector plus j pole pitches. An odd pole translation reverses the field.
 function shift(g,span){
   for(let k=1;k<=g.Q;k++){
     const j=g.poles*(k/g.Q-span/tau)
     if(Math.abs(j-Math.round(j))<1e-8)return [k,Math.round(j)]
   }
   return null
 }
 function orbit(n,shift,j,anti,first){
   const offsets=[]
   for(let a=0;a<=2*n;a++){
     const raw=first-a*shift,at=mod(raw,n)
     const reverse=(a*j+(anti?Math.floor(raw/n):0))%2!==0
     if(a&&at===first&&!reverse)return offsets
     offsets.push([at,reverse?-1:1])
   }
   return null
 }
 function probe(m,g,Z,area,fill){
   const steps=shift(g,m.span)
   if(!steps)return null
   const [k,j]=steps,scale=7650*fill*g.stack*.001*m.sectors/3
   const blocks=[g.Q,g.poles].map((n,b)=>({n:n/m.sectors,step:b?j:k,j,anti:m.anti,records:Array.from({length:n/m.sectors},()=>[])}))
   const perPole=m.rotor.elements.length/g.poles
   for(let i=0;i<m.ne;i++){
     const z=Z[i]
     if(z<4||z>10)continue
     const b=z>=7?1:0,v=blocks[b]
     const idx=b?Math.floor(m.reps[i]/perPole):m.elements[m.reps[i]][6]
     if(idx>=v.n)return null
     v.records[idx].push([i,z<=5?0:z===6?1:2,area[i]*scale])
   }
   for(const b of blocks)if(!b.records[0].length||b.records.some(r=>r.length!==b.records[0].length))return null
   return (vx,vy)=>blocks.map((b,index)=>{
     const width=b.records[0].length*3
     const values=new Float32Array(2*b.n*width)
     const masses=new Float64Array(width/3),groups=new Uint8Array(width/3)
     for(let a=0;a<b.n;a++){
       const theta=tau*a/(index?g.poles:g.Q)+(index?m.alpha:0)
       const c=Math.cos(theta)/fill,s=Math.sin(theta)/fill
       let h=2*a*width
       for(let t=0;t<width/3;t++){
         const [i,group,mass]=b.records[a][t]
         if(a===0){masses[t]=mass;groups[t]=group}
         for(let r=3*i;r<3*i+3;r++){
           values[h++]=c*vx[r]+s*vy[r]
           values[h++]=c*vy[r]-s*vx[r]
         }
       }
     }
     return {n:b.n,step:b.step,j,anti:b.anti,width,values,masses,groups}
   })
 }
 const cache=new Map()
 function table(n){
   if(cache.has(n))return cache.get(n)
   const rows=[]
   for(let h=1;h<=Math.floor(n/2);h++){
     const c=new Float64Array(n),s=new Float64Array(n)
     const gain=(2*h===n?1:2)/n
     for(let i=0;i<n;i++){c[i]=gain*Math.cos(tau*i*h/n);s[i]=gain*Math.sin(tau*i*h/n)}
     rows.push({c,s,h})
   }
   cache.set(n,rows);return rows
 }
 // Singular values of the two-column real Fourier matrix are the
 // major and minor peak flux densities, independent of coordinate axes.
 function integrate(x,y,orders,kg,out,offset,difference=false,resolved=null){
   for(const {c,s,h}of table(x.length)){
     let a=0,b=0,d=0,e=0
     for(let i=0;i<x.length;i++){
       a+=c[i]*x[i];b+=s[i]*x[i];d+=c[i]*y[i];e+=s[i]*y[i]
     }
     const norm=a*a+b*b+d*d+e*e,det=a*e-b*d
     if(norm<1e-18)continue
     const major=(norm+Math.sqrt(Math.max(0,norm*norm-4*det*det)))/2
     const minor=Math.max(0,norm-major),q=h*orders
     if(difference){
       if(resolved){
         // Exact derivative of the band-limited interpolant. At Nyquist
         // the measured cosine is the sole observable component.
         const j=7*(h-1)
         resolved[j+1+offset/5]+=kg*q*q*norm
         resolved[j+4+offset/5]+=kg*q*q*minor
         continue
       }
       const power=4*Math.sin(Math.PI*h/x.length)**2
       out[offset+1]+=power*norm;out[offset+3]+=power*minor
       if(q>1.00001)out[offset+4]+=power*norm
       if(out.length>5)out[offset+5]+=power*norm*q*q
       continue
     }
     out[offset]+=kg*q*(major**.8+minor**.8)
     out[offset+1]+=kg*q*q*norm
     out[offset+2]+=kg*q**1.5*(major**.75+minor**.75)
     out[offset+3]+=kg*q*q*minor
     if(q>1.00001)out[offset+4]+=kg*q*q*norm
   }
 }
 // Midpoint integration of the in-plane vector path, subtracting DC bias.
 // Normalize the three moments on a unit line sinusoid at this sample count.
 function waveform(x,y,hz){
  const n=x.length
  let meanX=0,meanY=0
  for(let i=0;i<n;i++){meanX+=x[i]/n;meanY+=y[i]/n}
  let h=0,c=0,e=0
  for(let i=0;i<n;i++){
    const j=i+1===n?0:i+1,db=Math.hypot(x[j]-x[i],y[j]-y[i])*n*hz
    const b=Math.hypot((x[j]+x[i])/2-meanX,(y[j]+y[i])/2-meanY)
    h+=b**.6*db/n;c+=db*db/n;e+=db**1.5/n
  }
  return [h,c,e]
 }
 function norm(n){
  return waveform(Float64Array.from({length:n},(_,i)=>Math.sin(tau*i/n)),new Float64Array(n),1)
 }
 function moments(frames,span,poles,timeDomain=false,diffusive=false,perOrder=false){
   if(diffusive&&!coefficients)return null
   const out=Array(diffusive?18:15).fill(0)
   const spectrum=new Map()
   for(let z=0;z<2;z++){
     const b=frames[0][z],seen=new Set(),steps=frames.length
     for(let start=0;start<b.n;start++){
       if(seen.has(start))continue
       const seq=orbit(b.n,b.step,b.j,b.anti,start)
       if(!seq||seq.length>12)throw Error('unresolved material period')
       const multiplicity=new Set(seq.map(v=>v[0])).size
       for(const [a]of seq)seen.add(a)
       const count=steps*seq.length,x=new Float64Array(count),y=new Float64Array(count)
       const orders=tau/(seq.length*span*poles/2)
       const weights=timeDomain?norm(count):null
       const bins=perOrder?new Float64Array(7*Math.floor(count/2)):null
       const samples=seq.flatMap(([k,f])=>frames.map(v=>[v[z].values,2*b.width*k,f]))
       for(let i=0;i<b.width;i++){
         for(let h=0;h<count;h++){
           const r=samples[h],idx=r[1]+2*i
           x[h]=r[0][idx]*r[2];y[h]=r[0][idx+1]*r[2]
         }
         const t=Math.floor(i/3)
         const mass=b.masses[t]*multiplicity,k=b.groups[t]*5
         if(!timeDomain)integrate(x,y,orders,mass,out,k)
         else{
           const w=waveform(x,y,orders)
           const gain=diffusive?factors(x,y):null
           if(bins){
             out[k]+=mass*w[0]/weights[0]*gain[0]
             out[k+2]+=mass*w[2]/weights[2]*gain[2]
             integrate(x,y,orders,mass*gain[1],bins,k,true,bins)
             continue
           }
           for(let h=0;h<3;h++)out[k+h]+=mass*w[h]/weights[h]*(gain?gain[h]:1)
           // Attribute the classical term by the spectral shares of the
           // first differences. Parseval gives the same total as the path.
           const bands=diffusive?[0,0,0,0,0,0]:[0,0,0,0,0]
           integrate(x,y,orders,1,bands,0,true)
           if(bands[1]>0){
             const c=mass*w[1]/weights[1]/bands[1]*(gain?gain[1]:1)
             if(diffusive)out[15+k/5]+=c*bands[5]
             out[k+3]+=c*bands[3];out[k+4]+=c*bands[4]
           }
         }
       }
       if(bins)for(let i=0;i<bins.length;i+=7){
         const q=Math.round((i/7+1)*orders*1e9)/1e9
         if(!spectrum.has(q))spectrum.set(q,[q,0,0,0,0,0,0])
         const row=spectrum.get(q)
         for(let h=1;h<=6;h++)row[h]+=bins[i+h]
       }
     }
   }
   for(const row of [...spectrum.values()].sort((a,b)=>a[0]-b[0])){
     out.push(...row)
     for(let i=0;i<3;i++){
       const k=i*5,v=row[i+1]
       out[k+1]+=v;out[k+3]+=row[i+4];out[15+i]+=v*row[0]**2
       if(row[0]>1.00001)out[k+4]+=v
     }
   }
   return out
 }
 function valid(m,first){
   if(m.length<25||m.length>18+7*128||(m.length-18)%7||m.length!==first.length)return false
   for(let j=0;j<3;j++){
     let sum=0,minor=0,high=0,second=0,last=0
     for(let i=18;i<m.length;i+=7){
       const q=m[i],v=m[i+1+j],u=m[i+4+j]
       if(q!==first[i]||q<=last||q>1000||u>v+1e-12)return false
       last=q;sum+=v;minor+=u;second+=q*q*v
       if(q>1.00001)high+=v
     }
     const close=(v,y)=>Math.abs(v-y)<1e-9*Math.max(v,1e-8)
     if(!close(sum,m[5*j+1])||!close(minor,m[5*j+3])||!close(high,m[5*j+4])||!close(second,m[15+j]))return false
   }
   return true
 }
 // Fit P/f against 1, f and sqrt(f) at four common induction levels,
 // using only tabulated material measurements. Try each positive face
 // so the three mechanisms cannot contribute negative power.
 function separation(sheet){
   return [.1,.5,1,1.5].map(b=>{
     const points=sheet.filter(row=>Math.abs(row[1]-b)<.01)
     if(points.length!==6)throw Error('incomplete loss table')
     const samples=points.map(([f,,w])=>[[1,f,Math.sqrt(f)],w/f])
     let best=Infinity,coef
     for(let mask=1;mask<8;mask++){
       const js=[0,1,2].filter(j=>mask&(1<<j)),n=js.length
       const rows=js.map(i=>js.concat(3).map(j=>samples.reduce((s,[a,y])=>s+a[i]*(j===3?y:a[j]),0)))
       for(let i=0;i<n;i++){
         const d=rows[i][i]
         for(let j=i;j<=n;j++)rows[i][j]/=d
         for(let r=0;r<n;r++)if(r!==i){
           const m=rows[r][i]
           for(let j=i;j<=n;j++)rows[r][j]-=m*rows[i][j]
         }
       }
       const v=[0,0,0]
       js.forEach((j,i)=>v[j]=rows[i][n])
       if(v.some(t=>t<0||!Number.isFinite(t)))continue
       const mse=samples.reduce((s,[a,y])=>s+(y-a.reduce((u,t,i)=>u+t*v[i],0))**2,0)
       if(mse<best){best=mse;coef=v}
     }
     return {b,values:coef.map((v,j)=>v/b**[1.6,2,1.5][j])}
   })
 }
 // This model is only valid for the matching loss sheet. Do not retain
 // fitted coefficients when the source table is absent from this build.
 const db=root.MMPMGradeDB||require('./pm-grade-db')
 const sheet=db.grades.find(q=>q.id==='sura-m350-50a')?.lossTable
 const grade=sheet?separation(sheet):null
 const coefficients=grade?.find(row=>row.b===1)?.values??null
 function factors(x,y){
   let a=0,b=0,p=0
   for(let i=0;i<x.length;i++){a+=x[i]/x.length;b+=y[i]/x.length}
   for(let i=0;i<x.length;i++)p=Math.max(p,(x[i]-a)**2+(y[i]-b)**2)
   const amp=Math.max(.1,Math.min(1.5,Math.sqrt(p)))
   const i=amp<=.5?1:amp<=1?2:3,l=grade[i-1],h=grade[i],u=(amp-l.b)/(h.b-l.b)
   return l.values.map((v,j)=>(v+u*(h.values[j]-v))/coefficients[j])
 }
 // Linear sheet diffusion for constant average induction. Apply only
 // the ratio above the highest tabulated frequency to avoid counting
 // penetration effects twice. rho = 42 micro-ohm cm, mur at 1.5 T.
 function diffusion(hz,scale=1){
   if(hz<=2500)return 1
   const f=v=>{
     const x=.0005*scale*Math.sqrt(Math.PI*v*4e-7*Math.PI*1050/4.2e-7)
     if(x<.001)return 1
     return x>40?3/x:3*(Math.sinh(x)-Math.sin(x))/(x*(Math.cosh(x)-Math.cos(x)))
   }
   return f(hz)/f(2500)
 }
 function loss(m,hz,o={},factor=1){
   if(!coefficients)return null
   const [kh,ke,kx]=coefficients,scale=(o.sheetMM??.5)/.5
   const result={hysteresis:0,classical:0,excess:0,minorClassical:0,highClassical:0}
   for(const [region,k] of [['tooth',0],['yoke',5],['rotor',10]]){
     const h=kh*hz*m[k]*factor**1.6*(k===10?(o.rotorKh??.0168)/.0168:1)
     const freq=m.length>=18&&m[k+1]>0?hz*Math.sqrt(m[15+k/5]/m[k+1]):0
     let factorHF=diffusion(freq,scale),sum=m[k+1]*factorHF,minor=m[k+3]*factorHF,high=m[k+4]*factorHF
     if(m.length>18){
       sum=minor=high=0
       for(let i=18;i<m.length;i+=7){
         const gain=diffusion(hz*m[i],scale),power=gain*m[i+1+k/5]
         sum+=power;minor+=gain*m[i+4+k/5]
         if(m[i]>1.00001)high+=power
       }
       factorHF=m[k+1]>0?sum/m[k+1]:1
     }
     const v=ke*(hz*scale*factor)**2,c=v*sum,e=kx*(hz*factor)**1.5*m[k+2]
     result.hysteresis+=h;result.classical+=c;result.excess+=e
     result.minorClassical+=v*minor;result.highClassical+=v*high
     if(m.length>=18){result[region+'Hz']=freq;result[region+'Skin']=factorHF}
     result[region]=h+c+e
   }
   result.stator=result.tooth+result.yoke
   return result
 }
 function stator(base,detail,settings,rpm){
   if(!detail||!base||!settings)return base
   if(!base.ok&&!['tableTooth','tableYoke','tableFrequency'].includes(base.errors?.[0]))return base
   const mechanical=base.ok?base.mechanical:settings.frictionTorque*Math.PI*rpm/30+settings.windageRef*(rpm/3000)**3
   if(!Number.isFinite(mechanical))return base
   return {...base,ok:true,mode:'spectral',outsideTable:!base.ok,errors:[],toothIron:detail.tooth,yokeIron:detail.yoke,iron:detail.stator,mechanical,total:detail.stator+mechanical}
 }
 const api={valid,probe,shift,orbit,integrate,waveform,norm,moments,loss,coefficients,stator,separation,diffusion}
 root.PMIPMSpectrum=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
