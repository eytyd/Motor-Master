// SPDX-License-Identifier: GPL-3.0-only
// Transient thermal network of an enclosed, flange-mounted IPM.
// All geometry is converted to SI. No data from a thermal reference solve.
(function(root){
 'use strict'
 const housing=root.PMIPMHousing||require('./pm-ipm-housing')
 const section=root.MMSection||require('./pm-section')
 const pi=Math.PI,finite=Number.isFinite
 const positive=x=>finite(x)&&x>0
 const between=(x,l,h)=>finite(x)&&x>=l&&x<=h
 const valid=(v,n)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(x=>finite(x)&&x>=0)
 const nodeNames=Object.freeze(['slotCoil','endCoil','tooth','core','rotorCore','magnet','shaft','caseTemp','frontCover','rearCover','plateTemp'])
 const N=nodeNames.length
 function area(poly){
   let a=0
   for(let i=0;i<poly.length;i++){
     const [x,y]=poly[i],[u,v]=poly[(i+1)%poly.length]
     a+=x*v-y*u
   }
   return Math.abs(a)*.5e-6
 }
 // Volumetric heat capacities in J/(m³ K), conductivities in W/(m K).
 function network(x,a,o={}){
   const g=a?.g,fill=o.stackingFactor??.97
   if(!x||g?.rotor!=='inner'||!['flat','vee'].includes(g?.structure)||
     ![a.turns,a.strands,a.wire,g.magnet,g.yoke,g.Q,g.poles,g.slotDepth,g.opening].every(positive)||
     !between(x.liner??0,0,10)||!positive(fill)||fill>1)return null
   const c=housing.geometry(x,a,o)
   if(!c||section.checkSlot(g))return null
   const p=section.inserts(g)
   if(!p||typeof p==='string')return null
   const {L,Db,D,shell,plate,gap}=c
   const Ds=g.od*.001,shaft=g.shaft*.001,bore=(g.hollow??0)*.001,Dr=Db-2*gap
   const turn=(a.mltArc??a.mlt)*.001,leg=turn/2-L,ratio=2*L/turn
   if(!(0<=bore&&bore<shaft&&shaft<Dr&&positive(leg)))return null
   const liner=(x.liner??0)*.001,wedge=(g.wedge??0)*.001
   const depth=g.slotDepth*.001,H=depth-.0008
   const w=g.slotWidth*.001,base=g.slotShape==='trap'?g.slotBottom*.001:w
   const yoke=g.yoke*.001,rootD=Db+2*depth
   const cut=g.slotShape==='u'?(4-pi)*w*w/8:0
   const cavity=g.Q*(H*(w+base)/2-cut+g.opening*.0000008)
   const turns=g.Q*a.turns*a.strands,wire=pi*(a.wire*.0005)**2
   const cu=turns*wire
   const resin=cavity-2*cu
   const teeth=pi/4*(rootD**2-Db**2)-cavity
   const back=pi/4*(Ds**2-rootD**2)
   const pieces=g.poles*(g.structure==='vee'?2:1)
   const layers=p.second?[p,p.second]:[p]
   const bars=pieces*layers.reduce((s,q)=>s+area(q.bar),0)
   // Exact void area for each layer, including tapered and filleted tips.
   const pockets=bars+pieces*layers.reduce((s,q)=>s+(q.airLength??0)*g.magnet*1e-6,0)
   const rotor=pi/4*(Dr**2-shaft**2)-pockets
   const shaftArea=pi/4*(shaft**2-bore**2)
   const steel=7650*460*fill,al=2700*900,copper=8960*385
   const cap=pi/4*(Ds**2-shaft**2)*.005*al
   const C=[2*cu*L*copper+resin*L*1250*1000,2*cu*leg*copper,
     teeth*L*steel,back*L*steel,rotor*L*steel,bars*L*7500*450,
     shaftArea*shell*7850*460,pi/4*(D**2-Ds**2)*shell*al,
     cap,cap,.015*(plate**2-pi*shaft**2/4)*al]
   if(!C.every(positive)||!between(resin,0,cavity))return null
   const A=[C[0]+C[1],C[2]+C[3],C[4]+C[5]+C[6],C[7]+C[8]+C[9],C[10]]
   // A uniform radial heat source has a mean path one third of the
   // half-width. Liner and effective contact layer are in series.
   const bundle=(w+base)/2-2*liner
   const wall=liner/.2+.0001/.028+bundle/(6*.55)
   const sides=2*g.Q*L*(H-wedge-2*liner),bottom=g.Q*L*(base-2*liner)
   const gates=2*bars*L/(g.magnet*.001)
   const face=g.magnet*.0005/8+.0001/.2+g.bridge*.001/22
   const coreContact=Math.log((Dr+shaft)/(2*shaft))/(2*pi*22*L)+1/(1500*pi*shaft*L)
   // One path to each bearing. The shaft mass has its own node.
   const bearing=(shell-L/2)/(2*45*shaftArea)+1/(3000*pi*shaft*.012)
   const rim=pi/4*(D**2-Ds**2),cover=150*rim/(shell/2-L/4)
   const staticEdges=[
     [0,1,12*385*cu/(leg+L)],[0,2,sides/wall],[0,3,bottom/wall],
     [2,3,22*L*teeth/depth/((depth+yoke)/2)],[3,7,1/c.rSC],
     [4,5,gates/face],[4,6,1/coreContact],[6,8,1/bearing],[6,9,1/bearing],
     [7,8,cover],[7,9,cover],[8,10,1/c.rFlange]]
   if(!positive(bundle)||!staticEdges.every(e=>positive(e[2])))return null
   // Rotating surface area and the exposed overhang band facing each cover.
   const rotorFace=pi/4*(Dr**2-shaft**2)
   const endFace=pi/4*(rootD**2-Db**2)
   const airGap=2*pi*.028*L/Math.log(Db/Dr)
   function edges(rpm){
     const h=6+4*Math.sqrt(pi*Dr*rpm/60)
     return [...staticEdges,[4,2,airGap],[4,8,h*rotorFace],[4,9,h*rotorFace],
       [1,8,h*endFace],[1,9,h*endFace]]
   }
   return {C:A,CNodes:C,c,ratio,edges,statorShare:teeth/(teeth+back),pmShare:bars/(bars+rotor)}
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
 function solve(req={}){
   const {x,a,options:o={},stages,initial}=req||{}
   const bad=(error,time=0)=>({ok:false,error,time})
   if(!o||typeof o!=='object')return bad('options')
   const ambient=o.ambient??35,step=o.timeStep??10,fill=o.stackingFactor??.97
   const limits=[o.coilLimit??130,o.coreLimit??110,o.magnetLimit??100]
   if(!between(ambient,-40,200)||!positive(step)||step>600||!positive(fill)||fill>1||!limits.every(finite)||
      !Array.isArray(stages)||!stages.length||Array.from(stages).some(s=>!s||!positive(s.seconds)||!between(s.rpm,0,300000)||
       (!valid(s.heat,3)&&typeof s.heat!=='function'&&!(s.heat==null&&valid(s.sources,6)))||
       (s.sources!=null&&!valid(s.sources,6)))||
      stages.reduce((n,s)=>n+Math.ceil(s.seconds/step),0)>10000)return bad('options')
   const m=network(x,a,o)
   if(!m)return bad('geometry')
   const {CNodes:C,c,ratio}=m
   const side={...c,endFace:0},end={...c,side:0}
   const expand=[0,0,1,1,2,2,2,3,3,3,4]
   if(initial!=null&&(!Array.isArray(initial)||![5,N].includes(initial.length)||
     !Array.from(initial).every(v=>between(v,ambient,ambient+500))))return bad('initial')
   let d=initial?(initial.length===N?initial:expand.map(i=>initial[i])).map(v=>v-ambient):Array(N).fill(0)
   const start=d.slice(),rows=[]
   const temperatures=z=>[ratio*z[0]+(1-ratio)*z[1],z[3],z[5],z[7],z[10]].map(v=>ambient+v)
   let time=0,sourceJ=0,outJ=0,firstLimit=null,firstLocalLimit=null
   function record(stage,heat){
     const [coil,core,magnet,caseTemp,plateTemp]=temperatures(d)
     const k=limits.findIndex((v,i)=>[coil,core,magnet][i]>v)
     if(!firstLimit&&k>=0)firstLimit={time,node:['coil','core','magnet'][k]}
     const local=[0,1,2,3,5].find(i=>ambient+d[i]>limits[expand[i]])
     if(!firstLocalLimit&&local!=null)firstLocalLimit={time,node:nodeNames[local]}
     const storageJ=C.reduce((z,v,i)=>z+v*(d[i]-start[i]),0)
     rows.push({time,stage,coil,core,magnet,caseTemp,plateTemp,copper:heat[0],statorW:heat[1],rotorW:heat[2],
       sourceJ,outJ,storageJ,balanceJ:sourceJ-outJ-storageJ,
       slotCoil:ambient+d[0],endCoil:ambient+d[1],tooth:ambient+d[2],rotorCore:ambient+d[4],
       shaft:ambient+d[6],frontCover:ambient+d[8],rearCover:ambient+d[9]})
   }
   for(const [stage,s] of stages.entries()){
     const regional=s.sources
     const sum=regional?[regional[0],regional[1]+regional[2],regional[3]+regional[4]+regional[5]]:null
     function source(z){
       const w=typeof s.heat==='function'?s.heat(temperatures(z)):s.heat??sum
       if(!valid(w,3)||sum&&sum.some((v,i)=>Math.abs(w[i]-v)>1e-8*Math.max(1,v)))return null
       return sum??w
     }
     const init=source(d)
     if(!init)return bad('heat',time)
     if(stage===0)record(0,init)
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
         const [cu,st,ro]=load
         const tooth=regional?.[2]??st*m.statorShare,pm=regional?.[5]??ro*m.pmShare
         const q=[cu*ratio,cu*(1-ratio),tooth,regional?.[1]??st-tooth,
           regional?regional[3]+regional[4]:ro-pm,pm]
         const A=base.map(row=>row.slice())
         const b=C.map((v,k)=>v/dt*d[k]+(q[k]??0))
         // Only the rear end face is exposed. The front cover touches the plate.
         const shell=housing.cooling(side,ambient,z[7]).shell
         const back=housing.cooling(end,ambient,z[9]).shell
         const plate=1/(1/housing.cooling(c,ambient,z[10]).flange-c.rFlange)
         A[7][7]+=shell;A[9][9]+=back;A[10][10]+=plate
         const next=eliminate(A,b)
         if(!next||!next.every(v=>between(v,0,1000)))return bad('runaway',time)
         delta=Math.max(...next.map((v,k)=>Math.abs(v-z[k])))
         z=next;flow=z[7]*shell+z[9]*back+z[10]*plate
         if(delta<1e-7)break
       }
       if(delta>=1e-7)return bad('iteration',time)
       d=z;time+=dt;sourceJ+=dt*(load[0]+load[1]+load[2]);outJ+=dt*flow
       record(stage,load)
     }
   }
   return {ok:true,C:m.C,CNodes:C,nodeNames,ambient,firstLimit,firstLocalLimit,final:d.map(v=>v+ambient),rows}
 }
 function csv(r){
   if(!r?.ok||!r.rows.length)return ''
   const keys=Object.keys(r.rows[0])
   return [keys.join(','),...r.rows.map(row=>keys.map(k=>row[k]).join(','))].join('\r\n')+'\r\n'
 }
 const api={solve,csv,network,nodeNames}
 root.PMIPMThermalNetwork=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
