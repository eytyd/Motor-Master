// SPDX-License-Identifier: GPL-3.0-only
// Example: horizontal enclosed case, no fan, vertical square flange.
// Reduced network. This is a design sensitivity model, not a thermal rating.
(function(root){
 'use strict'
 const pi=Math.PI,sigma=5.670374419e-8
 const finite=Number.isFinite
 const range=(x,a,b)=>finite(x)&&x>=a&&x<=b
 function geometry(x,a,o){
   const g=a.g,D=(g.od+10)*.001,L=g.stack*.001,Db=g.bore*.001,shaft=g.shaft*.001
   const plate=(o.flangeMM??250)*.001,ep=o.emissivity??.8
   const H=(g.slotDepth-.8-(g.wedge??0)-2*(x.liner??0))*.001
   const W=(g.slotWidth-2*(x.liner??0))*.001
   if(!range(D,.012,3)||!range(plate,D,5)||!range(ep,.02,1)||![H,W,L,Db,shaft,g.gap].every(v=>finite(v)&&v>0))return null
   const end=Math.max(0,(a.mltArc??a.mlt)*.001-2*L)/2
   const shell=L+2*(.012+end/pi)
   const area=2*g.Q*L*(H+W)
   const rWs=((x.liner??0)*.001/.2+.0001/.028+W/(6*.55))/area+
     (end/(end+L))**2*end/(12*385*2*g.Q*a.turns*a.strands*pi*(a.wire*.0005)**2)
   // Core to shell via stack and contact. Shaft to shell via both bearings.
   const coreArea=pi*g.od*.001*L
   const rSC=(.5*g.yoke*.001/22+1/1500+.005/150)/coreArea
   const rBearing=(shell-L+.5*L)/(4*45*pi*(shaft*.5)**2)+1/(2*3000*pi*shaft*.012)
   const gap=g.gap*.001
   const rFlange=1/(1500*pi*D*.005)+Math.log(Math.max(1,plate/D))/(2*pi*150*.015)
   const side=pi*D*shell,endFace=pi*(D*D-shaft*shaft)/4
   const face=2*plate*plate-pi*D*D/4+4*plate*.015
   if(![side,endFace,rSC,rWs,rBearing,rFlange,face].every(q=>finite(q)&&q>0))return null
   return {D,L,Db,shell,plate,ep,rWs,rSC,rBearing,rFlange,side,endFace,face,gap}
 }
 function cooling(c,ambient,d){
   const T=ambient+273.15,film=T+d/2
   const rad=sigma*((T+d)**2+T*T)*(2*T+d)
   const k=.0263*(film/300)**.85,nu=1.57e-5*(film/300)**1.75,Pr=.71
   function natural(L,cylinder=false){
     const ra=9.80665*Pr*d*L**3/(nu**2*film)
     const num=cylinder?.60:.825,b=cylinder?.559:.492
     return k/L*(num+.387*ra**(1/6)/(1+(b/Pr)**(9/16))**(8/27))**2
   }
   const shell=(natural(c.D,true)+rad*c.ep)*c.side+(natural(c.D)+rad*c.ep)*c.endFace
   const flange=1/(c.rFlange+1/((natural(c.plate)+rad*.20)*c.face))
   return {shell,flange}
 }
 function solve(c,o,rpm,cu20,stator,rotor,extra=0){
   const bad={ok:false,error:'runaway',reason:'runaway'}
   if(!c||![rpm,cu20,stator,rotor,extra].every(v=>finite(v)&&v>=0))return bad
   const gas=.028*pi*c.Db*c.L/c.gap
   // Conduction across the annulus plus convection over the axial ends.
   const speed=rpm*pi*c.Db/60
   const gx=gas+2*pi*(c.Db*.5)**2*(6+4*Math.sqrt(speed))
   const gs=1/c.rSC,gr=1/c.rBearing,det=gs*gr+gx*(gs+gr)
   const ss=(gr+gx)/det,sr=gx/det,rr=(gs+gx)/det
   const alpha=.00393,ambient=o.ambient,f=alpha*cu20
   const feedback=f*(ss+c.rWs)
   if(!(feedback<1))return bad
   const first=(extra+cu20*(1+alpha*(ambient-20+ss*stator+sr*rotor)))/(1-feedback)
   // At fixed case temperature the DC winding feedback is linear.
   // Balance radiation and natural convection at the external surface.
   const conduct=f/(1-feedback)
   const at=d=>{
     const h=cooling(c,ambient,d)
     return (h.shell+h.flange-conduct)*d-first-stator-rotor
   }
   let lo=0,hi=1
   while(hi<1024&&at(hi)<0)hi*=2
   if(at(hi)<0)return bad
   for(let j=0;j<43;j++){const mid=(lo+hi)/2;if(at(mid)>0)hi=mid;else lo=mid}
   const rise=(lo+hi)/2,copper=first+conduct*rise
   const coreRise=rise+ss*(copper+stator)+sr*rotor,coilRise=coreRise+c.rWs*copper
   const rotorRise=rise+sr*(copper+stator)+rr*rotor
   const h=cooling(c,ambient,rise),heatRejected=rise*(h.shell+h.flange)
   return {ok:true,copper,feedback,coilRise,coreRise,rotorRise,coil:ambient+coilRise,core:ambient+coreRise,
     magnet:ambient+rotorRise,caseTemp:ambient+rise,flangeW:rise*h.flange,caseW:rise*h.shell,
     heatRejected,balanceError:heatRejected-copper-stator-rotor}
 }
 const api={geometry,cooling,solve}
 root.PMIPMHousing=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
