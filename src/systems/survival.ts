import { seasonAt } from '../core/calendar'
import { writeChronicle } from '../core/chronicle'
import type { GameState } from '../core/state'
import { weatherAt } from '../core/weather'
import { goods, type Good } from '../entities/inventory'
import { buildingIds } from '../world/map'
import { livestockActions, livestockOffers } from './animals'
import { buildings, hasInterior, hasShelter } from './construction'

export const toolNames = ['Іржава сокира', 'Звичайна сокира', 'Заточена сокира', 'Кована гуцульська сокира'] as const
export const toolRates = [.75, 1, 1.22, 1.42] as const
export const repairableSites = ['cabin', ...buildingIds] as const
export type RepairSite = typeof repairableSites[number]
export const damageAt = (state: GameState, target: string) => state.survival.damage[target as RepairSite] ?? 0
export const perishables = { milk: 30, meat: 32, berries: 46, vegetables: 72, apples: 95, potato: 208 } as const satisfies Partial<Record<Good, number>>
export const perishableGoods = Object.keys(perishables) as (keyof typeof perishables)[]
export const storageProtection = (state: GameState) =>
  state.buildings.cellar === 2 && !damageAt(state, 'cellar') ? 3.2
    : state.buildings.komora && !damageAt(state, 'komora') ? 1.8 : 1
export const grazingStock = (state: GameState) => livestockActions.filter(id =>
  livestockOffers[id].site === 'stable' && state.livestock[id] !== undefined).length
export const hayPerDay = (state: GameState) => Math.ceil(grazingStock(state) / 2)

export function winterWarnings(state: GameState, reserve = false) {
  const warnings: string[] = []
  if (seasonAt(state.hours) !== 'Зима' && !reserve) return warnings
  const fuel = state.stock.wood * 8 + state.stock.brush * 3
  const heat = hasInterior(state.plots.cabin.stage) ? state.stoveHours : state.fireHours
  if (fuel + heat < 12) warnings.push('Бракує дров або хмизу на опалення')
  if (state.stock.hay < hayPerDay(state)) warnings.push('Бракує сіна для худоби')
  else if (state.survival.unfed && grazingStock(state)) warnings.push('Худоба голодна · дайте сіно в стозі')
  return warnings
}

function spoil(state: GameState, summer: boolean, winter: boolean, notify: (message: string) => void) {
  const spoiled = []
  const speed = (summer ? 1.8 : winter ? .55 : 1) / storageProtection(state)
  for (const item of perishableGoods) {
    const count = state.stock[item]
    const total = count ? (state.survival.spoilage[item] ?? 0) + count * speed / perishables[item] : 0
    const lost = Math.min(count, Math.floor(total))
    state.stock[item] -= lost
    state.survival.spoilage[item] = state.stock[item] ? total - lost : 0
    if (lost) spoiled.push(`${goods[item]} × ${lost}`)
  }
  if (spoiled.length) notify(`Зіпсувалися припаси · ${spoiled.join(', ')}.`)
}

function weatherDamage(state: GameState, hour: number, notify: (message: string) => void) {
  const day = Math.floor(state.hours / 24)
  if (hour !== 18 || day < 12) return
  const weather = weatherAt(state.hours)
  const event = (weather === 'wind' || weather === 'rain') && day % 9 === 4 ? 'Буревій'
    : weather === 'rain' && seasonAt(state.hours) === 'Літо' && day % 7 === 5 ? 'Град'
    : day % 29 === 16 && (state.stoveHours > 0 || state.survival.forgeHours > 0 || state.survival.smokeHours > 0) ? 'Пожежа' : undefined
  if (!event) return
  const candidates = repairableSites.filter(id => id === 'cabin' ? hasShelter(state.plots.cabin.stage) : state.buildings[id] > 0)
  const target = candidates[day % candidates.length]
  if (event === 'Град' && state.plots.garden.stage === 'sown') state.plots.garden.readyAt += 12
  if (!target) return
  const damage = Math.min(3, damageAt(state, target) + (event === 'Пожежа' ? 2 : 1))
  state.survival.damage[target] = damage
  if (event === 'Пожежа') {
    state.stoveHours = state.survival.forgeHours = state.survival.smokeHours = 0
  }
  const name = target === 'cabin' ? 'Головне житло' : buildings[target].name
  const message = `${event} ${event === 'Пожежа' ? 'пошкодила' : 'пошкодив'} споруду «${name}». Потрібен ремонт (${damage}).`
  writeChronicle(state, message)
  notify(message)
}

export function updateSurvival(state: GameState, hour: number, notify: (message: string) => void) {
  const season = seasonAt(state.hours)
  const winter = season === 'Зима'
  spoil(state, season === 'Літо', winter, notify)
  weatherDamage(state, hour, notify)
  if (!winter) {
    state.survival.unfed = false
    return
  }
  const indoors = hasInterior(state.plots.cabin.stage)
  const heat = indoors ? 'stoveHours' : 'fireHours'
  if (state[heat] < .05 && hour % 4 === 0) {
    const fuel = state.stock.wood > 0 ? 'wood' : state.stock.brush > 0 ? 'brush' : undefined
    if (fuel) {
      state.stock[fuel]--
      state[heat] = fuel === 'wood' ? (indoors ? 10 : 8) : (indoors ? 4 : 3)
      if (indoors) state[heat] += state.stoveLevel - 1
    }
  }
  if (hour === 6) {
    const hay = hayPerDay(state)
    state.survival.unfed = state.stock.hay < hay
    state.stock.hay = Math.max(0, state.stock.hay - hay)
    const warnings = winterWarnings(state)
    if (warnings.length) notify(warnings.join(' · '))
  }
}
