import assert from 'node:assert/strict'
import { launchGameBrowser } from './headless.mjs'
import { expect } from '@playwright/test'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'

const server = await (await createServer({ server: { host: '127.0.0.1', port: 5198, hmr: false } })).listen()
const dir = process.env.GAME_SCREENSHOTS || 'node_modules/visual'
mkdirSync(dir, { recursive: true })
let browser
try {
  browser = await launchGameBrowser()
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', e => { errors.push(e.stack); console.error(e) })
  page.on('console', msg => { if (['warning', 'error'].includes(msg.type())) { errors.push(msg.text()); console.warn(msg.text()) } })
  const loc = selector => page.locator(selector)
  const click = selector => loc(selector).click()
  const snap = async name => {
    await page.mouse.move(4, 4)
    await page.waitForTimeout(850)
    await expect.poll(() => loc('img[data-art]:visible').evaluateAll(images => images.every(img => img.naturalWidth > 0)), {timeout:20000}).toBe(true)
    await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 93 })
    console.log(name, await page.evaluate(() => [...document.querySelectorAll('.hud-top,.holdings,[data-panel]')].map(el => [el.clientWidth, el.scrollWidth])))
  }
  await page.goto(server.resolvedUrls.local[0])
  const fixture = await page.evaluate(async () => {
    const { newGame } = await import('/src/core/state.ts')
    const { pairedSprites } = await import('/src/render/sprites.ts')
    const { Scene } = await import('/src/render/scene.ts')
    const render = Scene.prototype.render
    Scene.prototype.render = function (...args) {
      const result = render.apply(this, args)
      if (!window.sceneReady && !this.library.loading && !this.library.queue.length && this.nodes.get('tree-0').hasImage && this.nodes.get('hero').hasImage) {
        window.pairs = pairedSprites.filter(key => !this.library.textures.has(key))
        window.sceneReady = true
      }
      window.cabinReady = this.nodes.get('cabin').hasImage && this.halo?.some(copy => copy.visible)
      const sleeping = args[0].hero.queue[0]?.sleepStart
      if (sleeping && !window.sleepStart) window.sleepStart = performance.now()
      if (!sleeping && window.sleepStart && !window.slept) window.slept = performance.now() - window.sleepStart
      return result
    }
    const { InteriorView } = await import('/src/render/interior.ts')
    const original = InteriorView.prototype.render
    let stove, off
    window.framesSeen = { misses: 0, lit: 0, off: 0 }
    InteriorView.prototype.render = function (state, ...args) {
      original.call(this, state, ...args)
      const piece = this.pieces.get('stove')
      if (!stove && piece?.visible) { stove = piece; off = piece.texture }
      if (stove) {
        if (stove !== piece || !piece.visible || (piece.texture === off) === (state.stoveHours > 0)) window.framesSeen.misses++
        window.framesSeen[state.stoveHours > 0 ? 'lit' : 'off']++
      }
    }
    const s = newGame('Іван')
    s.elder.introduced = true
    s.speed = 0
    s.lastSpeed = 4
    return s
  })
  await click('[data-begin]')
  await click('[data-random-name]')
  await loc('[data-names] button[type=submit]').click()
  const load = async state => {
    await loc('[data-import-file]').setInputFiles({ name:'fixture.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(state)) })
    await expect(loc('[data-hero-name]')).toHaveText(state.hero.name)
  }
  await load(fixture)
  await loc('canvas').waitFor()
  await page.waitForFunction(() => window.sceneReady, null, { timeout: 60000 })
  assert.deepEqual(await page.evaluate(() => window.pairs), [])
  await snap('01-camp')
  await click('[data-menu=build]')
  await click('.plan-art[data-site=tent]')
  await click('[data-action=sleep]')
  await loc('[data-sleep]:visible').waitFor()
  await expect(loc('[data-panel]')).toBeHidden()
  await loc('[data-wake]').click({trial:true})
  await snap('08-sleep')
  await loc('[data-sleep]').waitFor({state:'hidden'})
  const ms = await page.evaluate(() => window.slept)
  console.log('7 h of sleep in ms', ms)
  assert.ok(ms > 2500 && ms < 3500)
  await expect(loc('[data-speed="0"]')).toHaveAttribute('aria-pressed', 'true')
  await click('[data-menu=build]')
  await click('.plan-art[data-site=tent]')
  await click('[data-action=sleep]')
  await click('[data-wake]')
  await expect(loc('[data-sleep]')).toBeHidden()
  await expect(loc('[data-speed="0"]')).toHaveAttribute('aria-pressed', 'true')
  const late = structuredClone(fixture)
  late.hours = 24 * 18 + 12
  late.plots.cabin.stage = 'roof'
  late.camp = 'kuren'
  late.guest.phase = 'done'
  late.fireHours = 0
  late.plots.garden = { stage:'sown', readyAt: late.hours - 4 }
  Object.assign(late.stock,{ wood:17, stone:5, rope:2, water:4, herbs:3, bread:3, banosh:1 })
  Object.assign(late.dynasty.skills, { axe:207, land:77, hearth:34, trade:12 })
  await load(late)
  await page.mouse.move(640, 498)
  await page.mouse.wheel(0,-440)
  await page.waitForTimeout(450)
  await click('[data-menu=build]')
  await click('.plan-art[data-site=cabin]')
  await page.waitForFunction(() => window.cabinReady)
  await loc('[data-toast]').waitFor({state:'hidden'})
  await snap('02-cabin')
  await click('[data-inside]')
  await click('[data-menu=craft]')
  await click('[data-site=stove]')
  await loc('[data-action=lightStove]').waitFor()
  await snap('03-stove-off')
  await click('[data-action=lightStove]')
  await expect(loc('[data-panel]')).toBeHidden()
  await page.waitForFunction(()=>window.framesSeen.lit>0)
  await click('[data-menu=craft]')
  await click('[data-site=stove]')
  await expect(loc('[data-panel]')).toContainText('горить', { timeout: 15000 })
  await snap('04-stove-lit')
  const seen = await page.evaluate(() => window.framesSeen)
  console.log('stove frames',seen)
  assert.ok(seen.off && seen.lit && !seen.misses)
  await click('[data-menu=home]')
  await click('[data-hero] .portrait-card')
  await snap('05-skills')
  late.hours = 11 * 24 + 47
  late.stoveHours = 6
  late.fireHours = 3
  late.hero.position = { x: 21, y: 26 }
  await load(late)
  await page.waitForTimeout(3900)
  await snap('06-night-rain')
  await expect(loc('[data-weather]')).toHaveText('Дощ')
  for (const width of [568, 667, 740, 812, 844, 915, 1024, 1280]) {
    await page.setViewportSize({width, height:390})
    const layout = await page.evaluate(() => ['.hud-top', '.holdings'].map(selector => {
      const el = document.querySelector(selector)
      return el.scrollWidth - el.clientWidth
    }))
    assert.deepEqual(layout,[0,0], 'HUD overflow at ' + width)
  }
  await page.setViewportSize({width:844, height:390})
  await click('[data-meals]')
  await snap('07-mobile')
  assert.ok(await loc('.holdings').evaluate(el => el.scrollWidth <= el.clientWidth))
  await click('[data-meal=banosh]')
  await expect(loc('[data-food]')).toHaveText('3', { timeout:10000 })
  await expect(loc('[data-speed="0"]')).toHaveAttribute('aria-pressed','true')
  await click('[data-menu=settings]')
  await click('[data-free-time]')
  await expect(loc('[data-speed="4"]')).toHaveAttribute('aria-pressed','true')
  await click('[data-free-time]')
  await expect(loc('[data-speed="0"]')).toHaveAttribute('aria-pressed','true')
  // Resume a nearly finished roof, use the one-order speed control, then verify the chapter artwork.
  await page.setViewportSize({width:393,height:760})
  const building = structuredClone(fixture)
  building.hours = 12
  building.lastSpeed = 1
  building.camp = 'kuren'
  building.plots.cabin.stage = 'rafters'
  building.pausedWork = [{action:'roof',target:'cabin',progress:13}]
  Object.assign(building.stock,{ wood:12, nails:8 })
  await load(building)
  await click('[data-menu=build]')
  await click('[data-build=cabin][data-action=roof]')
  await click('[data-boost]')
  await expect(loc('[data-job-status]')).toHaveText('⏩ 4×')
  await expect(loc('[data-moment]')).toContainText('Перша власна колиба',{timeout:22000})
  await snap('09-moment')
  assert.ok(await loc('.moment-art').evaluate(image=>image.naturalWidth>0))
  await expect(loc('[data-speed="0"]')).toHaveAttribute('aria-pressed','true')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
