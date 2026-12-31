import { CanvasSource, Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { Season } from '../core/calendar'
import type { GameState } from '../core/state'
import { sitePosition } from '../systems/actions'
import { dwellingPhase } from '../systems/construction'
import { gardenIds, boulders, buildingIds, fire, isYardProp, mapSize, plots, tent, trails, trees, type Point } from '../world/map'
import { generator } from './terrain'

const rapids = [
  { x: 85, y: 40, dx: 1.8, dy: 4.6 },
  { x: 91.5, y: 60, dx: -2.6, dy: 6.8 },
  { x: 77.5, y: 90.5, dx: -3.3, dy: 5 },
]
// [row, center, half-width] inside the wet channel, clear of the painted banks.
const stream = [[26, 74.8, .8], [33, 80.5, 1.5], [43, 86.9, 2], [51, 92.2, 1.6],
  [57, 93.6, 1.4], [66, 90.1, 2.5], [74, 86.9, 2.5], [84, 82.3, 2], [93, 76.2, 2.8], [100, 69, 2.8]]

export function channelAt(y: number) {
  const end = stream.findIndex(([row]) => row > y)
  const [startY, center, width] = stream[end - 1]
  const [endY, nextCenter, nextWidth] = stream[end]
  const t = (y - startY) / (endY - startY)
  return { center: center + (nextCenter - center) * t, width: width + (nextWidth - width) * t }
}

type Kind = 'trail' | 'slope' | 'litter'
type Patch = Point & { kind: Kind; seed: number }
export function slopeFootprints(state: GameState) {
  return [state.camp, state.fireRemoved, state.plots.cabin.stage, ...gardenIds.map(id => Number(['tilled','sown'].includes(state.plots[id].stage))), state.yardPropSlots.join(),
    ...buildingIds.map(id => Number(state.buildings[id] > 0))].join('|')
}

const tones = {
  Весна: { blade: '#62743c', light: '#b2b772', flower: '#e2bad9', stone: '#797663', face: '#b9ac89', litter: '#60513b' },
  Літо: { blade: '#596e38', light: '#acb766', flower: '#efd392', stone: '#77755f', face: '#b6a887', litter: '#64523c' },
  Осінь: { blade: '#806132', light: '#c9a361', flower: '#bf793b', stone: '#79705d', face: '#baa382', litter: '#643f2a' },
  Зима: { blade: '#746858', light: '#e5eff4', flower: '#f2f7fb', stone: '#8b9ca6', face: '#cddbe0', litter: '#695247' },
} satisfies Record<Season, Record<string, string>>

function makePatches(width: number, height: number): Patch[] {
  const random = generator(4241)
  const patches: Patch[] = []
  function add(x: number, y: number, kind: Kind) {
    if (x < 1 || x > 99 || y < 16 || y > 99) return
    if (y >= 26) {
      const { center, width } = channelAt(y)
      if (Math.abs(x - center) < width + 2) return
    }
    patches.push({ x: x * width / 100, y: y * height / 100, kind, seed: Math.floor(random() * 2 ** 32) })
  }
  for (const trail of trails) {
    for (let i = 1; i < trail.length; i++) {
      const [x, y] = trail[i - 1]
      const [endX, endY] = trail[i]
      const dx = (endX - x) * width / 100
      const dy = (endY - y) * height / 100
      const length = Math.hypot(dx, dy)
      for (let step = 0; step < length; step += 11 + random() * 14) {
        for (const side of [-1, 1]) {
          const offset = side * (12 + random() * 22)
          add(x + (dx * step - dy * offset) / length * 100 / width,
            y + (dy * step + dx * offset) / length * 100 / height, 'trail')
        }
      }
    }
  }
  for (let i = 0; i < 350; i++) {
    const x = 4 + random() * 91
    const y = 21 + random() * 78
    if (y < 22 + Math.max(0, x - 56) * .28) continue
    add(x, y, 'slope')
  }
  for (const [kind, sites] of [['litter', trees], ['slope', boulders]] as const) {
    for (const { x, y } of sites) {
      for (let i = 0; i < 15; i++) add(x / mapSize * 100 + (random() - .5) * 4, y / mapSize * 100 + random() * 2.6, kind)
    }
  }
  return patches.sort((a, b) => a.y - b.y)
}

const detailScale = .5
function paintPatch(ctx: CanvasRenderingContext2D, patch: Patch, season: Season) {
  const random = generator(patch.seed)
  const palette = tones[season]
  const { x, y, kind } = patch
  const size = (.55 + y * detailScale / ctx.canvas.height * .65) * (.65 + random() * .75)
  const variant = random()
  ctx.setTransform(size * detailScale, 0, 0, size * detailScale, x * detailScale, y * detailScale)
  ctx.globalAlpha = .42 + random() * .23
  ctx.lineCap = 'round'

  if (kind === 'litter') {
    for (let i = 0; i < 5; i++) {
      const x = random() * 14 - 7
      const y = random() * 6 - 3
      ctx.strokeStyle = i % 2 ? palette.litter : palette.blade
      ctx.lineWidth = i === 0 ? 1.25 : .65
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + 2 + random() * 5, y + random() * 4 - 2)
      ctx.stroke()
    }
    if (variant < .24) {
      ctx.fillStyle = palette.litter
      ctx.beginPath()
      ctx.ellipse(0, 0, 2.8, 1.4, -.45, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = palette.face
      ctx.fillRect(-1.3, -.6, 1.2, .6)
      ctx.fillRect(.4, -1.1, 1, .6)
    }
    return
  }

  if (kind === 'trail' && variant < .75) {
    for (let i = 0; i < 2 + variant * 6; i++) {
      const x = random() * 15 - 7.5
      const y = random() * 7 - 3.5
      const r = .7 + random() * 2.8
      ctx.fillStyle = i % 3 ? palette.stone : palette.litter
      ctx.beginPath()
      ctx.moveTo(x - r, y)
      ctx.lineTo(x - r * .25, y - r * .75)
      ctx.lineTo(x + r, y - r * .15)
      ctx.lineTo(x + r * .6, y + r * .46)
      ctx.fill()
      ctx.fillStyle = palette.face
      ctx.beginPath()
      ctx.moveTo(x - r, y)
      ctx.lineTo(x - r * .25, y - r * .75)
      ctx.lineTo(x + r, y - r * .15)
      ctx.fill()
    }
    return
  }

  if (season === 'Зима' || variant < .2) {
    ctx.fillStyle = season === 'Зима' ? palette.stone : palette.blade
    ctx.beginPath()
    ctx.ellipse(0, 0, 4 + variant * 6, 1.9, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = palette.light
    ctx.beginPath()
    ctx.ellipse(-.4, -.8, 3.7 + variant * 5, 1.3, -.12, 0, Math.PI * 2)
    ctx.fill()
  }
  if (season === 'Зима' && variant < .5) return
  if (season === 'Осінь' && variant < .34) {
    ctx.fillStyle = palette.flower
    ctx.beginPath()
    ctx.ellipse(-3.5, .8, 2.5, 1.1, -.38, 0, Math.PI * 2)
    ctx.ellipse(3.2, .1, 1.8, .85, .49, 0, Math.PI * 2)
    ctx.fill()
  }
  if ((season === 'Весна' || season === 'Літо') && kind === 'trail') {
    for (let i = -2; i <= 2; i++) {
      ctx.fillStyle = i % 2 ? palette.light : palette.blade
      ctx.beginPath()
      ctx.ellipse(i * 1.5, -2.7 + Math.abs(i) * .65, 1.1, 3.1, i * .48, 0, Math.PI * 2)
      ctx.fill()
    }
    return
  }
  for (let i = 0; i < (season === 'Зима' ? 3 : 6); i++) {
    const lean = random() * 13 - 6.5
    const top = -2.5 - random() * 7
    ctx.strokeStyle = i % 3 ? palette.blade : palette.light
    ctx.lineWidth = i % 3 ? .9 : 1.2
    ctx.beginPath()
    ctx.moveTo(lean * .22, 0)
    ctx.quadraticCurveTo(lean * .36, top * .74, lean, top)
    ctx.stroke()
    if (season !== 'Зима' && kind === 'slope' && variant >= .55 && variant < .68 && i < 3) {
      // Paired pinnae along the bent frond.
      ctx.fillStyle = i % 2 ? palette.light : palette.blade
      ctx.beginPath()
      for (let pair = 1; pair <= 3; pair++) {
        const t = pair * .24
        const stemX = lean * (.22 + .78 * t * t)
        const stemY = top * t
        const leaflet = 1.65 - t
        ctx.ellipse(stemX - leaflet, stemY, leaflet, .55, .45, 0, Math.PI * 2)
        ctx.ellipse(stemX + leaflet, stemY, leaflet, .55, -.45, 0, Math.PI * 2)
      }
      ctx.fill()
    }
    if (kind === 'slope' && season !== 'Зима' && variant > .76) {
      ctx.fillStyle = i % 2 ? palette.flower : palette.light
      ctx.beginPath()
      ctx.ellipse(lean, top, 1.65, .78, lean * .2, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

export class SlopeClutter {
  private readonly canvas = document.createElement('canvas')
  private readonly ctx: CanvasRenderingContext2D
  private readonly source: CanvasSource
  private readonly patches: Patch[]
  private key = ''
  private painted?: Season
  private patchesCanvas = document.createElement('canvas')

  constructor(ground: Container, private readonly width: number, private readonly height: number) {
    this.canvas.width = width * detailScale
    this.canvas.height = height * detailScale
    this.ctx = this.canvas.getContext('2d')!
    this.source = new CanvasSource({ resource: this.canvas, autoGenerateMipmaps: true })
    this.patches = makePatches(width, height)
    ground.addChild(new Sprite({ texture: new Texture({ source: this.source }), eventMode: 'none' })).scale.set(1 / detailScale)
  }

  update(state: GameState, season: Season, footprints: string) {
    const cabin = state.plots.cabin.stage
    const key = season + footprints
    if (key === this.key) return
    this.key = key
    const ctx = this.ctx
    if (season !== this.painted) {
      this.patchesCanvas.width = this.canvas.width
      this.patchesCanvas.height = this.canvas.height
      const cached = this.patchesCanvas.getContext('2d')!
      for (const patch of this.patches) paintPatch(cached, patch, season)
      this.painted = season
    }
    ctx.resetTransform()
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.drawImage(this.patchesCanvas,0,0)
    ctx.setTransform(detailScale, 0, 0, detailScale, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = '#000'
    const erase = (point: Point, rx: number, ry: number, offsetY = 0) => {
      ctx.beginPath()
      ctx.ellipse(point.x / mapSize * this.width, point.y / mapSize * this.height + offsetY, rx, ry, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    if (!state.fireRemoved) erase(fire, 25, 10)
    if (state.camp !== 'packed') erase(tent, 88, 32, -8)
    if (dwellingPhase(cabin)) erase(plots[0], cabin === 'fortress' ? 231 : 190, cabin === 'fortress' ? 76 : 65, -9)
    for (const plot of plots) if (plot.use === 'garden' && ['tilled','sown'].includes(state.plots[plot.id].stage)) erase(plot, 82, 34, -12)
    for (const id of buildingIds) {
      if (state.buildings[id]) erase(sitePosition(state, id), isYardProp(id) ? 39 : 107, id === 'bridge' ? 38 : 40, -7)
    }
    ctx.globalCompositeOperation = 'source-over'
    this.source.update()
    this.source.updateMipmaps()
  }
}

export class SlopeWater {
  private readonly root = new Container({ eventMode: 'none' })
  private readonly marks: { view: Graphics; x: number; y: number; dx: number; dy: number;
    phase: number; speed: number; opacity: number }[] = []

  constructor(ground: Container, private readonly width: number, private readonly height: number) {
    const random = generator(7193)
    for (let i = 0; i < 32; i++) {
      const y = 28 + random() * 66
      const { center, width } = channelAt(y)
      const x = center + (random() - .5) * width * 1.3
      if (x < 74.5 || x > 95 || (y > 77 && y < 81)) continue
      this.add(x, y, x > 90 && y < 58 ? .45 : -.55, .8, random(), .28 + random() * .28, .2 + random() * .2, false)
    }
    for (const rapid of rapids) {
      for (let i = 0; i < 7; i++) {
        this.add(rapid.x + (random() - .5) * 1.6, rapid.y + random() * .7, rapid.dx, rapid.dy,
          random(), .65 + random() * .55, .27 + random() * .17, true)
      }
    }
    ground.addChild(this.root)
  }

  private add(x: number, y: number, dx: number, dy: number, phase: number, speed: number, opacity: number, foam: boolean) {
    const view = new Graphics({ eventMode: 'none' })
    if (foam) {
      view.moveTo(0, 0).quadraticCurveTo(dx * 1.3, 2.5, dx * 1.9, 6.5)
        .stroke({ color: 0xf0fbff, alpha: .95, width: 1.4, cap: 'round' })
      view.ellipse(dx * 1.9, 7.4, 1.7, .65).fill({ color: 0xe6f8fc, alpha: .5 })
    } else {
      view.moveTo(-3.6, .8).quadraticCurveTo(0, -.9, 4.7, 0)
        .stroke({ color: 0xdaf7ff, width: 1.4, cap: 'round' })
    }
    this.root.addChild(view)
    this.marks.push({ view, x, y, dx, dy, phase, speed, opacity })
  }

  update(time: number, season: Season, rain = 0) {
    this.root.alpha = season === 'Зима' ? .64 : 1
    for (const { view, x, y, dx, dy, phase, speed, opacity } of this.marks) {
      const t = (time * speed + phase) % 1
      const across = Math.max(74, Math.min(96, x + dx * t))
      view.position.set(across * this.width / 100, (y + dy * t) * this.height / 100)
      view.scale.set(1 + rain * .72)
      view.alpha = Math.sin(t * Math.PI) ** 2 * opacity * (1 + rain * 1.25)
    }
  }
}
