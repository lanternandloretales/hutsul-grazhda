import { road, travelKit } from './journey'
import { writeChronicle } from '../core/chronicle'
import { gain, tier, kitchenTier } from '../entities/mastery'
import { calendarYear, seasonAt, seasonKey } from '../core/calendar'
import type { GameState } from '../core/state'
import { goods, type Good } from '../entities/inventory'
import { reconcileMeals, woodCapacity } from './hearth'
import { hayCapacity } from './construction'
import { livestockOffers, type LivestockAction } from './animals'

type Offer = { buy?: number; sell?: number }
export const market = {
  corn: { buy: 2, sell: 1 }, flour: { buy: 4, sell: 2 }, bread: { buy: 4, sell: 1.5 },
  potato: { buy: 4, sell: 1.5 }, seed: { buy: 3, sell: 1.5 },
  apples: { buy: 3, sell: 1 }, driedApples: { buy: 4, sell: 1.5 },
  milk: { buy: 3, sell: 1 }, eggs: { buy: 2, sell: .5 }, cheese: { buy: 5, sell: 2 },
  honey: { buy: 4, sell: 1.75 }, smokedMeat: { buy: 6, sell: 2.5 }, salt: { buy: 3, sell: 1 },
  berries: { sell: 2 }, herbs: { sell: .75 }, mushrooms: { sell: 1 }, hay: { buy: 2, sell: .5 }, wool: { buy: 4, sell: 1 },
  linen: { buy: 4, sell: 2 }, lizhnyk: { buy: 14, sell: 5 }, leather: { buy: 5, sell: 2 },
  wood: { buy: 3, sell: 1.25 }, stone: { buy: 2 }, nails: { buy: 3, sell: 1 },
  rope: { buy: 3, sell: 1 }, tools: { buy: 7, sell: 3 }, tiles: { buy: 8 },
} satisfies Partial<Record<Good, Offer>>

export type MarketGood = keyof typeof market
export type Deal = 'buy' | 'sell'
export type MarketSource = 'merchant' | 'fair'
export const errands = { bread: 'Купити хліб', salt: 'Купити сіль', hay: 'Купити сіно', wool: 'Продати вовну' } as const
export type Errand = keyof typeof errands
export const honorRate = (state: GameState) => Math.max(-.15, Math.min(.15, state.honor / 150))
export type Traveler = 'hero' | 'spouse' | number
export const marketGoods = Object.keys(market) as MarketGood[]
export const marketSources = ['merchant', 'fair'] as const
export const fairAnimals = (Object.keys(livestockOffers) as LivestockAction[]).filter(action => action !== 'adoptCat')

export interface MarketState {
  demand?: number
  tradedAt?: number
  merchantSeason: number
  merchantUntil: number
  harvestSeason: number
  harvests: number
  trip?: { load?: number; errand?: Errand; traveler: Traveler; arrivesAt: number; returnsAt: number }
}

export const startingMarket = (): MarketState => ({ merchantSeason: 0, merchantUntil: 0, harvestSeason: 0, harvests: 0 })

const merchantStock = {
  Весна: ['corn', 'linen'],
  Літо: ['linen', 'eggs'],
  Осінь: ['potato', 'driedApples', 'leather'],
  Зима: ['smokedMeat', 'rope'],
} satisfies Record<ReturnType<typeof seasonAt>, MarketGood[]>

export function offersAt(state: GameState, source: MarketSource): MarketGood[] {
  return source === 'fair' ? marketGoods
    : ['wood', 'hay', 'seed', 'berries', 'herbs', 'mushrooms', 'salt', 'nails', 'stone', 'flour', 'cheese', 'honey', 'wool', 'lizhnyk', ...merchantStock[seasonAt(state.hours)]]
}

export function openMarket(state: GameState, source: MarketSource) {
  if (source === 'merchant') return state.market.merchantUntil > state.hours
  const trip = state.market.trip
  return !!trip && trip.arrivesAt <= state.hours && trip.returnsAt > state.hours
}

export function inviteMerchant(state: GameState) {
  state.market.merchantSeason = seasonKey(state.hours)
  state.market.merchantUntil = state.hours + 72
}

export function updateMarket(state: GameState, notify: (message: string) => void) {
  if (state.hours >= 4 * 24 + 8 && state.market.merchantSeason !== seasonKey(state.hours)) {
    inviteMerchant(state)
  }
  const trip = state.market.trip
  if (!trip) return
  if (state.hours >= trip.returnsAt) {
    delete state.market.trip
    notify(trip.traveler === 'hero' ? 'Мандрівка скінчилася. Ви знову вдома.' : 'Рідні повернулися з ярмарку.')
  } else if (state.hours >= trip.arrivesAt && trip.errand) {
    const good = trip.errand
    delete trip.errand
    const result = tradeLot(state,good,good === 'wool' ? 'sell' : 'buy',notify)
    const person = travelers(state).find(p => p.id === trip.traveler)
    const message = (person?.name ?? 'Родина') + ' на ярмарку. ' + result
    notify(message)
    writeChronicle(state,message)
  } else if (state.hours >= trip.arrivesAt && state.hours - trip.arrivesAt < 1 / 60 - 1e-8) {
    notify('Ярмарок уже гуде. Зазирніть у «Світ», щоб поторгуватися.')
  }
}

export function travelers(state: GameState): { id: Traveler; name: string }[] {
  const party: { id: Traveler; name: string }[] = [{ id: 'hero', name: state.hero.name }]
  if (state.family.spouse) party.push({ id: 'spouse', name: state.family.spouse })
  state.family.children.forEach((child, index) => {
    if (index !== state.dynasty.currentHeir && state.hours - child.bornAt >= 14 * 365 * 24) party.push({ id: index, name: child.name })
  })
  return party
}

export const fairTravelHours = (state: GameState) => (seasonAt(state.hours) === 'Зима' ? 48 : 24) * travelKit(state).duration
export const away = (state: GameState, traveler: Traveler) =>
  state.market.trip?.traveler === traveler && state.hours < state.market.trip.returnsAt

export function departForFair(state: GameState, traveler: Traveler, errand?: Errand) {
  if (!state.elder.endorsed) return 'Дід ще має познайомити вас із громадою.'
  if (state.market.trip) return 'Подорож на ярмарок уже триває.'
  const person = travelers(state).find(entry => entry.id === traveler)
  if (!person) return 'Цей член родини ще не може вирушити сам.'
  const duration = fairTravelHours(state)
  const minute = Math.round(state.hours * 60)
  state.market.trip = { traveler, load:travelKit(state).load, errand: traveler === 'hero' ? undefined : errand, arrivesAt: (minute + duration * 30) / 60, returnsAt: (minute + duration * 60) / 60 }
  return `${person.name} вирушає на ярмарок. Дорога в обидва боки займе ${duration} год. ${road(state)}`
}

const crops: MarketGood[] = ['corn', 'flour', 'potato', 'seed', 'apples', 'hay', 'berries', 'mushrooms']
const priceSteps = (value: number) => Math.max(.25, Math.round(value * 4) / 4)
function trader(state: GameState, source: MarketSource) {
  const id = source === 'fair' ? state.market.trip?.traveler : 'hero'
  if (id === 'spouse') return { skills: state.dynasty.spouse.skills, name: state.family.spouse }
  if (typeof id === 'number') return { skills: state.dynasty.children[id].hand.skills, name: state.family.children[id].name }
  return { skills: state.dynasty.skills, name: state.hero.name }
}
function sold(state: GameState, source: MarketSource, notify?: (text: string) => void) {
  const { skills, name } = trader(state, source)
  gain(skills, 'trade', 4, notify, name)
}

// A shared cash budget recovers gradually, even between visits. Barter remains available.
export function demand(state: GameState) {
  const { demand = 72, tradedAt = 0 } = state.market
  return Math.min(72, demand + Math.floor((state.hours - tradedAt) / 3) / 4)
}

export function marketPrice(state: GameState, good: MarketGood, deal: Deal, source: MarketSource = 'merchant') {
  const price = (market[good] as Offer)[deal]
  if (price === undefined) return
  const season = seasonAt(state.hours)
  const winterDemand = season === 'Зима' && ['wood', 'wool', 'lizhnyk', 'smokedMeat'].includes(good) ? .25 : 0
  const harvest = [0, -.12, .16][calendarYear(state.hours) % 3]
  const localHarvest = state.market.harvestSeason === seasonKey(state.hours) ? Math.min(.15, state.market.harvests * .025) : 0
  const cropSupply = crops.includes(good) ? harvest + (season === 'Осінь' ? -.2 : season === 'Зима' ? .2 : 0) - localHarvest : 0
  const reputation = honorRate(state) + .05 * tier(trader(state, source).skills.trade)
  const base = 1 + winterDemand + cropSupply
  const steppe = deal === 'sell' && state.family.spouseType === 'steppe' ? 1 : 0
  const offer = market[good] as Offer
  const buying = offer.buy === undefined ? undefined : Math.max(offer.sell === undefined ? .25 : 1.5, priceSteps(offer.buy * (base - reputation)))
  if (deal === 'buy') return buying
  const quality = ['lizhnyk','tools','linen','cheese','bread','smokedMeat'].includes(good) ? .05 * kitchenTier(state) : 0
  const selling = priceSteps(price * (base + reputation + quality))
  return (buying === undefined ? selling : Math.min(selling, buying - 1.25)) + steppe
}

export function tradeLot(state:GameState, good:MarketGood, deal:Deal, notify?: (message:string) => void) {
  const count = state.market.trip?.load ?? 1
  const before = state.stock[good]
  let result
  for (let i=0; i<count; i++) {
    const old = state.stock[good]
    result = trade(state,'fair',good,deal,notify)
    if (old === state.stock[good]) break
  }
  const amount = Math.abs(state.stock[good]-before)
  return amount ? (deal === 'buy' ? 'Придбано' : 'Продано') + ' — ' + goods[good] + ' × ' + amount : result
}

export function trade(state: GameState, source: MarketSource, good: MarketGood, deal: Deal, notify?: (text: string) => void) {
  if (!openMarket(state, source) || !offersAt(state, source).includes(good)) return 'Ця пропозиція недоступна.'
  const price = marketPrice(state, good, deal, source)
  if (price === undefined) return
  if (deal === 'buy') {
    if (state.money < price) return 'Бракує грошей для обміну.'
    if (good === 'wood' && state.stock.wood >= woodCapacity(state)) return 'У стосі більше немає місця.'
    if (good === 'hay' && state.stock.hay >= hayCapacity) return 'Стіг повний.'
    state.money -= price
    receive(state, good, 1)
  } else {
    if (!state.stock[good]) return 'Цього товару немає в запасах.'
    const budget = demand(state)
    if (budget < price) return 'Торговці вичерпали гроші. Спробуйте бартер або поверніться згодом.'
    state.market.demand = budget - price
    state.market.tradedAt = Math.floor(state.hours / 3) * 3
    state.money += price
    state.stock[good]--
    reconcileMeals(state)
  }
  sold(state, source, notify)
  return `${deal === 'buy' ? 'Придбано' : 'Продано'} — ${goods[good].toLowerCase()}`
}

function receive(state: GameState, good: MarketGood, amount: number) {
  state.stock[good] += amount
  if (good === 'tools') state.furnishings.gear = 1
}

export function barterCost(state: GameState, give: MarketGood, take: MarketGood, amount: number, source: MarketSource = 'merchant') {
  if (give === take || !Number.isInteger(amount) || amount < 1 || amount > 20) return
  const bid = marketPrice(state, give, 'sell', source)
  const ask = marketPrice(state, take, 'buy', source)
  if (bid === undefined || ask === undefined) return
  return Math.ceil(ask * amount / bid)
}

export function barter(state: GameState, source: MarketSource, give: MarketGood, take: MarketGood, amount: number, notify?: (text: string) => void) {
  const offers = offersAt(state, source)
  if (!openMarket(state, source) || !offers.includes(give) || !offers.includes(take)) return 'Ця пропозиція недоступна.'
  const cost = barterCost(state, give, take, amount, source)
  if (cost === undefined) return 'Виберіть різні товари й кількість від 1 до 20.'
  if (state.stock[give] < cost) return 'Бракує товару для бартеру.'
  if (take === 'wood' && state.stock.wood + amount > woodCapacity(state)) return 'У стосі замало місця.'
  if (take === 'hay' && state.stock.hay + amount > hayCapacity) return 'Стіг не вмістить стільки сіна.'
  state.stock[give] -= cost
  reconcileMeals(state)
  receive(state, take, amount)
  sold(state, source, notify)
  return `Обмін −${cost} ${goods[give]}, +${amount} ${goods[take]}`
}

export function animalPrice(state: GameState, action: LivestockAction) {
  const season = seasonAt(state.hours)
  const modifier = (season === 'Зима' ? .15 : season === 'Осінь' ? -.1 : 0) -
    Math.max(-.15, Math.min(.15, state.honor / 150)) - .05 * tier(trader(state, 'fair').skills.trade)
  return priceSteps(livestockOffers[action].price * (1 + modifier))
}

export function animalBlock(state: GameState, action: LivestockAction) {
  const offer = livestockOffers[action]
  if (!openMarket(state, 'fair') || action === 'adoptCat') return 'Худобу можна придбати на ярмарку.'
  if (state.livestock[action] !== undefined) return 'Ви вже їх придбали.'
  if (state.buildings[offer.site] < offer.level) return 'Спершу підготуйте місце для худоби.'
  if (state.money < animalPrice(state, action)) return 'Бракує грошей.'
}

export function buyAnimal(state: GameState, action: LivestockAction, notify?: (text: string) => void) {
  const reason = animalBlock(state, action)
  if (reason) return reason
  state.money -= animalPrice(state, action)
  state.livestock[action] = state.hours
  sold(state, 'fair', notify)
  return `До господарства привезено — ${livestockOffers[action].resident}`
}
