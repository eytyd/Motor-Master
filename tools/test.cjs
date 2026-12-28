// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// Isolate CommonJS globals, exercise both Node and VM/browser imports, report all failures.
const {execFile}=require('node:child_process')
const {readdirSync}=require('node:fs')
const path=require('node:path')
const dir=path.join(__dirname,'../workbench')
const suite=process.argv[2]||'smoke'
const smoke=['demo','physics','torque','design-guards','design-winding','drive-design',
 'slot-fill','wire-sizes','pm-drive','pm-design','pm-reuse','pm-material-flow','public-materials','pm-cn-steel','pm-cn-magnets','experimental-materials','open-modelica','material-import','material-shelf','material-library','ac-design','ac-transfer','motor-platform']
const ui=['beta-ui','beta-launch','demo-ui','pm-review-ui','ac-worker-ui','pm-cn-library-ui','material-book-ui','material-shelf-ui','experiment-library-ui','research-loss-ui']
const include=name=>/^test-.*\.cjs$/.test(name)&&name!=='test-navigation.cjs'
const files=readdirSync(dir).filter(include)
const browser=f=>/-ui(?:\d+)?\.cjs$/.test(f)||f==='test-beta-launch.cjs'
if(!['smoke','all','ui'].includes(suite))throw Error('Expected smoke, all or ui')
const queue=suite==='all'?files.filter(f=>!browser(f)):(suite==='ui'?ui:smoke).map(k=>'test-'+k+'.cjs')
const total=queue.length,failed=[]
if(suite==='ui'&&!process.env.MM_PM_PACKAGE)process.env.MM_PM_PACKAGE=path.dirname(require('../workbench/preview-path.cjs')(true))
if(!total)throw Error('Empty test suite')
const jobs=suite==='ui'?1:Math.min(4,require('node:os').availableParallelism())
async function run(){
 while(queue.length){
   const file=queue.shift(),start=Date.now()
   await new Promise(done=>execFile(process.execPath,[path.join(dir,file)],{
     cwd:path.dirname(dir),windowsHide:true,timeout:600000,maxBuffer:64*1024*1024
   },(err,out,stderr)=>{
     console.log(err?'FAIL':'PASS',file,Date.now()-start+' ms')
     if(err){failed.push(file);console.error(stderr||err.message,out.slice(-2000))}
     done()
   }))
 }
}
Promise.all(Array.from({length:jobs},run)).then(()=>{
 console.log(suite+': '+(total-failed.length)+'/'+total+' passed')
 if(failed.length){console.error('Failed:',failed.join(', '));process.exitCode=1}
}).catch(e=>{console.error(e);process.exitCode=1})
