import { Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { Point } from '../world/map'

export class Steam {
  private wisps: Sprite[]
  constructor(parent: Container, glow: Texture) {
    this.wisps = Array.from({ length: 8 }, () => parent.addChild(new Sprite({
      texture: glow, anchor:.5, tint:0xfff2d8, visible:false, zIndex:501,
    })))
  }

  draw(active: boolean, time: number, x: number, y: number) {
    for (let i = 0; i < this.wisps.length; i++) {
      const puff = this.wisps[i]
      puff.visible = active
      if (!active) continue
      const t = (time * .68 + i * .375) % 1
      puff.position.set(x + (i % 2 ? 5 : -5) + 3 * Math.sin(t*6 + time), y - 36*t)
      puff.alpha = Math.sin(t*Math.PI)*.34
      puff.setSize(9 + t*11, 19 + t*12)
    }
  }
}

export class Traces {
  readonly ground = new Container({ eventMode:'none' })
  readonly air = new Container({ eventMode:'none' })
  private tracks = Array.from({length:48}, () => ({
    view:this.ground.addChild(new Graphics().roundRect(-4,-2,8,4,2).fill(0xffffff)), age:4,
  }))
  private last = new Map<string, Point & { side:number }>()
  private foot = 0
  private flecks: { view: Sprite; age:number; duration:number; vx:number; vy:number; leaf:boolean }[]
  private cursor = 0
  wet = false
  snow = false

  constructor(private glow: Texture) {
    this.flecks = Array.from({length:22}, () => ({
      view:this.air.addChild(new Sprite({anchor:.5})), age:1, duration:1, vx:0, vy:0, leaf:false,
    }))
    this.reset()
  }

  reset() {
    for (const p of this.tracks) { p.view.visible = false; p.age = 4 }
    for (const p of this.flecks) { p.view.visible = false; p.age = p.duration }
    this.last.clear()
  }

  step(id: string, point: Point, walking: boolean) {
    if (!walking || !(this.snow || this.wet)) { this.last.delete(id); return }
    const last = this.last.get(id)
    if (!last) { this.last.set(id, { x:point.x, y:point.y, side:1 }); return }
    const dx = point.x - last.x, dy = point.y - last.y
    const distance = Math.hypot(dx,dy)
    if (distance < 14) return
    if (distance < 90) {
      const p = this.tracks[this.foot++ % this.tracks.length]
      p.age = 0
      p.view.visible = true
      p.view.rotation = Math.atan2(dy,dx)
      p.view.position.set(last.x - dy*last.side*3/distance, last.y + dx*last.side*3/distance)
      p.view.tint = this.snow ? 0x587083 : 0x312417
      last.side *= -1
    }
    last.x = point.x
    last.y = point.y
  }

  burst(x:number, y:number, leaves=false) {
    for (let i = 0; i < (leaves ? 3 : 10); i++) {
      const p = this.flecks[this.cursor++ % this.flecks.length]
      p.leaf = leaves || i%3 === 0
      p.duration = leaves ? 1.32 : .56
      p.age = 0
      p.vx = (Math.random()-.5)*(leaves ? 50 : 155)
      p.vy = leaves ? 78 : -Math.random()*64
      p.view.texture = p.leaf ? Texture.WHITE : this.glow
      p.view.position.set(x+p.vx*.18,y)
      p.view.setSize(p.leaf ? 6 : 42, p.leaf ? 2.5 : 28)
      p.view.tint = leaves ? (i ? 0x9ab448 : 0xe4c369) : 0xffd89d
      p.view.visible = true
    }
  }

  update(dt:number) {
    for (const p of this.tracks) if (p.view.visible) {
      p.age += dt
      p.view.visible = p.age < 4
      p.view.alpha = .42 * Math.max(0,1-p.age/4)
    }
    for (const p of this.flecks) if (p.view.visible) {
      p.age += dt
      const t = p.age / p.duration
      p.view.visible = t < 1
      p.view.alpha = (p.leaf ? .95 : .55) * Math.max(0,1-t*t)
      p.view.x += dt * (p.vx + Math.sin(t*11)*16)
      p.view.y += dt * (p.vy + (p.leaf ? 60*t : 0))
      p.view.rotation += dt * (p.leaf ? 8 : .2)
    }
  }
}
