import { CanvasSource, Container, Graphics, Sprite, Texture } from 'pixi.js'
import { animalViews } from '../systems/animals'
import type { Point, PlotStage } from '../world/map'
import { colors } from './feedback'

const masks = new WeakMap<Texture, Texture>()
function silhouette(image: Texture) {
  const cached = masks.get(image)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image.source.resource as HTMLCanvasElement, 0, 0)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, image.width, image.height)
  const texture = new Texture({ source: new CanvasSource({ resource: canvas, autoGenerateMipmaps: true }) })
  masks.set(image, texture)
  return texture
}

const animals = new Set<string>(animalViews.map(animal => animal.sprite))
export function actorColor(id: string) {
  if (id === 'hero' || id === 'spouse') return colors.family
  if (id === 'elder' || id === 'merchant' || id === 'guest') return colors.friend
  if (id === 'wolf' || id === 'bear' || id === 'wild_boar') return colors.threat
  if (animals.has(id) || id === 'cat_sleep') return colors.animal
}

export function objectColor(id: string, stage?: PlotStage) {
  return /^(tree|bush|boulder|mushroom)-/.test(id) || id === 'orchard' ||
    stage === 'tree' || stage === 'stump' || stage === 'rocks' || stage === 'sown' ? colors.resource : colors.work
}

// Reuse the alpha mask across all instances and across animation frames.
export function outline(copies: Sprite[] | undefined, sprite: Sprite, color: number | undefined, zoom: number) {
  if (color === undefined || !sprite.visible) {
    if (copies) for (const copy of copies) copy.visible = false
    return copies
  }
  const parent = sprite.parent!
  copies ??= Array.from({ length: 12 }, () => parent.addChildAt(new Sprite(), 0))
  const mask = silhouette(sprite.texture)
  const hover = color === colors.hover
  for (let i = 0; i < copies.length; i++) {
    const copy = copies[i]
    if (copy.parent !== parent) parent.addChildAt(copy, 0)
    copy.visible = true
    copy.zIndex = sprite.zIndex - .01
    copy.texture = mask
    copy.anchor.copyFrom(sprite.anchor)
    copy.scale.copyFrom(sprite.scale)
    copy.tint = color
    copy.alpha = (i % 2 ? .19 : .76) * (hover ? .43 : 1)
    const angle = Math.PI * i / 6
    const radius = (i % 2 ? 4 : 2) * (hover ? .68 : 1) / zoom
    copy.position.set(sprite.x + Math.cos(angle) * radius, sprite.y + Math.sin(angle) * radius)
  }
  return copies
}

function marker(parent: Container) {
  const group = parent.addChild(new Container({ visible: false }))
  const ring = group.addChild(new Graphics()
    .ellipse(0, 0, 20, 10).stroke({ width: 5.6, color: 0x211b18, alpha: .58 })
    .ellipse(0, 0, 20, 10).stroke({ width: 3, color: 0xffffff }))
  const accent = group.addChild(new Graphics())
  return { group, ring, accent, radius: 0, zoom: 0 }
}

export class SelectionLayer {
  readonly root = new Container({ eventMode: 'none' })
  private pool = [marker(this.root), marker(this.root)]
  private used = 0

  clear() {
    for (const { group } of this.pool) group.visible = false
    this.used = 0
  }

  mark(point: Point, radius: number, color: number, time: number, actor: boolean, zoom: number) {
    const slot = this.pool[this.used++] ??= marker(this.root)
    const { group, ring, accent } = slot
    group.visible = true
    group.position.copyFrom(point)
    group.tint = color
    group.alpha = .9 + .1 * Math.sin(time * 4.5)
    group.scale.set(actor ? radius / 20 : 1)
    ring.visible = actor
    accent.visible = !actor
    if (!actor && (radius !== slot.radius || zoom !== slot.zoom)) {
      slot.radius = radius
      slot.zoom = zoom
      const span = radius * .83
      accent.clear().moveTo(-span, radius * .08).quadraticCurveTo(0, radius * .45, span, radius * .08)
        .stroke({ width: 4 / zoom, cap: 'round', color: 0x211b18, alpha: .58 })
        .moveTo(-span, radius * .08).quadraticCurveTo(0, radius * .45, span, radius * .08)
        .stroke({ width: 2 / zoom, cap: 'round', color: 0xffffff })
    }
  }
}
