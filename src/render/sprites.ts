import { CanvasSource, Texture } from 'pixi.js'
import { spritePaths, type SpriteKey } from './assetPaths'
import { spriteLimit } from './limits'
import { scanAlpha, type AlphaBounds } from './geometry'

// Both the texture and its contact geometry live in the same SpriteKey cache.
export type SpriteTexture = Texture & { bounds: AlphaBounds; opaque: (x: number, y: number) => boolean }
function spriteTexture(canvas: HTMLCanvasElement, bounds: AlphaBounds, opaque: SpriteTexture['opaque']): SpriteTexture {
  const source = new CanvasSource({ resource: canvas, autoGenerateMipmaps: true })
  return Object.assign(new Texture({ source }), { bounds, opaque })
}

export const pairedSprites = (Object.keys(spritePaths) as SpriteKey[]).filter(key =>
  /^(stove_lvl|chest_lvl|fence_gate|gate_fence|loom_|drovitnia|haystack|garden_|apple_tree)/.test(key))

const maxParallelLoads = 2

export class SpriteLibrary {
  private readonly textures = new Map<SpriteKey, SpriteTexture>()
  private readonly requests = new Map<SpriteKey, Promise<Texture | undefined>>()
  private readonly images = new Map<SpriteKey, Promise<string | undefined>>()
  private readonly queue: { key: SpriteKey; priority: boolean; resolve: (texture: Texture | undefined) => void }[] = []
  private loading = 0
  private scheduled = false


  constructor() {
    window.addEventListener('online', () => {
      const pending = [...this.requests].filter(([key]) => !this.textures.has(key))
      void Promise.all(pending.map(async ([key, request]) => {
        if (!await request) {
          this.requests.delete(key)
          this.images.delete(key)
        }
      })).then(() => this.paint(document))
    })
  }

  get(key: SpriteKey, priority = false) {
    const texture = this.textures.get(key)
    if (!texture) void this.request(key, priority)
    return texture
  }

  preload(keys: readonly SpriteKey[], priority = true) {
    return Promise.all(keys.map(key => this.request(key, priority)))
  }

  show(element: HTMLImageElement, key: SpriteKey) {
    if (element.dataset.art === key && element.dataset.loadingArt === key && this.images.has(key)) return
    element.dataset.art = element.dataset.loadingArt = key
    void this.imageUrl(key).then(url => {
      if (url && element.dataset.art === key) element.src = url
    })
  }

  imageUrl(key: SpriteKey) {
    let image = this.images.get(key)
    if (!image) {
      image = this.request(key, true).then(texture => {
        const canvas = texture?.source.resource as HTMLCanvasElement | undefined
        if (!canvas) return
        return new Promise<string | undefined>(resolve => {
          canvas.toBlob(blob => resolve(blob ? URL.createObjectURL(blob) : undefined))
        })
      })
      this.images.set(key, image)
    }
    return image
  }

  paint(root: ParentNode) {
    for (const img of root.querySelectorAll<HTMLImageElement>('img[data-art]')) this.show(img, img.dataset.art as SpriteKey)
  }

  private request(key: SpriteKey, priority: boolean) {
    let request = this.requests.get(key)
    if (!request) {
      request = new Promise(resolve => { this.queue.push({ key, priority, resolve }) })
      this.requests.set(key, request)
      this.pump()
    } else if (priority) {
      const entry = this.queue.find(item => item.key === key)
      if (entry) entry.priority = true
    }
    return request
  }

  private pump() {
    if (this.scheduled || this.loading >= maxParallelLoads || !this.queue.length) return
    this.scheduled = true
    requestAnimationFrame(() => { this.scheduled = false; this.loadFrame() })
  }

  private loadFrame() {
    while (this.loading < maxParallelLoads && this.queue.length) {
      const next = Math.max(0, this.queue.findIndex(item => item.priority))
      const [{ key, resolve }] = this.queue.splice(next, 1)
      this.loading++
      void this.load(key).then(resolve).finally(() => {
        this.loading--
        this.pump()
      })
    }
  }

  private async load(key: SpriteKey) {
    const originalPath = `./assets/${spritePaths[key]}`
    const preferred = import.meta.env.VITE_PAGES_WEBP === 'true' ? originalPath.replace(/\.png$/, '.webp') : originalPath
    for (const path of new Set([preferred, originalPath])) {
      try {
        const response = await fetch(path)
        if (!response.ok) throw Error(String(response.status))
        const blob = await response.blob()
        const limit = spriteLimit(spritePaths[key])
        const options: ImageBitmapOptions = {}
        if (path.endsWith('.png')) {
          // Read the PNG IHDR before decoding so the raw bitmap never enters Pixi's cache.
          const header = new DataView(await blob.slice(0, 24).arrayBuffer())
          const width = header.getUint32(16), height = header.getUint32(20)
          if (Math.max(width, height) > limit) {
            if (width > height) options.resizeWidth = limit
            else options.resizeHeight = limit
            options.resizeQuality = 'high'
          }
        }
        const image = await createImageBitmap(blob, options)
        let sprite: SpriteTexture
        try { sprite = prepareSprite(image, limit) }
        finally { image.close() }
        this.textures.set(key, sprite)
        return sprite
      } catch (error) {
        if (path === originalPath && navigator.onLine) console.warn('Спрайт недоступний', path, error)
      }
    }
  }
}

function prepareSprite(source: ImageBitmap, maxSize: number): SpriteTexture {
  const frame = source
  const ratio = Math.min(1, maxSize / Math.max(frame.width, frame.height))
  const width = Math.max(1, Math.round(frame.width * ratio))
  const height = Math.max(1, Math.round(frame.height * ratio))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, frame.width, frame.height, 0, 0, width, height)
  const pixels = context.getImageData(0, 0, width, height)
  const { data } = pixels
  if (removeWhiteBorder(data, width, height)) context.putImageData(pixels, 0, 0)

  const { minX, maxX, minY, maxY } = scanAlpha(pixels)
  const left = Math.max(0, minX - 2)
  const top = Math.max(0, minY - 2)
  const right = Math.min(width - 1, maxX + 2)
  const bottom = Math.min(height - 1, maxY + 2)
  const cropped = document.createElement('canvas')
  cropped.width = right - left + 1
  cropped.height = bottom - top + 1
  cropped.getContext('2d')!.drawImage(canvas, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height)
  const mask = new Uint8Array(Math.ceil(width * height / 8))
  for (let i = 0; i < width * height; i++) if (data[i*4+3] > 40) mask[i >> 3] |= 1 << (i & 7)
  return spriteTexture(cropped, { minX: minX - left, maxX: maxX - left, minY: minY - top, maxY: maxY - top }, (x,y) => {
    const i = (Math.floor(y) + top) * width + Math.floor(x) + left
    return x >= 0 && x < cropped.width && y >= 0 && y < cropped.height && !!(mask[i >> 3] & (1 << (i & 7)))
  })
}

function removeWhiteBorder(data: Uint8ClampedArray, width: number, height: number) {
  let queue: Int32Array | undefined
  let length = 0
  function visit(pixel: number) {
    const i = pixel * 4
    if (!data[i + 3]) return
    const min = Math.min(data[i], data[i + 1], data[i + 2])
    const max = Math.max(data[i], data[i + 1], data[i + 2])
    if (min < 235 || max - min > 15) return
    data[i + 3] = 0
    queue ??= new Int32Array(width * height)
    queue[length++] = pixel
  }
  for (let x = 0; x < width; x++) {
    visit(x)
    visit((height - 1) * width + x)
  }
  for (let y = 1; y < height - 1; y++) {
    visit(y * width)
    visit(y * width + width - 1)
  }
  for (let head = 0; head < length; head++) {
    const pixel = queue![head]
    const x = pixel % width
    if (x > 0) visit(pixel - 1)
    if (x < width - 1) visit(pixel + 1)
    if (pixel >= width) visit(pixel - width)
    if (pixel < width * (height - 1)) visit(pixel + width)
  }
  return length > 0
}
