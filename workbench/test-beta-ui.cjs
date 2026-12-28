// SPDX-License-Identifier: GPL-3.0-only
// Offline navigation checks. MM_PM_PACKAGE optionally points at a demo with sample projects.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const previewPath=require('./preview-path.cjs')
const {openDemo,checkDesignOptions,packageFolder:folder}=require('./test-navigation.cjs')

async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1440,height:960}})
  p.setDefaultTimeout(8000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const rail='#rail [data-act^="page:"]'
  const ids=selector=>p.locator(selector).evaluateAll(nodes=>nodes.map(n=>n.dataset.act.slice(5)))
  const root=id=>p.locator('#rail [data-act="page:'+id+'"]')
  const act=id=>p.locator('[data-act="'+id+'"]:visible').first().click()
  const confirm=()=>p.locator('#modal [data-act="confirm"]').click()
  const panel=p.locator('.design-panel')
  const watts='[data-pmf="watts"]',acPower='[data-ac-param="watts"]'
  const examples=['servo','air','torque','flat','vee','cage','synrm']
  const fits=async label=>{
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
   assert.ok(overflow<=1,label+' overflows by '+overflow+' px')
  }
  async function checkNav(main,sub){
   for(const id of ['#rail','#top'])assert.ok(await p.locator(id).isVisible(),id)
   assert.deepEqual((await ids(rail+':visible')).sort(),['book','calc','design','est','folder'])
   assert.deepEqual(await ids(rail+'.selected'),[main])
   assert.deepEqual(await ids(rail+'[aria-current="page"]'),[main])
   assert.equal(await p.locator('[data-act="page:pm"],[data-act="page:ac"],[data-act="page:manual"]').count(),0)
   const specialist=sub==='pm'||sub==='ac'
   assert.equal(await panel.isVisible(),specialist)
   if(specialist){
    assert.ok(await p.locator('#'+sub+'-root').isVisible(),sub)
    assert.ok(await p.locator('[data-act="closeSpecialist"]').first().isVisible())
   }else if(main==='design'){
    assert.ok(await p.locator('#designKind').isVisible())
   }
   await fits(sub||main)
  }
  async function resume(kind){
   await act('resume:'+kind)
   await checkNav('design',kind)
  }
  async function fillManual(data){
   for(const [key,value] of Object.entries(data)){
    const field=p.locator('#d_'+key)
    const closed=field.locator('xpath=ancestor::details[not(@open)]')
    while(await closed.count())await closed.first().locator('summary').first().click()
    await field.fill(String(value))
   }
  }
  async function checkForm(kind,power){
   await checkNav('design')
   assert.equal(await p.inputValue('#designKind'),kind)
   assert.equal(await p.inputValue('#d_PN'),String(power))
  }
  async function checkAvailability(){
   await checkDesignOptions(p)
   assert.ok(await p.locator('#design-availability').isVisible())
   assert.equal(await p.locator('#design-unavailable').count(),0)
  }
  async function backToTop(selector){
   await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight))
   await act('backTop')
   assert.ok(await p.locator(selector).evaluate(el=>document.activeElement===el&&scrollY===0))
  }
  async function openExamples(fromHelp=false){
   if(fromHelp)await act('help')
   await act(fromHelp?'startDesign:examples':'openExamples')
   const list=p.locator('#modal [data-act^="example:"]:visible')
   assert.deepEqual((await list.evaluateAll(nodes=>nodes.map(n=>n.dataset.act.slice(8)))).sort(),[...examples].sort())
   assert.ok(await p.locator('#modal').evaluate(d=>d.scrollWidth<=d.clientWidth+2))
   await fits('examples')
  }
  async function importProject(input){
   await p.setInputFiles('#openFile',input)
   await confirm()
  }
  await openDemo(p)
  async function checkLicense(language){
   await act('help')
   assert.match(await p.locator('#modal').innerText(),/Motor Master 使用手册\.html/)
   const link=p.locator('#modal [data-act="licenses"]')
   assert.match(await link.innerText(),language==='zh'?/许可与第三方声明/:/License and third-party notices/)
   await link.click()
   const body=p.locator('#modal .license-view')
   assert.match(await body.innerText(),/GPL-3\.0-only/)
   const gpl=await body.locator('[data-license="license"]').textContent()
   assert.equal(gpl.trim(),fs.readFileSync(path.join(__dirname,'../LICENSE'),'utf8').replace(/\r/g,'').trim())
   assert.match(await body.locator('[data-license="notices"]').textContent(),/WebView2/)
   assert.match(await body.locator('[data-license="modelica"]').textContent(),/Modelica Association/)
   assert.match(await body.locator('[data-license="field"]').textContent(),/Pyleecan/)
   assert.match(await body.locator('[data-license="steelModel"]').textContent(),/MM-NOES-1/)
   assert.match(await body.locator('[data-license="magnetModel"]').textContent(),/MM-Br-1/)
   await fits('license')
   await body.locator('details').nth(1).locator('summary').click()
   await p.locator('#modal [data-act="help"]').click()
   await p.keyboard.press('Escape')
  }
  await checkLicense('en')
  assert.equal(previewPath.version,'1.1.0-beta.7')
  assert.equal(await p.inputValue('#language'),'en')
  await checkForm('pmsm','')
  await checkAvailability()
  assert.match(await root('design').innerText(),/New motor design/i)

  // Confirm both permanent-magnet drives and both AC routes from the same form.
  for(const [kind,control,data,dia] of [
   ['pmsm','foc',{PN:915,NN:2875,UN:48},100],
   ['bldc','six',{PN:355,NN:6100,UDC:22.2},60],
   ['im3','cage',{PN:2200,UN:380,FN:50,POLES:4,INOM:8}],
   ['synrm','synrm',{PN:1700,UN:400,FN:50,POLES:4,INOM:7}]
  ]){
   await p.selectOption('#designKind',kind)
   assert.equal(await p.inputValue('#designRotor'),'inner')
   assert.equal(await p.locator('#designRotor option[value="outer"]').isDisabled(),!dia,kind)
   await fillManual(data)
   await checkForm(kind,data.PN)
   if(kind==='pmsm')await backToTop('#designKind')
   const transferred=dia?{watts:data.PN,rpm:data.NN,bus:data.UN??data.UDC,dia}:
    {watts:data.PN,line:data.UN,hz:data.FN,poles:data.POLES,limit:data.INOM}
   await act('openSpecialist')
   if(dia)await p.fill('#launch_dia',String(dia))
   else for(const [key,n] of Object.entries(transferred)){
    assert.equal(+await p.inputValue('#launch_'+key),n,'Confirm '+kind+' '+key)
   }
   await confirm()
   await checkNav('design',dia?'pm':'ac')
   if(kind==='pmsm')await backToTop('[data-act="closeSpecialist"]')
   if(dia)assert.equal(await p.inputValue('[data-pmf="control"]'),control)
   else assert.ok(await p.locator('[data-ac="'+control+'"].primary').isVisible())
   for(const [key,n] of Object.entries(transferred)){
    const selector='['+(dia?'data-pmf':'data-ac-param')+'="'+key+'"]'
    assert.equal(+await p.inputValue(selector),n,kind+' '+key)
   }
   if(kind==='pmsm')await p.keyboard.press('Escape')
   else if(kind==='im3')await root('design').click()
   else await act('closeSpecialist')
   await checkForm(kind,data.PN)
  }
  await p.selectOption('#designKind','pmsm')
  await checkForm('pmsm',915)
  await openExamples(true)
  await p.keyboard.press('Escape')
  await checkForm('pmsm',915)
  // Loading examples must not change either the selected motor or its manual inputs.
  for(const key of examples){
   await openExamples()
   await p.locator('#modal [data-act="example:'+key+'"]').click()
   const ac=key==='cage'||key==='synrm'
   await checkNav('design',ac?'ac':'pm')
   if(ac)assert.ok(await p.locator('[data-ac="'+key+'"].primary').isVisible())
   else{
    const sample=require('./pm-design.js').presets[key]
    for(const field of ['structure','control','watts','rpm']){
     assert.equal(await p.inputValue('[data-pmf="'+field+'"]'),String(sample[field]),key+' '+field)
    }
   }
   await act('closeSpecialist')
   await checkForm('pmsm',915)
   assert.equal(await p.inputValue('#d_NN'),'2875')
  }
  await resume('pm')
  await p.locator('[data-pma="servo"]').click()
  await p.fill(watts,'935')
  const collapse=p.locator('[data-act="toggleRail"]')
  await collapse.click()
  assert.equal(await collapse.getAttribute('aria-expanded'),'false')
  await root('design').click()
  await checkForm('pmsm',915)
  await resume('ac')
  await collapse.click()
  assert.equal(await collapse.getAttribute('aria-expanded'),'true')
  assert.ok(await p.locator('[data-ac="synrm"].primary').isVisible())
  await p.fill(acPower,'825')
  await p.selectOption('#language','zh')
  await checkLicense('zh')
  await checkNav('design','ac')
  assert.match(await root('design').innerText(),/新电机设计/)
  assert.doesNotMatch(await p.innerText('#rail'),/永磁方案|异步与磁阻|手动设计/)
  assert.equal((await p.textContent('#rail .version')).trim(),'Beta 测试版　v'+previewPath.version)
  await p.locator('[data-act="theme"]').click()
  await p.locator('[data-act="palette:navy"]').click()
  assert.equal(await p.getAttribute('html','data-theme'),'navy')
  assert.equal(await p.inputValue(acPower),'825')
  // The sidebar always returns to the form. Resume preserves AC edits across pages.
  await root('calc').click()
  await checkNav('calc')
  await root('design').click()
  await checkForm('pmsm',915)
  await resume('ac')
  assert.equal(await p.inputValue(acPower),'825')
  await root('book').click()
  await checkNav('book')
  await root('design').click()
  await checkForm('pmsm',915)
  await p.reload()
  await checkForm('pmsm',915)
  assert.equal(await p.inputValue('#d_NN'),'2875')
  assert.equal(await p.inputValue('#language'),'zh')
  assert.equal(await p.getAttribute('html','data-theme'),'navy')
  await resume('pm')
  assert.equal(await p.inputValue(watts),'935')
  // A reload restores the project, while undo history is session-only.
  assert.ok(await p.locator('[data-pma="undo"]').isDisabled())
  await p.fill(watts,'925')
  await act('closeSpecialist')
  await resume('pm')
  await p.locator('[data-pma="undo"]').click()
  assert.equal(await p.inputValue(watts),'935')
  await act('help')
  await act('startDesign:design')
  await checkForm('pmsm',915)
  await p.locator('[data-act="designWinding"]').click()
  const [draft]=await Promise.all([p.waitForEvent('download'),p.locator('#top [data-act="export"]').click()])
  await root('folder').click()
  await importProject(await draft.path())
  await checkNav('design')
  assert.ok(await p.locator('#windingFields').isVisible())
  await p.locator('[data-act="designWork"]').click()
  await p.setViewportSize({width:375,height:812})
  for(const lang of ['zh','en']){
   await p.selectOption('#language',lang)
   assert.equal(await p.getAttribute('html','lang'),lang==='zh'?'zh-CN':'en')
   for(const main of ['folder','est','calc','book']){
    await root(main).click()
    await checkNav(main)
    if(main==='est'){
     const kinds=await p.locator('#kind option:enabled').evaluateAll(list=>list.map(o=>o.value))
     assert.deepEqual(kinds.sort(),['unknown','im1','im3','pmsm','bldc','axial','linear','dc','syn','step'].sort())
     assert.equal(await p.locator('#kind option:disabled').count(),0)
     assert.doesNotMatch(await p.textContent('#kind'),/开发中|In development/i)
    }
   }
   await root('design').click()
   await checkForm('pmsm',915)
   await checkAvailability()
   await openExamples()
   await p.keyboard.press('Escape')
   await resume('ac')
   assert.equal(await p.inputValue(acPower),'825')
   await act('closeSpecialist')
   assert.equal(await p.inputValue('#d_NN'),'2875')
   await resume('pm')
   assert.equal(await p.inputValue(watts),'935')
   await act('closeSpecialist')
   await checkForm('pmsm',915)
  }
  const legacy={format:'MotorMaster/9',proj:{name:'旧稿',kind:'pmsm',designKind:'pmsm',v:{},d:{PN:865,NN:2880,UN:48,ROUTE:'direct'},c:{}}}
  await importProject({name:'legacy.motor.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))})
  await checkForm('pmsm',865)
  assert.equal(await p.inputValue('#d_NN'),'2880')
  assert.equal(await p.locator('[data-act^="resume:"]').count(),0)
  if(folder){
   await p.setViewportSize({width:1440,height:960})
   const dir=path.resolve(folder,'示例项目')
   const examples=fs.readdirSync(dir).filter(f=>f.endsWith('.motor.json')).sort()
   const loaded=[]
   for(const name of examples){
    const input=path.join(dir,name)
    const {proj}=JSON.parse(fs.readFileSync(input,'utf8'))
    await root('folder').click()
    await importProject(input)
    const ac=proj.acActive&&proj.ac
    await checkNav('design',ac?'ac':'pm')
    if(ac)assert.ok(await p.locator('[data-ac="'+ac.mode+'"].primary').isVisible(),name)
    else assert.equal(await p.inputValue('[data-pmf="control"]'),proj.pm.data.control,name)
    loaded.push(ac?ac.mode:'pm')
   }
   assert.deepEqual(loaded.sort(),['cage','pm','pm','pm','pm','pm','synrm'])
   console.log('All seven sample projects opened in the expected design workspace.')
  }
  assert.deepEqual(errors,[])
  console.log('Beta design availability, independent estimator, four-motor routing, examples, drafts and bilingual 375 px layout passed.')
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
