import { contracts, duties } from '../entities/dynasty'
import type { Scene } from '../render/scene'
import type { GameState } from '../core/state'
import { actions, resumable } from '../systems/actions'
import { buildings } from '../systems/construction'
import { buildingIds } from '../world/map'

export const visitors = { elder: 'Старий-наставник', merchant: 'Купець', guest: 'Петро Бойчук' }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
const cabinStages = ['hutSite', 'hutFooting', 'foundation', 'walls', 'rafters']

function progress(state: GameState, id: string) {
  const job = state.hero.queue.find(q => q.target === id && resumable(q.action)) ?? state.pausedWork.find(q => q.target === id)
  if (job?.target === id && resumable(job.action)) {
    const fraction = job.progress / actions[job.action].hours
    return job.progress ? `Робота · ${Math.floor(100 * fraction)}%` : 'Будівництво · 0%'
  }
  if (id === 'garden' && state.plots.garden.stage === 'sown' && state.hours >= state.plots.garden.readyAt) return 'Урожай достиг'
  if (id === 'fire' && !state.fireRemoved && !state.fireHours) return 'Згасло'
  if (id === 'tent' && state.camp === 'kurenFrame') return 'Курінь · 1/2'
  if (id === 'cabin') {
    const stage = state.plots.cabin.stage
    const index = cabinStages.indexOf(stage)
    if (index >= 0) return `Колиба · ${index + 1}/6`
    return
  }
  if (!Object.hasOwn(buildings, id)) return
  const site = id as keyof typeof buildings
  const level = state.buildings[site]
  const count = buildings[site].phases.length
  if (level && level < count) return `Етап · ${level}/${count}`
}

export class WorldOverlay {
  private header: HTMLElement
  private footer: HTMLElement
  private workers: HTMLElement[] = []
  private labels = new Map<string, HTMLElement>()
  private chips = new Map<string, HTMLElement>()

  constructor(root: HTMLElement, private panel: HTMLElement) {
    this.header = root.querySelector('.hud-top')!
    this.footer = root.querySelector('.hud-bottom')!
    // No worker portraits are shipped. Keep their own names attached to their work sites.
    for (const _ of Object.keys(contracts)) {
      const tag = document.createElement('span')
      tag.className = 'world-label stage-progress worker'
      tag.hidden = true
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
      root.append(label)
      this.labels.set(id, label)
    }
    for (const id of ['fire', 'tent', 'cabin', 'garden', ...buildingIds]) {
      const label = document.createElement('span')
      label.className = 'world-label stage-progress'
      label.dataset.progress = id
      label.hidden = true
      root.append(label)
      this.labels.set(id, label)
    }
  }

  update(scene: Scene, state: GameState, target?: string) {
    const width = scene.app.screen.width
    const top = this.header.offsetTop + this.header.offsetHeight + 5
    const bottom = this.footer.getBoundingClientRect().top - 5
    this.workers.forEach((tag, i) => {
      const p = scene.workerPosition(state, i)
      tag.hidden = !p || p.y < top || p.y > bottom - 23 || p.x < 0 || p.x > width
      if (!p || tag.hidden) return
      const {contract, hand} = state.dynasty.workers[i]
      const title = contracts[contract].name + (hand.job ? ' · ' + duties[hand.job.duty] : '')
      if (tag.textContent !== title) tag.textContent = title
      const half = tag.offsetWidth / 2
      tag.style.transform = 'translate(' + Math.round(clamp(p.x,half,width-half)-half) + 'px,' + Math.round(p.y) + 'px)'
    })
    let labelHeight = 0
    let previousVisitorRight = 0
    let previousVisitorY = -Infinity
    for (const [id, label] of this.labels) {
      const chip = this.chips.get(id)
      const stage = chip ? undefined : progress(state, id)
      const bounds = chip || stage ? scene.screenBounds(id) : undefined
      if (chip && chip.hidden !== !bounds) chip.hidden = !bounds
      const hide = !bounds || bounds.x < 0 || bounds.x > width || bounds.top < top || bounds.top > bottom
      if (label.hidden !== hide) label.hidden = hide
      if (label.hidden || !bounds) continue
      if (stage && label.textContent !== stage) label.textContent = stage
      const half = label.offsetWidth / 2
      let x = bounds.x
      let y = bounds.top - 3
      if (chip) {
        // Leave the hero and fire tappable even when all three visitors are present.
        if (id === 'elder') x -= 16
        if (id === 'merchant' && width <= 900) y -= 18
        if (id === 'guest') x += half + (width <= 900 ? 74 : 20)
        if (y - previousVisitorY < 47) x = Math.max(x, previousVisitorRight + 4 + half)
        if (x + half > width - 4 && previousVisitorRight > width - 2 * half - 8) y = previousVisitorY - 48
        previousVisitorRight = x + half
        previousVisitorY = y
      }
      if (y - label.offsetHeight < top) { label.hidden = true; continue }
      if (target === id) labelHeight = label.offsetHeight + bounds.top - y
      x = clamp(x, half + 4, width - half - 4)
      label.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`
    }
    if (!target) return
    const bounds = scene.screenBounds(target)
    if (!bounds) return
    const panel = this.panel
    const gap = 10
    const w = panel.offsetWidth
    const right = bounds.right + gap, left = bounds.left - gap - w
    const fitsBeside = right + w <= width - 5 || left >= 5
    const above = bounds.top - top - labelHeight - gap
    const below = bottom - bounds.bottom - gap
    const available = fitsBeside ? bottom - top : Math.max(120, above, below)
    panel.style.maxHeight = Math.max(44, Math.min(bottom - top, available)) + 'px'
    const h = panel.offsetHeight
    let x = bounds.x - w / 2
    let y = bounds.top - labelHeight - gap - h
    if (y < top) {
      if (fitsBeside) {
        x = right + w <= width - 5 ? right : left
        y = (bounds.top + bounds.bottom - h) / 2
      } else y = bounds.bottom + gap
    }
    panel.style.transform = `translate(${Math.round(clamp(x, 5, width - w - 5))}px,${Math.round(clamp(y, top, bottom - h))}px)`
  }
}
