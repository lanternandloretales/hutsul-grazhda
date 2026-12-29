import type { GameState } from '../core/state'
import type { Supplies } from '../entities/inventory'
import { hasInterior } from './construction'

export const stoveNames = ['Кам’янка', 'Побілена піч', 'Піч із пояском кахлів', 'Піч із косівськими кахлями'] as const
export const stoveUpgrades = ['stoveWhitewash', 'stoveTileBand', 'stoveFullTile'] as const

export const houseActions = {
  stoveWhitewash: { name: 'Побілити піч', hours: 2, price: 6, cost: { water: 1 } },
  stoveTileBand: { name: 'Обкласти піч пояском кахлів', hours: 3, price: 12, cost: { water: 1, tiles: 2 } },
  stoveFullTile: { name: 'Обкласти піч косівськими кахлями', hours: 4, price: 24, cost: { water: 2, tiles: 4 } },
  lightStove: { name: 'Розпалити піч', hours: .25 },
  bake: { name: 'Спекти домашній хліб', hours: 1, cost: { flour: 2, water: 1 } },
  spin: { name: 'Напрясти вовни для ткання', hours: 1, cost: { wool: 1 } },
  weave: { name: 'Виткати ліжник', hours: 2, cost: { yarn: 2, linen: 1 } },
} as const

export interface Furnishings {
  table: 0 | 1 | 2; bed: 1 | 2; chest: 0 | 1 | 2; mysnyk: 0 | 1 | 2
  wheel: 0 | 1; zherdka: 0 | 1; loom: 0 | 1; pokut: 0 | 1; rug: 0 | 1
  gear: 0 | 1; cradle: 0 | 1; loomDeployed: boolean
}
export function emptyFurnishings(): Furnishings {
  return {
    table: 0, bed: 1, chest: 0, mysnyk: 0, wheel: 0, zherdka: 0,
    loom: 0, pokut: 0, rug: 0, gear: 0, cradle: 0, loomDeployed: false,
  }
}

interface FurnishingPlan {
  name: string
  hours: number
  cost: Supplies
  price: number
  piece: Exclude<keyof Furnishings, 'loomDeployed'>
  level: 1 | 2
}
const plan = (piece: FurnishingPlan['piece'], level: FurnishingPlan['level'], name: string, hours: number,
  cost: Supplies = {}, price = 0): FurnishingPlan => ({ piece, level, name, hours, cost, price })

export const furnishingPlans = {
  craftTable: plan('table', 1, 'Сколотити стіл', 2, { logs: 2 }),
  upgradeTable: plan('table', 2, 'Змайструвати різьблений стіл', 3, { logs: 2, nails: 1 }),
  upgradeBed: plan('bed', 2, 'Змайструвати різьблене ліжко', 3, { logs: 2, linen: 1 }),
  craftChest: plan('chest', 1, 'Змайструвати скриню', 2, { logs: 2, nails: 1 }),
  upgradeChest: plan('chest', 2, 'Оздобити скриню', 3, { logs: 1, nails: 1 }, 4),
  craftMysnyk: plan('mysnyk', 1, 'Змайструвати мисник', 1.5, { logs: 1 }),
  upgradeMysnyk: plan('mysnyk', 2, 'Оздобити мисник', 2, { logs: 1 }, 3),
  craftWheel: plan('wheel', 1, 'Змайструвати прядку', 2, { logs: 1, tools: 1 }),
  craftZherdka: plan('zherdka', 1, 'Підвісити жердку для одягу', 1, { logs: 1, wood: 1 }),
  craftLoom: plan('loom', 1, 'Змайструвати ткацький верстат', 4, { logs: 3, nails: 2 }),
  buyPokut: plan('pokut', 1, 'Придбати образи для покуті', .5, {}, 9),
  buyRug: plan('rug', 1, 'Придбати килим', .5, {}, 12),
  weaveRug: plan('rug', 1, 'Виткати килим', 3, { yarn: 3, linen: 1 }),
  buyGear: plan('gear', 1, 'Придбати бартку та спорядження', .5, {}, 8),
  craftCradle: plan('cradle', 1, 'Змайструвати колиску', 2, { logs: 1, linen: 1 }),
} as const

type FurnishingAction = keyof typeof furnishingPlans
export function isFurnishingAction(action: string): action is FurnishingAction {
  return Object.hasOwn(furnishingPlans, action)
}

export function furnishingActions(state: GameState): FurnishingAction[] {
  if (!hasInterior(state.plots.cabin.stage)) return []
  return (Object.keys(furnishingPlans) as FurnishingAction[]).filter(action => {
    const { piece, level } = furnishingPlans[action]
    return state.furnishings[piece] === level - 1 && !(piece === 'loom' && roomLevel(state) !== 2)
      && !(piece === 'cradle' && !state.family.spouse) && !(piece === 'gear' && hasGear(state))
      && !(action === 'weaveRug' && !loomReady(state))
  })
}

export function finishFurnishing(state: GameState, action: FurnishingAction) {
  const { piece, level } = furnishingPlans[action]
  Object.assign(state.furnishings, { [piece]: level })
}

export const interiorTargets = {
  stove: 'Піч', table: 'Стіл', chest: 'Скриня з одягом', wheel: 'Прядка', loom: 'Ткацький верстат', bed: 'Ліжко',
} as const
export type InteriorTarget = keyof typeof interiorTargets

export function isInteriorTarget(id: string): id is InteriorTarget {
  return Object.hasOwn(interiorTargets, id)
}

export function roomLevel(state: GameState) {
  return state.houseLevel
}

export function toggleLoom(state: GameState) {
  if (roomLevel(state) !== 2 || !state.furnishings.loom || activeWeaving(state) ||
    state.hero.queue.some(job => job.action === 'weave' || job.action === 'weaveRug')) return false
  state.furnishings.loomDeployed = !state.furnishings.loomDeployed
  return true
}

export function loomReady(state: GameState) {
  return roomLevel(state) === 2 && !!state.furnishings.loom && state.furnishings.loomDeployed
}

export function interiorTargetAvailable(state: GameState, target: InteriorTarget) {
  return hasInterior(state.plots.cabin.stage) && (target === 'stove' ||
    (target === 'loom' ? loomReady(state) : state.furnishings[target] > 0))
}

export function hasGear(state: GameState) {
  return state.furnishings.gear > 0 || state.stock.tools > 0
}

export function showCradle(state: GameState) {
  const child = state.family.children.at(-1)
  return state.furnishings.cradle > 0 && (!child || state.dynasty.children.at(-1)?.generation !== state.dynasty.generation ||
    state.hours < child.bornAt + 365 * 24)
}

export function activeWeaving(state: GameState) {
  const job = state.hero.queue[0]
  return ((job?.action === 'weave' || job?.action === 'weaveRug') && job.progress > 0) ||
    state.dynasty.spouse.job?.action === 'weave' ||
    state.dynasty.children.some(child => child.hand.job?.action === 'weave') ||
    state.dynasty.workers.some(worker => worker.hand.job?.action === 'weave')
}
