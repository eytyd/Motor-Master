// SPDX-License-Identifier: GPL-3.0-only
// Offline regressions for the boundary between manual inputs, examples and saved designs.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const {openDemo,checkDesignOptions}=require('./test-navigation.cjs')

async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1440,height:980}})
  p.setDefaultTimeout(8000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const choose=k=>p.selectOption('#designKind',k)
  const heading=k=>p.locator('.design-heading [data-act="'+k+'"]').click()
  const confirm=()=>p.locator('#modal [data-act="confirm"]').click()
  const cancel=()=>p.locator('#modal .actions [data-act="close"]').click()
  const panel=p.locator('.design-panel')
  const pm=k=>p.locator('[data-pmf="'+k+'"]')
  const ac=k=>p.locator('[data-ac-param="'+k+'"]')
  const launch=k=>p.locator('#launch_'+k)
  const pmRatings=['watts','rpm','bus','dia']
  const acRatings=['watts','line','hz','poles','limit']
  const mode=async id=>assert.ok(await p.locator('[data-ac="'+id+'"].primary').isVisible(),id)
  async function blank(field,keys,label){
   for(const k of keys)assert.equal(await field(k).inputValue(),'',label+' '+k)
  }
  async function example(k){
   await heading('openExamples')
   await p.locator('#modal [data-act="example:'+k+'"]').click()
  }
  async function checkManual(kind){
   assert.equal(await panel.isVisible(),false)
   assert.equal(await p.locator('#modal').isVisible(),false)
   assert.equal(await p.inputValue('#designKind'),kind)
  }
  async function restore(proj){
   const buffer=Buffer.from(JSON.stringify({format:'MotorMaster/20',proj}))
   await p.setInputFiles('#openFile',{name:'legacy.motor.json',mimeType:'application/json',buffer})
   await confirm()
  }
  async function exportProject(){
   const [download]=await Promise.all([p.waitForEvent('download'),p.locator('#top [data-act="export"]').click()])
   return JSON.parse(fs.readFileSync(await download.path(),'utf8')).proj
  }
  async function unavailable(kind,outer=false){
   await checkManual(kind)
   await checkDesignOptions(p)
   assert.ok(await p.locator('#design-unavailable').isVisible(),kind)
   assert.ok(await p.locator('#designKind').isEnabled())
   assert.equal(await p.locator('#page [id^="d_"],#page [data-act="openSpecialist"]').count(),0)
   const selector=outer?'#designRotor':'#designKind'
   assert.ok(await p.locator(selector+' option:checked').isDisabled())
   if(outer)assert.equal(await p.inputValue('#designRotor'),'outer')
  }
  await openDemo(p)
  await checkManual('pmsm')
  await checkDesignOptions(p)

  // Cancel a draft and reject both ends of the diameter range before any PM project exists.
  await heading('openSpecialist')
  await launch('watts').fill('920')
  await launch('dia').fill('105')
  await cancel()
  await checkManual('pmsm')
  assert.equal(await p.inputValue('#d_PN'),'')
  assert.equal(await p.locator('[data-act="resume:pm"]').count(),0)
  await heading('openSpecialist')
  await blank(launch,pmRatings,'cancelled PM dialog')
  for(const [value,problem] of [['11','rangeUnderflow'],['1201','rangeOverflow']]){
   await launch('dia').fill(value)
   await confirm()
   assert.ok(await launch('dia').isVisible(),value)
   assert.ok(await launch('dia').evaluate((el,key)=>el.validity[key],problem))
   assert.equal(await panel.isVisible(),false)
  }
  await cancel()
  await checkManual('pmsm')

  // A blank launch must not borrow a sample rating. Restore each edited PM draft from an example.
  for(const [kind,control,sample] of [['pmsm','foc','air'],['bldc','six','servo']]){
   await choose(kind)
   await heading('openSpecialist')
   await blank(launch,pmRatings,kind+' confirmation')
   await confirm()
   await blank(pm,pmRatings,kind+' editor')
   assert.equal(await pm('control').inputValue(),control)
   await pm('watts').fill('937')
   await pm('dia').fill('107')
   await example(sample)
   assert.notEqual(await pm('control').inputValue(),control)
   assert.notEqual(await pm('watts').inputValue(),'937')
   await p.locator('[data-pma="before"]').click()
   await confirm()
   assert.equal(await pm('control').inputValue(),control)
   assert.equal(await pm('watts').inputValue(),'937')
   assert.equal(await pm('dia').inputValue(),'107')
   await blank(pm,['bus','rpm'],kind+' restored')
   await heading('closeSpecialist')
   await checkManual(kind)
   assert.equal(await p.inputValue('#d_PN'),'')
  }

  // The first induction launch must also initialize the other AC motor with empty ratings.
  await choose('im3')
  await heading('openSpecialist')
  await blank(launch,acRatings,'IM confirmation')
  await confirm()
  await mode('cage')
  await blank(ac,acRatings,'IM editor')
  await ac('watts').fill('1325')
  await p.locator('[data-ac="synrm"]').click()
  await mode('synrm')
  await blank(ac,acRatings,'first SynRM switch')
  await ac('line').fill('416')
  await example('cage')
  await mode('cage')
  assert.notEqual(await ac('watts').inputValue(),'1325')
  await heading('acRecover')
  await confirm()
  await mode('synrm')
  assert.equal(await ac('line').inputValue(),'416')
  await blank(ac,['watts','hz','poles','limit'],'restored SynRM')
  await p.locator('[data-ac="cage"]').click()
  assert.equal(await ac('watts').inputValue(),'1325')
  await heading('closeSpecialist')
  await checkManual('im3')
  assert.equal(await p.inputValue('#d_PN'),'')
  await choose('synrm')
  await heading('openSpecialist')
  await blank(launch,acRatings,'SynRM confirmation')
  await confirm()
  await mode('synrm')
  await blank(ac,acRatings,'SynRM editor')
  await heading('closeSpecialist')

  // Outer rotors remain available only for the two permanent-magnet designs.
  for(const kind of ['pmsm','bldc','im3','synrm']){
   await choose(kind)
   await checkManual(kind)
   assert.ok(await p.locator('[data-act="openSpecialist"]').isVisible(),kind)
   const permanent=kind==='pmsm'||kind==='bldc'
   assert.equal(await p.locator('#designRotor option[value="outer"]').isEnabled(),permanent)
   if(permanent){
    await p.selectOption('#designRotor','outer')
    assert.ok(await p.locator('[data-act="openSpecialist"]').isVisible())
   }else assert.equal(await p.inputValue('#designRotor'),'inner')
   assert.ok(await p.locator('.design-heading [data-act="openExamples"]').isVisible())
  }

  // Projects predating the SynRM selector identify their active motor via the AC mode.
  const legacy={
   name:'Saved SynRM',v:{},c:{},d:{PN:1710,UN:415,FN:60,POLES:4},
   acActive:true,ac:{mode:'synrm',synrm:{watts:1695,line:400,hz:60,poles:4,limit:7}}
  }
  await restore(legacy)
  await mode('synrm')
  assert.equal(await ac('watts').inputValue(),'1695')
  await heading('closeSpecialist')
  await checkManual('synrm')
  assert.equal(await p.inputValue('#d_PN'),'1710')
  await p.fill('#d_PN','1765')
  await choose('im3')
  assert.equal(await p.inputValue('#d_PN'),'')
  await p.fill('#d_PN','825')
  await p.reload()
  await checkManual('im3')
  assert.equal(await p.inputValue('#d_PN'),'825')
  await choose('synrm')
  await p.reload()
  await checkManual('synrm')
  for(const [k,n] of Object.entries({...legacy.d,PN:1765})){
   assert.equal(+await p.inputValue('#d_'+k),n,k)
  }
  await p.locator('[data-act="resume:ac"]').click()
  await mode('synrm')
  assert.equal(await ac('watts').inputValue(),'1695')
  // The one-click preview is independent from both the form and the other editor.
  await heading('closeSpecialist')
  await choose('pmsm')
  await p.locator('[data-act="previewExample:servo"]').click()
  assert.equal(await pm('watts').inputValue(),'1000')
  await pm('watts').fill('935')
  await heading('closeSpecialist')
  await choose('bldc')
  const preview=p.locator('[data-act="previewExample:air"]')
  await preview.click()
  await cancel()
  await checkManual('bldc')
  await preview.click()
  await confirm()
  assert.equal(await pm('control').inputValue(),'six')
  await p.locator('[data-pma="before"]').click()
  await confirm()
  assert.equal(await pm('watts').inputValue(),'935')
  await heading('closeSpecialist')
  await checkManual('bldc')
  await choose('synrm')
  assert.equal(await p.inputValue('#d_PN'),'1765')
  await p.locator('[data-act="resume:ac"]').click()
  assert.equal(await ac('watts').inputValue(),'1695')

  // A previous synchronous design is not a SynRM. Saving and exporting must preserve it.
  const synchronous={name:'Legacy synchronous',workspace:'design',designKind:'syn',
   v:{},c:{},d:{PN:825,FN:50,POLES:4},designs:{synrm:{d:{PN:1770}}}}
  await restore(synchronous)
  await unavailable('syn')
  await p.locator('#top button.primary[data-act="save"]').click()
  await p.fill('#pname','Legacy copy')
  await p.locator('#saveForm button[type=submit]').click()
  await p.locator('#rail [data-act="page:folder"]').click()
  await p.locator('[data-act^="load:"]').first().click()
  await confirm()
  await unavailable('syn')
  const saved=await exportProject()
  assert.equal(saved.name,'Legacy copy')
  assert.equal(saved.designKind,'syn')
  assert.deepEqual(saved.d,synchronous.d)
  await choose('synrm')
  await checkManual('synrm')
  assert.equal(await p.inputValue('#d_PN'),'1770')
  await p.fill('#d_PN','1780')
  await p.reload()
  const switched=await exportProject()
  assert.equal(switched.d.PN,1780)
  assert.deepEqual(switched.designs.syn.d,synchronous.d)

  const line={LN_FORCE:100,LN_V:1.5}
  await restore({workspace:'design',designKind:'linear',v:{},c:{},d:line})
  await p.reload()
  await unavailable('linear')
  assert.deepEqual((await exportProject()).d,line)
  await choose('pmsm')
  await checkManual('pmsm')
  assert.equal(await p.inputValue('#d_PN'),'')
  assert.deepEqual((await exportProject()).designs.linear.d,line)
  for(const kind of ['im3','synrm']){
   const d={PN:1450,DS:70,DRI:71}
   await restore({workspace:'design',designKind:kind,designRotor:'outer',v:{},c:{},d})
   await unavailable(kind,true)
   const old=await exportProject()
   assert.equal(old.designRotor,'outer')
   assert.deepEqual(old.d,d)
   await p.selectOption('#designRotor','inner')
   await checkManual(kind)
   assert.equal(await p.locator('#design-unavailable').count(),0)
   assert.equal(await p.inputValue('#d_PN'),'1450')
   assert.ok(await p.locator('[data-act="openSpecialist"]').isVisible())
  }
  assert.deepEqual(errors,[])
  console.log('Passed launch validation, PM/AC recovery, design eligibility, read-only project preservation and SynRM migration.')
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
