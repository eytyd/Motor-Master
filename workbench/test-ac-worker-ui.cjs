// SPDX-License-Identifier: GPL-3.0-only
// Use the built-in demo geometry and a single position to exercise both offline solvers.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const {openDemo,openDesign}=require('./test-navigation.cjs')

async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
 try{
  const page=await browser.newPage({offline:true,acceptDownloads:true})
  page.setDefaultTimeout(15000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Unexpected network request')})
  const field=id=>page.locator('[data-af="'+id+'"]')
  const selected={cage:'cn-35w270',synrm:'cn-50w350'}
  await openDemo(page)
  await openDesign(page,'ac')
  for(const [mode,method] of [['cage','slip-harmonic-balance'],['synrm','synchronous-dq']]){
   await page.locator('[data-ac="'+mode+'"]').click()
   assert.equal(await field('steel').inputValue(),'fit-m350-50a')
   await field('level').selectOption('1')
   await field('samples').fill('1')
   await field('current').fill('3')
   if(mode==='cage'){
    await field('phases').selectOption('2')
    await field('slip').fill('4')
   }else await field('angle').fill('45')
   await field('steel').selectOption(selected[mode])
   assert.match(await field('steelSource').innerText(),/工程估算|estimate/)
   assert.equal(await field('current').inputValue(),'3')
   assert.equal(await field(mode==='cage'?'slip':'angle').inputValue(),mode==='cage'?'4':'45')
   const [worker]=await Promise.all([page.waitForEvent('worker'),field('run').click()])
   assert.match(worker.url(),/^blob:/)
   await page.locator('[data-af="run"]:enabled').waitFor({timeout:120000})
   assert.ok(await field('json').isVisible(),await field('status').innerText())
   const [file]=await Promise.all([page.waitForEvent('download'),field('json').click()])
   const {design,result}=JSON.parse(fs.readFileSync(await file.path(),'utf8').replace(/^\uFEFF/,''))
   assert.equal(design.structure,mode)
   assert.ok(result.ok)
   assert.equal(result.diagnostic.method,method)
   assert.equal(design.fieldSteel,selected[mode])
   assert.equal(result.diagnostic.material.id,selected[mode])
   assert.equal(result.diagnostic.material.kind,'estimate')
   assert.equal(result.diagnostic.material.license,'GPL-3.0-only')
   assert.equal(result.mesh.order,2)
   assert.ok(Number.isFinite(result.summary.torque))
   assert.ok(Number.isFinite(result.summary.residual)&&result.summary.residual<=2.01e-8)
   assert.ok(await field('map').isVisible())
   await field('steel').selectOption('fit-m350-50a')
   assert.equal(await field('map').count(),0)
   assert.match(await field('steelSource').innerText(),/Modelica/)
   await field('steel').selectOption(selected[mode])
   console.log(mode,'offline field solve, map and JSON passed')
  }
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#top [data-act="export"]').click()])
  const buffer=fs.readFileSync(await file.path())
  const {proj}=JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/,''))
  for(const k of Object.keys(selected))assert.equal(proj.ac[k].fieldSteel,selected[k])
  await field('steel').selectOption('fit-m350-50a')
  await page.setInputFiles('#openFile',{name:'field-steel.motor.json',mimeType:'application/json',buffer})
  await page.locator('#modal [data-act="confirm"]').click()
  await openDesign(page,'ac')
  await page.selectOption('#language','en')
  for(const [k,choice] of Object.entries(selected)){
    await page.locator('[data-ac="'+k+'"]').click()
    assert.equal(await field('steel').inputValue(),choice)
    assert.match(await field('steelSource').innerText(),/core loss stays unchanged/)
  }
  console.log('AC steel project round trip and English source notes passed')
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
