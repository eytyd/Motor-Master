// SPDX-License-Identifier: GPL-3.0-only
// Motor Master original engineering scenarios. See docs/magnet-model.md.
// No supplier tables, batch tolerances, coercivities or temperature ratings.
(function(root){
 'use strict'
 const modelVersion='MM-Br-1',license='GPL-3.0-only'
 const url='docs/magnet-model.md'
 const mu0=4e-7*Math.PI
 const JperMGOe=1e5/(4*Math.PI) // J/m³ per MGOe
 const mT=n=>Math.round(n*1000)/1000
 function estimate(code,family,aliases,energy,unit,muR,alpha,end,notesZh,notes){
   // Maximise -B*H along the ideal line B = Br + mu0 * muR * H.
   const energyJm3=energy*(unit==='MGOe'?JperMGOe:1000)
   const br20=mT(Math.sqrt(4*mu0*muR*energyJm3))
   const delta=mT(.03*br20)
   const source='Motor Master · '+modelVersion+' · '+code+' · 工程估算 / estimate'
   return Object.freeze({
     id:'mm-'+code.toLowerCase(),code,name:code,family,aliases:Object.freeze(aliases),
     kind:'estimate',modelVersion,license,date:modelVersion,url,source,
     provenance:'Motor Master linear recoil model · '+energy+' '+unit+' · '+url,
     energy,unit,notesZh,notes,
     min:mT(br20-delta),br20,max:mT(br20+delta),muR,alpha,alphaRange:Object.freeze([20,end])
   })
 }
 // The suffix limits the range of the temperature approximation only.
 // The same energy class has the same room-temperature magnetic inputs.
 const levels=[35,38,40,42,45,48,50,52]
 function ndSeries(suffix,cap){
   const labels=levels.filter(n=>suffix.length<2||n<=48)
   return labels.map(n=>{
     const code='N'+n+suffix
     const aliases=['钕铁硼','烧结钕铁硼','Neodymium','NdFeB '+code]
     if(suffix)aliases.push(n+suffix)
     return estimate(code,'NdFeB',aliases,n,'MGOe',1.05,-.11,cap,
       '同能级的后缀只调整计算温区。模型不预测矫顽力、不可逆退磁或最高工作温度。',
       'At the same energy level, suffixes only change the model temperature window. Coercivity, irreversible demagnetization and service limits require separate checks.')
   })
 }
 function samarium(code,ratio,energy){
   return estimate(code,'SmCo',['钐钴','钐钴 '+ratio,'SmCo '+ratio,'Samarium cobalt'],energy,'MGOe',1.05,-.04,120,
     '按钐钴材料族假定磁能积 '+energy+' MGOe。化学式不指定实际磁能积或使用温度。',
     'This SmCo family scenario assumes '+energy+' MGOe. Check energy product and working temperature for the specific grade.')
 }
 function ferrite(energy){
   return estimate('Y'+energy,'Ferrite',['铁氧体','永磁铁氧体','Hard ferrite'],energy,'kJ/m³',1.05,-.2,100,
     '用 '+energy+' kJ/m³ 进行铁氧体试算。请另行核对实际磁能积和低温退磁。',
     'This ferrite scenario assumes '+energy+' kJ/m³. Check actual energy product and demagnetization at low temperatures separately.')
 }
 const grades=Object.freeze([
   ...ndSeries('',80),...ndSeries('M',90),...ndSeries('H',100),
   ...ndSeries('SH',110),...ndSeries('UH',120),
   samarium('SmCo5','1:5',20),samarium('Sm2Co17','2:17',28),
   ferrite(30),ferrite(35)
 ])
 const bases=Object.freeze(['midpoint','min','max'])
 function values(g,basis='midpoint'){
   if(!grades.includes(g)||!bases.includes(basis))throw new RangeError('Unknown magnet grade or Br basis')
   const br20=basis==='midpoint'?g.br20:g[basis]
   return {br20,alpha:g.alpha,muR:g.muR,alphaRange:[...g.alphaRange]}
 }
 // End user descriptions may include both steel and magnet sources. Only
 // attribute a loaded magnet if the source and numerical parameters agree.
 const line=(g,basis='midpoint')=>'Magnet · '+g.source+' · Br20 '+basis+' · α '+g.alphaRange.join('–')+' °C · '+g.license+' · '+g.url
 const records=grades.flatMap(g=>bases.map(basis=>Object.freeze({g,basis,line:line(g,basis)})))
 const fromLine=text=>records.find(r=>r.line===text)
 function match(m){
   if(typeof m?.source!=='string'||!Array.isArray(m.alphaRange))return
   for(const row of m.source.split(/\r?\n/)){
     const r=fromLine(row)
     if(!r)continue
     const v=values(r.g,r.basis)
     if(['br20','alpha','muR'].every(k=>Number(m[k])===v[k])&&m.alphaRange.length===2&&
       v.alphaRange.every((t,i)=>t===m.alphaRange[i]))return r
   }
 }
 const api=Object.freeze({grades,bases,values,line,fromLine,match})
 root.MMPMMagnetDB=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
