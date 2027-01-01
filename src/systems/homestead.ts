import type { GameState } from '../core/state'
import { crops, growHours, water, berryYield, recentRain } from './garden'
import { burnHours, fromOven, isFresh, ovenGoods, serving, stoveBenefit } from './hearth'
import { goods, transfer, type Meal } from '../entities/inventory'
import { seasonKey } from '../core/calendar'
import { writeChronicle } from '../core/chronicle'
import { actions, mealValue, actionPrice, boulderIndex, bushIndex, food, healAmount, fuel, getCost, harvestYield, mushroomIndex, treeIndex, type ActionKey } from './actions'
import { isLivestockAction } from './animals'
import { buildings, dwelling, dwellingPhase } from './construction'
import { finishFurnishing, isFurnishingAction } from './interior'
import type { BuildingId } from '../world/map'
import { damageAt, type RepairSite } from './survival'

function eatMeal(state: GameState, amount: number, used: string) {
  const gain = Math.min(amount, 100 - state.hero.needs.satiety)
  state.hero.needs.satiety += gain
  return used + ' — Ситість +' + Math.round(gain) + '%'
}

export function stoke(state: GameState) {
  const kind = fuel(state)
  if (!kind) return
  state.stock[kind]--
  const duration = burnHours(state, false)
  state.fireHours += duration
  return 'Ватра горітиме ще ' + Math.round(state.fireHours) + ' год.'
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
    writeChronicle(state, key === 'fortress' ? 'Двір замкнули. Постала гуцульська ґражда.' : `${dwelling[key].label}.`, state.hours, key === 'roof' || key === 'fortress' ? key : undefined)
    return
  }
  if (isFurnishingAction(key)) {
    finishFurnishing(state, key)
    return
  }
  const building = id as BuildingId
  if (buildings[building]?.phases[state.buildings[building]]?.action === key) {
    state.buildings[building]++
    if (building === 'komora') return 'Біля нової комори нявчить кіт. Зазирніть до нього.'
    if (building === 'shrine') state.honor += 3
    return
  }
  if (isFresh(key)) {
    const gains = serving(state, id, key)
    const n = state.hero.needs
    for (const stat of Object.keys(gains) as (keyof typeof gains)[]) n[stat] = Math.min(100, n[stat] + gains[stat])
    if (gains.health) state.damp = false
    return actions[key].name + '. Тепло розходиться по тілу.'
  }
  const output = harvestYield(state, id, key)
  transfer(state.stock, output)
  if (id === 'stove' && stoveBenefit(state).bonus) {
    for (const good of ovenGoods) if (output[good]) state.oven[good] = (state.oven[good] ?? 0) + output[good]!
  }
  const carpathian = state.family.spouseType === 'carpathian' ? 1 : 0
  switch (key) {
    case 'drawWater':
      if (id === 'barrel') state.barrelWater = Math.max(0, state.barrelWater - 2)
      break
    case 'removeFire':
      state.fireRemoved = true
      state.fireHours = 0
      return 'Старе багаття розібрано.'
    case 'packTent': state.camp = 'packed'; return 'Намет згорнуто. Тепер його можна взяти з собою.'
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
      state.bushes[bushIndex(id)] = state.hours + (berryYield(state.hours) === 4 ? 32 : 60)
      break
    case 'pickMushrooms':
      state.mushrooms[mushroomIndex(id)] = state.hours + (recentRain(state.hours) ? 12 : 48)
      break
    case 'plantApple': state.orchardReadyAt = state.hours + 120; break
    case 'pickApples':
      state.orchardReadyAt = state.hours + 96
      break
    case 'fuel': return stoke(state)
    case 'eat': {
      const kind = meal ?? food(state, id)
      if (!kind || !state.stock[kind]) break
      const value = mealValue(state, kind)
      const hot = fromOven(state, kind)
      if (hot && (kind === 'kulesha' || kind === 'banosh' || kind === 'bread')) state.oven[kind]!--
      state.stock[kind]--
      if (!food(state, 'table')) state.tableSet = false
      const { needs } = state.hero
      if (kind === 'berries') needs.rest = Math.min(100, needs.rest + 12)
      if (kind === 'kulesha' || kind === 'banosh' || kind === 'bread') needs.warmth = Math.min(100, needs.warmth + Math.round((kind === 'banosh' ? 16 : 8) * (hot ? 1.2 : 1)))
      if (kind === 'bread' || kind === 'banosh' || kind === 'kulesha') {
        needs.rest = Math.min(100, needs.rest + (kind === 'bread' ? 12 : kind === 'banosh' ? 8 : 3))
      }
      return eatMeal(state, value, goods[kind])
    }
    case 'heal': {
      const amount = healAmount(state)
      state.hero.needs.health += amount
      return 'Трави допомогли. Здоров’я +' + Math.round(amount) + '%'
    }
    case 'till': plot.stage = 'tilled'; break
    case 'sow': case 'sowCorn': case 'sowVegetables':
      plot.stage = 'sown'
      plot.crop = crops[key]
      plot.readyAt = state.hours + growHours[plot.crop]
      break
    case 'waterPlot': water(plot, state.hours); break
    case 'harvest': {
      delete plot.watered
      delete plot.crop
      plot.stage = 'tilled'
      plot.readyAt = 0
      const season = seasonKey(state.hours)
      if (state.market.harvestSeason !== season) state.market.harvests = 0
      state.market.harvestSeason = season
      state.market.harvests++
      break
    }
    case 'feedHay': delete state.survival.feedDue; state.survival.unfed = false; return 'Худобу нагодовано сіном.'
    case 'upgradeHouse':
      state.houseLevel = 2
      writeChronicle(state, 'Родина розбудувала хату. На новій підлозі ще пахне смолою.', state.hours, 'room')
      break
    case 'stoveWhitewash': case 'stoveTileBand': case 'stoveFullTile': {
      const old = stoveBenefit(state)
      state.stoveLevel = key === 'stoveWhitewash' ? 2 : key === 'stoveTileBand' ? 3 : 4
      state.stoveHours *= stoveBenefit(state).hours / old.hours
      state.honor += stoveBenefit(state).honor
      break
    }
    case 'lightStove': {
      const kind = fuel(state)
      if (kind) {
        state.stock[kind]--
        const duration = burnHours(state, true)
        state.stoveHours += duration
        return 'У печі вистачить жару ще на ' + Math.round(state.stoveHours) + ' год.'
      }
      break
    }
    case 'weave':
      state.honor += carpathian
      break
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
    case 'butcherPig':
      delete state.livestock.buyPig
      break
    case 'smokeMeat':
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
      return remaining ? `Споруду підлатано. Залишилося полагодити ще ${remaining}.` : 'Споруду відремонтовано.'
    }
  }
}
