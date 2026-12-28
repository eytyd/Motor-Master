// SPDX-License-Identifier: GPL-3.0-only
// TENV servo frame, horizontal shaft, front flange, still air.
// Explicit contact layers and a chamfered square thermal envelope.
// All lengths used below are SI unless marked MM.
(function(root){
 'use strict'
 const axial=root.PMIPMAxial||require('./pm-ipm-axial')
 const pi=Math.PI,sigma=5.670374419e-8
 const range=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h
 const air=T=>.0263*(T/300)**.85
 const annulus=(D,d)=>pi*(D*D-d*d)/4
 const meanRadius=(a,b)=>2*(b*b+b*a+a*a)/(3*(b+a))
 const defaults=Object.freeze({
   coverMM:9,clearanceMM:3,cornerCut:40,housingK:168,plateK:100,plateThicknessMM:15,
   plateEmissivity:.4,statorGapMM:.01,coverGapMM:.005,plateGapMM:.005,
   magnetGapMM:.005,rotorGapMM:.005,wireGapMM:.1,airPropertyC:100,
   bearingGapMM:1,journalGapMM:.0112,shaftExtensionMM:30
 })
 const intervals={
   coverMM:[.1,100],clearanceMM:[0,250],cornerCut:[0,100],housingK:[.1,500],plateK:[.1,500],
   plateThicknessMM:[.1,300],plateEmissivity:[0,1],statorGapMM:[0,5],coverGapMM:[0,5],plateGapMM:[0,5],
   magnetGapMM:[0,5],rotorGapMM:[0,5],wireGapMM:[0,5],airPropertyC:[-40,250],
   bearingGapMM:[0,5],journalGapMM:[0,5],shaftExtensionMM:[0,500]
 }
 function assembly(x,a,o={}){
   if(!a?.g||!x||!o||typeof o!=='object')return null
   if(o.rotorNetwork!==undefined&&typeof o.rotorNetwork!=='boolean')return null
   const g=a.g,m={}
   for(const [k,v] of Object.entries(defaults)){
     m[k]=o[k]??v
     if(!range(m[k],...intervals[k]))return null
   }
   const h=o.contactHTC
   if(h!=null&&(!range(h,1,1e6)||o.plateGapMM!=null))return null
   const half=((a.mltArc??a.mlt)-2*g.stack)/2
   const overhang=o.overhangMM??half/pi
   const D=o.housingMM??x.dia??(g.od+10),plate=o.flangeMM??250
   const ep=o.emissivity??.8,coverEp=o.coverEmissivity??ep
   if(!range(overhang,0,1000)||!range(D,g.od+.01,3000)||!range(plate,g.od,5000)||
      !range(ep,.02,1)||!range(coverEp,0,1)||!range(o.flangeContact??1,.01,1))return null
   const k=air(m.airPropertyC+273.15)
   const bearingScale=g.shaft/16
   if(o.rotorNetwork){
     // Effective bearing gap is distinct from the two fit interfaces.
     m.bearingEffectiveMM=o.bearingEffectiveMM??0
     m.endAirRatio=o.endAirRatio??.5
     m.gapMultiplier=o.gapMultiplier??1
     if(!range(m.bearingEffectiveMM,0,5)||!range(m.endAirRatio,0,1)||!range(m.gapMultiplier,.01,20))return null
     m.airgapMM=g.gap
     m.rotorStackMM=g.stack
   }
   return {...m,housingMM:D,flangeMM:plate,overhangMM:overhang,
     emissivity:ep,coverEmissivity:coverEp,flangeContact:o.flangeContact??1,
     contactHTC:h??null,interfaceK:k,statorMM:g.od,shaftMM:g.shaft,stackMM:g.stack,
     frontBearingMM:38*bearingScale,rearBearingMM:34*bearingScale,
     frontWidthMM:9*bearingScale,rearWidthMM:8*bearingScale,journalMM:15*bearingScale,
     motorLengthMM:g.stack+2*(m.coverMM+m.clearanceMM+overhang),
     plateMode:h==null?'gap':'conductance',overhangMode:o.overhangMM==null?'arc':'specified'}
 }
 // Servo bolt pockets. Remove four corner squares, preserving the
 // cylindrical barrel where a pocket intersects its inscribed circle.
 function servoShell(D,percent){
   const R=D/2,b=R*(1-percent/100)
   if(b>=R*Math.SQRT1_2)return {area:D*D-4*(R-b)**2,perimeter:4*D}
   const h=Math.sqrt(R*R-b*b),theta=Math.asin(b/R)
   return {area:pi*R*R+4*(2*R*b-h*b-R*R*theta),
     perimeter:4*(2*b+2*(R-h)+R*(pi/2-2*theta))}
 }
 // Common area of a centred axis-aligned plate and a clipped end cover.
 // The entire stator circle must still fit within the plate.
 function overlapArea(D,plate,percent,area,squarePockets){
   if(plate>=D)return area
   if(!squarePockets){
     const cut=D*(1-Math.SQRT1_2)*percent/100
     return plate**2-2*Math.max(0,plate-D+cut)**2
   }
   const R=D/2,h=plate/2,b=R*(1-percent/100)
   if(b>=R*Math.SQRT1_2)return plate**2-4*Math.max(0,h-b)**2
   if(h<=R*Math.SQRT1_2)return plate**2
   if(h>=Math.sqrt(R*R-b*b))return area-8*b*(R-h)
   return pi*R*R-4*(R*R*Math.acos(h/R)-h*Math.sqrt(R*R-h*h))
 }
 // Smooth concentric cylinders with no throughflow. Taylor uses the
 // square-root convention. Nu is based on twice the radial gap.
 function annularGap(R,g,L,rpm,T,factor){
   const omega=pi*rpm/30,k=air(T),nu=1.57e-5*(T/300)**1.75,Pr=.71
   const Ta=omega*R*g/nu*Math.sqrt(g/R)
   const Nu=Math.max(2,Ta<41?2:(Ta<=100?.212*Ta**.63:.386*Math.sqrt(Ta))*Pr**.27)
   const area=2*pi*L*g/Math.log1p(g/R),htc=Nu*k*factor/(2*g)
   return {rpm,omega,Ta,Nu,nu,k,htc,area,G:area*htc,regime:Ta<41?'laminar':Ta<=100?'vortex':'turbulent'}
 }
 // Lump the races and balls onto adjacent retained nodes, never onto
 // both at once. No bearing-friction power is inferred from speed.
 function rollingSeat(d,w,j,cap,kg,k,reach,coverRadius,p){
   const span=Math.min(w,cap),mid=(d+j)/2
   const ball=Math.min((d-j)/4,w),count=Math.floor(pi*mid/ball)
   const ballV=count*pi*ball**3/6
   const innerV=annulus(mid-ball,j)*w+ballV/2
   const outerV=annulus(d,mid+ball)*w+ballV/2
   const displaced=annulus(d,j)*span
   const journalR=p.journalGapMM*.001/(kg*pi*j*w)
   const ringsR=Math.log(d/j)/(2*pi*45*w)
   const effectiveR=p.bearingEffectiveMM*.001/(kg*pi*mid*w)
   const seatR=p.bearingGapMM*.001/(kg*pi*d*span)
   const coverR=Math.max(0,Math.log(2*coverRadius/d))/(2*pi*k*cap)
   return {innerV,outerV,displaced,span,reach,journalR,ringsR,effectiveR,seatR,coverR,
     resistance:reach+journalR+ringsR+effectiveR+seatR+coverR}
 }
 // Eliminate a zero-storage, well-mixed cavity: pairwise conductances
 // G_i G_j / sum(G) preserve energy in the original 21-node solver.
 function closedAir(paths){
   const total=paths.reduce((s,q)=>s+q[1],0),edges=[]
   for(let i=0;i<paths.length;i++)for(let j=i+1;j<paths.length;j++){
     const [u,g]=paths[i],[v,h]=paths[j]
     if(g>0&&h>0)edges.push([u,v,g*h/total])
   }
   return {paths,total,edges}
 }
 function combine(links){
   const edges=new Map()
   for(const [u,v,g] of links){
     const key=Math.min(u,v)*21+Math.max(u,v),a=edges.get(key)
     if(a)a[2]+=g
     else edges.set(key,[u,v,g])
   }
   return [...edges.values()]
 }
 // Horizontal cylinder and vertical wall use film-temperature correlations.
 // Upper/lower heated faces use area / perimeter as characteristic length.
 function hNatural(shape,length,T,d){
   const film=T+d/2,nu=1.57e-5*(film/300)**1.75,Pr=.71
   const Ra=9.80665*Pr*d*length**3/(nu*nu*film)
   let Nu
   if(shape==='up'||shape==='down'){
     Nu=shape==='down'?.27*Ra**.25:Math.max(.54*Ra**.25,.15*Ra**(1/3))
     Nu=Math.max(1,Nu)
   }else{
     const cyl=shape==='cylinder'
     Nu=((cyl?.60:.825)+.387*Ra**(1/6)/(1+((cyl?.559:.492)/Pr)**(9/16))**(8/27))**2
   }
   return air(film)*Nu/length
 }
 function network(x,a,o={}){
   const p=assembly(x,a,o)
   if(!p)return null
   const detailed=o.rotorNetwork===true
   // Inherited radial winding and rotor network. The old circular frame is
   // not part of this model, so frame clearance is checked against p above.
   const b=axial.network(x,a,{...o,flangeMM:Math.max(p.flangeMM,a.g.od+10)})
   if(!b)return null
   const g=a.g,L=g.stack*.001,dz=L/3,D=p.housingMM*.001,Ds=g.od*.001
   const plate=p.flangeMM*.001,t=p.plateThicknessMM*.001,cap=p.coverMM*.001
   const shaft=p.shaftMM*.001,journal=p.journalMM*.001,ext=p.shaftExtensionMM*.001
   const front=p.frontBearingMM*.001,rear=p.rearBearingMM*.001
   if(detailed&&!(front<Ds&&rear<Ds&&p.airgapMM>0))return null
   const k=p.housingK,kp=p.plateK,kg=p.interfaceK
   const extra=(p.overhangMM+p.clearanceMM)*.001
   const lengths=[dz+extra,dz,dz+extra],shell=L+2*extra
   const caseWeights=lengths.map(s=>s/shell)
   // Remove four right triangles from the square. A 100% cut just
   // touches the inscribed circle. This is an independent approximation.
   const cut=p.cornerCut*.01*D*(1-Math.SQRT1_2)
   const frameProfile=detailed?servoShell(D,p.cornerCut):null
   const square=frameProfile?.area??(D**2-2*cut**2),perimeter=frameProfile?.perimeter??(4*(D-2*cut+Math.SQRT2*cut))
   const overlap=overlapArea(D,plate,p.cornerCut,square,detailed)
   const covered=plate**2-overlap<1e-14
   const partition=covered?pi*Ds**2/4:overlap
   const mountWall=overlap-pi*Ds**2/4,wall=square-pi*Ds**2/4
   const hole=pi*(detailed?front:shaft)**2/4,inside=partition-hole
   const coverArea=square-pi*(detailed?journal:shaft)**2/4
   const outside=plate**2-partition,innerShare=inside/(inside+outside)
   const frontal=annulus(Ds,detailed?front:shaft)
   if(!(wall>0&&outside>0&&frontal>0&&mountWall>0))return null
   const r=Math.sqrt(square/pi),radCover=meanRadius(shaft/2,r)
   const rp=Math.sqrt(partition/pi)
   const spread=Math.log(meanRadius(rp,plate/Math.sqrt(pi))/
     (partition===square?radCover:meanRadius((detailed?front:shaft)/2,rp)))/(2*pi*kp*t)
   const coverLayer=p.coverGapMM*.001/kg
   const mountLayer=(p.contactHTC==null?p.plateGapMM*.001/kg:1/p.contactHTC)/p.flangeContact
   const kContact=1/(mountLayer+cap/(2*k)+t/(2*kp))
   const endR=lengths[0]/(2*k*wall)+coverLayer/wall
   const spreadCover=Math.log(r/radCover)/(2*pi*k*cap)
   // Common contact at the frame rim. Eliminate its massless junction.
   const outer=1/(mountLayer/mountWall+cap/(k*mountWall)+t/(2*kp*mountWall))
   const lid=1/spreadCover,frame=1/endR,sum=lid+frame+outer
   const CNodes=b.CNodes.slice()
   const alloy=2790*833,plateHeat=2700*900
   for(let j=0;j<3;j++)CNodes[14+j]=lengths[j]*wall*alloy
   CNodes[17]=CNodes[18]=coverArea*cap*alloy
   CNodes[19]=inside*t*plateHeat
   CNodes[20]=outside*t*plateHeat
   const bore=(g.hollow??0)*.001
   if(!(journal>bore&&p.frontBearingMM<p.housingMM&&p.rearBearingMM<p.housingMM))return null
   CNodes[13]=7850*460*(annulus(shaft,bore)*L+annulus(journal,bore)*(2*(extra+cap)+ext))
   let bearings
   if(detailed){
     const reach=L/(4*45*annulus(shaft,bore))+(extra+cap/2)/(45*annulus(journal,bore))
     bearings=[front,rear].map((d,i)=>{
       const width=(i?p.rearWidthMM:p.frontWidthMM)*.001
       const seat=rollingSeat(d,width,journal,cap,kg,k,reach,radCover,p)
       CNodes[13]+=7850*460*seat.innerV
       CNodes[17+i]+=7850*460*seat.outerV-alloy*seat.displaced
       return seat
     })
   }
   if(!CNodes.every(v=>Number.isFinite(v)&&v>0))return null
   const C=b.C.slice()
   C[2]=CNodes[11]+CNodes[12]+CNodes[13]
   C[3]=CNodes.slice(14,19).reduce((s,v)=>s+v,0)
   C[4]=CNodes[19]+CNodes[20]
   const statorR=(g.yoke*.0005/22+p.statorGapMM*.001/kg+(D-Ds)/(4*k))/(pi*Ds*dz)
   const rotorD=b.c.Db-2*b.c.gap
   const shaftR=Math.log((rotorD+shaft)/(2*shaft))/(2*pi*22*L)+p.rotorGapMM*.001/(kg*pi*shaft*L)
   const magArea=2*CNodes[12]/(7500*450*g.magnet*.001)
   const magnetR=(g.magnet*.0005/8+p.magnetGapMM*.001/kg+g.bridge*.001/22)/magArea
   const bearingR=(diamMM,widthMM)=>{
     const width=widthMM*.001
     return L/(4*45*annulus(shaft,bore))+(extra+cap/2)/(45*annulus(journal,bore))+
       p.journalGapMM*.001/(kg*pi*journal*width)+p.bearingGapMM*.001/(kg*pi*diamMM*.001*width)
   }
   const statorEdges=[]
   for(let i=0;i<3;i++){
     statorEdges.push([8+i,14+i,1/statorR])
     if(i<2)statorEdges.push([14+i,15+i,2*k*wall/(lengths[i]+lengths[i+1])])
   }
   const fixed=[...statorEdges,[11,12,1/magnetR],[11,13,1/shaftR],
      [13,17,1/(bearings?.[0].resistance??bearingR(p.frontBearingMM,p.frontWidthMM))],
      [13,18,1/(bearings?.[1].resistance??bearingR(p.rearBearingMM,p.rearWidthMM))],
      [14,17,frame*lid/sum],[14,covered?20:19,frame*outer/sum],
      [17,19,frontal*kContact+(covered?0:lid*outer/sum)],
      [16,18,1/(endR+spreadCover)],[19,20,1/spread]]
   if(covered)fixed.push([17,20,lid*outer/sum])
   if(!fixed.every(e=>Number.isFinite(e[2])&&e[2]>0))return null
   const wireK=.2*b.diagnostic.impregnation+kg*(1-b.diagnostic.impregnation)
   const areaR=b.diagnostic.areaR-.0001/b.diagnostic.interfaceK+p.wireGapMM*.001/wireK
   if(!(areaR>0))return null
   function rotorPaths(rpm){
     const R=rotorD/2,Db=b.c.Db
     const gap=annularGap(R,b.c.gap,L,rpm,p.airPropertyC+273.15,p.gapMultiplier)
     const speed=gap.omega*R,Re=R*speed/gap.nu
     const f=Math.min(1,Math.max(0,(Re-1e5)/1.8e5))
     const Nu=(1-f)*.35*Math.sqrt(Re)+f*.0151*Re**.8
     // Separate disk and stationary-wall reference velocities. Static
     // exchange is the inherited 6 W/(m² K) natural-convection scale.
     const diskH=Math.hypot(6,Nu*gap.k/R)
     const wallH=Math.hypot(6,.664*gap.k/D*Math.sqrt(speed*p.endAirRatio*D/gap.nu)*Math.cbrt(.71))
     const rootD=Db+.002*g.slotDepth
     const rotorArea=annulus(rotorD,shaft)
     const windingArea=annulus(rootD,Db)+pi*Db*p.overhangMM*.001
     const yokeArea=annulus(Ds,rootD)
     const ends=[0,1].map(i=>closedAir([[11,diskH*rotorArea],[13,wallH*pi*journal*extra],
        [3+i,wallH*windingArea],[8+2*i,wallH*yokeArea],[14+2*i,wallH*pi*Ds*extra],
        [17+i,wallH*annulus(Ds,journal)]]))
     return {gap,diskRe:Re,diskH,wallH,ends}
   }
   function edges(rpm){
     const links=b.edges(rpm).filter(([u,v])=>(u<11&&v<11)||(!detailed&&((u===11&&v<8)||
       ((u===3||u===4||u===11)&&(v===17||v===18)))))
     for(let j=0;j<links.length;j++){
       const [u,v,w]=links[j]
       if(u<3&&v>=5&&v<=10)links[j]=[u,v,w*b.diagnostic.areaR/areaR]
     }
     if(!detailed)return [...links,...fixed]
     const q=rotorPaths(rpm)
     const gapEdges=[5,6,7].map(i=>[11,i,q.gap.G/3])
     return combine([...links,...fixed,...gapEdges,...q.ends[0].edges,...q.ends[1].edges])
   }
   const faces=[]
   function face(i,shape,width,surface,e){
     if(surface>0)faces.push({i,shape,width,surface,e})
   }
   function body(i,len,e){
     // For bolt recesses use the developed mean width of each face.
     const flat=detailed?perimeter/4:D-2*cut,diagonal=detailed?0:cut*Math.SQRT2
     const broad=2*flat*len,angled=4*diagonal*len
     const hydraulic=flat*len/(2*(flat+len))
     face(i,'vertical',flat,broad+angled/2,e)
     face(i,'up',hydraulic,broad/2+angled/4,e)
     face(i,'down',hydraulic,broad/2+angled/4,e)
   }
   for(let j=0;j<3;j++)body(14+j,lengths[j],p.emissivity)
   body(17,cap,p.coverEmissivity);body(18,cap,p.coverEmissivity)
   face(17,'vertical',D,square-overlap,p.coverEmissivity)
   face(18,'vertical',D,coverArea,p.coverEmissivity)
   face(19,'vertical',plate,inside,p.plateEmissivity)
   const plateOuter=outside+Math.max(0,plate**2-overlap)
   face(20,'vertical',plate,plateOuter+2*plate*t,p.plateEmissivity)
   const edgeWidth=plate*t/(2*(plate+t))
   face(20,'up',edgeWidth,plate*t,p.plateEmissivity)
   face(20,'down',edgeWidth,plate*t,p.plateEmissivity)
   face(13,'cylinder',journal,pi*journal*ext,.3)
   function external(z,ambient){
     const airK=ambient+273.15
     return faces.map(({i,shape,width,surface,e})=>{
       const d=z[i],hot=airK+d
       const conv=hNatural(shape,width,airK,d)*surface
       const rad=sigma*(hot**2+airK**2)*(hot+airK)*e*surface
       return [i,conv+rad,conv,rad]
     })
   }
   const c={...b.c,L,D,shell,plate,side:perimeter*shell,endFace:coverArea,face:inside+plateOuter+4*plate*t}
   const diagnostic={...b.diagnostic,interfaceK:wireK,areaR,spreading:spread,faceR:mountLayer,
     contactHTC:p.contactHTC??(p.plateGapMM?kg/(p.plateGapMM*.001):null),
     contactArea:(overlap-hole)*p.flangeContact,statorR,shaftR,magnetR,frameWallArea:wall,
     exposedArea:faces.reduce((s,v)=>s+v.surface,0),housingPerimeter:perimeter,assembly:p}
   const result={...b,C,CNodes,c,diagnostic,edges,external,caseWeights,innerShare,faces}
   if(detailed||plate<D)Object.assign(diagnostic,{overlapArea:overlap,frontExposedArea:square-overlap,
     plateFrontExposedArea:Math.max(0,plate**2-overlap)})
   if(detailed){
     Object.assign(diagnostic,{frameProfile,bearings,coverArea,plateOpeningMM:p.frontBearingMM})
     result.rotorPaths=rotorPaths
   }
   return result
 }
 function solve(req={}){
   if(!req||!assembly(req.x,req.a,req.options))return {ok:false,error:'options',time:0}
   let m
   const r=axial.solveWithNetwork(req,(x,a,o)=>m=network(x,a,o))
   if(!r.ok)return r
   const paths=m.rotorPaths?req.stages.map(s=>m.rotorPaths(s.rpm)):null
   if(paths){
     r.rotorNetwork=true
     r.diagnostic.rotorStages=paths.map(({gap,diskRe,diskH,wallH})=>({gap,diskRe,diskH,wallH}))
   }
   let last=0,convJ=0,radJ=0
   let rotorHeatJ=0
   for(const row of r.rows){
     const z=r.nodeNames.map(k=>row[k]-r.ambient)
     let conv=0,rad=0,plate=0,shaftAmbientW=0
     for(const [i,h,c,k] of m.external(z,r.ambient)){
       conv+=c*z[i];rad+=k*z[i]
       if(i===19||i===20)plate+=h*z[i]
       if(i===13)shaftAmbientW+=h*z[i]
     }
     const dt=row.time-last
     convJ+=conv*dt;radJ+=rad*dt;last=row.time
     Object.assign(row,{convectionW:conv,radiationW:rad,plateAirW:plate,convectionJ:convJ,radiationJ:radJ})
     if(paths){
       const {gap,ends}=paths[row.stage],d=m.diagnostic
       const endAir=ends.map(({paths:arms,total})=>arms.reduce((u,[j,g])=>u+g*z[j],0)/total)
       const gapToRotorW=gap.G*((z[5]+z[6]+z[7])/3-z[11])
       const endToRotorW=ends.reduce((u,{paths:arms},i)=>u+arms.slice(0,2).reduce(
         (a,[j,g])=>a+g*(endAir[i]-z[j]),0),0)
       const bearingToShaftW=d.bearings.reduce((u,q,i)=>u+(z[17+i]-z[13])/q.resistance,0)
       rotorHeatJ+=dt*(row.rotorW+gapToRotorW+endToRotorW+bearingToShaftW-shaftAmbientW)
       const stored=[11,12,13].reduce((u,i)=>u+m.CNodes[i]*(row[r.nodeNames[i]]-r.rows[0][r.nodeNames[i]]),0)
       Object.assign(row,{gapTaylor:gap.Ta,gapNu:gap.Nu,gapHTC:gap.htc,
         endAirFront:r.ambient+endAir[0],endAirRear:r.ambient+endAir[1],
         gapToRotorW,endToRotorW,bearingToShaftW,shaftAmbientW,rotorBalanceJ:rotorHeatJ-stored})
     }
   }
   return {...r,boundary:true,assembly:m.diagnostic.assembly}
 }
 const api={assembly,defaults,network,solve,nodeNames:axial.nodeNames,csv:axial.csv}
 root.PMIPMBoundary=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
