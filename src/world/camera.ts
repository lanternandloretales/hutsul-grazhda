import { home, mapSize, project, unproject, type Point } from './map'

const movementKeys = new Map([
  ['KeyW', { x: 0, y: -1 }], ['KeyS', { x: 0, y: 1 }],
  ['KeyA', { x: -1, y: 0 }], ['KeyD', { x: 1, y: 0 }],
])
const dragThreshold = 9
const tapDuration = 350

export class Camera {
  center: Point
  scale = 1
  private framing = false
  private viewport = {width:0,height:0}
  private halfWidth = 0
  private halfHeight = 0
  private destination?: Point
  private zoom = 1
  private targetZoom = 1
  private anchor = { x: 0, y: 0 }
  private contacts = new Map<number, Point>()
  private candidate?: { time: number }
  private keys = new Set<string>()
  indoors = false
  private room = { zoom: 1, goal: 1, x: 0, y: 0, anchorX: 0, anchorY: 0 }

  // InteriorView first fits the shell into the free viewport. Keep yard and room transforms independent.
  positionRoom(root: { x: number; y: number; scale: { x: number; set(n: number): void } }, dt: number, sheet: boolean) {
    const r = this.room
    const old = r.zoom
    r.zoom += (r.goal - old) * (1 - Math.exp(-19 * dt))
    const scale = root.scale.x
    const cx = root.x + 410 * scale, cy = root.y + 236 * scale
    const clamp = (n: number, span: number) => Math.min(span, Math.max(-span,n))
    r.x = clamp(r.anchorX + (r.x - r.anchorX) * r.zoom / old, 275 * scale * (r.zoom - .8))
    r.y = clamp(r.anchorY + (r.y - r.anchorY) * r.zoom / old, 211 * scale * (r.zoom - .8))
    if (sheet) return
    root.x = cx + r.x - 410 * scale * r.zoom
    root.y = cy + r.y - 236 * scale * r.zoom
    root.scale.set(scale * r.zoom)
  }
  get mapCenter(): Point {
    return this.image
      ? { x: this.center.x * mapSize / this.image.width, y: this.center.y * mapSize / this.image.height }
      : unproject(this.center)
  }
  onPan?: () => void
  onTap?: (point: Point) => void

  constructor(private canvas: HTMLCanvasElement, private toWorld = project, private image?: { width: number; height: number }) {
    this.center = toWorld(home)
    const zoomBy = (factor: number, x: number, y: number) => {
      const rect = canvas.getBoundingClientRect()
      this.destination = undefined
      this.anchor.x = x - rect.left - rect.width / 2
      this.anchor.y = y - rect.top - rect.height / 2
      if (this.indoors) {
        this.onPan?.()
        this.room.anchorX = this.anchor.x
        this.room.anchorY = this.anchor.y
        this.room.goal = Math.max(.85, Math.min(2.25, this.room.goal * factor))
        return
      }
      this.targetZoom = Math.max(1, Math.min(2.5, this.targetZoom * factor))
    }
    canvas.addEventListener('wheel', event => {
      event.preventDefault()
      if (this.contacts.size) this.candidate = undefined
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1
      zoomBy(Math.exp(-event.deltaY * unit * .0015), event.clientX, event.clientY)
    }, { passive: false })
    // WebKit can send the compatibility click to the sheet that just opened
    // underneath the finger. The canvas already handles the tap on pointerup.
    canvas.addEventListener('touchend', event => { if (event.cancelable) event.preventDefault() }, { passive: false })
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      this.destination = undefined
      this.targetZoom = this.zoom
      const start = { x: event.clientX, y: event.clientY }
      this.contacts.set(event.pointerId, start)
      // Only a fresh single contact can arm a tap. Lifting a pinch finger never rearms it.
      this.candidate = this.contacts.size === 1 && event.isPrimary ? { time: event.timeStamp } : undefined
      canvas.setPointerCapture(event.pointerId)
    })
    const move = (event: PointerEvent) => {
      const previous = this.contacts.get(event.pointerId)
      if (!previous) return
      const { clientX: x, clientY: y } = event
      let dx = x - previous.x, dy = y - previous.y
      if (this.candidate && Math.hypot(dx, dy) < dragThreshold) return
      if (this.candidate || this.contacts.size > 1) this.onPan?.()
      this.candidate = undefined
      if (this.contacts.size === 2) {
        for (const other of this.contacts.values()) {
          if (other === previous) continue
          const span = Math.max(1, Math.hypot(previous.x - other.x, previous.y - other.y))
          zoomBy(Math.max(1, Math.hypot(x - other.x, y - other.y)) / span, (x + other.x) / 2, (y + other.y) / 2)
          dx /= 2
          dy /= 2
        }
      }
      previous.x = x
      previous.y = y
      if (this.contacts.size > 2) return
      if (this.indoors) { this.room.x += dx; this.room.y += dy; return }
      canvas.classList.add('panning')
      this.center = this.clamp({ x: this.center.x - dx / this.scale, y: this.center.y - dy / this.scale })
    }
    const cancel = (event: PointerEvent) => {
      if (!this.contacts.delete(event.pointerId)) return
      this.candidate = undefined
      if (!this.contacts.size) canvas.classList.remove('panning')
    }
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', event => {
      if (!this.contacts.has(event.pointerId)) return
      move(event)
      const tap = this.candidate && event.timeStamp - this.candidate.time < tapDuration && event.button === 0
      cancel(event)
      if (tap) {
        const rect = canvas.getBoundingClientRect()
        const x = event.clientX - rect.left, y = event.clientY - rect.top
        if (x >= 0 && x < rect.width && y >= 0 && y < rect.height) this.onTap?.({ x, y })
      }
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
    window.addEventListener('blur', () => this.cancelGesture())
  }

  cancelGesture() {
    this.keys.clear()
    this.contacts.clear()
    this.candidate = undefined
    this.targetZoom = this.zoom
    this.canvas.classList.remove('panning')
  }

  resize(width: number, height: number) {
    if (!this.image || width <= 0 || height <= 0) return
    this.viewport.width = width
    this.viewport.height = height
    const coverScale = Math.max(width / this.image.width, height / this.image.height)
    this.scale = (width / height > 1.9 ? coverScale : coverScale * 1.12) * this.zoom
    this.halfWidth = width / this.scale / 2
    this.halfHeight = height / this.scale / 2
    if (!this.framing) this.center = this.clamp(this.center)
    this.framing = false
  }

  update(seconds: number) {
    if (this.indoors) return
    if (this.zoom !== this.targetZoom) {
      const old = this.scale
      const center = this.center
      this.zoom += (this.targetZoom - this.zoom) * (1 - Math.exp(-seconds * 19))
      if (Math.abs(this.targetZoom - this.zoom) < .0001) this.zoom = this.targetZoom
      this.resize(this.viewport.width, this.viewport.height)
      const delta = 1 / old - 1 / this.scale
      this.center = this.clamp({ x: center.x + this.anchor.x * delta, y: center.y + this.anchor.y * delta })
    }
    let x = 0
    let y = 0
    for (const key of this.keys) {
      const direction = movementKeys.get(key)!
      x += direction.x
      y += direction.y
    }
    const magnitude = Math.hypot(x, y)
    if (magnitude && !document.querySelector('dialog[open], input:focus, textarea:focus, select:focus, [contenteditable]:focus')) {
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

  // Fit both actors to the portion left by the sheet. Pan within the map
  // whenever possible, allowing the covered edge to extend beyond it.
  frame(width: number, height: number, dt: number, left: number, right: number, top: number, bottom: number) {
    this.framing = true
    const landscape = width > height
    const w = width - (landscape ? Math.min(258, width * .36) + 8 : 0)
    const h = landscape ? height : height * .68 - 8
    const fit = Math.min(this.scale, (w - 24) / (right - left), (h - 76) / (bottom - top))
    const scale = this.scale = Math.max(.05, fit)
    const axis = (a:number,b:number,start:number,end:number,span:number,limit:number) => {
      const ideal = (a + b) / 2 + (span - start - end) / (2 * scale)
      const bounded = Math.max(span / 2 / scale, Math.min(limit - span/2 / scale, ideal))
      return Math.max(b - (end - span/2) / scale, Math.min(a + (span/2 - start) / scale, bounded))
    }
    const x = axis(left,right,10,w-10,width,this.image?.width ?? Infinity)
    const y = axis(top,bottom,54,h-10,height,this.image?.height ?? Infinity)
    const amount = 1 - Math.exp(-dt * 14)
    this.center.x += (x - this.center.x) * amount
    this.center.y += (y - this.center.y) * amount
  }

  glideTo({ x, y }: Point) { this.targetZoom = this.zoom; this.destination = { x, y } }
  focus(point: Point) {
    this.targetZoom = this.zoom
    this.destination = undefined
    this.center = this.clamp(this.toWorld(point))
  }

  reset(point: Point) {
    this.cancelGesture()
    this.room.zoom = this.room.goal = 1
    this.room.x = this.room.y = 0
    this.zoom = 1
    this.resize(this.canvas.clientWidth, this.canvas.clientHeight)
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
