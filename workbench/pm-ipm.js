// SPDX-License-Identifier: GPL-3.0-only
// Flat or single/double-V interior permanent magnets, steady balanced Y excitation.
// Geometry in mm, dq currents and flux linkages are phase peaks in SI.
// The two refinements (arbitrary current, target torque) use the same field.
(function(root){
 'use strict'
 const section=root.MMSection||require('./pm-section.js')
 const materials=root.MMPMMaterials||require('./pm-materials.js')
 const inductors=root.MMPMInductance||require('./pm-inductance.js')
 const lossesAPI=root.MMPMLosses||require('./pm-losses.js')
 const pi=Math.PI,mu0=4e-7*pi,pack=.95,scale=Math.sqrt(1.5)
 const positive=v=>Number.isFinite(v)&&v>0
 const diagnostics={
   geometry:'内埋转子、定子或磁钢尺寸无效。',
   material:'内埋磁路需要有效的剩磁、回复磁导率与铁心曲线。',
   range:'内埋主磁路超出铁心 B-H 曲线范围。',
   balance:'内埋磁路平衡未收敛。',
   winding:'内埋绕组、匝长或相电阻无效。',
   point:'请核对内埋电机的转速、电流及母线参数。',
   torque:'内埋电机在允许的磁密范围内未达到所需转矩。',
   loss:'分项损耗计算所需的尺寸或磁密无效。',
   tableFrequency:'基波频率超出铁损表范围',tableTooth:'齿部磁密超出铁损表范围',tableYoke:'定子轭磁密超出铁损表范围'
 }
 const fail=error=>({ok:false,error,message:diagnostics[error]})
 // Block transformations preserve monotonicity. Store a polyline as
 // (abscissa, ordinate, right slope) for repeated forward and inverse reads.
 function line(rows){
   const points=[]
   for(const [x,y] of rows){
     const last=points.at(-1)
     if(last){
       if(x===last[0])continue
       last[2]=(y-last[1])/(x-last[0])
     }
     points.push([x,y,0])
   }
   points.at(-1)[2]=points.at(-2)[2]
   return points
 }
 function interval(rows,x){
   let i=0,j=rows.length
   while(j-i>1){
     const k=(i+j)>>1
     if(x<rows[k][0])j=k
     else i=k
   }
   return rows[i]
 }
 function at(rows,x){
   const p=interval(rows,x)
   return p[1]+p[2]*(x-p[0])
 }
 // Solve a*y(x)+b*x=f. All transformed segments must be increasing.
 function inverse(rows,f,a,b){
   let i=0,j=rows.length
   while(j-i>1){
     const k=(i+j)>>1
     if(f<a*rows[k][1]+b*rows[k][0])j=k
     else i=k
   }
   const p=rows[i]
   return p[0]+(f-a*p[1]-b*p[0])/(a*p[2]+b)
 }
 function path(steel,segments){
   const end=steel.at(-1)[0]/Math.max(...segments.map(([k])=>k))
   const knots=[end]
   for(const [k] of segments)for(const [B] of steel)if(B/k<end)knots.push(B/k)
   knots.sort((a,b)=>a-b)
   return line(knots.map(B=>[B,segments.reduce((s,[k,l])=>s+l*at(steel,k*B),0)]))
 }
 function tooth(g,tau){
   const width=g.slotWidth,bottom=g.slotShape==='trap'?g.slotBottom:width
   const h=g.slotDepth-.8
   const segments=[]
   for(let j=0;j<4;j++){
     const z=h*(j+.5)/4,r=g.bore/2+.8+z
     const w=g.slotShape==='u'&&h-z<width/2?2*Math.sqrt((h-z)*(width-h+z)):width+(bottom-width)*z/h
     const net=2*r*Math.sin(pi/g.Q)-w*Math.cos(pi/g.Q)
     segments.push([tau/(net*pack),h*.00025])
   }
   return segments
 }
 // D,Q are spatial fundamental peak flux densities at the mean gap.
 // The cap MMF U is common over the projected span. Magnet, bridges and
 // the unresolved part of the rectangular cap wave close in parallel.
 function state(c,d,q){
   const B=Math.sqrt(d*d+q*q),slope=interval(c.stator,B)[2]
   const h=B>0?at(c.stator,B)/B:slope
   const rd=at(c.direct,d),rq=Math.sign(q)*at(c.quad,Math.abs(q))
   const fd=rd+h*d,fq=rq+h*q
   const bridgeFlux=c.source-c.capMean*d
   const u=Math.sign(bridgeFlux)*at(c.potential,Math.abs(bridgeFlux))
   const bridgeB=(bridgeFlux-c.parallel*u)/c.bridgeWidth
   const magnetB=c.br-u*mu0*c.muR/c.thickness
   const through=c.width*magnetB
   const leakFraction=through>0?Math.abs(bridgeB*c.bridgeWidth/through):null
   const toothB=B*c.kt,statorB=B*c.ks,rotorB=Math.abs(d)*c.kr
   const neckB=Math.abs(q)*c.kq,capB=Math.abs(q)*c.kc
   const yokeB=Math.max(statorB,rotorB)
   if(Math.max(toothB,statorB,rotorB,neckB,capB)>c.bMax*(1+1e-10))return fail('range')
   if(![B,h,fd,fq,bridgeB,magnetB].every(Number.isFinite))return fail('balance')
   return {ok:true,Bg:B,Bd:d,Bq:q,fd,fq,h,slope,u,bridgeB,webB:c.vee?bridgeB:0,magnetB,
     leakFraction,toothB,statorB,rotorB,neckB,capB,yokeB}
 }
 // Invert the common stator drop h(B)B with a safeguarded Newton step.
 // Trial segments outside the tabulated range only locate a bracket.
 // The final main circuit is rejected outside the supplied domain.
 function field(c,fd,fq){
   let lo=0,hi=Infinity,h=c.stator[0][2]
   for(let n=0;n<48;n++){
     const d=inverse(c.direct,fd,1,h)
     const q=Math.sign(fq)*inverse(c.quad,Math.abs(fq),1,h)
     const B=Math.sqrt(d*d+q*q)
     const s=interval(c.stator,B)
     const residual=h*B-(s[1]+s[2]*(B-s[0]))
     if(Math.abs(residual)<1e-9){
       const m=state(c,d,q)
       return m.ok&&Math.max(Math.abs(m.fd-fd),Math.abs(m.fq-fq))>1e-6?fail('balance'):m
     }
     if(residual<0)lo=h
     else hi=h
     const Bd=d*d/(interval(c.direct,d)[2]+h)
     const Bq=q*q/(interval(c.quad,Math.abs(q))[2]+h)
     const next=h-residual/(B-(h-s[2])*(Bd+Bq)/B)
     h=next>lo&&next<hi?next:Number.isFinite(hi)?(lo+hi)/2:2*lo+1
   }
   return fail('balance')
 }
 // Never keep a computed circuit after an edit to the magnetic geometry,
 // corrected Br or steel. Stack, turns and resistance are applied later.
 const origins=new WeakMap()
 const shapeFields=['structure','rotor','bore','gap','od','shaft','hollow','magnet','Q','poles',
    'slotWidth','slotDepth','slotBottom','slotShape','opening','wedge','arc','bridge','web','vAngle',
    'barrierInner','barrierOuter','barrierShift','barrierAngle','barrierRadius','layerGap']
 function matches(c,x,g){
   const source=origins.get(c)
   if(!source||c.br!==x.br||c.muR!==(x.material?.muR??1.05))return false
   for(const k of shapeFields)if(source.g[k]!==g[k])return false
   const bh=x.material?.bh??materials.example.bh
   if(source.steel.length!==bh.length)return false
   for(let i=0;i<bh.length;i++)if(source.steel[i][0]!==bh[i]?.[0]||source.steel[i][1]!==bh[i]?.[1])return false
   return true
 }
 function geometry({x,g}={}){
   if(!x||!['flat','vee'].includes(g?.structure)||g.rotor!=='inner'||!positive(g.opening)||g.Q%3)return fail('geometry')
   const limits=section.slotLimits(g),insert=section.inserts(g)
   if(limits.error||typeof insert==='string')return fail('geometry')
   const bh=x.material?.bh??materials.example.bh,br=x.br,muR=x.material?.muR??1.05
   if(!positive(br)||!positive(muR)||!Array.isArray(bh)||bh.length<2||
      bh.some((p,i)=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||
        (i?p[0]<=bh[i-1][0]||p[1]<=bh[i-1][1]:p[0]!==0||p[1]!==0)))return fail('material')
   const steel=line(bh),bMax=steel.at(-1)[0],vee=g.structure==='vee'
   // Steel dimensions follow the pocket. The PM and the two air ends
   // carry flux in parallel across its thickness. Position effects at
   // constant magnet area are resolved in FEM only.
   const [A,C,B,E]=insert.slot,p=g.poles/2,r=(g.bore-g.gap)/2,wave=r/p
   const barWidth=Math.hypot(C[0]-A[0],C[1]-A[1])-insert.inner-insert.outer
   let airWidth=vee?2*insert.airLength:0,width=barWidth*(vee?2:1),barWidth2=0
   const second=insert.second,thickness=.001*g.magnet*(second?2:1)
   if(second){
     // Two PM/air sheets in series, conserving MMF and through flux.
     // Each sheet has a parallel air shunt. Use reciprocal permeance
     // weights to reduce them to a sheet of twice the thickness.
     const [a,b]=second.bar
     barWidth2=Math.hypot(b[0]-a[0],b[1]-a[1])
     const w2=2*barWidth2,a2=2*second.airLength
     const p1=muR*width+airWidth,p2=muR*w2+a2
     width=(width*p2+w2*p1)/(p1+p2)
     airWidth=(airWidth*p2+a2*p1)/(p1+p2)
   }
   const bridge=insert.shaped?insert.minBridge:g.bridge??1.2
   const post=insert.shaped?insert.minWeb:g.web??1.2
   const bridgeWidth=(2*bridge+(vee?post:0))*pack
   const beta=p*Math.atan2(B[0]+C[0],B[1]+C[1]),K=4*Math.sin(beta)/pi
   const mean=Math.sin(beta)/beta,cap=2*wave*beta
   const tau=pi*g.bore/g.Q,z=g.opening/(2*g.gap)
   const carter=1/(1-4*g.gap/(pi*tau)*(z*Math.atan(z)-.5*Math.log1p(z*z)))
   const R=carter*g.gap*.001/mu0
   const source=width*br,capMean=cap*mean
   const parallel=mu0*muR*width/thickness+mu0*airWidth/thickness+cap*(1-K*mean)/R
   if(![R,width,wave,beta,cap,parallel,bridgeWidth].every(positive))return fail('geometry')
   const potential=line(steel.map(([b,H])=>[bridgeWidth*b+parallel*thickness*H,thickness*H]))
   // Only the bridge branch has a separate, finite polarization law at
   // high field. Above the last sample J is held constant, dB/dH = mu0.
   potential.at(-1)[2]=1/(bridgeWidth*mu0/thickness+parallel)
   const yoke=limits.usefulY
   const ks=wave/(pack*yoke),kt=2*pi*r/(pack*g.Q*limits.tooth)
   const [low,tip]=second?.slot??insert.slot
   const inner=(tip[1]+low[1])/2-g.shaft/2
   const throat=2*Math.hypot(...tip)*Math.sin((1-g.arc)*pi/g.poles)
   const crown=g.bore/2-g.gap-E[1]
   if(![inner,throat,crown].every(positive))return fail('geometry')
   const kr=wave/(pack*inner),kq=2*wave*Math.cos(beta)/(pack*throat)
   const kc=wave*(1-Math.cos(beta))/(pack*crown)
   const stator=path(steel,[...tooth(g,2*pi*r/g.Q),[ks,(g.od-yoke)*pi*.0005/g.poles]])
   const back=path(steel,[[kr,(g.shaft+inner)*pi*.0005/g.poles]])
   const qPaths=path(steel,[[kq,(g.magnet+bridge+(second?g.layerGap+g.magnet:0))*.001*Math.cos(beta)],[kc,cap*.0005*(1-Math.cos(beta))]])
   const quad=line(qPaths.map(([b,F])=>[b,R*b+F]))
   const dMax=back.at(-1)[0],knots=[]
   for(const sign of [-1,1]){
     for(const [b] of back)knots.push(sign*b)
     for(const [y] of potential){
       const d=(source-sign*y)/capMean
       if(Math.abs(d)<dMax)knots.push(d)
     }
   }
   knots.sort((a,b)=>a-b)
   const direct=line(knots.map(b=>{
     const y=source-capMean*b,u=Math.sign(y)*at(potential,Math.abs(y))
     return [b,R*b+Math.sign(b)*at(back,Math.abs(b))-K*u]
   }))
   const c={ok:true,ipm:true,vee,barWidth,...(second?{barWidth2}:{}),width,thickness,bridgeWidth,beta,carter,R,
      source,cap,capMean,parallel,kt,ks,kr,kq,kc,bMax,br,muR,p,wave,stator,quad,direct,potential}
   const m=field(c,0,0)
   if(!m.ok||!positive(m.Bd))return m.ok?fail('balance'):m
   const result={...c,...m,B1:m.Bd,fluxPerMM:2*wave*m.Bd*1e-6}
   origins.set(result,{g:{...g},steel})
   return result
 }
 // The buried magnet is behind an iron face, so use the solid-iron
 // surface limit of the annular harmonic solution for leakage only.
 // Never include that annulus's fundamental, PM flux or torque.
 const leakageCache=new WeakMap()
 function prepare(x,a,rpm,bus){
   if(!x||!a||!(rpm>=0&&Number.isFinite(rpm))||!positive(bus)||!positive(x.util)||x.util>100)return fail('point')
   const {g,kw,series,mlt,pitch,resistance}=a
   if(!positive(g?.stack)||!positive(series)||!positive(kw)||!(resistance>=0&&Number.isFinite(resistance)))return fail('winding')
   if(a.control!=null&&a.control!=='foc')return fail('point')
   const c=matches(a.circuit,x,g)?a.circuit:geometry({x,g})
   if(!c.ok)return c
   const key=[kw,series,mlt,pitch,g.stack].join('/')
   let cache=leakageCache.get(c)
   if(!cache)leakageCache.set(c,cache=new Map())
   let l=cache.get(key)
   if(!l){
     const skin={...g,structure:'spm',magnet:1e-8}
     l=inductors.solve({g:skin,model:'spectral',endModel:'ipm',kw,series,mlt,pitch,muR:1,carter:c.carter,
       bh:x.material?.bh??materials.example.bh,Bg:c.Bg})
     if(!l.ok)return fail('winding')
     if(cache.size>=64)cache.clear()
     cache.set(key,l)
   }
   const leakage=l.slot+l.end+l.differential
   const Y=2*c.wave*g.stack*1e-6*kw*series,f=3*kw*series/(pi*c.p)
   const psiPM=Y*c.B1,ke=scale*c.p*pi/30*1000*psiPM
   const w=rpm*pi/30,hz=rpm*g.poles/120
   return {ok:true,c,x,g,rpm,bus,resistance,w,hz,l,leakage,Y,f,psiPM,ke,available:x.util*.01*bus/Math.SQRT2}
 }
 function lossAt(o,m){
   if(!o.x.losses)return null
   const result=lossesAPI.solve({settings:o.x.losses,g:o.g,hz:o.hz,rpm:o.rpm,
     toothB:m.toothB,yokeB:m.yokeB,statorB:m.statorB})
   if(!result.ok)return fail(Object.hasOwn(diagnostics,result.errors[0])?result.errors[0]:'loss')
   return result
 }
 function electric(o,m,id,iq){
   const {c,w,Y,leakage,resistance}=o
   const psiD=Y*m.Bd+leakage*id,psiQ=Y*m.Bq+leakage*iq
   const vd=resistance*id-w*c.p*psiQ,vq=resistance*iq+w*c.p*psiD
   const peak=Math.sqrt(id*id+iq*iq),voltage=scale*Math.sqrt(vd*vd+vq*vq)
   const torque=1.5*c.p*(psiD*iq-psiQ*id)
   return {id,iq,psiD,psiQ,vd,vq,voltage,peak,torque,
      current:peak/Math.SQRT2,copper:1.5*resistance*peak*peak}
 }
 function detail(o,m,id,iq,losses){
   const {c,Y,f,leakage,psiPM,available,rpm,hz}=o
   if(losses&&!losses.ok)return losses
   const e=electric(o,m,id,iq)
   // With iq held fixed the d intercept itself can leave the B-H range
   // despite a valid weakened point. Do not invent an out-of-range value.
   const zerod=id===0?m:field(c,0,f*iq)
   if(!zerod.ok)return zerod
   const psiD0=Y*zerod.Bd
   const J=m.Bg>0?(m.slope-m.h)/(m.Bg*m.Bg):0
   const dd=interval(c.direct,m.Bd)[2]+m.h+J*m.Bd*m.Bd
   const qq=interval(c.quad,Math.abs(m.Bq))[2]+m.h+J*m.Bq*m.Bq
   const dq=J*m.Bd*m.Bq,det=dd*qq-dq*dq
   const incD=Y*f*qq/det+leakage,incQ=Y*f*dd/det+leakage,incDQ=-Y*f*dq/det
   const mainD=Math.abs(f*id)>1e-5?Y*(m.Bd-zerod.Bd)/id:incD-leakage
   const mainQ=iq!==0?Y*m.Bq/iq:incQ-leakage
   const Ld=mainD+leakage,Lq=mainQ+leakage
   const pmTorque=1.5*c.p*psiD0*iq,relTorque=e.torque-pmTorque
   const advance=e.peak>0?Math.atan2(-id,iq)*180/pi:0
   if(![Ld,Lq,incD,incQ].every(positive)||![e.torque,e.voltage,e.copper].every(Number.isFinite))return fail('balance')
   return {...m,...e,rpm,hz,available,margin:available-e.voltage,psiD0,psiPM,pmTorque,relTorque,advance,
     mainD,mainQ,Ld,Lq,leakage,incD,incQ,incDQ,losses}
 }
 function point({x,a,id,iq,rpm=x?.rpm,bus=x?.busMin??x?.bus}={}){
   if(!Number.isFinite(id)||!Number.isFinite(iq))return fail('point')
   const o=prepare(x,a,rpm,bus)
   if(!o.ok)return o
   const m=field(o.c,o.f*id,o.f*iq)
   if(!m.ok)return m
   const result=detail(o,m,id,iq,lossAt(o,m))
   if(result.ok)Object.assign(result,{Ldd:result.incD,Lqq:result.incQ,Ldq:result.incDQ})
   return result
 }
 // At fixed D the common stator terms cancel from electromagnetic torque.
 // Invert D*rq(Q)-Q*rd(D) directly. No extrapolated main field is accepted.
 function demand(o,watts,d){
   const {c,x,w}=o,rd=at(c.direct,d)
   // Cancel turns and kw analytically so a frozen winding and any cached
   // winding of the same geometry reproduce the same locus bit for bit.
   const factor=pi*c.p*c.p*c.wave*o.g.stack*1e-6*w
   let power=watts+x.otherLoss
   for(let i=0;i<32;i++){
     const q=inverse(c.quad,power/factor,d,-rd)
     if(!positive(q))return fail('torque')
     const m=state(c,d,q)
     if(!m.ok)return m
     const losses=lossAt(o,m)
     if(losses&&!losses.ok)return losses
     const balance=power-(watts+x.otherLoss+(losses?.total??0))
     if(Math.abs(balance)<1e-10*power)return {ok:true,m,losses,cost:m.fd*m.fd+m.fq*m.fq}
     power-=balance
   }
   return fail('balance')
 }
 // A geometric locus in (Fd,Fq) is independent of turns, parallel paths,
 // copper resistance and voltage. Cache only the unloaded search grid
 // and its minimum for this specific geometry, speed, stack and loss law.
 const locusCache=new WeakMap()
 function locus(o,watts){
   const {c,x}=o
   const key=[watts,o.rpm,o.g.stack,x.otherLoss,JSON.stringify(x.losses)].join('/')
   let cache=locusCache.get(c)
   if(!cache)locusCache.set(c,cache=new Map())
   if(cache.has(key))return cache.get(key)
   const samples=[],n=20,step=c.B1/n
   let best=null,error='torque',index=-1
   function test(d){
     const v=demand(o,watts,d)
     if(!v.ok){
       if(v.error.startsWith('table')||v.error==='loss')error=v.error
       return null
     }
     if(v.m.fd>1e-8)return null
     if(!best||v.cost<best.cost)best=v
     return v
   }
   for(let i=0;i<=n;i++){
     const trial=test(i*step)
     if(!trial)continue
     samples.push(trial)
     if(trial===best)index=i
   }
   if(!best)return fail(error)
   // Bounded refinement also converges to the edge of a feasible interval.
   let left=Math.max(0,(index-1)*step),right=Math.min(c.B1,(index+1)*step)
   const k=(3-Math.sqrt(5))/2
   let l=test(left+k*(right-left)),r=test(right-k*(right-left))
   for(let i=0;i<23;i++){
     if((l?.cost??Infinity)<=(r?.cost??Infinity)){
       right-=k*(right-left);r=l;l=test(left+k*(right-left))
     }else{
       left+=k*(right-left);l=r;r=test(right-k*(right-left))
     }
   }
   const value={ok:true,best,samples}
   if(cache.size>=32)cache.clear()
   cache.set(key,value)
   return value
 }
 function solve({x,a,rpm=x?.rpm,watts=x?.watts,bus=x?.busMin??x?.bus}={}){
   if(!positive(rpm)||!positive(watts)||!positive(x?.driveEff)||x.driveEff>100||
      !(x.otherLoss>=0&&Number.isFinite(x.otherLoss))||a?.control&&a.control!=='foc')return fail('point')
   const o=prepare(x,a,rpm,bus)
   if(!o.ok)return o
   const {c,w,f,available,ke,hz,l}=o
   const curve=locus(o,watts)
   if(!curve.ok)return curve
   const voltage=v=>electric(o,v.m,v.m.fd/f,v.m.fq/f).voltage
   let selected=curve.best,mode='mtpa'
   const mtpaVoltage=voltage(selected)
   if(mtpaVoltage>available){
     let upper=selected.m.Bd
     for(let i=curve.samples.length-1;i>=0;i--){
       const v=curve.samples[i]
       if(v.m.Bd>=upper)continue
       if(voltage(v)>available){upper=v.m.Bd;continue}
       selected=v;mode='weakening'
       for(let j=0;j<26;j++){
         const d=(selected.m.Bd+upper)/2
         const trial=demand(o,watts,d)
         if(trial.ok&&voltage(trial)<=available)selected=trial
         else upper=d
       }
       break
     }
   }
   const {m,losses}=selected
   const loaded=detail(o,m,m.fd/f,m.fq/f,losses)
   if(!loaded.ok)return loaded
   const {current,peak,voltage:V,copper,torque,Lq,mainQ,margin}=loaded
   const converted=watts+x.otherLoss+(losses?.total??0),powerResidual=torque*w-converted
   if(Math.abs(powerResidual)>1e-8*converted)return fail('balance')
   const motorPower=converted+copper,busPower=motorPower/(x.driveEff*.01),busCurrent=busPower/bus
   const violations=[]
   if(current>x.phaseLimit)violations.push('相电流超限')
   if(busCurrent>x.busLimit)violations.push('母线电流超限')
   if(hz>x.hzLimit)violations.push('基波频率超限')
   if(V>available)violations.push('驱动电压超限')
   if(m.toothB>1.95||m.yokeB>1.9)violations.push('带载齿或轭磁密超过初筛上限')
   const result={ok:!violations.length,errors:[],violations,torque:watts/w,electromagneticTorque:torque,
      hz,current,peak,emf:ke*rpm/1000,converted,copper,motorPower,busPower,busCurrent,driveLoss:busPower-motorPower,
      voltage:V,available,margin,efficiency:watts/motorPower,systemEfficiency:watts/busPower}
   const {slot,end,differential,slotBody,slotOpening,slotWedge}=l
   const inductances={ok:true,main:mainQ,slot,end,differential,total:Lq,slotBody,slotOpening,slotWedge,endDetail:l.endDetail}
   return {ok:true,ke,inductance:Lq,inductances,phi:c.fluxPerMM*o.g.stack,losses,result,
     loaded:{...loaded,mode,powerResidual,mtpaVoltage}}
 }
 const api={geometry,point,solve,diagnostics}
 root.MMPMIPM=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
