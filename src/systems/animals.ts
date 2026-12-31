import { weatherAt } from '../core/weather'
import { seasonAt } from '../core/calendar'
import { writeChronicle } from '../core/chronicle'
import { normalizeName, nameLimit } from '../entities/person'
import type { GameState } from '../core/state'
import type { SpriteKey } from '../render/assetPaths'
import { buildingSites, home, type BuildingId, type Point } from '../world/map'

interface LivestockOffer {
  name: string
  resident: string
  hours: number
  price: number
  sprite: SpriteKey
  young?: SpriteKey
  site: BuildingId
  level: number
  offset: Point
}

export const livestockOffers = {
  buySheep: { name: 'Придбати овець', resident: 'Вівці', hours: 1, price: 16, sprite: 'sheep', young: 'lamb', site: 'stable', level: 2, offset: { x: -1.65, y: 1.45 } },
  buyGoat: { name: 'Придбати кіз', resident: 'Кози', hours: 1, price: 14, sprite: 'goat', young: 'kid_goat', site: 'stable', level: 2, offset: { x: .15, y: 1.65 } },
  buyCow: { name: 'Придбати корів', resident: 'Корови', hours: 1, price: 30, sprite: 'cow', young: 'calf', site: 'stable', level: 3, offset: { x: 1.95, y: 1.25 } },
  buyPig: { name: 'Придбати свиней', resident: 'Свині', hours: 1, price: 18, sprite: 'pig', young: 'piglet', site: 'stable', level: 3, offset: { x: 1.8, y: 2.8 } },
  buyHorse: { name: 'Придбати гуцульських коней', resident: 'Гуцульські коні', hours: 1, price: 38, sprite: 'hutsul_horse', young: 'foal', site: 'stable', level: 3, offset: { x: -.1, y: 3.1 } },
  buyHen: { name: 'Придбати курей', resident: 'Кури', hours: 1, price: 8, sprite: 'hen', young: 'chicks', site: 'coop', level: 1, offset: { x: -.55, y: 1.35 } },
  buyRooster: { name: 'Придбати півня', resident: 'Півень', hours: 1, price: 6, sprite: 'rooster', site: 'coop', level: 1, offset: { x: .55, y: 1.15 } },
  buyGoose: { name: 'Придбати гусей', resident: 'Гуси', hours: 1, price: 10, sprite: 'goose', young: 'goslings', site: 'coop', level: 1, offset: { x: 1.55, y: .75 } },
  buyDog: { name: 'Взяти пса із цуценям', resident: 'Сторожовий пес', hours: 1, price: 10, sprite: 'shepherd_dog', young: 'puppy', site: 'kennel', level: 1, offset: { x: .95, y: .85 } },
  adoptCat: { name: 'Прихистити кота', resident: 'Кіт-оберіг', hours: .5, price: 0, sprite: 'cat_walk', site: 'komora', level: 1, offset: { x: 1, y: 1.1 } },
} satisfies Record<string, LivestockOffer>

export type LivestockAction = keyof typeof livestockOffers
export const livestockActions = Object.keys(livestockOffers) as LivestockAction[]

export function isLivestockAction(action: string): action is LivestockAction {
  return Object.hasOwn(livestockOffers, action)
}

export const isNight = (hours: number) => hours % 24 < 6 || hours % 24 >= 20
export const gateOpen = (state: GameState) => state.buildings.gate > 0 && (state.gateOverride ?? !isNight(state.hours))

export function wolfRisk(state: GameState) {
  if (state.livestock.buyDog !== undefined && !gateOpen(state) && state.buildings.gate && !state.survival.damage.gate) return 0
  return .18 * yardProtection(state)
}

export function yardProtection(state: GameState) {
  const damage = state.survival.damage.gate ?? 0
  const fenceLevel = Math.max(0, Math.max(state.buildings.gate, state.plots.cabin.stage === 'fortress' ? 2 : 0) - damage)
  const fenceProtection = 1 - fenceLevel * (gateOpen(state) ? .08 : .20)
  const dogProtection = state.livestock.buyDog === undefined ? 1 : .4
  const catProtection = state.livestock.adoptCat === undefined ? 1 : .85
  return fenceProtection * dogProtection * catProtection
}

export function nightVisit(state: GameState, bear = false) {
  const prey = livestockActions.filter(key => key !== 'buyDog' && key !== 'adoptCat' && state.livestock[key] !== undefined)
  const day = Math.floor(state.hours / 24)
  const roll = (Math.imul(day + (bear ? 1738 : 1841), 2654435761) >>> 0) / 2 ** 32
  if (!prey.length || roll >= (bear ? .62 * yardProtection(state) : wolfRisk(state))) return
  const lost = prey[day % prey.length]
  delete state.livestock[lost]
  return lost
}

interface Animal {
  sprite: SpriteKey
  center: Point
  size: number
  roam: Point
  shelter?: BuildingId
}

const pack = (adult: Animal, young: SpriteKey): Animal[] => [
  adult, { ...adult, sprite: young, size: adult.size * .62, center: { x: adult.center.x + .58, y: adult.center.y + .4 } },
]

const domesticFlocks = livestockActions.filter(action => action !== 'adoptCat').map(action => {
  const offer: LivestockOffer = livestockOffers[action]
  const base = buildingSites[offer.site]
  const size = offer.site === 'coop' ? 25 : offer.site === 'kennel' ? 34 : offer.level === 3 ? 48 : 36
  const adult = {
    sprite: offer.sprite, size, shelter: offer.site, center: { x: base.x + offer.offset.x, y: base.y + offer.offset.y },
    roam: offer.site === 'kennel' ? { x: .65, y: .45 } : { x: .4, y: .35 },
  }
  return { action, animals: offer.young ? pack(adult, offer.young) : [adult] }
})

const catViews = {
  cat_walk: { sprite: 'cat_walk', center: { x: buildingSites.komora.x + 1.5, y: buildingSites.komora.y + 1.3 }, size: 19, roam: { x: 1.1, y: .65 } },
  cat_hunt: { sprite: 'cat_hunt', center: { x: buildingSites.komora.x + .7, y: buildingSites.komora.y + .85 }, size: 18, roam: { x: .6, y: .4 } },
  cat_ward: { sprite: 'cat_ward', center: { x: home.x + 2.3, y: home.y + 1.2 }, size: 21, roam: { x: .1, y: .1 } },
} satisfies Record<string, Animal>

export function catActivity(state: GameState, hour = state.hours % 24, winter = seasonAt(state.hours) === 'Зима', storm = weatherAt(state.hours) === 'storm') {
  if (state.livestock.adoptCat === undefined) return undefined
  if (catAlarm(state)) return 'cat_ward'
  if (isNight(hour) || winter || storm) {
    return ['roof','fortress'].includes(state.plots.cabin.stage) ? 'cat_sleep' : 'cat_ward'
  }
  if (hour >= 16) return 'cat_hunt'
  if (hour >= 11 && hour < 15 && ['roof', 'fortress'].includes(state.plots.cabin.stage)) return 'cat_sleep'
  return 'cat_walk'
}

export const animalViews: Animal[] = [...domesticFlocks.flatMap(flock => flock.animals), ...Object.values(catViews)]

export function visibleAnimals(state: GameState, hour = state.hours % 24, winter = seasonAt(state.hours) === 'Зима', storm = weatherAt(state.hours) === 'storm') {
  const sheltered = isNight(hour) || winter
  const visible: Animal[] = []
  for (const { action, animals } of domesticFlocks) {
    const acquired = state.livestock[action]
    if (acquired === undefined || (action === 'buyDog' ? storm : sheltered)) continue
    visible.push(animals[0])
    if (!animals[1]) continue
    const rooster = state.livestock.buyRooster
    if (action === 'buyHen' && rooster === undefined) continue
    const pairedAt = action === 'buyHen' ? Math.max(acquired, rooster!) : acquired
    const age = (state.hours - pairedAt) % (14 * 24)
    if (action === 'buyDog' ? state.hours - acquired < 5 * 24 : age >= 48 && age < 7 * 24) visible.push(animals[1])
  }
  const cat = catActivity(state, hour, winter, storm)
  if (cat && cat !== 'cat_sleep') visible.push(catViews[cat])
  else if (!cat && state.buildings.komora && !sheltered && !storm) visible.push(catViews.cat_walk)
  return visible
}

export function nameCat(state: GameState, input: string) {
  const name = normalizeName(input)
  if (state.livestock.adoptCat === undefined || state.cat.name || !name || name.length > nameLimit || /[\u0000-\u001f\u007f]/.test(name)) return false
  state.cat.name = name
  writeChronicle(state, 'Тепер у коморі є вусатий сторож. Його звати ' + name + '.')
  return true
}

export function catAlarm(state: GameState) {
  const since = state.livestock.adoptCat
  return since !== undefined && !!state.cat.name && !state.cat.choice && state.hours >= Math.floor(since / 24) * 24 + 3 * 24 + 23
}

export function answerCat(state: GameState, choice: 'guard' | 'follow') {
  if (!catAlarm(state)) return
  state.cat.choice = choice
  if (choice === 'guard') state.honor += 3
  else state.stock.corn += 6
  const line = state.cat.name + (choice === 'guard'
    ? ' прогнав мишей з комори. Зранку й сусіди позатуляли шпарини у своїх засіках. Честь +3.'
    : ' привів мене до сухої ніші під каменем. Там у глечику вціліло зерно. Кукурудза +6.')
  writeChronicle(state, line)
  return line
}
