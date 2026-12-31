import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { importSave, load, migrateAutosave, save, slotInfo } from '../src/core/saves'
import { newGame } from '../src/core/state'
import { newDescendant } from '../src/entities/dynasty'
import { Camera } from '../src/world/camera'
import { ParticleBudget } from '../src/render/particleBudget'
import { weatherAt } from '../src/core/weather'
import { itemArt } from '../src/render/itemArt'

afterEach(() => { vi.unstubAllGlobals() })

describe('portable saves', () => {
  const storage = new Map<string, string>()
  beforeEach(() => {
    storage.clear()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    })
  })

  it('imports each named snapshot without leaking manual slot titles or overwriting other games', async () => {
    const live = newGame('Іван')
    save('auto', live)
    for (const id of [1, 2, 3] as const) {
      const state = newGame('Ґазда ' + id)
      state.money = 10 * id + .25
      state.plots.cabin.stage = 'walls'
      state.family.spouse = 'Марія'
      state.family.spouseType = 'carpathian'
      state.family.children.push({ kind: 'son', name: 'Юрко', bornAt: 8 })
      state.dynasty.children.push(newDescendant(1))
      state.hero.queue.push({ action: 'chop', target: 'tree-2', progress: .25, automatic: false })
      save(id, state, '  Зруб ' + id)
      const info = slotInfo(id)
      expect(info).toMatchObject({ available: true, title: 'Зруб ' + id, hero: state.hero.name })
      for (const label of ['Весна', '1841', 'Зруб', 'Родина — 3', 10 * id + ',25 кр.']) expect(info.description).toContain(label)
      const file = new Blob([storage.get('grazhda.wave1.' + id)!])
      expect(await importSave(file)).toEqual(state)
    }
    save(2, live, 'Інша назва')
    expect(load(1)?.money).toBe(10.25)
    expect(load(2)).toEqual(live)
    expect(load(3)?.money).toBe(30.25)
    expect(load('auto')).toEqual(live)
  })

  it('migrates legacy data once, preserving its source and later autosaves', () => {
    const old = newGame('Остап')
    old.plots.cabin.stage = 'roof'
    const json = JSON.stringify({ ...old, version: 6, stock: { ...old.stock, brush: 5 } })
    storage.set('grazhda.wave1.auto', json)
    migrateAutosave()
    expect(storage.get('grazhda.wave1.auto')).toBe(json)
    expect(load(1)).toMatchObject({ version: 9, hero: { name: 'Остап' }, stock: { wood: 7 }, camp: 'packed' })
    save('auto', newGame('Петро'))
    migrateAutosave()
    expect(load(1)?.hero.name).toBe('Остап')
    expect(load('auto')?.hero.name).toBe('Петро')
  })

  it('preserves a previously occupied slot and keeps fresh installations empty', () => {
    save(1, newGame('Марко'), 'Початок')
    save('auto', newGame('Юрій'))
    migrateAutosave()
    expect(slotInfo(1)).toMatchObject({ hero: 'Марко', title: 'Початок' })
    storage.clear()
    migrateAutosave()
    save('auto', newGame())
    migrateAutosave()
    expect(load(1)).toBeUndefined()
  })

  it('does not copy corrupt autosaves or discard progress when quota is exhausted', () => {
    storage.set('grazhda.wave1.auto', '{')
    expect(migrateAutosave).toThrow()
    expect(slotInfo('auto').available).toBe(false)
    expect(load(1)).toBeUndefined()
    save('auto', newGame('Юрій'))
    localStorage.setItem = () => { throw Error('quota') }
    expect(migrateAutosave).toThrow()
    expect(load('auto')?.hero.name).toBe('Юрій')
    expect(load(1)).toBeUndefined()
  })

  it('rejects malformed, oversized and unsupported imports before changing live progress', async () => {
    const state = newGame()
    save('auto', state)
    const bad = ['{', 'null', '[]', '{}', ...[
      { version: 99 }, { money: .01 }, { stock: { ...state.stock, logs: -1 } },
      { hero: { ...state.hero, name: ' ' } }, { dynasty: { ...state.dynasty, children: [{}] } },
      { plots: {} }, { room: { position: { x: 'x', y: 0 }, facing: 1 } },
      { hero: { ...state.hero, queue: [{ target: 'guest', action: 'chop', progress: 100, automatic: false }] } },
    ].map(change => JSON.stringify({ ...state, ...change }))]
    for (const content of bad) await expect(importSave(new Blob([content]))).rejects.toThrow()
    const text = vi.fn()
    await expect(importSave({ size: 8_000_001, text } as unknown as Blob)).rejects.toThrow()
    expect(text).not.toHaveBeenCalled()
    expect(load('auto')).toEqual(state)
  })
})

function cameraFixture() {
  vi.stubGlobal('window', new EventTarget())
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: 1280, clientHeight: 720,
    classList: { add: vi.fn(), remove: vi.fn() }, setPointerCapture: vi.fn(),
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 1280, height: 720 }),
  })
  const camera = new Camera(canvas as unknown as HTMLCanvasElement, p => p, { width: 2720, height: 1530 })
  camera.reset({ x: 1360, y: 765 })
  const tap = camera.onTap = vi.fn()
  function send(type: string, id: number, x: number, y = 380, deltaY = 0) {
    canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: id, button: 0, isPrimary: id === 1,
      clientX: x, clientY: y, deltaY, deltaMode: 0 }))
  }
  const at = (x: number) => camera.center.x + (x - 650) / camera.scale
  return { camera, tap, send, at }
}

it('only accepts an uninterrupted tap below 9 CSS pixels, including the final pointerup sample', () => {
  const { send, tap } = cameraFixture()
  send('pointerdown', 1, 300)
  send('pointerup', 1, 308)
  expect(tap).toHaveBeenCalledWith({ x: 298, y: 360 })
  send('pointerdown', 1, 300)
  send('pointerup', 1, 309)
  send('pointerdown', 1, 300)
  send('pointermove', 1, 320)
  send('pointermove', 1, 300)
  send('pointerup', 1, 300)
  for (const cancel of ['pointercancel', 'lostpointercapture']) {
    send('pointerdown', 1, 300)
    send(cancel, 1, 300)
    send('pointerup', 1, 300)
  }
  expect(tap).toHaveBeenCalledTimes(1)
})

it('pinches around a moving midpoint and never converts either release into a tap', () => {
  const { camera, tap, send, at } = cameraFixture()
  const anchor = at(750), scale = camera.scale
  send('pointerdown', 1, 650)
  send('pointerdown', 2, 850)
  send('pointermove', 2, 950)
  send('pointerup', 2, 950)
  send('pointerup', 1, 650)
  for (let i = 0; i < 60; i++) camera.update(1 / 60)
  expect(camera.scale).toBeCloseTo(scale * 1.5)
  expect(at(800)).toBeCloseTo(anchor)
  send('pointerdown', 1, 650)
  send('pointerdown', 2, 850)
  send('pointerup', 1, 650)
  send('pointerup', 2, 850)
  expect(tap).not.toHaveBeenCalled()
  send('pointerdown', 1, 650)
  send('pointerup', 1, 650)
  expect(tap).toHaveBeenCalledTimes(1)
})

it('eases wheel zoom around the cursor and clamps every map edge', () => {
  const { camera, send, at } = cameraFixture()
  const anchor = at(880), scale = camera.scale
  send('wheel', 1, 880, 400, -500)
  camera.update(1 / 60)
  expect(camera.scale).toBeGreaterThan(scale)
  expect(camera.scale).toBeLessThan(scale * 2)
  expect(at(880)).toBeCloseTo(anchor)
  for (const sign of [-1, 1]) {
    camera.focus({ x: sign * 1e5, y: sign * 1e5 })
    expect(camera.center.x + sign * 640 / camera.scale).toBeCloseTo(sign < 0 ? 0 : 2720)
    expect(camera.center.y + sign * 360 / camera.scale).toBeCloseTo(sign < 0 ? 0 : 1530)
  }
})

it('throttles and restores particle pools on sustained frame-rate changes', () => {
  const budget = new ParticleBudget()
  for (const [fps, count] of [[60, 20], [40, 10], [20, 0], [30, 0], [40, 10], [60, 20]]) {
    for (let i = 0; i < fps * 2; i++) budget.sample(1 / fps)
    expect(budget.count(20)).toBe(count)
  }
  expect(weatherAt(0, 'Зима')).toBe('wind')
})

it('keeps PWA URLs relative and icon dimensions accurate', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  expect(manifest).toMatchObject({ id: './', scope: './', start_url: './' })
  expect(manifest.icons).toHaveLength(2)
  for (const icon of manifest.icons) {
    expect(icon.src).toMatch(/^\.\/assets\/ui\//)
    const bytes = readFileSync('public/' + icon.src)
    expect(bytes.toString('ascii', 8, 16)).toBe('WEBPVP8X')
    expect(icon.sizes).toBe((1 + bytes.readUIntLE(24, 3)) + 'x' + (1 + bytes.readUIntLE(27, 3)))
  }
})

it('tracks every text-only good in the art register', () => {
  const registry = readFileSync('ART_TODO.md', 'utf8')
  for (const [key, art] of Object.entries(itemArt)) {
    if (!art) expect(registry).toContain('| `' + key + '` |')
  }
})
