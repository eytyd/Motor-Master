// SPDX-License-Identifier: GPL-3.0-only
// Imported reference points for a fixed build. These values never enter the field solve.
(function(root){
 'use strict'
 const V=root.MMPMValidation||require('./pm-validation.js')
 const fields=['id','iq','psiD','psiQ','psiD0','Ld','Lq','torque']
 const close=(a,b)=>Math.abs(a-b)<=.005*Math.max(Math.abs(a),Math.abs(b))+1e-11
 function clean(input){
   if(input?.method!=='SPM-DQ-1'||typeof input.name!=='string'||!input.name.trim()||
     !Array.isArray(input.points)||!input.points.length||input.points.length>30)return null
   const design=V.clean(input.design)
   if(!design||design.invalid||design.method!==V.method||design.data.fieldModel!=='loaded')return null
   const points=[]
   for(const p of input.points){
     if(!fields.every(k=>Number.isFinite(p?.[k])&&Math.abs(p[k])<1e9)||
        Math.hypot(p.id,p.iq)>1e5||!p.id||!p.iq||!(p.Lq>0&&p.Ld>0)||
        !close(p.Lq*p.iq,p.psiQ)||!close(p.Ld*p.id,p.psiD-p.psiD0))return null
     points.push(Object.fromEntries(fields.map(k=>[k,p[k]]).concat(p.torqueMethod==='flux'?[['torqueMethod','flux']]:[])))
   }
   return {method:'SPM-DQ-1',name:input.name.replace(/[\u0000-\u001f\u007f<>]/g,' ').trim().slice(0,100),design,points}
 }
 function bind(data,a,name,points){
   return clean({method:'SPM-DQ-1',name,points,design:V.bind(data,a)})
 }
 function matches(input,x,a){
   const r=clean(input)
   if(!r||!a?.loaded||!x)return false
   // V.matches locks geometry, winding and materials. Permit an A/B comparison
   // of the same physical motor while changing the solution methods.
   const z=r.design.data
   if(+z.rpm!==x.rpm||+z.temp!==x.temp||+(z.magnetTemp??20)!==(x.magnetTemp??20))return false
   return V.matches(r.design,{...x,saturationModel:z.saturationModel,lossModel:z.lossModel,emfModel:z.emfModel,inductanceModel:z.inductanceModel},a)
 }
 const api={clean,bind,matches}
 root.MMPMDQCheck=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
