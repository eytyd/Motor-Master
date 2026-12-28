// SPDX-License-Identifier: GPL-3.0-only
// Prepare the local Beta package from an explicit list of outputs.
'use strict'
const path=require('node:path'),fs=require('node:fs')
const assert=require('node:assert/strict')
const hash=content=>require('node:crypto').createHash('sha256').update(content).digest('hex')
const M=require('../pm-design.js'),section=require('../pm-section.js')
require('../pm-validation.js')
require('../pm-validation-view.js')
require('../pm-load-check.js')
require('../pm-load-view.js')
require('../pm-loss-view.js')
require('../pm-ipm-view.js')
require('../pm-view.js')
const view=globalThis.MMPMView
const previewPath=require('../preview-path.cjs')
const page=previewPath(true)
const root=path.dirname(page)
const html=fs.readFileSync(page,'utf8')
assert.ok(html.includes("const version='"+previewPath.version+"'"))
const records=JSON.parse(html.match(/<script id="records" type="application\/json">([\s\S]*?)<\/script>/)[1])
assert.ok(!records.db.samples.length&&!records.exp.design.length)
assert.ok(!/[?&](?:amp;)?(?:x-sign|x-amz-signature|x-goog-signature|signature|access_token)=/i.test(html))
const files=['Motor Master.html']
const binary=process.argv.includes('--windows')
if(binary){
 const exe=fs.readFileSync(path.join(root,'Motor Master.exe'))
 const bytes=Buffer.from(html)
 const offset=exe.indexOf(bytes)
 assert.ok(offset>=4&&exe.readUInt32LE(offset-4)===bytes.length,'The Windows app must embed the current HTML build')
 assert.equal(exe.readUInt16LE(exe.readUInt32LE(0x3c)+4),0x8664)
 files.push('Motor Master.exe')
}
function write(name,content){
  const file=path.join(root,name)
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file,content)
  files.push(name)
}
const repo=path.resolve(__dirname,'../..')
const guide=require('./guide.cjs')()
write(guide.filename,guide.html)
for(const name of guide.files)write(name,fs.readFileSync(path.join(repo,name)))
for(const name of ['LICENSE','NOTICE.md','docs/quick-start.md','docs/steel-model.md','docs/magnet-model.md','docs/material-library.md','third-party/field-data-notices.txt','third-party/modelica-notices.txt','docs/private-materials.md','docs/experiments.md','docs/hefmag.md','docs/other-experiments.md',
   ...['ufsc','hefmag','stress','ribbon'].map(k=>'third-party/'+k+'-notices.txt')]){
 write(name,fs.readFileSync(path.join(repo,name)))
}
for(const [file,content] of require('../material-pack.cjs')())write('Materials/'+file,content)
if(binary){
 const name='Motor-Master-'+previewPath.version+'-source.zip'
 write('Source/'+name,fs.readFileSync(path.join(repo,'dist',name)))
}
if(binary)for(const name of ['NOTICE.txt','LICENSE.txt']){
 write('WebView2/'+name,fs.readFileSync(path.resolve(__dirname,'../windows/obj',name)))
}
for(const [id,name] of Object.entries({servo:'01 工业伺服',air:'02 航模外转子',torque:'03 无框力矩',flat:'04 一字形内埋',vee:'05 V 形内埋'})){
  // Each project starts with the same inputs as its in-app gallery entry.
  const pm=view.clean({data:M.presets[id]})
  const out=M.generate(pm.data),a=out.candidates[0]
  assert.deepEqual(out.errors,[])
  assert.ok(a?.result?.ok&&out.candidates.length>=3,id+' '+JSON.stringify(out.rejected))
  pm.pick=a.id
  if(id==='servo')pm.validation=globalThis.MMPMValidation.example(pm.data,a)
  if(id==='servo'||id==='air'||id==='torque')pm.loadCheck=globalThis.MMPMLoadCheck.example(pm.data,a)
  const kind=a.control==='six'?'bldc':'pmsm'
  const proj={name,kind,designKind:kind,rotor:a.g.rotor,designRotor:a.g.rotor,v:{},c:{},d:{},pm}
  write('示例项目/'+name+'.motor.json',JSON.stringify({format:'MotorMaster/20',proj},null,2)+'\n')
  const drawing=section.svg(a.g)
  const report=view.report(pm)
  assert.ok(drawing.includes('data-part="stator"')&&report.includes('方案 1（选中）'))
  assert.doesNotMatch(drawing,/data-part="dimensions"|<text\b| mm/)
  assert.doesNotMatch(drawing+report,/NaN|undefined|Infinity/)
  write('示例图纸/'+name+'.svg',drawing)
  write('示例计算书/'+name+'.txt','\uFEFFMotor Master　/　'+name+'\r\n'+report)
  console.log(name,out.candidates.length,'candidates,',out.checked,'checks,',out.passed,'accepted')
}
const AC=require('../ac-design')
globalThis.MMI18n={lang:'zh'}
require('../ac-view')
for(const [mode,name] of [['cage','06 鼠笼式异步'],['synrm','07 同步磁阻']]){
  const ac=AC.clean({mode})
  const out=AC.generate(mode,ac[mode]),a=out.candidates[0]
  assert.ok(out.passing>0&&!a.checks.length)
  ac[mode].pick=a.id
  const proj={name,kind:mode==='cage'?'im3':'unknown',ac,acActive:true,v:{},c:{},d:{}}
  const drawing=globalThis.MMACView.section(a),report=globalThis.MMACView.report(ac)
  assert.doesNotMatch(drawing,/<text\b| mm/)
  assert.doesNotMatch(drawing+report,/NaN|undefined|Infinity/)
  write('示例项目/'+name+'.motor.json',JSON.stringify({format:'MotorMaster/20',proj},null,2)+'\n')
  write('示例图纸/'+name+'.svg',drawing)
  write('示例计算书/'+name+'.txt','\uFEFFMotor Master　/　'+name+'\r\n'+report)
  console.log(name,out.candidates.length,'candidates,',out.passing,'accepted')
}
const sums=files.map(name=>hash(fs.readFileSync(path.join(root,name)))+'  '+name)
fs.writeFileSync(path.join(root,'SHA256SUMS.txt'),sums.join('\n')+'\n')
