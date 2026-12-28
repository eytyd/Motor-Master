// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Optional offline check against a local official ModelicaStandardLibrary v4.0.0 checkout.
//   node tools/modelica-source.cjs --check /path/to/ModelicaStandardLibrary
//   node tools/modelica-source.cjs --write /path/to/ModelicaStandardLibrary
// Normal builds and tests use the embedded records and need no checkout or network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const digest=x=>require('node:crypto').createHash('sha256').update(x).digest('hex')
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n')
const modulePath=path.resolve(__dirname,'../workbench/open-modelica.js')
const noticePath=path.resolve(__dirname,'../third-party/modelica-notices.txt')
const materials='Modelica/Magnetic/FluxTubes/Material/'
const groups={
 steel:['SoftMagnetic/ElectricSheet',['M330_50A','M350_50A','M530_50A','M700_100A','M940_100A']],
 hysteresis:['HysteresisTableData',['M270_50A','M330_50A','M400_50A','M400_50AP','M800_65A']],
 magnet:['HardMagnetic',['NdFeB','Sm2Co17','SmCo5','HardFerrite','PlasticNdFeB','PlasticSmCo','PlasticHardFerrite']]
}
const manifestDigest='fbc2d4643cc955f881d024f5af8fb231c27a5386772825f6f15f3ce26594d032'
const inputDigest='389b068c547bd9167022d11857fce33d2919432adae8baf4795b53bfd9873ca9'
const noticeDigest='dc94992c041518e3a85b5be3e540ca5844d56cfe8e117d632a08ec2963db3001'
const intro=[
 'Modelica Standard Library 4.0.0',
 'Modelica.Magnetic.FluxTubes',
 'Copyright (c) 2005-2020, Modelica Association and contributors',
 'https://github.com/modelica/ModelicaStandardLibrary/tree/v4.0.0/Modelica/Magnetic/FluxTubes/Material',
 'https://github.com/modelica/ModelicaStandardLibrary/blob/v4.0.0/LICENSE',
 '',
 'Motor Master adaptations',
 'Five SoftMagnetic.ElectricSheet fits sampled with mu_rApprox at 0.01 T intervals.',
 'M330-50A ends at 1.78 T and the other four end at 2.08 T. These are sampling limits.',
 'Five HysteresisTableData electrical steels retain both original static branches.',
 'Seven HardMagnetic examples use H_cBRef and B_rRef. The remanence coefficient',
 'is converted to percent per degree Celsius. No intrinsic coercivity is supplied.',
 ''
].join('\n')
const divider='\nUpstream files (SHA-256 of UTF-8 with LF line endings and no BOM)\n'
function number(text){
 const s=text.trim()
 assert.match(s,/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i)
 const v=Number(s)
 assert(Number.isFinite(v))
 return v
}
function scalar(src,key){
 const match=src.match(new RegExp('\\b'+key+'\\s*=\\s*([^,)]+)'))
 assert(match,'No '+key)
 return number(match[1])
}
function table(src,key){
 const match=src.match(new RegExp('\\b'+key+'\\s*=\\s*\\[([^\\]]+)\\]'))
 assert(match,'No '+key)
 return match[1].split(';').map(row=>{
   const pair=row.split(',').map(number)
   assert.equal(pair.length,2)
   return pair
 })
}
function parse(kind,src){
 if(kind==='hysteresis'){
   return {sigma:scalar(src,'sigma'),tabris:table(src,'tabris'),tabfal:table(src,'tabfal')}
 }
 const fields=kind==='steel'?['mu_i','B_myMax','c_a','c_b','n']:['H_cBRef','B_rRef','alpha_Br']
 const params=Object.fromEntries(fields.map(k=>[k,scalar(src,k)]))
 if(kind==='magnet'){
   assert.match(src,/\bT_ref\s*=\s*20\s*\+\s*273\.15\s*,/)
   params.T_ref=293.15
 }
 return params
}
function fromCheckout(dir){
 const names=['LICENSE','Modelica/Magnetic/FluxTubes/package.mo',
    ...['HardMagnetic/BaseData.mo','HardMagnetic/package.mo','SoftMagnetic/mu_rApprox.mo','HysteresisTableData/package.mo'].map(f=>materials+f)]
 for(const [folder,codes] of Object.values(groups))for(const c of codes)names.push(materials+folder+'/'+c+'.mo')
 const src=new Map(names.sort().map(f=>[f,read(path.resolve(dir,f))]))
 const manifest=[...src].map(([f,text])=>digest(text)+'  '+f).join('\n')
 assert.equal(digest(manifest),manifestDigest,'Wrong or modified MSL v4.0.0 files')
 const data={}
 for(const [kind,[folder,codes]] of Object.entries(groups)){
   data[kind]={}
   for(const code of codes)data[kind][code]=parse(kind,src.get(materials+folder+'/'+code+'.mo'))
 }
 const license=intro+'\n'+src.get('LICENSE').trimEnd()+'\n'
 return {data,license,manifest}
}
function block(text,start,end){
 const a=text.indexOf(start),b=text.indexOf(end)
 assert(a>=0&&b>a,'Missing block markers')
 return text.slice(a+start.length,b)
}
function run(mode,dir){
 const source=read(modulePath)
 const inputStart='// BEGIN MSL INPUT\n',inputEnd='\n // END MSL INPUT'
 const legalStart='/* BEGIN MSL NOTICE\n',legalEnd='END MSL NOTICE */'
 const prev=block(source,inputStart,inputEnd)
 const oldLegal=block(source,legalStart,legalEnd)
 let data,license,manifest
 if(dir)({data,license,manifest}=fromCheckout(dir))
 else{
   data=JSON.parse(prev)
   const split=read(noticePath).trimEnd().split(divider)
   assert.equal(split.length,2)
   ;[license,manifest]=split
 }
 assert.equal(digest(manifest),manifestDigest,'MSL file manifest mismatch')
 assert.equal(digest(license),noticeDigest,'MSL copyright and license mismatch')
 assert.equal(digest(JSON.stringify(data)),inputDigest,'MSL numerical input mismatch')
 const rendered=JSON.stringify(data,null,2).replace(/\[\n\s+([.\deE+-]+),\n\s+([.\deE+-]+)\n\s+\]/g,'[$1,$2]')
 const notices=license+divider+manifest+'\n'
 if(mode==='--write'){
   assert(dir,'Supply the official upstream v4.0.0 directory')
   const next=source.replace(inputStart+prev+inputEnd,()=>inputStart+rendered+inputEnd)
     .replace(legalStart+oldLegal+legalEnd,()=>legalStart+license+legalEnd)
   fs.writeFileSync(modulePath,next)
   fs.writeFileSync(noticePath,notices)
 }else{
   assert.equal(mode,'--check')
   assert.equal(oldLegal,license)
   assert.equal(read(noticePath),notices)
   assert.equal(prev,rendered)
 }
}
if(require.main===module){
 const [mode='--check',dir]=process.argv.slice(2)
 run(mode,dir)
 console.log('Modelica 4.0.0 inputs '+(mode==='--write'?'regenerated':'verified'))
}
module.exports={run}
