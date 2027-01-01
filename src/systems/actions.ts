import type { GameState } from '../core/state'
import { porciniSeasonAt, seasonAt } from '../core/calendar'
import { quantity } from '../core/uk'
import { travelKit } from './journey'
import { forest, meadow } from '../world/map'
import { berryYield, recentRain } from './garden'
import { fireRecipes, freshMeals, fromOven, isFresh, woodCapacity } from './hearth'
import { peakStorm, stormProgress } from '../core/weather'
import { kitchenTier } from '../entities/mastery'
import { nutrition, edibleGoods, goods, has, tableFoods, type Meal, type Good, type Supplies } from '../entities/inventory'
import { boulders, buildingSites, bushes, distance, fire, groveIndices, home, isYardProp, mushrooms, orchard, plots, tent, trees, guestPlace, yardPropSlots, type BuildingId, type Point } from '../world/map'
import { isLivestockAction, livestockActions, livestockOffers } from './animals'
import { buildings, camps, construction, constructionLock, dwelling, dwellingPhase, hasInterior, hayCapacity, type BuildAction } from './construction'
import { furnishingActions, furnishingPlans, houseActions, interiorTargetAvailable, interiorTargets, isFurnishingAction, isInteriorTarget, stoveUpgrades } from './interior'
import { damageAt, hayPerDay } from './survival'

export const actions = {
  forestTrip: { name:'По лісове дерево', hours:6 },
  meadowTrip: { name:'По полонинські трави', hours:4 },
  chop: { name: 'Зрубати дерево', hours: 1.5 },
  chopGrove: { name: 'Вирубати березовий гай', hours: 7 },
  packTent: { name: 'Розібрати прихисток і згорнути намет', hours: 2 },
  removeFire: { name: 'Розібрати старе багаття', hours: .25 },
  cookKulesha: { name: 'Зварити кулешу', hours: .5, cost: { flour: 2, water: 1 } },
  cookBanosh: { name: 'Зварити банош', hours: .5, cost: { flour: 2, water: 1, cheese: 1 } },
  ...freshMeals,
  uproot: { name: 'Викорчувати пень', hours: 2 },
  clear: { name: 'Прибрати валуни', hours: 1.5 },
  forage: { name: 'Зібрати афини й трави', hours: 1 },
  pickMushrooms: { name: 'Зібрати білі гриби', hours: .75 },
  plantApple: { name: 'Посадити яблуню', hours: 2, cost: { wood: 1 } },
  pickApples: { name: 'Зібрати яблука', hours: 1 },
  fuel: { name: 'Підкласти дерево у ватру', hours: .2 },
  warm: { name: 'Зігрітися', hours: 2.5 },
  sleep: { name: 'Поспати', hours: 7 },
  eat: { name: 'Попоїсти', hours: .35 },
  heal: { name: 'Лікувати рани й застуду травами', hours: .5, cost: { herbs: 1 } },
  ...construction,
  ...houseActions,
  ...furnishingPlans,
  ...livestockOffers,
  till: { name: 'Скопати город', hours: 2 },
  sow: { name: 'Посадити бульбу', hours: 1, cost: { seed: 1 } },
  sowVegetables: { name: 'Посадити капусту й коренеплоди', hours: 1 },
  sowCorn: { name: 'Посіяти кукурудзу', hours: 1, cost: { corn: 1 } },
  waterPlot: { name: 'Полити грядку', hours: .25, cost: { water: 1 } },
  ferment: { name: 'Заквасити капусту', hours: 1, cost: { vegetables: 3, salt: 1 } },
  dryMushrooms: { name: 'Нанизати гриби на нитку', hours: .5, cost: { mushrooms: 3 } },
  harvest: { name: 'Зібрати врожай', hours: 1.5 },
  gatherBrush: { name: 'Назбирати хмизу на узліссі', hours: 3 },
  gatherHay: { name: 'Накосити й скласти сіно', hours: 2 },
  feedHay: { name: 'Взяти сіно на корм', hours: .5, cost: { hay: 1 } },
  gatherStone: { name: 'Назбирати каміння на березі', hours: 4 },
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
  sawBoards: { name: 'Нарізати дощок', hours: 1.25, cost: { wood: 1 } },
  makeTools: { name: 'Викувати інструменти', hours: 2, cost: { nails: 2, wood: 1 } },
  honeAxe: { name: 'Нагострити сокиру', hours: .75, cost: { stone: 1 } },
  forgeAxe: { name: 'Викувати гуцульську сокиру', hours: 3, cost: { tools: 1, nails: 2, boards: 1, wood: 1 } },
  repairSite: { name: 'Полагодити споруду', hours: 1.5, cost: { wood: 1, stone: 1 } },
  restBench: { name: 'Перепочити на лавці', hours: 1.5 },
} satisfies Record<string, { name: string; hours: number; cost?: Supplies }>
export type ActionKey = keyof typeof actions
export function actionPrice(key: ActionKey) {
  if (key === 'stoveWhitewash' || key === 'stoveTileBand' || key === 'stoveFullTile') return houseActions[key].price
  if (isLivestockAction(key)) return livestockOffers[key].price
  if (isFurnishingAction(key)) return furnishingPlans[key].price
  return 0
}
export const getCost = (key: ActionKey, state?: GameState): Supplies => {
  if (state && key === 'feedHay') return { hay: Math.max(1, hayPerDay(state)) }
  if (state && (key === 'cookKulesha' || key === 'cookBanosh')) {
    const grain = { flour: 2 }
    const dairy = state.stock.cheese || !state.stock.milk ? { cheese: 1 } : { milk: 1 }
    return { ...grain, water: 1, ...(key === 'cookBanosh' ? dairy : {}) }
  }
  if (state && key === 'cookRichTea' && state.stock.honey) return { water: 1, herbs: 1, honey: 1 }
  if (state && key === 'cookStuffed' && !state.stock.mushrooms && state.stock.cheese) return { potato: 2, cheese: 1 }
  if (state && key === 'cookSoup') return { water: 1,
    ...(state.stock.mushrooms < 2 && state.stock.driedMushrooms ? { driedMushrooms: 1 } : { mushrooms: 2 }),
    ...(!state.stock.potato && state.stock.herbs ? { herbs: 1 } : { potato: 1 }) }
  const action = actions[key]
  return 'cost' in action ? action.cost : {}
}

export function harvestYield(state: GameState, id: string, action: ActionKey): Supplies {
  const bonus = state.family.spouseType === 'polissia' ? 1 : 0
  const steppe = state.family.spouseType === 'steppe' ? 1 : 0
  switch (action) {
    case 'forestTrip': return { wood:Math.min(woodCapacity(state)-state.stock.wood, 5 + travelKit(state).load*2) }
    case 'meadowTrip': return { herbs:2 + travelKit(state).load, hay:Math.min(hayCapacity-state.stock.hay, 3 + travelKit(state).load*2) }
    case 'packTent': return { tent: 1 }
    case 'chopGrove': return { wood: 20 }
    case 'cookKulesha': return { kulesha: 2 }
    case 'cookBanosh': return { banosh: 2 }
    case 'bake': return { bread: 2 }
    case 'spin': return { yarn: 2 }
    case 'weave': return { lizhnyk: state.family.spouseType === 'carpathian' ? 2 : 1 }
    case 'millFlour': return { flour: 3 }
    case 'makeCheese': return { cheese: 2 }
    case 'makeBudz': return { budz: 2 }
    case 'saltBudz': return { cheese: 3 }
    case 'dryApples': return { driedApples: 2 }
    case 'butcherPig': return { meat: 5 }
    case 'smokeMeat': return { smokedMeat: 3 }
    case 'sawBoards': return { boards: 3 }
    case 'makeTools': return { tools: 1 }
    case 'chop': return { wood: 5 }
    case 'clear': return { stone: state.plots[id] ? 8 : 3 }
    case 'uproot': return { wood: 2 }
    case 'dryMushrooms': return { driedMushrooms: 2 }
    case 'ferment': return { kraut: 3 }
    case 'forage': {
      const ripe = berryYield(state.hours)
      return { ...(ripe ? { berries: ripe + bonus } : {}), herbs: 2 + bonus }
    }
    case 'pickMushrooms': return { mushrooms: 3 + bonus + (seasonAt(state.hours) === 'Осінь' ? 2 : 0) + (recentRain(state.hours) ? 3 : 0) }
    case 'pickApples': return { apples: 5 }
    case 'harvest': return state.plots[id].crop === 'corn' ? { corn: 7 } : state.plots[id].crop === 'vegetables' ? { vegetables: 6 } : { potato: 7, seed: 2 }
    case 'gatherBrush': return { wood: 4 }
    case 'gatherHay': return { hay: Math.min(hayCapacity - state.stock.hay, 12 + steppe) }
    case 'gatherStone': return { stone: 2 }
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
  ['forest', forest], ['meadow', meadow], ['tent', tent], ['fire', fire], ['guest', guestPlace], ['bag', home], ['orchard', orchard], ['furnish', plots[0]],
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
export const mealValue = (state: GameState, meal: Meal) =>
  Math.round((nutrition[meal] + (['kulesha','banosh','bread','cheese','smokedMeat','budz'].includes(meal) ? 2 * kitchenTier(state) : 0)) * (fromOven(state, meal) ? 1.2 : 1))
export const food = (state: GameState, site?: string) =>
  (site === 'table' ? tableFoods : edibleGoods).find(key => state.stock[key] > 0)
export const fuel = (state: GameState) => state.stock.wood > 0 ? 'wood' : undefined
export function exposedAtNight(state: GameState, id: string, action: ActionKey) {
  const hour = state.hours % 24
  if (hour >= 6 && hour < 20) return false
  if (isInteriorTarget(id) || id === 'furnish' || action === 'upgradeHouse' || ['sleep', 'eat', 'heal', 'fuel', 'warm', 'restBench'].includes(action)) return false
  return !(state.fireHours > 0 && distance(sitePosition(state, id), fire) <= 1.65)
}

export function siteActions(state: GameState, id: string): ActionKey[] {
  if (id === 'forest') return ['forestTrip']
  if (id === 'meadow') return ['meadowTrip']
  if (id === 'furnish') return furnishingActions(state)
  if (isInteriorTarget(id)) {
    if (!interiorTargetAvailable(state, id)) return []
    switch (id) {
      case 'stove': {
        const upgrade = stoveUpgrades[state.stoveLevel - 1]
        return ['lightStove', 'warm', ...(upgrade ? [upgrade] : []), 'bake', 'cookKulesha', 'cookBanosh', ...fireRecipes, 'cookSoup', 'cookStew']
      }
      case 'table': return ['eat']
      case 'wheel': return ['spin']
      case 'loom': return ['weave']
      case 'bed': return ['sleep', 'heal']
      case 'chest': return []
    }
  }
  if (id === 'tent') {
    if (state.camp === 'packed') return []
    const next = camps[state.camp].next
    const options: ActionKey[] = ['sleep', 'eat', 'heal']
    if (hasInterior(state.plots.cabin.stage)) options.unshift('packTent')
    else if (next) options.unshift(next)
    return options
  }
  if (id === 'bag') return ['eat', 'heal']
  if (id === 'fire') {
    if (state.fireRemoved) return []
    const choices: ActionKey[] = ['fuel', 'warm', 'cookKulesha', 'cookBanosh']
    if (hasInterior(state.plots.cabin.stage)) choices.unshift('removeFire')
    return [...choices, ...fireRecipes]
  }
  if (id === 'orchard') return state.orchardReadyAt === null ? ['plantApple'] : ['pickApples']
  if (id.startsWith('mushroom-')) {
    return porciniSeasonAt(state.hours) && state.mushrooms[mushroomIndex(id)] !== undefined ? ['pickMushrooms'] : []
  }
  if (id.startsWith('bush-')) return state.bushes[bushIndex(id)] !== undefined ? ['forage'] : []
  if (id.startsWith('boulder-')) return state.boulders[boulderIndex(id)] === false ? ['clear'] : []
  if (id.startsWith('tree-')) {
    const stage = state.trees[treeIndex(id)]
    return stage === 'tree' ? [groveIndices.includes(treeIndex(id)) ? 'chopGrove' : 'chop'] : stage === 'stump' ? ['uproot'] : []
  }
  if (Object.hasOwn(buildings, id)) {
    const building = id as BuildingId
    const level = state.buildings[building]
    const next = buildings[building].phases[level]
    const choices: ActionKey[] = next && !constructionLock(state, next.action) ? [next.action] : []
    if (damageAt(state, id)) choices.unshift('repairSite')
    if (building === 'woodshed' && level) choices.push('gatherBrush')
    if (building === 'bridge') choices.push('drawWater', 'gatherStone')
    if (building === 'haystack' && level) choices.push('gatherHay', 'feedHay')
    if (level) {
      if (building === 'well' || building === 'barrel') choices.push('drawWater')
      if (building === 'chopping') choices.push('honeAxe')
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
      if (building === 'cellar' && level === 2) choices.push('ferment')
      if (building === 'smokehouse') choices.push('dryMushrooms', 'dryApples', ...(level === 3 ? ['smokeMeat'] as const : []))
      if (building === 'forge') choices.push('makeTools', 'forgeAxe')
    }
    for (const key of livestockActions) {
      const offer = livestockOffers[key]
      if (offer.site === building && offer.level <= level && state.livestock[key] === undefined) choices.push(key)
    }
    return choices
  }
  const stage = state.plots[id]?.stage
  if (id.startsWith('garden') && stage !== 'tilled' && stage !== 'sown' && constructionLock(state, 'garden')) return []
  if (stage && dwellingPhase(stage)) {
    const next = dwelling[stage].next
    const choices: ActionKey[] = next && !constructionLock(state, next) ? [next] : []
    if (id === 'cabin' && damageAt(state, id)) choices.unshift('repairSite')
    if (stage === 'roof' && state.houseLevel === 1 && !constructionLock(state, 'upgradeHouse')) choices.unshift('upgradeHouse')
    if (hasInterior(stage)) choices.push('sleep', 'eat', 'heal')
    return choices
  }
  switch (stage) {
    case 'tree': return ['chop']
    case 'stump': return ['uproot']
    case 'rocks': return ['clear']
    case 'empty': return id === 'cabin' ? ['hutSite'] : ['till']
    case 'tilled': return ['sow', 'sowVegetables', 'sowCorn']
    case 'sown': return state.plots[id].watered || state.plots[id].readyAt <= state.hours ? ['harvest'] : ['waterPlot','harvest']
    default: return []
  }
}

export const resumable = (key: ActionKey) => Object.hasOwn(construction, key) ||
  ['chop', 'chopGrove', 'uproot', 'clear', 'gatherStone', 'packTent', 'till', 'repairSite'].includes(key)
export const healAmount = (state: GameState) => Math.min(22, 100 - state.hero.needs.health)

export function blocked(state: GameState, id: string, key: ActionKey, meal?: Meal, worker = false): string | undefined {
  if (key === 'forestTrip' && state.stock.wood >= woodCapacity(state)) return 'У стосі більше немає місця.'
  if (key === 'meadowTrip' && seasonAt(state.hours) === 'Зима') return 'Полонину вкрив сніг. Трави підуть навесні.'
  if (key === 'pickMushrooms' && !porciniSeasonAt(state.hours)) return 'Білі гриби ростуть з травня до кінця листопада.'
  if (['chop','chopGrove','uproot','gatherBrush'].includes(key) && state.stock.wood + (harvestYield(state,id,key).wood ?? 0) > woodCapacity(state)) return 'У стосі замало місця. Використайте частину дерева.'
  const lock = Object.hasOwn(construction, key) ? constructionLock(state, key as BuildAction)
    : id.startsWith('garden') && state.plots[id].stage !== 'tilled' && state.plots[id].stage !== 'sown' ? constructionLock(state, 'garden') : undefined
  if (lock) return lock
  if (!siteActions(state, id).includes(key)) return 'Ця робота вже недоступна.'
  if (key !== 'repairSite' && (damageAt(state, id) || (isInteriorTarget(id) || id === 'furnish') && damageAt(state, 'cabin')) &&
    !['sleep', 'eat', 'heal', 'lightStove', 'drawWater', 'gatherStone', 'gatherBrush'].includes(key)) return 'Спершу полагодьте споруду.'
  if (key === 'honeAxe' && state.survival.toolQuality >= 2 && state.survival.toolWear === 0) return 'Лезо вже гостре.'
  if (key === 'forgeAxe' && state.survival.toolQuality === 3) return 'У вас уже є кована сокира.'
  if (key === 'heal' && !healAmount(state)) return 'Герой здоровий. Трави не потрібні.'
  if (!worker && resumable(key)) {
    const n = state.hero.needs
    if (n.rest < 10) return 'Виснаження. Поспіть, щоб продовжити.'
    if (n.satiety < 10) return 'Сильний голод. Спершу поїжте.'
    if (n.warmth < 10 && (state.stock.wood || !['chop', 'chopGrove', 'uproot'].includes(key))) return 'Переохолодження. Зігрійтеся біля вогню.'
  }
  const cost = getCost(key, state)
  if (!has(state.stock, cost)) {
    return 'Ще потрібно ' + (Object.keys(cost) as Good[]).filter(good => state.stock[good] < cost[good]!)
      .map(good => {
        const count = cost[good]! - state.stock[good]
        return good === 'wood' ? quantity(count,'tree') : goods[good] + ' (−' + count + ')'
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
    if (seasonAt(state.hours) !== 'Осінь') return 'Яблука збирають восени.'
    if (state.orchardReadyAt! > state.hours) return `Яблука достигнуть через ≈ ${Math.ceil(state.orchardReadyAt! - state.hours)} год.`
  }
  if (seasonAt(state.hours) === 'Зима') {
    if (key === 'gatherHay') return 'Взимку сіно можна купити на ярмарку або в купця.'
    if (key.startsWith('sow')) return 'Земля замерзла. Садити можна навесні.'
  }
  if (key === 'gatherHay' && state.stock.hay >= hayCapacity) return 'Стіг повний.'
  if (key === 'feedHay' && !livestockActions.some(action => livestockOffers[action].site === 'stable' && state.livestock[action] !== undefined)) {
    return 'Спершу придбайте худобу для кошари або стайні.'
  }
  if (key === 'feedHay' && !state.survival.unfed && !state.survival.feedDue) return 'Корму поки вистачає.'
  if (key === 'harvest' && state.plots[id].readyAt > state.hours) {
    return `До врожаю ≈ ${Math.ceil(state.plots[id].readyAt - state.hours)} год.`
  }
  if (key === 'eat') {
    const choices: readonly Meal[] = id === 'table' ? tableFoods : edibleGoods
    if (meal && (!state.stock[meal] || !choices.includes(meal))) return 'Обрана їжа закінчилася. Виберіть іншу порцію.'
    if (id === 'table' && !state.tableSet) return 'Спершу накрийте стіл.'
    if (!food(state, id)) return 'Їжі не лишилося. Зваріть кулешу з борошна й води.'
  }
  if (id === 'fire' && (key === 'fuel' || key === 'warm') && peakStorm(stormProgress(state.hours))) return 'Злива загасить багаття. Перечекайте під дахом.'
  if ((key === 'fuel' || key === 'lightStove') && !fuel(state)) return 'Потрібне дерево. Зрубайте смереку на узліссі.'
  if (id === 'fire' && (key === 'cookKulesha' || key === 'cookBanosh' || isFresh(key)) && state.fireHours <= 0) return 'Спершу розпаліть вогнище.'
  if ((key === 'bake' || key.startsWith('cook')) && id === 'stove' && state.stoveHours <= 0) return 'Спершу розпаліть піч.'
  if (key === 'drawWater' && id === 'barrel' && state.barrelWater < 2) return state.barrelWater ? 'Уже накрапало трохи води. Дочекайтеся, поки набереться на два відра.' : 'Поки сухо — на дні порожньо. Піде дощ, то набіжить із даху чиста вода.'
  if (key === 'milkAnimals' || key === 'collectEggs' || key === 'collectHoney' || key === 'shearSheep') {
    if (state.survival.unfed && (key === 'milkAnimals' || key === 'shearSheep')) return 'Худоба голодна. Дайте сіно.'
    const readyAt = state.produceReadyAt[key] ?? 0
    if (readyAt > state.hours) return `Наступний збір через ≈ ${Math.ceil(readyAt - state.hours)} год.`
  }
  if (key === 'warm' && id === 'stove' && !state.stoveHours && !fuel(state)) return 'Піч вихолола. Потрібне дерево.'
  if (key === 'warm' && id === 'fire' && state.fireHours <= 0 && !fuel(state)) return 'Вогнище згасло. Потрібне паливо.'
}
