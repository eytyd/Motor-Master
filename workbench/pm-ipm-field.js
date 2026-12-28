// SPDX-License-Identifier: GPL-3.0-only
// Interior PM magnetostatics. No geometry conversion to surface PM or
// correction based on reference calculations. mm at input, SI in solver.
(function(root){
 'use strict'
 const waves=root.PMIPMWave||require('./pm-ipm-wave')
 const grid=root.PMIPMGrid||require('./pm-ipm-grid')
 const num=(root.PMMachineFEM||require('./pm-machine-fem')).numerics
 const mat=root.MMPMMaterials||require('./pm-materials')
 const pi=Math.PI,mu0=4e-7*pi
 const array=n=>new Float64Array(n)
 const names=['gap','magnet','copper','mouth','shoulder','tooth','yoke','back','bridge','web','shoe','barrierInner','barrierOuter']
 const fail=error=>({ok:false,error})
 const valid=v=>Number.isFinite(v)&&Math.abs(v)<=1e5
 const norm=value=>Number.isFinite(value)&&value>0
 // Quadratic A_z gives linear gradients at the three barycentric
 // integration points. Integrate Maxwell shear over the actual gap
 // triangles using the radial average of the stress (Arkkio).
 // shapeX=dN/dy and shapeY=-dN/dx, so vx,vy are already Bx,By.
 // Positive shear turns the rotor counter-clockwise. mm -> m once.
 // Virtual rotation derivative of a straight-sided quadratic air element.
 // Keep the six A values fixed. The midside velocities are the averages of
 // adjacent vertex velocities. Return coefficients of Bx²-By² and Bx*By.
 function rotation(p,q,s,R,gap,layers){
   const u=[p,q,s].map(([x,y])=>{
     const w=Math.round(layers*(R-Math.hypot(x,y))/gap)/layers
     return [-y*w,x*w]
   })
   const dx=q[0]-p[0],dy=q[1]-p[1],ex=s[0]-p[0],ey=s[1]-p[1],det=dx*ey-ex*dy
   const grad=i=>{
     const a=u[1][i]-u[0][i],b=u[2][i]-u[0][i]
     return [(ey*a-dy*b)/det,(dx*b-ex*a)/det]
   }
   const [xx,xy]=grad(0),[yx,yy]=grad(1)
   return [0.5*(yy-xx),-xy-yx]
 }
 function stress(m,Z,area,stack,gap,groups=0,g,virtual=false){
   const bins=[],zones=[],normal=[],shear=[]
   const ids=[],xx=[],yy=[],weight=[]
   for(let i=0;i<m.ne;i++){
     if(Z[i]!==0)continue
     const t=m.elements[m.reps[i]],p=m.nodes[t[0]],q=m.nodes[t[1]],s=m.nodes[t[2]]
     if(virtual){
       const [a,b]=rotation(p,q,s,g.bore/2,gap,m.gapMesh.layers)
       const w=area[i]*gap*.001/3
       normal.push(a*w);shear.push(b*w)
     }
     const x=(p[0]+q[0]+s[0])/6,y=(p[1]+q[1]+s[1])/6
     for(let j=0;j<3;j++){
       const v=m.nodes[t[j]],u=(x+v[0]/2)*.001,w=(y+v[1]/2)*.001,r=Math.hypot(u,w)
       ids.push(3*i+j);xx.push(u/r);yy.push(w/r)
       weight.push(r*area[i]/3)
       if(groups){
         const t=g.Q*Math.atan2(w,u)/(2*pi),k=Math.round(t)
         bins.push((k%groups+groups)%groups)
         const y=g.bore*Math.sin(2*pi*Math.abs(t-k)/g.Q)
         zones.push(y<g.opening?0:y<g.slotWidth?1:2)
       }
     }
   }
   const scale=stack*m.sectors/(gap*mu0)
   return (vx,vy)=>{
     let sum=0,abs=0,arkkio=0
     const slots=groups?new Array(groups).fill(0):null,zone=slots?[0,0,0]:null
     for(let k=0;k<ids.length;k++){
       const idx=ids[k],x=xx[k],y=yy[k],dx=vx[idx],dy=vy[idx]
       const br=dx*x+dy*y,bt=dy*x-dx*y
       const radial=weight[k]*br*bt,h=Math.floor(k/3)
       const contribution=virtual?normal[h]*(dx*dx-dy*dy)+shear[h]*dx*dy:radial
       arkkio+=radial
       sum+=contribution;abs+=Math.abs(contribution)
       if(slots){slots[bins[k]]+=contribution*scale;zone[zones[k]]+=contribution*scale}
     }
     return {stressTorque:sum*scale,...(virtual?{gapTorque:sum*scale,arkkioTorque:arkkio*scale}:{}),absoluteShear:abs*scale,...(slots?{slots,zone}:{})}
   }
 }
 function waveform(values){
   const n=values.length,mean=values.reduce((t,u)=>t+u,0)/n
   if(n<2)return {mean,min:null,max:null,peakToPeak:null,ripple:null,halfStep:null}
   const min=Math.min(...values),max=Math.max(...values)
   const even=values.reduce((s,v,i)=>s+(i%2?-v:v),0)/n
   return {mean,min,max,peakToPeak:max-min,ripple:Math.abs(mean)>1e-7?100*(max-min)/Math.abs(mean):null,
     halfStep:Math.abs(even)}
 }
 // Degree-five symmetric integration over the iron only. P2 gradients
 // are affine, so interpolation from the three original points is exact.
 function ironRule(media,shapeX,shapeY){
   const n=media.reduce((s,z)=>s+(z>=4?1:0),0)
   const x=array(n*42),y=array(n*42),start=new Int32Array(media.length)
   const q=[1/3,...Array(3).fill(.059715871789770),...Array(3).fill(.797426985353087)]
   const weights=[.225,...Array(3).fill(.132394152788506),...Array(3).fill(.125939180544827)]
   let h=0
   for(let i=0;i<media.length;i++){
     if(media[i]<4)continue
     start[i]=h
     for(let r=0;r<7;r++,h++)for(let k=0;k<3;k++){
       const lambda=r===0?1/3:k===(r-1)%3?q[r]:(1-q[r])/2
       const c=2*lambda-1/3
       for(let l=0;l<6;l++){
         const s=i*18+k*6+l
         x[h*6+l]+=c*shapeX[s]
         y[h*6+l]+=c*shapeY[s]
       }
     }
   }
   return {x,y,start,weights}
 }
 function setup(input,angle){
   const {x,a,level=1,stackingFactor:fill=.97,linearMuR}=input||{},g=a?.g
   if(!x||!g||g.structure!==x.structure||!['vee','flat'].includes(g.structure)||g.rotor!=='inner'||
      ![1,2,3].includes(level)||!valid(angle)||!(fill>0&&fill<=1)||linearMuR!=null&&!norm(linearMuR))return fail('options')
   const muR=x.material?.muR??1.05,br=x.br,end=a.inductances?.end
   if(!norm(muR)||!Number.isFinite(br)||br<0||br>2||!Number.isFinite(end)||end<0)return fail('material')
   const mode=input.steelMode??'linear'
   const data=x.material?.bh??mat.example.bh
   const steel=mode==='linear'?{ok:true,bh:data,measured:data?.at?.(-1)}:
     (root.PMIPMSteel||require('./pm-ipm-steel')).prepare(data,mode)
   if(!steel.ok)return fail(steel.error)
   const bh=num.steel(steel.bh,fill,'constantJ')
   if(!bh)return fail('material')
   const measuredLimit=fill*steel.measured[0]+(1-fill)*mu0*steel.measured[1]
   const raw=grid.assemble(g,a,angle,level,null,input.full,input.resolveGap===true,input.poleStudy===true,input.virtualGap===true,input.sliding===true,input.punch,input.graded===true)
   if(!raw.ok)return raw
   const m=grid.discretize(raw,g)
   if(!m.ok)return m
   const {n,ne,amp,slotArea,nodes,elements,display,reps,U,orientation,w,sectors}=m
   const Z=new Uint8Array(ne),area=array(ne),shapeX=array(18*ne),shapeY=array(18*ne)
   const local=input.layers?(root.PMIPMLocal||require('./pm-ipm-local')).patches(m,g,a,x.liner??0,input.divider??.15,!!input.sideBySide):null
   if(input.layers&&!local)return fail('winding')
   const pm=array(n+1),dLoad=array(n+1),qLoad=array(n+1),p=g.poles/2
   const c=Math.cos(p*angle),s=Math.sin(p*angle)
   const X=array(3),Y=array(3)
   for(let i=0;i<ne;i++){
     const [h,k,l,z,mx,my,slot]=elements[reps[i]]
     const x=nodes[h],y=nodes[k],v=nodes[l],a=i*6
     const dx=(y[0]-x[0])*.001,dy=(y[1]-x[1])*.001,ex=(v[0]-x[0])*.001,ey=(v[1]-x[1])*.001
     const det=dx*ey-ex*dy
     Z[i]=z;area[i]=det/2
     X[1]=-ex/det;X[2]=dx/det;X[0]=-X[1]-X[2]
     Y[1]=-ey/det;Y[2]=dy/det;Y[0]=-Y[1]-Y[2]
     for(let r=0;r<3;r++)for(let j=0;j<3;j++){
       const k=(j+1)%3,f=j===r?8/3:2/3,b=k===r?8/3:2/3,t=i*18+r*6+j
       shapeX[t]=(f-1)*X[j];shapeY[t]=(f-1)*Y[j]
       shapeX[t+3]=b*X[j]+f*X[k];shapeY[t+3]=b*Y[j]+f*Y[k]
     }
     if(z===1){
       for(let j=0;j<6;j++){
         const k=i*18+j
         const bx=shapeX[k]+shapeX[k+6]+shapeX[k+12],by=shapeY[k]+shapeY[k+6]+shapeY[k+12]
         pm[U[a+j]]+=(orientation?orientation[a+j]:1)*area[i]*br*(bx*mx+by*my)/(3*muR)
       }
     }
     if(z===2&&!local){
       const d=w.d[slot],q=w.q[slot],f=-mu0*amp*area[i]/(3*slotArea[slot])
       for(let j=a+3;j<a+6;j++){
         const t=orientation?orientation[j]:1
         dLoad[U[j]]+=t*f*(d*c+q*s);qLoad[U[j]]+=t*f*(q*c-d*s)
       }
     }
   }
   if(local)local.excite(dLoad,qLoad,c,s)
   const band=m.strip?(root.PMIPMBand||require('./pm-ipm-band')):null
   if(input.annular&&(!band||!input.graded))return fail('options')
   const geom=band?.geometry(m,Z,area,shapeX,shapeY,input.localIron!==false,!!input.annular)
   if(band&&!geom)return fail('jacobian')
   const symbolic=num.sparse(m.strip?.graph||U,n)
   if(!symbolic)return fail('size')
   const trace=input.harmonics===false?null:waves.build(m,g)
   const groups=input.slotTorque||input.coupled?g.Q/sectors:0
   const localStrip=band?.operator(m,symbolic,g,groups)
   const strip=input.annular?(root.PMIPMAnnular||require('./pm-ipm-annular')).operator(m,symbolic,g,groups,localStrip):localStrip
   if(input.annular)Object.assign(m.gapMesh,{annular:true,orders:strip.orders,repeat:strip.repeat,localPoints:28})
   const integrate=strip?((vx,vy,az)=>strip.stress(az)):stress(m,Z,area,g.stack,g.gap,input.slotTorque||input.coupled?g.Q/sectors:0,g,input.virtualGap===true)
   // Keep geometric region IDs in the map. Use the air constitutive law
   // for both barriers in the shared numerical solver.
   const media=Z.map(z=>z===11||z===12?0:z)
   const config={n,ne,U,orientation,Z:media,area,dLoad,qLoad,muR,fill,bh,linearMuR,shapeX,shapeY,
     tolerance:1e-8,maxIterations:65,symbolic,band:strip,integration:geom||(input.ironRule7===true||input.coupled?ironRule(media,shapeX,shapeY):null)}
   const length=g.stack*.001,scale=length*sectors*2/(3*mu0)
   function flux(load,A){
     let t=0
     for(let i=0;i<n;i++)t+=load[i]*A[i]
     return t*scale
   }
   // The open solution already contains the magnet-biased tangent matrix.
   // Extrapolate its incremental field to the requested current without
   // changing permeability. Integrate the same stress functional twice.
   let bias
   function frozen(id,iq){
     if(strip)return strip.stress(bias.Az.map((v,i)=>v+id*bias.dz[i]+iq*bias.qz[i]))
     const xx=bias.vx.slice(),yy=bias.vy.slice()
     for(let i=0;i<ne;i++){
       if(Z[i]!==0)continue
       for(let j=0;j<6;j++){
         const t=i*6+j,h=U[t]
         const b=(orientation?orientation[t]:1)*(id*bias.dz[h]+iq*bias.qz[h])
         for(let r=i*3;r<i*3+3;r++){
           xx[r]+=shapeX[6*r+j]*b;yy[r]+=shapeY[6*r+j]*b
         }
       }
     }
     return integrate(xx,yy)
   }
   const spectrum=input.spectral?(root.PMIPMSpectrum||require('./pm-ipm-spectrum')).probe(m,g,Z,area,fill):null
   if(input.spectral&&!spectrum)return fail('symmetry')
   const probe=input.rotorProbe?(root.PMIPMRotorLoss||require('./pm-ipm-rotor-loss')).probe(m,g,Z,area):null
   let warm
   function state(id,iq,detail=false,map=false){
     if(!valid(id)||!valid(iq))return fail('current')
     const run=initial=>num.nonlinear({...config,id,iq,rhs:pm.slice(),initial})
     let b=run(warm)
     if(warm&&!b.ok)b=run()
     if(!b.ok)return b
     const {Az,dz,qz,vx,vy,residual,iterations}=b
     warm=Az
     const psiD=flux(dLoad,Az)+end*id,psiQ=flux(qLoad,Az)+end*iq
     const Ldd=flux(dLoad,dz)+end,Lqq=flux(qLoad,qz)+end,Ldq=flux(dLoad,qz),Lqd=flux(qLoad,dz)
     if(![psiD,psiQ,Ldd,Lqq,Ldq,Lqd].every(Number.isFinite)||!(Ldd*Lqq>Ldq*Lqd))return fail('numeric')
     const result={ok:true,id,iq,angle,psiD,psiQ,Ldd,Lqq,Ldq,Lqd,torque:1.5*p*(psiD*iq-psiQ*id),iterations,residual}
     result.coenergy=-b.energy*length*sectors/mu0
     Object.assign(result,integrate(vx,vy,Az))
     if(spectrum)result.spectralTrace=spectrum(vx,vy)
     if(probe)result.rotorTrace=probe(Az,vx,vy)
     if(input.coupled){
       if(id===0&&iq===0)bias={vx,vy,dz,qz,Az}
       if(bias){
         const z=frozen(id,iq)
         result.frozenTorque=z.stressTorque
         result.frozenZone=z.zone
         result.saturationTorque=result.stressTorque-z.stressTorque
       }
     }
     if(!Number.isFinite(result.stressTorque))return fail('numeric')
     const val=i=>m.sign[i]*Az[m.master[i]]
     if(trace){
       const t=trace(val)
       result.harmonicTorque=t.torque
       if(detail)result.gapModes=t
     }
     if(local&&input.localProbe)result.copperField=local.field(vx,vy)
     if(!detail)return result
     const regions=Object.fromEntries(names.map(k=>[k,{area:0,peakT:0,meanT:0,meanSquareT:0,beyondArea:0,saturatedArea:0}]))
     let pmArea=0,sumB=0,neg=0,minB=Infinity
     let beyond=0,rawBeyond=0,iron=0,peakT=0
     for(let i=0;i<ne;i++){
       const z=regions[names[Z[i]]]
       for(let j=3*i;j<3*i+3;j++){
         const aa=sectors*(geom?geom.three[j]:area[i]/3)
         const B=Math.hypot(vx[j],vy[j])
         if(m.punch&&Z[i]>=4&&Z[i]<=10){
           const sec=b.nu[j],diff=sec+B*B*b.extra[j]
           z.meanNu=(z.meanNu||0)+aa*sec
           z.meanNuD=(z.meanNuD||0)+aa*diff
           z.minMuD=Math.min(z.minMuD??Infinity,1/diff)
         }
         if(input.poleStudy&&Z[i]===1){
           const e=elements[reps[i]],v=vx[j]*e[4]+vy[j]*e[5]
           pmArea+=aa;sumB+=aa*v;minB=Math.min(minB,v)
           if(v<0)neg+=aa
         }
         z.area+=aa;z.peakT=Math.max(z.peakT,B);z.meanT+=aa*B;z.meanSquareT+=aa*B*B
         if(Z[i]>=4&&Z[i]<=10){
           peakT=Math.max(peakT,B);iron+=aa
           if(B>1.8)z.saturatedArea+=aa
           const edge=geom?.edgeProbe?.[j]??0
           if(linearMuR==null&&B>measuredLimit+edge*mu0*steel.measured[1])rawBeyond+=aa
           if(linearMuR==null&&B>bh.limit+edge*bh.H[bh.H.length-1]){z.beyondArea+=aa;beyond+=aa}
         }
       }
     }
     for(const z of Object.values(regions))if(z.area){z.meanT/=z.area;z.meanSquareT/=z.area}
     if(m.punch)for(const z of Object.values(regions))if(z.area&&z.meanNu){
       z.effectiveMu=z.area/z.meanNu
       z.differentialMu=z.area/z.meanNuD
       delete z.meanNu;delete z.meanNuD
     }
     const leakage={bridge:0,web:0,bar:0,...(m.cuts[0].bar2?{bar2:0}:{})}
     for(const cut of m.cuts)for(const name of Object.keys(leakage)){
       if(!cut[name])continue
       const [a,b]=cut[name]
       leakage[name]+=length*Math.abs(val(a)-val(b))/g.poles
     }
     Object.assign(result,{steelMode:mode,measuredLimit,curveLimit:bh.limit,highFieldFraction:rawBeyond/iron,regions,leakage,extrapolatedFraction:beyond/iron,peakT})
     if(input.poleStudy&&pmArea>0){
       const bar=leakage.bar+(leakage.bar2||0)
       // The tangent matrix is reciprocal. Project the d/q tangent solutions
       // onto the PM source to differentiate the phase linkage with respect to Br.
       result.pole={meanB:sumB/pmArea,minB,minH:(minB-br)/(mu0*muR),negativeArea:neg/pmArea,
         dPsiD:br>0?flux(pm,dz)/br:null,dPsiQ:br>0?flux(pm,qz)/br:null,
         bridgeRatio:bar>1e-12?(leakage.bridge+leakage.web)/bar:null,
         bridgeMean:regions.bridge.meanT,bridgePeak:regions.bridge.peakT,webPeak:regions.web.peakT}
     }
     if(map)result.map=displayMap(m,val,vx,vy,br)
     return result
   }
   return {ok:true,state,angle,level,span:m.span,end,nodes:m.nodes.length,elements:elements.length,
     meshInfo:{...(m.punch?{punch:m.punch,edgeArea:geom.edgeArea,slotAreaMM2:m.slotArea[0]*1e6}:{}),...(geom?{minJacobianRatio:geom.minJ,curved:geom.curved,refined:geom.refined}:{}),...(local?{windowArea:local.area,layerGroups:local.groups}:{}),ironPoints:config.integration?7:3,gapMesh:m.gapMesh,order:2,sectors,unknowns:n,minQuality:m.minQuality,nonzeros:symbolic.nnz,anti:m.anti}}
 }
 function displayMap(m,val,vx,vy,br){
   const {nodes,elements,display,reps,copies,master,cuts,rotor}=m
   const xy=array(nodes.length*2),az=array(nodes.length),n=elements.length
   const ntri=4*n+(m.strip?2*m.strip.os.length:0)
   const b=array(ntri),region=new Uint8Array(ntri),tri=new Uint32Array(ntri*3)
   // The rotor mesh repeats one half-pole per cut. A flat bar spans
   // both halves. Use the actual source directions, including rotation.
   const halfSize=rotor.elements.length/cuts.length,vee=!!cuts[0].web
   const count=vee?cuts.length:cuts.length/2
   const bars=Array.from({length:count*(cuts[0].bar2?2:1)},()=>({x:0,y:0,mx:0,my:0,area:0}))
   for(let i=0;i<nodes.length;i++){
     xy.set(nodes[i],i*2);az[i]=val(i)
   }
   for(let i=0;i<n;i++){
     const [A,B,C,D,E,F]=display.subarray(i*6,i*6+6)
     const t=copies[i],o=3*t,k=4*i,r=6*reps[t]
     tri.set([A,D,F,D,B,E,F,E,C,D,E,F],k*3)
     region.fill(elements[i][3],k,k+4)
     if(br>0&&elements[i][3]===1){
       const half=Math.floor(i/halfSize),bar=bars[(vee?half:cuts[half].pole)+count*(rotor.layers?.[i]||0)]
       const [x,y]=nodes[A],[u,v]=nodes[B],[w,z]=nodes[C],area=(u-x)*(z-y)-(v-y)*(w-x)
       bar.x+=(x+u+w)*area/3;bar.y+=(y+v+z)*area/3
       bar.mx+=elements[i][4]*area;bar.my+=elements[i][5]*area;bar.area+=area
     }
     for(let j=0;j<3;j++){
       // Match by the opposite edge midpoint. Two Dirichlet vertices
       // can have the same fixed DOF on the shaft or stator perimeter.
       const v=master[display[6*i+3+(j+1)%3]],h=o+(v===master[display[r+4]]?0:v===master[display[r+5]]?1:2)
       b[k+j]=Math.hypot(vx[h],vy[h])
     }
     b[k+3]=Math.hypot(vx[o]+vx[o+1]+vx[o+2],vy[o]+vy[o+1]+vy[o+2])/3
   }
   // Join the two traces for display only. These facets do not enter
   // the energy, stress integration, or moving-band stiffness.
   if(m.strip){
     const {ir,os,dt}=m.strip,nodesPerRing=os.length
     const offset=Math.round(m.band.angle/dt)
     let cursor=n*4
     function triangle(i,j,k){
       const [x,y]=nodes[i],a=nodes[j][0]-x,c=nodes[j][1]-y
       const d=nodes[k][0]-x,e=nodes[k][1]-y
       const u=az[j]-az[i],v=az[k]-az[i],det=a*e-c*d
       tri.set([i,j,k],3*cursor)
       b[cursor++]=1000*Math.hypot(e*u-c*v,a*v-d*u)/Math.abs(det)
     }
     for(let i=0;i<nodesPerRing;i++){
       const j=((i-offset)%nodesPerRing+nodesPerRing)%nodesPerRing
       const p=ir[j],q=ir[(j+1)%nodesPerRing],r=os[i],s=os[(i+1)%nodesPerRing]
       triangle(p,r,q);triangle(q,r,s)
     }
   }
   const magnets=bars.filter(t=>t.area>0).map(({x,y,mx,my,area})=>[x/area,y/area,mx/area,my/area])
   return {xy,az,b,region,tri,magnets}
 }
 const metrics=['psiD','psiQ','psiD0','torque','stressTorque','harmonicTorque','cogging','openD','openQ','Ld','Lq','Ldd','Lqq','Ldq','Lqd']
 function batch(input,points,progress=()=>{}){
   const {samples=1,angle=0,level=1,stackingFactor=.97}=input||{}
   if(![1,4,8,12,16,24,48,96].includes(samples)||!valid(angle)||!Array.isArray(points)||!points.length||points.length>128||
     !points.every(p=>valid(p?.id)&&valid(p?.iq)))return fail('options')
   if(!input?.a?.g)return fail('options')
   const origin=waves.origin(input.a.g,input.a,input.origin)
   if(!origin)return fail('options')
   let span=0
   const results=points.map(({id,iq})=>({ok:true,id,iq,level,angle:angle+origin.mechanical,start:angle,origin,samples,stackingFactor,rows:[]}))
   for(let j=0;j<samples;j++){
     const theta=angle+origin.mechanical+span*j/samples
     progress({phase:'angle',i:j+1,n:samples})
     const m=setup(input,theta)
     if(!m.ok)return m
     span=m.span
     const open=m.state(0,0,!!input.poleStudy&&!j)
     if(!open.ok)return open
     for(const [i,{id,iq}] of points.entries()){
       const detail=!j,map=detail&&input.map!==false&&i===0
       const ref=iq===0?open:m.state(0,iq)
       if(!ref.ok)return ref
       const b=id===0&&!detail?ref:m.state(id,iq,detail,map)
       if(!b.ok)return b
       const {regions,leakage,extrapolatedFraction,peakT,map:chart,...other}=b
       const row={...other,...(open.zone?{openZone:open.zone}:{}),cogging:open.stressTorque,...(input.virtualGap?{openArkkio:open.arkkioTorque}:{}),psiD0:ref.psiD,openD:open.psiD,openQ:open.psiQ,
        Ld:Math.abs(id)>1e-7?(b.psiD-ref.psiD)/id:null,Lq:Math.abs(iq)>1e-7?b.psiQ/iq:null,
        residual:Math.max(open.residual,b.residual,ref.residual)}
       const r=results[i]
       if(detail)Object.assign(r,{span,end:m.end,nodes:m.nodes,elements:m.elements,meshInfo:m.meshInfo,
         pole:b.pole,openPole:open.pole,regions,leakage,extrapolatedFraction,peakT,steelMode:b.steelMode,highFieldFraction:b.highFieldFraction,measuredLimit:b.measuredLimit,curveLimit:b.curveLimit,...(chart?{map:chart}:{})})
       r.rows.push(row)
     }
   }
   for(const r of results){
     r.residual=Math.max(...r.rows.map(p=>p.residual));r.iterations=Math.max(...r.rows.map(p=>p.iterations))
     for(const key of metrics)r[key]=r.rows.every(v=>Number.isFinite(v[key]))?r.rows.reduce((s,v)=>s+v[key],0)/samples:null
     r.stress=waveform(r.rows.map(p=>p.stressTorque))
     if(input.virtualGap)Object.assign(r,{torqueMethod:'gapVW',arkkio:waveform(r.rows.map(p=>p.arkkioTorque)),arkkioOpen:waveform(r.rows.map(p=>p.openArkkio))})
     r.harmonic=r.harmonicTorque==null?null:waveform(r.rows.map(p=>p.harmonicTorque))
     const vw=waves.virtualWork(r.rows,r.span)
     if(vw){
       r.rows.forEach((p,i)=>p.virtualTorque=vw[i])
       r.virtual=waveform(vw)
       if(!r.id&&!r.iq)r.virtual.ripple=null
       r.virtualTorque=r.virtual.mean
     }
     r.torqueOrders=waves.spectrum(r.rows.map(p=>p.stressTorque),4*pi/(r.span*input.a.g.poles))
     const cog=root.PMIPMCog||(typeof require!=='undefined'?require('./pm-ipm-cog'):null)
     if(cog)r.split=cog.components(r.rows,input.a.g,r.span)
     r.coggingStats=waveform(r.rows.map(p=>p.cogging))
     if(r.id===0&&r.iq===0){r.stress.ripple=null;if(r.harmonic)r.harmonic.ripple=null}
     r.coggingStats.ripple=null
   }
   if(input.compare&&level>1){
     const coarse=batch({...input,level:level-1,compare:false,map:false},points,progress)
     if(!coarse.ok)return coarse
     results.forEach((v,i)=>v.compare=coarse.results[i])
   }
   return {ok:true,results}
 }
 function solve(input,progress){
   const r=batch(input,[{id:input?.id,iq:input?.iq}],progress)
   return r.ok?r.results[0]:r
 }
 const api={batch,solve,setup,stress,rotation,waveform,ironRule}
 root.PMIPMField=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
