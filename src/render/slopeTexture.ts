import { CanvasSource, Texture, TilingSprite, type Container } from 'pixi.js'
import type { Season } from '../core/calendar'
import { generator } from './terrain'

const tileSize = 512
const tileScale = 224 / tileSize
const highlight: Record<Season, number> = {
  Весна: 0xd9edb4, Літо: 0xe1e9ae, Осінь: 0xffd397, Зима: 0xe2f3ff,
}
const shadow: Record<Season, number> = {
  Весна: 0x83a76e, Літо: 0x849565, Осінь: 0xb78a63, Зима: 0x9db7dc,
}

function tileCanvas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = tileSize
  return canvas
}

function makeReliefTextures() {
  const random = generator(35849)
  const canvas = tileCanvas()
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, tileSize, tileSize)

  // Wrap the complete marks, including their antialiased edges.
  function wrap(x: number, y: number, mark: (x: number, y: number) => void) {
    const columns = x < 10 ? [x, x + tileSize] : x > tileSize - 10 ? [x, x - tileSize] : [x]
    const rows = y < 10 ? [y, y + tileSize] : y > tileSize - 10 ? [y, y - tileSize] : [y]
    for (const col of columns) for (const row of rows) mark(col, row)
  }

  for (let i = 0; i < 8500; i++) {
    const x = random() * tileSize
    const y = random() * tileSize
    const radius = .45 + random() ** 2 * 2.3
    const angle = random() * Math.PI
    const light = random()
    ctx.fillStyle = light < .49 ? '#494949' : light > .82 ? '#dedede' : '#a8a8a8'
    wrap(x, y, (a, b) => {
      ctx.beginPath()
      ctx.ellipse(a, b, radius, radius * .68, angle, 0, Math.PI * 2)
      ctx.fill()
    })
  }
  ctx.lineCap = 'round'
  for (let i = 0; i < 1600; i++) {
    const x = random() * tileSize
    const y = random() * tileSize
    const lean = random() * 8 - 4
    const length = 2 + random() * 6
    ctx.strokeStyle = i % 3 ? '#535353' : '#c7c7c7'
    ctx.lineWidth = .8 + random() * .8
    wrap(x, y, (a, b) => {
      ctx.beginPath()
      ctx.moveTo(a, b)
      ctx.quadraticCurveTo(a + lean * .2, b - length * .6, a + lean, b - length)
      ctx.stroke()
    })
  }

  // Mid-gray becomes transparent in both lobes so it leaves the painted color intact.
  const pixels = ctx.getImageData(0, 0, tileSize, tileSize).data
  return [-1, 1].map(sign => {
    const layer = tileCanvas()
    const output = layer.getContext('2d')!
    const image = output.createImageData(tileSize, tileSize)
    for (let i = 0; i < pixels.length; i += 4) {
      image.data[i] = image.data[i + 1] = image.data[i + 2] = sign > 0 ? 255 : 32
      image.data[i + 3] = Math.max(0, sign * (pixels[i] - 128)) * 2
    }
    output.putImageData(image, 0, 0)
    return new Texture({ source: new CanvasSource({ resource: layer, autoGenerateMipmaps: true, addressMode: 'repeat' }) })
  })
}

export class SlopeTexture {
  private readonly dark: TilingSprite
  private readonly light: TilingSprite

  constructor(ground: Container, width: number, height: number) {
    const [dark, light] = makeReliefTextures()
    const options = { width, height, eventMode: 'none' as const, alpha: .2 }
    this.dark = new TilingSprite({ ...options, texture: dark, blendMode: 'multiply' })
    this.light = new TilingSprite({ ...options, texture: light, blendMode: 'screen' })
    this.dark.tileScale.set(tileScale)
    this.light.tileScale.set(tileScale)
    ground.addChild(this.dark, this.light)
  }

  update(season: Season) {
    this.dark.tint = shadow[season]
    this.light.tint = highlight[season]
    this.light.alpha = season === 'Зима' ? .22 : .18
  }
}
