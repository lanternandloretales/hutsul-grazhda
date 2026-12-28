import { home, mapSize, project, type Point } from './map'

const movementKeys = new Map([
  ['KeyW', { x: 0, y: -1 }], ['KeyS', { x: 0, y: 1 }],
  ['KeyA', { x: -1, y: 0 }], ['KeyD', { x: 1, y: 0 }],
])
const dragThreshold = 8

export class Camera {
  center: Point
  scale = 1
  private halfWidth = 0
  private halfHeight = 0
  private keys = new Set<string>()

  constructor(canvas: HTMLCanvasElement, tap: (point: Point) => void,
    private toWorld = project, private image?: { width: number; height: number }) {
    this.center = toWorld(home)
    let pointer: { id: number; start: Point; center: Point; moved: boolean } | undefined
    canvas.addEventListener('pointerdown', event => {
      if (pointer || event.button !== 0 || !event.isPrimary) return
      pointer = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, center: { ...this.center }, moved: false }
      canvas.setPointerCapture(event.pointerId)
    })
    const move = (event: PointerEvent) => {
      if (!pointer || pointer.id !== event.pointerId) return
      const x = event.clientX - pointer.start.x
      const y = event.clientY - pointer.start.y
      if (!pointer.moved && Math.hypot(x, y) < dragThreshold) return
      pointer.moved = true
      canvas.classList.add('panning')
      this.center = this.clamp({ x: pointer.center.x - x / this.scale, y: pointer.center.y - y / this.scale })
    }
    const cancel = (event: PointerEvent) => {
      if (pointer?.id !== event.pointerId) return
      pointer = undefined
      canvas.classList.remove('panning')
    }
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', event => {
      if (pointer?.id !== event.pointerId) return
      move(event)
      if (!pointer.moved) {
        const bounds = canvas.getBoundingClientRect()
        tap({ x: event.clientX - bounds.left, y: event.clientY - bounds.top })
      }
      cancel(event)
    })
    canvas.addEventListener('pointercancel', cancel)
    canvas.addEventListener('lostpointercapture', cancel)
    canvas.addEventListener('contextmenu', event => event.preventDefault())
    window.addEventListener('keydown', event => {
      if (!movementKeys.has(event.code) || event.altKey || event.ctrlKey || event.metaKey ||
        document.querySelector('dialog[open]') || (event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable]'))) return
      this.keys.add(event.code)
      event.preventDefault()
    })
    window.addEventListener('keyup', event => this.keys.delete(event.code))
    window.addEventListener('blur', () => this.keys.clear())
  }

  resize(width: number, height: number) {
    if (!this.image || width <= 0 || height <= 0) return
    const coverScale = Math.max(width / this.image.width, height / this.image.height)
    this.scale = width / height > 1.9 ? coverScale : coverScale * 1.12
    this.halfWidth = width / this.scale / 2
    this.halfHeight = height / this.scale / 2
    this.center = this.clamp(this.center)
  }

  update(seconds: number) {
    let x = 0
    let y = 0
    for (const key of this.keys) {
      const direction = movementKeys.get(key)!
      x += direction.x
      y += direction.y
    }
    const magnitude = Math.hypot(x, y)
    if (magnitude && !document.querySelector('dialog[open]')) {
      const stride = seconds * 480 / this.scale / magnitude
      this.center = this.clamp({ x: this.center.x + x * stride, y: this.center.y + y * stride })
    }
  }

  focus(point: Point) { this.center = this.clamp(this.toWorld(point)) }

  private clamp(point: Point): Point {
    if (this.image) return {
      x: Math.max(this.halfWidth, Math.min(this.image.width - this.halfWidth, point.x)),
      y: Math.max(this.halfHeight, Math.min(this.image.height - this.halfHeight, point.y)),
    }
    return {
      x: Math.max(project({ x: 0, y: mapSize }).x, Math.min(project({ x: mapSize, y: 0 }).x, point.x)),
      y: Math.max(0, Math.min(project({ x: mapSize, y: mapSize }).y, point.y)),
    }
  }
}
