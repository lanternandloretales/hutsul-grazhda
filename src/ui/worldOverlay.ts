import { contracts, duties } from '../entities/dynasty'
import type { Scene } from '../render/scene'
import type { GameState } from '../core/state'
import { actions, resumable } from '../systems/actions'
import { buildingIds, gardenIds } from '../world/map'

export const visitors = { elder: 'Старий-наставник', merchant: 'Купець', guest: 'Петро Бойчук' }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

function progress(state: GameState, id: string) {
  const job = state.hero.queue.find(q => q.target === id && resumable(q.action)) ?? state.pausedWork.find(q => q.target === id)
  if (job?.target === id && resumable(job.action)) {
    const fraction = job.progress / actions[job.action].hours
    return job.progress ? `Робота — ${Math.floor(100 * fraction)}%` : 'Будівництво — 0%'
  }
  if (id.startsWith('garden') && state.plots[id].stage === 'sown' && state.hours >= state.plots[id].readyAt) return 'Урожай достиг'
  if (id === 'fire' && !state.fireRemoved && !state.fireHours) return 'Згасло'
}

export class WorldOverlay {
  private sizes = new WeakMap<Element, ResizeObserverSize>()
  private observer = new ResizeObserver(entries => {
    for (const entry of entries) this.sizes.set(entry.target, entry.borderBoxSize[0])
  })
  private header: HTMLElement
  private hero: HTMLElement
  private footer: HTMLElement
  private workers: HTMLElement[] = []
  private labels = new Map<string, HTMLElement>()
  private chips = new Map<string, HTMLElement>()

  constructor(root: HTMLElement, private panel: HTMLElement) {
    this.header = root.querySelector('.hud-top')!
    this.hero = root.querySelector('.hero-card')!
    this.footer = root.querySelector('.hud-bottom')!
    for (const node of [this.header, this.footer, panel]) this.observer.observe(node)
    // No worker portraits are shipped. Keep their own names attached to their work sites.
    for (const _ of Object.keys(contracts)) {
      const tag = document.createElement('span')
      tag.className = 'world-label stage-progress worker'
      tag.hidden = true
      this.observer.observe(tag)
      root.append(tag)
      this.workers.push(tag)
    }
    const bar = root.querySelector('[data-visitors]')!
    for (const [id, name] of Object.entries(visitors)) {
      const label = document.createElement('button')
      label.type = 'button'
      label.dataset.converse = id
      label.textContent = '💬 ' + name
      label.hidden = true
      label.className = 'wood'
      const chip = label.cloneNode(true) as HTMLElement
      bar.append(chip)
      this.chips.set(id, chip)
      label.classList.add('world-label')
      this.observer.observe(label)
      root.append(label)
      this.labels.set(id, label)
    }
    for (const id of ['fire', 'tent', 'cabin', ...gardenIds, ...buildingIds]) {
      const label = document.createElement('span')
      label.className = 'world-label stage-progress'
      label.dataset.progress = id
      label.hidden = true
      this.observer.observe(label)
      root.append(label)
      this.labels.set(id, label)
    }
  }

  update(scene: Scene, state: GameState, target?: string) {
    const { width, height } = scene.app.screen
    const compact = width <= 920 || height <= 520
    const top = this.header.getBoundingClientRect().bottom + 10
    const bottom = Math.min(height - 12, this.footer.getBoundingClientRect().top - 12)
    const occupied: { x:number; y:number; w:number; h:number }[] = []
    if (width <= 560) {
      const card = this.hero.getBoundingClientRect()
      if (card.width) occupied.push({ x:card.x,y:card.y,w:card.width,h:card.height })
    }
    const panel = this.panel
    if (target && !compact) {
      const bounds = scene.screenBounds(target)
      if (bounds) {
        const w = this.sizes.get(panel)?.inlineSize ?? 276
        const h = this.sizes.get(panel)?.blockSize ?? 280
        const hero = scene.screenBounds('hero')
        const right = Math.max(bounds.right, hero?.right ?? 0) + 12
        const left = Math.min(bounds.left, hero?.left ?? width) - w - 12
        const x = right + w <= width - 6 ? right : left >= 6 ? left :
          bounds.x < width / 2 ? width - w - 6 : 6
        const y = clamp((bounds.top + bounds.bottom - h) / 2, top + 44, bottom - h)
        occupied.push({x,y,w,h})
        move(panel, x, y)
      }
    }
    const place = (label: HTMLElement, x: number, y: number, text?: string) => {
      if (text && label.textContent !== text) label.textContent = text
      const size = this.sizes.get(label)
      const w = size?.inlineSize || 112, h = size?.blockSize || 32
      const left = clamp(x - w / 2, 4, width - w - 4)
      let above = y - h
      for (const r of occupied)
        if (left < r.x+r.w+3 && left+w+3 > r.x && above < r.y+r.h+3 && above+h+3 > r.y)
          above = r.y-h-4
      const hide = x < 0 || x > width || above < top || y > bottom
      if (label.hidden !== hide) label.hidden = hide
      if (hide) return
      move(label, left, above)
      occupied.push({ x:left, y:above, w, h })
    }
    this.workers.forEach((tag, i) => {
      const p = scene.workerPosition(state, i)
      if (!p) { if (!tag.hidden) tag.hidden = true; return }
      const {contract, hand} = state.dynasty.workers[i]
      place(tag,p.x,p.y+20,contracts[contract].name + (hand.job ? ' — ' + duties[hand.job.duty] : ''))
    })
    for (const [id, label] of this.labels) {
      const chip = this.chips.get(id)
      const stage = chip ? undefined : progress(state, id)
      const bounds = chip || stage ? scene.screenBounds(id) : undefined
      if (chip && chip.hidden !== !bounds) chip.hidden = !bounds
      if (!bounds) { if (!label.hidden) label.hidden = true; continue }
      place(label, bounds.x + (id === 'elder' ? -16 : id === 'guest' ? 70 : 0), bounds.top - 3, stage)
    }
  }
}

function move(node: HTMLElement, x: number, y: number) {
  const value = 'translate3d(' + Math.round(x) + 'px, ' + Math.round(y) + 'px, 0px)'
  if (node.style.transform !== value) node.style.transform = value
}
