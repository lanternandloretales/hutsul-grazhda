import { CanvasSource, Container, Rectangle, RenderTexture, Sprite, Texture, type Renderer } from 'pixi.js'
import type { Weather } from '../core/weather'
import type { Point } from '../world/map'
import { generator } from './terrain'

type Light = readonly [hour: number, color: number, night: number, lamp: number]
const lights: readonly Light[] = [
  [0, 0x293c77, 1, 1], [4.5, 0x324481, .95, 1], [7, 0xf3d3a0, .12, .24],
  [9.5, 0xfffaed, 0, .07], [16.5, 0xfffaed, 0, .07], [19, 0xe7a465, .22, .66],
  [21.5, 0x354885, .90, 1], [24, 0x293c77, 1, 1],
]
const weatherLight: Record<Weather, number> = { clear: 0xffffff, wind: 0xf6f5ff, rain: 0x9fb5d2, snow: 0xc2d1ec, fog: 0xb8c5c4 }

function mixColor(a: number, b: number, amount: number) {
  const channel = (shift: number) => Math.round((a >> shift & 255) * (1 - amount) + (b >> shift & 255) * amount)
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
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

export interface Lamp { point: Point; scale: number; strength?: number }
interface HouseLight { windows: Lamp[]; chimney?: Lamp }
interface Particle { sprite: Sprite; x: number; y: number; seed: number }
const wrap = (value: number) => value - Math.floor(value)

export class Atmosphere {
  readonly back = new Container({ eventMode: 'none' })
  readonly root = new Container({ eventMode: 'none' })
  private front = new Container()
  private fixtures = new Container()
  private illumination = new Container()
  private rays = new Container()
  private lightMap = RenderTexture.create({ width: 2, height: 2, resolution: .5, dynamic: true })
  private size = { width: 0, height: 0 }
  private shading = new Sprite({ texture: this.lightMap, blendMode: 'multiply' })
  private sky = new Sprite(Texture.WHITE)
  private weather = new Sprite({ texture: Texture.WHITE, blendMode: 'multiply' })
  private vignette = new Sprite({ texture: vignetteTexture(), blendMode: 'multiply' })
  private atlas = stampAtlas()
  private random = generator(1839)
  private rain = this.pool(this.front, this.atlas.rain, 54)
  private distantSnow = this.pool(this.back, this.atlas.snow, 28)
  private nearSnow = this.pool(this.front, this.atlas.snow, 22)
  private leaves = this.pool(this.front, this.atlas.leaf, 10)
  private glow = Array.from({ length: 6 }, () => ({
    light: this.stamp(this.rays, this.atlas.glow, 0xffffc0),
    ember: this.stamp(this.fixtures, this.atlas.glow, 0xffb15c),
  }))
  private smoke = this.pool(this.fixtures, this.atlas.glow, 7)

  constructor() {
    this.illumination.addChild(this.sky, this.weather, this.vignette, this.rays)
    this.root.addChild(this.shading, this.fixtures, this.front)
    for (const { light, ember } of this.glow) light.blendMode = ember.blendMode = 'add'
  }

  render(renderer: Renderer, time: number, hour: number, weather: Weather, width: number, height: number, offset: Point,
    scale: number, fire: Lamp | undefined, house: HouseLight | undefined, torch: Lamp | undefined, stations: (Lamp | undefined)[]) {
    if (width < 2 || height < 2) return
    const end = lights.findIndex(([time]) => time > hour)
    const [from, color, night, lamp] = lights[end - 1]
    const [to, nextColor, nextNight, nextLamp] = lights[end]
    const progress = (hour - from) / (to - from)
    const strength = lamp + (nextLamp - lamp) * progress
    this.sky.tint = mixColor(color, nextColor, progress)
    this.weather.tint = weatherLight[weather]
    this.weather.visible = weather !== 'clear'
    this.vignette.alpha = .12 + (night + (nextNight - night) * progress) * .78
    if (this.size.width !== width || this.size.height !== height) {
      this.size = { width, height }
      this.lightMap.resize(Math.ceil(width / 2) * 2, Math.ceil(height / 2) * 2)
      for (const layer of [this.sky, this.weather, this.vignette, this.shading]) layer.setSize(width, height)
    }
    this.back.position.set(-offset.x / scale, -offset.y / scale)
    this.back.scale.set(1 / scale)
    for (const layer of [this.rays, this.fixtures]) {
      layer.position.copyFrom(offset)
      layer.scale.set(scale)
    }
    const lamps = [fire, torch, house?.windows[0], house?.windows[1], ...stations]
    const diameters = [215, 87, 114, 114, 142, 126]
    for (const [index, { light, ember }] of this.glow.entries()) {
      const flicker = .90 + Math.sin(time * 9 + index) * .06 + Math.sin(time * 17) * .035
      const size = diameters[index]
      this.light(light, lamps[index], size, size * .66, strength * flicker * .73)
      this.light(ember, lamps[index], size * .37, size * .31, strength * flicker * .27)
    }
    renderer.render({ container: this.illumination, target: this.lightMap, clear: true })
    for (const [index, { sprite, seed }] of this.smoke.entries()) {
      sprite.visible = !!house?.chimney
      if (!house?.chimney) continue
      const { point, scale } = house.chimney
      const age = wrap(time * .31 + index / this.smoke.length)
      const drift = weather === 'wind' ? 28 : 13
      sprite.position.set(point.x + (drift * age + Math.sin(age * 4 + seed * 3) * age * 6) * scale, point.y - 32 * age * scale)
      sprite.setSize((8 + age * 21) * scale, (7 + age * 16) * scale)
      sprite.tint = 0xcad0d4
      sprite.alpha = Math.sin(Math.PI * age) * (weather === 'rain' ? .30 : .44)
    }

    const compact = Math.min(width, height) < 550
    this.particles(this.rain, weather === 'rain', compact ? 36 : 54, (sprite, x, y, seed) => {
      sprite.position.set(wrap(x + time * (.10 + seed * .035)) * width, wrap(y + time * (.80 + seed * .6)) * height)
      sprite.setSize(9 + seed * 4, 13 + seed * 11)
      sprite.alpha = .29 + seed * .21
    })
    this.snow(this.distantSnow, time, width, height, weather === 'snow', compact ? 20 : 28, false)
    this.snow(this.nearSnow, time, width, height, weather === 'snow', compact ? 15 : 22, true)
    this.particles(this.leaves, weather === 'wind', compact ? 6 : 10, (sprite, x, y, seed) => {
      const swing = time * (1.35 + seed) + seed * 20
      sprite.position.set(wrap(x + time * (.045 + seed * .033) + .016 * Math.sin(swing)) * width,
        wrap(y + time * (.035 + seed * .037)) * height)
      sprite.rotation = swing * .67
      sprite.setSize(5 + 4 * seed, 2 + 4 * Math.abs(Math.sin(swing)))
      sprite.alpha = .65 + seed * .18
    })
  }

  private light(sprite: Sprite, lamp: Lamp | undefined, width: number, height: number, opacity: number) {
    sprite.visible = !!lamp && opacity > .01
    if (!sprite.visible || !lamp) return
    sprite.position.copyFrom(lamp.point)
    sprite.setSize(width * lamp.scale, height * lamp.scale)
    sprite.alpha = opacity * (lamp.strength ?? 1)
  }

  private snow(pool: Particle[], time: number, width: number, height: number, active: boolean, count: number, near: boolean) {
    this.particles(pool, active, count, (sprite, x, y, seed) => {
      const swing = Math.sin(time * (1 + seed) + x * 11)
      sprite.position.set(wrap(x + time * (near ? .031 : .014) + swing * (near ? .012 : .007)) * width,
        wrap(y + time * (near ? .10 + seed * .067 : .044 + seed * .044)) * height)
      const size = near ? 2.1 + seed * 2 : 1.15 + seed * 1.15
      sprite.setSize(size, size)
      sprite.alpha = near ? .49 + seed * .30 : .35 + seed * .24
    })
  }

  private particles(pool: Particle[], active: boolean, count: number,
    place: (sprite: Sprite, x: number, y: number, seed: number) => void) {
    for (const [index, { sprite, x, y, seed }] of pool.entries()) {
      sprite.visible = active && index < count
      if (sprite.visible) place(sprite, x, y, seed)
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
