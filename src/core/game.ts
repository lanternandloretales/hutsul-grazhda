import { calendar, seasonAt, secondsPerDay } from './calendar'
import { weatherAt } from './weather'
import { writeChronicle } from './chronicle'
import type { GameState } from './state'
import { actions, blocked, getCost, needsTorch, sitePosition, sites, torchFuel, type ActionKey } from '../systems/actions'
import { finish, stoke } from '../systems/homestead'
import { distance, entrance, fire, guestPlace, heroStart, mapSize, route, trees, type Point } from '../world/map'
import { walkPath } from '../world/navigation'
import type { Order } from '../entities/person'
import { goods, type Good } from '../entities/inventory'
import { isNight, livestockOffers } from '../systems/animals'
import { construction, hasInterior } from '../systems/construction'
import { isInteriorTarget } from '../systems/interior'
import { wildlifeEncounterAtHour, wildlifeEvents } from '../systems/wildlife'
import { updateCommunity } from '../systems/community'
import { updateElder } from '../systems/elder'
import { away, updateMarket } from '../systems/market'
import { householdDay, hourlyPayroll, updateHousehold } from '../systems/dynasty'
import { damageAt, toolRates, updateSurvival } from '../systems/survival'
import { rankPace, traitPair, traits } from '../entities/dynasty'

const step = 1 / 60
const clamp = (value: number) => Math.min(100, Math.max(0, value))
const axeWork = ['chop', 'uproot', 'split']
type Notice = (message: string) => void
interface Activity { walking: boolean; working?: ActionKey }

export function order(state: GameState, target: string, action: ActionKey): string | undefined {
  if (away(state, 'hero')) return 'Герой у дорозі на ярмарок.'
  const reason = blocked(state, target, action)
  if (reason) return reason
  const queue = state.hero.queue
  const wakesHero = queue[0]?.action === 'sleep' && action !== 'sleep'
  const duplicate = action === 'split' || action === 'fuel' ? -1
    : queue.findIndex(job => job.action === action && job.target === target)
  if (wakesHero) {
    const next = duplicate >= 0 ? queue.splice(duplicate, 1)[0] : { action, target, progress: 0, automatic: false }
    queue.splice(0, 1, next)
  } else {
    if (duplicate >= 0) return 'Цей наказ уже в черзі.'
    if (queue.length >= 12) return 'Черга заповнена.'
    queue.push({ action, target, progress: 0, automatic: false })
  }
}

interface Movement { destination?: Point; path: Point[] }
interface WorkMovement extends Movement { job?: Order }

function walkToWork(state: GameState, job: Order, movement: WorkMovement) {
  const { position } = state.hero
  const target = job.target === 'fire' ? heroStart : sitePosition(state, job.target)
  if (movement.job !== job || movement.destination !== target) {
    movement.job = job
    movement.destination = target
    const approach = job.action === 'chop' || job.action === 'uproot' || job.action === 'split' && job.target !== 'fire'
      || job.action === 'repairSite' || Object.hasOwn(construction, job.action)
    const destination = approach ? {
      x: target.x + (position.x < target.x ? -.65 : .65),
      y: target.y + .28,
    } : target
    movement.path = route(position, destination)
  }
  return followPath(position, movement.path, step * 17)
}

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
    position.x = next.x
    position.y = next.y
    path.shift()
    return path.length === 0
  }
  position.x += (next.x - position.x) * stride / remaining
  position.y += (next.y - position.y) * stride / remaining
  return false
}

export function createLoop(notify: Notice, onFinish: (action: ActionKey) => void = () => {}) {
  let remainder = 0
  let manualPath: Point[] = []
  const heroPath: WorkMovement = { path: [] }
  const guestPath: Movement = { path: [] }
  const activity: Activity = { walking: false }
  return {
    get waypoint() { return manualPath[0] ?? (activity.walking ? heroPath.path[0] : undefined) },
    get moving() { return manualPath.length > 0 },
    get activity() { return activity },
    reset() {
      remainder = 0
      manualPath = []
      activity.walking = false
      activity.working = undefined
      heroPath.destination = guestPath.destination = undefined
      heroPath.job = undefined
      heroPath.path = []
      guestPath.path = []
    },
    move(state: GameState, destination: Point, painted: boolean) {
      const path = walkPath(state, destination, painted)
      if (!path.length) return
      manualPath = path
      state.hero.queue.length = 0
      heroPath.destination = undefined
      return manualPath.at(-1)
    },
    stopMoving() { manualPath = []; activity.walking = false },
    advance(state: GameState, seconds: number, indoors = false) {
      if (!state.speed || state.wildlifeEncounter) return
      remainder += seconds * 24 / secondsPerDay * state.speed
      while (remainder + 1e-9 >= step && !state.wildlifeEncounter) {
        remainder = Math.max(0, remainder - step)
        tick(state, heroPath, guestPath, manualPath, notify, activity, indoors, onFinish)
      }
      if (state.wildlifeEncounter) remainder = 0
    },
    waitUntil(state: GameState, hours: number, indoors = false) {
      while (state.hours + 1e-8 < hours && !state.wildlifeEncounter) {
        tick(state, heroPath, guestPath, manualPath, notify, activity, indoors)
      }
    },
  }
}

function tick(state: GameState, heroPath: WorkMovement, guestPath: Movement, manualPath: Point[], notify: Notice,
  activity: Activity, indoors: boolean, onFinish?: (action: ActionKey) => void) {
  const previousTime = state.hours
  const previousHour = Math.floor(previousTime % 24)
  const wasNight = isNight(state.hours)
  state.hours = (Math.round(state.hours * 60) + 1) / 60
  const { hero, guest } = state
  const hour = state.hours % 24
  const night = isNight(state.hours)
  if (night !== wasNight) state.gateOverride = null
  const currentHour = Math.floor(hour)
  if (currentHour !== previousHour || (!state.elder.introduced && !state.elder.visit)) updateElder(state, notify)
  if (currentHour !== previousHour) {
    const encounter = wildlifeEncounterAtHour(state, currentHour)
    if (encounter) {
      state.wildlifeEncounter = encounter
      if ('lost' in encounter) writeChronicle(state,
        `${wildlifeEvents[encounter.kind].title} · втрачено ${livestockOffers[encounter.lost].resident.toLowerCase()}.`)
    }
    if (currentHour === 0 && seasonAt(previousTime) !== seasonAt(state.hours)) regrowForest(state)
    if (currentHour === 8) updateCommunity(state, notify)
    updateSurvival(state, currentHour, notify)
    hourlyPayroll(state, notify)
    if (currentHour === 8) {
      const generation = state.dynasty.generation
      householdDay(state, notify)
      if (state.dynasty.generation !== generation) { manualPath.length = 0; heroPath.destination = undefined }
    }
  }
  if (currentHour !== previousHour || state.market.trip) updateMarket(state, notify)
  const weather = weatherAt(state.hours)
  const precipitation = weather === 'rain' || weather === 'snow'
  const fireWasLit = state.fireHours > 0
  state.fireHours = Math.max(0, state.fireHours - step)
  if (state.fireHours < 1e-8) state.fireHours = 0
  if (fireWasLit && state.fireHours === 0) notify('Вогнище згасло. Підкиньте дров, щоб розпалити його.')
  state.stoveHours = Math.max(0, state.stoveHours - step)
  state.torchHours = Math.max(0, state.torchHours - step)
  state.survival.forgeHours = Math.max(0, state.survival.forgeHours - step)
  state.survival.smokeHours = Math.max(0, state.survival.smokeHours - step)
  const heroAway = away(state, 'hero')
  const heroTraits = traitPair(state.dynasty.currentHeir === undefined ? 0 : state.dynasty.currentHeir + 9)
  const walking = manualPath.length > 0
  const job = hero.queue[0]
  let sleeping = false
  let resting = false
  activity.walking = false
  activity.working = undefined
  if (heroAway) {
    heroPath.destination = undefined
  } else if (walking) {
    activity.walking = true
    followPath(hero.position, manualPath, step * 17)
  } else if (job) {
    const reason = blocked(state, job.target, job.action)
    if (reason && !(job.action === 'warm' && job.progress > 0)) {
      hero.queue.shift()
      notify(reason)
    } else if (walkToWork(state, job, heroPath)) {
      const nightWork = needsTorch(state, job.target, job.action)
      if (nightWork) lightTorch(state, job.action)
      if (job.action === 'warm' && state.fireHours < .15) {
        const fuelMessage = stoke(state)
        if (fuelMessage) notify(fuelMessage)
      }
      sleeping = job.action === 'sleep'
      resting = job.action === 'restBench'
      activity.working = job.action
      const usingAxe = axeWork.includes(job.action)
      const trained = usingAxe || Object.hasOwn(construction, job.action)
      const pace = trained ? rankPace(state.dynasty.heroPractice) *
        heroTraits.reduce((rate, trait) => rate * traits[trait].pace, 1) : 1
      job.progress += step * pace * (usingAxe ? toolRates[state.survival.toolQuality] : 1)
      if (job.progress + 1e-8 >= actions[job.action].hours) {
        const previousStock = { ...state.stock }
        const finished = finish(state, job.target, job.action)
        if (trained) state.dynasty.heroPractice += actions[job.action].hours
        if (usingAxe && state.survival.toolQuality > 0) {
          state.survival.toolWear++
          if (state.survival.toolWear >= [0, 12, 10, 24][state.survival.toolQuality]) {
            state.survival.toolQuality = state.survival.toolQuality === 3 ? 2 : state.survival.toolQuality === 2 ? 1 : 0
            state.survival.toolWear = 0
            notify('Сокира затупилася. Її можна нагострити на колоді для рубання.')
          }
        }
        onFinish?.(job.action)
        const gathered = (Object.keys(goods) as Good[]).filter(key => state.stock[key] > previousStock[key])
          .map(key => `+${state.stock[key] - previousStock[key]} ${goods[key]}`).join(', ')
        hero.queue.shift()
        const risky = nightWork && ['chop', 'uproot', 'split', 'rafters', 'roof'].includes(job.action)
        if (risky && Math.round(state.hours * 60) % 7 === 0) {
          hero.needs.health -= 8
          notify(`${hero.name} забився за нічною роботою.${gathered ? ` ${gathered}` : ''}`)
        } else notify(finished ?? (gathered || `Виконано · ${actions[job.action].name}`))
      }
    } else activity.walking = true
  } else {
    heroPath.destination = undefined
  }
  if (night && activity.walking && !(state.fireHours > 0 && distance(hero.position, fire) < 1.65)) lightTorch(state, job?.action)
  updateHousehold(state, step, notify)

  const nearFire = !heroAway && distance(hero.position, fire) < 1.65 && state.fireHours > 0
  const inRoom = indoors && (!job || isInteriorTarget(job.target) || job.target === 'furnish')
  const nearStove = !heroAway && state.stoveHours > 0 && hasInterior(state.plots.cabin.stage) &&
    (inRoom || distance(hero.position, sites.cabin) < .8)
  const { needs } = hero
  needs.satiety = clamp(needs.satiety - 35 / 24 * step)
  needs.rest = clamp(needs.rest + (sleeping ? 12 : resting ? 5 : -45 / 24) * step)
  const cold = night ? 14 : 5
  const seasonalCold = calendarSeasonCold(state.hours)
  const warmth = (nearFire ? 20 : 0) + (nearStove ? 20 + state.stoveLevel * 2 - damageAt(state, 'cabin') * 3 : 0)
  needs.warmth = clamp(needs.warmth + (warmth - (sleeping ? cold * .15 : cold + seasonalCold + (precipitation ? 2 : 0))) * step)
  const hardship = Math.min(needs.satiety, needs.warmth, needs.rest) < 20
  const vigor = heroTraits.reduce((sum, trait) => sum + traits[trait].vigor, 0)
  needs.health = clamp(needs.health + (hardship ? -1.6 + vigor * .12 : sleeping ? 2.5 : needs.satiety > 50 ? .7 : 0) * step)
  if (heroAway) {
    // The traveler has lodging and provisions on the road.
    needs.satiety = Math.max(40, needs.satiety)
    needs.warmth = Math.max(45, needs.warmth)
    needs.rest = Math.max(35, needs.rest)
  }
  if (needs.health === 0) {
    hero.queue.length = 0
    manualPath.length = 0
    heroPath.destination = undefined
    Object.assign(needs, { health: 45, rest: 45, warmth: 60, satiety: Math.max(28, needs.satiety) })
    state.honor = Math.max(-100, state.honor - 1)
    notify(`${hero.name} знесилився й перепочив на місці.`)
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

function lightTorch(state: GameState, action?: ActionKey) {
  if (state.torchHours > 0) return
  const material = torchFuel(state, action ? getCost(action) : {})
  if (!material) return
  state.stock[material]--
  state.torchHours = 3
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
