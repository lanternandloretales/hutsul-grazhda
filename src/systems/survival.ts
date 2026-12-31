import { seasonAt } from '../core/calendar'
import { writeChronicle } from '../core/chronicle'
import type { GameState } from '../core/state'
import { weatherAt } from '../core/weather'
import { type Good } from '../entities/inventory'
import { burnHours, reconcileMeals } from './hearth'
import { buildingIds, gardenIds } from '../world/map'
import { livestockActions, livestockOffers } from './animals'
import { buildings, hasInterior } from './construction'

export const toolNames = ['Іржава сокира', 'Звичайна сокира', 'Заточена сокира', 'Кована гуцульська сокира'] as const
export const toolRates = [.75, 1, 1.22, 1.42] as const
export const repairableSites = ['cabin', ...buildingIds] as const
export type RepairSite = typeof repairableSites[number]
export const damageAt = (state: GameState, target: string) => state.survival.damage[target as RepairSite] ?? 0
export const perishables = { eggs: 144, budz: 72, mushrooms: 60, kulesha: 36, banosh: 30, bread: 168, milk: 30, meat: 32, berries: 46, vegetables: 72, apples: 95, potato: 144 } as const satisfies Partial<Record<Good, number>>
export const perishableGoods = Object.keys(perishables) as (keyof typeof perishables)[]
export const storageProtection = (state: GameState) =>
  state.buildings.cellar === 2 && !damageAt(state, 'cellar') ? 3.2
    : state.buildings.komora && !damageAt(state, 'komora') ? 1.8 : 1
export const grazingStock = (state: GameState) => livestockActions.filter(id =>
  livestockOffers[id].site === 'stable' && state.livestock[id] !== undefined).length
export const hayPerDay = (state: GameState) => Math.ceil(grazingStock(state) / 2)

export function heatingHours(state: GameState) {
  return hasInterior(state.plots.cabin.stage)
    ? state.stoveHours + state.stock.wood * burnHours(state, true)
    : state.fireHours + state.stock.wood * burnHours(state, false)
}

export function winterWarnings(state: GameState, reserve = false) {
  const warnings: string[] = []
  if (seasonAt(state.hours) !== 'Зима' && !reserve) return warnings
  if (heatingHours(state) < 12) warnings.push('Бракує дерева на опалення')
  if (state.stock.hay < hayPerDay(state)) warnings.push('Бракує сіна для худоби')
  else if (state.survival.unfed && grazingStock(state)) warnings.push('Худоба голодна — дайте сіно в стозі')
  return warnings
}

function spoil(state: GameState, summer: boolean, winter: boolean) {
  const speed = (summer ? 1.8 : winter ? .55 : 1) / storageProtection(state)
  for (const item of perishableGoods) {
    const count = state.stock[item]
    const total = count ? (state.survival.spoilage[item] ?? 0) + count * speed / perishables[item] : 0
    const lost = Math.min(count, Math.floor(total))
    state.stock[item] -= lost
    state.survival.spoilage[item] = state.stock[item] ? total - lost : 0
    if (lost) state.survival.spoiled = (state.survival.spoiled ?? 0) + lost
  }
  reconcileMeals(state)
}

function weatherDamage(state: GameState, hour: number, notify: (message: string) => void) {
  const day = Math.floor(state.hours / 24)
  if (hour !== 18 || day < 12) return
  const weather = weatherAt(state.hours)
  if (weather === 'storm') return
  const event = (weather === 'wind' || weather === 'rain') && day % 9 === 4 ? 'Буревій'
    : weather === 'rain' && seasonAt(state.hours) === 'Літо' && day % 7 === 5 ? 'Град'
    : day % 29 === 16 && (state.stoveHours > 0 || state.survival.forgeHours > 0 || state.survival.smokeHours > 0) ? 'Пожежа' : undefined
  if (!event) return
  const candidates = repairableSites.filter(id => id === 'cabin' ? hasInterior(state.plots.cabin.stage) : state.buildings[id] > 0)
  const target = candidates[day % candidates.length]
  if (event === 'Град') for (const id of gardenIds) {
    const bed = state.plots[id]
    if (bed.stage === 'sown' && bed.readyAt > state.hours) bed.readyAt += 4
  }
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
  if (hour === 3 && state.buildings.komora && state.livestock.adoptCat === undefined && Math.floor(state.hours / 24) % 3 === 1) {
    const grain = (['corn','flour','seed'] as const).find(key => state.stock[key] > 1)
    if (grain) {
      state.stock[grain]--
      notify('Миші прогризли мішок у коморі. Біля дверей нявчить кіт. Може, прихистити його?')
    }
  }
  spoil(state, season === 'Літо', winter)
  if (hour === 19 && state.survival.spoiled) {
    notify('За добу зіпсовано припасів — ' + state.survival.spoiled + ' од.')
    delete state.survival.spoiled
  }
  weatherDamage(state, hour, notify)
  if (!winter) {
    state.survival.unfed = false
    delete state.survival.feedDue
    return
  }
  const indoors = hasInterior(state.plots.cabin.stage)
  const heat = indoors ? 'stoveHours' : 'fireHours'
  if (state[heat] <= 1 / 60 + 1e-8) {
    if (state.stock.wood > 0) {
      state.stock.wood--
      state[heat] = burnHours(state, indoors)
    }
  }
  // Experienced care gives a short grace period to replenish an empty manger.
  if (state.survival.feedDue && state.hours >= state.survival.feedDue) {
    delete state.survival.feedDue
    state.survival.unfed = state.stock.hay < hayPerDay(state)
    if (!state.survival.unfed) state.stock.hay -= hayPerDay(state)
  }
  if (hour === 6) {
    const hay = hayPerDay(state)
    if (state.stock.hay < hay && state.survival.care > 0) {
      state.survival.feedDue = state.hours + state.survival.care * 2
    } else {
      state.survival.unfed = state.stock.hay < hay
      if (!state.survival.unfed) state.stock.hay -= hay
    }
    const warnings = winterWarnings(state)
    if (warnings.length) notify(warnings.join(', '))
  }
}
