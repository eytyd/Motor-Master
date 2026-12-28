// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {openDemo}=require('./test-navigation.cjs')
const L=require('./pm-losses'),db=require('./experimental-materials')
async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
 try{
   const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1400,height:1070}})
   p.setDefaultTimeout(10000)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
   const click=s=>p.locator(s).click(),ex=k=>p.locator('[data-exp="'+k+'"]')
   const family=k=>p.locator('[data-ms=family]').selectOption(k)
   const fit=async()=>{
     const bad=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('#material-book,.ms-layout,.ms-detail,.ms-side,.ex-data')].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>n.className))
     assert.deepEqual(bad,[])
     assert.doesNotMatch(await p.innerText('.ms-detail'),/NaN|undefined|Infinity/)
   }
   const shot=async name=>{
     if(!process.env.MM_SHELF_SHOTS)return
     await p.mouse.move(0,0)
     await p.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0)})
     await p.screenshot({path:path.join(process.env.MM_SHELF_SHOTS,name+'.png'),fullPage:true})
   }
   await openDemo(p)
   await p.selectOption('#language','zh')
   await click('#rail [data-act="page:book"]');await click('[data-act="lib:materials"]')
   await click('[data-shelf=research]')
   assert.equal(await p.locator('[data-row]').count(),40)
   assert.equal(await p.locator('[data-ms=family] option[value=Modelica]').count(),0)
   await family('UFSC')
   assert.equal(await p.locator('[data-row]').count(),27)
   await fit();await shot('UFSC-Loss')
   const rd=db.eligible[0]
   await ex('band').selectOption('100');assert.equal(await ex('hz').inputValue(),'100')
   await ex('hz').fill('50');assert.equal(await ex('band').inputValue(),'50')
   await ex('flux').fill('0.999844')
   assert.match(await ex('answer').textContent(),/1\.08745 W\/kg.*实测/)
   await ex('hz').fill('75')
   assert.match(await ex('answer').textContent(),/插值/)
   await ex('hz').fill('120')
   assert.match(await ex('answer').textContent(),/超出范围/)
   await ex('hz').fill('75');await ex('flux').fill('1.25')
   assert.match(await ex('answer').textContent(),/超出范围/)
   const [saved]=await Promise.all([p.waitForEvent('download'),ex('csv').click()])
   assert.deepEqual(L.parseLossCSV(fs.readFileSync(await saved.path(),'utf8')).lossTable,rd.lossTable)
   await saved.delete()
   await click('[data-chart=loop]');assert.equal(await ex('band').locator('option').count(),9)
   await ex('band').selectOption('6')
   await click('[data-exp=values] summary')
   await p.waitForSelector('[data-exp=values] tr')
   assert.equal(await p.locator('[data-exp=values] tbody tr').count(),10000)
   await ex('band').selectOption('0')
   await fit();await shot('UFSC-Loop')
   await click('[data-chart=amp]')
   assert.match(await ex('caption').textContent(),/静态磁化/)
   await click('[data-exp=credit]')
   assert.match(await p.locator('#modal details[open]').innerText(),/hgzgpcvjxk/)
   await p.keyboard.press('Escape')
   for(const [key,count] of [['HEFMAG',6],['Stress',3],['Ribbon',4]]){
     await family(key);assert.equal(await p.locator('[data-row]').count(),count)
     assert.equal(await ex('csv').count(),0)
     if(key==='HEFMAG'){
       await click('[data-chart=polar]');assert.match(await ex('chart').textContent(),/J \(T\)/)
     }
     if(key==='Ribbon')assert.equal(await p.locator('.ex-ribbon tbody tr').count(),24)
     await fit()
   }
   await p.setViewportSize({width:375,height:850})
   for(const lang of ['zh','en']){
     await p.selectOption('#language',lang)
     for(const key of ['Ribbon','Stress','HEFMAG','UFSC']){
       await family(key);await fit()
     }
   }
   assert.deepEqual(errors,[])
   console.log('Offline measured-data view, filters, CSV, loss interpolation, raw samples, bounds, licences and mobile layouts passed.')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
