import type { GameState } from '../core/state'
import { dayPartHours, weatherAt, type AtmospherePreview } from '../core/weather'
import { seasonAt, type Season } from '../core/calendar'
import type { Hand } from '../entities/dynasty'
import { isInteriorTarget } from '../systems/interior'
import { away } from '../systems/market'
import { elderLodges } from '../systems/elder'
import { isFestive } from './variants'

export function presence(state: GameState, preview: AtmospherePreview = {}, season: Season = seasonAt(state.hours)) {
  const hour = preview.time ? dayPartHours[preview.time] : state.hours % 24
  const weather = preview.weather ?? weatherAt(state.hours, season)
  const storm = weather === 'storm'
  const sheltered = storm || season === 'Зима' || hour < 6 || hour >= 20
  const rest = sheltered || hour < 8 || hour >= 18 || weather === 'rain' || weather === 'snow'
  const inside = (hand: Hand) => rest || (hand.job ? isInteriorTarget(hand.job.target) : isFestive(state))
  const spouse = state.family.spouse && !away(state,'spouse') ? inside(state.dynasty.spouse) ? 'room' : 'yard' : undefined
  const elderInside = elderLodges(state) && !state.elder.visit && (rest || isFestive(state))
  return { hour, season, weather, storm, sheltered, inside, spouse, elderInside }
}
export type Presence = ReturnType<typeof presence>
