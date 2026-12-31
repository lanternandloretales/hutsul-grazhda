import { Assets, Container, Graphics, RenderTexture, Sprite, Text, type Texture, type WebGLRenderer } from 'pixi.js'
import { type Season } from '../core/calendar'
import type { GameState } from '../core/state'
import { boulders, bridgeRow, buildingSites, forest as forestPoint, home, mapSize, meadow as meadowPoint, mushrooms, orchard, project, riverX, trees, plots, bushes, tent, fire, distance, yardPropSlots, type Point } from '../world/map'
import { pine, poly, rock, shadow } from './art'
import { terrainPaths } from './assetPaths'
import { SlopeFilter } from './slopeFilter'

const fallbacks = new Set<Season>()
export function terrainURL(season: Season) {
  const path = './assets/' + terrainPaths[season]
  return import.meta.env.VITE_PAGES_WEBP === 'true' && !fallbacks.has(season) ? path.replace(/\.png$/,'.webp') : path
}

export async function loadSlope(season: Season): Promise<Texture | undefined> {
  const path = terrainURL(season)
  const url = new URL(path, document.baseURI)
  let texture: Texture
  try {
    texture = await Assets.load<Texture>({ src: path, data: { resolution: 1 } })
  } catch (error) {
    if (path.endsWith('.webp')) {
      fallbacks.add(season)
      return loadSlope(season)
    }
    console.error(`Не вдалося завантажити карту: ${url.href}`, error)
    const response = await fetch(url, { method: 'HEAD' }).catch(() => undefined)
    if (response?.status === 404 || response?.status === 410) return undefined
    throw error
  }
  texture.source.autoGenerateMipmaps = true
  texture.source.scaleMode = 'linear'
  texture.source.updateMipmaps()
  return texture
}

export function checkSlopeSize(texture: Texture, limit: number) {
  const { pixelWidth, pixelHeight } = texture.source
  if (Math.max(pixelWidth, pixelHeight) > limit) {
    throw new Error(`Текстура схилу ${pixelWidth} × ${pixelHeight} перевищує ліміт WebGL (${limit} пікселів).`)
  }
}

// A single GPU target survives season changes. Only settings and season
// changes rebake the map. Construction updates the independent ground cover.
export class SeasonalSlope {
  private filter = new SlopeFilter()
  private source = new Sprite({ eventMode: 'none', filters: [this.filter] })
  readonly bakeRoot = new Container({ eventMode: 'none' })
  private baked: RenderTexture
  private desired: Season
  private loading = false
  private retry = 0
  private grade = ''
  private footprints = ''

  constructor(ground: Container, private size: { width: number; height: number }, public season: Season, texture: Texture,
    private renderer: WebGLRenderer, private textureLimit: number, private prepareTrees: (season: Season) => Promise<unknown>,
    private prepareDetail: (season: Season, state: GameState, footprints: string) => void) {
    this.desired = season
    this.source.texture = texture
    this.bakeRoot.addChild(this.source)
    this.baked = RenderTexture.create({ ...size, resolution: renderer.resolution > 1.1 ? .75 : 1, antialias: false, autoGenerateMipmaps: true })
    const display = ground.addChild(new Sprite({ texture: this.baked, eventMode: 'none' }))
    display.setSize(size.width, size.height)
  }

  reset(season: Season) {
    this.desired = season
    this.retry = 0
  }

  private async swap(season: Season) {
    this.loading = true
    try {
      await this.prepareTrees(season)
      if (season !== this.desired) return
      const texture = await loadSlope(season)
      if (!texture) throw Error('Карта недоступна')
      if (season !== this.desired) {
        await Assets.unload(terrainURL(season))
        return
      }
      checkSlopeSize(texture, this.textureLimit)
      const previous = this.season
      this.source.texture = texture
      this.season = season
      this.grade = ''
      await Assets.unload(terrainURL(previous))
    } catch (error) {
      this.retry = performance.now() + 30000
      console.error('Не вдалося змінити сезон схилу.', error)
    } finally {
      this.loading = false
    }
  }

  update(requested: Season, state: GameState, footprints: string) {
    this.desired = requested
    if (requested !== this.season && !this.loading && performance.now() >= this.retry) void this.swap(requested)
    const { contrast, sharpness } = state.settings
    const grade = this.season + ':' + contrast + ':' + sharpness
    if (this.grade !== grade || this.footprints !== footprints) {
      this.prepareDetail(this.season, state, footprints)
      this.footprints = footprints
    }
    if (this.grade === grade) return
    this.filter.update(contrast, sharpness)
    this.source.setSize(this.size.width, this.size.height)
    this.renderer.render({ container: this.bakeRoot, target: this.baked, clearColor: [0, 0, 0, 0] })
    this.baked.source.updateMipmaps()
    this.source.texture.source.unload()
    this.grade = grade
  }
}

export function generator(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
const at = (x: number, y: number) => { const point = project({ x, y }); return [point.x, point.y] }
const palette = [0x73835a, 0x76865c, 0x7a895e, 0x7d8b60, 0x808d61, 0x839164, 0x89956a]
const forest = [0x536e50, 0x567152, 0x597353, 0x5c7655, 0x607957, 0x657c58, 0x697f58]
const meadow = [0x899568, 0x8d9868, 0x909b6b, 0x939e6e, 0x979f70, 0x9ba273, 0x9ea477]

function ribbon(g: Graphics, color: number, center: (y: number) => number, start: number, end: number, width: number) {
  const left: number[][] = []
  const right: number[][] = []
  for (let y = start; y <= end + .01; y += .25) {
    left.push(at(center(y) - width, y))
    right.push(at(center(y) + width, y))
  }
  poly(g, color, ...left, ...right.reverse())
}

export function makeTerrain(ground: Container, props: Container) {
  const random = generator(4241)
  const land = new Graphics()
  for (let y = 0; y < mapSize; y++) {
    for (let x = 0; x < mapSize; x++) {
      const wave = (Math.sin(x * .26) + Math.cos(y * .36) + Math.sin((x + y) * .16) + 3) / 6
      const shades = y < 13 ? meadow : x > 28 || x < 13 ? forest : palette
      const color = shades[Math.min(6, Math.floor(wave * 4 + random() * 2.8))]
      const corners = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)]
      land.poly(corners.flat()).fill(color).stroke({ color, width: .5 })
    }
  }
  ribbon(land, 0x8f8d68, riverX, 0, mapSize, 1.48)
  ribbon(land, 0x597d73, riverX, 0, mapSize, 1.24)
  ribbon(land, 0x638a84, y => riverX(y) + .16, 0, mapSize, .85)
  ribbon(land, 0x6e9590, y => riverX(y) + .19 + Math.sin(y) * .19, 0, mapSize, .42)
  const trail = (y: number) => 20.6 + Math.sin((y - 10) * .23) * 1.15
  ribbon(land, 0x939171, trail, 7, 26, .37)
  ribbon(land, 0xaaa07a, trail, 7, 26, .24)
  const bridgeX = riverX(bridgeRow)
  poly(land, 0xa09670, at(trail(bridgeRow), bridgeRow - .37), at(bridgeX - 1.48, bridgeRow - .6),
    at(bridgeX - 1.48, bridgeRow + .08), at(trail(bridgeRow), bridgeRow + .37))
  for (let i = 0; i < 4300; i++) {
    const x = random() * mapSize
    const y = random() * mapSize
    if (Math.abs(x - riverX(y)) < 1.5 || (y > 7 && y < 26 && Math.abs(x - trail(y)) < .43)) continue
    const [px, py] = at(x, y)
    const shade = random()
    land.moveTo(px - 3, py - 1).lineTo(px, py).lineTo(px + 2, py - 3 - shade * 4)
      .stroke({ color: shade > .68 ? 0xc8c18b : 0x4e6b47, width: shade > .9 ? 1.4 : .85, alpha: .25 + shade * .19 })
    if (shade > .93) {
      land.circle(px + 2, py - 6, 1.4).fill(i % 3 ? 0xd5c796 : 0xc7afd0)
      land.circle(px - 3, py - 2, .9).fill(0xe3ce9f)
    }
  }
  ground.addChild(land)

  const water = new Graphics()
  for (let i = 0; i < 240; i++) {
    const y = random() * mapSize
    if (Math.abs(y - bridgeRow) < .7) continue
    const x = riverX(y) - .8 + random() * 1.6
    const [px, py] = at(x, y)
    water.moveTo(px, py).lineTo(px + 3 + random() * 10, py - 1 - random() * 3)
      .stroke({ color: 0xc0d1ac, width: .6 + random(), alpha: .15 + random() * .2 })
  }
  ground.addChild(water)
  const reserved = [...trees, ...plots, ...bushes, ...boulders, ...mushrooms, ...Object.values(buildingSites), ...yardPropSlots, home, tent, fire, orchard]
  for (let n = 0; n < 310; n++) {
    const point = { x: .6 + random() * (mapSize - 1.2), y: .6 + random() * (mapSize - 1.2) }
    if (Math.abs(point.x - riverX(point.y)) < 1.65 ||
      (point.y > 7 && point.y < 26 && Math.abs(point.x - trail(point.y)) < 1) ||
      (point.x > 20 && Math.abs(point.y - bridgeRow) < 1.05) ||
      reserved.some(site => distance(site, point) < 1.45)) continue
    const g = new Graphics()
    const projected = project(point)
    g.position.set(projected.x, projected.y)
    g.zIndex = projected.y
    if ((point.y > 13 && (point.x < 14 || point.x > 28)) || (point.x < 5 && random() > .25)) {
      pine(g, n)
      g.scale.set(.62 + random() * .66)
    } else if (random() > .68) {
      shadow(g, 22, 7)
      rock(g)
      g.scale.set(.24 + random() * .45)
    } else continue
    props.addChild(g)
  }
  return water
}

export function zoneLabels(parent: Container) {
  const zones: { name: string; at: Point }[] = [
    { name: 'ДАЛЬНІЙ ЛІС', at: forestPoint },
    { name: 'ВЕРХНЯ ПОЛОНИНА', at: meadowPoint },
  ]
  for (const zone of zones) {
    const text = new Text({ text: zone.name, style: {
      fill: 0xf5e8c0, fontFamily: 'Georgia', fontSize: 15, letterSpacing: 4,
      dropShadow: { color: 0x233529, alpha: .85, distance: 2, blur: 4 },
    } })
    text.anchor.set(.5)
    const point = project(zone.at)
    text.position.set(point.x, point.y)
    parent.addChild(text)
  }
}
