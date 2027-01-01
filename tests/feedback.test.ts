import { afterEach, expect, it, vi } from 'vitest'
import { Container, Graphics, Texture } from 'pixi.js'
import { createLoop, order } from '../src/core/game'
import { decode } from '../src/core/saves'
import { newGame } from '../src/core/state'
import type { AtmospherePreview } from '../src/core/weather'
import { renderQuality } from '../src/render/particleBudget'
import { Scene } from '../src/render/scene'
import { colors } from '../src/render/feedback'
import { actorColor, objectColor } from '../src/render/selection'
import { fire, project, type Point } from '../src/world/map'

// Exercise the actual Pixi display lists without a GPU or asset downloads.
vi.mock('../src/render/terrain', async importOriginal => ({
  ...await importOriginal<typeof import('../src/render/terrain')>(),
  makeTerrain: () => new Graphics(), zoneLabels: () => {},
}))
afterEach(() => vi.unstubAllGlobals())

function fixture() {
  const ctx = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }) },
    { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) })
  const canvas = { getContext: (id: string) => id === '2d' ? ctx : null,
    setAttribute() {}, addEventListener() {}, classList: { remove() {} } }
  vi.stubGlobal('document', { createElement: () => ({ ...canvas }), querySelector: () => null })
  vi.stubGlobal('window', { addEventListener() {} })
  const app = { canvas, screen: { width: 1200, height: 700 }, stage: new Container(), renderer: { render: vi.fn() } }
  const state = newGame()
  state.hours = 23
  state.fireHours = 0
  state.elder.introduced = true
  const loop = createLoop(() => {})
  const move = (point: Point) => scene.camera.indoors ? loop.moveInside(state, point) : loop.move(state, point, false)
  const image = Object.assign(new Texture({ source: Texture.WHITE.source }), { opaque: (x:number,y:number) => x>=0 && y>=0 && x<1 && y<1, bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 } })
  const scene = Reflect.construct(Scene, [app, { append() {} }, vi.fn(), move, { get: () => image }, 'Весна'])
  const frame = (dt = .016, target?: string, selected = false, preview: AtmospherePreview = { weather: 'clear' }) =>
    scene.render(state, dt, selected, target, false, loop.moving, preview, 1, loop.routeFor(state, scene.camera.indoors))
  return { scene, state, loop, frame }
}

const visible = (group: Container) => group.children.filter(child => child.visible)

it('has zero local light at night even with legacy fuel, walking or selected', () => {
  const { scene, state, loop, frame } = fixture()
  const old = { ...state, torchHours: 3 }
  expect(decode(JSON.stringify(old))).not.toHaveProperty('torchHours')
  const wood = state.stock.wood
  frame()
  const lamps = scene.atmosphere
  expect(visible(lamps.rays)).toHaveLength(0)
  expect(lamps).not.toHaveProperty('torch')
  loop.move(state, { x: 25, y: 24 }, true)
  loop.advance(state, .5)
  Object.assign(state, { torchHours: 3 })
  frame(.1, undefined, true)
  expect(visible(lamps.rays)).toHaveLength(0)
  expect(lamps.fireCore.visible).toBe(false)
  expect(state.stock.wood).toBe(wood)
})

it('keeps the hero unlit through storm flashes and day changes, even while selected', () => {
  const { scene, state, frame } = fixture()
  const lamps = scene.atmosphere
  for (const time of ['night', 'morning', 'day', 'evening', 'night'] as const) {
    const sky = frame(.045, undefined, true, { time, weather: 'storm' })
    expect(sky.weather).toBe('storm')
    expect(visible(lamps.rays)).toHaveLength(0)
    expect(lamps.fireCore.visible).toBe(false)
    const [ring] = visible(scene.markers.root)
    expect(ring.tint).toBe(colors.family)
    expect(visible(ring)).toHaveLength(1)
  }
  state.fireHours = 2
  frame(0, undefined, false, { time: 'night', weather: 'storm' })
  expect(visible(lamps.rays)).toEqual([lamps.fireWash])
  expect(lamps.fireWash.x).toBeCloseTo(project(fire).x)
  expect(lamps.fireWash.width / (215 * lamps.hearth.scale)).toBeCloseTo(2.4, 1)
  state.fireHours = 0
  frame(.016, undefined, false, { time: 'night', weather: 'storm' })
  expect(visible(lamps.rays)).toHaveLength(0)
  expect(lamps.fireCore.visible).toBe(false)
  expect(visible(scene.markers.root)).toHaveLength(0)
})

it('draws selection and taps above wet reflections and lightning in map coordinates', () => {
  const { scene, state, frame } = fixture()
  state.plots.cabin.stage = 'roof'
  const storm = { time: 'night', weather: 'storm' } as const
  frame(.01, 'cabin', true, storm)
  scene.feedback.tap(scene.hero.root, 'walk')
  frame(.045, 'cabin', true, storm)
  const { atmosphere, markers, feedback, world, app } = scene
  expect(scene.storm.flash).toBe(1)
  expect(atmosphere.lightning.root.visible).toBe(true)
  expect(atmosphere.reflections[0].visible).toBe(true)
  expect(visible(markers.root).map(m => m.tint)).toEqual([colors.work, colors.family])
  expect(feedback.drops[0].waves[0].tint).toBe(colors.walk)
  for (const layer of [markers.root, feedback.root]) {
    expect(app.stage.getChildIndex(layer)).toBeGreaterThan(app.stage.getChildIndex(atmosphere.root))
    expect(layer.toGlobal(scene.hero.root)).toEqual(world.toGlobal(scene.hero.root))
  }
  frame()
  expect(atmosphere.reflections[0].visible || atmosphere.lightning.root.visible).toBe(false)
  scene.interior(true)
  frame(.05)
  expect(scene.dip.alpha).toBeCloseTo(Math.SQRT1_2)
  expect(markers.root.visible).toBe(true)
  frame(.05)
  expect(scene.dip.alpha).toBeCloseTo(1)
  frame(.1)
  expect(scene.dip.visible).toBe(false)
  expect(markers.root.visible).toBe(false)
})

it('caps high-DPR mobile particles even after frame rate recovery and rotation', () => {
  const { scene, frame } = fixture()
  const mobile = renderQuality(390, 844, 3, true)
  expect(mobile).toEqual({ resolution: 1.25, particles: .6, maxFPS: 60 })
  expect(renderQuality(844, 390, 3, false)).toEqual(mobile)
  expect(renderQuality(1024, 768, 2, true)).toEqual(mobile)
  expect(renderQuality(390, 844, 1, true).resolution).toBe(1)
  expect(renderQuality(1440, 900, 3, false)).toEqual({ resolution: 1, particles: 1, maxFPS: 0 })
  const { budget, downpour } = scene.atmosphere
  budget.limit = mobile.particles
  scene.app.screen = { width: 844, height: 390 }
  for (const [fps, count] of [[40, 30], [20, 0], [60, 60]]) {
    for (let i = 0; i < fps * 2; i++) budget.sample(1 / fps)
    expect(budget.count(100)).toBe(count)
    frame(.016, undefined, false, { weather: 'storm' })
    expect(visible(downpour.rain).length).toBeGreaterThan(0)
    expect(visible(downpour.rain).length).toBeLessThanOrEqual(75)
  }
})

it('lights a 2.4× camp clearing with a golden core, then extinguishes both zones', () => {
  const { scene, state, frame } = fixture()
  state.fireHours = 1
  frame(0)
  const { fireWash, fireCore, hearth } = scene.atmosphere
  expect(fireWash.visible && fireCore.visible).toBe(true)
  expect(fireWash.width / (215 * hearth.scale)).toBeCloseTo(2.4)
  expect(fireWash.x).toBeCloseTo(project(fire).x)
  expect(fireWash.tint).toBe(0xe07a2b)
  expect(fireCore.tint).toBe(0xffd27d)
  expect(fireCore.width).toBeLessThan(fireWash.width)
  const brightness = fireCore.alpha
  frame(.25)
  expect(fireCore.alpha).not.toBe(brightness)
  state.fireRemoved = true
  frame()
  expect(fireWash.visible || fireCore.visible).toBe(false)
})

it('recycles overlapping tap ripples and clears the route on arrival', () => {
  const { scene, state, loop, frame } = fixture()
  frame()
  const feedback = scene.feedback
  const pool = feedback.drops.map((drop: { root: Container }) => drop.root)
  const point = scene.world.toGlobal(project({ x: 25, y: 24 }))
  scene.camera.onTap(point)
  frame(.2)
  expect(loop.moving).toBe(true)
  expect(pool[0].visible).toBe(true)
  expect(feedback.drops[0].waves[0].tint).toBe(colors.walk)
  expect(feedback.beacon.visible).toBe(true)
  expect(visible(feedback.steps).length).toBeGreaterThan(1)
  for (let i = 0; i < 12; i++) scene.camera.onTap(point)
  expect(pool.every((root: Container, i: number) => root === feedback.drops[i].root && root.visible)).toBe(true)
  expect(feedback.drops).toHaveLength(pool.length)
  frame(.66)
  expect(pool.some((root: Container) => root.visible)).toBe(false)
  expect(feedback.beacon.visible).toBe(true)
  loop.advance(state, 45)
  frame()
  expect(feedback.beacon.visible || feedback.steps.visible).toBe(false)
})

it('rejects water and walls without rerouting, and draws a floor ripple indoors', () => {
  const { scene, state, loop, frame } = fixture()
  expect(loop.move(state, { x: 39, y: 24 }, true)).toBeUndefined()
  expect(loop.move(state, { x: 15, y: 2 }, true)).toBeUndefined()
  expect(loop.moving).toBe(false)
  loop.move(state, { x: 25, y: 24 }, true)
  const before = loop.routeFor(state, false)
  expect(loop.move(state, { x: 39, y: 24 }, true)).toBeUndefined()
  expect(loop.routeFor(state, false)).toEqual(before)
  loop.stopMoving()
  state.plots.cabin.stage = 'roof'
  scene.interior(true)
  frame(.2)
  const tap = (p: Point) => scene.camera.onTap(scene.room.root.toGlobal(p))
  tap({ x: 450, y: 100 })
  expect(loop.moving).toBe(false)
  expect(scene.feedback.drops[0].waves[0].tint).toBe(colors.blocked)
  frame(.3)
  expect(scene.feedback.drops[0].root.visible).toBe(false)
  tap({ x: 477, y: 296 })
  expect(loop.moving).toBe(true)
  expect(scene.feedback.drops[1].waves[0].tint).toBe(colors.walk)
  scene.interior(false)
  frame(.2)
  expect(visible(scene.feedback.root)).toHaveLength(0)
})

it('shows rings only for focus or active orders, including a waiting visitor', () => {
  const { state, scene, frame, loop } = fixture()
  state.guest.phase = 'waiting'
  state.market.merchantUntil = state.hours + 10
  const marks = scene.markers.root
  frame()
  expect(visible(marks)).toHaveLength(0)
  frame(.1, 'guest')
  expect(visible(marks).map(m => m.tint)).toEqual([colors.friend])
  frame(.1, 'tree-0')
  const copies = scene.halo
  expect(copies[0].tint).toBe(colors.resource)
  expect(copies[0].parent).toBe(scene.nodes.get('tree-0').offset)
  frame(.1, 'tent')
  expect(scene.halo).toBe(copies)
  expect(copies[0].parent).toBe(scene.nodes.get('tent').offset)
  frame()
  expect(visible(marks)).toHaveLength(0)
  expect(copies.some((copy: Container) => copy.visible)).toBe(false)
  expect(order(state, 'tree-0', 'chop')).toBeUndefined()
  loop.advance(state, .5)
  frame()
  expect(visible(marks).map(m => m.tint)).toEqual([colors.resource, colors.family])
  expect(scene.feedback.beacon.tint).toBe(colors.work)
  expect(actorColor('sheep')).toBe(colors.animal)
  expect(actorColor('wolf')).toBe(colors.threat)
  expect(objectColor('cabin')).toBe(colors.work)
})

it('widens stove-lit windows and clears indoor hover, selection and approach markers', () => {
  const { state, scene, frame, loop } = fixture()
  state.plots.cabin.stage = 'roof'
  frame()
  const windowLight = scene.atmosphere.glow[0].light
  const cold = windowLight.width
  state.stoveHours = 4
  frame()
  expect(windowLight.width).toBeGreaterThan(cold)
  scene.interior(true)
  frame(.2)
  const { room } = scene
  const point = room.root.toGlobal({ x: 466, y: 192 })
  scene.app.stage.emit('pointermove', { global: point, pointerType: 'mouse', buttons: 0 })
  frame()
  const outline = room.outlines.get('stove')
  expect(outline[0].tint).toBe(colors.hover)
  expect(visible(room.markers.root)).toHaveLength(0)
  scene.app.stage.emit('pointermove', { global: { x: 0, y: 0 }, pointerType: 'mouse', buttons: 0 })
  loop.moveInside(state, 'stove')
  frame()
  expect(outline[0].tint).toBe(colors.work)
  expect(scene.feedback.beacon.tint).toBe(colors.work)
  loop.advance(state, 45, true)
  frame(.1, 'stove')
  expect(outline[0].visible).toBe(true)
  frame()
  expect(outline[0].visible).toBe(false)
  expect(visible(room.markers.root)).toHaveLength(0)
})
