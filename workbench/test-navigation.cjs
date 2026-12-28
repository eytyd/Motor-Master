// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const previewPath=require('./preview-path.cjs')
const packageFolder=process.env.MM_PM_PACKAGE
const file=packageFolder?path.resolve(packageFolder,'Motor Master.html'):previewPath(true)
const designKinds=['pmsm','bldc','im3','synrm']
const inDevelopment=['im1','syn','axial','linear','dc','step']

async function openDemo(page){
 await page.goto(pathToFileURL(file).href)
 const {db,exp}=JSON.parse(await page.textContent('#records'))
 assert.equal(db.samples.length,0,'Expected the demo without external motor samples')
 assert.equal(exp.design.length,0,'Expected the demo without external design data')
}

// Read the complete select, including disabled options which Playwright must never select.
async function checkDesignOptions(page,selector='#designKind',outer=false){
 const options=await page.locator(selector+' option').evaluateAll(nodes=>
  nodes.map(o=>({id:o.value,label:o.label.trim(),disabled:o.disabled})))
 const active=outer?['pmsm','bldc']:designKinds
 const marker=await page.inputValue('#language')==='zh'?/开发中[）)]?$/:/In development[）)]?$/i
 assert.deepEqual(options.map(o=>o.id).sort(),[...designKinds,...inDevelopment].sort(),selector)
 assert.deepEqual(options.filter(o=>!o.disabled).map(o=>o.id).sort(),[...active].sort(),selector)
 for(const {id,label} of options){
  if(inDevelopment.includes(id))assert.match(label,marker,selector+' '+id)
  else if(active.includes(id))assert.doesNotMatch(label,marker,selector+' '+id)
 }
}

// Reuse an existing project before opening an example for a fresh session.
async function openDesign(page,kind){
 const form=page.locator('#designKind')
 const panel=page.locator('.design-panel')
 const target=page.locator({manual:'#designKind',pm:'#pm-root',ac:'#ac-root'}[kind])
 if(kind!=='manual'&&await target.isVisible())return
 if(await panel.isVisible()||!await form.isVisible())await page.locator('#rail [data-act="page:design"]').click()
 await form.waitFor()
 if(kind==='manual')return
 const resume=page.locator('[data-act="resume:'+kind+'"]')
 if(await resume.isVisible())await resume.click()
 else{
  await page.locator('.design-heading [data-act="openExamples"]').click()
  await page.locator('#modal [data-act="example:'+(kind==='pm'?'servo':'cage')+'"]').click()
 }
 await target.waitFor()
}
module.exports={openDemo,openDesign,designKinds,checkDesignOptions,packageFolder}
