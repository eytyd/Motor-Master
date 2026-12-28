// SPDX-License-Identifier: GPL-3.0-only
// Axial finite-volume extension of the enclosed 11-node IPM network.
// Three axial stations, two winding overhangs and an area-resolved mount.
// SI units. Geometry is shared with the existing transient model.
(function(root){
 'use strict'
 const housing=root.PMIPMHousing||require('./pm-ipm-housing')
 const regional=root.PMIPMThermalNetwork||require('./pm-ipm-thermal-network')
 const pi=Math.PI,finite=Number.isFinite
 const positive=x=>finite(x)&&x>0
 const between=(x,l,h)=>finite(x)&&x>=l&&x<=h
 const valid=(v,n)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(x=>finite(x)&&x>=0)
 const nodeNames=Object.freeze([
   'slotFront','slotMiddle','slotRear','endFront','endRear',
   'toothFront','toothMiddle','toothRear','yokeFront','yokeMiddle','yokeRear',
   'rotorCore','magnet','shaft','caseFront','caseMiddle','caseRear',
   'frontCover','rearCover','plateInner','plateOuter'
 ])
 const N=nodeNames.length
 const old11=[0,0,0,1,1,2,2,2,3,3,3,4,5,6,7,7,7,8,9,10,10]
 const old5=old11.map(i=>[0,0,1,1,2,2,2,3,3,3,4][i])
 const localChecks=[0,1,2,3,4,5,6,7,8,9,10,12]
 const mean=(z,i)=>(z[i]+z[i+1]+z[i+2])/3
 const split=v=>[v/3,v/3,v/3]
 function contacts(o){
   const impregnation=o.impregnation??1,flangeContact=o.flangeContact??1,contactHTC=o.contactHTC??1500
   if(!between(impregnation,0,1)||!between(flangeContact,.01,1)||!between(contactHTC,1,1e6))return null
   return {impregnation,flangeContact,contactHTC}
 }
 function network(x,a,o={}){
   const b=regional.network(x,a,o),k=contacts(o)
   if(!b||!k)return null
   const {c,ratio,CNodes:V,statorShare,pmShare}=b
   const {L,D,Db,plate,shell,gap}=c,g=a.g
   const shaft=g.shaft*.001,Ds=g.od*.001,Dr=Db-2*gap
   const stack=o.stackingFactor??.97,dz=L/3,extra=(shell-L)/2
   const lengths=[dz+extra,dz,dz+extra]
   const caseWeights=lengths.map(v=>v/shell)
   const plateArea=plate**2-pi*shaft**2/4
   const inside=pi/4*(D**2-shaft**2),outside=plateArea-inside
   const innerShare=inside/plateArea
   const CNodes=[...split(V[0]),V[1]/2,V[1]/2,...split(V[2]),...split(V[3]),
     V[4],V[5],V[6],...caseWeights.map(f=>V[7]*f),V[8],V[9],
     V[10]*innerShare,V[10]*(1-innerShare)]
   if(!CNodes.every(positive))return null
   // Copper cylinders in a dielectric. Use gross slot occupancy including
   // insulation, resin and the throat, independent of any reference solver.
   const copper=2*g.Q*a.turns*a.strands*pi*(a.wire*.0005)**2
   const resin=(V[0]/L-copper*8960*385)/(1250*1000)
   const phi=copper/(copper+resin),ku=385,ke=.2,ka=150
   const transverse=ke*(ku+ke+phi*(ku-ke))/(ku+ke-phi*(ku-ke))
   const liner=(x.liner??0)*.001
   const w=g.slotWidth*.001,bottom=(g.slotShape==='trap'?g.slotBottom:g.slotWidth)*.001
   const H=(g.slotDepth-.8-(g.wedge??0))*.001-2*liner
   const slotFace=2*g.Q*H*dz,slotBase=g.Q*(bottom-2*liner)*dz
   // Parallel wetted/dry patches across a nominal 0.1 mm interface.
   const interfaceK=ke*k.impregnation+.028*(1-k.impregnation)
   const areaR=liner/ke+.0001/interfaceK+((w+bottom)/2-2*liner)/(6*transverse)
   const axialFe=1/(stack/22+(1-stack)/ke)
   const leg=L*(1/ratio-1)
   // A mean end-turn node collects a symmetric, uniformly heated arc.
   // Its two half-arcs each have mean-to-root distance leg / 6.
   const overhang=ku*copper/(dz/2+leg/6)
   const rim=pi/4*(D**2-Ds**2),cover=inside-rim
   const radius=(l,h)=>2/3*(h*h+h*l+l*l)/(h+l)
   const r1=radius(shaft/2,D/2),r2=radius(D/2,plate/Math.sqrt(pi))
   const spreading=Math.log(r2/r1)/(2*pi*ka*.015)
   const faceR=1/(k.flangeContact*k.contactHTC)
   const normalCover=cover/(faceR+(.005+.015)/(2*ka))
   const normalRim=rim/(faceR+(.005+.015/2)/ka)
   // Eliminate the zero-capacity rim junction. Its three branches share
   // one path through the shell and distinct contact areas on the plate.
   const shellEnd=ka*rim/(lengths[0]/2)
   const lid=2*pi*ka*.005/Math.log(D/2/radius(shaft/2,Ds/2))
   const sum=shellEnd+lid+normalRim
   const fixed=[
     [0,3,overhang],[2,4,overhang],
     [14,17,shellEnd*lid/sum],[14,19,shellEnd*normalRim/sum],
     [17,19,normalCover+lid*normalRim/sum],[16,18,shellEnd*lid/(shellEnd+lid)],
     [19,20,1/spreading]]
   const old=b.edges(0)
   const link=(i,j)=>old.find(([u,v])=>u===i&&v===j)?.[2]
   const teethArea=V[2]/(L*7650*460*stack),yokeArea=V[3]/(L*7650*460*stack)
   for(let i=0;i<3;i++){
     fixed.push([i,5+i,slotFace/areaR],[i,8+i,slotBase/areaR],
       [5+i,8+i,link(2,3)/3],[8+i,14+i,link(3,7)/3],[11,5+i,link(4,2)/3])
     if(i<2)fixed.push([i,i+1,ku*copper/dz],[5+i,6+i,axialFe*teethArea/dz],
       [8+i,9+i,axialFe*yokeArea/dz],[14+i,15+i,2*ka*rim/(lengths[i]+lengths[i+1])])
   }
   fixed.push([11,12,link(4,5)],[11,13,link(4,6)],[13,17,link(6,8)],[13,18,link(6,9)])
   if(!fixed.every(e=>positive(e[2])))return null
   const rotorEnd=pi/4*(Dr**2-shaft**2),endArea=pi/4*((Db+.002*g.slotDepth)**2-Db**2)
   function edges(rpm){
     const h=6+4*Math.sqrt(pi*Dr*rpm/60)
     return [...fixed,[11,17,h*rotorEnd],[11,18,h*rotorEnd],[3,17,h*endArea],[4,18,h*endArea]]
   }
   const sides=caseWeights.map(f=>({...c,side:c.side*f,endFace:0}))
   const back={...c,side:0}
   // The outer annulus sees two free faces and the edge. The central
   // annulus has one free face. Contact and spreading are already explicit.
   const plates=[inside,2*outside+4*plate*.015].map(face=>({...c,face,rFlange:0}))
   function external(z,ambient){
     return [[14,housing.cooling(sides[0],ambient,z[14]).shell],
       [15,housing.cooling(sides[1],ambient,z[15]).shell],
       [16,housing.cooling(sides[2],ambient,z[16]).shell],
       [18,housing.cooling(back,ambient,z[18]).shell],
       [19,housing.cooling(plates[0],ambient,z[19]).flange],
       [20,housing.cooling(plates[1],ambient,z[20]).flange]]
   }
   const diagnostic={...k,areaR,interfaceK,transverse,axialFe,faceR,spreading,
     contactArea:inside*k.flangeContact,slotFill:phi}
   return {C:b.C.slice(),CNodes,nodeNames,c,ratio,statorShare,pmShare,edges,external,
     caseWeights,innerShare,diagnostic}
 }
 // Symmetric positive definite backward-Euler system.
 function eliminate(A,b){
   for(let i=0;i<N;i++){
     if(!positive(A[i][i]))return null
     for(let j=i+1;j<N;j++){
       const k=A[j][i]/A[i][i]
       if(k===0)continue
       for(let l=i+1;l<N;l++)A[j][l]-=k*A[i][l]
       b[j]-=k*b[i]
     }
   }
   for(let i=N-1;i>=0;i--){
     for(let j=i+1;j<N;j++)b[i]-=A[i][j]*b[j]
     b[i]/=A[i][i]
   }
   return b
 }
 function solve(req={}){return solveWithNetwork(req,network)}
 // Alternate physical boundaries share the 21-node balances and time grid.
 function solveWithNetwork(req={},factory=network){
   const {x,a,options:o={},stages,initial}=req||{}
   const bad=(error,time=0)=>({ok:false,error,time})
   if(!o||typeof o!=='object')return bad('options')
   const ambient=o.ambient??35,step=o.timeStep??10,fill=o.stackingFactor??.97
   const limits=[o.coilLimit??130,o.coreLimit??110,o.magnetLimit??100]
   if(!between(ambient,-40,200)||!positive(step)||step>600||!positive(fill)||fill>1||!limits.every(finite)||!contacts(o)||
      !Array.isArray(stages)||!stages.length||Array.from(stages).some(s=>!s||!positive(s.seconds)||!between(s.rpm,0,300000)||
       (!valid(s.heat,3)&&!valid(s.heat,6)&&typeof s.heat!=='function'&&!(s.heat==null&&valid(s.sources,6)))||
       (s.sources!=null&&!valid(s.sources,6)))||
      stages.reduce((n,s)=>n+Math.ceil(s.seconds/step),0)>10000)return bad('options')
   const m=typeof factory==='function'?factory(x,a,o):null
   if(!m)return bad('geometry')
   const {CNodes:C,ratio,caseWeights:f,innerShare:r}=m
   if(initial!=null&&(!Array.isArray(initial)||![5,11,N].includes(initial.length)||
     !Array.from(initial).every(v=>between(v,ambient,ambient+500))))return bad('initial')
   const start=initial==null?Array(N).fill(0):(initial.length===N?initial:
     (initial.length===5?old5:old11).map(i=>initial[i])).map(v=>v-ambient)
   let d=start.slice(),firstLimit=null,firstLocalLimit=null,time=0,sourceJ=0,outJ=0
   const rows=[]
   const temperatures=z=>[ratio*mean(z,0)+(1-ratio)*(z[3]+z[4])/2,mean(z,8),z[12],
     f[0]*z[14]+f[1]*z[15]+f[2]*z[16],r*z[19]+(1-r)*z[20]].map(v=>ambient+v)
   function record(stage,heat){
     const temp=temperatures(d)
     const k=limits.findIndex((v,i)=>temp[i]>v)
     if(!firstLimit&&k>=0)firstLimit={time,node:['coil','core','magnet'][k]}
     const local=localChecks.find(i=>ambient+d[i]>limits[old5[i]])
     if(!firstLocalLimit&&local!=null)firstLocalLimit={time,node:nodeNames[local]}
     const storageJ=C.reduce((z,v,i)=>z+v*(d[i]-start[i]),0)
     const row={time,stage,coil:temp[0],core:temp[1],magnet:temp[2],caseTemp:temp[3],plateTemp:temp[4],
       copper:heat[0],statorW:heat[1],rotorW:heat[2],sourceJ,outJ,storageJ,balanceJ:sourceJ-outJ-storageJ,
       slotCoil:ambient+mean(d,0),endCoil:ambient+(d[3]+d[4])/2,tooth:ambient+mean(d,5),
       rotorCore:ambient+d[11],shaft:ambient+d[13],frontCover:ambient+d[17],rearCover:ambient+d[18]}
     for(let i=0;i<N;i++)row[nodeNames[i]]=ambient+d[i]
     rows.push(row)
   }
   const totals=v=>[v[0],v[1]+v[2],v[3]+v[4]+v[5]]
   for(const [stage,s] of stages.entries()){
     function source(z){
       const v=typeof s.heat==='function'?s.heat(temperatures(z)):s.heat??s.sources
       if(!valid(v,3)&&!valid(v,6))return null
       const q=v.length===6?v:s.sources
       if(v.length===6&&s.sources!=null&&v.some((e,i)=>e!==s.sources[i]))return null
       const w=q?totals(q):v
       if(!valid(w,3)||v.length===3&&q&&w.some((e,i)=>Math.abs(v[i]-e)>1e-8*Math.max(1,e)))return null
       const [cu,st,ro]=w
       const tooth=q?.[2]??st*m.statorShare,pm=q?.[5]??ro*m.pmShare
       const end=cu*(1-ratio)/2
       return {w,power:[...split(cu*ratio),end,end,...split(tooth),...split(st-tooth),ro-pm,pm]}
     }
     const init=source(d)
     if(!init)return bad('heat',time)
     if(stage===0)record(0,init.w)
     const edges=m.edges(s.rpm)
     const n=Math.ceil(s.seconds/step)
     for(let j=0;j<n;j++){
       const dt=Math.min(step,s.seconds-j*step)
       if(!positive(dt))return bad('options',time)
       const base=C.map((v,i)=>C.map((_,k)=>i===k?v/dt:0))
       for(const [u,v,y] of edges){
         base[u][u]+=y;base[v][v]+=y;base[u][v]-=y;base[v][u]-=y
       }
       let z=d,delta=Infinity,load,flow
       for(let i=0;i<40;i++){
         load=source(z)
         if(!load)return bad('heat',time)
         const A=base.map(row=>row.slice())
         const b=C.map((v,k)=>v/dt*d[k]+(load.power[k]??0))
         const ext=m.external(z,ambient)
         for(const [j,y] of ext)A[j][j]+=y
         const next=eliminate(A,b)
         if(!next||!next.every(v=>between(v,0,1000)))return bad('runaway',time)
         delta=Math.max(...next.map((v,k)=>Math.abs(v-z[k])))
         z=next;flow=ext.reduce((s,[k,y])=>s+y*z[k],0)
         if(delta<1e-7)break
       }
       if(delta>=1e-7)return bad('iteration',time)
       d=z;time+=dt;sourceJ+=dt*(load.w[0]+load.w[1]+load.w[2]);outJ+=dt*flow
       record(stage,load.w)
     }
   }
   return {ok:true,axial:true,C:m.C,CNodes:C,nodeNames,ambient,firstLimit,firstLocalLimit,
     final:d.map(v=>v+ambient),diagnostic:m.diagnostic,rows}
 }
 const api={solve,solveWithNetwork,eliminate,network,nodeNames,csv:regional.csv}
 root.PMIPMAxial=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
