import { reconcileMeals } from './hearth'
import { gain } from '../entities/mastery'
import type { GameState } from '../core/state'
import { food } from './actions'

export const visitorName = 'Петро Бойчук'
export const replies = {
  share: 'Почастувати з торби',
  greet: 'Привітати й розпитати про гори',
  turnAway: 'Відіслати гостя',
} as const
export type Reply = keyof typeof replies

export function answerGuest(state: GameState, reply: Reply, notify?: (text: string) => void): string | undefined {
  if (state.guest.phase !== 'waiting') return
  if (reply === 'share') {
    const meal = food(state)
    if (!meal) return
    state.stock[meal]--
    reconcileMeals(state)
    state.stock.wood += 4
    state.stock.flour += 3
    state.honor += 3
  } else if (reply === 'greet') {
    state.honor++
    state.stock.seed += 2
  } else {
    state.honor = Math.max(-100, state.honor - 2)
  }
  if (reply !== 'turnAway') gain(state.dynasty.skills, 'trade', 8, notify, state.hero.name)
  state.guest.phase = 'leaving'
  return reply === 'share' ? 'Петро подякував і залишив дерево й борошно.'
    : reply === 'greet' ? 'Петро залишив дві садивні бульби.' : 'Петро мовчки рушив додому.'
}
