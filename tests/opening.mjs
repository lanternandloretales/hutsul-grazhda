import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { expect } from '@playwright/test'
import { launchGameBrowser } from './headless.mjs'

// Read-only sampling of actual Pixi frames. No game references, commands, fixture saves or clock overrides.
const server = await (await createServer({ cacheDir:'node_modules/.vite-opening',server:{host:'127.0.0.1',port:5201,hmr:false}, plugins:[{
  name:'observe-frames', enforce:'pre',
  transform(src,id) {
    if (!id.endsWith('/src/main.ts')) return
    return src.replace('hud.positionOverlay(view, state)', `hud.positionOverlay(view, state)
      const sample = window.audit ??= {hits:0, tilt:0, frames:0, fades:0, indoor:false, visible:false}
      const tree = view.nodes.get('tree-0')
      sample.start ??= performance.now()
      sample.frames++
      sample.fps = Math.round(1000*(sample.frames-1)/(performance.now()-sample.start))
      if (view.axeImpact && tree.offset.rotation && view.atmosphere.debris.some(p=>p.sprite.visible)) {
        const bounds = view.screenBounds('tree-0')
        if (bounds.x>24 && bounds.x<innerWidth-24 && bounds.bottom<innerHeight-96) sample.hits++
      }
      if (view.falling) sample.tilt = Math.max(sample.tilt, Math.abs(tree.offset.rotation))
      sample.stump = tree.previous === 'stump'
      const dark = view.dip.visible && view.dip.alpha > .45
      if (dark && !sample.dark) sample.fades++
      sample.dark = dark
      sample.visible = view.dip.visible
      sample.indoor = view.room.root.visible
    `)
  }
}]})).listen()
const browser = await launchGameBrowser()
const page = await browser.newPage({viewport:{width:393,height:760},deviceScaleFactor:2,isMobile:true,hasTouch:true})
const errors = []
page.setDefaultTimeout(18000)
page.on('pageerror',e=>{ errors.push(e.message); console.error(e) })
page.on('console',m=>{if (['error','warning'].includes(m.type())) errors.push(m.text())})
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
const tap = selector => page.locator(selector).tap()
const snap = name => page.screenshot({path:'node_modules/release10/'+name+'.jpg',quality:91})
const saved = () => page.evaluate(()=>JSON.parse(localStorage.getItem('grazhda.wave1.auto')))
const wait = async action => {
  await page.locator('[data-queue]').waitFor({state:'hidden',timeout:110000})
  const s = await saved()
  console.log(action,s.hours.toFixed(2),s.camp,s.plots.cabin.stage,'wood',s.stock.wood,'stone',s.stock.stone,
    Object.values(s.hero.needs).map(Math.floor))
  assert.equal(s.hero.queue.length,0)
  return s
}
const menu = id => tap('.menus [data-menu='+id+']')
const work = async (site,key) => {
  if (site==='tent') {
    await menu('build')
    await tap('.plan-art[data-site=tent]')
  } else if (site==='bag') {
    await tap('[data-meals]')
    await tap('[data-meal=kulesha]')
    return wait(key)
  } else {
    await menu('craft')
    await tap('.square-slot[data-site='+site+']')
  }
  await tap('[data-action='+key+']')
  return wait(key)
}
const build = async key => {
  await menu('build')
  await tap('[data-build=cabin][data-action='+key+']')
  return wait(key)
}
const step = async (id,key) => {
  const mark = page.locator('.beacon[data-goal="'+id+'"]')
  await mark.waitFor()
  await page.waitForTimeout(1250)
  const box = await mark.boundingBox()
  assert.ok(box && box.x>0 && box.x<393 && box.y>90 && box.y<680,JSON.stringify(box))
  await page.touchscreen.tap(box.x,box.y)
  await tap('[data-action='+key+']')
  if (key==='chop') {
    await page.waitForFunction(()=>audit.hits>0)
    await snap('chop')
  }
  return wait(key)
}
try {
  await page.addInitScript(()=>{
    window.Telegram={WebApp:{initData:'qa',ready(){},expand(){},safeAreaInset:{top:26,bottom:18},
      contentSafeAreaInset:{top:32},viewportStableHeight:760,disableVerticalSwipes(){},enableClosingConfirmation(){}}}
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(()=>window.audit?.frames>10)
  await snap('title')
  await tap('[data-begin]')
  await tap('[data-random-name]')
  await tap('[data-names] button[type=submit]')
  await page.waitForTimeout(1000)
  await snap('guide')
  await tap('[data-tempo]')
  await tap('[data-speed="4"]')
  await step('fire','fuel')
  await step('bridge','drawWater')
  await step('tree-0','chop')
  await page.waitForFunction(()=>audit.stump)
  const stats = await page.evaluate(()=>window.audit)
  console.log('Pixi', stats)
  assert.ok(stats.hits>=2 && stats.tilt>.4)
  await step('fire','cookKulesha')
  await step('tent','kurenFrame')
  let s = await step('tent','kuren')
  assert.equal(s.camp,'kuren')
  await expect(page.locator('.guide')).toBeHidden()
  await expect(page.locator('.loot')).toBeHidden()
  if (s.hours<20) s = await work('fire','warm')
  assert.ok(s.hours%24>=20 || s.hours%24<6)
  await menu('build')
  await tap('.plan-art[data-site=tent]')
  await tap('[data-action=sleep]')
  await page.locator('[data-sleep-time]').filter({hasText:'⏩'}).waitFor()
  const start = Date.now()
  await page.waitForFunction(()=>!document.querySelector('[data-sleep-time]').textContent.includes('⏩') ||
    document.querySelector('[data-sleep]').hidden)
  assert.ok(Date.now()-start<6500)
  await wait('night')
  await build('hutSite')
  await menu('build')
  await tap('[data-plan=cabin] [data-locate=stone]')
  await expect(page.locator('[data-panel]')).toContainText(/валун|каміння/i)
  await snap('stone')
  await tap('[data-action=clear]')
  await wait('garden')
  await menu('build')
  await tap('[data-panel] details summary')
  await tap('[data-panel] details [data-locate=stone]')
  await tap('[data-action=clear]')
  await wait('boulder')
  s = await saved()
  await page.reload()
  await expect(page.locator('[data-continue]')).toContainText(s.hero.name)
  await tap('[data-continue]')
  assert.equal((await saved()).hours,s.hours)
  await expect(page.locator('.guide')).toBeHidden()
  assert.deepEqual(errors,[])
  console.log('OK opening, night and restore')
  if (!process.env.OPENING_ONLY) await roofRoute()
} catch (e) {
  await snap('failure')
  console.log(errors,await page.locator('body').innerText())
  throw e
} finally { await browser.close(); await server.close() }

async function roofRoute() {
  // Continue the same dynasty through the roof. Read the last autosave only to choose food, rest and supplies.
  const recover = async () => {
    let s = await saved()
    if (s.market.merchantUntil>s.hours && s.stock.flour<=2 && s.money>=16) {
      await menu('travel')
      await tap('[data-merchant]')
      for (let i=0;i<4;i++) await tap('[data-good=flour][data-deal=buy]')
      await tap('[data-panel] [data-close]')
      s = await saved()
    }
    if (s.hero.needs.rest<42) s = await work('tent','sleep')
    if (s.hero.needs.warmth<46 && (s.stock.wood || s.fireHours>3)) s = await work('fire','warm')
    if (s.hero.needs.satiety<48 && (s.stock.kulesha || s.stock.wood || s.fireHours>3)) {
      if (!s.stock.kulesha) {
        if (!s.stock.water) s = await work('bridge','drawWater')
        if (s.fireHours<2) s = await work('fire','fuel')
        s = await work('fire','cookKulesha')
      }
      s = await work('bag','eat')
    }
    return s
  }
  for (const [key,wood,stone] of [['hutFooting',2,2],['foundation',0,8],['walls',16,0],['rafters',6,0],['roof',6,0]]) {
    for (let i=0;i<18;i++) {
      const s = await recover()
      if (s.stock.wood<wood+2) {
        await menu('travel')
        await tap('[data-action=forestTrip]')
        await wait('forest')
      } else if (s.stock.stone<stone) await work('bridge','gatherStone')
      else if ((await build(key)).plots.cabin.stage===key) break
    }
    assert.equal((await saved()).plots.cabin.stage,key)
  }
  await expect(page.locator('[data-moment]')).toContainText('Перша власна колиба')
  await page.waitForFunction(()=>document.querySelector('.moment-art')?.naturalWidth > 0 &&
    getComputedStyle(document.querySelector('[data-moment]')).opacity === '1')
  await snap('roof')
  await menu('home')
  await page.waitForFunction(()=>audit.indoor && !audit.visible)
  await menu('home')
  await page.waitForFunction(()=>!audit.indoor && !audit.visible)
  assert.equal(await page.evaluate(()=>audit.fades),2)
  assert.deepEqual(errors,[])
  console.log('OK first roof, both scene transitions and clean console',await page.evaluate(()=>audit))
}
