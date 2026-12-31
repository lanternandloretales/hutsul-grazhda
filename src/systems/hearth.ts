import type { GameState } from '../core/state'
import type { Good, Meal, Supplies } from '../entities/inventory'

export const woodCapacity = (s: GameState) => s.buildings.woodshed ? 96 : 40
export const stoveBenefits = [
  { hours: 10, pace: 1, bonus: 0, rest: 0, honor: 0 },
  { hours: 12.5, pace: 1.2, bonus: .2, rest: 2, honor: 1 },
  { hours: 15, pace: 1.3, bonus: .2, rest: 3, honor: 3 },
  { hours: 18, pace: 1.4, bonus: .2, rest: 4, honor: 6 },
] as const
export const stoveBenefit = (s: GameState) => stoveBenefits[s.stoveLevel - 1]
// A third more heat per unit means 25% less timber for the same night.
export const burnHours = (s: GameState, stove: boolean) =>
  (stove ? stoveBenefit(s).hours * (s.houseLevel === 2 ? 1.2 : 1) : 8) * (s.buildings.woodshed ? 4/3 : 1)
export const cookingPace = (s: GameState, id: string, key: string) =>
  id === 'stove' && (key.startsWith('cook') || key === 'bake') ? stoveBenefit(s).pace : 1

function recipe(name: string, hours: number, cost: Supplies, main: Good, satiety: number, warmth: number, rest: number, health = 0) {
  return { name, hours, cost, main, satiety, warmth, rest, health }
}
export const freshMeals = {
  cookTea: recipe('Гарячий трав’яний чай', .25, { herbs: 1, water: 1 }, 'herbs', 0, 32, 16, 14),
  cookRichTea: recipe('Чай з афинами чи медом', .25, { herbs: 1, water: 1, berries: 1 }, 'herbs', 6, 40, 24, 22),
  cookUzvar: recipe('Ягідний узвар', .35, { water: 1, berries: 2 }, 'berries', 14, 24, 20),
  cookSweet: recipe('Солодка кулеша з афинами', .5, { water: 1, flour: 1, berries: 1 }, 'berries', 35, 14, 14),
  cookPotatoes: recipe('Бульба, печена в жару', 1, { potato: 2 }, 'potato', 30, 12, 5),
  cookStuffed: recipe('Бульба з грибами чи бринзою', .75, { potato: 2, mushrooms: 1 }, 'potato', 42, 16, 10),
  cookEggs: recipe('Варені яйця', .5, { eggs: 2, water: 1 }, 'eggs', 26, 6, 4),
  cookMushrooms: recipe('Печені білі гриби', .4, { mushrooms: 2 }, 'mushrooms', 24, 15, 8),
  cookCorn: recipe('Варені качани', .5, { corn: 2, water: 1 }, 'corn', 25, 12, 7),
  cookSoup: recipe('Гуцульська грибна юшка', 1, { water: 1, mushrooms: 2, potato: 1 }, 'mushrooms', 52, 35, 28, 6),
  cookStew: recipe('Тушкована капуста з корінням', .75, { vegetables: 2, water: 1 }, 'vegetables', 41, 24, 10),
}
export type FreshMeal = keyof typeof freshMeals
export const isFresh = (key: string): key is FreshMeal => Object.hasOwn(freshMeals, key)
export const fireRecipes = (Object.keys(freshMeals) as FreshMeal[]).filter(key => key !== 'cookSoup' && key !== 'cookStew')
export function serving(s: GameState, id: string, key: FreshMeal) {
  const { satiety, warmth, rest, health } = freshMeals[key]
  const factor = id === 'stove' ? 1 + stoveBenefit(s).bonus : 1
  return { satiety: Math.round(satiety * factor), warmth: Math.round(warmth * factor), rest, health }
}
export const ovenGoods = ['bread', 'kulesha', 'banosh'] as const
export const fromOven = (s: GameState, meal: Meal) =>
  (meal === 'bread' || meal === 'kulesha' || meal === 'banosh') && !!s.oven[meal]
export function reconcileMeals(s: GameState) {
  for (const key of ovenGoods) if (s.oven[key]) s.oven[key] = Math.min(s.oven[key]!, s.stock[key])
}
