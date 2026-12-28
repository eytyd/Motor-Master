// SPDX-License-Identifier: GPL-3.0-only
// Bench data never changes a design. One Y-connected, radial SPM per record.
(function(root){
 'use strict'
 const M=root.MMPMDesign||require('./pm-design.js')
 const S=root.MMSection||require('./pm-section.js')
 const magnetic=root.MMPMMagnetic||require('./pm-magnetic.js')
 const material=root.MMPMMaterials||require('./pm-materials.js')
 const keys=['tol','coilTemp','line','leads','magTemp','rpm1','emf1','rpm2','emf2']
 const method='SPM-OC-1'
 const cleanText=(v,length)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,length):''
 const number=v=>typeof v==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())?Number(v):NaN
 function record(r){
   const v={source:['bench','simulation','demo'].includes(r?.source)?r.source:'',name:cleanText(r?.name,100)}
   if(r?.emfBasis==='fundamental')v.emfBasis='fundamental'
   for(const k of keys){
     const value=r?.[k]
     v[k]=(typeof value==='string'||Number.isFinite(value))&&String(value).length<=32?String(value).trim():''
   }
   return v
 }
 function clean(v){
   if(!v||!v.data||typeof v.data!=='object')return null
   const data={saturationModel:'shared',emfModel:'smooth',lossModel:'peak',...v.data,fieldModel:v.data.fieldModel??'classic',inductanceModel:v.data.inductanceModel??'uniform',magnetization:v.data.magnetization??'radial'}
   const invalid=v.invalid===true||!locked(data)
   return {method:cleanText(v.method,24),data:M.clean(data),record:record(v.record),...(invalid?{invalid:true}:{})}
 }
 function bind(data,a,raw){
   if(!a?.result||a.g.structure!=='spm')throw Error('Only radial SPM candidates support validation')
   return {method,data:M.clean({...data,...M.freeze(a)}),record:record(raw??{source:'bench',tol:5,leads:0})}
 }
 // Compare build characteristics, not search preferences, loads or temperatures.
 function identity(x,a){
   const g=a.g
   return JSON.stringify([x.fieldModel,x.fieldModel==='loaded'&&x.inductanceModel==='spectral'&&x.material?x.saturationModel:'shared',x.fieldModel==='loaded'?x.emfModel:'smooth',x.lossModel,x.turnExtra||0,x.fieldModel==='classic'?'uniform':x.inductanceModel,x.fieldModel==='classic'?'radial':x.magnetization,a.control,g.rotor,g.od,g.bore,g.gap,g.slotDepth,g.slotWidth,g.slotBottom,g.slotShape,g.opening,g.wedge,
     g.magnet,g.arc,g.back,g.yoke,g.shaft,g.hollow,g.Q,g.poles,g.stack,g.mount,a.pitch,a.turns,a.branch,a.strands,a.wire,
     x.coat,x.liner,x.sep,x.magneticModel,x.material??x.br])
 }
 function locked(d){
   if(!d||!Object.entries(M.choices).every(([k,choices])=>k==='ipmSearch'&&d[k]==null||choices.some(([id])=>id===d[k])))return false
   const locks=['rotor','control','od','bore','gap','magnet','arc','stack','shaft','hollow','Q','poles','slotShape','slotDepth','slotWidth','opening','wedge',
    'turns','branch','strands','wire','pitch','coat','liner','sep','bus','rpm',d.demand,'temp','util','driveEff','otherLoss',d.rotor==='inner'?'rotorBack':'statorYoke',d.magneticModel==='bh'?'material':'br']
   if(d.magneticModel==='bh')locks.push('magnetTemp')
   if(d.slotShape==='trap')locks.push('slotBottom')
   return d.structure==='spm'&&d.rotor!=='auto'&&d.slotShape!=='auto'&&d.control!=='auto'&&
     locks.every(k=>d[k]!=null&&String(d[k]).trim()!=='')
 }
 function baseline(v){
   if(v?.method!==method||v.invalid||!locked(v.data))return null
   const d=v.data
   const o=M.generate(d)
   if(o.errors.length||o.candidates.length!==1)return null
   return {x:o.x,a:o.candidates[0]}
 }
 function matches(v,x,a){
   if(!v||!a?.result)return false
   const ref=baseline(v)
   return !!ref&&identity(ref.x,ref.a)===identity(x,a)
 }
 const positive=x=>Number.isFinite(x)&&x>0
 const err=(pred,obs)=>100*(pred-obs)/obs
 function evaluate(v){
   const ref=baseline(v)
   if(!ref)return {invalid:true}
   const {x,a}=ref,r=record(v.record),bh=x.magneticModel==='bh'
   const errors=[],rows=[]
   const result={errors,rows,reference:ref,record:r,complete:false}
   const read=(k,min,max)=>{const n=number(r[k]);return Number.isFinite(n)&&n>=min&&n<=max?n:NaN}
   const tol=read('tol',0,100)
   if(!Number.isFinite(tol))errors.push('tol')
   if(!r.source||!r.name.trim())errors.push('source')
   function row(key,pred,obs){
     const delta=err(pred,obs)
     rows.push({key,pred,obs,delta,within:Number.isFinite(tol)?Math.abs(delta)<=tol+1e-10:null})
   }
   const coilTemp=read('coilTemp',-40,250),line=read('line',1e-6,1e9),leads=read('leads',0,1e9)
   if(!Number.isFinite(coilTemp)||!(line>leads))errors.push('resistance')
   else{
     // mΩ between terminals, minus total lead resistance, translated to 20 °C.
     const measured=(line-leads)/(1+.00393*(coilTemp-20))
     row('line20',a.R20*2000,measured)
     result.phase20=measured/2
     result.rScale=measured/(2000*a.R20)
   }
   let ke=a.ke
   if(bh){
     const temp=read('magTemp',-40,250)
     const check=material.validate(x.material,temp)
     ke=NaN
     if(check.ok){
       const {tooth,usefulY}=S.slotLimits(a.g)
       const c=magnetic.operating({fieldModel:x.fieldModel,emfModel:x.emfModel,magnetization:x.magnetization,g:a.g,br:check.br,muR:x.material.muR,bh:x.material.bh,tooth,usefulY})
       if(c.ok)ke=a.ke*(c.polar?c.B1/a.circuit.B1:c.Bg/a.Bg)
     }
     if(!positive(ke))errors.push('temperature')
   }
   if(a.control==='six'&&r.emfBasis==='fundamental')ke*=Math.sqrt(1.5)*6/Math.PI**2
   if(positive(ke))result.ke=ke
   const rpm1=read('rpm1',1,300000),rpm2=read('rpm2',1,300000),e1=read('emf1',1e-6,1e7),e2=read('emf2',1e-6,1e7)
   if(!positive(rpm1)||!positive(e1))errors.push('point1')
   else if(positive(ke)){
     row('raw1',ke*rpm1/1000,e1)
     result.calibratedKe=e1*1000/rpm1
     result.keScale=result.calibratedKe/ke
   }
   if(!positive(rpm2)||!positive(e2))errors.push('point2')
   else if(rpm1===rpm2)errors.push('same')
   else if(positive(ke)){
     row('raw2',ke*rpm2/1000,e2)
     if(positive(result.calibratedKe))row('holdout',result.calibratedKe*rpm2/1000,e2)
   }
   result.complete=!errors.length&&rows.length===4
   if(result.complete){
     result.rawWithin=rows.slice(0,3).every(row=>row.within)
     result.holdoutWithin=rows[3].within
   }
   return result
 }
 function example(data,a){
   const bh=data.magneticModel==='bh',rpm=Number(data.rpm)
   const rpm1=rpm>=2?rpm*.5:rpm,rpm2=rpm>=2?rpm:2*rpm
   const trim=n=>+n.toPrecision(9)
   return bind(data,a,{name:'DEMO · '+a.g.Q+'S / '+a.g.poles+'P',source:'demo',tol:5,
     coilTemp:25,line:trim(2000*a.R20*1.01965*1.03+.1),leads:.1,magTemp:bh?data.magnetTemp:'',
     rpm1:trim(rpm1),emf1:trim(a.ke*rpm1/1000*.94),rpm2:trim(rpm2),emf2:trim(a.ke*rpm2/1000*.95)})
 }
 const api={keys,method,bind,clean,evaluate,matches,baseline,example,record}
 root.MMPMValidation=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
