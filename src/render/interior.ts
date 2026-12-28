import { Container, Sprite } from 'pixi.js'
import type { GameState } from '../core/state'
import { tableFoods } from '../entities/inventory'
import { catActivity } from '../systems/animals'
import { activeWeaving, hasGear, isFurnishingAction, loomReady, roomLevel, showCradle, type furnishingPlans, type InteriorTarget } from '../systems/interior'
import type { Point } from '../world/map'
import { itemArt } from './itemArt'
import type { SpriteKey } from './assetPaths'
import type { SpriteLibrary } from './sprites'
import { heroAsset, elderAsset, spouseAsset } from './variants'
import { seasonAt } from '../core/calendar'
import { elderLodges } from '../systems/elder'
import { away } from '../systems/market'

const roomWidth = 820
const roomHeight = 462
type Slot = [x: number, y: number, width: number, height: number]

const furnishings = {
  pokut: [454, 143, 53, 64],
  zherdka: [323, 194, 85, 58],
  provisions: [542, 177, 75, 59],
  gear: [619, 222, 60, 56],
  mysnyk: [187, 275, 68, 73],
  stove: [488, 220, 108, 118],
  bed: [257, 312, 128, 95],
  rug: [417, 382, 216, 112],
  table: [435, 335, 125, 88],
  chest: [341, 375, 78, 64],
  wheel: [535, 291, 55, 69],
  loom: [368, 255, 95, 98],
  cradle: [272, 354, 67, 51],
} satisfies Record<string, Slot>

const clickable: InteriorTarget[] = ['stove', 'bed', 'table', 'chest', 'wheel', 'loom']
const roomTargets = [...clickable, 'elder' as const]
const floorDepth = (baseY: number) => 10 + baseY
const crafted = {
  craftTable: 'table_lvl1_empty', upgradeTable: 'table_lvl2_empty', upgradeBed: 'bed_lvl2',
  craftChest: 'chest_lvl1_closed', upgradeChest: 'chest_lvl2_closed',
  craftMysnyk: 'mysnyk_lvl1', upgradeMysnyk: 'mysnyk_lvl2',
  craftWheel: 'spinning_wheel', craftZherdka: 'zherdka', craftLoom: 'loom_empty',
  buyPokut: 'pokut', buyRug: 'interior_rug', weaveRug: 'interior_rug',
  buyGear: 'hutsul_gear_rack', craftCradle: 'cradle',
} as const satisfies Record<keyof typeof furnishingPlans, SpriteKey>

export class InteriorView {
  readonly root = new Container({ sortableChildren: true, visible: false })
  private readonly pieces = new Map<string, Sprite>()

  constructor(private readonly library: SpriteLibrary) {}

  render(state: GameState, width: number, height: number, target: string | undefined, festive: boolean) {
    const job = state.hero.queue[0]
    if (job && isFurnishingAction(job.action)) this.library.get(crafted[job.action], true)
    const compact = width <= 900 || height <= 520
    const top = width <= 720 ? 108 : compact ? 63 : 78
    const bottom = width <= 520 ? 134 : compact ? 87 : 118
    const available = Math.max(100, height - top - bottom)
    const usableWidth = width >= 700 && target ? width - 350 : width
    const scale = Math.min(1.35, (usableWidth - 20) / roomWidth, available / roomHeight)
    this.root.scale.set(scale)
    this.root.position.set(Math.round((usableWidth - roomWidth * scale) / 2), Math.round(top + (available - roomHeight * scale) / 2))

    const owned = state.furnishings
    this.piece('shell', `interior_shell_lvl${roomLevel(state)}`, [410, 451, 780, 430], 0)
    this.piece('rug', 'interior_rug', furnishings.rug, 1, !!owned.rug)
    this.piece('pokut', 'pokut', furnishings.pokut, 2, !!owned.pokut)
    this.piece('zherdka', 'zherdka', furnishings.zherdka, 2, !!owned.zherdka)
    this.piece('provisions', 'hanging_provisions', furnishings.provisions, 2,
      state.stock.driedApples > 0 || state.stock.mushrooms > 0 || state.stock.potato > 0 || state.stock.herbs > 0)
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
      this.piece(`food-${index}`, itemArt[food], [tableX + offset, surface + offset * .37, 18, 18], floorDepth(tableY) + .1,
        !!table?.visible && state.tableSet && position >= 0)
    }

    const furniture = job && job.progress > 0 && (job.action === 'weaveRug' ? 'loom' : clickable.find(id => id === job.target))
    const heroX = furniture === 'stove' ? furnishings.stove[0] - 43 : furniture ? furnishings[furniture][0] + 28 : 511
    const heroY = furniture ? furnishings[furniture][1] + 13 : 327
    this.piece('hero', heroAsset(state, 'full', festive), [heroX, heroY, 44, 92], floorDepth(heroY), !away(state, 'hero'))
    this.piece('spouse', spouseAsset(state, 'full', festive), [548, 258, 43, 88], floorDepth(258), !!state.family.spouse && !away(state, 'spouse'))
    this.piece('elder', elderAsset(seasonAt(state.hours), 'idle'), [577, 272, 46, 84], floorDepth(272), elderLodges(state))
    const sleepOnStove = state.stoveHours > 0
    this.piece('cat', 'cat_sleep', sleepOnStove ? [478, 126, 31, 20] : [384, 364, 34, 22],
      floorDepth(sleepOnStove ? furnishings.stove[1] + .2 : 364),
      catActivity(state) === 'cat_sleep')
  }

  pick(point: Point) {
    const x = (point.x - this.root.x) / this.root.scale.x
    const y = (point.y - this.root.y) / this.root.scale.y
    const radius = 22 / this.root.scale.x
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
      sprite = new Sprite()
      sprite.anchor.set(.5, 1)
      this.pieces.set(id, sprite)
      this.root.addChild(sprite)
    }
    const texture = visible ? this.library.get(key, true) : undefined
    if (texture) {
      if (sprite.texture !== texture) sprite.texture = texture
      sprite.scale.set(Math.min(width / texture.width, height / texture.height))
    }
    sprite.visible = !!texture
    sprite.position.set(x, y)
    sprite.zIndex = depth
  }
}
