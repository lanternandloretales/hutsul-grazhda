import type { GameState } from '../core/state'
import { goods, type Good } from '../entities/inventory'

type Offer = { buy?: number; sell?: number }
export const market = {
  corn: { buy: 2 }, flour: { buy: 4 }, bread: { buy: 4, sell: 1.5 }, potato: { buy: 4, sell: 1.5 },
  apples: { buy: 3, sell: 1 }, driedApples: { buy: 4, sell: 1.5 },
  milk: { buy: 3, sell: 1 }, eggs: { buy: 2, sell: .5 }, cheese: { buy: 5, sell: 2 },
  honey: { buy: 4, sell: 1.75 }, smokedMeat: { buy: 6, sell: 2.5 }, salt: { buy: 2 },
  berries: { sell: .75 }, mushrooms: { sell: 1.5 }, hay: { sell: .5 }, wool: { buy: 4, sell: 1 },
  linen: { buy: 4 }, lizhnyk: { sell: 7 }, leather: { buy: 5, sell: 2 },
  logs: { buy: 3 }, wood: { buy: 2 }, stone: { buy: 2 }, nails: { buy: 2 }, tools: { buy: 7 },
} satisfies Partial<Record<Good, Offer>>

export type MarketGood = keyof typeof market
export type Deal = 'buy' | 'sell'
export const marketGoods = Object.keys(market) as MarketGood[]

export function marketPrice(state: GameState, good: MarketGood, deal: Deal) {
  const price = (market[good] as Offer)[deal]
  if (price === undefined) return
  return price + (deal === 'sell' && state.family.spouseType === 'steppe' ? 1 : 0)
}

export function trade(state: GameState, good: MarketGood, deal: Deal) {
  const price = marketPrice(state, good, deal)
  if (price === undefined) return
  if (deal === 'buy') {
    if (state.money < price) return 'Бракує грошей для обміну.'
    state.money -= price
    state.stock[good]++
    if (good === 'tools') state.furnishings.gear = 1
  } else {
    if (!state.stock[good]) return 'Цього товару немає в запасах.'
    state.money += price
    state.stock[good]--
  }
  return `${deal === 'buy' ? 'Придбано' : 'Продано'} · ${goods[good].toLowerCase()}`
}
