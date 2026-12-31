import { holidayAt, seasonAt, type Season } from '../core/calendar'
import type { GameState } from '../core/state'
import { construction } from '../systems/construction'
import { stoveUpgrades } from '../systems/interior'
import { groveIndices } from '../world/map'
import { spritePaths, type SpriteKey } from './assetPaths'

export function visitorAsset(role: 'merchant' | 'petro_boichuk' | 'worker', mode: 'idle' | 'work' | 'portrait') {
  const keys = Object.keys(spritePaths).filter(key => key.startsWith(role + '_'))
  const portrait = mode === 'portrait'
  return (keys.find(key => key === role + '_' + mode) ??
    keys.find(key => key.includes('portrait') === portrait && key.includes(mode)) ??
    keys.find(key => key.includes('portrait') === portrait)) as SpriteKey | undefined
}

type View = 'full' | 'portrait'
export const heiress = (state: GameState) =>
  state.dynasty.currentHeir !== undefined && state.family.children[state.dynasty.currentHeir]?.kind === 'daughter'
const heavyWork = new Set<string>([
  'chop', 'chopGrove', 'gatherStone', 'uproot', 'clear', 'till', 'sow', 'harvest', 'gatherHay', 'plantApple',
  'sawBoards', 'repairSite', 'honeAxe', 'makeTools', 'forgeAxe', ...stoveUpgrades,
])

export const usesWorkSprite = (action: string) => heavyWork.has(action) || Object.hasOwn(construction, action)

export function isFestive(state: GameState, eventOpen = false) {
  return eventOpen || state.family.celebrationUntil > state.hours || !!holidayAt(state.hours)
}

export function heroAsset(state: GameState, view: View, eventOpen = false, season = seasonAt(state.hours)): SpriteKey {
  if (heiress(state)) {
    const mode = eventOpen || isFestive(state) ? 'festive' : season === 'Зима' ? 'winter' : 'daily'
    return `bride_carpathian_${mode}_${view}`
  }
  const job = state.hero.queue[0]
  const mode = eventOpen ? 'festive' : season === 'Зима' ? 'winter'
    : job && job.progress > 0 && usesWorkSprite(job.action)
      ? 'work' : isFestive(state) ? 'festive' : 'daily'
  return `hero_${mode}_${view}`
}

export function spouseAsset(state: GameState, view: View, eventOpen = false, season = seasonAt(state.hours)): SpriteKey {
  const mode = eventOpen ? 'festive' : season === 'Зима' ? 'winter' : isFestive(state) ? 'festive' : 'daily'
  if (heiress(state)) return `hero_${mode}_${view}`
  return `bride_${state.family.spouseType ?? 'carpathian'}_${mode}_${view}`
}

const trees = [
  'spruce_1', 'beech', 'maple', 'spruce_2', 'birch', 'birch', 'beech', 'maple', 'birch',
  'spruce_2', 'beech', 'birch_grove', 'beech', 'spruce_1', 'maple', 'spruce_2', 'birch', 'spruce_1',
  'beech', 'maple',
] as const
const treeNames = { spruce_1: 'Смерека', spruce_2: 'Смерека', beech: 'Бук', maple: 'Клен', birch: 'Береза', birch_grove: 'Березовий гай' }

export function treeName(index: number) {
  return groveIndices.includes(index) ? treeNames.birch_grove : treeNames[trees[index] ?? 'spruce_1']
}

export function treeAsset(index: number, season: Season): SpriteKey {
  const species = groveIndices.includes(index) ? 'birch_grove' : trees[index] ?? 'spruce_1'
  if (species === 'spruce_1' || species === 'spruce_2') return season === 'Зима' ? `${species}_winter` : species
  return `${species}_${season === 'Зима' ? 'winter' : season === 'Осінь' ? 'autumn' : 'summer'}`
}

export function seasonalTreeAssets(season: Season) {
  return [...new Set(trees.map((_, index) => treeAsset(index, season)))]
}

export function appleAsset(state: GameState, season = seasonAt(state.hours)): SpriteKey {
  if (season === 'Весна') return 'apple_tree_blossom'
  return season === 'Осінь' && state.orchardReadyAt !== null && state.orchardReadyAt <= state.hours
    ? 'apple_tree' : 'apple_tree_empty'
}

export function elderAsset(season: Season, kind: 'portrait' | 'idle') {
  return season === 'Зима' ? `elder_${kind}_winter` as const : `elder_${kind}` as const
}
