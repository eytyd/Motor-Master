// SPDX-License-Identifier: GPL-3.0-only
// Magnet-free machine sizing. Three phases, Y connection. All equivalent
// circuit parameters refer to one stator phase. Geometry input is in mm.
(function(root){
 'use strict'
 const platform=root.MMMotorPlatform||require('./motor-platform')
 const pi=Math.PI,mu=4e-7*pi,rt2=Math.SQRT2,positive=v=>Number.isFinite(v)&&v>0
 const limits={watts:[50,2e5],line:[12,1200],hz:[5,400],poles:[2,12,1],limit:[.1,2000],temp:[-20,200],
   od:[55,650],stack:[12,650],bore:[25,550],gap:[.15,3],Q:[6,180,1],turns:[1,400,1],bars:[8,210,1],
   layers:[1,5,1],ratio:[.08,.6],R:[.00001,3000],R2:[.00001,3000],Xm:[.01,1e5],Xs:[.00001,1000],Xr:[.00001,1000],
   Ld:[.001,3e4],Lq:[.001,3e4],shaft:[5,400],friction:[0,5000],core:[0,5000],fill:[.15,.65],
   slotWidth:[.5,100],slotDepth:[2,180],opening:[.1,100],tip:[.1,12],throw:[1,90,1],stackingFactor:[.8,1],
   barWidth:[.3,80],barDepth:[.5,150],barOpening:[.1,80],barBridge:[.05,10],
   endExtension:[0,200],barExtension:[0,100],ringHeight:[.5,160],ringTemp:[-20,250],ringRho:[1e-8,1e-7],
   barrierShape:[0,2,1],bend:[0,80],ringArea:[1,1e4],ringDiameter:[5,550],rho:[1e-8,1e-7],rotorTemp:[-20,250],bridge:[.15,12],post:[0,60]}
 const kinds=['cage','synrm']
 const common={watts:2200,line:400,hz:50,poles:4,limit:8,temp:90,fill:.42}
 const optional=['od','stack','bore','gap','Q','turns','shaft','R','friction','core']
 const fields=id=>[...Object.keys(common),...optional,...(id==='cage'?['bars','R2','Xm','Xs','Xr']:['layers','ratio','Ld','Lq'])]
 const extra=id=>['slotWidth','slotDepth','opening','tip','throw','stackingFactor','endExtension',
   ...(id==='cage'?['barWidth','barDepth','barOpening','barBridge','ringArea','ringDiameter','rho','rotorTemp','barExtension','ringHeight','ringRho','ringTemp']:['bridge','post','barrierShape','bend'])]
 const fail=error=>({ok:false,error})
 // The field curve is independent of the equivalent-circuit core-loss input.
 // Keep a project's B-H points when switching to and from a library curve.
 const defaultSteel='fit-m350-50a'
 const fieldGrades=()=>(root.MMPMGradeDB||require('./pm-grade-db')).grades
 const steelID=x=>x.fieldSteel||(x.material?.bh?'custom':defaultSteel)
 function fieldGrade(x){
   const id=steelID(x)
   if(id==='custom')return x.material?.bh?{id,kind:'custom',bh:x.material.bh}:null
   const list=id===defaultSteel?(root.PMHighField||require('./pm-high-field')).grades:fieldGrades()
   return list.find(g=>g.id===id)
 }
 function fieldInputs(src,out){
   if(src.material?.bh){
     const M=root.MMPMMaterials||require('./pm-materials')
     const m=src.material,checked=M.validate(m)
     if(checked.ok)out.material=checked.material
     else{
       // AC-only imports may supply just the B-H table. Keep invalid tables
       // unavailable rather than quietly solving with the default steel.
       const steel=root.PMIPMSteel||require('./pm-ipm-steel')
       out.material={bh:steel.valid(m.bh)?m.bh.map(p=>[...p]):M.table(m.bh).bh}
       for(const [key,max] of [['name',80],['source',500]]){
         if(typeof m[key]==='string')out.material[key]=m[key].slice(0,max)
       }
     }
   }
   if(src.fieldSteel!=null&&src.fieldSteel!==''){
     const id=src.fieldSteel
     out.fieldSteel=typeof id==='string'&&/^[a-z0-9-]{1,64}$/.test(id)?id:'unavailable'
   }
 }
 function clean(data={}){
   if(!data||typeof data!=='object')data={}
   const mode=kinds.includes(data.mode)?data.mode:'cage',out={mode}
   for(const id of kinds){
     const src=data[id]||{}
     out[id]={}
     for(const k of [...fields(id),...extra(id)]){
       const v=Object.hasOwn(src,k)?src[k]:common[k]??''
       out[id][k]=(typeof v==='number'||typeof v==='string')?String(v).slice(0,32):''
     }
     if(id==='synrm'&&Array.isArray(src.barriers)&&src.barriers.length<=5)
       out[id].barriers=src.barriers.map(b=>Object.fromEntries(['diameter','inner','outer','web','bridge'].map(k=>[k,Number(b?.[k])])))
     fieldInputs(src,out[id])
     out[id].pick=typeof src.pick==='string'&&/^[a-z0-9_.-]{1,120}$/.test(src.pick)?src.pick:''
   }
   return out
 }
 function parse(mode,v){
   if(!kinds.includes(mode)||!v||typeof v!=='object')return fail('mode')
   const x={structure:mode}
   for(const k of [...fields(mode),...extra(mode)]){
     const val=String(v[k]??'').trim()
     if(!val&&!Object.hasOwn(common,k))continue
     const t=Number(val),[lo,hi,int]=limits[k]
     if(!val||!Number.isFinite(t)||t<lo||t>hi||int&&!Number.isInteger(t))return fail(k)
     x[k]=t
   }
   if(x.poles%2)return fail('poles')
   if(x.Q&&x.Q%(3*x.poles))return fail('Q')
   if(x.bars&&(x.bars%2||x.bars===x.Q))return fail('bars')
   if(mode==='synrm'&&v.barriers!=null){
     const B=v.barriers
     if(!Array.isArray(B)||!B.length||B.length>5||x.layers&&x.layers!==B.length||
       !B.every(b=>['diameter','inner','outer','web','bridge'].every(k=>positive(b?.[k]))))return fail('barriers')
     x.barriers=B.map(({diameter,inner,outer,web,bridge})=>({diameter,inner,outer,web,bridge}))
     x.layers=B.length
   }
   fieldInputs(v,x)
   if(v.shaftSteel===false)x.shaftSteel=false
   if(x.Ld&&x.Lq&&x.Ld<=x.Lq)return fail('Ld')
   return {ok:true,x}
 }
 // Balanced fundamental T circuit. Work in admittance form at zero slip
 // to avoid a singular rotor resistance. P_gap also defines torque at rest.
 function cage(c,s){
   if(!Number.isFinite(s)||s<0||s>1)return fail('slip')
   const {V,R,Xs,Xr,R2,Xm,G,ns,friction}=c
   const r=R2*R2+(s*Xr)**2,gr=R2*s/r,br=-Xr*s*s/r
   const g=G+gr,b=br-1/Xm
   const v=V/Math.hypot(1+R*g-Xs*b,R*b+Xs*g)
   const current=v*Math.hypot(g,b),gap=3*v*v*gr,rotorCu=s*gap
   const cu=3*R*current**2,iron=3*v*v*G,input=gap+iron+cu
   const rpm=ns*(1-s),drag=friction*(1-s)**2,output=gap*(1-s)-drag
   return {ok:true,rpm,slip:s,current,torque:gap/(ns*pi/30),rotorCu,cu,iron,drag,input,output,voltage:V*Math.sqrt(3),
     pf:input/(3*V*current),eta:output>0?100*output/input:0,gap,airFlux:c.B*v/V,angle:null}
 }
 // D and Q currents are peak values, d is the high-permeance axis.
 function sync(c,id,iq,rpm){
   if(![id,iq,rpm].every(v=>Number.isFinite(v)&&v>=0))return fail('point')
   const {p,R,G,Ld,Lq}=c,w=p*rpm*pi/30
   const vd=R*id-w*Lq*iq,vq=R*iq+w*Ld*id
   const torque=1.5*p*(Ld-Lq)*id*iq,current=Math.hypot(id,iq)/rt2
   const voltage=Math.hypot(vd,vq)*Math.sqrt(1.5)
   const drag=c.friction*(rpm/c.ns)**2,output=torque*rpm*pi/30-drag
   const cu=3*R*current**2,iron=G*voltage**2,input=output+drag+cu+iron
   const lineCurrent=Math.hypot(id+G*vd,iq+G*vq)/rt2
   return {ok:true,rpm,id,iq,angle:Math.atan2(iq,id)*180/pi,torque,current:lineCurrent,activeCurrent:current,
     cu,iron,drag,rotorCu:0,voltage,input,output,pf:voltage&&lineCurrent?input/(Math.sqrt(3)*voltage*lineCurrent):0,
     eta:output>0?100*output/input:0,airFlux:(Ld-c.Ls)*id*c.p/(Math.max(1e-12,c.kw*c.N*c.D*c.L))}
 }
 // Solve two single-variable ellipses on a fixed-torque hyperbola.
 // At given id*iq, V² = A*id² + B*iq² + C*id*iq.
 function synTarget(c,watts,rpm=c.ns){
   if(!positive(rpm)||!positive(watts))return fail('power')
   const w=c.p*rpm*pi/30,R=c.R
   const u=(watts+c.friction*(rpm/c.ns)**2)/(rpm*pi/30)/(1.5*c.p*(c.Ld-c.Lq))
   const A=R**2+(w*c.Ld)**2,B=R**2+(w*c.Lq)**2,C=2*R*w*(c.Ld-c.Lq)
   const head=2*c.V**2-C*u,disc=head**2-4*A*B*u*u
   if(head<=0||disc<0)return fail('voltage')
   const hi=(head+Math.sqrt(disc))/(2*A),lo=B*u*u/(A*hi)
   const d0=u*Math.sqrt(((1+c.G*R)**2+(w*c.G*c.Lq)**2)/((1+c.G*R)**2+(w*c.G*c.Ld)**2))
   const d=Math.sqrt(Math.min(hi,Math.max(lo,d0)))
   return sync(c,d,u/d,rpm)
 }
 function imTarget(c,watts){
   // Lowest slip (normal motoring branch) that delivers the requested load.
   let a=0,b=1
   for(let i=0;i<42;i++){
     const l=(2*a+b)/3,h=(a+2*b)/3
     if(cage(c,l).output<cage(c,h).output)a=l;else b=h
   }
   b=(a+b)/2;a=0
   if(!positive(watts)||cage(c,b).output<watts)return fail('power')
   for(let i=0;i<50;i++){
     const s=(a+b)/2
     if(cage(c,s).output<watts)a=s;else b=s
   }
   return cage(c,b)
 }
 // Keep the physical section separate from the quick equivalent circuit.
 // Widths and offsets are measured perpendicular to the radial slot axis.
 function physical(x,g){
   const {bore,od,Q,poles,shaft,gap}=g,R=bore*.5,r=R-gap,rs=shaft*.5
   const w=x.slotWidth??.47*pi*bore/Q,d=x.slotDepth??.285*(od-bore)
   const m=x.opening??.45*w,t=x.tip??1,h=x.throw??Q/poles
   if(!(d-t>1&&w>0&&w>=m&&w*.5<(R+t)*Math.tan(pi/Q)&&m*.5<R*Math.sin(pi/Q)&&
        Math.hypot(R+d,w*.5)<od*.5-.5&&h<=Q/poles&&rs<r))return 'slot'
   Object.assign(g,{slotWidth:w,slotDepth:d,opening:m,tip:t,throw:h,stackingFactor:x.stackingFactor??.97,endExtension:x.endExtension??0})
   if(g.structure==='cage'){
     const z=g.bars,barBridge=x.barBridge??Math.min(.8,.05*(r-rs)),barDepth=x.barDepth??.42*(r-rs)
     const bottom=r-barBridge-barDepth
     const barWidth=x.barWidth??.98*pi*bottom/z,barOpening=x.barOpening??barWidth*.45
     const ringDiameter=x.ringDiameter??2*r-barDepth-barBridge,ringArea=x.ringArea??1.45*barWidth*barDepth
     const barExtension=x.barExtension??0,ringHeight=x.ringHeight??barDepth+barBridge
     const ringRho=x.ringRho??x.rho??3.3e-8,ringTemp=x.ringTemp??x.rotorTemp??x.temp
     if(!(z>poles&&z%2===0&&z!==Q&&barOpening<=barWidth&&bottom>rs+.5&&
       barWidth*.5<bottom*Math.tan(pi/z)&&Math.hypot(r-barBridge,barWidth*.5)<r&&
       ringDiameter>shaft&&ringDiameter<=2*r&&ringArea>0&&ringDiameter-ringHeight>shaft&&
       ringDiameter+ringHeight<bore&&ringDiameter+ringHeight>2*bottom&&ringDiameter-ringHeight<2*(r-barBridge)))return 'bars'
     Object.assign(g,{barBridge,barDepth,barWidth,barOpening,ringDiameter,ringArea,barExtension,ringHeight,ringRho,ringTemp,rho:x.rho??3.3e-8,rotorTemp:x.rotorTemp??x.temp})
   }else{
     const n=g.layers,beta=pi/poles,s=Math.sin(beta),c=Math.cos(beta)
     const bridge=x.bridge??Math.max(.45,Math.min(2,.022*r))
     const space=r-rs-bridge,thick=space*g.ratio/n,rib=space*(1-g.ratio)/(n+1)
     if(!x.barriers&&(thick<.4||rib<.5))return 'layers'
     g.bridge=x.barriers?.[0]?.bridge??bridge
     g.post=x.post??0
     if(g.post>0&&g.post<.15)return 'post'
     if(x.barriers)g.explicitBarriers=true
     g.barriers=x.barriers??Array.from({length:n},(_,i)=>{
       const u=rs+rib*(i+1)+thick*i
       const web=(.4*rs+.86*(u-rs))*s
       return {diameter:2*u,inner:thick,outer:thick*.86*s,web:2*web,bridge}
     })
     let prev=rs,side=0,lastR=0,bendMax=Infinity
     for(const b of g.barriers){
       const v=b.diameter*.5,u=v+b.inner,f=b.web*.5,k=f+b.outer,A=r-b.bridge
       const halfSpan=poles===2?Math.sqrt(A*A-u*u):Math.min(v*s-f,u*s-k)/c
       if(g.post>0&&!(halfSpan>g.post/2+.1))return 'post'
       if(!(v>prev+.05&&u<A-.05&&f>side+.05&&A>rs&&v*s>f&&u*s>k&&
         (poles===2||Math.max(Math.hypot((v-f*s)/c,f),Math.hypot((u-k*s)/c,k))<A-.05)&&
         (!lastR||A<=lastR+.000001)))return 'barriers'
       bendMax=Math.min(bendMax,v-prev-.05,halfSpan*.8)
       prev=u;side=k;lastR=A
     }
     g.barrierShape=x.barrierShape??0
     if(g.barrierShape){
       g.bend=x.bend??Math.min(.5*bendMax,r*.04)
       if(!(g.bend>=.05&&g.bend<=bendMax))return 'bend'
     }else if(x.bend)return 'bend'
   }
 }
 function barrierFace(g,b){
   const beta=pi/g.poles,s=Math.sin(beta),c=Math.cos(beta),a=g.bore/2-g.gap-b.bridge
   function edge(q,h){
     const t=g.poles===2?Math.asin(q/a):Math.asin(h/a)
     const p=[a*Math.cos(t),a*Math.sin(t)]
     const corner=g.poles===2?p:[(q-h*s)/c,h]
     return {t,p,corner}
   }
   return {a,beta,low:edge(b.diameter/2,b.web/2),high:edge(b.diameter/2+b.inner,b.web/2+b.outer)}
 }
 const turn=([x,y],t)=>[x*Math.cos(t)-y*Math.sin(t),x*Math.sin(t)+y*Math.cos(t)]
 function barrierPolygon(g,b,step=.65){
   const {a,beta,low,high}=barrierFace(g,b),n=Math.ceil(a*(high.t-low.t)/step)
   const top=Array.from({length:n+1},(_,i)=>turn([a,0],low.t+(high.t-low.t)*i/n))
   const back=top.slice().reverse().map(([x,y])=>turn([x,-y],2*beta))
   const reflect=([x,y])=>turn([x,-y],2*beta)
   if(!g.barrierShape)return g.poles===2?[...top,...back]:[...top,high.corner,reflect(high.corner),...back,reflect(low.corner),low.corner]
   // The two base faces share one displacement in local pole coordinates.
   // This preserves the full radial thickness and leaves the arms fixed.
   const {bend:h}=g,c=Math.cos(beta),s=Math.sin(beta)
   const span=q=>q[0]*s-q[1]*c
   const w=Math.min(span(low.corner),span(high.corner))
   const radius=(w*w+h*h)/(2*h)
   const density=g.barrierShape===1?1:Math.max(4,Math.ceil(w/step))
   function base(edge,dist){
     const a=edge.corner,t=span(a),km=2*density
     const pts=[]
     if(t>w+1e-8&&g.poles>2)pts.push(a)
     for(let i=0;i<=km;i++){
       if((!i||i===km)&&g.poles===2&&t<=w+1e-8)continue
       const v=w*(1-i/density),u=dist-(g.barrierShape===1?h*(1-Math.abs(v)/w):Math.sqrt(radius*radius-v*v)-(radius-h))
       pts.push([u*c+v*s,u*s-v*c])
     }
     if(t>w+1e-8&&g.poles>2)pts.push(reflect(a))
     return pts
   }
   return [...top,...base(high,b.diameter/2+b.inner),...back,...base(low,b.diameter/2).reverse()]
 }
 // A specified steel post splits every barrier across the q-axis. Clip
 // in the same local frame for the section, mesh and region diagnostics.
 function barrierParts(g,b,step=.65){
   const poly=barrierPolygon(g,b,step)
   if(!g.post)return [poly]
   const beta=pi/g.poles,c=Math.cos(beta),s=Math.sin(beta),cut=([x,y])=>x*s-y*c-g.post/2
   const side=[]
   for(let i=0;i<poly.length;i++){
     const A=poly[i],B=poly[(i+1)%poly.length],u=cut(A),v=cut(B)
     if(u>=0)side.push(A)
     if(u*v<0)side.push(A.map((x,j)=>x+(B[j]-x)*u/(u-v)))
   }
   return [side,side.slice().reverse().map(([x,y])=>turn([x,-y],2*beta))]
 }
 function section(g){
   const R=g.bore/2,r=R-g.gap
   function slots(n,r,w,d,m,h){
     const f=Math.sqrt(r*r-m*m/4),x=r+h,y=x+d,b=w/2,a=m/2
     const cell=[[f,-a],[x,-a],[x,-b],[y,-b],[y,b],[x,b],[x,a],[f,a]]
     const rect=[[x,-b],[y,-b],[y,b],[x,b]]
     const all=poly=>Array.from({length:n},(_,j)=>poly.map(pt=>turn(pt,2*pi*j/n)))
     return [all(cell),all(rect)]
   }
   const [stator,copper]=slots(g.Q,R,g.slotWidth,g.slotDepth-g.tip,g.opening,g.tip)
   const rotor=g.structure==='cage'?slots(g.bars,r,g.barWidth,-g.barDepth,g.barOpening,-g.barBridge)[0]:[]
   const barriers=(g.barriers||[]).flatMap(b=>{
     const parts=barrierParts(g,b)
     return Array.from({length:g.poles},(_,j)=>parts.map(poly=>poly.map(pt=>turn(pt,2*pi*j/g.poles)))).flat()
   })
   return {stator,copper,rotor,bars:rotor,barriers}
 }
 // One half-turn at each end connects the two radial layers. Develop
 // the circumference at the copper mean radius, then include the radial
 // step between the two centroids. Straight extensions are per coil side.
 function windingEnd(g){
   const slot=g.slotDepth-g.tip,meanD=g.bore+g.slotDepth+g.tip
   const pitch=pi*meanD*g.throw/g.Q
   const span=Math.hypot(pitch,slot/2),radius=span/2
   const extension=g.endExtension??0,end=pi*radius+2*extension
   const turn=2*(g.stack+end),area=g.slotWidth*slot/2
   // Two semicircles form the equivalent single air loop. A bundle of
   // uniformly occupied section has geometric mean radius r exp(-1/4).
   const bundle=Math.sqrt(area/pi),gmr=bundle*Math.exp(-.25)
   const Lloop=mu*.001*radius*Math.max(.25,Math.log(8*radius/gmr)-2)
   const Llegs=2*mu/pi*.001*extension*Math.asinh(span/(2*gmr))
   return {meanD,pitch,span,end,turn,bundle,extension,leakage:g.Q/3*g.turns**2*(Lloop+Llegs)}
 }
 function ringEnd(g){
   const {bars:z,ringDiameter:d,ringHeight:h=g.barDepth+g.barBridge,ringArea:A,barExtension=0}=g
   const thick=A/h,arc=pi*d/z,p=g.poles/2
   const eta=(d-h)/(d+g.gap)
   // Trickey correction for the fundamental of an annular ring. Keep
   // the discrete node-to-node arc and the exact cage incidence matrix.
   const factor=p*(1-eta)/Math.tanh(-p*Math.log(eta))
   const rho=(g.ringRho??g.rho)*(1+.00375*((g.ringTemp??g.rotorTemp)-20))
   const length=g.stack+2*barExtension
   return {height:h,width:thick,diameter:d,inner:d-h,outer:d+h,eta,arc,factor,
     rho,segmentR:rho*arc*1e3*factor/A,barLength:length,separation:length+thick}
 }
 function geometry({x,g}){
   const {Q,od,bore,shaft,gap,stack,turns,poles}=g
   const cageMode=x.structure==='cage',p=poles/2,V=x.line/Math.sqrt(3),ns=60*x.hz/p
   const D=bore*.001,L=stack*.001,N=turns*Q/3
   if(![Q,od,bore,shaft,gap,stack,poles,turns].every(positive)||!Number.isInteger(Q/(poles*3))||bore>=od||shaft+2*gap>=bore)return fail('geometry')
   const bad=physical(x,g)
   if(bad)return fail(bad)
   const {slotDepth:depth,slotWidth:width,opening:mouth,tip}=g,sy=(od-bore)*.5-depth
   const pitch=pi*bore/Q,clear=bore*.5-gap-shaft*.5
   if(depth<4||width<1.3||clear<9||sy<4||bore/od<.43||bore/od>.78||gap>.035*bore)return fail('geometry')
   const slot=(depth-tip)*width,area=slot*x.fill/(2*turns)
   const kw=Math.sin(pi/6)/((Q/(6*p))*Math.sin(pi*p/Q))*Math.sin(pi*p*g.throw/Q)
   const winding=windingEnd(g),end=winding.end*.001
   const R=x.R??1.724e-8*(1+.00393*(x.temp-20))*2*N*(L+end)/(area*1e-6)
   const carter=pitch/(pitch-mouth**2/(5*gap+mouth))
   const ge=gap*.001*carter
   const Lm=3*mu*(kw*N)**2*D*L/(pi*p*p*ge)
   const Lend=winding.leakage
   const Ls=12*mu*N*N/Q*L*((depth-tip)/(3*width)+tip/mouth)+Lend
   const B=V*p/(4.44288*x.hz*N*kw*D*L)
   const mass=7650*g.stackingFactor*pi/4*((od*.001)**2-(shaft*.001)**2)*L*.7
   const core=x.core??mass*1.39*(x.hz/50)**1.5*Math.max(.1,B*1.5)**1.75
   const c={winding,p,V,ns,N,kw,D,L,R,B,Ls,Lend,Lm,area,width,depth,sy,G:core/(3*V*V),friction:x.friction??.012*x.watts}
   const w=2*pi*x.hz
   if(cageMode){
     const {bars:z,barDepth,barWidth,barOpening,barBridge,ringArea,ringDiameter}=g
     if(z===Q||z%2||barWidth<1.25||barDepth<4)return fail('bars')
     const ring=ringEnd(g)
     const rho=g.rho*(1+.00375*(g.rotorTemp-20))
     const rb=rho*ring.barLength*1e3/(barWidth*barDepth+barOpening*barBridge),re=ring.segmentR
     const tr=12*(kw*N)**2/z
     Object.assign(c,{ring,barDepth,barWidth,ringArea,R2:x.R2??tr*(rb+re/(2*Math.sin(pi*p/z)**2)),
       Xs:x.Xs??w*Ls,Xm:x.Xm??w*Lm,Xr:x.Xr??w*tr*mu*L*(barDepth/(3*barWidth)+1/barWidth)})
     if(z<=poles||!positive(c.R2))return fail('bars')
   }else{
     const width=g.barriers.reduce((s,b)=>s+b.inner,0)/g.layers
     // Series reluctance through air barriers plus a parallel iron rib
     // path. Width and angular coverage are shared with the section.
     const coverage=Math.max(.1,.90-g.post*g.poles/(pi*(bore-2*gap)))
     // Approximate fringing at each barrier base in the presizing model.
     const poleArc=pi*(bore-2*gap)*coverage/poles
     let air=0
     for(let i=0;i<g.layers;i++){
       const b=g.barriers[i],mid=(b.diameter+b.inner)/2,width=b.inner
       const arc=2*pi*mid*coverage/poles
       const eff=(arc+width)*(stack+width)
       air+=.001*width*stack*poleArc/eff
     }
     const ratio=(1-coverage)+coverage*ge/(ge+air)
     const Ld=x.Ld!=null?x.Ld*.001:Ls+Lm,Lq=x.Lq!=null?x.Lq*.001:Ls+Lm*ratio
     if(!(Ld>Lq&&Lq>Ls))return fail('Ld')
     Object.assign(c,{Ld,Lq,barrier:width,coverage,ratio,barrierEffectiveMM:air*1000})
   }
   return {ok:true,...c}
 }
 const models=platform.create(kinds.map(id=>({id,family:id==='cage'?'induction':'reluctance',controls:[id==='cage'?'line':'foc'],rotors:['inner'],
   features:['section','curve','sizing'],geometry,
   solve:({x,a})=>id==='cage'?imTarget(a.c,x.watts):synTarget(a.c,x.watts),
   ...(id==='synrm'?{point:({x,a,id,iq,rpm})=>sync(a.c,id,iq,rpm??a.c.ns)}:{})})))
 function prepare(values){
   const mode=values?.structure
   const parsed=parse(mode,{...common,...values})
   if(!parsed.ok)return parsed
   const {x}=parsed,{od,bore,stack,shaft,gap,Q,poles,turns}=x
   const isCage=mode==='cage'
   if(isCage?!x.bars:!x.layers)return fail(isCage?'bars':'layers')
   const g={structure:mode,rotor:'inner',od,bore,stack,shaft,gap,Q,poles,turns,
     ...(isCage?{bars:x.bars}:{layers:x.layers,ratio:x.ratio??.32})}
   const c=models.geometry({x,g})
   if(!c.ok)return c
   const a={g,c,control:isCage?'line':'foc'}
   const t=models.solve({x,a})
   if(t.ok)a.t=t
   return {ok:true,x,a}
 }
 function generate(mode,values){
   if(typeof mode==='object'&&mode){values={...common,...mode};mode=values.structure}
   const parsed=parse(mode,values)
   if(!parsed.ok)return parsed
   const {x}=parsed,p=x.poles/2,ns=60*x.hz/p
   // Two poles carry more flux per pole. Allocate additional back iron
   // while respecting an explicit bore or OD.
   const size=100*Math.cbrt(x.watts/2200*1500/ns),od=x.od??Math.min(650,Math.max(66,Math.round((x.bore??size)*(p===1?1.94:1.62))))
   const list=(k,v)=>x[k]==null?[...new Set(v)]:[x[k]]
   const candidates=[],rejected={}
   function reject(k){rejected[k]=(rejected[k]||0)+1}
   for(const bore of list('bore',(p===1?[.46,.49,.53]:[.58,.63,.67]).map(n=>Math.round(n*od))))
    for(const stack of list('stack',[.75,1,1.3].map(n=>Math.max(20,Math.min(650,Math.round(n*size))))))
    for(const Q of list('Q',[2,3,4].map(n=>3*n*x.poles))){
     const gap=x.gap??Math.max(.25,Math.round((.14+.003*bore)*100)/100)
     const shaft=x.shaft??Math.round(bore*.27)
     const kw=Math.sin(pi/6)/((Q/(6*p))*Math.sin(pi*p/Q))*Math.sin(pi*p*(x.throw??Q/(2*p))/Q)
     const winding=x.line/Math.sqrt(3)*p/(4.44288*x.hz*kw*bore*stack*1e-6*.76)*3/Q
     const isCage=mode==='cage',diff=Math.max(2,Math.round(Q*.11)*2)
     for(const turns of list('turns',[.88,1,1.14].map(n=>Math.max(1,Math.round(winding*n)))))
     for(const nr of list(isCage?'bars':'layers',isCage?[Q-diff,Q+diff]:[2,3,4])){
       const g={structure:mode,rotor:'inner',od,bore,stack,shaft,gap,Q,poles:x.poles,turns,...(isCage?{bars:nr}:{layers:nr,ratio:x.ratio??.32})}
       if(turns>400||bore<25||bore>550||nr>210||shaft<5){reject('geometry');continue}
       const c=models.geometry({x,g})
       if(!c.ok){reject(c.error);continue}
       const a={g,c,control:isCage?'line':'foc'},t=models.solve({x,a})
       if(!t.ok){reject(t.error);continue}
       const J=t.current/c.area,flux=t.airFlux,yoke=Math.abs(flux)*bore/(2*p*g.stackingFactor*c.sy)
       const checks=[t.current>x.limit+1e-8?'limit':'',J>7?'current':'',flux>1.05||yoke>1.9?'flux':'',isCage&&t.slip>.12?'slip':''].filter(Boolean)
       const id=[mode,od,bore,stack,gap,shaft,Q,turns,nr].join('-')
       const score=t.eta-1.5*(stack/size)-.2*J
       candidates.push({...a,t,J,yoke,id,checks,score})
     }
    }
   candidates.sort((a,b)=>a.checks.length-b.checks.length||b.score-a.score)
   return {ok:true,x,candidates,rejected,passing:candidates.filter(z=>!z.checks.length).length}
 }
 function freeze(a){
   const {rotor,structure,...rest}=a.g
   const values=Object.fromEntries(Object.entries(rest).filter(([,v])=>Number.isFinite(v)).map(([k,v])=>[k,String(v)]))
   if(rest.explicitBarriers)values.barriers=rest.barriers.map(b=>({...b}))
   return values
 }
 function curve(x,a){
   if(a.g.structure==='cage')return Array.from({length:101},(_,i)=>cage(a.c,1-i/100))
   // Maximum feasible torque at each speed from the current/voltage
   // ellipses, including the shunt branch in the line-current constraint.
   const {c}=a
   return Array.from({length:61},(_,k)=>{
     const rpm=k*c.ns/30
     let best
     for(let j=1;j<180;j++){
       const d=Math.cos(j*pi/360),q=Math.sin(j*pi/360),one=sync(c,d,q,rpm)
       const I=Math.min(x.limit/one.current,x.line/one.voltage)
       const z=sync(c,d*I,q*I,rpm)
       if(!best||z.torque>best.torque)best=z
     }
     return best
   })
 }
 const api={models,kinds,windingEnd,ringEnd,clean,parse,generate,freeze,curve,cage,sync,limits,fields,extra,prepare,section,barrierFace,barrierPolygon,barrierParts,
   defaultSteel,fieldGrades,steelID,fieldGrade}
 root.MMACDesign=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
