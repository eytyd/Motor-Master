// SPDX-License-Identifier: GPL-3.0-only
// Five thermal masses: winding, stator, rotor + shaft, case, mounting plate.
// Implicit time integration with a nonlinear external boundary. SI units.
(function(root){
 'use strict'
 const G=root.PMIPMHousing||require('./pm-ipm-housing'),section=root.MMSection||require('./pm-section')
 const pi=Math.PI
 const positive=x=>Number.isFinite(x)&&x>0
 const valid=v=>Array.isArray(v)&&v.length===3&&v.every(t=>Number.isFinite(t)&&t>=0)
 function capacities(x,a,c,fill){
   const g=a.g,shaft=g.shaft*.001,Ds=g.od*.001
   const profile=section.inserts(g)
   const mm2=pts=>Math.abs(pts.reduce((s,v,j)=>{const u=pts[(j+1)%pts.length];return s+v[0]*u[1]-v[1]*u[0]},0))/2
   const bars=(mm2(profile.bar)+(profile.second?mm2(profile.second.bar):0))*g.poles*(g.structure==='vee'?2:1)*1e-6
   const steel=7650*460*fill,al=2700*900
   const wire=pi*(a.wire*.0005)**2
   const Cu=g.Q*a.turns*a.strands*wire*.001*(a.mltArc??a.mlt)
   const slots=g.Q*(g.opening*.8+(g.slotDepth-.8)*(g.slotWidth+(g.slotShape==='trap'?g.slotBottom:g.slotWidth))/2)*1e-6
   const resin=Math.max(0,slots-2*g.Q*a.turns*a.strands*wire)*c.L
   const stator=(pi/4*(Ds**2-c.Db**2)-slots)*c.L
   const rotor=(pi/4*((c.Db-2*c.gap)**2-shaft**2)-bars)*c.L
   const caseVolume=pi/4*((c.D**2-Ds**2)*c.shell+2*(Ds**2-shaft**2)*.005)
   return [Cu*8960*385+resin*1250*1000,stator*steel,
     rotor*steel+bars*c.L*7500*450+pi/4*shaft**2*c.shell*7850*460,caseVolume*al,
     .015*(c.plate**2-pi*shaft**2/4)*al]
 }
 // Solve the symmetric positive definite heat balance. No row scaling
 // in this small system, forward elimination followed by substitution.
 function eliminate(A,b){
   for(let i=0;i<5;i++){
     if(!positive(A[i][i]))return null
     for(let j=i+1;j<5;j++){
       const t=A[j][i]/A[i][i]
       for(let k=i+1;k<5;k++)A[j][k]-=t*A[i][k]
       b[j]-=t*b[i]
     }
   }
   for(let i=4;i>=0;i--){
     for(let j=i+1;j<5;j++)b[i]-=A[i][j]*b[j]
     b[i]/=A[i][i]
   }
   return b
 }
 function solve({x,a,options:o={},stages,initial}){
   const bad=(error,time=0)=>({ok:false,error,time})
   const c=G.geometry(x,a,o),ambient=o.ambient??35,step=o.timeStep??10,fill=o.stackingFactor??.97
   if(!c||!Number.isFinite(ambient)||ambient< -40||ambient>200||!positive(step)||step>600||!positive(fill)||fill>1||
     !Array.isArray(stages)||!stages.length||stages.some(s=>!positive(s.seconds)||!(s.rpm>=0&&s.rpm<=3e5)||(!valid(s.heat)&&typeof s.heat!=='function'))||
     stages.reduce((n,s)=>n+Math.ceil(s.seconds/step),0)>10000)return bad('options')
   const C=capacities(x,a,c,fill)
   if(!C.every(positive))return bad('geometry')
   let d=initial?initial.map(v=>v-ambient):Array(5).fill(0)
   if(d.length!==5||d.some(v=>!Number.isFinite(v)||v<0||v>500))return bad('initial')
   const start=d.slice(),rows=[],limits=[o.coilLimit??130,o.coreLimit??110,o.magnetLimit??100]
   let time=0,sourceJ=0,outJ=0,firstLimit=null
   function record(stage,heat){
     const T=d.map(v=>ambient+v)
     const k=limits.findIndex((v,i)=>T[i]>v)
     if(!firstLimit&&k>=0)firstLimit={time,node:['coil','core','magnet'][k]}
     const storageJ=C.reduce((z,v,i)=>z+v*(d[i]-start[i]),0)
     rows.push({time,stage,coil:T[0],core:T[1],magnet:T[2],caseTemp:T[3],plateTemp:T[4],
       copper:heat[0],statorW:heat[1],rotorW:heat[2],sourceJ,outJ,storageJ,balanceJ:sourceJ-outJ-storageJ})
   }
   for(const [stage,s] of stages.entries()){
     const heat=z=>typeof s.heat==='function'?s.heat(z.map(v=>ambient+v)):s.heat
     const initialHeat=heat(d)
     if(!valid(initialHeat))return bad('heat',time)
     if(!stage)record(0,initialHeat)
     const gap=.028*pi*c.Db*c.L/c.gap+pi*c.Db**2/2*(6+4*Math.sqrt(s.rpm*pi*c.Db/60))
     const edges=[[0,1,1/c.rWs],[1,2,gap],[1,3,1/c.rSC],[2,3,1/c.rBearing],[3,4,1/c.rFlange]]
     const n=Math.ceil(s.seconds/step)
     for(let j=0;j<n;j++){
       const dt=Math.min(step,s.seconds-step*j)
       let z=d,residual=Infinity,load,flow
       for(let iter=0;iter<32;iter++){
         load=heat(z)
         if(!valid(load))return bad('heat',time)
         const shell=G.cooling(c,ambient,z[3]).shell
         const plate=1/(1/G.cooling(c,ambient,z[4]).flange-c.rFlange)
         const A=C.map((v,i)=>C.map((_,k)=>i===k?v/dt:0))
         const b=C.map((v,i)=>v/dt*d[i]+(load[i]??0))
         for(const [u,v,y] of edges){A[u][u]+=y;A[v][v]+=y;A[u][v]-=y;A[v][u]-=y}
         A[3][3]+=shell;A[4][4]+=plate
         const r=eliminate(A,b)
         if(!r||!r.every(v=>Number.isFinite(v)&&v>=0&&v<1000))return bad('runaway',time)
         residual=Math.max(...r.map((v,i)=>Math.abs(z[i]-v)))
         z=r;flow=z[3]*shell+z[4]*plate
         if(residual<1e-7)break
       }
       if(residual>=1e-7)return bad('iteration',time)
       d=z;time+=dt;sourceJ+=dt*(load[0]+load[1]+load[2]);outJ+=dt*flow
       record(stage,load)
     }
   }
   return {ok:true,C,ambient,firstLimit,rows}
 }
 function csv(r){
   if(!r.ok||!r.rows.length)return ''
   const keys=Object.keys(r.rows[0])
   return [keys.join(','),...r.rows.map(row=>keys.map(k=>row[k]).join(','))].join('\r\n')+'\r\n'
 }
 const api={capacities,solve,csv}
 root.PMIPMTransient=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
