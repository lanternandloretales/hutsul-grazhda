import { Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { Storm } from '../core/storm'
import type { GameState } from '../core/state'
import { tableFoods } from '../entities/inventory'
import { catActivity } from '../systems/animals'
import { activeWeaving, hasGear, isFurnishingAction, loomReady, roomLevel, showCradle, type furnishingPlans, type InteriorTarget } from '../systems/interior'
import type { Point } from '../world/map'
import { itemArt } from './itemArt'
import type { SpriteKey } from './assetPaths'
import type { SpriteLibrary } from './sprites'
import { heroAsset, elderAsset, spouseAsset } from './variants'
import { presence } from './presence'
import { away } from '../systems/market'

import { doorSlot, furnishings, type Slot } from '../world/room'
import { nativeFacing } from './geometry'

const clickable: InteriorTarget[] = ['stove', 'bed', 'table', 'chest', 'wheel', 'loom']
const roomTargets = [...clickable, 'elder' as const, 'spouse' as const]
const floorDepth = (baseY: number) => 10 + baseY
const crafted = {
  craftTable: 'table_lvl1_empty', upgradeTable: 'table_lvl2_empty', upgradeBed: 'bed_lvl2',
  craftChest: 'chest_lvl1_closed', upgradeChest: 'chest_lvl2_closed',
  craftMysnyk: 'mysnyk_lvl1', upgradeMysnyk: 'mysnyk_lvl2',
  craftWheel: 'spinning_wheel', craftZherdka: 'zherdka', craftLoom: 'loom_empty',
  buyPokut: 'pokut', buyRug: 'interior_rug', weaveRug: 'interior_rug',
  buyGear: 'hutsul_gear_rack', craftCradle: 'cradle',
} as const satisfies Record<keyof typeof furnishingPlans, SpriteKey>

// Top left corners of the glass in the two cropped room shells.
const glazing = [
  [[237, 198, 26], [365, 136, 25]],
  [[206, 203, 30], [304, 158, 29], [398, 116, 28]],
]

function windows(root: Container, level: number, glow: Texture) {
  const group = root.addChild(new Container({ zIndex: 1.5, eventMode: 'none' }))
  const panes = group.addChild(new Graphics())
  const reflection = group.addChild(new Graphics())
  const drops: { streak: Sprite; top: number }[] = []
  const halos: Sprite[] = []
  for (const [x, y, width] of glazing[level]) {
    const halo = group.addChild(new Sprite({ texture: glow, tint: 0xc6e5ff, anchor: .5, blendMode: 'add' }))
    halo.position.set(x + width / 2, y + 16)
    halo.setSize(114, 138)
    halos.push(halo)
    const w = width / 2 - 2
    for (let col = 0; col < 2; col++) {
      for (let row = 0; row < 3; row++) {
        const left = x + col * (w + 3), top = y - col * 7 + row * 16
        panes.poly([left, top, left + w, top - 5, left + w, top + 8, left, top + 13]).fill(0xffffff)
        const streak = group.addChild(new Sprite({ texture: Texture.WHITE, tint: 0xdce8ee }))
        streak.setSize(.92, 5)
        streak.x = left + 2 + (row * 7 + col * 3) % (w - 3)
        drops.push({ streak, top })
        const u = x + 46 + col * 24 + row * 16, v = y + 114 - col * 11 + row * 8
        reflection.poly([u, v, u + 21, v - 10, u + 34, v - 4, u + 13, v + 6]).fill(0xd6e8ff)
      }
    }
  }
  return { group, panes, reflection, drops, halos }
}

export class InteriorView {
  readonly root = new Container({ sortableChildren: true, visible: false })
  private display?: Point
  private stride = 0
  private readonly pieces = new Map<string, Sprite>()

  private glass: ReturnType<typeof windows>[]
  private warmth: Sprite

  constructor(private readonly library: SpriteLibrary, glow: Texture) {
    this.glass = [windows(this.root, 0, glow), windows(this.root, 1, glow)]
    this.warmth = this.root.addChild(new Sprite({ texture: glow, anchor: .5, tint: 0xff9436, blendMode: 'add', zIndex: 500 }))
    this.warmth.position.set(458, 224)
    this.warmth.setSize(322, 246)
  }

  private lighting(state: GameState, storm?: Storm) {
    const level = roomLevel(state) - 1
    const shell = this.pieces.get('shell')!
    const strength = storm ? storm.peak + storm.haze * .48 : 0
    const dim = Math.round(strength * 79)
    shell.tint = 0xffffff - dim * 0x010100 - Math.round(dim * .67)
    this.glass[1 - level].group.visible = false
    const { group, panes, reflection, drops, halos } = this.glass[level]
    group.visible = shell.visible && strength > 0
    this.warmth.visible = group.visible && state.stoveHours > 0
    if (!storm || !group.visible) return
    this.warmth.alpha = strength * (.42 + .018 * Math.sin(storm.time * 12))
    group.alpha = strength
    panes.tint = 0x69829e + (Math.round(109 * storm.flash) << 16) + (Math.round(102 * storm.flash) << 8) + Math.round(97 * storm.flash)
    panes.alpha = .94
    reflection.alpha = .51 * storm.flash
    for (const halo of halos) halo.alpha = storm.flash * .24
    for (let i = 0; i < drops.length; i++) {
      const age = (i * .618 + storm.time * (.69 + i % 3 * .39)) % 1
      drops[i].streak.y = drops[i].top + age * 8 - 2
      drops[i].streak.alpha = storm.rain * Math.sin(age * Math.PI) * .52
    }
  }

  render(state: GameState, width: number, height: number, target: string | undefined, festive: boolean, dt: number, moving: boolean, people = presence(state), storm?: Storm) {
    const job = state.hero.queue[0]
    if (job && isFurnishingAction(job.action)) this.library.get(crafted[job.action], true)
    const compact = width <= 900 || height <= 520
    const top = width <= 829 ? 104 : compact ? 58 : width >= 1600 ? 92 : 82
    const bottom = width <= 520 ? 134 : compact ? 74 : width >= 1600 ? 142 : 122
    const available = Math.max(100, height - top - bottom)
    const usableWidth = width >= 700 && target ? width - 346 : width
    const shell: Slot = roomLevel(state) === 1 ? [410, 444, 547, 416] : [410, 446, 584, 425]
    const scale = Math.min((usableWidth - 8) / shell[2], available / shell[3])
    this.root.scale.set(scale)
    this.root.position.set(Math.round(usableWidth / 2 - 410 * scale),
      Math.round(top + available / 2 - (shell[1] - shell[3] / 2) * scale))

    const owned = state.furnishings
    this.piece('shell', `interior_shell_lvl${roomLevel(state)}`, shell, 0)
    this.lighting(state, storm)
    this.piece('rug', 'interior_rug', furnishings.rug, 1, !!owned.rug)
    this.piece('pokut', 'pokut', furnishings.pokut, 2, !!owned.pokut)
    this.piece('zherdka', 'zherdka', state.houseLevel === 1 ? furnishings.zherdka : [272, 235, 43, 37], 2, !!owned.zherdka)
    this.piece('provisions', 'hanging_provisions', state.houseLevel === 1 ? furnishings.provisions : [364, 191, 39, 33], 2,
      state.stock.smokedMeat > 0 || state.stock.driedApples > 0 || state.stock.mushrooms > 0 || state.stock.potato > 0 || state.stock.herbs > 0)
    this.piece('gear', 'hutsul_gear_rack', furnishings.gear, 2, hasGear(state))
    this.piece('mysnyk', owned.mysnyk === 2 ? 'mysnyk_lvl2' : 'mysnyk_lvl1', furnishings.mysnyk, 2, !!owned.mysnyk)
    this.floorPiece('bed', `bed_lvl${owned.bed}`)
    this.floorPiece('stove', `stove_lvl${state.stoveLevel}_${state.stoveHours > 0 ? 'lit' : 'off'}`)
    this.floorPiece('chest', `chest_lvl${owned.chest === 2 ? 2 : 1}_${target === 'chest' ? 'open' : 'closed'}`, !!owned.chest)
    this.floorPiece('table', owned.table === 2 ? crafted.upgradeTable : crafted.craftTable, !!owned.table)
    this.floorPiece('wheel', 'spinning_wheel', !!owned.wheel)
    this.floorPiece('loom', activeWeaving(state) ? 'loom_weaving' : 'loom_empty', loomReady(state))
    this.floorPiece('cradle', 'cradle', showCradle(state))
    const spread = tableFoods.filter(food => state.stock[food] > 0)
    const table = this.pieces.get('table')
    const [tableX, tableY] = furnishings.table
    for (const [index, food] of tableFoods.entries()) {
      const position = spread.indexOf(food)
      const offset = (position - (spread.length - 1) / 2) * 13
      const surface = tableY - (table?.height ?? 0) * .63
      const icon = itemArt[food]
      if (icon) this.piece(`food-${index}`, icon, [tableX + offset, surface + offset * .37, 18, 18], floorDepth(tableY) + .1,
        !!table?.visible && state.tableSet && position >= 0)
    }

    const feet = state.room.position
    if (!this.display || !moving) this.display = { ...feet }
    const blend = 1 - Math.exp(-dt * 19)
    this.display.x += (feet.x - this.display.x) * blend
    this.display.y += (feet.y - this.display.y) * blend
    this.stride = moving ? this.stride + dt * 12 : 0
    const { x, y } = this.display
    const key = heroAsset(state, 'full', festive, people.season)
    this.piece('hero', key, [x, y - 2 * Math.abs(Math.sin(this.stride)), 34, 79], floorDepth(y), !away(state, 'hero'))
    const hero = this.pieces.get('hero')
    if (hero) hero.scale.x = Math.abs(hero.scale.x) * state.room.facing * (nativeFacing[key as keyof typeof nativeFacing] ?? 1)
    const task = state.dynasty.spouse.job?.target
    const [sx, sy] = task === 'loom' ? [356, 267] : task === 'wheel' ? [480, 292] : task === 'stove' ? [427, 238]
      : people.sheltered ? [491, 255] : [451, 299]
    this.piece('spouse', spouseAsset(state, 'full', festive, people.season), [sx, sy, 34, 75], floorDepth(sy), people.spouse === 'room')
    this.piece('elder', elderAsset(people.season, 'idle'), [393, 235, 34, 72], floorDepth(235), people.elderInside)
    this.piece('cat', 'cat_sleep', [458, 252, 31, 20], floorDepth(252),
      catActivity(state, people.hour, people.season === 'Зима', people.storm) === 'cat_sleep')
  }

  local(point: Point) {
    return { x: (point.x - this.root.x) / this.root.scale.x, y: (point.y - this.root.y) / this.root.scale.y }
  }

  pick(point: Point) {
    const { x, y } = this.local(point)
    const [doorX, doorY, width, height] = doorSlot
    const radius = 22 / this.root.scale.x
    if (Math.abs(x - doorX) < Math.max(radius,width / 2) && Math.abs(y - doorY + height / 2) < Math.max(radius,height / 2)) return 'door'
    const visible = roomTargets.flatMap(id => {
      const piece = this.pieces.get(id)
      return piece?.visible ? [{ id, piece }] : []
    }).sort((a, b) => b.piece.zIndex - a.piece.zIndex)
    const direct = visible.find(({ piece }) =>
      Math.abs(x - piece.x) <= piece.width / 2 && y >= piece.y - piece.height && y <= piece.y)
    if (direct) return direct.id
    let best = radius
    let nearest: typeof roomTargets[number] | undefined
    for (const { id, piece } of visible) {
      const distance = Math.hypot(x - piece.x, y - (piece.y - piece.height / 2))
      if (distance < best) {
        nearest = id
        best = distance
      }
    }
    return nearest
  }

  private floorPiece(id: keyof typeof furnishings, key: SpriteKey, visible = true) {
    const slot = furnishings[id]
    this.piece(id, key, slot, floorDepth(slot[1]), visible)
  }

  private piece(id: string, key: SpriteKey, [x, y, width, height]: Slot, depth: number, visible = true) {
    let sprite = this.pieces.get(id)
    if (!sprite && !visible) return
    if (!sprite) {
      sprite = new Sprite({ visible: false })
      sprite.anchor.set(.5, 1)
      this.pieces.set(id, sprite)
      this.root.addChild(sprite)
    }
    const texture = visible ? this.library.get(key, true) : undefined
    if (texture) {
      if (sprite.texture !== texture) sprite.texture = texture
      sprite.scale.set(Math.min(width / texture.width, height / texture.height))
    }
    // Keep the previous frame during an offline cache miss.
    sprite.visible = visible && (!!texture || sprite.visible)
    sprite.position.set(x, y)
    sprite.zIndex = depth
  }
}
