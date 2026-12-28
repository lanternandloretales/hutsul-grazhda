import type { GameState } from '../core/state'
import { transfer } from '../entities/inventory'
import { seasonKey } from '../core/calendar'
import { actionPrice, boulderIndex, bushIndex, food, fuel, getCost, mushroomIndex, treeIndex, type ActionKey } from './actions'
import { isLivestockAction } from './animals'
import { buildings, dwellingPhase, hayCapacity } from './construction'
import { finishFurnishing, isFurnishingAction } from './interior'
import type { BuildingId } from '../world/map'

export function stoke(state: GameState) {
  const kind = fuel(state)
  if (!kind) return
  state.stock[kind]--
  const duration = kind === 'wood' ? 8 : 3
  state.fireHours += duration
  return `Вогнище · ${kind === 'wood' ? '−1 Дрова' : '−1 Хмиз'} · +${duration} год тепла`
}

export function finish(state: GameState, id: string, key: ActionKey) {
  const plot = state.plots[id]
  transfer(state.stock, getCost(key), -1)
  state.money -= actionPrice(key)
  if (isLivestockAction(key)) {
    state.livestock[key] = state.hours
    return
  }
  if (plot && dwellingPhase(key)) {
    plot.stage = key
    if (key === 'fortress') state.houseLevel = 2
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
  const steppe = state.family.spouseType === 'steppe' ? 1 : 0
  const polissia = state.family.spouseType === 'polissia' ? 1 : 0
  const carpathian = state.family.spouseType === 'carpathian' ? 1 : 0
  switch (key) {
    case 'chop':
      if (plot) plot.stage = 'stump'
      else state.trees[treeIndex(id)] = 'stump'
      transfer(state.stock, { logs: 3, wood: 2 })
      break
    case 'uproot':
      if (plot) plot.stage = 'rocks'
      else state.trees[treeIndex(id)] = 'cleared'
      state.stock.wood += 2
      break
    case 'clear':
      if (plot) {
        plot.stage = 'empty'
        state.stock.stone += 8
      } else {
        state.boulders[boulderIndex(id)] = true
        state.stock.stone += 3
      }
      break
    case 'forage':
      state.bushes[bushIndex(id)] = state.hours + 72
      transfer(state.stock, { berries: 3 + polissia, herbs: 1 + polissia, brush: 2 })
      break
    case 'pickMushrooms':
      state.mushrooms[mushroomIndex(id)] = state.hours + 48
      state.stock.mushrooms += 3 + polissia
      break
    case 'plantApple': state.orchardReadyAt = state.hours + 120; break
    case 'pickApples':
      state.orchardReadyAt = state.hours + 96
      state.stock.apples += 5
      break
    case 'split': state.stock.wood += 3; break
    case 'fuel': return stoke(state)
    case 'eat': {
      const kind = food(state, id)
      if (!kind) break
      state.stock[kind]--
      state.hero.needs.satiety += kind === 'berries' ? 13 : 23
      break
    }
    case 'heal': state.hero.needs.health += 22; break
    case 'till': plot.stage = 'tilled'; break
    case 'sow':
      plot.stage = 'sown'
      plot.readyAt = state.hours + 36
      break
    case 'harvest':
      plot.stage = 'tilled'
      plot.readyAt = 0
      transfer(state.stock, { potato: 9, seed: 2 })
      const season = seasonKey(state.hours)
      if (state.market.harvestSeason !== season) state.market.harvests = 0
      state.market.harvestSeason = season
      state.market.harvests++
      break
    case 'gatherHay': state.stock.hay = Math.min(hayCapacity, state.stock.hay + hayCapacity / 2 + steppe); break
    case 'drawWater': state.stock.water += 2; break
    case 'upgradeHouse': state.houseLevel = 2; break
    case 'stoveWhitewash': state.stoveLevel = 2; break
    case 'stoveTileBand': state.stoveLevel = 3; break
    case 'stoveFullTile': state.stoveLevel = 4; break
    case 'lightStove': {
      const kind = fuel(state)
      if (kind) {
        state.stock[kind]--
        const duration = (kind === 'wood' ? 10 : 4) + state.stoveLevel - 1
        state.stoveHours += duration
        return `Піч · ${kind === 'wood' ? '−1 Дрова' : '−1 Хмиз'} · +${duration} год тепла`
      }
      break
    }
    case 'bake': state.stock.bread += 2; break
    case 'spin': state.stock.yarn += 2; break
    case 'weave':
      state.stock.lizhnyk += 1 + carpathian
      state.honor += carpathian
      break
    case 'millFlour': state.stock.flour += 3; break
    case 'collectHoney':
      state.stock.honey += state.buildings.apiary === 2 ? 3 : 1
      state.produceReadyAt[key] = state.hours + 48
      break
    case 'collectEggs':
      state.stock.eggs += 2
      state.produceReadyAt[key] = state.hours + 24
      break
    case 'milkAnimals':
      state.stock.milk += 2 + steppe
      state.produceReadyAt[key] = state.hours + 24
      break
    case 'shearSheep':
      state.stock.wool += 3
      state.produceReadyAt[key] = state.hours + 72
      break
    case 'makeCheese': state.stock.cheese += 2; break
    case 'dryApples': state.stock.driedApples += 2; break
    case 'makeTools':
      state.stock.tools++
      state.furnishings.gear = 1
      break
  }
}
