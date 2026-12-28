// SPDX-License-Identifier: GPL-3.0-only
// Entirely synthetic fixtures. No installed libraries or user storage are accessed.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const {parse,decode,maxBytes}=require('./material-import')
const pm=require('./pm-materials')
const mdb=text=>parse('example.MDB',text)
const amat=text=>parse('example.amat',text)
const section=(name,text)=>"$begin '"+name+"'\n"+text+"\n$end '"+name+"'"
const curve=(spec,points)=>section('permeability',spec+'\n'+section('BHCoordinates',points))
const demo=[
  '; private text file test',
  '[Header]','Version=1',
  '[样品软磁]','Type=Fixed_Solid','Solid Type = Steel','Density=7.234g/cm3',
  'Thermal Conductivity=11.2','Specific Heat=400','ElectricalResistivity=3e-7','LaminationThickness=444um',
  'Notes=仅用于输入检查',
  'HValue[ 0 ]=0','BValue[0]=0','HValue[1]=92','BValue[1]=0.87',
  'HValue[2]=321','BValue[2]=1.42',
  'Frequency[0]=40','FluxDensity[0]=0.9','LossDensity[0]=2.1',
  'Frequency[1]=40','FluxDensity[1]=1.3','LossDensity[1]=4.5','KhValue_Steinmetz=0.04',
  '[样品磁体]','Solid Type=Magnet','MagnetBrValue=1090mT','MagnetHcJValue=876kA/m','MagneturValue=1.068',
  'MagnetRefTemp=20','MagnetTempCoefBr=-0.08','ValidMagnetTemperature_Min=-5','ValidMagnetTemperature_Max=95',
  'Temperature[0]=20','HValue_Magnet[0]=-600000','BValue_Magnet[0]=0.25',
  'Temperature[1]=20','HValue_Magnet[1]=0','BValue_Magnet[1]=1.09',
  'Temperature[2]=90','HValue_Magnet[2]=-600000','BValue_Magnet[2]=0.16',
  'Temperature[3]=90','HValue_Magnet[3]=0','BValue_Magnet[3]=1.03',
  '[通用样品]','Density=8900','Specific heat=395','Thermal conductivity=123'
].join('\r\n')
const {records,warnings}=mdb(decode(Buffer.from('\uFEFF'+demo,'utf16le')))
assert.deepEqual(warnings,[])
assert.equal(records.length,3)
const [sheet,magn,other]=records
assert.deepEqual(sheet,{
  name:'样品软磁',source:'Motor-CAD',kind:'steel',notes:'仅用于输入检查',
  bh:[[0,0],[92,.87],[321,1.42]],density:7234,thickness:.444,resistivity:3e-7,thermalConductivity:11.2,specificHeat:400,
  lossTable:[[40,.9,2.1],[40,1.3,4.5]],lossCoefficients:{KhValue_Steinmetz:.04}
})
assert.deepEqual(magn,{
  name:'样品磁体',source:'Motor-CAD',kind:'magnet',notes:'',br:1.09,hcJ:876000,muR:1.068,tempC:20,
  alphaBr:-.08,alphaRange:[-5,95],
  demag:[{tempC:20,points:[[-600000,.25],[0,1.09]]},{tempC:90,points:[[-600000,.16],[0,1.03]]}]
})
assert.equal(other.kind,'other')
assert.equal(other.specificHeat,395)
assert.ok(pm.validate({name:'Synthetic',source:'Synthetic',bh:sheet.bh.map(([h,b])=>[b,h]),
  br20:magn.br,muR:magn.muR,alpha:magn.alphaBr,alphaRange:magn.alphaRange}).ok)
const partial=mdb('[X]\nMagnetBrValue=1.32').records[0]
assert.equal(partial.kind,'magnet')
for(const k of ['alphaBr','tempC','br20','muR'])assert.equal(partial[k],undefined)
assert.equal(mdb('[X]\nMagnetBrValue=1.2\nMagnetTempCoefBr=0.1\nTempCoeffMethod=1').records[0].alphaBr,undefined)
assert.equal(mdb('[X]\nHValue[2]=343\nBValue[2]=1\nBValue[1]=0\nHValue[1]=0').records[0].bh.length,2)
const point=(x,y)=>section('Coordinate','X='+x+'\nY='+y)
const legacy=curve("HUnit='kA_per_meter'\nBUnit='tesla'",[point(0,0),point('.09',.87),point(.231,1.2)].join('\n'))
const modern=curve("HUnit='A_per_meter'\nBUnit='mT'\nBTypeForSingleCurve='normal'\nIsTemperatureDependent=false",
  "DimUnits[2: '', '']\nPoints[6: 0, 0, 90, 870, \\\r\n   231, 1200]")
const sample=[
  section('$base_index$',"mass_density='600'"),
  section('Legacy',legacy+'\ncore_loss_kh=0.02\nmass_density=7234\n'+section('magnetic_coercivity',"Magnitude='0A_per_meter'")),
  section('Modern',modern),
  section('Other',"conductivity='37MS/m'\nmass_density='7777kg_per_meter3'"),
  section('Magnet',"permeability='1.09'\n"+section('magnetic_coercivity',"Magnitude='-491kA_per_meter'")),
  section('$index$',"mass_density='800'")
].join('\n')
const out=amat(sample)
assert.deepEqual(out.warnings,[])
assert.equal(out.records.length,4)
const [old,now,wire,mag]=out.records
assert.equal(old.source,'Maxwell')
assert.equal(old.kind,'steel')
assert.deepEqual(old.lossCoefficients,{core_loss_kh:.02})
assert.equal(old.density,7234)
assert.deepEqual(now.bh,old.bh)
assert.deepEqual(now.bh,[[0,0],[90,.87],[231,1.2]])
assert.equal(wire.kind,'other')
assert.equal(wire.conductivity,37e6)
assert.equal(mag.hc,491000)
assert.equal(mag.kind,'magnet')
assert.equal(mag.muR,1.09)
assert.equal(mag.br,undefined)
const curve1=section('BHCoordinates','Points[4: -2, 0, 0, .95]')
const curve2=section('BHCoordinates','Points[4: -1, 0, 0, .87]')
const hot=amat(section('M',section('permeability',[
  "HUnit='kA_per_meter'","BUnit='tesla'","BTypeForSingleCurve='intrinsic'","IsTemperatureDependent=true",
  curve1,curve2,section('Temperatures',"Temperatures[2: '18cel', '70cel']")
].join('\n')))).records[0]
assert.equal(hot.bh,undefined)
assert.equal(hot.kind,'magnet')
assert.deepEqual(hot.demag,[{tempC:18,intrinsic:true,points:[[-2000,0],[0,.95]]},
  {tempC:70,intrinsic:true,points:[[-1000,0],[0,.87]]}])
const simple=s=>amat(section('Sample',s))
const withOrigin=(unit,other='')=>curve(unit,other+'Points[4: 0, 0, 1, 1000]')
const cgs=simple(withOrigin("HUnit='Oe'\nBUnit='Gauss'")).records[0]
assert.deepEqual(cgs.bh[1],[1000/(4*Math.PI),.1])
const tempSheet=simple(legacy.replace("BUnit='tesla'","BUnit='tesla'\nIsTemperatureDependent=true"))
assert.ok(tempSheet.warnings.length&&tempSheet.records[0].curves.length)
assert.equal(tempSheet.records[0].bh,undefined)
const negative=simple(curve("HUnit='A_per_meter'\nBUnit='tesla'",'Points[4: -5, 0, 0, 1]')).records[0]
assert.equal(negative.kind,'magnet')
assert.equal(negative.bh,undefined)
assert.equal(negative.br,undefined)
function rejected(result){
  assert.equal(result.records.length,0)
  assert.ok(result.warnings.length)
}
for(const bad of [
  'HValue[0]=0\nBValue[0]=0\nHValue[2]=3\nBValue[2]=2',
  'HValue[0]=0\nBValue[0]=0\nHValue[1]=3',
  'HValue[0]=3\nBValue[0]=0\nHValue[1]=4\nBValue[1]=.2',
  'HValue[0]=0\nBValue[0]=0\nHValue[1]=4\nBValue[1]=0',
  'HValue[0]=0\nBValue[0]=0\nHValue[1]=-4\nBValue[1]=.7',
  'Frequency[0]=20\nFluxDensity[0]=1',
  'Density=Infinity','Density=NaN','Density=1e900','Density=1e-900','Density=1+2',
  'Density=900quarts','Density=1\nDensity=2','Density=-20',
  'MagnetBrValue=1.1\nValidMagnetTemperature_Min=10',
  'MagnetBrValue=1.1\nValidMagnetTemperature_Min=20\nValidMagnetTemperature_Max=15',
  '__proto__=x','constructor=x','Notes=empty'
])rejected(mdb('[X]\n'+bad))
for(const bad of [
  withOrigin("HUnit='kg'"),withOrigin("HUnit='kA_per_meter'","DimUnits[2: 'A/m', 'tesla']\n"),
  curve('','Points[3: 0,0,10]'),curve('','Points[4: 0,0,10]'),curve('','Points[4: 0,0,10,NaN]'),
  curve('',section('Coordinate','X=0')),curve("BTypeForSingleCurve='unknown'",'Points[4:0,0,1,1]'),
  legacy.replace('X=0\n','X=0\nX=2\n'),
  legacy+'\n'+legacy,legacy+'\n'+section('magnetic_coercivity',"Magnitude='-externalVar'")
])rejected(simple(bad))
assert.equal(mdb('[Ｄｅｍｏ]\nDensity=1\n[demo]\nDensity=2').records.length,1)
const mixed=mdb('[Y]\nDensity=100\n[y]\nDensity=200\n[Z]\nDensity=bad\n[Test]\nDensity=12')
assert.deepEqual(mixed.records.map(r=>r.name),['Y','Test'])
assert.equal(mixed.warnings.length,2)
rejected(mdb('[<svg>]\nDensity=20'))
const encoded=Buffer.from([0x5b,0xb2,0xc4,0xc1,0xcf,0x5d,0x0a,...Buffer.from('Density=32')])
assert.equal(mdb(decode(encoded)).records[0].name,'材料')
assert.equal(decode(new TextEncoder().encode('\uFEFF'+demo).buffer),demo)
assert.equal(decode(Buffer.from('\uFEFF'+demo,'utf16le').swap16()),demo)
assert.throws(()=>decode(new ArrayBuffer(maxBytes+1)),/16 MiB/)
assert.throws(()=>decode(Buffer.from([0,1,3])),/二进制/)
assert.throws(()=>decode(Buffer.from([0x81])),/编码/)
assert.throws(()=>decode(Buffer.from([0xef,0xbb,0xbf,0xff])),/编码/)
assert.throws(()=>parse('file.gdb',demo),/mdb/)
assert.throws(()=>parse('Granta test.amat',sample),/Granta/)
assert.throws(()=>parse('file.mdb','Encrypted=true\n'+demo),/Granta/)
assert.throws(()=>mdb('\0Standard Jet DB'),/二进制/)
assert.throws(()=>mdb('  '),/非空/)
assert.throws(()=>mdb('not a material'),/未找到/)
assert.throws(()=>amat(demo),/未找到/)
assert.throws(()=>amat("$begin 'foo'"),/不完整/)
assert.throws(()=>amat("$begin 'foo'\n$end 'bar'"),/不匹配/)
assert.throws(()=>amat("$begin 'foo'\n".repeat(33)),/嵌套/)
assert.throws(()=>mdb('[X]\nDensity=1\n'.repeat(4097)),/4096/)
const ctx=vm.createContext({TextDecoder})
vm.runInContext(fs.readFileSync(path.join(__dirname,'material-import.js'),'utf8'),ctx)
assert.deepEqual(JSON.parse(JSON.stringify(ctx.MMImport.parse('test.amat',sample))),out)
assert.equal(ctx.MMImport.decode(Buffer.from(demo)),demo)
console.log('Private material readers verified with synthetic Motor-CAD / Maxwell fixtures.')
