import { CanvasSource, Container, Rectangle, RenderTexture, Sprite, Texture, type Renderer } from 'pixi.js'
import type { Weather } from '../core/weather'
import type { Storm } from '../core/storm'
import { Lightning } from './lightning'
import { Downpour } from './downpour'
import type { Season } from '../core/calendar'
import type { GameState } from '../core/state'
import { mapSize, trees, type Point } from '../world/map'
import { channelAt } from './slopeClutter'
import { treeAsset } from './variants'
import { ParticleBudget } from './particleBudget'
import { generator } from './terrain'

type Light = readonly [hour: number, color: number, night: number, lamp: number]
const lights: readonly Light[] = [
  [0, 0x526ca4, 1, 1], [4.5, 0x586fa7, .95, 1], [7, 0xf3d3a0, .12, .24],
  [9.5, 0xfffaed, 0, .07], [16.5, 0xfffaed, 0, .07], [19, 0xe7a465, .22, .66],
  [21.5, 0x5a72a9, .90, 1], [24, 0x526ca4, 1, 1],
]
const weatherLight: Record<Weather, number> = { clear: 0xffffff, wind: 0xf6f5ff, rain: 0x9fb5d2, storm: 0xffffff, snow: 0xc2d1ec, fog: 0xb8c5c4 }

function channel(a: number, b: number, amount: number) {
  return Math.round((a & 255) * (1 - amount) + (b & 255) * amount)
}

function mixColor(a: number, b: number, amount: number) {
  return (channel(a >> 16, b >> 16, amount) << 16) | (channel(a >> 8, b >> 8, amount) << 8) | channel(a, b, amount)
}

function stampAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 31)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(.27, 'rgba(255,255,255,.65)')
  gradient.addColorStop(.67, 'rgba(255,255,255,.16)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)

  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#c2deed'
  ctx.beginPath()
  ctx.moveTo(80, 3)
  ctx.lineTo(112, 61)
  ctx.stroke()

  ctx.fillStyle = '#f7fbff'
  ctx.beginPath()
  ctx.arc(160, 32, 26, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#e3b45a'
  ctx.beginPath()
  ctx.moveTo(199, 48)
  ctx.bezierCurveTo(196, 20, 228, 9, 247, 12)
  ctx.bezierCurveTo(248, 29, 235, 53, 210, 44)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#ab6a33'
  ctx.beginPath()
  ctx.moveTo(199, 50)
  ctx.quadraticCurveTo(216, 31, 237, 20)
  ctx.stroke()

  const source = new CanvasSource({ resource: canvas })
  const frame = (column: number) => new Texture({ source, frame: new Rectangle(64 * column, 0, 64, 64) })
  return { glow: frame(0), rain: frame(1), snow: frame(2), leaf: frame(3) }
}

function vignetteTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const edge = ctx.createRadialGradient(64, 64, 30, 64, 64, 81)
  edge.addColorStop(0, '#ffffff')
  edge.addColorStop(.55, '#daddeb')
  edge.addColorStop(1, '#535f86')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, 128, 128)
  return new Texture({ source: new CanvasSource({ resource: canvas }) })
}

export class Lamp {
  constructor(readonly diameter = 0) {}
  point = { x: 0, y: 0 }
  scale = 1
  strength = 0
  place(x: number, y: number, scale: number, strength = 1) {
    this.point.x = x
    this.point.y = y
    this.scale = scale
    this.strength = strength
  }
}
// Widths in local sprite units, before the fire art and camera scales.
const campfireDiameter = 215 * 2.4
export function campfireLit(state: Pick<GameState, 'fireHours' | 'fireRemoved'>) {
  return !state.fireRemoved && state.fireHours > 0
}

function fireFalloff() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [at, alpha] of [[0, 1], [.28, .93], [.56, .68], [.8, .32], [.94, .05], [1, 0]]) {
    gradient.addColorStop(at, 'rgba(255,255,255,' + alpha + ')')
  }
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 256, 256)
  return new Texture({ source: new CanvasSource({ resource: canvas }) })
}
interface Particle { sprite: Sprite; x: number; y: number; seed: number }
const wrap = (value: number) => value - Math.floor(value)

export class Atmosphere {
  readonly hearth = new Lamp()
  readonly windows = [new Lamp(114), new Lamp(114)]
  readonly stations = [new Lamp(142), new Lamp(126)]
  readonly chimney = new Lamp()
  private lamps = [...this.windows, ...this.stations]
  readonly budget = new ParticleBudget()
  readonly back = new Container({ eventMode: 'none' })
  readonly root = new Container({ eventMode: 'none' })
  private front = new Container()
  private fixtures = new Container()
  private illumination = new Container()
  private rays = new Container()
  private lightMap = RenderTexture.create({ width: 2, height: 2, resolution: .25, dynamic: true })
  private sunColor = 0
  private shade = 0
  private onScreen(x: number, y: number, padding: number) {
    const { position, scale } = this.fixtures
    const px = position.x + x * scale.x, py = position.y + y * scale.y
    const margin = padding * scale.x
    return px >= -margin && px <= this.size.width + margin && py >= -margin && py <= this.size.height + margin
  }
  private lightTime = -Infinity
  private lightX = NaN
  private lightY = NaN
  private lightScale = 0
  private staticLight = false
  private lightPass = { container: this.illumination, target: this.lightMap, clear: true }
  private size = { width: 0, height: 0 }
  private shading = new Sprite({ texture: this.lightMap, blendMode: 'multiply' })
  private sky = new Sprite(Texture.WHITE)
  private weather = new Sprite({ texture: Texture.WHITE, blendMode: 'multiply' })
  private vignette = new Sprite({ texture: vignetteTexture(), blendMode: 'multiply' })
  private atlas = stampAtlas()
  readonly softLight = this.atlas.glow
  private lightning = new Lightning(this.atlas.glow)
  private downpour: Downpour
  private veil = new Sprite(Texture.WHITE)
  private reflections = Array.from({ length: 2 }, () => this.stamp(this.fixtures, this.atlas.glow, 0xffb057))
  private random = generator(1839)
  private rain = this.pool(this.front, this.atlas.rain, 54)
  private distantSnow = this.pool(this.back, this.atlas.snow, 28)
  private nearSnow = this.pool(this.front, this.atlas.snow, 22)
  private leaves: (Particle & { tree: number; base: Point })[]
  private flies = this.pool(this.fixtures, this.atlas.glow, 9)
  private motes = this.pool(this.front, this.atlas.glow, 26)
  private drift = this.pool(this.front, this.atlas.glow, 14)
  private debris = this.pool(this.fixtures, Texture.WHITE, 7)
  private fireWash = this.stamp(this.rays, fireFalloff(), 0xe07a2b)
  private fireCore = this.stamp(this.fixtures, this.atlas.glow, 0xffd27d)
  private glow = this.lamps.map(() => ({
    light: this.stamp(this.rays, this.atlas.glow, 0xffffc0),
    ember: this.stamp(this.fixtures, this.atlas.glow, 0xffb15c),
  }))
  private smoke = this.pool(this.fixtures, this.atlas.glow, 7)

  constructor(toWorld: (point: Point) => Point) {
    const deciduous = trees.map((_, i) => i).filter(i => /^(beech|birch)_/.test(treeAsset(i, 'Осінь')))
    this.leaves = this.pool(this.fixtures, this.atlas.leaf, deciduous.length * 2).map((particle, i) => {
      const tree = deciduous[i % deciduous.length]
      particle.sprite.tint = i % 2 ? 0xff5939 : 0xffea90
      return { ...particle, tree, base: toWorld(trees[tree]) }
    })
    this.flies.forEach((fly, index) => {
      const row = 30 + index * 8
      const { center, width } = channelAt(row)
      const bank = center + (index % 2 ? -1 : 1) * (width + .7)
      const point = toWorld({ x: bank * mapSize / 100, y: row * mapSize / 100 })
      fly.x = point.x
      fly.y = point.y
      fly.sprite.tint = 0xd8ff72
      fly.sprite.blendMode = 'add'
    })
    for (const { sprite } of this.motes) sprite.tint = 0xffe390
    for (const { sprite } of this.drift) sprite.tint = 0xddebff
    this.illumination.addChild(this.sky, this.weather, this.vignette, this.rays)
    this.downpour = new Downpour(toWorld, this.atlas.glow, this.budget)
    this.fixtures.addChild(this.downpour.ground)
    this.root.addChild(this.shading, this.veil, this.fixtures, this.front, this.lightning.root, this.downpour.rain)
    this.fireWash.blendMode = this.fireCore.blendMode = 'add'
    for (const { light, ember } of this.glow) light.blendMode = ember.blendMode = 'add'
  }

  render(renderer: Renderer, time: number, hour: number, weather: Weather, width: number, height: number, offset: Point,
    scale: number, groundY: number, storm: Storm) {
    if (width < 2 || height < 2) return
    let end = 1
    while (lights[end][0] <= hour) end++
    const [from, color, night, lamp] = lights[end - 1]
    const [to, nextColor, nextNight, nextLamp] = lights[end]
    const progress = (hour - from) / (to - from)
    const dusk = night + (nextNight - night) * progress
    const daylight = lamp + (nextLamp - lamp) * progress
    const strength = (daylight <= .071 ? 0 : daylight) + (1 - daylight) * (.38 * storm.haze + .92 * storm.peak)
    const slate = mixColor(0x2b3a4a, 0x1e2938, storm.gust)
    const peak = mixColor(slate, 0x0d1420, dusk)
    // Keep midtones readable, especially at night. Multiply for the incident
    // light and lay a thin coloured veil over the darkest parts of the slope.
    const base = mixColor(color, nextColor, progress)
    const olive = mixColor(0x6e7568, 0xc59545, .21)
    const skylight = mixColor(peak, 0x446ab0, (1 - dusk) * .64)
    this.sky.tint = mixColor(mixColor(base, olive, storm.haze * .72), skylight, storm.peak * .77)
    this.weather.tint = mixColor(weatherLight[weather], weatherLight.fog, storm.fog)
    this.weather.visible = weather !== 'clear'
    this.veil.visible = weather === 'storm'
    this.veil.tint = mixColor(0x3b4954, peak, storm.peak)
    this.veil.alpha = .21 * storm.haze + (.34 - .09 * dusk) * storm.peak
    this.lightning.update(storm, width, height)
    this.vignette.alpha = .12 + (night + (nextNight - night) * progress) * .55
    if (this.size.width !== width || this.size.height !== height) {
      this.lightTime = -Infinity
      this.staticLight = false
      this.size = { width, height }
      this.lightMap.resize(Math.ceil(width / 4) * 4, Math.ceil(height / 4) * 4)
      for (const layer of [this.sky, this.weather, this.vignette, this.shading, this.veil]) layer.setSize(width, height)
    }
    this.back.position.set(-offset.x / scale, -offset.y / scale)
    this.back.scale.set(1 / scale)
    this.rays.position.copyFrom(offset)
    this.rays.scale.set(scale)
    this.fixtures.position.copyFrom(offset)
    this.fixtures.scale.set(scale)
    this.downpour.update(storm, width, height)
    const breath = Math.sin(time * 2.6) * .7 + Math.sin(time * 6.1) * .3
    const diameter = campfireDiameter * (1 + .018 * breath)
    // The chopping block is almost due south of the fire on the painted slope.
    this.light(this.fireWash, this.hearth, diameter, diameter * .98, strength * (.85 + .04 * breath))
    this.light(this.fireCore, this.hearth, diameter * .47, diameter * .38,
      strength * (.48 + .045 * breath + .025 * Math.sin(time * 13)))
    const lamps = this.lamps
    for (let index = 0; index < this.glow.length; index++) {
      const { light, ember } = this.glow[index]
      const flicker = .90 + Math.sin(time * 9 + index) * .06 + Math.sin(time * 17) * .035
      const lamp = lamps[index]
      const size = index < this.windows.length && lamp.strength === 1 ? 142 : lamp.diameter
      const warmth = storm.peak
      light.tint = mixColor(0xffffc0, 0xffa242, warmth)
      ember.tint = mixColor(0xffb15c, 0xffa242, warmth)
      this.light(light, lamp, size, size * .66, strength * flicker * .73)
      this.light(ember, lamp, size * .37, size * .31, strength * flicker * (.27 + warmth * .58))
      if (index < this.windows.length) {
        const wet = this.reflections[index]
        const window = lamps[index]
        this.light(wet, window, 84, 30, (.21 + .036 * Math.sin(time * 24 + index)) * storm.rain * strength)
        if (wet.visible) wet.y = groundY + 13 * window.scale
      }
    }
    const stable = strength === 0 && weather === 'clear' && !storm.haze && !storm.peak
    const moved = this.lightX !== offset.x || this.lightY !== offset.y || this.lightScale !== scale
    const changed = !stable || !this.staticLight || this.sunColor !== this.sky.tint || this.shade !== this.vignette.alpha
    // Only the broad light wash can run at 30 Hz. Keep flashes and camera motion in sync.
    if (changed && (moved || storm.peak || time < this.lightTime || time - this.lightTime >= 1/30)) {
      renderer.render(this.lightPass)
      this.lightTime = time
      this.lightX = offset.x
      this.lightY = offset.y
      this.lightScale = scale
      this.staticLight = stable
      this.sunColor = this.sky.tint
      this.shade = this.vignette.alpha
    }
    const count = this.budget.count(this.smoke.length)
    for (let index = 0; index < this.smoke.length; index++) {
      const { sprite, seed } = this.smoke[index]
      sprite.visible = this.chimney.strength > 0 && index < count && this.onScreen(this.chimney.point.x, this.chimney.point.y, 190)
      if (!sprite.visible) continue
      const { point, scale } = this.chimney
      const age = wrap(time * .27 + index / count)
      const wind = weather === 'wind' ? 49 : weather === 'snow' || weather === 'rain' ? 25 : 10 + storm.wind * 89
      sprite.position.set(point.x + (wind * age + Math.sin(time * 1.6 + seed * 3) * 6) * age * scale, point.y - (48 - 34 * storm.wind) * age * scale)
      sprite.setSize((11 + age * 29) * scale, (10 + age * 24) * scale)
      sprite.tint = 0xb6c6d8
      sprite.alpha = Math.sin(Math.PI * age) * (weather === 'rain' ? .30 : .44)
    }

    const compact = Math.min(width, height) < 550
    const drops = weather === 'rain' ? this.budget.count(compact ? 36 : 54) : 0
    for (let i = 0; i < this.rain.length; i++) {
      const { sprite, x, y, seed } = this.rain[i]
      sprite.visible = i < drops
      if (!sprite.visible) continue
      sprite.position.set(wrap(x + time * (.10 + seed * .035)) * width, wrap(y + time * (.80 + seed * .6)) * height)
      sprite.setSize(9 + seed * 4, 13 + seed * 11)
      sprite.alpha = .29 + seed * .21
    }
    this.snow(this.distantSnow, time, width, height, weather === 'snow', compact ? 20 : 28, false)
    this.snow(this.nearSnow, time, width, height, weather === 'snow', compact ? 15 : 22, true)
  }

  seasonal(time: number, season: Season, hour: number, weather: Weather, forest: GameState['trees']) {
    const { width, height } = this.size
    const day = hour >= 6 && hour < 20
    const warm = season === 'Весна' || season === 'Літо'
    const clear = weather === 'clear'
    const dust = warm && day && clear ? this.budget.count(height < 550 ? 14 : 26) : 0
    for (let i = 0; i < this.motes.length; i++) {
      const { sprite, x, y, seed } = this.motes[i]
      sprite.visible = i < dust
      if (!sprite.visible) continue
      const phase = time * (.6 + seed) + x * 12
      sprite.position.set(wrap(x + time * .009) * width + Math.sin(phase) * 5, wrap(y - time * .012) * height)
      sprite.setSize(4 + seed * 5)
      sprite.alpha = .12 + .58 * Math.sin(phase) ** 2
    }
    const lit = season === 'Літо' && !day && clear ? this.budget.count(this.flies.length) : 0
    for (let i = 0; i < this.flies.length; i++) {
      const { sprite, x, y, seed } = this.flies[i]
      sprite.visible = i < lit && this.onScreen(x,y,44)
      if (!sprite.visible) continue
      const phase = time * (.8 + seed * .4) + seed * 12
      sprite.position.set(x + Math.cos(phase) * 17, y - 15 + Math.sin(phase * 1.7) * 9)
      sprite.setSize(16)
      sprite.alpha = .08 + .87 * Math.sin(phase * 1.6) ** 4
    }
    const leaves = season === 'Осінь' ? this.budget.count(this.leaves.length) : 0
    for (let i = 0; i < this.leaves.length; i++) {
      const { sprite, tree, base, seed, x, y } = this.leaves[i]
      sprite.visible = i < leaves && this.onScreen(base.x,base.y,220) && forest[tree] === 'tree'
      if (!sprite.visible) continue
      const age = wrap(y + time * (.105 + seed * .06))
      const swing = time * (1.35 + seed) + seed * 20
      sprite.position.set(base.x + (x - .5) * 94 + (weather === 'wind' ? 130 : 33) * age + 19 * Math.sin(swing),
        base.y - (1 - age) * (135 + seed * 65) + 4 * Math.cos(swing))
      sprite.rotation = swing * .67
      sprite.setSize(12 + 5 * seed, 4 + 7 * Math.abs(Math.sin(swing)))
      sprite.alpha = .94 * Math.sin(age * Math.PI)
    }
    const gust = season === 'Зима' && weather === 'wind' ? this.budget.count(this.drift.length) : 0
    for (let i = 0; i < this.drift.length; i++) {
      const { sprite, x, y, seed } = this.drift[i]
      sprite.visible = i < gust
      if (!sprite.visible) continue
      const phase = wrap(x + time * (.16 + seed * .14))
      sprite.position.set(phase * width, (.48 + y * .5) * height + 9 * Math.sin(phase * 12))
      sprite.setSize(65 + 90 * seed, 5 + 7 * seed)
      sprite.alpha = .24 * Math.sin(phase * Math.PI)
    }
  }

  impact(age: number, x = 0, y = 0, toward = 1, wood = false) {
    const count = age >= 0 && age < 1 ? wood ? Math.max(3,this.budget.count(5)) : this.budget.count(this.debris.length) : 0
    for (let i = 0; i < this.debris.length; i++) {
      const { sprite, seed } = this.debris[i]
      sprite.visible = i < count
      if (!sprite.visible) continue
      const dust = !wood && i % 2 === 0
      const dx = (i % 3 === 0 ? 1 : -1) * toward * (12 + seed * 26)
      const lift = dust ? age * 18 : 4 * age * (1 - age) * (8 + seed * 17) - age * age * 10
      sprite.position.set(x + age * dx, y - lift)
      sprite.texture = dust ? this.atlas.glow : Texture.WHITE
      sprite.tint = wood ? i % 2 ? 0xd48f4b : 0xffdb98 : dust ? 0xdbccb3 : 0xffdf79
      sprite.rotation = seed * 6 + age * (wood ? 9 : 2)
      sprite.setSize(dust ? 12 + age * 28 : 5 + seed * 3, dust ? 10 + age * 18 : wood ? 3 : 1.8)
      sprite.alpha = (1 - age) * (dust ? .56 : 1)
    }
  }

  private light(sprite: Sprite, lamp: Lamp, width: number, height: number, opacity: number) {
    sprite.visible = lamp.strength > 0 && opacity > .01
    if (!sprite.visible) return
    sprite.position.copyFrom(lamp.point)
    sprite.setSize(width * lamp.scale, height * lamp.scale)
    sprite.alpha = opacity * lamp.strength
  }

  private snow(pool: Particle[], time: number, width: number, height: number, active: boolean, count: number, near: boolean) {
    const limit = active ? this.budget.count(count) : 0
    for (let i = 0; i < pool.length; i++) {
      const { sprite, x, y, seed } = pool[i]
      sprite.visible = i < limit
      if (!sprite.visible) continue
      const swing = Math.sin(time * (1 + seed) + x * 11)
      sprite.position.set(wrap(x + time * (near ? .031 : .014) + swing * (near ? .012 : .007)) * width,
        wrap(y + time * (near ? .10 + seed * .067 : .044 + seed * .044)) * height)
      const size = near ? 2.1 + seed * 2 : 1.15 + seed * 1.15
      sprite.setSize(size, size)
      sprite.alpha = near ? .49 + seed * .30 : .35 + seed * .24
    }
  }

  private pool(parent: Container, texture: Texture, count: number) {
    return Array.from({ length: count }, (): Particle => ({
      sprite: this.stamp(parent, texture), x: this.random(), y: this.random(), seed: this.random(),
    }))
  }

  private stamp(parent: Container, texture: Texture, tint = 0xffffff) {
    const sprite = new Sprite({ texture, tint, anchor: .5, visible: false })
    parent.addChild(sprite)
    return sprite
  }
}
