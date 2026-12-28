import { CanvasSource, Container, Rectangle, Sprite, Texture } from 'pixi.js'
import type { Weather } from '../core/weather'
import type { Point } from '../world/map'
import { generator } from './terrain'

type Light = readonly [hour: number, color: number, alpha: number, lamp: number]
const lights: readonly Light[] = [
  [0, 0x102044, .52, 1], [4.5, 0x112142, .50, 1], [7, 0xf6cb83, .20, .08],
  [9.5, 0xffeed1, 0, 0], [16.5, 0xffeed1, 0, 0], [19, 0xce7137, .25, .82],
  [21.5, 0x14244e, .50, 1], [24, 0x102044, .52, 1],
]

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

interface Lamp { point: Point; scale: number }
interface HouseLight { windows: Lamp[]; chimney: Lamp }
interface Particle { sprite: Sprite; x: number; y: number; seed: number }
const wrap = (value: number) => value - Math.floor(value)

export class Atmosphere {
  readonly back = new Container({ eventMode: 'none' })
  readonly root = new Container({ eventMode: 'none' })
  private front = new Container()
  private lamps = new Container()
  private shade = new Sprite(Texture.WHITE)
  private haze = new Sprite(Texture.WHITE)
  private atlas = stampAtlas()
  private random = generator(1839)
  private rain = this.pool(this.front, this.atlas.rain, 54)
  private distantSnow = this.pool(this.back, this.atlas.snow, 28)
  private nearSnow = this.pool(this.front, this.atlas.snow, 22)
  private leaves = this.pool(this.front, this.atlas.leaf, 10)
  private fire = this.stamp(this.lamps, this.atlas.glow, 0xffa64d)
  private torch = this.stamp(this.lamps, this.atlas.glow, 0xffba67)
  private windows = [this.stamp(this.lamps, this.atlas.glow, 0xffb458), this.stamp(this.lamps, this.atlas.glow, 0xffb458)]
  private smoke = this.pool(this.lamps, this.atlas.glow, 7)

  constructor() {
    this.root.addChild(this.shade, this.haze, this.lamps, this.front)
  }

  render(time: number, hour: number, weather: Weather, width: number, height: number, offset: Point, scale: number,
    fire?: Lamp, house?: HouseLight, torch?: Lamp) {
    const end = lights.findIndex(([time]) => time > hour)
    const [from, color, opacity, lamp] = lights[end - 1]
    const [to, nextColor, nextOpacity, nextLamp] = lights[end]
    const progress = (hour - from) / (to - from)
    const strength = lamp + (nextLamp - lamp) * progress
    this.shade.tint = mixColor(color, nextColor, progress)
    this.shade.alpha = opacity + (nextOpacity - opacity) * progress
    this.shade.setSize(width, height)
    this.haze.tint = weather === 'fog' ? 0xc3c7b6 : 0x405565
    this.haze.alpha = weather === 'fog' ? .18 : weather === 'rain' ? .13 : weather === 'snow' ? .045 : 0
    this.haze.setSize(width, height)
    this.back.position.set(-offset.x / scale, -offset.y / scale)
    this.back.scale.set(1 / scale)
    this.lamps.position.copyFrom(offset)
    this.lamps.scale.set(scale)

    const flicker = .91 + Math.sin(time * 11) * .055 + Math.sin(time * 17) * .035
    this.light(this.fire, fire, 160, 94, strength * flicker * .62)
    this.light(this.torch, torch, 53, 48, strength * flicker * .65)
    for (const [index, window] of this.windows.entries()) {
      this.light(window, house?.windows[index], 27, 21, strength * (.68 + .15 * Math.sin(time * 5 + index)))
    }
    for (const [index, { sprite, seed }] of this.smoke.entries()) {
      sprite.visible = !!house
      if (!house) continue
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
    sprite.alpha = opacity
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
