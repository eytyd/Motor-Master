// SPDX-License-Identifier: GPL-3.0-only
// Offline test for the public demo and its built-in parameter descriptions.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const {openDemo,openDesign}=require('./test-navigation.cjs')

async function test(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1420,height:930},offline:true})
  await p.addInitScript(()=>{try{localStorage.setItem('motor-master.language','zh')}catch{}})
  p.setDefaultTimeout(5000)
  const errors=[]
  p.on('pageerror',err=>errors.push(err.message))
  p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Network request '+req.url())})
  const act=name=>p.locator('[data-act="'+name+'"]:visible').first().click()
  const has=async(selector,pattern)=>assert.match(await p.locator(selector).innerText(),pattern)
  const download=async action=>{
   const [file]=await Promise.all([p.waitForEvent('download'),act(action)])
   return fs.readFileSync(await file.path(),'utf8').replace(/^\uFEFF/,'')
  }
  await openDemo(p)
  const {dict,db,exp}=JSON.parse(await p.textContent('#records'))
  assert.ok(dict.parameters.some(row=>row.id==='TN'))
  for(const library of [db.models,db.references,exp.stats,exp.fits,exp.references,dict.references]){
   assert.deepEqual(library,[])
  }
  await act('page:est')
  assert.equal(await p.title(),'Motor Master')
  const note=/本版未附外部电机样本与经验库/
  await has('.page-title',note)
  await has('.hero',/35\.696/)
  assert.doesNotMatch(await p.locator('.hero').innerText(),/结构示意/)
  assert.equal(await p.locator('#samples,#experience,[data-act="out:samples"]').count(),0)
  await p.locator('[data-result="TN"] summary').click()
  await act('proof:TN')
  await has('#modal',/INOM/)
  await has('#modal',/ETAN/)
  await act('close')
  await act('out:dim')
  await has('[data-result="GAP"] summary',/0\.38.*0\.42/)
  await act('examples')
  await act('demo:discrete')
  await act('pane:candidates')
  assert.equal(await p.locator('.candidate').count(),4)
  await act('examples')
  await act('demo:multi')

  await act('page:calc')
  assert.equal(await p.locator('#tools button').count(),22)
  await act('calcDemo')
  await has('#calcOut',/49\.39/)
  await openDesign(p,'manual')
  await p.selectOption('#designKind','pmsm')
  await act('designDemo')
  await has('#solution',/62\.83/)
  await act('page:book')
  await has('.page-title',note)
  assert.equal(await p.locator('[data-act^="lib:"]').count(),2)
  await p.fill('#bquery','额定轴转矩')
  await act('ref:TN')
  await has('#modal',/N·m/)
  await has('#modal',/同一额定点/)
  await act('close')

  await act('save')
  await p.fill('#pname','材料测试')
  await p.locator('#saveForm button[type="submit"]').click()
  await act('page:folder')
  await has('#page',/材料测试/)
  await p.locator('[data-act^="load:"]').first().click()
  await act('confirm')
  await has('#solution',/62\.83/)
  await act('page:est')
  await has('.hero',/35\.696/)
  const {proj}=JSON.parse(await download('export'))
  assert.equal(proj.experience,false)
  assert.equal(proj.samples,false)
  const report=await download('report')
  assert.match(report,note)
  for(const word of ['Motor Master','35.696','经验路径 关','样本路径 关','独立计算器','新电机初选']){
   assert.ok(report.includes(word),word)
  }
  assert.doesNotMatch(report,/undefined|\[object Object\]|\bNaN\b|样本筛选/)

  // User-entered B-H curves remain available without manufacturer grade catalogs.
  await openDesign(p,'pm')
  await p.locator('[data-pma="materials"]').click()
  const editor=p.locator('#pm-mat-editor')
  assert.ok(await editor.isVisible())
  assert.equal(await editor.locator('[data-mat="grade"],[data-mat="magnet"]').count(),2)
  const curve=editor.locator('[data-mat="bh"]')
  assert.ok(await curve.isEditable())
  assert.ok((await curve.inputValue()).trim().split(/\r?\n/).length>=3)
  await act('close')
  assert.deepEqual(errors,[])
  console.log('Offline demo UI tests passed')
 }finally{
  await browser.close()
 }
}
test().catch(err=>{console.error(err);process.exitCode=1})
