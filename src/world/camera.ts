import { home, mapSize, project, type Point } from './map'

const movementKeys = new Map([
  ['KeyW', { x: 0, y: -1 }], ['KeyS', { x: 0, y: 1 }],
  ['KeyA', { x: -1, y: 0 }], ['KeyD', { x: 1, y: 0 }],
])
const dragThreshold = 10
const tapDuration = 350

export class Camera {
  center: Point
  scale = 1
  private halfWidth = 0
  private halfHeight = 0
  private destination?: Point
  private zoom = 1
  private touches = new Map<number, Point>()
  private pinchDistance = 0
  private keys = new Set<string>()
  private pointer?: { id: number; start: Point; time: number; center: Point; moved: boolean }

  constructor(private canvas: HTMLCanvasElement, private toWorld = project, private image?: { width: number; height: number }) {
    this.center = toWorld(home)
    const zoomBy = (factor: number) => {
      this.zoom = Math.max(1, Math.min(2.5, this.zoom * factor))
      this.resize(canvas.clientWidth, canvas.clientHeight)
    }
    canvas.addEventListener('wheel', event => {
      event.preventDefault()
      zoomBy(Math.exp(-event.deltaY * .001))
    }, { passive: false })
    const span = () => {
      const [a, b] = this.touches.values()
      return Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))
    }
    canvas.addEventListener('pointerdown', event => {
      this.destination = undefined
      if (event.pointerType === 'touch') {
        this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (this.touches.size > 1) {
          this.pointer = undefined
          this.pinchDistance = span()
          canvas.classList.remove('panning')
          return
        }
      }
      if (this.pointer || event.button !== 0 || !event.isPrimary) return
      this.pointer = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, time: event.timeStamp,
        center: { ...this.center }, moved: false }
      canvas.setPointerCapture(event.pointerId)
    })
    const move = (event: PointerEvent) => {
      if (this.touches.has(event.pointerId)) {
        this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (this.touches.size === 2) {
          const distance = span()
          zoomBy(distance / this.pinchDistance)
          this.pinchDistance = distance
          return
        }
      }
      const pointer = this.pointer
      if (!pointer || pointer.id !== event.pointerId) return
      const x = event.clientX - pointer.start.x
      const y = event.clientY - pointer.start.y
      if (!pointer.moved && Math.hypot(x, y) < dragThreshold) return
      pointer.moved = true
      canvas.classList.add('panning')
      this.center = this.clamp({ x: pointer.center.x - x / this.scale, y: pointer.center.y - y / this.scale })
    }
    const cancel = (event: PointerEvent) => {
      this.touches.delete(event.pointerId)
      if (this.pointer?.id !== event.pointerId) return
      this.pointer = undefined
      canvas.classList.remove('panning')
    }
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', event => {
      if (this.pointer?.id === event.pointerId) move(event)
      cancel(event)
    })
    canvas.addEventListener('pointercancel', cancel)
    canvas.addEventListener('lostpointercapture', cancel)
    canvas.addEventListener('contextmenu', event => event.preventDefault())
    window.addEventListener('keydown', event => {
      if (!movementKeys.has(event.code) || event.altKey || event.ctrlKey || event.metaKey ||
        document.querySelector('dialog[open]') || (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable]'))) return
      this.keys.add(event.code)
      event.preventDefault()
    })
    window.addEventListener('keyup', event => this.keys.delete(event.code))
    window.addEventListener('blur', () => this.keys.clear())
  }

  isTap(event: unknown) {
    const pointer = this.pointer
    return event instanceof PointerEvent && pointer?.id === event.pointerId && !pointer.moved &&
      event.timeStamp - pointer.time < tapDuration &&
      Math.hypot(event.clientX - pointer.start.x, event.clientY - pointer.start.y) < dragThreshold
  }

  resize(width: number, height: number) {
    if (!this.image || width <= 0 || height <= 0) return
    const coverScale = Math.max(width / this.image.width, height / this.image.height)
    this.scale = (width / height > 1.9 ? coverScale : coverScale * 1.12) * this.zoom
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
      this.destination = undefined
      const stride = seconds * 480 / this.scale / magnitude
      this.center = this.clamp({ x: this.center.x + x * stride, y: this.center.y + y * stride })
    } else if (this.destination) {
      const goal = this.clamp(this.destination)
      const amount = 1 - Math.exp(-seconds * 10)
      this.center.x += (goal.x - this.center.x) * amount
      this.center.y += (goal.y - this.center.y) * amount
      if (Math.hypot(goal.x - this.center.x, goal.y - this.center.y) < .5) this.destination = undefined
    }
  }

  glideTo({ x, y }: Point) { this.destination = { x, y } }
  focus(point: Point) {
    this.destination = undefined
    this.center = this.clamp(this.toWorld(point))
  }

  reset(point: Point) {
    this.keys.clear()
    this.touches.clear()
    this.zoom = 1
    this.pointer = undefined
    this.canvas.classList.remove('panning')
    this.focus(point)
  }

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
