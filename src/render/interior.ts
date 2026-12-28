import { Container, Sprite } from 'pixi.js'
import type { GameState } from '../core/state'
import { tableFoods } from '../entities/inventory'
import { catActivity } from '../systems/animals'
import { activeWeaving, roomLevel, type InteriorTarget } from '../systems/interior'
import type { Point } from '../world/map'
import { itemArt } from './itemArt'
import type { SpriteKey } from './assetPaths'
import type { SpriteLibrary } from './sprites'
import { heroAsset, spouseAsset } from './variants'

const roomWidth = 780
const roomHeight = 566
type Slot = [x: number, y: number, width: number, height: number]

const furnishings = {
  pokut: [429, 185, 75, 83],
  zherdka: [314, 231, 130, 82],
  provisions: [529, 217, 123, 89],
  gear: [650, 205, 93, 66],
  mysnyk: [212, 321, 82, 108],
  stove: [638, 328, 133, 149],
  bed: [296, 341, 151, 102],
  rug: [415, 440, 214, 122],
  table: [296, 438, 166, 112],
  chest: [192, 389, 103, 105],
  wheel: [442, 382, 66, 92],
  loom: [535, 401, 112, 118],
  cradle: [338, 468, 92, 69],
} satisfies Record<string, Slot>

const clickable: InteriorTarget[] = ['stove', 'bed', 'table', 'chest', 'wheel', 'loom']

export class InteriorView {
  readonly root = new Container({ sortableChildren: true, visible: false })
  private readonly pieces = new Map<string, Sprite>()

  constructor(private readonly library: SpriteLibrary) {}

  render(state: GameState, width: number, height: number, target: string | undefined, festive: boolean) {
    const compact = width <= 900 || height <= 520
    const top = width <= 610 ? 108 : compact ? 63 : 78
    const bottom = width <= 520 ? 134 : compact ? 87 : 118
    const available = Math.max(100, height - top - bottom)
    const usableWidth = width >= 700 && target ? width - 350 : width
    const scale = Math.min(1.35, (usableWidth - 20) / roomWidth, available / roomHeight)
    this.root.scale.set(scale)
    this.root.position.set(Math.round((usableWidth - roomWidth * scale) / 2), Math.round(top + (available - roomHeight * scale) / 2))

    const level = roomLevel(state)
    this.piece('shell', `interior_shell_lvl${level}`, [390, 552, 776, 552], 0)
    this.piece('rug', 'interior_rug', furnishings.rug, 1, level === 2 || state.stock.lizhnyk > 0)
    this.piece('pokut', 'pokut', furnishings.pokut, 2)
    this.piece('zherdka', 'zherdka', furnishings.zherdka, 3)
    this.piece('provisions', 'hanging_provisions', furnishings.provisions, 4)
    this.piece('gear', 'hutsul_gear_rack', furnishings.gear, 5)
    this.piece('mysnyk', `mysnyk_lvl${level}`, furnishings.mysnyk, 6)
    this.piece('bed', `bed_lvl${level}`, furnishings.bed, 7)
    this.piece('stove', `stove_lvl${state.stoveLevel}_${state.stoveHours > 0 ? 'lit' : 'off'}`, furnishings.stove, 8)
    this.piece('chest', `chest_lvl${level}_${target === 'chest' ? 'open' : 'closed'}`, furnishings.chest, 9)
    this.piece('table', `table_lvl${level}_empty`, furnishings.table, 10)
    this.piece('wheel', 'spinning_wheel', furnishings.wheel, 11)
    this.piece('loom', activeWeaving(state) ? 'loom_weaving' : 'loom_empty', furnishings.loom, 12)
    this.piece('cradle', 'cradle', furnishings.cradle, 15, state.family.children.length > 0)
    const spread = tableFoods.filter(food => state.stock[food] > 0)
    const table = this.pieces.get('table')
    const servingSize = 24
    for (const [index, food] of tableFoods.entries()) {
      const position = spread.indexOf(food)
      const x = 292 + (position - (spread.length - 1) / 2) * 16
      this.piece(`food-${index}`, itemArt[food], [x, 366 + (x - 292) * .28, servingSize, servingSize], 14,
        !!table?.visible && state.tableSet && position >= 0)
    }

    const job = state.hero.queue[0]
    const furniture = job && job.progress > 0 && clickable.find(id => id === job.target)
    const heroX = furniture === 'stove' ? furnishings.stove[0] - 42 : furniture ? furnishings[furniture][0] + 24 : 386
    const heroY = furniture ? furnishings[furniture][1] + 13 : 430
    this.piece('hero', heroAsset(state, 'full', festive), [heroX, heroY, 46, 103], 16)
    this.piece('spouse', spouseAsset(state, 'full', festive), [464, 421, 47, 98], 17, !!state.family.spouse)
    const sleepOnStove = state.stoveHours > 0
    this.piece('cat', 'cat_sleep', sleepOnStove ? [617, 223, 39, 28] : [428, 449, 42, 28], sleepOnStove ? 9 : 15,
      catActivity(state) === 'cat_sleep')
  }

  pick(point: Point) {
    const x = (point.x - this.root.x) / this.root.scale.x
    const y = (point.y - this.root.y) / this.root.scale.y
    return [...clickable].reverse().find(id => {
      const piece = this.pieces.get(id)
      if (!piece?.visible) return false
      return Math.abs(x - piece.x) <= piece.width / 2 + 4 && y >= piece.y - piece.height && y <= piece.y + 8
    })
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
    sprite.visible = visible && sprite.texture.width > 1
    sprite.position.set(x, y)
    sprite.zIndex = depth
  }
}
