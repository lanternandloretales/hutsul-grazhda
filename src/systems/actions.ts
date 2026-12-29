import type { GameState } from '../core/state'
import { porciniSeasonAt, seasonAt } from '../core/calendar'
import { weatherAt } from '../core/weather'
import { edibleGoods, goods, has, tableFoods, type Good, type Supplies } from '../entities/inventory'
import { boulders, buildingSites, bushes, distance, fire, home, isYardProp, mushrooms, orchard, plots, tent, trees, guestPlace, yardPropSlots, type BuildingId, type Point } from '../world/map'
import { isLivestockAction, livestockActions, livestockOffers } from './animals'
import { buildings, construction, constructionLock, dwelling, dwellingPhase, hasInterior, hasShelter, hayCapacity, type BuildAction } from './construction'
import { furnishingActions, furnishingPlans, houseActions, interiorTargetAvailable, interiorTargets, isFurnishingAction, isInteriorTarget, stoveUpgrades } from './interior'
import { damageAt } from './survival'

export const actions = {
  chop: { name: 'Зрубати дерево', hours: 1.5 },
  uproot: { name: 'Викорчувати пень', hours: 2 },
  clear: { name: 'Прибрати валуни', hours: 1.5 },
  forage: { name: 'Зібрати афини й трави', hours: 1 },
  pickMushrooms: { name: 'Зібрати білі гриби', hours: .75 },
  plantApple: { name: 'Посадити яблуню', hours: 2, cost: { wood: 1 } },
  pickApples: { name: 'Зібрати яблука', hours: 1 },
  fuel: { name: 'Підкинути дров', hours: .2 },
  warm: { name: 'Зігрітися', hours: 2.5 },
  split: { name: 'Наколоти дров', hours: .5, cost: { logs: 1 } },
  sleep: { name: 'Поспати', hours: 7 },
  eat: { name: 'Попоїсти', hours: .35 },
  heal: { name: 'Прикласти трави', hours: .5, cost: { herbs: 1 } },
  ...construction,
  ...houseActions,
  ...furnishingPlans,
  ...livestockOffers,
  till: { name: 'Скопати город', hours: 2 },
  sow: { name: 'Посадити бульбу', hours: 1, cost: { seed: 1 } },
  harvest: { name: 'Зібрати бульбу', hours: 1.5 },
  gatherHay: { name: 'Накосити й скласти сіно', hours: 2 },
  feedHay: { name: 'Взяти сіно на корм', hours: .5, cost: { hay: hayCapacity / 2 } },
  drawWater: { name: 'Набрати води', hours: .5 },
  millFlour: { name: 'Змолоти кукурудзу на борошно', hours: .75, cost: { corn: 2 } },
  collectHoney: { name: 'Вибрати мед', hours: .75 },
  collectEggs: { name: 'Зібрати яйця', hours: .5 },
  milkAnimals: { name: 'Видоїти худобу', hours: .75 },
  shearSheep: { name: 'Настригти вовни', hours: 1 },
  makeCheese: { name: 'Зробити бринзу', hours: 2, cost: { milk: 2, salt: 1 } },
  makeBudz: { name: 'Зварити будз', hours: 1.5, cost: { milk: 2, wood: 1 } },
  saltBudz: { name: 'Засолити будз на бринзу', hours: .75, cost: { budz: 2, salt: 1 } },
  dryApples: { name: 'Насушити яблук', hours: 1, cost: { apples: 2, wood: 1 } },
  butcherPig: { name: 'Заготувати свіже м’ясо зі свині', hours: 2 },
  smokeMeat: { name: 'Закоптити м’ясо', hours: 2, cost: { meat: 2, wood: 1, salt: 1 } },
  sawBoards: { name: 'Розпиляти колоду на дошки', hours: 1.25, cost: { logs: 1 } },
  makeTools: { name: 'Викувати інструменти', hours: 2, cost: { nails: 2, wood: 1 } },
  honeAxe: { name: 'Нагострити сокиру', hours: .75, cost: { stone: 1 } },
  forgeAxe: { name: 'Викувати гуцульську сокиру', hours: 3, cost: { tools: 1, nails: 2, boards: 1, wood: 1 } },
  repairSite: { name: 'Полагодити споруду', hours: 1.5, cost: { logs: 1, stone: 1 } },
  restBench: { name: 'Перепочити на лавці', hours: 1.5 },
} satisfies Record<string, { name: string; hours: number; cost?: Supplies }>
export type ActionKey = keyof typeof actions
export function actionPrice(key: ActionKey) {
  if (isLivestockAction(key)) return livestockOffers[key].price
  if (isFurnishingAction(key)) return furnishingPlans[key].price
  return 0
}
export const getCost = (key: ActionKey): Supplies => {
  const action = actions[key]
  return 'cost' in action ? action.cost : {}
}

export function harvestYield(state: GameState, id: string, action: ActionKey): Supplies {
  const bonus = state.family.spouseType === 'polissia' ? 1 : 0
  const steppe = state.family.spouseType === 'steppe' ? 1 : 0
  switch (action) {
    case 'chop': return { logs: 3, wood: 2 }
    case 'clear': return { stone: state.plots[id] ? 8 : 3 }
    case 'uproot': return { wood: 2 }
    case 'split': return { wood: 3 }
    case 'forage': return { berries: 3 + bonus, herbs: 1 + bonus }
    case 'pickMushrooms': return { mushrooms: 3 + bonus }
    case 'pickApples': return { apples: 5 }
    case 'harvest': return { potato: 9, seed: 2, vegetables: 2 }
    case 'gatherHay': return { hay: Math.min(hayCapacity - state.stock.hay, hayCapacity / 2 + steppe) }
    case 'drawWater': return { water: 2 }
    case 'collectHoney': return { honey: state.buildings.apiary === 2 ? 3 : 1 }
    case 'collectEggs': return { eggs: 2 }
    case 'milkAnimals': return { milk: 2 + steppe }
    case 'shearSheep': return { wool: 3 }
    default: return {}
  }
}

export const treeId = (index: number) => `tree-${index}`
export const bushId = (index: number) => `bush-${index}`
export const boulderId = (index: number) => `boulder-${index}`
export const mushroomId = (index: number) => `mushroom-${index}`
export const sites = Object.fromEntries<Point>([
  ['tent', tent], ['fire', fire], ['guest', guestPlace], ['bag', home], ['orchard', orchard], ['furnish', plots[0]],
  ...Object.entries(buildingSites),
  ...plots.map(plot => [plot.id, plot] as const),
  ...Object.keys(interiorTargets).map(id => [id, plots[0]] as const),
  ...trees.map((point, index) => [treeId(index), point] as const),
  ...bushes.map((point, index) => [bushId(index), point] as const),
  ...boulders.map((point, index) => [boulderId(index), point] as const),
  ...mushrooms.map((point, index) => [mushroomId(index), point] as const),
])
export function sitePosition(state: GameState, id: string) {
  return isYardProp(id) ? yardPropSlots[state.yardPropSlots.indexOf(id)] : sites[id]
}
export const treeIndex = (id: string) => Number(id.slice(5))
export const bushIndex = (id: string) => Number(id.slice(5))
export const boulderIndex = (id: string) => Number(id.slice('boulder-'.length))
export const mushroomIndex = (id: string) => Number(id.slice('mushroom-'.length))
export const food = (state: GameState, site?: string) =>
  (site === 'table' ? tableFoods : edibleGoods).find(key => state.stock[key] > 0)
export const fuel = (state: GameState) => state.stock.wood > 0 ? 'wood' : undefined
export const torchFuel = (state: GameState, reserved: Supplies) =>
  state.stock.wood > (reserved.wood ?? 0) ? 'wood' : undefined

export function needsTorch(state: GameState, id: string, action: ActionKey) {
  const hour = state.hours % 24
  if (hour >= 6 && hour < 20) return false
  if (isInteriorTarget(id) || id === 'furnish' || action === 'upgradeHouse' || ['sleep', 'eat', 'heal', 'fuel', 'warm', 'restBench'].includes(action)) return false
  return !(state.fireHours > 0 && distance(sitePosition(state, id), fire) <= 1.65)
}

export function siteActions(state: GameState, id: string): ActionKey[] {
  if (id === 'furnish') return furnishingActions(state)
  if (isInteriorTarget(id)) {
    if (!interiorTargetAvailable(state, id)) return []
    switch (id) {
      case 'stove': {
        const upgrade = stoveUpgrades[state.stoveLevel - 1]
        return ['lightStove', 'bake', ...(upgrade ? [upgrade] : [])]
      }
      case 'table': return ['eat']
      case 'wheel': return ['spin']
      case 'loom': return ['weave']
      case 'bed': return ['sleep', 'heal']
      case 'chest': return []
    }
  }
  if (id === 'tent') return hasShelter(state.plots.cabin.stage) ? [] : ['sleep', 'eat', 'heal']
  if (id === 'bag') return ['eat', 'heal']
  if (id === 'fire') return ['fuel', 'warm']
  if (id === 'orchard') return state.orchardReadyAt === null ? ['plantApple'] : ['pickApples']
  if (id.startsWith('mushroom-')) {
    return porciniSeasonAt(state.hours) && state.mushrooms[mushroomIndex(id)] !== undefined ? ['pickMushrooms'] : []
  }
  if (id.startsWith('bush-')) return state.bushes[bushIndex(id)] !== undefined ? ['forage'] : []
  if (id.startsWith('boulder-')) return state.boulders[boulderIndex(id)] === false ? ['clear'] : []
  if (id.startsWith('tree-')) {
    const stage = state.trees[treeIndex(id)]
    return stage === 'tree' ? ['chop'] : stage === 'stump' ? ['uproot'] : []
  }
  if (Object.hasOwn(buildings, id)) {
    const building = id as BuildingId
    const level = state.buildings[building]
    const next = buildings[building].phases[level]
    const choices: ActionKey[] = next && !constructionLock(state, next.action) ? [next.action] : []
    if (damageAt(state, id)) choices.unshift('repairSite')
    if (building === 'bridge') choices.push('drawWater')
    if (building === 'haystack' && level) choices.push('gatherHay', 'feedHay')
    if (level) {
      if (building === 'well' || building === 'barrel') choices.push('drawWater')
      if (building === 'chopping') choices.push('split', 'honeAxe')
      if (building === 'carpentry') choices.push('sawBoards')
      if (building === 'bench') choices.push('restBench')
      if (building === 'mill') choices.push('millFlour')
      if (building === 'apiary') choices.push('collectHoney')
      if (building === 'coop' && state.livestock.buyHen !== undefined) choices.push('collectEggs')
      if (building === 'stable' && (state.livestock.buyCow !== undefined || state.livestock.buyGoat !== undefined ||
        state.livestock.buySheep !== undefined)) choices.push('milkAnimals')
      if (building === 'stable' && state.livestock.buySheep !== undefined) choices.push('shearSheep')
      if (building === 'stable' && state.livestock.buyPig !== undefined) choices.push('butcherPig')
      if (building === 'dairy') choices.push('makeCheese', 'makeBudz', 'saltBudz')
      if (building === 'smokehouse') choices.push('dryApples', ...(level === 3 ? ['smokeMeat'] as const : []))
      if (building === 'forge') choices.push('makeTools', 'forgeAxe')
    }
    for (const key of livestockActions) {
      const offer = livestockOffers[key]
      if (offer.site === building && offer.level <= level && state.livestock[key] === undefined) choices.push(key)
    }
    return choices
  }
  const stage = state.plots[id]?.stage
  if (id === 'garden' && stage !== 'tilled' && stage !== 'sown' && constructionLock(state, 'garden')) return []
  if (stage && dwellingPhase(stage)) {
    const next = dwelling[stage].next
    const choices: ActionKey[] = next && !constructionLock(state, next) ? [next] : []
    if (id === 'cabin' && damageAt(state, id)) choices.unshift('repairSite')
    if (hasInterior(stage) && state.houseLevel === 1) choices.unshift('upgradeHouse')
    if (hasShelter(stage)) choices.push('sleep', 'eat', 'heal')
    return choices
  }
  switch (stage) {
    case 'tree': return ['chop']
    case 'stump': return ['uproot']
    case 'rocks': return ['clear']
    case 'empty': return id === 'cabin' ? ['kurenFrame'] : ['till']
    case 'tilled': return ['sow']
    case 'sown': return ['harvest']
    default: return []
  }
}

export function blocked(state: GameState, id: string, key: ActionKey): string | undefined {
  if (key === 'pickMushrooms' && !porciniSeasonAt(state.hours)) return 'Білі гриби ростуть із серпня до кінця жовтня.'
  const lock = Object.hasOwn(construction, key) ? constructionLock(state, key as BuildAction)
    : id === 'garden' && state.plots.garden.stage !== 'tilled' && state.plots.garden.stage !== 'sown' ? constructionLock(state, 'garden') : undefined
  if (lock) return lock
  if (!siteActions(state, id).includes(key)) return 'Ця робота вже недоступна.'
  if (key !== 'repairSite' && (damageAt(state, id) || (isInteriorTarget(id) || id === 'furnish') && damageAt(state, 'cabin')) &&
    !['sleep', 'eat', 'heal', 'lightStove'].includes(key)) return 'Спершу полагодьте споруду.'
  if (key === 'honeAxe' && state.survival.toolQuality >= 2 && state.survival.toolWear === 0) return 'Лезо вже гостре.'
  if (key === 'forgeAxe' && state.survival.toolQuality === 3) return 'У вас уже є кована сокира.'
  const cost = getCost(key)
  if (!has(state.stock, cost)) {
    return 'Бракує: ' + (Object.keys(cost) as Good[]).filter(good => state.stock[good] < cost[good]!)
      .map(good => {
        const count = cost[good]! - state.stock[good]
        const label = good === 'logs' ? (count === 1 ? 'колода' : count < 5 ? 'колоди' : 'колод')
          : good === 'wood' ? 'од. дров' : 'од. · ' + goods[good]
        return `${count} ${label}`
      }).join(', ')
  }
  const price = actionPrice(key)
  if (state.money < price) return `Бракує ${price - state.money} кр.`
  if (key === 'forage' && state.bushes[bushIndex(id)] > state.hours) {
    return `Кущ відновиться через ≈ ${Math.ceil(state.bushes[bushIndex(id)] - state.hours)} год.`
  }
  if (key === 'pickMushrooms' && state.mushrooms[mushroomIndex(id)] > state.hours) {
    return `Гриби виростуть через ≈ ${Math.ceil(state.mushrooms[mushroomIndex(id)] - state.hours)} год.`
  }
  if (key === 'pickApples') {
    if (seasonAt(state.hours) === 'Зима') return 'Яблуня відпочиває до весни.'
    if (state.orchardReadyAt! > state.hours) return `Яблука достигнуть через ≈ ${Math.ceil(state.orchardReadyAt! - state.hours)} год.`
  }
  if (key === 'gatherHay' && state.stock.hay >= hayCapacity) return 'Стіг повний.'
  if (key === 'feedHay' && !livestockActions.some(action => livestockOffers[action].site === 'stable' && state.livestock[action] !== undefined)) {
    return 'Спершу придбайте худобу для кошари або стайні.'
  }
  if (key === 'harvest' && state.plots[id].readyAt > state.hours) {
    return `До врожаю ≈ ${Math.ceil(state.plots[id].readyAt - state.hours)} год.`
  }
  if (key === 'eat' && (id === 'table' ? !state.tableSet || !food(state, id) : !food(state, id))) {
    return id === 'table' ? 'Спершу накрийте стіл.' : 'У торбі бракує їжі.'
  }
  if ((key === 'fuel' || key === 'lightStove') && !fuel(state)) return 'Бракує дров. Зрубайте дерево або розколіть колоду.'
  if (key === 'bake' && state.stoveHours <= 0) return 'Спершу розпаліть піч.'
  if (key === 'drawWater' && id === 'barrel' && weatherAt(state.hours) !== 'rain') return 'Дощівку можна зібрати під час дощу.'
  if (key === 'milkAnimals' || key === 'collectEggs' || key === 'collectHoney' || key === 'shearSheep') {
    if (state.survival.unfed && (key === 'milkAnimals' || key === 'shearSheep')) return 'Худоба голодна. Дайте сіно.'
    const readyAt = state.produceReadyAt[key] ?? 0
    if (readyAt > state.hours) return `Наступний збір через ≈ ${Math.ceil(readyAt - state.hours)} год.`
  }
  if (key === 'warm' && state.fireHours <= 0 && !fuel(state)) return 'Вогнище згасло. Потрібне паливо.'
}
