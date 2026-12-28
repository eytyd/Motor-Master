// SPDX-License-Identifier: GPL-3.0-only
// Optional thermal-only replay of prescribed currents. Requires a validated
// high-frequency loss map. Does not infer torque capability or demagnetisation.
(function(root){
 'use strict'
 const S=root.PMIPMSpeed||require('./pm-ipm-speed')
 const H=root.PMIPMThermal||require('./pm-ipm-thermal')
 const R=root.PMIPMRotorLoss||require('./pm-ipm-rotor-loss')
 const C=root.PMIPMCopper||require('./pm-ipm-copper')
 const E=root.PMIPMSteady||require('./pm-ipm-steady')
 const B=root.PMIPMBoundary||require('./pm-ipm-boundary')
 const L=root.MMPMLosses||require('./pm-losses')
 const fail=error=>({ok:false,error})
 const within=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h
 function solve({x,a,options,map,stages,initial}={}){
   if(!a?.g||!x||!map?.highFrequency||!Array.isArray(stages)||!stages.length)return fail('map')
   const o={...H.defaults(x,a),radii:map.radii,angles:map.angles,positions:map.positions,...options},g=a.g
   if(!o.boundary||!o.axial||o.cooling!=='tenv'||!R.valid(o)||!S.matchesPlan(map,{x,a,options:o})||
     !Object.entries(H.limits).every(([k,v])=>within(o[k],...v)))return fail('options')
   const mat=x.material,alpha=mat?.alpha??o.alpha,ref=mat?x.magnetTemp:o.brTemp
   const factor=1+alpha*(ref-20)/100
   if(!(factor>0&&x.br>0&&x.rpm>0)||!within(alpha,-1,1)||!within(ref,-40,250))return fail('material')
   const settings=o.lossMode==='sura350'?S.publicSheet(x):o.lossMode==='example'?L.example:o.lossMode==='project'?x.losses:null
   const cs=settings&&L.validate(settings)
   const at=S.interpolator(map),w=C.prepare(x,a,o),eq=E.prepare(x,a,o)
   if(!cs?.ok||!w.ok||!eq)return fail('loss')
   const input=[],steady=[]
   for(const s of stages){
     if(!s||!within(s.rpm,0,Math.min(3e5,x.speedLimit??3e5))||!(s.seconds>0))return fail('stage')
     if(s.off){
       if(s.rpm!==0)return fail('speed')
       input.push({seconds:s.seconds,rpm:0,heat:[0,0,0]});steady.push(null);continue
     }
     const {id,iq,rpm,seconds}=s,hz=rpm*g.poles/120,current=Math.hypot(id,iq)/Math.SQRT2
     if(!within(hz,0,x.hzLimit??3e5)||!within(id,-2e5,0)||!within(iq,0,2e5))return fail('point')
     const m=at(-id,iq)
     if(!m?.rotorB||!m.localB||current>map.identity.limit*(1+1e-10))return fail('current')
     const misc=rpm?(cs.settings.frictionTorque*Math.PI*rpm/30+cs.settings.windageRef*(rpm/3000)**3+x.otherLoss):0
     const extra=o.rotorWatts*(rpm/x.rpm)**2,share=misc*o.rotorShare/100
     function power(t){
       if(!within(t[0],-40,800)||!within(t[2],...(mat?.alphaRange??[-40,250])))return null
       const br=(1+alpha*(t[2]-20)/100)/factor
       if(!(br>0))return null
       const u=C.evaluate(w,hz,g.poles,current,t[0],m.localB,br)
       if(!u)return null
       const v=R.evaluate(m.rotorB,hz,g.poles,g.Q,o.stackingFactor,o,br)
       return [u.copper,v.spectrum.yoke+(misc-share),v.spectrum.tooth,v.rotorIron,extra+share,v.magnetLoss]
     }
     let temperature=[o.ambient,o.ambient,o.ambient],end=null
     for(let j=0;j<80;j++){
       const q=power(temperature)
       if(!q)break
       const t=eq(rpm,0,q[1]+q[2],q[3]+q[4]+q[5],()=>({ac:q[0],dc:0}),q[2],q[5])
       if(!t.ok)break
       const next=[t.coil,t.core,t.magnet]
       if(next.every((v,i)=>Math.abs(v-temperature[i])<1e-6)){
         end={coil:t.coil,core:t.core,magnet:t.magnet,balanceError:t.balanceError,sources:q};break
       }
       temperature=next.map((v,i)=>(temperature[i]+v)/2)
     }
     steady.push(end)
     input.push({rpm,seconds,heat:power})
   }
   const result=B.solve({x,a,options:o,initial,stages:input})
   return {...result,thermalOnly:true,steady}
 }
 const api={solve}
 root.PMIPMSource=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
