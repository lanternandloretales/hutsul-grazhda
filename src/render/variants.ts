import { holidayAt, seasonAt } from '../core/calendar'
import type { GameState } from '../core/state'
import { construction } from '../systems/construction'
import { stoveUpgrades } from '../systems/interior'
import type { SpriteKey } from './assetPaths'

type View = 'full' | 'portrait'
const heavyWork = new Set<string>([
  'chop', 'uproot', 'clear', 'split', 'till', 'sow', 'harvest', 'gatherHay', 'plantApple', ...stoveUpgrades,
])

export function isFestive(state: GameState, eventOpen = false) {
  return eventOpen || state.family.celebrationUntil > state.hours || !!holidayAt(state.hours)
}

export function heroAsset(state: GameState, view: View, eventOpen = false): SpriteKey {
  const job = state.hero.queue[0]
  const mode = isFestive(state, eventOpen) ? 'festive'
    : seasonAt(state.hours) === 'Зима' ? 'winter'
    : job && job.progress > 0 && (heavyWork.has(job.action) || Object.hasOwn(construction, job.action))
      ? 'work' : 'daily'
  return `hero_${mode}_${view}`
}

export function spouseAsset(state: GameState, view: View, eventOpen = false): SpriteKey {
  const mode = isFestive(state, eventOpen) ? 'festive' : seasonAt(state.hours) === 'Зима' ? 'winter' : 'daily'
  return `bride_${state.family.spouseType ?? 'carpathian'}_${mode}_${view}`
}

const trees = [
  'spruce_1', 'beech', 'maple', 'spruce_2', 'birch', 'birch', 'beech', 'maple', 'birch',
  'spruce_2', 'beech', 'birch', 'beech', 'spruce_1', 'maple', 'spruce_2', 'birch', 'spruce_1',
  'beech', 'maple',
] as const
const treeNames = { spruce_1: 'Смерека', spruce_2: 'Смерека', beech: 'Бук', maple: 'Клен', birch: 'Береза' }

export function treeName(index: number) {
  return treeNames[trees[index] ?? 'spruce_1']
}

export function treeAsset(index: number, hours: number): SpriteKey {
  const species = trees[index] ?? 'spruce_1'
  if (species === 'spruce_1' || species === 'spruce_2') return species
  const season = seasonAt(hours)
  return `${species}_${season === 'Зима' ? 'winter' : season === 'Осінь' ? 'autumn' : 'summer'}`
}

export function appleAsset(state: GameState): SpriteKey {
  const season = seasonAt(state.hours)
  const untilRipe = (state.orchardReadyAt ?? state.hours) - state.hours
  if (season === 'Зима') return 'apple_tree_empty'
  if (untilRipe <= 0) return 'apple_tree'
  return season === 'Весна' && untilRipe > 72 ? 'apple_tree_blossom' : 'apple_tree_empty'
}

