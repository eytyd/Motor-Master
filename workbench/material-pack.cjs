// SPDX-License-Identifier: GPL-3.0-only
// This file and its public input modules run identically in the standalone materials ZIP.
'use strict'
const fs=require('node:fs'),path=require('node:path')
const lib=require('./material-library')
const digest=data=>require('node:crypto').createHash('sha256').update(data).digest('hex')
const text=obj=>JSON.stringify(obj,null,2)+'\n'
function build(){
 const files=new Map()
 const catalog=lib.snapshot()
 const {records}=require('./open-modelica')
 if(records.length!==17||records.some(r=>r.license!=='BSD-3-Clause'||r.local))throw Error('Check Modelica records')
 if(!catalog.steels.length||!catalog.magnets.length)throw Error('Empty library')
 for(const g of [...catalog.steels,...catalog.magnets]){
   if(g.kind!=='estimate'||g.license!==lib.license||!g.provenance||!g.source||!g.modelVersion||
      !/^[a-z0-9-]+$/i.test(g.code))throw Error('Review source or licensing: '+g.code)
 }
 const csv=(header,rows)=>[header,...rows.map(row=>row.join(','))].join('\n')+'\n'
 files.set('catalog.json',text(catalog))
 files.set('sections.json',text(lib.sections()))
 files.set('modelica.json',text({format:'MotorMaster/Modelica/1',version:'4.0.0',license:'BSD-3-Clause',
   units:{bh:['A/m','T'],loop:['A/m','T'],br:'T',hc:'A/m',alphaBr:'%/°C',tempC:'°C'},records}))
 for(const m of records.filter(m=>m.bh||m.loop)){
   const folder=m.loop?'loops':'steel'
   files.set('modelica/'+folder+'/'+m.id+'.csv',csv('B(T),H(A/m)',(m.bh||m.loop).map(([h,b])=>[b,h])))
 }
 files.set('magnets.csv',csv('code,family,Br20_T,low_T,high_T,alpha_pct_per_C,mu_r,from_C,to_C,kind,model,license',
   catalog.magnets.map(g=>[g.code,g.family,g.br20,g.min,g.max,g.alpha,g.muR,...g.alphaRange,g.kind,g.modelVersion,g.license])))
 for(const g of catalog.steels){
   files.set('steel/'+g.code+'.bh.csv',csv('B(T),H(A/m)',g.bh))
   files.set('steel/'+g.code+'.mm-loss.csv',csv('Hz,T,W/kg',g.lossTable))
 }
 for(const [sheet,magnet] of [['35W270','N42SH'],['35W250','N48M'],['50W470','N35'],['MM-020','N45H']]){
   files.set('pairs/'+magnet+'_'+sheet+'.mm-material.json',text(lib.pair(sheet,magnet)))
 }
 for(const f of ['LICENSE','docs/steel-model.md','docs/magnet-model.md','docs/material-library.md',
   'workbench/open-modelica.js','third-party/modelica-notices.txt',
   'workbench/material-library.js','workbench/pm-grade-db.js','workbench/pm-magnet-db.js','workbench/material-pack.cjs']){
   files.set(f,fs.readFileSync(path.resolve(__dirname,'..',f),'utf8').replace(/\r\n/g,'\n'))
 }
 require('./experiment-pack.cjs')(files)
 files.set('README.md',files.get('docs/material-library.md'))
 files.set('SHA256SUMS.txt',[...files].map(([name,content])=>digest(content)+'  '+name+'\n').join(''))
 return files
}
if(require.main===module){
 const files=build(), verify=process.argv[2]==='--verify'
 if(!verify&&process.argv[2]!=='--build')throw Error('Pass --build or --verify')
 const dir=path.resolve(__dirname,'..',verify?'.':'dist/Materials')
 for(const [name,content] of files){
   const f=path.join(dir,name)
   if(verify){
     if(fs.readFileSync(f,'utf8')!==content)throw Error('Mismatch: '+name)
   }else{
     fs.mkdirSync(path.dirname(f),{recursive:true})
     fs.writeFileSync(f,content)
   }
 }
 console.log(verify?'Material library verified':'Material library generated',files.size,'files')
}
module.exports=build
