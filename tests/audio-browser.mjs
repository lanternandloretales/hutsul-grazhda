import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { launchGameBrowser } from './headless.mjs'

const server = await (await createServer({ server: { host: '127.0.0.1', port: 5195, hmr: false } })).listen()
let browser
try {
  browser = await launchGameBrowser()
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    const Audio = window.AudioContext
    window.AudioContext = class extends Audio {
      constructor(...args) {
        super(...args)
        window.gameAudio = this
      }
    }
  })
  await page.goto(server.resolvedUrls.local[0])
  const hero = page.locator('[data-begin]')
  await hero.waitFor()
  assert.equal(await page.evaluate(() => !!window.gameAudio), false)
  await hero.tap()
  await page.waitForFunction(() => window.gameAudio?.state === 'running')
  for (const hidden of [true, false]) {
    await page.evaluate(hidden => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
    await page.waitForFunction(state => window.gameAudio.state === state, hidden ? 'suspended' : 'running')
  }

  const levels = await page.evaluate(async () => {
    const { Synth } = await import('/src/core/synth.ts')
    const { Ambience, queueThunder } = await import('/src/core/ambience.ts')
    const { Storm } = await import('/src/core/storm.ts')
    const { newGame } = await import('/src/core/state.ts')
    const { sound } = await import('/src/core/effects.ts')
    const { Score } = await import('/src/core/music.ts')
    const rate = 44100
    async function measure(indoors, stress = false) {
      const ctx = new OfflineAudioContext(2, rate * 3, rate)
      const s = new Synth(ctx)
      const state = newGame()
      state.fireHours = 0
      s.mix(state.settings, false)
      s.scene(indoors)
      new Ambience(s).update(state, indoors, 'rain', 12, 'Весна', { x: 16, y: 24 })
      if (stress) {
        new Score().call(s)
        for (let i = 0; i < 24; i++) sound(s, 'axe')
      }
      const buffer = await ctx.startRendering()
      let peak = 0
      let energy = 0
      for (const channel of [0, 1]) {
        const samples = buffer.getChannelData(channel)
        for (let i = 0; i < samples.length; i++) {
          peak = Math.max(peak, Math.abs(samples[i]))
          if (i >= rate * 2) energy += samples[i] ** 2
        }
      }
      return { peak, rms: Math.sqrt(energy / (2 * rate)) }
    }
    async function strings(volume) {
      const ctx = new OfflineAudioContext(2, rate * 4, rate)
      const s = new Synth(ctx)
      s.mix({...newGame().settings, musicVolume:volume}, false)
      s.pluck(146.83, 2.8, .13, .2, -.2)
      const samples = (await ctx.startRendering()).getChannelData(0)
      let peak = 0
      for(const sample of samples) peak = Math.max(peak,Math.abs(sample))
      return peak
    }
    async function thunder(close, indoors) {
      const ctx = new OfflineAudioContext(2, rate * 6, rate)
      const s = new Synth(ctx)
      s.mix(newGame().settings, false)
      s.scene(indoors)
      const storm = new Storm()
      storm.close = close
      queueThunder(s, storm, indoors)
      const samples = (await ctx.startRendering()).getChannelData(0)
      return samples.findIndex(value => Math.abs(value) > .00001) / rate
    }
    return {
      pluck: await strings(.38), nature: await strings(0),
      yard: await measure(false), cabin: await measure(true), stress: await measure(false, true),
      near: await thunder(true, false), far: await thunder(false, false), muffled: await thunder(true, true),
    }
  })
  console.log(levels)
  assert.ok(levels.pluck > .005 && levels.pluck < .12)
  assert.ok(levels.nature < .0001)
  assert.ok(levels.cabin.rms > .00001 && levels.cabin.rms < levels.yard.rms * .4)
  assert.ok(levels.stress.peak > .1 && levels.stress.peak < 1)
  // Allow for compressor lookahead and the first non-zero samples of the attack.
  assert.ok(levels.near >= .6 && levels.near < 1.53)
  assert.ok(levels.far >= 2.2 && levels.far < 4.23)
  assert.ok(levels.muffled >= 1 && levels.muffled < 3.03)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
