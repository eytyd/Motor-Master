// SPDX-License-Identifier: GPL-3.0-only
// Public estimates only. Never read personal material libraries or external files here.
(function(root){
 'use strict'
 const magnets=root.MMPMMagnetDB||require('./pm-magnet-db.js')
 const steel=root.MMPMGradeDB||require('./pm-grade-db.js')
 const byCode=(group,code)=>group.grades.find(g=>g.code===code)
 const versions=Object.freeze([...new Set([...steel.grades,...magnets.grades].map(g=>g.modelVersion))])
 const license='GPL-3.0-only'
 function pair(sheet,magnet,basis='midpoint'){
   const g=byCode(steel,sheet),m=byCode(magnets,magnet)
   if(!g||!m||!magnets.bases.includes(basis))throw new RangeError('Unknown material or Br scenario')
   return {
     name:m.code+' · '+g.code,
     source:'B-H · '+g.source+' · '+g.url+'\n'+magnets.line(m,basis),
     ...magnets.values(m,basis),bh:g.bh.map(row=>row.slice())
   }
 }
 function losses(sheet){
   const g=byCode(steel,sheet)
   if(!g)throw new RangeError('Unknown steel')
   return {source:g.source+' · '+g.url,density:g.density,lossTable:g.lossTable.map(row=>row.slice()),
     frictionTorque:0,windageRef:0}
 }
 function snapshot(){
   return {format:'MotorMaster/MaterialLibrary/1',license,versions,kind:'estimate',
     notice:'Motor Master engineering estimates. No measured or vendor curves. See docs/steel-model.md and docs/magnet-model.md.',
     units:{bh:['T','A/m'],lossTable:['Hz','T','W/kg'],thickness:'mm',density:'kg/m³',p15_50:'W/kg',
       br20:'T',min:'T',max:'T',alpha:'%/°C',alphaRange:'°C',muR:'1'},
     steels:steel.grades,magnets:magnets.grades}
 }
 // A bibliographic index only. No measured values or implicit equivalence to an estimate.
 function domesticIndex(){
   const vendors=[
     ['bao','steel','宝钢','Baosteel','B35A230 B35A250 B35A270 B35A300 B50A350 B50A400 B50A470 B50A600 B50A800 B50A1300',
       'https://esales.baosteel.com/baosteel_products/eleSteel/cn/products/products_04_2.jsp',
       'https://esales.baosteel.com/baosteel_products/eleSteel/cn/contactus/contactus_03.jsp'],
     ['shou','steel','首钢','Shougang','20SW1200 20SW1500 25SW1250 27SW1400 35SW230 35SW250 35SW270 35SW300 50SW350 50SW400 50SW470 50SW600',
       'https://www.shougang.com.cn/u/cms/www/202412/2024122702.pdf#page=7',
       'https://www.shougang.com.cn/u/cms/www/202412/2024122702.pdf#page=17'],
     ['ep','magnet','大地熊','Earth-Panda','35TH 38TH 38EH 40EH 42UH 45UH 42SH 45SH 48SH 42M 48M 50M',
       'https://www.earth-panda.com/index.php/product/parameter/27.html',
       'https://www.earth-panda.com/index.php/service.html'],
     ['zh','magnet','正海磁材','Zhenghai','ZHN40H ZHN44H ZHN42SH ZHN46SH',
       'https://www.zhmag.com/product/properties.html','https://www.zhmag.com/network.html']
   ]
   return vendors.flatMap(([vendor,kind,zh,en,codes,url,contact])=>codes.split(' ').map(name=>({
     id:'cn-ref-'+vendor+'-'+name,name,kind,vendor,zh,en,url,contact,
     status:'reference-only',source:zh+' '+en
   })))
 }
 function sections(){
   const models=(root.MMModelica||require('./open-modelica')).records
   const research=(root.MMExperiments||require('./experimental-materials')).records
   return {format:'MotorMaster/LibrarySections/1',
     open:{estimates:[...steel.grades,...magnets.grades].map(g=>g.id),modelica:models.map(m=>m.id)},
     research:research.map(m=>m.id),domestic:domesticIndex(),local:{storage:'local-only',included:false}}
 }
 const api=Object.freeze({license,versions,pair,losses,snapshot,domesticIndex,sections})
 root.MMMaterialLibrary=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
