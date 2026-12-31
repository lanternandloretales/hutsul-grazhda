import { seasonAt } from '../core/calendar'
import type { GameState } from '../core/state'
import { weatherAt } from '../core/weather'
import { gardenIds } from '../world/map'

export const crops = { sow: 'potato', sowVegetables: 'vegetables', sowCorn: 'corn' } as const
export const growHours = { potato: 16, vegetables: 14, corn: 18 }
export function water(plot: GameState['plots'][string], now: number) {
  if (plot.stage !== 'sown' || plot.watered || plot.readyAt <= now) return
  plot.watered = true
  plot.readyAt = now + (plot.readyAt - now) * .75
}
export function rainOnGarden(state: GameState) {
  for (const id of gardenIds) water(state.plots[id], state.hours)
}
export function berryYield(hours: number) {
  const season = seasonAt(hours)
  return season === 'Літо' ? 4 : season === 'Осінь' ? 2 : 0
}
export function recentRain(hours: number) {
  for (let i = 0; i <= 24; i++) {
    const weather = weatherAt(hours - i)
    if (weather === 'storm' || weather === 'rain') return true
  }
  return false
}
export function afterRain(state: GameState) {
  const now = state.hours
  for (let i = 0; i < state.mushrooms.length; i++) {
    state.mushrooms[i] = Math.min(state.mushrooms[i], now + 6 + i * 2)
  }
}
