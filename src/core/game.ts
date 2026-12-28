import { calendar, seasonAt, secondsPerDay } from './calendar'
import { weatherAt } from './weather'
import type { GameState } from './state'
import { actions, blocked, needsTorch, sitePosition, sites, torchFuel, type ActionKey } from '../systems/actions'
import { finish, stoke } from '../systems/homestead'
import { distance, entrance, fire, guestPlace, heroStart, mapSize, route, trees, type Point } from '../world/map'
import { walkPath } from '../world/navigation'
import type { Order } from '../entities/person'
import { isNight } from '../systems/animals'
import { hasInterior, hasShelter } from '../systems/construction'
import { wildlifeEncounterAtHour } from '../systems/wildlife'

const step = 1 / 60
const clamp = (value: number) => Math.min(100, Math.max(0, value))
type Notice = (message: string) => void

export function order(state: GameState, target: string, action: ActionKey): string | undefined {
  const reason = blocked(state, target, action)
  if (reason) return reason
  const queue = state.hero.queue
  if (queue.length >= 12) return 'Черга заповнена.'
  if (queue.some(job => job.action === action && job.target === target && !job.automatic) && action !== 'split' && action !== 'fuel') {
    return 'Цей наказ уже в черзі.'
  }
  if (queue[0]?.automatic) queue.shift()
  queue.push({ action, target, progress: 0, automatic: false })
}

function routine(state: GameState): Order | undefined {
  const { needs } = state.hero
  const shelter = hasShelter(state.plots.cabin.stage) ? 'cabin' : 'tent'
  const tryOrder = (target: string, action: ActionKey): Order | undefined =>
    blocked(state, target, action) ? undefined : { target, action, progress: 0, automatic: true }
  if (needs.satiety < 43) {
    const meal = tryOrder(shelter, 'eat')
    if (meal) return meal
    const index = state.bushes.findIndex(readyAt => readyAt <= state.hours)
    if (index >= 0) return tryOrder(`bush-${index}`, 'forage')
  }
  if (needs.warmth < 52) {
    const warm = tryOrder('fire', 'warm')
    if (warm) return warm
    if (state.stock.logs > 0 && (!needsTorch(state, 'fire', 'split') || state.torchHours > 0 || torchFuel(state))) return tryOrder('fire', 'split')
    const index = state.trees.indexOf('tree')
    if (index >= 0 && (!needsTorch(state, `tree-${index}`, 'chop') || state.torchHours > 0 || torchFuel(state))) {
      return tryOrder(`tree-${index}`, 'chop')
    }
  }
  if (needs.rest < 38) return tryOrder(shelter, 'sleep')
  if (needs.health < 55) return tryOrder(shelter, 'heal')
}

interface Movement { destination?: Point; path: Point[] }
function walk(position: Point, destination: Point, movement: Movement, stride: number): boolean {
  if (movement.destination !== destination) {
    movement.destination = destination
    movement.path = route(position, destination)
  }
  return followPath(position, movement.path, stride)
}

function followPath(position: Point, path: Point[], stride: number): boolean {
  const next = path[0]
  if (!next) return true
  const remaining = distance(position, next)
  if (remaining <= stride) {
    Object.assign(position, next)
    path.shift()
    return path.length === 0
  }
  position.x += (next.x - position.x) * stride / remaining
  position.y += (next.y - position.y) * stride / remaining
  return false
}

export function createLoop(notify: Notice) {
  let remainder = 0
  let manualPath: Point[] = []
  const heroPath: Movement = { path: [] }
  const guestPath: Movement = { path: [] }
  return {
    get moving() { return manualPath.length > 0 },
    reset() {
      remainder = 0
      manualPath = []
      heroPath.destination = guestPath.destination = undefined
    },
    move(state: GameState, destination: Point, painted: boolean) {
      manualPath = walkPath(state, destination, painted)
      heroPath.destination = undefined
      return manualPath.at(-1)
    },
    stopMoving() { manualPath = [] },
    advance(state: GameState, seconds: number) {
      if (!state.speed || state.wildlifeEncounter) return
      remainder += seconds * 24 / secondsPerDay * state.speed
      while (remainder + 1e-9 >= step && !state.wildlifeEncounter) {
        remainder = Math.max(0, remainder - step)
        tick(state, heroPath, guestPath, manualPath, notify)
      }
    },
  }
}

function tick(state: GameState, heroPath: Movement, guestPath: Movement, manualPath: Point[], notify: Notice) {
  const previousTime = state.hours
  const previousHour = Math.floor(previousTime % 24)
  const wasNight = isNight(state.hours)
  state.hours = (Math.round(state.hours * 60) + 1) / 60
  const { hero, guest } = state
  const hour = state.hours % 24
  const night = isNight(state.hours)
  if (night !== wasNight) state.gateOverride = null
  const currentHour = Math.floor(hour)
  if (currentHour !== previousHour) {
    const encounter = wildlifeEncounterAtHour(state, currentHour)
    if (encounter) state.wildlifeEncounter = encounter
    if (currentHour === 0 && seasonAt(previousTime) !== seasonAt(state.hours)) regrowForest(state)
  }
  const weather = weatherAt(state.hours)
  state.fireHours = Math.max(0, state.fireHours - step)
  state.stoveHours = Math.max(0, state.stoveHours - step)
  state.torchHours = Math.max(0, state.torchHours - step)
  if (!state.stock.wetWood) state.woodDrying = 0
  if (state.stock.wetWood && weather !== 'rain') {
    state.woodDrying += step
    if (state.woodDrying >= 8) {
      state.woodDrying -= 8
      transferOneLog(state)
    }
  }

  const walking = manualPath.length > 0
  if (!walking && !hero.queue.length) {
    const job = routine(state)
    if (job) hero.queue.push(job)
  }
  const job = hero.queue[0]
  let sleeping = false
  let resting = false
  if (walking) {
    followPath(hero.position, manualPath, step * 17)
  } else if (job) {
    const reason = blocked(state, job.target, job.action)
    if (reason && !(job.action === 'warm' && job.progress > 0)) {
      hero.queue.shift()
      if (!job.automatic) notify(reason)
    } else if (walk(hero.position, job.target === 'fire' ? heroStart : sitePosition(state, job.target), heroPath, step * 17)) {
      const nightWork = needsTorch(state, job.target, job.action)
      if (!nightWork || lightTorch(state)) {
        if (job.action === 'warm' && state.fireHours < .15) stoke(state)
        sleeping = job.action === 'sleep'
        resting = job.action === 'restBench'
        job.progress += step
        if (job.progress + 1e-8 >= actions[job.action].hours) {
          finish(state, job.target, job.action)
          hero.queue.shift()
          const risky = nightWork && ['chop', 'uproot', 'split', 'rafters', 'roof'].includes(job.action)
          if (risky && Math.round(state.hours * 60) % 7 === 0) {
            hero.needs.health -= 8
            notify(`${hero.name} забився за нічною роботою.`)
          } else if (!job.automatic) notify(`Виконано · ${actions[job.action].name}`)
        }
      }
    }
  } else {
    heroPath.destination = undefined
  }

  const nearFire = distance(hero.position, fire) < 1.65 && state.fireHours > 0
  const nearStove = state.stoveHours > 0 && hasInterior(state.plots.cabin.stage) && distance(hero.position, sites.cabin) < .8
  const { needs } = hero
  needs.satiety = clamp(needs.satiety - 35 / 24 * step)
  needs.rest = clamp(needs.rest + (sleeping ? 12 : resting ? 5 : -45 / 24) * step)
  const cold = night ? 14 : 5
  const seasonalCold = calendarSeasonCold(state.hours)
  const warmth = (nearFire ? 20 : 0) + (nearStove ? 20 + state.stoveLevel * 2 : 0)
  needs.warmth = clamp(needs.warmth + (warmth - (sleeping ? cold * .15 : cold + seasonalCold + (weather === 'rain' ? 2 : 0))) * step)
  const hardship = Math.min(needs.satiety, needs.warmth, needs.rest) < 20
  needs.health = clamp(needs.health + (hardship ? -1.6 : sleeping ? 2.5 : needs.satiety > 50 ? .7 : 0) * step)
  if (needs.health === 0) {
    hero.queue.length = 0
    manualPath.length = 0
    heroPath.destination = undefined
    Object.assign(hero.position, hasShelter(state.plots.cabin.stage) ? sites.cabin : sites.tent)
    Object.assign(needs, { health: 45, rest: 45, warmth: 60, satiety: Math.max(28, needs.satiety) })
    state.honor = Math.max(-100, state.honor - 1)
    notify(`${hero.name} знесилився й відлежався під дахом.`)
  }

  if (guest.phase === 'pending' && state.hours >= 33) guest.phase = 'arriving'
  if (guest.phase === 'arriving' && walk(guest.position, guestPlace, guestPath, step * 13)) {
    guest.phase = 'waiting'
    notify('На подвір’я прийшов сусід Петро. Торкніться гостя, щоб поговорити.')
  }
  if (guest.phase === 'leaving' && walk(guest.position, entrance, guestPath, step * 13)) guest.phase = 'done'
}

function regrowForest(state: GameState) {
  if (seasonAt(state.hours) === 'Зима') return
  const edge = trees.map((point, index) => ({ point, index })).filter(({ point, index }) =>
    point.y < mapSize * .28 && distance(point, state.hero.position) > 1.2 &&
    !state.hero.queue.some(job => job.target === `tree-${index}`))
  const cleared = edge.filter(({ index }) => state.trees[index] === 'cleared')
  // When the edge is exhausted, an old stump can also give way to a new tree.
  const sites = cleared.length ? cleared : edge.filter(({ index }) => state.trees[index] === 'stump')
  for (const { index } of sites.slice(0, 2)) state.trees[index] = 'tree'
}

function transferOneLog(state: GameState) {
  state.stock.wetWood--
  state.stock.wood++
}

function lightTorch(state: GameState) {
  if (state.torchHours > 0) return true
  const material = torchFuel(state)
  if (!material) return false
  state.stock[material]--
  state.torchHours = 3
  return true
}

let cachedDay = -1
let cold = 0
function calendarSeasonCold(hours: number) {
  const day = Math.floor(hours / 24)
  if (day !== cachedDay) {
    cachedDay = day
    const { season } = calendar(hours)
    cold = season === 'Зима' ? 7 : season === 'Осінь' ? 3 : 0
  }
  return cold
}
