import { Container, Graphics, Sprite, type Texture } from 'pixi.js'
import type { WalkingRoute } from '../core/game'
import type { Point } from '../world/map'

export const colors = {
  walk: 0x4fd1a5, work: 0xf5b642, blocked: 0xd95b43,
  family: 0xf2b84b, friend: 0x4cc3d9, animal: 0x7ed36b, threat: 0xe05347,
  resource: 0x56c778, hover: 0xffd694,
}
type Tap = 'walk' | 'work' | 'blocked'

class Droplet {
  readonly root = new Container({ visible: false })
  private waves: Container[]
  private core: Graphics
  private sparks: Graphics[]
  private age = 0
  private blocked = false

  constructor(glow: Texture) {
    this.waves = Array.from({ length: 3 }, () => {
      const wave = this.root.addChild(new Container())
      const fill = wave.addChild(new Sprite({ texture: glow, anchor: .5, alpha: .42 }))
      fill.setSize(72, 36)
      wave.addChild(new Graphics().ellipse(0, 0, 36, 18).stroke({ width: 4, color: 0x152923, alpha: .45 })
        .ellipse(0, 0, 36, 18).stroke({ width: 2.4, color: 0xffffff }))
      return wave
    })
    this.core = this.root.addChild(new Graphics().ellipse(0, 0, 6, 4).fill(0xffffff))
    this.sparks = Array.from({ length: 5 }, () => this.root.addChild(new Graphics().circle(0, 0, 1.7).fill(0xffffff)))
  }

  start(point: Point, kind: Tap, zoom: number) {
    this.root.position.copyFrom(point)
    this.root.visible = true
    this.blocked = kind === 'blocked'
    this.age = 0
    this.core.tint = kind === 'walk' ? 0xc8f7e5 : kind === 'work' ? 0xffe7ab : colors.blocked
    for (const wave of this.waves) wave.tint = colors[kind]
    for (const spark of this.sparks) spark.tint = this.core.tint
    this.update(0, zoom)
  }

  update(dt: number, zoom: number) {
    if (!this.root.visible) return
    this.age += dt
    const t = this.age / (this.blocked ? .28 : .65)
    if (t >= 1) {
      this.root.visible = false
      return
    }
    this.root.scale.set((this.blocked ? .62 : 1) / zoom)
    this.core.scale.set(1 + .35 * Math.sin(12 * t))
    this.core.alpha = Math.max(0, 1 - t * 2.6)
    for (let i = 0; i < this.waves.length; i++) {
      const wave = this.waves[i]
      const u = (t - i * .14) / (1 - i * .14)
      wave.visible = u >= 0 && (!this.blocked || !i)
      if (!wave.visible) continue
      wave.scale.set(this.blocked ? .28 + .52 * Math.sin(Math.PI * u) : .15 + (.92 - .18 * i) * u * (2 - u))
      wave.alpha = 1 - u * u
    }
    const age = Math.min(1, t * 1.6)
    for (let i = 0; i < this.sparks.length; i++) {
      const spark = this.sparks[i]
      spark.visible = !this.blocked && age < 1
      if (!spark.visible) continue
      const angle = i * Math.PI * .4 + .32
      const radius = (22 + i * 2) * age
      spark.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius * .5 - (39 + i * 5) * age * (1 - age))
      spark.alpha = 1 - age * age
    }
  }
}

// One overlay follows the current map transform. Distances and stroke widths stay in CSS pixels.
export class MovementFeedback {
  readonly root = new Container({ eventMode: 'none' })
  private steps = this.root.addChild(new Container())
  private beacon = this.root.addChild(new Graphics().ellipse(0, 0, 11, 5.5).stroke({ width: 2.2, color: 0xffffff }))
  private drops: Droplet[]
  private cursor = 0

  constructor(glow: Texture) {
    this.beacon.visible = false
    this.drops = Array.from({ length: 8 }, () => {
      const drop = new Droplet(glow)
      this.root.addChild(drop.root)
      return drop
    })
  }

  tap(point: Point, kind: Tap) {
    this.drops[this.cursor].start(point, kind, this.root.scale.x)
    this.cursor = (this.cursor + 1) % this.drops.length
  }

  reset() {
    for (const drop of this.drops) drop.root.visible = false
    this.steps.visible = this.beacon.visible = false
  }

  update(dt: number, time: number, layer: Container, feet: Point, route?: WalkingRoute, project?: (p: Point) => Point) {
    const zoom = layer.scale.x
    this.root.position.copyFrom(layer.position)
    this.root.scale.set(zoom)
    for (const drop of this.drops) drop.update(dt, zoom)
    this.steps.visible = this.beacon.visible = !!route?.path.length
    if (!route?.path.length) return
    const path = route.path
    let end = path[path.length - 1]
    if (project) end = project(end)
    this.beacon.position.copyFrom(end)
    this.beacon.scale.set((1 + .12 * Math.sin(time * 6)) / zoom)
    this.beacon.tint = this.steps.tint = route.target ? colors.work : colors.walk
    // Lay steps back from the destination so they stay still as the hero advances.
    let gap = 19, used = 0, remaining = 0
    for (let i = path.length - 2; i >= -1; i--) {
      const start = i < 0 ? feet : project ? project(path[i]) : path[i]
      const dx = start.x - end.x, dy = start.y - end.y
      const length = Math.hypot(dx, dy) * zoom
      remaining += length
      while (gap < length && used < 512) {
        const step = this.steps.children[used] ?? this.steps.addChild(new Graphics().roundRect(-3, -1.25, 6, 2.5, 1.25).fill(0xffffff))
        step.visible = true
        step.position.set(end.x + dx * gap / length, end.y + dy * gap / length)
        step.scale.set(1 / zoom)
        step.rotation = Math.atan2(dy, dx)
        step.alpha = i < 0 ? Math.min(1, (length - gap) / 22) : 1
        used++
        gap += 13
      }
      gap -= length
      end = start
    }
    for (let i = used; i < this.steps.children.length; i++) this.steps.children[i].visible = false
    this.steps.alpha = .64 * Math.min(1, remaining / 80)
    this.beacon.alpha = .94 * Math.min(1, remaining / 30)
  }
}
