import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
import { createServer, preview } from 'vite'

const address = { host: '127.0.0.1', port: 5194 }
const server = process.env.GAME_PREVIEW
  ? await preview({ preview: address })
  : await (await createServer({ server: address })).listen()
let browser
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined,
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', error => { console.error(error.stack); errors.push(error.stack) })
  page.on('console', msg => {
    if (['warning', 'error'].includes(msg.type())) { console.error(msg.text()); errors.push(msg.text()) }
  })
  const loc = selector => page.locator(selector)
  const click = selector => loc(selector).click()
  const key = 'grazhda.wave1.auto'
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)
  const speed = n => click(`[data-speed="${n}"]`)
  const active = n => expect(loc('[data-speed][aria-pressed=true]')).toHaveAttribute('data-speed', String(n))
  const time = loc('[data-time]')
  const running = async n => {
    await active(n)
    await expect(time).not.toHaveText(await time.innerText())
  }
  const snap = async name => {
    if (process.env.GAME_SCREENSHOTS) await page.screenshot({ path: `node_modules/${name}.png` })
  }
  const start = async name => {
    await loc('[name=hero]').fill(name)
    await click('[data-names] button[type=submit]')
    await expect(loc('[data-hero-name]')).toHaveText(name)
  }
  const guest = loc('[data-guest]')
  const intro = async () => {
    await expect(guest).toBeVisible({ timeout: 15000 })
    await expect(guest).toContainText('панщина')
    await expect.poll(() => loc('[data-guest] img[data-art=elder_portrait]').evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
    await active(0)
  }
  const escape = () => page.keyboard.press('Escape')
  await page.addInitScript(key => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, '{')
    // Tap the game's Web Audio output before the speakers, inside the isolated page.
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...ports) {
      if (to === this.context.destination) {
        const meter = this.context.createAnalyser()
        connect.call(this, meter)
        window.gamePeak = () => {
          const samples = new Float32Array(meter.fftSize)
          meter.getFloatTimeDomainData(samples)
          return Math.max(...samples.map(Math.abs))
        }
      }
      return connect.call(this, to, ...ports)
    }
  }, key)
  await page.goto(server.resolvedUrls.local[0])
  await start('Іван')
  await loc('canvas').waitFor()
  await expect(time).toHaveText(/08:0[3-9]/, { timeout: 12000 })
  await snap('walk')
  await intro()
  await snap('intro')
  await click('[data-elder-choice=listen]')
  await running(1)
  const peak = () => page.evaluate(() => window.gamePeak())
  await expect.poll(peak).toBeGreaterThan(.0001)
  await click('[data-mute]')
  await expect.poll(peak).toBeLessThan(.00001)
  await click('[data-mute]')
  await expect.poll(peak).toBeGreaterThan(.0001)
  await speed(0)
  await snap('camp')
  await page.mouse.click(591, 389)
  await expect(guest).toContainText('каркас')
  await escape()
  await expect(guest).toBeHidden()
  await active(0)
  for (const n of [1, 2, 4]) {
    await speed(n)
    await running(n)
    await speed(0)
    const paused = await time.innerText()
    await page.waitForTimeout(350)
    assert.equal(await time.innerText(), paused)
  }
  await page.keyboard.press('Space')
  await running(4)
  await page.keyboard.press('Space')
  await active(0)
  await click('[data-menu=settings]')
  await click('[data-light=night]')
  await loc('[data-preview=season]').selectOption('Зима')
  await loc('[data-preview=weather]').selectOption('snow')
  await expect(loc('[data-season]')).toHaveText('Зима', { timeout: 15000 })
  await speed(2)
  await running(2)
  await speed(0)
  await click('[data-menu=saves]')
  await click('[data-save="1"]')
  await click('[data-new-game]')
  await start('Гнат')
  const fresh = await saved()
  assert.equal(fresh.hero.name, 'Гнат')
  assert.equal(fresh.speed, 1)
  assert.equal(fresh.hours, 8)
  assert.equal(fresh.honor, 0)
  assert.equal(fresh.chronicle.length, 1)
  assert.equal(fresh.elder.introduced, false)
  await expect(loc('[data-season]')).toHaveText('Весна')
  await expect(loc('[data-weather]')).toHaveText('Ясно')
  await expect(loc('[data-date]')).toContainText('1 квітня 1841')
  await active(1)
  await intro()
  await escape()
  await running(1)
  await click('[data-menu=saves]')
  await click('[data-load="1"]')
  await active(0)
  await expect(loc('[data-hero-name]')).toHaveText('Іван')
  await expect(guest).toBeHidden()
  await speed(1)
  await running(1)
  await speed(0)
  await click('[data-menu=store]')
  await click('[data-empty-slots]')
  const icons = loc('.inventory-grid [data-art]')
  await expect(icons).toHaveCount(Object.keys(fresh.stock).length * 2)
  await expect.poll(() => icons.evaluateAll(images => images.every(img => img.naturalWidth > 0)), { timeout: 60000 }).toBe(true)
  await escape()
  await click('[data-hero]')
  await page.mouse.click(623, 377)
  await expect(loc('[data-action=fuel]')).toBeVisible()
  await snap('fire')
  await click('[data-action=fuel]')
  await speed(4)
  await expect(loc('[data-fuel]')).toHaveText('1')
  await speed(0)
  const late = structuredClone(fresh)
  late.hours = 365 * 24 + 8
  late.speed = 0
  late.hero.name = 'Дмитро'
  late.elder.introduced = late.elder.endorsed = true
  late.plots.cabin.stage = 'roof'
  late.stock.logs = 16
  late.market.merchantUntil = late.hours + 72
  late.wildlifeEncounter = { kind: 'forestDeer' }
  late.community.pending = [{ id: 'boundary1', key: 'saga' }]
  Object.assign(late.buildings, { chopping: 1, barrel: 1, bench: 1, komora: 1 })
  await loc('[data-import-file]').setInputFiles({
    name: 'late.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(late)),
  })
  await expect(guest).toContainText('Олень')
  await escape()
  await active(0)
  await click('[data-menu=home]')
  await click('[data-inside]')
  await expect(loc('[data-outside]')).toBeVisible()
  await click('[data-menu=home]')
  await click('[data-site=furnish]')
  await click('[data-action=craftTable]')
  await speed(4)
  await expect(loc('[data-action=upgradeTable]')).toBeVisible({ timeout: 25000 })
  await speed(0)
  await snap('room')
  await page.mouse.click(535, 385)
  await expect(loc('[data-table]')).toBeVisible()
  await click('[data-outside]')
  await expect(loc('[data-outside]')).toBeHidden()
  await snap('yard')
  await click('[data-menu=travel]')
  await click('[data-merchant]')
  await click('[data-good=stone][data-deal=buy]')
  assert.equal((await saved()).stock.stone, 1)
  await click('[data-back-travel]')
  await click('[data-calendar]')
  await click('[data-open-event=boundary1]')
  await click('[data-choice=insist]')
  await click('[data-back-travel]')
  await click('[data-fair]')
  await click('[data-traveler=hero]')
  await click('[data-wait-fair]')
  await click('[data-bride=polissia]')
  await click('[data-betroth=polissia]')
  await click('[data-wait-fair]')
  await click('[data-menu=family]')
  await click('[data-family-event=spouse]')
  await loc('[name=name]').fill('Марічка')
  await click('[data-names] button[type=submit]')
  await click('[data-menu=chronicle]')
  await expect(loc('.chronicle-book')).toContainText('Марічка')
  await active(0)
  await click('[data-menu=home]')
  await click('[data-inside]')
  await click('[data-menu=saves]')
  await click('[data-new-game]')
  await start('Юрій')
  await expect(loc('[data-outside]')).toBeHidden()
  await expect(loc('[data-spouse]')).toBeHidden()
  await expect(loc('[data-hero]')).toHaveAttribute('aria-pressed', 'false')
  assert.deepEqual(await saved(), {
    ...fresh, hero: { ...fresh.hero, name: 'Юрій' },
    chronicle: [{ at: 8, text: fresh.chronicle[0].text.replace('Гнат', 'Юрій') }],
  })
  await intro()
  await click('[data-close-guest]')
  await running(1)
  await page.reload()
  await running(1)
  await expect(guest).toBeHidden()
  const visibility = hidden => page.evaluate(hidden => {
    if (hidden) Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    else delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await visibility(true)
  await active(0)
  const stopped = await time.innerText()
  await page.waitForTimeout(500)
  assert.equal(await time.innerText(), stopped)
  await visibility(false)
  await running(1)
  await page.setViewportSize({ width: 844, height: 390 })
  await speed(0)
  await active(0)
  await speed(2)
  await running(2)
  await snap('mobile')
  assert.deepEqual(errors, [])
  console.log('OK: recovery, elder, map, clock, preview, reset, slots, inventory, fire, import, wildlife, interior, crafting, trade, calendar, fair, marriage, chronicle, reload')
} finally {
  await browser?.close()
  await server.close()
}
