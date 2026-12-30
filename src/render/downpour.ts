import { Container, Graphics, Sprite, type Texture } from 'pixi.js'
import type { Storm } from '../core/storm'
import { fire, mapSize, trails, type Point } from '../world/map'
import type { ParticleBudget } from './particleBudget'
import { channelAt } from './slopeClutter'
import { generator } from './terrain'

const wrap = (v: number) => v - Math.floor(v)
export const spray = (parent: Container) => parent.addChild(new Graphics()
  .moveTo(-3, -2).lineTo(-1, 0).moveTo(1, 0).lineTo(4, -3)
  .stroke({ color: 0xd5eaff, width: 1.15, cap: 'round' }))

export class Downpour {
  readonly ground = new Container({ eventMode: 'none' })
  readonly rain = new Container({ eventMode: 'none' })
  private random = generator(2741)
  private drops = Array.from({ length: 236 }, () => ({
    view: this.rain.addChild(new Sprite({ tint: 0xc1ddf1, anchor: .5 })),
    x: this.random(), y: this.random(), depth: this.random(),
  }))
  private trails: { point: Point; view: Graphics }[] = []
  private rings: { point: Point; view: Graphics }[] = []
  private mist: { point: Point; view: Sprite }[] = []
  private steam: Sprite[] = []
  private hearth: Point

  constructor(toWorld: (point: Point) => Point, glow: Texture, private budget: ParticleBudget) {
    this.hearth = toWorld(fire)
    for (const drop of this.drops) drop.view.texture = glow
    const point = (x: number, y: number) => toWorld({ x: x * mapSize / 100, y: y * mapSize / 100 })
    for (let i = 0; i < 48; i++) {
      const path = trails[i % 2]
      const j = Math.floor(this.random() * (path.length - 1))
      const t = this.random()
      this.trails.push({ point: point(path[j][0] * (1 - t) + path[j + 1][0] * t,
        path[j][1] * (1 - t) + path[j + 1][1] * t), view: spray(this.ground) })
      const y = 28 + this.random() * 66
      const water = channelAt(y)
      const x = water.center + (this.random() - .5) * water.width
      const ring = new Graphics().ellipse(0, 0, 9, 3.5).stroke({ width: 1.2, color: 0xdceeff })
      this.rings.push({ point: point(x, y), view: this.ground.addChild(ring) })
      const view = this.ground.addChild(new Sprite({ texture: glow, tint: 0xdce8ee, anchor: .5 }))
      this.mist.push({ point: point(i % 3 ? 16 + this.random() * 60 : x, y), view })
    }
    for (let i = 0; i < 10; i++) this.steam.push(this.ground.addChild(new Sprite({ texture: glow, anchor: .5 })))
  }

  update(s: Storm, width: number, height: number) {
    const compact = Math.min(width, height) < 550
    const density = .68 + .32 * s.gust
    const count = Math.max(32, this.budget.count(compact ? 125 : this.drops.length))
    this.rain.visible = s.rain > 0
    if (this.rain.visible) {
      const tilt = (14 + s.gust * 12) * Math.PI / 180
      for (let i = 0; i < this.drops.length; i++) {
        const { view, x, y, depth } = this.drops[i]
        const fade = Math.min(1, count * density - i)
        view.visible = fade > 0
        if (!view.visible) continue
        const speed = 600 + depth * 550
        view.position.set(wrap(x + speed * s.displacement / width) * width, wrap(y + speed * s.time / height) * height)
        view.rotation = -tilt
        view.setSize(2.2 + depth * 1.6, 32 + depth * 52)
        view.alpha = (.28 + depth * .31) * s.rain * fade
      }
    }
    this.ground.visible = s.rain + s.mist + s.steam > 0
    if (!this.ground.visible) return
    const { position, scale } = this.ground.parent!
    const visible = (p: Point, radius: number) => {
      const x = position.x + p.x * scale.x, y = position.y + p.y * scale.y
      const margin = radius * scale.x
      return x > -margin && x < width + margin && y > -margin && y < height + margin
    }
    const limit = this.budget.count(this.rings.length)
    for (let i = 0; i < this.rings.length; i++) {
      const trail = this.trails[i], ring = this.rings[i], mist = this.mist[i]
      const age = wrap(i * .618 + s.time * 2.9)
      trail.view.visible = i < limit && age < .57 && s.rain > 0 && visible(trail.point, 24)
      if (trail.view.visible) {
        trail.view.position.set(trail.point.x + 9 * Math.sin(i + Math.floor(s.time * 2.9 + i * .618)), trail.point.y)
        trail.view.scale.set(.5 + age * 2)
        trail.view.alpha = s.rain * (.6 - age)
      }
      ring.view.visible = i < limit && s.rain > 0 && visible(ring.point, 16)
      if (ring.view.visible) {
        const ripple = wrap(i * .71 + s.time * 1.83)
        ring.view.position.copyFrom(ring.point)
        ring.view.scale.set(.2 + ripple * 1.26)
        ring.view.alpha = s.rain * .66 * (1 - ripple)
      }
      mist.view.visible = i < limit && s.mist > 0 && visible(mist.point, 200)
      if (mist.view.visible) {
        const rise = wrap(i * .37 + s.time * .16)
        mist.view.position.set(mist.point.x + 43 * rise, mist.point.y - rise * 44)
        mist.view.setSize(170 + rise * 120, 24 + rise * 35)
        mist.view.alpha = s.mist * Math.sin(Math.PI * rise) * .46
      }
    }
    for (let i = 0; i < this.steam.length; i++) {
      const view = this.steam[i]
      const rise = (1.35 - s.steam - i * .042) / .96
      view.visible = rise >= 0 && rise < 1 && i < Math.max(3, this.budget.count(10))
      if (!view.visible) continue
      view.position.set(this.hearth.x + Math.sin(i * 2) * 13 + rise * 33, this.hearth.y - 10 - rise * 53)
      view.setSize(22 + rise * 52, 23 + rise * 41)
      view.alpha = .74 * Math.sin(rise * Math.PI)
    }
  }
}
