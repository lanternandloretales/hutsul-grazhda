import type { GameState } from '../core/state'

export const stoveNames = ['Кам’янка', 'Побілена піч', 'Піч із пояском кахлів', 'Піч із косівськими кахлями'] as const
export const stoveUpgrades = ['stoveWhitewash', 'stoveTileBand', 'stoveFullTile'] as const

export const houseActions = {
  stoveWhitewash: { name: 'Побілити піч', hours: 2, cost: { stone: 3 } },
  stoveTileBand: { name: 'Обкласти піч пояском кахлів', hours: 3, cost: { stone: 4, tools: 1 } },
  stoveFullTile: { name: 'Обкласти піч косівськими кахлями', hours: 4, cost: { stone: 6, tools: 1 } },
  lightStove: { name: 'Розпалити піч', hours: .25 },
  bake: { name: 'Приготувати хліб і банош', hours: 1, cost: { flour: 2, water: 1 } },
  spin: { name: 'Напрясти вовни для ткання', hours: 1, cost: { wool: 1 } },
  weave: { name: 'Виткати ліжник', hours: 2, cost: { yarn: 2, linen: 1 } },
} as const

export const interiorTargets = {
  stove: 'Піч', table: 'Стіл', chest: 'Скриня з одягом', wheel: 'Прядка', loom: 'Ткацький верстат', bed: 'Ліжко',
} as const
export type InteriorTarget = keyof typeof interiorTargets

export function isInteriorTarget(id: string): id is InteriorTarget {
  return Object.hasOwn(interiorTargets, id)
}

export function roomLevel(state: GameState) {
  return state.plots.cabin.stage === 'fortress' ? 2 : 1
}

export function activeWeaving(state: GameState) {
  const job = state.hero.queue[0]
  return job?.action === 'weave' && job.progress > 0
}
