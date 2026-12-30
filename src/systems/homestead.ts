import type { GameState } from '../core/state'
import { goods, transfer, type Meal } from '../entities/inventory'
import { seasonKey } from '../core/calendar'
import { writeChronicle } from '../core/chronicle'
import { mealValue, actionPrice, boulderIndex, bushIndex, cookedMeals, food, healAmount, fuel, getCost, harvestYield, mushroomIndex, treeIndex, type ActionKey } from './actions'
import { isLivestockAction } from './animals'
import { buildings, dwelling, dwellingPhase } from './construction'
import { finishFurnishing, isFurnishingAction } from './interior'
import type { BuildingId } from '../world/map'
import { damageAt, type RepairSite } from './survival'

function eatMeal(state: GameState, amount: number, used: string) {
  const gain = Math.min(amount, 100 - state.hero.needs.satiety)
  state.hero.needs.satiety += gain
  return used + ' · Ситість +' + Math.round(gain) + '%'
}

export function stoke(state: GameState) {
  const kind = fuel(state)
  if (!kind) return
  state.stock[kind]--
  const duration = 8
  state.fireHours += duration
  return `Вогнище · −1 Дрова · +${duration} год тепла`
}

export function finish(state: GameState, id: string, key: ActionKey, meal?: Meal) {
  const plot = state.plots[id]
  transfer(state.stock, getCost(key, state), -1)
  state.money -= actionPrice(key)
  if (isLivestockAction(key)) {
    state.livestock[key] = state.hours
    return
  }
  if (key === 'kurenFrame' || key === 'kuren') {
    state.camp = key
    if (key === 'kuren') writeChronicle(state, 'Військовий намет утеплено. Готовий лісовий курінь.')
    return
  }
  if (plot && dwellingPhase(key)) {
    plot.stage = key
    if (key === 'fortress') state.houseLevel = 2
    writeChronicle(state, key === 'fortress' ? 'Двір замкнули. Постала гуцульська ґражда.' : `Житло · ${dwelling[key].label}.`)
    return
  }
  if (isFurnishingAction(key)) {
    finishFurnishing(state, key)
    return
  }
  const building = id as BuildingId
  if (buildings[building]?.phases[state.buildings[building]]?.action === key) {
    state.buildings[building]++
    if (building === 'shrine') state.honor += 3
    return
  }
  transfer(state.stock, harvestYield(state, id, key))
  const carpathian = state.family.spouseType === 'carpathian' ? 1 : 0
  switch (key) {
    case 'drawWater':
      if (id === 'barrel') state.barrelWater = Math.max(0, state.barrelWater - 2)
      break
    case 'removeFire':
      state.fireRemoved = true
      state.fireHours = 0
      return 'Старе багаття розібрано.'
    case 'packTent': state.camp = 'packed'; return 'Прихисток розібрано · +1 намет у коморі.'
    case 'chopGrove':
    case 'chop':
      if (plot) plot.stage = 'stump'
      else state.trees[treeIndex(id)] = 'stump'
      break
    case 'uproot':
      if (plot) plot.stage = 'rocks'
      else state.trees[treeIndex(id)] = 'cleared'
      break
    case 'clear':
      if (plot) {
        plot.stage = 'empty'
      } else {
        state.boulders[boulderIndex(id)] = true
      }
      break
    case 'forage':
      state.bushes[bushIndex(id)] = state.hours + 72
      break
    case 'pickMushrooms':
      state.mushrooms[mushroomIndex(id)] = state.hours + 48
      break
    case 'plantApple': state.orchardReadyAt = state.hours + 120; break
    case 'pickApples':
      state.orchardReadyAt = state.hours + 96
      break
    case 'fuel': return stoke(state)
    case 'eat': {
      const kind = meal ?? food(state, id)
      if (!kind || !state.stock[kind]) break
      state.stock[kind]--
      if (!food(state, 'table')) state.tableSet = false
      const { needs } = state.hero
      if (kind === 'kulesha' || kind === 'banosh') needs.warmth = Math.min(100, needs.warmth + (kind === 'banosh' ? 16 : 8))
      if (kind === 'bread' || kind === 'banosh' || kind === 'kulesha') {
        needs.rest = Math.min(100, needs.rest + (kind === 'bread' ? 12 : kind === 'banosh' ? 8 : 3))
      }
      return eatMeal(state, mealValue(state, kind), '−1 ' + goods[kind] + ' · залишилось ' + state.stock[kind])
    }
    case 'cookEggs': case 'cookMushrooms': case 'cookPotatoes':
      return eatMeal(state, cookedMeals[key], Object.entries(getCost(key)).map(([name, count]) =>
        '−' + count + ' ' + goods[name as keyof typeof goods]).join(', '))
    case 'heal': {
      const amount = healAmount(state)
      state.hero.needs.health += amount
      return '−1 Трави · Здоров’я +' + Math.round(amount) + '%'
    }
    case 'till': plot.stage = 'tilled'; break
    case 'sow':
      plot.stage = 'sown'
      plot.readyAt = state.hours + 36
      break
    case 'harvest':
      state.gardenWatered = false
      plot.stage = 'tilled'
      plot.readyAt = 0
      const season = seasonKey(state.hours)
      if (state.market.harvestSeason !== season) state.market.harvests = 0
      state.market.harvestSeason = season
      state.market.harvests++
      break
    case 'feedHay': delete state.survival.feedDue; state.survival.unfed = false; return 'Худобу нагодовано сіном.'
    case 'upgradeHouse':
      state.houseLevel = 2
      writeChronicle(state, 'Родина розбудувала хату.')
      break
    case 'stoveWhitewash': state.stoveLevel = 2; break
    case 'stoveTileBand': state.stoveLevel = 3; break
    case 'stoveFullTile': state.stoveLevel = 4; break
    case 'lightStove': {
      const kind = fuel(state)
      if (kind) {
        state.stock[kind]--
        const duration = 10 + state.stoveLevel - 1
        state.stoveHours += duration
        return `Піч · −1 Дрова · +${duration} год тепла`
      }
      break
    }
    case 'spin': state.stock.yarn += 2; break
    case 'weave':
      state.stock.lizhnyk += 1 + carpathian
      state.honor += carpathian
      break
    case 'millFlour': state.stock.flour += 3; break
    case 'collectHoney':
      state.produceReadyAt[key] = state.hours + 48
      break
    case 'collectEggs':
      state.produceReadyAt[key] = state.hours + 24
      break
    case 'milkAnimals':
      state.produceReadyAt[key] = state.hours + 24
      break
    case 'shearSheep':
      state.produceReadyAt[key] = state.hours + 72
      break
    case 'makeCheese': state.stock.cheese += 2; break
    case 'makeBudz': state.stock.budz += 2; break
    case 'saltBudz': state.stock.cheese += 3; break
    case 'dryApples': state.stock.driedApples += 2; break
    case 'butcherPig':
      delete state.livestock.buyPig
      state.stock.meat += 5
      break
    case 'smokeMeat':
      state.stock.smokedMeat += 3
      state.survival.smokeHours = 3
      break
    case 'makeTools':
      state.furnishings.gear = 1
      state.survival.forgeHours = 3
      break
    case 'honeAxe':
      state.survival.toolQuality = state.survival.toolQuality === 3 ? 3 : 2
      state.survival.toolWear = 0
      break
    case 'forgeAxe':
      state.survival.toolQuality = 3
      state.survival.toolWear = 0
      state.survival.forgeHours = 4
      break
    case 'repairSite': {
      const remaining = damageAt(state, id) - 1
      if (remaining > 0) state.survival.damage[id as RepairSite] = remaining
      else delete state.survival.damage[id as RepairSite]
      return remaining ? `Споруду підлатано. Ще потрібно ремонтів · ${remaining}.` : 'Споруду відремонтовано.'
    }
  }
}
