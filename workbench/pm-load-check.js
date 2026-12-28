// SPDX-License-Identifier: GPL-3.0-only
// Loaded operating points for one fixed radial surface PM machine.
// Observations do not affect predictions of power, current or separated losses.
(function(root){
 'use strict'
 const V=root.MMPMValidation||require('./pm-validation.js')
 const drive=root.MMPMDrive||require('./pm-drive.js')
 const section=root.MMSection||require('./pm-section.js')
 const materials=root.MMPMMaterials||require('./pm-materials.js')
 const inductors=root.MMPMInductance||require('./pm-inductance.js')
 const magnetic=root.MMPMMagnetic||require('./pm-magnetic.js')
 const operating=root.MMPMOperating||require('./pm-operating.js')
 const L=root.MMPMLosses||require('./pm-losses.js')
 const method='SPM-LOAD-1',maxPoints=30
 const keys=['rpm','torque','bus','coilTemp','magTemp','port','power','current','iron','mechanical','lq']
 const trim=x=>Number.isFinite(x)?String(+x.toPrecision(12)):''
 const input=v=>v==null?'':typeof v==='string'||Number.isFinite(v)?(String(v).length<=40?String(v).trim():'?'):'?'
 function point(raw){
   const p={}
   for(const k of keys)p[k]=input(raw?.[k])
   // An imported reading must explicitly identify the power measurement port.
   p.port=['dc','motor'].includes(p.port)?p.port:''
   return p
 }
 function record(r){
   const synthetic=r?.source==='demo'||r?.synthetic===true
   const source=synthetic?'demo':['bench','simulation'].includes(r?.source)?r.source:''
   const name=typeof r?.name==='string'?r.name.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,100):''
   const values=Array.isArray(r?.points)?r.points:[]
   return {source,name,tol:input(r?.tol),points:Array.from(values.slice(0,maxPoints),point),
     ...(synthetic?{synthetic:true}:{}),...(r?.overflow===true||values.length>maxPoints?{overflow:true}:{})}
 }
 // Reuse the locked-build checks from the open-circuit workflow.
 function snapshot(v){
   if(!v||v.method!==method||v.invalid||v.data?.jMax==null)return null
   return V.clean({method:V.method,data:v.data})
 }
 function clean(v){
   if(!v?.data||typeof v.data!=='object')return null
   const snap=V.clean({method:V.method,data:v.data})
   const invalid=v.invalid===true||v.method!==method||snap.invalid||v.data.jMax==null
   return {method,data:snap.data,record:record(v.record),...(invalid?{invalid:true}:{})}
 }
 function baseline(v){
   const s=snapshot(v)
   return s?V.baseline(s):null
 }
 function matches(v,x,a){
   const s=snapshot(v)
   return !!(s&&x&&a&&V.matches(s,x,a))
 }
 function defaults(d,a){
   const rpm=Number(d.rpm),torque=a.result.torque,bus=d.busMin||d.bus
   return [0.5,0.75,1].map(k=>point({
     rpm:k===1?rpm:trim(Math.max(1,rpm*k)),torque:k===1?torque:trim(torque*k),
     bus,coilTemp:d.temp,magTemp:d.magneticModel==='bh'?d.magnetTemp:20,port:'dc'
   }))
 }
 function bind(data,a,raw){
   const d=V.bind(data,a).data
   return {method,data:d,record:record(raw??{source:'bench',tol:5,points:defaults(d,a)})}
 }
 function refresh(v,x,a){
   return matches(v,x,a)?bind(x,a,v.record):null
 }
 function read(value,min,max){
   if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value))return NaN
   const num=Number(value)
   if(!Number.isFinite(num)||num===0&&/[1-9]/.test(value.split(/e/i)[0]))return NaN
   return num>=min&&num<=max?num:NaN
 }
 const over=(value,limit)=>Number.isFinite(limit)&&value>limit*(1+8*Number.EPSILON)
 function calculate(ref,p,index,tol,seen){
   const {x,a}=ref,g=a.g
   const errors=[],violations=[],rows=[]
   const out={index,errors,violations,rows,excluded:true,complete:false,within:null,watts:null,result:null,losses:null}
   const fail=k=>{errors.push(k);return out}
   const get=(k,min,max)=>{
     const n=read(p[k],min,max)
     if(!Number.isFinite(n))errors.push(k)
     return n
   }
   const rpm=get('rpm',1,300000),torque=get('torque',1e-9,1e7),bus=get('bus',.1,3000)
   const temp=get('coilTemp',-40,250)
   const bh=x.magneticModel==='bh'
   const magTemp=bh||p.magTemp!==''?get('magTemp',-40,250):null
   if(errors.length)return out
   const watts=torque*(rpm*Math.PI/30),hz=rpm*g.poles/120
   if(!(watts>0&&watts<=1e7*(1+8*Number.EPSILON)))return fail('torque')
   out.watts=watts
   const resistance=a.R20*(1+.00393*(temp-20))
   let circuit=a.circuit,ke=a.ke,toothB=a.toothB,yokeB=a.yokeB,statorB=a.circuit?.statorB
   if(bh){
     const check=materials.validate(x.material,magTemp)
     if(!check.ok)return fail('magnetic')
     const {tooth,usefulY}=section.slotLimits(g)
     const c=magnetic.operating({fieldModel:x.fieldModel,emfModel:x.emfModel,magnetization:x.magnetization,g,br:check.br,muR:x.material.muR,bh:x.material.bh,tooth,usefulY})
     if(!c.ok)return fail('magnetic')
     circuit=c
     ke=a.ke*(c.polar?c.B1/a.circuit.B1:c.Bg/a.Bg)
     toothB=c.toothB;yokeB=c.yokeB;statorB=c.statorB
   }
   let refA=a
   if(a.inductances&&circuit!==a.circuit&&(a.inductances.spectral||circuit.carter!==a.circuit.carter)){
     const inductances=inductors.solve({g,series:a.series,kw:a.kw,pitch:a.pitch,muR:x.material.muR,
       carter:circuit.carter,mlt:a.mlt,model:x.inductanceModel,saturationModel:x.saturationModel,circuit,bh:x.material.bh,Bg:circuit.Bg})
     if(!inductances.ok)return fail('loadedField')
     refA={...a,inductances,inductance:inductances.total}
   }
   if(toothB>1.95||yokeB>1.9)violations.push('flux')
   if(over(rpm,x.speedLimit))violations.push('speed')
   const point=x.fieldModel==='loaded'?operating.solve({x,a:refA,circuit,ke,resistance,watts,rpm,bus}):null
   if(point){
     if(!point.ok)return fail(point.error)
     out.loaded=point.loaded
     if(point.losses)out.losses=point.losses
     if((point.loaded.toothB>1.95||point.loaded.yokeB>1.9)&&!violations.includes('flux'))violations.push('flux')
   }else if(x.losses){
     const losses=L.solve({settings:x.losses,g,toothB,yokeB,statorB,hz,rpm})
     if(!losses.ok)return fail(['tableFrequency','tableTooth','tableYoke'].includes(losses.errors[0])?losses.errors[0]:'loss')
     out.losses=losses
   }
   const otherLoss=x.otherLoss+(out.losses?.total??0)
   const r=point?.result??drive.solve({control:a.control,poles:g.poles,rpm,watts,bus,ke,resistance,inductance:refA.inductance,
     otherLoss,util:x.util/100,driveEff:x.driveEff/100,phaseLimit:x.phaseLimit,busLimit:x.busLimit,hzLimit:x.hzLimit})
   if(r.errors.length)return fail('drive')
   out.result=r
   out.ke=ke;out.resistance=resistance
   if(!p.port)errors.push('port')
   const power=get('power',1e-9,1e12),current=get('current',1e-9,1e8)
   const iron=p.iron===''?null:get('iron',0,1e12)
   const lq=p.lq===''?null:get('lq',1e-9,1e12)
   const mechanical=p.mechanical===''?null:get('mechanical',0,1e12)
   if(Number.isFinite(power)&&over(watts+(iron||0)+(mechanical||0),power))errors.push('balance')
   // Phase observations are RMS for both drives. Motor terminal power is not DC bus input.
   const phase=Math.max(r.current,Number.isFinite(current)?current:0)
   const dc=Math.max(r.busCurrent,p.port==='dc'&&Number.isFinite(power)?power/bus:0)
   const copperArea=a.branch*a.strands*Math.PI*(a.wire/2)**2
   if(over(phase,x.phaseLimit))violations.push('phase')
   if(over(dc,x.busLimit))violations.push('bus')
   if(over(hz,x.hzLimit))violations.push('frequency')
   if(over(r.voltage,r.available))violations.push('voltage')
   if(phase/copperArea>x.jMax+1e-9)violations.push('density')
   if(!r.ok&&!violations.length)return fail('drive')
   function row(key,pred,obs){
     // A missing prediction or a zero observed loss has no percentage error.
     const delta=Number.isFinite(pred)&&obs>0?100*(pred-obs)/obs:null
     const within=!Number.isFinite(tol)||!Number.isFinite(pred)||!Number.isFinite(obs)?null:
       obs===0?pred===0:Math.abs(delta)<=tol+1e-10
     rows.push({key,pred:pred??null,obs:Number.isFinite(obs)?obs:null,delta,within})
   }
   row('power',!p.port?null:p.port==='dc'?r.busPower:r.motorPower,power)
   row('current',r.current,current)
   if(iron!==null)row('iron',out.losses?.iron,iron)
   if(mechanical!==null)row('mechanical',out.losses?.mechanical,mechanical)
   if(lq!==null)row('lq',1e6*(out.loaded?.Lq??refA.inductance),lq)
   if(errors.length||violations.length)return out
   // Treat numeric formatting and shaft power-to-torque round trips as the same point.
   const key=JSON.stringify([rpm,torque,bus,temp,bh?magTemp:0].map(t=>+t.toPrecision(10)))
   if(seen.has(key))return fail('duplicate')
   seen.add(key)
   out.complete=true;out.excluded=false
   if(Number.isFinite(tol))out.within=rows.every(t=>t.within!==false)
   return out
 }
 function evaluate(v,x,a){
   const ref=baseline(v)
   if(!ref)return {invalid:true}
   if(x!=null||a!=null){
     if(!matches(v,x,a))return {invalid:true,mismatch:true}
     ref.x=x;ref.a=a
   }
   const r=record(v.record),errors=[],seen=new Set()
   const tol=read(r.tol,0,100)
   if(!r.source||!r.name.trim())errors.push('source')
   if(!Number.isFinite(tol))errors.push('tol')
   const points=r.points.map((p,i)=>calculate(ref,p,i,tol,seen))
   const counted=points.filter(p=>!p.excluded),excluded=points.length-counted.length
   if(counted.length<2||r.overflow)errors.push('points')
   const complete=!errors.length&&!excluded
   const deltas=counted.flatMap(p=>p.rows.filter(row=>row.delta!=null).map(row=>Math.abs(row.delta)))
   return {record:r,reference:ref,errors,points,synthetic:r.source==='demo',complete,
     within:complete?counted.every(p=>p.within):null,passed:counted.filter(p=>p.within).length,
     counted:counted.length,excluded,maxError:deltas.length?Math.max(...deltas):null}
 }
 function example(data,a){
   const v=bind(data,a)
   v.record.source='demo';v.record.synthetic=true
   v.record.name='DEMO · '+a.g.Q+'S / '+a.g.poles+'P'
   v.record.points[1].port='motor'
   const run=evaluate(v)
   for(const p of run.points??[]){
     if(!p.result)continue
     const r=v.record.points[p.index],losses=p.losses
     r.power=trim((r.port==='dc'?p.result.busPower:p.result.motorPower)*[1.018,1.012,1.021][p.index])
     r.current=trim(p.result.current*[.986,.994,.982][p.index])
     if(losses){
       r.iron=trim(losses.iron*1.01)
       r.mechanical=trim(losses.mechanical*1.012)
     }
   }
   return v
 }
 const api={method,keys,maxPoints,bind,example,clean,point,record,baseline,matches,refresh,evaluate}
 root.MMPMLoadCheck=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
