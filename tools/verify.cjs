// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const digest=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
const target=require('../workbench/preview-path.cjs')
const root=path.dirname(target(true)),win=process.argv.includes('--windows')
const read=name=>fs.readFileSync(path.join(root,name))
const manifest=new Map()
for(const line of read('SHA256SUMS.txt').toString().trim().split(/\r?\n/)){
 const m=/^([a-f0-9]{64})  ([^:\\]+)$/.exec(line)
 assert.ok(m&&!m[2].startsWith('/')&&!m[2].includes('..')&&!manifest.has(m[2]),'Invalid manifest')
 const name=m[2]
 assert.equal(digest(read(name)),m[1],name)
 manifest.set(name,m[1])
}
const html=read('Motor Master.html').toString()
const pkg=require('../package.json')
assert.equal(target.version,pkg.version)
assert.equal(pkg.license,'GPL-3.0-only')
assert.ok(html.includes('<meta name="license" content="GPL-3.0-only">'))
const legal=JSON.parse(html.match(/<script id="license-data" type="application\/json">([\s\S]+?)<\/script>/)[1])
for(const [id,name] of Object.entries({license:'LICENSE',notices:'NOTICE.md',steelModel:'docs/steel-model.md',magnetModel:'docs/magnet-model.md',modelica:'third-party/modelica-notices.txt',field:'third-party/field-data-notices.txt'})){
 assert.equal(legal[id],read(name).toString().replace(/^\uFEFF/,''),name+' not embedded intact')
 assert.deepEqual(read(name),fs.readFileSync(path.resolve(__dirname,'..',name)),name+' differs from source')
}
const labs=['ufsc','hefmag','stress','ribbon'].map(key=>'third-party/'+key+'-notices.txt')
assert.equal(legal.measurements,labs.map(f=>read(f).toString().replace(/^\uFEFF/,'')).join('\n\n'))
for(const f of labs)assert.deepEqual(read(f),fs.readFileSync(path.resolve(__dirname,'..',f)))
assert.equal(digest(legal.license.replace(/\r\n/g,'\n')),'3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986','Unexpected GPLv3 text')
assert.ok(legal.notices.includes(pkg.license))
assert.ok(html.includes("const version='"+target.version+"'"))
assert.doesNotMatch(html,/<script [^>]*src=|<(?:img|iframe|link)\b[^>]*(?:src|href)=["']https?:|[?&](?:x-sign|access_token|x-amz-signature)=/i)
const data=JSON.parse(html.match(/<script id="records" type="application\/json">([\s\S]+?)<\/script>/)[1])
assert.ok(data.dict.parameters.length>100)
for(const rows of [data.exp.design,data.exp.stats,data.exp.fits,data.db.samples,data.db.models,data.db.droneSamples??[],data.db.references]){
 assert.deepEqual(rows,[])
}
assert.equal(read('third-party/field-data-notices.txt').toString().replace(/\r/g,'').trim(),require('../workbench/pm-high-field').license.replace(/\r/g,'').trim())
const expected=new Set(['Motor Master.html','LICENSE','NOTICE.md','docs/quick-start.md','docs/steel-model.md','docs/magnet-model.md','docs/material-library.md','third-party/field-data-notices.txt','third-party/modelica-notices.txt','docs/private-materials.md',...labs,'docs/experiments.md','docs/hefmag.md','docs/other-experiments.md'])
const guide=require('../workbench/release/guide.cjs')()
expected.add(guide.filename)
assert.equal(digest(read(guide.filename)),digest(guide.html),'Incorrect offline guide')
assert.ok(guide.html.includes('v'+pkg.version)&&guide.html.includes('data:image/png;base64,'))
assert.doesNotMatch(guide.html,/(?:src|href)=["']https?:/i)
for(const name of guide.files){
 expected.add(name)
 assert.equal(digest(read(name)),digest(fs.readFileSync(path.resolve(__dirname,'..',name))),name)
}
for(const [file,content] of require('../workbench/material-pack.cjs')()){
 const name='Materials/'+file
 expected.add(name)
 assert.equal(digest(read(name)),digest(content),'Wrong public material file: '+name)
}
const catalogue=JSON.parse(read('Materials/catalog.json'))
assert.deepEqual(JSON.parse(read('Materials/modelica.json')).records,require('../workbench/open-modelica.js').records)
assert.equal(catalogue.magnets.length,40)
assert.equal(catalogue.steels.length,13)
assert.ok([...catalogue.magnets,...catalogue.steels].every(g=>g.license===pkg.license&&g.kind==='estimate'))
for(const key of ['pm-grade-db','pm-magnet-db','material-library','open-modelica','ufsc-data','hefmag-data','open-stress','open-ribbon','experimental-materials']){
 const js=read('Materials/workbench/'+key+'.js').toString()
 assert.ok(html.replace(/\r\n/g,'\n').includes(js),'Mismatched embedded library: '+key)
}
if(win){
 const source='Motor-Master-'+target.version+'-source.zip'
 expected.add('Source/'+source)
 const zip=read('Source/'+source)
 assert.equal(zip.readUInt32LE(0),0x04034b50)
 assert.deepEqual(zip,fs.readFileSync(path.resolve(__dirname,'../dist',source)),'Wrong corresponding source')
 for(const f of ['Motor Master.exe','WebView2/LICENSE.txt','WebView2/NOTICE.txt'])expected.add(f)
 const binary=read('Motor Master.exe'),page=read('Motor Master.html'),i=binary.indexOf(page)
 assert.ok(i>=4&&binary.readUInt32LE(i-4)===page.length)
}
const projects=[...manifest.keys()].filter(n=>n.startsWith('示例项目/')&&n.endsWith('.motor.json')).sort()
assert.equal(projects.length,7)
const motors=[]
for(const file of projects){
 const project=JSON.parse(read(file).toString())
 assert.equal(project.format,'MotorMaster/20')
 const p=project.proj
 assert.equal(file,'示例项目/'+p.name+'.motor.json')
 motors.push(p.ac?.mode??p.pm?.data.control)
 const drawing='示例图纸/'+p.name+'.svg',report='示例计算书/'+p.name+'.txt'
 for(const f of [file,drawing,report])expected.add(f)
 assert.match(read(drawing).toString(),/<svg\b/)
 assert.doesNotMatch(read(report).toString(),/NaN|undefined|Infinity/)
}
assert.deepEqual(motors,['foc','six','foc','foc','foc','cage','synrm'])
assert.deepEqual(new Set(manifest.keys()),expected)
console.log('Verified',manifest.size,'files including 7 projects, drawings and reports. Version',target.version)
