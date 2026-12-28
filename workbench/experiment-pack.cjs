// SPDX-License-Identifier: GPL-3.0-only
// Deterministic whitelist for the public, CC BY 4.0 experiments. This module
// runs in both the project and the standalone materials ZIP without a browser.
'use strict'
const fs=require('node:fs'),path=require('node:path')
const {records,bands}=require('./experimental-materials')
const license='CC-BY-4.0',licenseUrl='https://creativecommons.org/licenses/by/4.0/'
const counts={UFSC:27,HEFMAG:6,Stress:3,Ribbon:4}
const schemas={
 lossTable:'Hz,T,W/kg',
 amplitudeTable:'Hz,Bp_T,Hamp_A_per_m,Bamp_T,energy_J_per_m3,relative_error',
 cycle:'sample_index,H_A_per_m,B_T',
 loop:'H_A_per_m,J_T,B_T',
 volumeLoss:'id,frequency_Hz,peak_J_T,peak_B_T,peak_H_A_per_m,cycle_energy_J_per_m3,power_W_per_m3',
 pressure:'id,compression_MPa,frequency_Hz,peak_B_T,mean_W_per_kg,population_sd_W_per_kg,replicate_1_W_per_kg,replicate_2_W_per_kg,replicate_3_W_per_kg',
 ribbon:'frequency_Hz,peak_J_T,cycle_energy_J_per_m3,power_W_per_m3'
}
const shared={
 volumeLoss:'experiments/hefmag/loss-volume.csv',
 pressure:'experiments/stress/pressure.csv'
}
const bundled=[
 'workbench/experiment-pack.cjs','workbench/experimental-materials.js',
 'workbench/ufsc-data.js','workbench/hefmag-data.js','workbench/open-stress.js','workbench/open-ribbon.js',
 'third-party/ufsc-notices.txt','third-party/hefmag-notices.txt',
 'third-party/ribbon-notices.txt','third-party/stress-notices.txt',
 'docs/experiments.md','docs/hefmag.md','docs/other-experiments.md'
]
function csv(kind,rows){
 const header=schemas[kind],columns=header.split(',').length
 const withId=header.startsWith('id,')
 if(!Array.isArray(rows)||!rows.length)throw Error('No '+kind+' data')
 return header+'\n'+rows.map(row=>{
   if(row.length!==columns||!row.every((v,i)=>i===0&&withId?/^[a-z0-9][a-z0-9-]*$/i.test(v):Number.isFinite(v)))
     throw Error('Invalid '+kind+' CSV row')
   return row.join(',')
 }).join('\n')+'\n'
}
function appendExperiments(files){
 const next=new Map(),ids=new Set(),pressure=[],volume=[]
 const add=(name,content)=>{
   if(!/^[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*$/i.test(name)||name.includes('..')||files.has(name)||next.has(name))
     throw Error('Invalid or duplicate public file: '+name)
   next.set(name,content)
   return name
 }
 const index={
   format:'MotorMaster/ExperimentalMaterials/1',license,licenseUrl,
   pathBase:'Materials/',documentation:'docs/experiments.md',
   usage:'Paths are relative to the folder containing SHA256SUMS.txt. Only UFSC *.mm-loss.csv files are specific-loss inputs. H/B loops retain acquisition order and are not single-valued magnetisation curves. Indices start at 1.',
   units:{density:'kg/m³',thickness:'mm',thicknessUm:'µm',angle:'°',stressMPa:'MPa',frequency:'Hz',
     peakH:'A/m',peakB:'T',peakJ:'T',relativeError:'1',energyJkg:'J/kg',energyJm3:'J/m³',lossWm3:'W/m³',
     bands:{hz:'Hz',min:'T',max:'T',count:'points'}},
   conventions:{UFSC:'Positive stress denotes tension. Only 50 Hz and 100 Hz enter the loss tables. 1 Hz cycles are for reference.',
     HEFMAG:'J measured, B derived. The energy is per cycle and volume. No density is assumed.',
     Stress:'Compression is shown as positive. Each row is a separate test condition.',
     Ribbon:'The peak is polarisation J, not flux density B. Loss is per volume.'},
   csvColumns:schemas,records:[]
 }
 for(const [family,n] of Object.entries(counts)){
   if(records.filter(m=>m.family===family).length!==n)throw Error('Check experiment count: '+family)
 }
 for(const m of records){
   const {id,name,kind,family,source,doi,notes,notesEn}=m
   if(!Object.hasOwn(counts,family)||m.license!==license||m.local||!source||!doi||!name||
      !/^[a-z0-9][a-z0-9-]*$/i.test(id)||ids.has(id.toLowerCase()))
     throw Error('Unverified experiment or duplicate ID')
   ids.add(id.toLowerCase())
   const verifiedLoss=family==='UFSC'
   if(verifiedLoss!==(m.verifiedLoss===true)||!verifiedLoss&&m.lossTable)
     throw Error('Invalid experimental loss classification: '+id)
   const row={id,name,family,kind,source,doi,url:m.url||'https://doi.org/'+doi,license,
     notice:'third-party/'+family.toLowerCase()+'-notices.txt',
     verifiedLoss,referenceOnly:!verifiedLoss,notes,notesEn,files:{}}
   if(family==='UFSC'){
     const base='experiments/ufsc/'+id
     if(!(m.density>0&&m.thickness>0)||!m.cycles?.length)
       throw Error('Missing UFSC specimen fields: '+id)
     Object.assign(row,{orientation:m.orientation,angle:m.angle,stressMPa:m.stressMPa,density:m.density,thickness:m.thickness,
       bands:bands(m),lossCount:m.lossTable.length,amplitudeCount:m.amplitudeTable.length})
     row.files.lossTable=add(base+'.mm-loss.csv',csv('lossTable',m.lossTable))
     row.files.amplitudeTable=add(base+'.amplitudes.csv',csv('amplitudeTable',m.amplitudeTable))
     row.cycles=m.cycles.map(({frequency,peakB,energyJkg,relativeError,points},i)=>{
       const name='experiments/ufsc/cycles/'+id+'-'+String(i+1).padStart(3,'0')+'.csv'
       const file=add(name,csv('cycle',points.map(([h,b],j)=>[j+1,h,b])))
       return {frequency,peakB,energyJkg,relativeError,count:points.length,file}
     })
   }else if(family==='HEFMAG'){
     const {orientation,thickness,frequency,peakH,peakJ,peakB,energyJm3,lossWm3}=m
     Object.assign(row,{orientation,thickness,frequency,peakH,peakJ,peakB,energyJm3,lossWm3,count:m.loop.length})
     if(m.loopJ.length!==m.loop.length)throw Error('Mismatched H/J and H/B lengths: '+id)
     const data=m.loop.map(([h,b],i)=>{
       const [field,j]=m.loopJ[i]
       if(field!==h)throw Error('H samples do not align: '+id)
       return [h,j,b]
     })
     row.files.loop=add('experiments/hefmag/'+id+'.loop.csv',csv('loop',data))
     row.files.volumeLoss=shared.volumeLoss
     volume.push([id,frequency,peakJ,peakB,peakH,energyJm3,lossWm3])
   }else if(family==='Stress'){
     const {stressMPa,frequency,peakB,lossWkg,lossStdWkg,replicatesWkg}=m
     Object.assign(row,{stressMPa,frequency,peakB})
     row.files.pressure=shared.pressure
     pressure.push([id,stressMPa,frequency,peakB,lossWkg,lossStdWkg,...replicatesWkg])
   }else{
     Object.assign(row,{sample:m.sample,thicknessUm:m.thicknessUm,density:m.densityKgM3,count:m.ribbonTable.length})
     row.files.ribbon=add('experiments/ribbon/'+id+'.csv',csv('ribbon',m.ribbonTable))
   }
   index.records.push(row)
 }
 add(shared.volumeLoss,csv('volumeLoss',volume))
 add(shared.pressure,csv('pressure',pressure))
 add('experiments/index.json',JSON.stringify(index,null,2)+'\n')
 for(const file of bundled)add(file,fs.readFileSync(path.resolve(__dirname,'..',file),'utf8').replace(/\r\n/g,'\n'))
 for(const [name,content] of next)files.set(name,content)
 return files
}
module.exports=appendExperiments
