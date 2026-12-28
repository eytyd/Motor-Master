// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const {openDemo,openDesign}=require('./test-navigation.cjs')
const lib=require('./material-library'),M=require('./pm-materials'),L=require('./pm-losses')
const fs=require('node:fs'),path=require('node:path')
async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
 try{
  const page=await browser.newPage({offline:true,viewport:{width:1380,height:960},acceptDownloads:true})
  page.setDefaultTimeout(6000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const click=s=>page.locator(s).click()
  const book=async()=>{
    await click('#rail [data-act="page:book"]')
    await click('[data-act="lib:materials"]')
  }
  const getFile=async key=>{
    const [file]=await Promise.all([page.waitForEvent('download'),click('[data-mb="'+key+'"]')])
    const text=fs.readFileSync(await file.path(),'utf8')
    await file.delete()
    return text
  }
  await openDemo(page)
  await book()
  assert.match(await page.innerText('#material-book'),/Engineering estimates/)
  assert.equal(await page.locator('[data-mb="preview"]').count(),0)
  await page.selectOption('#language','zh')
  assert.match(await page.innerText('#material-book'),/工程估算/)
  assert.equal(await page.locator('[data-entry]').count(),53)
  await click('[data-mb="sources"]')
  assert.match(await page.innerText('#modal details[open]'),/MM-NOES-1/)
  await page.keyboard.press('Escape')
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
    [...document.querySelectorAll('#material-book,.mb-list')].every(n=>n.scrollWidth<=n.clientWidth+2)))
  await fit()
  await page.setViewportSize({width:375,height:820})
  await fit()
  await page.selectOption('#language','en')
  await fit()
  await page.setViewportSize({width:1380,height:960})
  await page.selectOption('#language','zh')
  await openDesign(page,'pm')
  await book()
  const choose=async(type,query,id)=>{
    await page.fill('[data-search="'+type+'"]',query)
    await click('[data-entry="'+id+'"]')
  }
  await choose('steel','B35A250','cn-35w250')
  await choose('magnet','N48M','mm-n48m')
  assert.deepEqual(M.deserialize(await getFile('pair')).material,lib.pair('35W250','N48M'))
  assert.deepEqual(L.parseLossCSV(await getFile('loss')).lossTable,lib.losses('35W250').lossTable)
  await choose('steel','35W270','cn-35w270')
  await choose('magnet','N42SH','mm-n42sh')
  if(process.env.MM_BOOK_SCREENSHOT){
    for(const id of ['steel','magnet'])await page.fill('[data-search="'+id+'"]','')
    await page.locator('[data-entry="mm-n42sh"]').evaluate(b=>b.parentNode.scrollTop=b.offsetTop-78)
    await page.screenshot({path:path.resolve(process.env.MM_BOOK_SCREENSHOT),fullPage:true})
  }
  await click('[data-mb="preview"]')
  const editor=page.locator('#pm-mat-editor')
  assert.equal(await editor.locator('[data-mat=magnet]').inputValue(),'mm-n42sh')
  assert.equal(await editor.locator('[data-mat=grade]').inputValue(),'cn-35w270')
  await editor.locator('[data-mat=grade]').selectOption('cn-50w470')
  await editor.locator('[data-mat=gradeLoad]').click()
  assert.equal(await editor.locator('[data-mat=name]').inputValue(),'N42SH · 50W470')
  await page.keyboard.press('Escape')
  await click('[data-pma=materials]')
  assert.notEqual(await editor.locator('[data-mat=magnet]').inputValue(),'mm-n42sh')
  await page.keyboard.press('Escape')
  await book()
  await click('[data-mb="preview"]')
  await editor.locator('[data-mat=gradeSync]').check()
  await click('[data-mat=apply]')
  await page.waitForSelector('#modal:not([open])',{state:'attached'})
  await page.reload()
  await openDesign(page,'pm')
  await click('[data-pma=materials]')
  assert.equal(await editor.locator('[data-mat=grade]').inputValue(),'cn-35w270')
  assert.equal(await editor.locator('[data-mat=magnet]').inputValue(),'mm-n42sh')
  assert.deepEqual(errors,[])
  console.log('Offline material book, aliases, pairing, download, review, cancellation and reload passed.')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
