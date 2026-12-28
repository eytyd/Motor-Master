// SPDX-License-Identifier: GPL-3.0-only
// Shared by the design form, the example browser and the two specialist editors.
globalThis.MMDesignLaunch=(()=>{
 'use strict'
 const samples={
   servo:['工业伺服','PMSM'],air:['航模外转子','BLDC'],torque:['无框力矩','PMSM'],
   flat:['一字形内埋','IPM'],vee:['V 形内埋','IPM'],cage:['鼠笼式异步电机','IM'],synrm:['同步磁阻电机','SynRM']
 }
 const routes={
   pmsm:['pm','生成永磁方案','servo'],bldc:['pm','生成永磁方案','air'],
   im3:['ac','生成异步方案','cage'],synrm:['ac','生成磁阻方案','synrm']
 }
 function route(kind,rotor){
   const r=Object.hasOwn(routes,kind)&&routes[kind]
   return !r||r[0]==='ac'&&rotor!=='inner'?null:{page:r[0],label:r[1],sample:r[2]}
 }
 // Availability follows the supported solver routes. Keep other profiles for legacy projects.
 const available=(kind,rotor='inner')=>!!route(kind,rotor)
 const priority=g=>g==='负载轴 · 直驱工作点'?0:g==='工作电压'?1:2
 const drawings=new Map()
 function example(id){
   if(!Object.hasOwn(samples,id))return null
   if(!drawings.has(id)){
     const pm=Object.hasOwn(MMPMDesign.presets,id)
     const data=pm?MMPMDesign.presets[id]:MMACDesign.clean()[id]
     const a=(pm?MMPMDesign.generate(data):MMACDesign.generate(id,data)).candidates[0]
     const svg=!a?'':pm?MMSection.svg(a.g):MMACView.section(a)
     const [name,series]=samples[id]
     const meta=[data.watts+' W',pm?data.rpm+' r/min':data.hz+' Hz',(pm?data.bus:data.line)+' V']
     drawings.set(id,{name,series,pm,data,meta,picture:'<span class="sample-cut" aria-hidden="true" translate="no">'+svg+'</span>'})
   }
   return drawings.get(id)
 }
 function preview(id,btn){
   const x=example(id)
   return '<section class="sample-preview card">'+x.picture+'<div><span class="sample-label">参考示例</span>'+
     '<h2>'+x.name+'</h2><p>'+x.series+'</p><div class="sample-spec">'+x.meta.map(v=>'<span>'+v+'</span>').join('')+'</div>'+
     btn('previewExample:'+id,'打开此示例','next')+'</div></section>'
 }
 function gallery(){
   return '<p class="gallery-intro">选择示例后直接打开方案。设计参数保持不变，可恢复上一份方案。</p><div class="sample-list">'+
     Object.keys(samples).map(id=>{
       const x=example(id)
       return '<button type="button" data-act="example:'+id+'">'+x.picture+'<b>'+x.name+'</b><small>'+x.series+' · '+x.meta[0]+' · '+x.meta[2]+'</small></button>'
     }).join('')+'</div>'
 }
 const acLabels={watts:['轴端功率','W'],line:['线电压','V'],hz:['基频','Hz'],poles:['总极数',''],limit:['线电流限值','A']}
 function form(pm,data,notes,hasDraft,e,btn){
   const keys=pm?[data.demand,'rpm','bus',...(data.busMin?['busMin']:[]),'dia']:Object.keys(acLabels)
   const messages=notes.map(t=>'<p>'+e(t)+'</p>')
   const summary=messages.shift()+(hasDraft?'<p>当前方案会保留一份，可在方案中恢复。</p>':'')
   const fields=keys.map(k=>{
     const [label,unit,min,max]=pm?MMPMDesign.schema[k]:[...acLabels[k],...MMACDesign.limits[k]]
     const value=data[k]??''
     return '<label><span><b>'+e(label)+'</b><small>'+unit+'</small></span>'+
       '<input type="number" id="launch_'+k+'" name="'+k+'" step="'+(k==='poles'?2:'any')+'" min="'+min+'" max="'+max+'" value="'+e(value)+'"'+
       (value!==''&&k!=='dia'?' readonly':' placeholder="可在方案中补充"')+'></label>'
   }).join('')
   return '<form id="launch-form"><p>核对带入的参数，空白项可在方案中补充。</p><div class="launch-grid">'+fields+'</div></form>'+
     '<div class="launch-notes">'+summary+
     (messages.length?'<details><summary>计算假设与参数说明</summary>'+messages.join('')+'</details>':'')+'</div>'+
     '<div class="actions">'+btn('close','取消')+btn('confirm','打开方案','next','primary')+'</div>'
 }
 return {route,available,priority,example,preview,gallery,form}
})()
