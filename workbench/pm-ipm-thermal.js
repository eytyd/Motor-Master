// SPDX-License-Identifier: GPL-3.0-only
// Continuous, fixed-geometry IPM operation with a three-node steady-state
// thermal balance. All thermal resistances and limits are study inputs.
// No temperature-dependent magnet coercivity is inferred from grade names.
(function(root){
 'use strict'
 const S=root.PMIPMSpeed||require('./pm-ipm-speed.js')
 const P=root.MMPMIPM||require('./pm-ipm.js')
 const L=root.MMPMLosses||require('./pm-losses.js')
 const {PI:pi,SQRT2:s2}=Math,finite=Number.isFinite,alphaCu=.00393
 const inRange=(v,l,h)=>finite(v)&&v>=l&&v<=h
 const fail=(reason,fields={})=>({ok:false,reason,error:reason,...fields})
 const limits=Object.freeze({
   ambient:[-40,200],coilLimit:[1,250],coreLimit:[1,250],magnetLimit:[1,250],
   rWs:[.001,50],rSa:[.001,50],rSr:[.001,50],rRa:[.001,50],rotorShare:[0,100],
   rotorWatts:[0,1e6],fieldLimit:[0,5000],brTemp:[-40,250],alpha:[-1,1],
   maxRpm:[1,300000],phaseLimit:[.001,1e5],bus:[.1,3000],reserve:[0,40],
   points:[3,81],resolution:[16,96],stackingFactor:[.9,1]
 })
 function defaults(x,a){
   return {...S.defaults(x,a),source:'circuit',lossMode:x.losses?'project':'example',points:13,resolution:16,
     ambient:35,coilLimit:130,coreLimit:110,magnetLimit:100,
     rWs:.6,rSa:.8,rSr:1.5,rRa:3.5,rotorShare:50,rotorWatts:0,fieldLimit:0,
     brTemp:x.magnetTemp??20,alpha:x.material?.alpha??-.1,stackingFactor:.95,fieldLoss:false}
 }
 // Eliminate Tw exactly, including the positive slope of DC copper loss.
 // The remaining inverse maps two heat injections to stator and rotor rises.
 function balance(o,cu20,statorHeat,rotorHeat,extra=0){
   if(!o||![cu20,statorHeat,rotorHeat,extra].every(v=>finite(v)&&v>=0)||
      !['ambient','rWs','rSa','rSr','rRa'].every(k=>inRange(o[k],...limits[k])))return fail('options')
   const gs=1/o.rSa,gr=1/o.rRa,gx=1/o.rSr,det=gs*gr+gx*(gs+gr)
   const ss=(gr+gx)/det,rr=(gs+gx)/det,sr=gx/det
   const feedback=cu20*alphaCu*(ss+o.rWs)
   if(!(feedback<1))return fail('runaway',{feedback})
   const copper=(cu20*(1+alphaCu*(o.ambient-20+ss*statorHeat+sr*rotorHeat))+extra)/(1-feedback)
   const coreRise=ss*(copper+statorHeat)+sr*rotorHeat
   const rotorRise=sr*(copper+statorHeat)+rr*rotorHeat
   const coilRise=coreRise+o.rWs*copper
   const heatRejected=coreRise*gs+rotorRise*gr
   const balanceError=heatRejected-(copper+statorHeat+rotorHeat)
   if(![coilRise,coreRise,rotorRise,balanceError].every(finite))return fail('runaway')
   return {ok:true,copper,feedback,coilRise,coreRise,rotorRise,
     coil:o.ambient+coilRise,core:o.ambient+coreRise,magnet:o.ambient+rotorRise,heatRejected,balanceError}
 }
 // Fixed source network for controlled comparisons, including the
 // contribution of temperature-independent winding heat.
 function forced(o,watts){
   if(!Array.isArray(watts)||watts.length!==3)return fail('options')
   return balance(o,0,watts[1],watts[2],watts[0])
 }
 function hotCopper(b,cu20,s,r,hz,I,localB,brScale,tooth,pm){
   const {o,wind,cu,g}=b
   if(b.steady)return b.steady(120*hz/g.poles,cu20,s,r,wind?T=>cu.evaluate(wind,hz,g.poles,I,T,localB,brScale):null,tooth,pm)
   const network=extra=>b.housing?b.housingAPI.solve(b.housing,o,120*hz/g.poles,cu20,s,r,extra):balance(o,cu20,s,r,extra)
   if(!wind)return network(0)
   const at=T=>cu.evaluate(wind,hz,g.poles,I,T,localB,brScale)
   const base=network(0)
   if(!base.ok)return base
   // Enclose the solution. At constant field the AC increment falls
   // with copper conductivity. Keep the positive DC feedback exact.
   const first=at(base.coil)
   if(!first)return fail('mapRange')
   let l=0,u=first.ac,v=u,out=base,loss=first
   for(let i=0;i<35;i++){
     out=network(v)
     if(!out.ok)return out
     loss=at(out.coil)
     if(!loss)return fail('mapRange')
     const d=v-loss.ac
     if(Math.abs(d)<1e-7*Math.max(1,v))return {...out,dcCopper:loss.dc,acCopper:v,seriesAC:loss.series,dragAC:loss.drag,
       skin:loss.skin,proximity:loss.eddy,circulating:loss.circulating,phaseR:loss.R,acResidual:d}
     if(d>0)u=v;else l=v
     const next=loss.ac
     v=i<6&&next>l&&next<u?next:(l+u)/2
   }
   return fail('iteration')
 }
 function mapOptions(map){
   if(!map?.identity)return null
   const {radii,angles,positions,stackingFactor}=map
   const annular=map.format==='IPM-FEM-0.33',graded=annular||map.format==='IPM-FEM-0.32',precision=graded||map.format==='IPM-FEM-0.31',adaptive=precision||map.format==='IPM-FEM-0.30',hf=adaptive||map.format==='IPM-FEM-0.29',timeDomain=hf||map.format==='IPM-FEM-0.28',spectral=timeDomain||map.format==='IPM-FEM-0.27',rotorField=spectral||map.format==='IPM-FEM-0.26',slotField=rotorField||map.format==='IPM-FEM-0.25'
   return {radii,angles,positions,stackingFactor,phaseLimit:map.identity.limit,source:'fem',fieldLoss:slotField||map.format==='IPM-FEM-0.24',
     slotField,...(annular?{annular:true,meshGuard:true}:{}),...(graded?{graded:true}:{}),...(precision?{precision:true,punch:map.punch}:{}),...(adaptive?{adaptive:true,rotorNetwork:true}:{}),...(hf?{highFrequency:true,boundary:true}:{}),acMode:slotField?'slot':'off',arcEnd:slotField,rotorField,harmonicLimit:rotorField&&!spectral,...(timeDomain?{axial:true,timeDomain}:{}),...(spectral?{spectral:true,network11:true}:{})}
 }
 function prepare(req){
   const {x,a,map}=req||{},g=a?.g
   if(!x||!['flat','vee'].includes(g?.structure)||a.control!=='foc'||g.rotor!=='inner'||
      ![x.rpm,x.br,a.resistance,x.jMax,x.util,x.driveEff,a.branch,a.strands,a.wire].every(v=>finite(v)&&v>0))return fail('geometry')
   const base=defaults(x,a),o={...base,...req.options}
   if(!Object.keys(limits).every(k=>inRange(o[k],...limits[k]))||
      !Number.isInteger(o.points)||!Number.isInteger(o.resolution)||
      !['project','example','sura350'].includes(o.lossMode)||!['circuit','fem'].includes(o.source)||typeof o.fieldLoss!=='boolean'||
      o.fieldLoss&&o.source!=='fem'||
      Math.min(o.coilLimit,o.magnetLimit,o.coreLimit)<=o.ambient)return fail('options')
   if(x.material){
     o.alpha=x.material.alpha;o.brTemp=x.magnetTemp
     if(!inRange(o.alpha,-1,1)||!inRange(o.brTemp,-40,250))return fail('material')
   }
   const den=1+o.alpha*(o.brTemp-20)/100
   if(!(den>0))return fail('material')
   if(o.cooling!=null&&!['fixed','tenv'].includes(o.cooling))return fail('options')
   const housingAPI=o.cooling==='tenv'?(root.PMIPMHousing||require('./pm-ipm-housing')):null
   const housing=housingAPI?.geometry(x,a,o)
   // A partially overlapping plate is resolved by the assembly network.
   // The older circular model requires the plate to cover the entire shell.
   const steady=o.boundary&&housingAPI?(root.PMIPMSteady||require('./pm-ipm-steady')).prepare(x,a,o):null
   if(housingAPI&&(o.boundary?(!steady||!o.axial):!housing))return fail('housing')
   if(!inRange(o.fluxOffset??0,-500,500)||o.fluxOffset&&o.source!=='fem')return fail('options')
   const modern=o.arcEnd||o.slotField||o.acMode!=null&&o.acMode!=='off'
   const cu=modern?(root.PMIPMCopper||require('./pm-ipm-copper')):null
   const rotorAPI=o.rotorField?(root.PMIPMRotorLoss||require('./pm-ipm-rotor-loss')):null
   if(rotorAPI&&(!o.slotField||!rotorAPI.valid(o))||o.harmonicLimit&&!rotorAPI)return fail('options')
   const wind=cu?.prepare(x,a,o)
   if(modern&&(!wind?.ok||o.slotField&&o.source!=='fem'))return fail('ac')
   const br20=x.br/den,R20=wind?.R20??a.R20??a.resistance/(1+alphaCu*(x.temp-20))
   if(!(R20>0&&finite(R20)))return fail('geometry')
   const lossSettings=o.lossMode==='example'?L.example:o.lossMode==='sura350'?S.publicSheet(x):x.losses
   if(!lossSettings)return fail('loss')
   const cfg=L.validate(lossSettings)
   if(!cfg.ok)return fail('loss')
   const available=o.bus*x.util/100/s2*(1-o.reserve/100)
   const phase=Math.min(o.phaseLimit,base.phaseLimit)
   const options={...o,loads:2}
   let interp=null
   if(o.source==='fem'){
     if(!map?.identity||map.stackingFactor!==o.stackingFactor||o.fieldLoss!==mapOptions(map).fieldLoss||!!o.slotField!==mapOptions(map).slotField)return fail('map')
     Object.assign(options,{radii:map.radii,angles:map.angles,positions:map.positions})
     if(!S.matchesPlan(map,{x,a,options}))return fail('map')
     interp=S.interpolator(map)
   }
   const mx={...x,losses:null},circuit=P.geometry({x:mx,g})
   if(!circuit.ok)return fail('field')
   return {ok:true,x,a:{...a,circuit},g,o,R20,br20,muR:x.material?.muR??1.05,phase,available,
     options,interp,mx,cu,wind,rotorAPI,housingAPI,housing,steady,settings:cfg.settings,map:o.source==='fem'?map:null}
 }
 function state(b,rpm,id,iq,temperatures=null){
   const {x,a,g,o,mx,settings,R20,br20,muR,interp,phase,available}=b
   const hz=rpm*g.poles/120,current=Math.hypot(id,iq)/s2
   const reject=(why,extra)=>fail(why,{rpm,hz,id,iq,current,...extra})
   if(!inRange(rpm,0,3e5)||!inRange(id,-2e5,0)||!inRange(iq,0,2e5))return reject('point')
   if(rpm>x.speedLimit*(1+1e-12))return reject('speed')
   if(hz>x.hzLimit*(1+1e-12))return reject('frequency')
   if(current>phase*(1+1e-10))return reject('current')
   const cu20=3*R20*current*current,w=rpm*pi/30,we=w*g.poles/2
   const other=rpm?x.otherLoss:0,rotorExtra=o.rotorWatts*(rpm/x.rpm)**2
   let rot=null
   let v,h,loss,br,tooth,stator,yoke,residual=Infinity,iterations=0,tr=temperatures?.[2]??o.brTemp,step=1,previous=0
   const base=interp&&!o.precision?P.point({x:mx,a,id,iq,rpm,bus:o.bus}):null
   const m=interp?interp(-id,iq):null
   if(interp&&(!o.precision&&!base.ok||!m||o.fieldLoss&&!m.ironB||o.precision&&!m.pm))return reject('mapRange')
   const range=x.material?.alphaRange
   for(let i=1;i<=30;i++){
     iterations=i
     br=br20*(1+o.alpha*(tr-20)/100)
     if(!(br>0&&finite(br)))return reject('material')
     // With a resolved map, use the same first-order PM tangent as the
     // voltage calculation. Scale mean regional inductions with Br as in
     // the spectral loss model. Neither estimate is a local demag test.
     if(o.precision&&m?.pm){
       const k=br/x.br
       v={ok:true,psiD:m.psiD,psiQ:m.psiQ,magnetB:k*m.pm[2]}
       tooth=k*m.ironB[0];stator=k*m.ironB[1];yoke=Math.max(stator,k*m.ironB[2])
     }else{
     v=P.point({x:{...mx,br},a,id,iq,rpm,bus:o.bus})
     if(!v.ok)return reject('field')
     tooth=v.toothB;stator=v.statorB;yoke=v.yokeB
     if(o.fieldLoss){
       // Apply an additive circuit increment to each reference region.
       // Never divide by a near-zero cold field or extrapolate losses.
       const adjust=(i,k)=>m.ironB[i]+(Math.abs(v[k])-Math.abs(base[k]))
       tooth=adjust(0,'toothB');stator=adjust(1,'statorB')
       const rotor=adjust(2,'rotorB')
       if(![tooth,stator,rotor].every(t=>finite(t)&&t>=0))return reject('mapRange')
       yoke=Math.max(stator,rotor)
     }
     }
     loss=L.solve({settings,g,hz,rpm,toothB:tooth,yokeB:yoke,statorB:stator,
       stackingFactor:interp?o.stackingFactor:.95})
     rot=b.rotorAPI?.evaluate(m.rotorB,hz,g.poles,g.Q,o.stackingFactor,o,br/x.br)
     if(rot?.spectrum)loss=(root.PMIPMSpectrum||require('./pm-ipm-spectrum')).stator(loss,rot.spectrum,settings,rpm)
     if(!loss.ok)return reject('lossRange')
     const shared=loss.mechanical+other,rotorHeat=shared*o.rotorShare/100
     const rotorW=rotorExtra+rotorHeat+(rot?.total??0),statorW=loss.iron+shared-rotorHeat
     if(temperatures){
       const cu=b.wind?b.cu.evaluate(b.wind,hz,g.poles,current,temperatures[0],m?.localB,br/x.br):null
       if(b.wind&&!cu)return null
       const w=cu?.copper??cu20*(1+alphaCu*(temperatures[0]-20))
       if(o.axial&&rot?.spectrum)return [w,rot.spectrum.yoke+(shared-rotorHeat),rot.spectrum.tooth,rot.rotorIron,rotorExtra+rotorHeat,rot.magnetLoss]
       return [w,statorW,rotorW]
     }
     h=hotCopper(b,cu20,statorW,rotorW,hz,current,m?.localB,br/x.br,rot?.spectrum?.tooth,rot?.magnetLoss)
     if(!h.ok)return reject(h.reason)
     const delta=h.magnet-tr
     residual=Math.abs(delta)
     if(residual<.0005)break
     if(h.magnet>300||h.coil>1000)return reject('overheat')
     if(delta*previous<0&&residual>.5*Math.abs(previous))step=Math.max(.2,step*.5)
     previous=delta;tr+=step*delta
   }
   if(residual>=.0005)return reject('iteration',{residual,iterations})
   if(range&&!inRange(h.magnet,...range))return reject('alphaRange')
   if(!inRange(h.magnet,-40,250))return reject('material')
   let psiD=v.psiD,psiQ=v.psiQ
   if(interp){
     // First variation with respect to Br from the nonlinear P2 tangent.
     // Older maps only carry a cold state and use the circuit differential.
     const delta=br-x.br
     psiD=m.psiD+(m.pm?m.pm[0]*delta:v.psiD-base.psiD)+(o.fluxOffset??0)*.001*br/x.br
     psiQ=m.psiQ+(m.pm?(iq?m.pm[1]*delta:0):v.psiQ-base.psiQ)
   }
   const resistance=R20*(1+alphaCu*(h.coil-20))
   const fundamentalV=Math.sqrt(1.5)*Math.hypot((h.phaseR??resistance)*id-we*psiQ,(h.phaseR??resistance)*iq+we*psiD)
   const voltage=o.harmonicLimit?Math.hypot(fundamentalV,rot.harmonicV):fundamentalV
   const torque=.75*g.poles*(psiD*iq-psiQ*id),motorPower=w*torque+h.copper-(h.dragAC??0)
   const busPower=motorPower/(x.driveEff*.01),busCurrent=busPower/o.bus
   const iron=loss.iron,mechanical=loss.mechanical,totalLoss=iron+mechanical+other+rotorExtra+h.copper+(rot?.total??0)
   const net=motorPower-totalLoss,shaftPower=w&&net>0?net:null
   const shaftTorque=shaftPower==null?null:shaftPower/w
   // Mean in-magnet opposing field only. No local knee or spatial extremes
   // can be recovered from an integral flux-linkage table.
   const opposing=Math.max(0,(br-v.magnetB)/(4*pi*1e-4*muR))
   if(![opposing,voltage,torque,busCurrent].every(finite))return reject('field')
   const risk=v.magnetB<=0?'reverse':!o.fieldLimit?'unknown':opposing>o.fieldLimit?'demag':'below'
   const issues=[]
   if(h.coil>o.coilLimit)issues.push('coil')
   if(h.core>o.coreLimit)issues.push('core')
   if(h.magnet>o.magnetLimit)issues.push('magnet')
   if(risk==='demag'||risk==='reverse')issues.push(risk)
   if(tooth>1.95||yoke>1.90)issues.push('flux')
   if(voltage>available+1e-8)issues.push('voltage')
   if(busCurrent>x.busLimit+1e-8)issues.push('bus')
   return {...h,...(rot?{rotorIron:rot.rotorIron,magnetLoss:rot.magnetLoss,harmonicV:rot.harmonicV,fundamentalV}:{}),ok:!issues.length,reason:issues[0]||'',issues,rpm,hz,id,iq,current,available,torque,shaftTorque,
     voltage,busCurrent,shaftPower,motorPower,busPower,totalLoss,iron,mechanical,other,rotorExtra,
     efficiency:shaftPower==null?null:shaftPower/motorPower,driveLoss:busPower-motorPower,
     psiD,psiQ,magnetB:v.magnetB,opposing,risk,br,resistance,iterations,residual,tooth,yoke,stator}
 }
 // A lower hot Br can appear to open up a high-speed operating region.
 // Repeat the voltage calculation at ambient, holding this current vector.
 // This is not a startup or transient simulation.
 function ambientCheck(b,p){
   if(!p.ok)return p
   const {o,x,a,br20,R20,mx,interp,g}=b,t=o.ambient
   if(x.material?.alphaRange&&!inRange(t,...x.material.alphaRange))return p
   const {id,iq,rpm}=p,br=br20*(1+o.alpha*(t-20)/100)
   const at=o.precision?interp?.(-id,iq):null
   const v=at?.pm?{ok:true,psiD:at.psiD+at.pm[0]*(br-x.br)+(o.fluxOffset??0)*.001*br/x.br,psiQ:at.psiQ+(iq?at.pm[1]*(br-x.br):0)}:P.point({x:{...mx,br},a,id,iq,rpm,bus:o.bus})
   if(!v.ok)return p
   let d=v.psiD,q=v.psiQ
   if(interp&&!at?.pm){
     const base=P.point({x:mx,a,id,iq,rpm,bus:o.bus}),m=interp(-id,iq)
     if(!base.ok||!m)return p
     d+=m.psiD-base.psiD+(o.fluxOffset??0)*.001*br/x.br;q+=m.psiQ-base.psiQ
   }
   const aCold=b.wind?b.cu.evaluate(b.wind,rpm*g.poles/120,g.poles,p.current,t,interp?.(-id,iq)?.localB,br/x.br):null
   const R=aCold?.R??R20*(1+alphaCu*(t-20)),we=rpm*pi*g.poles/60
   const harmonic=o.harmonicLimit?b.rotorAPI.evaluate(interp(-id,iq).rotorB,rpm*g.poles/120,g.poles,g.Q,o.stackingFactor,o,br/x.br).harmonicV:0
   const U=Math.sqrt(1.5)*Math.hypot(R*id-we*q,R*iq+we*d)
   const ambientVoltage=harmonic?Math.hypot(U,harmonic):U
   return {...p,ambientVoltage,ambientMargin:b.available-ambientVoltage}
 }
 function point(input){
   const b=prepare(input)
   return b.ok?ambientCheck(b,state(b,input.rpm,input.id,input.iq)):b
 }
 function solve(input,progress=()=>{}){
   const b=prepare(input)
   if(!b.ok)return b
   const {x,a,o,options,map,phase}=b
   const cold=S.solve({x,a,options,map},p=>progress({...p,phase:'reference'}))
   if(!cold.ok)return fail(cold.error)
   const I=phase*s2,rows=[]
   let previous=null,checks=0
   // Explore the hot voltage/current boundary independently at each -Id.
   // Neither the reference current angle nor an isothermal torque multiplier
   // can represent the admissible boundary after the magnet temperature moves.
   for(const [index,r] of cold.rows.entries()){
     const rpm=r.rpm,hz=r.hz
     const base={rpm,hz,reference:r.ok?r.torque:null,referenceMode:r.mode,
       referenceCurrent:r.ok?r.current:null}
     const held=r.ok?state(b,rpm,r.id,r.iq):null
     let best=null,why=held?.reason||'infeasible'
     const cache=new Map()
     const assess=(d,q)=>{
       const key=d+':'+q
       if(!cache.has(key)){checks++;cache.set(key,state(b,rpm,-d,q))}
       return cache.get(key)
     }
     function consider(p,mode){
       if(!p.ok)return -Infinity
       if(!(p.torque>1e-9)||rpm>0&&p.shaftPower==null){
         if(p.torque>0)why='drag'
         return -Infinity
       }
       if(!best||p.torque>best.torque)best={...p,mode}
       return p.torque
     }
     function slice(d){
       const cap=Math.sqrt(Math.max(0,(I-d)*(I+d)))
       let top=assess(d,cap)
       if(top.ok)return consider(top,'current')
       const low=assess(d,0)
       let l=0,u=cap,left=low
       if(!low.ok){
         if(why==='infeasible')why=low.reason
         left=assess(d,cap*.5)
         if(!left.ok)return -Infinity
         l=cap*.5
       }
       for(let j=0;j<12;j++){
         const q=(l+u)/2,p=assess(d,q)
         if(p.ok){l=q;left=p}
         else {u=q;top=p}
       }
       return consider(left,top.reason)
     }
     const table=b.settings.lossTable
     if(['speed','frequency'].includes(r.mode))why=r.mode
     else if(table&&hz>0&&(hz<table[0][0]||hz>table.at(-1)[0]))why='lossRange'
     else{
       const n=o.resolution,h=I/n
       for(let i=0;i<=n;i++)slice(Math.min(I,h*i))
       if(r.ok){
         slice(-r.id)
         // Light-load contours can locate narrow weakening bands.
         for(const v of r.cells)if(v.ok)consider(assess(-v.id,v.iq),'sample')
       }
       if(previous!=null)slice(previous)
       if(best){
         let step=h
         for(let j=0;j<6;j++){
           const d=-best.id
           step/=2
           slice(Math.max(0,d-step));slice(Math.min(I,d+step))
         }
       }
     }
     previous=best?-best.id:null
     const derating=best&&r.ok?100*(1-best.torque/r.torque):null
     rows.push({...base,...(best?ambientCheck(b,best):fail(why)),derating,held})
     progress({phase:'thermal',done:index+1,total:cold.rows.length})
   }
   const valid=rows.filter(r=>r.ok)
   const hot=valid.filter(r=>['coil','core','magnet','overheat'].includes(r.mode))
   const info={valid:valid.length,thermal:hot.length,coldVoltage:valid.filter(r=>r.ambientMargin<0).length,checks,maxSolved:valid.at(-1)?.rpm??null,
     maxPower:valid.length?Math.max(...valid.map(r=>r.shaftPower||0)):null}
   const probe=input.probe?ambientCheck(b,state(b,input.probe.rpm,input.probe.id,input.probe.iq)):null
   return {ok:true,rows,probe,options:o,info,available:b.available,phase,
     model:b.interp?'map-delta':'circuit',mapPoints:map?.positions??null,
     mapLevel:map?.level??null,synthetic:!x.material,lossSource:b.settings.source,
     alphaRange:x.material?.alphaRange??null,br20:b.br20,R20:b.R20,designRpm:x.rpm}
 }
 const columns=[
   ['rpm','rpm'],['hz','Hz'],['torque','Te_Nm'],['shaftTorque','shaft_Nm'],['derating','Te_derating_pct'],
   ['reference','reference_Te_Nm'],['referenceCurrent','reference_rms_A'],
   ['id','Id_peak_A'],['iq','Iq_peak_A'],['current','phase_rms_A'],['voltage','line_rms_V'],['busCurrent','dc_A'],
   ['ambientVoltage','ambient_line_V'],['ambientMargin','ambient_margin_V'],
   ['coil','winding_C'],['core','stator_C'],['magnet','magnet_C'],
   ['coilRise','winding_rise_K'],['coreRise','stator_rise_K'],['rotorRise','rotor_rise_K'],
   ['resistance','phase_ohm'],['br','Br_T'],['magnetB','PM_mean_B_T'],['opposing','PM_mean_reverse_kA_m'],
   ['psiD','psiD_Wb'],['psiQ','psiQ_Wb'],['tooth','tooth_T'],['yoke','yoke_T'],
   ['copper','copper_W'],['iron','iron_W'],['mechanical','mechanical_W'],['other','other_W'],
   ['rotorExtra','extra_rotor_W'],['driveLoss','drive_loss_W'],['totalLoss','motor_loss_W'],
   ['heatRejected','to_ambient_W'],['balanceError','residual_W'],['residual','iteration_residual_K'],
   ['iterations','iterations'],['feedback','copper_loop_gain'],['motorPower','motor_in_W'],['shaftPower','shaft_W'],
   ['efficiency','motor_efficiency']
 ]
 function csv(r){
   if(!r?.ok)return ''
   const options=Object.keys(limits)
   const extra=r.options.acMode&&r.options.acMode!=='off'?['dcCopper','acCopper','seriesAC','dragAC','skin','proximity','circulating','phaseR','acResidual']:[]
   if(r.options.rotorField)extra.push('rotorIron','magnetLoss','harmonicV','fundamentalV')
   if(r.options.cooling==='tenv')extra.push('caseTemp','flangeW','caseW')
   const lines=[['type','model','loss_mode','iron_model','pass','constraint','demag','effective_rms_A','available_V',
     'map_positions','map_stacking','R20_ohm','Br20_T',...options,...columns.map(c=>c[1]),...extra.map(t=>t+(t==='phaseR'?'_ohm':t==='caseTemp'?'_C':'_W'))].join(',')]
   const records=r.rows.flatMap(row=>[['continuous',row],['reference_current',row.held]])
   if(r.probe)records.push(['probe',r.probe])
   for(const [key,p] of records){
     if(!p)continue
     lines.push([key,r.model,r.options.lossMode,r.options.fieldLoss?'map-delta':'circuit',p.ok?1:0,p.issues?.length?p.issues.join('|'):p.mode||p.reason||'',
       p.risk||'',r.phase,r.available,r.mapPoints??'',r.mapPoints?r.options.stackingFactor:'',r.R20,r.br20,
       ...options.map(k=>r.options[k]),...columns.map(([k])=>finite(p[k])?p[k]:''),...extra.map(t=>p[t]??'')].join(','))
   }
   return lines.join('\r\n')+'\r\n'
 }
 // Prescribed-current thermal duty. During each implicit heat iteration,
 // refresh copper, Br, stator losses and rotor losses at nodal temperatures.
 function transient(input){
   const b=prepare(input)
   if(!b.ok)return b
   if(!(b.housing||b.steady)||!Array.isArray(input.stages))return fail('housing')
   const T=b.o.boundary?(root.PMIPMBoundary||require('./pm-ipm-boundary')):b.o.axial?(root.PMIPMAxial||require('./pm-ipm-axial')):b.o.network11?(root.PMIPMThermalNetwork||require('./pm-ipm-thermal-network')):(root.PMIPMTransient||require('./pm-ipm-transient'))
   const stages=input.stages.map(s=>({...s,heat:s.off?[0,0,0]:t=>state(b,s.rpm,s.id,s.iq,t)}))
   return T.solve({x:b.x,a:b.a,options:b.o,initial:input.initial,stages})
 }
 const api={defaults,limits,balance,forced,point,solve,mapOptions,csv,transient}
 root.PMIPMThermal=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
