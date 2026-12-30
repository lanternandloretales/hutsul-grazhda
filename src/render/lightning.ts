import { Container, Sprite, Texture } from 'pixi.js'
import type { Storm } from '../core/storm'

function line(parent: Container, tint: number, alpha: number) {
  const sprite = new Sprite({ texture: Texture.WHITE, tint, alpha, blendMode: 'add' })
  sprite.anchor.set(0, .5)
  return parent.addChild(sprite)
}

export class Lightning {
  readonly root = new Container({ eventMode: 'none' })
  private sky: Sprite
  private bolt = new Container()
  // Five binary subdivisions for the leader, three for each fork.
  private segments = Array.from({ length: 32 + 3 * 8 }, () => ({
    halo: line(this.bolt, 0x5588d9, .19),
    glow: line(this.bolt, 0xb5d6ff, .45),
    core: line(this.bolt, 0xf7fbff, .96),
  }))
  private used = 0
  private forks = 0

  constructor(private readonly glow: Texture) {
    this.sky = this.root.addChild(new Sprite({ texture: glow, anchor: .5, blendMode: 'add' }))
    this.root.addChild(this.bolt)
    this.root.visible = false
  }

  private branch(x: number, y: number, endX: number, endY: number, depth: number, scale: number, fork: boolean) {
    const dx = endX - x, dy = endY - y
    if (depth) {
      const bend = (Math.random() - .5) * .57
      const midX = x + dx * .5 + dy * bend
      const midY = y + dy * .5 - dx * bend
      this.branch(x, y, midX, midY, depth - 1, scale, fork)
      if (!fork && (depth === 4 || depth === 5 && this.forks === 3)) {
        const side = endX > x ? -1 : 1
        this.branch(midX, midY, midX + side * scale * (32 + Math.random() * 57),
          midY + scale * (25 + Math.random() * 52), 3, scale * .62, true)
      }
      this.branch(midX, midY, endX, endY, depth - 1, scale, fork)
      return
    }
    const { halo, glow, core } = this.segments[this.used++]
    const length = Math.hypot(dx, dy) + .65
    const angle = Math.atan2(dy, dx)
    halo.visible = glow.visible = core.visible = true
    halo.position.set(x, y)
    glow.position.set(x, y)
    core.position.set(x, y)
    halo.rotation = glow.rotation = core.rotation = angle
    halo.setSize(length, 9 * scale)
    glow.setSize(length, 3.5 * scale)
    core.setSize(length, 1.4 * scale)
  }

  update(storm: Storm, width: number, height: number) {
    if (storm.strike && storm.close) {
      this.used = 0
      this.forks = 2 + Math.round(Math.random())
      const x = storm.origin * width
      const scale = Math.min(1.45, height / 690)
      this.branch(x + (Math.random() - .5) * width * .23, -2, x, height * (.23 + Math.random() * .13), 5, scale, false)
      for (let i = this.used; i < this.segments.length; i++) {
        const { halo, glow, core } = this.segments[i]
        halo.visible = glow.visible = core.visible = false
      }
    }
    this.root.visible = storm.flash > 0 || storm.strike
    if (!this.root.visible) return
    this.sky.texture = storm.close ? Texture.WHITE : this.glow
    this.sky.position.set(storm.close ? width / 2 : width * storm.origin, storm.close ? height / 2 : 0)
    this.sky.setSize(width * (storm.close ? 1 : 2.8), height * (storm.close ? 1 : 1.65))
    this.sky.tint = storm.close ? 0xdcebff : storm.age < .1 ? 0xc7dcf5 : 0x7fa3cc
    this.sky.alpha = storm.flash * (storm.close ? .265 : .18)
    this.bolt.visible = storm.close && storm.age < storm.duration
    this.bolt.alpha = Math.max(0, Math.min(1, (storm.duration - storm.age) / .05))
  }
}
