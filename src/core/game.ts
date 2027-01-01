import { durationText, signed } from './uk'
import { dateHours, calendar, seasonAt, seasonKey, secondsPerDay } from './calendar'
import { barrelCapacity, peakStorm, stormProgress, weatherAt } from './weather'
import { writeChronicle } from './chronicle'
import type { GameState, Speed } from './state'
import { actions, blocked, food, resumable, exposedAtNight, sitePosition, type ActionKey } from '../systems/actions'
import { afterRain, rainOnGarden } from '../systems/garden'
import { cookingPace, stoveBenefit } from '../systems/hearth'
import { finish, stoke } from '../systems/homestead'
import { distance, entrance, fire, guestPlace, mapSize, trees, type Point } from '../world/map'
import { approaches, doorSlot, furnishings, roomPath, roomWalkable, type RoomTarget } from '../world/room'
import { walkPath } from '../world/navigation'
import type { Order } from '../entities/person'
import { goods, type Good, type Meal } from '../entities/inventory'
import { catActivity, isNight, livestockOffers } from '../systems/animals'
import { construction, hasInterior } from '../systems/construction'
import { isInteriorTarget } from '../systems/interior'
import { wildlifeEncounterAtHour, wildlifeEvents } from '../systems/wildlife'
import { announceNext, storyDue, updateCommunity } from '../systems/community'
import { updateElder } from '../systems/elder'
import { onTrail, travelKit } from '../systems/journey'
import { away, updateMarket } from '../systems/market'
import { closeWorkday, householdDay, hourlyPayroll, updateHousehold } from '../systems/dynasty'
import { damageAt, toolRates, updateSurvival } from '../systems/survival'
import { craftFor, practice, skillPace, tier } from '../entities/mastery'
import { rankPace, traitPair, traits } from '../entities/dynasty'

const firstSpring = dateHours(1842,3,1)
const step = 1 / 60
const clamp = (value: number) => Math.min(100, Math.max(0, value))
const axeWork = ['chop', 'chopGrove', 'uproot']
type Notice = (message: string) => void
interface Activity { walking: boolean; working?: ActionKey }

export function setSpeed(state: GameState, speed: Speed) {
  if (speed) state.lastSpeed = speed
  else if (state.speed) state.lastSpeed = state.speed
  state.speed = speed
}

function resume(state: GameState) {
  setSpeed(state, state.speed || state.lastSpeed)
}

function settle(state: GameState) {
  if (!state.settings.freeTime && !state.hero.queue.length) setSpeed(state, 0)
}

export function cancelOrder(state: GameState, index = 0) {
  const [job] = state.hero.queue.splice(index, 1)
  if (job) settle(state)
  if (job?.progress && resumable(job.action)) {
    const { target, action, progress } = job
    state.pausedWork.push({ target, action, progress })
    return actions[action].name + '. Збережено ' + Math.floor(progress / actions[action].hours * 100) + '%'
  }
  if (job?.sleepStart) return sleepSummary(state, job)
  return 'Завдання скасовано.'
}

function sleepSummary(state: GameState, job: Order) {
  const { rest, warmth } = state.hero.needs
  const start = job.sleepStart!
  return 'Сон тривав ' + durationText(job.progress) + '. Бадьорість ' + signed(rest - start.rest) + '%, тепло ' + signed(warmth - start.warmth) + '%'
}

function interrupt(state: GameState, notify: Notice) {
  if (state.hero.queue.length) notify(cancelOrder(state))
  while (state.hero.queue.length) cancelOrder(state)
}

export function order(state: GameState, target: string, action: ActionKey, notify?: Notice, meal?: Meal): string | undefined {
  if (away(state, 'hero')) return 'Герой у дорозі на ярмарок.'
  const reason = blocked(state, target, action, meal)
  if (reason) return reason
  const queue = state.hero.queue
  const same = (job: Pick<Order, 'target' | 'action'>) => job.action === action && job.target === target
  const wakesHero = queue[0]?.action === 'sleep' && action !== 'sleep'
  const duplicate = action === 'fuel' ? -1 : queue.findIndex(same)
  if (!wakesHero && duplicate >= 0) {
    if (!state.speed) { resume(state); return }
    return 'Цей наказ уже в черзі.'
  }
  if (!wakesHero && queue.length >= 3) return 'У черзі вже три справи. Завершіть або скасуйте одну.'
  const paused = state.pausedWork.findIndex(same)
  const job: Order = duplicate >= 0 ? queue.splice(duplicate, 1)[0] : {
    action, target, automatic: false,
    progress: paused < 0 ? 0 : state.pausedWork.splice(paused, 1)[0].progress,
  }
  if (action === 'eat') job.meal = meal ?? food(state, target)
  if (wakesHero) {
    const summary = cancelOrder(state)
    notify?.(summary)
    queue.unshift(job)
  } else queue.push(job)
  resume(state)
}

interface Movement { destination?: Point; path: Point[] }
interface WorkMovement extends Movement { job?: Order }

function walkToWork(state: GameState, job: Order, movement: WorkMovement, stride: number) {
  if (isInteriorTarget(job.target)) {
    const target = approaches[job.target]
    if (movement.job !== job || movement.destination !== target) {
      movement.job = job
      movement.destination = target
      movement.path = roomPath(state, target)
    }
    return followRoom(state, movement.path, job.target)
  }
  if (onTrail(job.target) || job.target === 'bag' || job.target === 'furnish') return true
  const { position } = state.hero
  const target = sitePosition(state, job.target)
  if (movement.job !== job || movement.destination !== target) {
    movement.job = job
    movement.destination = target
    const approach = job.action === 'chop' || job.action === 'chopGrove' || job.action === 'uproot'
      || job.action === 'repairSite' || Object.hasOwn(construction, job.action)
    const destination = job.target.startsWith('garden') ? { x: target.x, y: target.y + 1 }
      : job.target === 'well' ? { x: target.x - 1.35, y: target.y + .95 }
      : job.target === 'tent' ? { x: target.x + 1, y: target.y + .96 }
      : job.target === 'chopping' ? { x: target.x + .89, y: target.y + .18 }
      : Object.hasOwn(state.buildings, job.target) && job.target !== 'bridge' ? { x: target.x, y: target.y + 1.28 }
      : job.target === 'fire' ? { x: fire.x + .9, y: fire.y + .35 }
      : job.target === 'cabin' ? { x: target.x + .6, y: target.y + 2.1 } : approach ? {
      x: target.x + (position.x < target.x ? -.65 : .65),
      y: target.y + .28,
    } : target
    movement.path = walkPath(state, destination, true, 'approach')
  }
  return followPath(position, movement.path, stride)
}

function walk(state: GameState, position: Point, destination: Point, movement: Movement, stride: number): boolean {
  if (movement.destination !== destination) {
    movement.destination = destination
    movement.path = walkPath(state, destination, true, 'approach', position)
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

function followRoom(state: GameState, path: Point[], target?: RoomTarget) {
  const room = state.room
  const dx = (path[0]?.x ?? room.position.x) - room.position.x
  if (Math.abs(dx) > .01) room.facing = Math.sign(dx)
  if (!followPath(room.position, path, 14)) return false
  if (target) {
    const slot = target === 'door' ? doorSlot : furnishings[target]
    room.facing = Math.sign(slot[0] - room.position.x) || room.facing
    return distance(room.position, approaches[target]) < .01
  }
  return true
}

export interface WalkingRoute { path: readonly Point[]; target?: string }
interface RoomWalk { path: Point[]; target?: RoomTarget; arrive?: () => void }
function undisturbed(s: GameState) {
  return !s.wildlifeEncounter && (!s.elder.visit || s.elder.visit === 'intro') && !s.community.pending.length &&
    s.guest.phase !== 'arriving' && s.guest.phase !== 'waiting' && s.market.merchantUntil <= s.hours &&
    !s.market.trip && weatherAt(s.hours) !== 'storm'
}

export function canBoost(s: GameState) {
  const head = s.hero.queue[0]
  return s.speed === 1 && !!head && actions[head.action].hours >= 1 && head.action !== 'sleep' &&
    head.action !== 'warm' && head.action !== 'restBench' && undisturbed(s)
}

export function createLoop(notify: Notice, onFinish: (action: ActionKey, previous:GameState['stock']) => void = () => {}, onQuench?: () => void) {
  // Carry fractional minutes across frames. Recalculate the rate at each minute
  // boundary so a long frame cannot accelerate the next queued task.
  let boosted: Order | undefined
  let remainder = 0
  let onArrival: (() => void) | undefined
  let manualTarget: string | undefined
  let manualPath: Point[] = []
  let roomWalk: RoomWalk = { path: [] }
  const heroPath: WorkMovement = { path: [] }
  const guestPath: Movement = { path: [] }
  const activity: Activity = { walking: false }
  return {
    boost(s: GameState) { if (canBoost(s)) boosted = s.hero.queue[0] },
    boosted(s: GameState) { return !!boosted && boosted === s.hero.queue[0] && canBoost(s) },
    normal(s: GameState) {
      boosted = undefined
      this.stopFastSleep(s)
    },
    stopFastSleep(s: GameState) {
      const job = s.hero.queue[0]
      if (job?.sleepStart) job.sleepStart.normal = true
    },
    fastSleep(s: GameState) {
      const job = s.hero.queue[0]
      return !!job?.sleepStart && !job.sleepStart.normal && undisturbed(s)
    },
    routeFor(state: GameState, indoors: boolean): WalkingRoute | undefined {
      if (indoors && roomWalk.path.length) return roomWalk
      if (!indoors && manualPath.length) return { path: manualPath, target: manualTarget }
      const job = state.hero.queue[0]
      if (job && job === heroPath.job && activity.walking && heroPath.path.length && isInteriorTarget(job.target) === indoors) {
        return { path: heroPath.path, target: job.target }
      }
    },
    get moving() { return manualPath.length > 0 || roomWalk.path.length > 0 },
    get activity() { return activity },
    reset() {
      onArrival = undefined
      remainder = 0
      boosted = undefined
      roomWalk = { path: [] }
      manualPath = []
      activity.walking = false
      activity.working = undefined
      heroPath.destination = guestPath.destination = undefined
      heroPath.job = undefined
      heroPath.path = []
      guestPath.path = []
    },
    moveInside(state: GameState, destination: Point | RoomTarget, arrive?: () => void) {
      if (!hasInterior(state.plots.cabin.stage) || away(state, 'hero')) return
      const target = typeof destination === 'string' ? destination : undefined
      const point = typeof destination === 'string' ? approaches[destination] : destination
      const path = roomPath(state, point)
      if (!path.length) return
      interrupt(state, notify)
      manualPath = []
      onArrival = undefined
      resume(state)
      roomWalk = { path, target, arrive }
      heroPath.destination = undefined
      if (distance(state.room.position, point) < .01 && followRoom(state, path, target)) {
        arrive?.()
        settle(state)
      }
      return point
    },
    move(state: GameState, destination: Point, painted: boolean, arrive?: () => void, target?: string) {
      const path = walkPath(state, destination, painted, target ? 'approach' : 'exact')
      if (!path.length) return
      manualTarget = target
      manualPath = path
      onArrival = arrive
      interrupt(state, notify)
      resume(state)
      roomWalk = { path: [] }
      heroPath.destination = undefined
      return manualPath.at(-1)
    },
    stopMoving(state?: GameState) {
      if (state && this.moving) settle(state)
      onArrival = undefined
      roomWalk = { path: [] }
      manualPath = []
      activity.walking = false
    },
    advance(state: GameState, seconds: number, indoors = false) {
      if (!state.speed || state.wildlifeEncounter) return
      state.lastSpeed = state.speed
      while (seconds > 0 && state.speed && !state.wildlifeEncounter) {
        const head = state.hero.queue[0]
        // Temporary rates never overwrite the player's speed or leak to the next order.
        if (!this.boosted(state)) boosted = undefined
        let rate:number = boosted ? 4 : state.speed
        if (head?.sleepStart && !head.sleepStart.normal) {
          if (!undisturbed(state)) head.sleepStart.normal = true
          else {
            const remaining = Math.max(0, actions.sleep.hours - head.progress)
            // Keep short daytime rest compressed. Ease into the night over the first few minutes.
            const ramp = isNight(state.hours) ? 1 - Math.exp(-head.progress * 10) : 1
            const peak = 24 + 6 * Math.min(1, head.progress * 2, remaining * 2)
            rate += (peak-rate) * ramp
          }
        }
        const perSecond = rate * 24 / secondsPerDay
        const duration = (step - remainder) / perSecond
        if (seconds + 1e-9 < duration) { remainder += seconds * perSecond; break }
        seconds -= duration
        remainder = 0
        const moving = this.moving
        const night = isNight(state.hours)
        tick(state, heroPath, guestPath, manualPath, roomWalk, notify, activity, indoors, onFinish, onQuench)
        if (head?.sleepStart && ((night && !isNight(state.hours)) || !undisturbed(state))) head.sleepStart.normal = true
        if ((moving || head) && !this.moving && !state.hero.queue.length) {
          activity.walking = false
          activity.working = undefined
          settle(state)
          const arrive = onArrival
          onArrival = undefined
          arrive?.()
          if (arrive) break
        }
      }
    },
    waitUntil(state: GameState, hours: number, indoors = false) {
      while (state.hours + 1e-8 < hours && !state.wildlifeEncounter) {
        tick(state, heroPath, guestPath, manualPath, roomWalk, notify, activity, indoors, undefined, onQuench)
      }
    },
  }
}

function tick(state: GameState, heroPath: WorkMovement, guestPath: Movement, manualPath: Point[], roomWalk: RoomWalk, notify: Notice,
  activity: Activity, indoors: boolean, onFinish?: (action: ActionKey, previous:GameState['stock']) => void, onQuench?: () => void) {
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
      const season = seasonKey(state.hours)
      const attack = 'lost' in encounter
      const free = !state.elder.visit && !state.community.pending.length && state.market.merchantUntil <= state.hours
      if (storyDue(state) && (attack || free && state.community.wildlifeSeason !== season)) {
        if (!attack) state.community.wildlifeSeason = season
        state.wildlifeEncounter = encounter
        state.community.lastStoryAt = state.hours
      } else if (attack) notify(wildlifeEvents[encounter.kind].title + ', втрачено ' + livestockOffers[encounter.lost].resident.toLowerCase())
      if (encounter.kind === 'wolvesRepelled') writeChronicle(state, wildlifeEvents.wolvesRepelled.description)
      if ('lost' in encounter) writeChronicle(state,
        `${wildlifeEvents[encounter.kind].title}, втрачено ${livestockOffers[encounter.lost].resident.toLowerCase()}.`)
    }
    if (state.hours === firstSpring) writeChronicle(state, 'Зі стріхи закапало. Перезимували на схилі, а нині знову чуємо потічок.', state.hours, 'winter')
    if (currentHour === 0 && seasonAt(previousTime) !== seasonAt(state.hours)) regrowForest(state)
    if (currentHour === 8) updateCommunity(state, notify)
    updateSurvival(state, currentHour, notify)
    if (currentHour === 18) closeWorkday(state, notify)
    hourlyPayroll(state, notify)
    if (currentHour === 8) {
      const generation = state.dynasty.generation
      householdDay(state, notify)
      if (state.dynasty.generation !== generation) { roomWalk.path.length = 0; manualPath.length = 0; heroPath.destination = undefined }
    }
  }
  if (currentHour !== previousHour || state.market.trip) updateMarket(state, notify)
  if (currentHour !== previousHour && currentHour === 9) announceNext(state, notify)
  const weather = weatherAt(state.hours)
  const precipitation = weather === 'rain' || weather === 'snow'
  const progress = stormProgress(state.hours)
  const downpour = peakStorm(progress)
  const stride = step * 17 * (downpour ? .84 : 1)
  if (progress === 0) writeChronicle(state, 'Гроза прийшла з Чорногори.')
  if (downpour) {
    if (state.fireHours > 0 && !state.fireRemoved) {
      state.fireHours = 0
      onQuench?.()
      notify('Злива загасила багаття. Після грози його можна розпалити знову.')
    }
  }
  if (weather === 'rain' || weather === 'storm') {
    rainOnGarden(state)
    if (currentHour !== previousHour) afterRain(state)
  }
  if (state.buildings.barrel && (downpour || weather === 'rain')) {
    state.barrelWater = Math.min(barrelCapacity, state.barrelWater + step * (downpour ? 24 : 3))
  }
  const fireWasLit = state.fireHours > 0
  state.fireHours = Math.max(0, state.fireHours - step)
  if (state.fireHours < 1e-8) state.fireHours = 0
  if (fireWasLit && state.fireHours === 0) notify('Вогнище згасло. Підкладіть трохи дерева.')
  state.stoveHours = Math.max(0, state.stoveHours - step)
  state.survival.forgeHours = Math.max(0, state.survival.forgeHours - step)
  state.survival.smokeHours = Math.max(0, state.survival.smokeHours - step)
  const heroAway = away(state, 'hero')
  const heroTraits = traitPair(state.dynasty.currentHeir === undefined ? 0 : state.dynasty.currentHeir + 9)
  if (indoors && !roomWalkable(state, state.room.position)) state.room.position = { ...approaches.door }
  const walking = manualPath.length > 0
  const job = hero.queue[0]
  let sleeping = false
  let resting = false
  activity.walking = false
  activity.working = undefined
  if (heroAway) {
    heroPath.destination = undefined
  } else if (roomWalk.path.length) {
    activity.walking = true
    if (followRoom(state, roomWalk.path, roomWalk.target)) roomWalk.arrive?.()
  } else if (walking) {
    activity.walking = true
    followPath(hero.position, manualPath, stride)
  } else if (job) {
    const reason = blocked(state, job.target, job.action, job.meal)
    if (reason) {
      const summary = cancelOrder(state)
      notify('Зупинено «' + actions[job.action].name + '». ' + reason + (job.progress && resumable(job.action) ? ' ' + summary : ''))
    } else if (walkToWork(state, job, heroPath, stride)) {
      const nightWork = exposedAtNight(state, job.target, job.action)
      if (job.action === 'warm' && job.target === 'stove' && state.stoveHours < .15) {
        if (state.stock.wood) finish(state,'stove','lightStove')
      }
      if (job.action === 'warm' && job.target === 'fire' && state.fireHours < .15) {
        const fuelMessage = stoke(state)
        if (fuelMessage) notify(fuelMessage)
      }
      sleeping = job.action === 'sleep'
      if (sleeping && !job.sleepStart) job.sleepStart = { rest: hero.needs.rest, warmth: hero.needs.warmth }
      resting = job.action === 'restBench'
      activity.working = job.action
      const usingAxe = axeWork.includes(job.action) || ['walls', 'roof', 'rafters', 'upgradeHouse', 'fortress'].includes(job.action)
      const trained = usingAxe || Object.hasOwn(construction, job.action)
      const pace = onTrail(job.target) ? 1 / travelKit(state).duration : trained ? rankPace(state.dynasty.heroPractice) *
        heroTraits.reduce((rate, trait) => rate * traits[trait].pace, 1) : 1
      job.progress += step * cookingPace(state, job.target, job.action) * skillPace(state.dynasty.skills, job.action) * pace * (usingAxe ? toolRates[state.survival.toolQuality] : 1)
      if (job.progress + 1e-8 >= actions[job.action].hours) {
        const previousStock = { ...state.stock }
        const finished = finish(state, job.target, job.action, job.meal)
        practice(state, state.dynasty.skills, job.action, actions[job.action].hours, notify, hero.name)
        if (trained) state.dynasty.heroPractice += actions[job.action].hours
        if (usingAxe && state.survival.toolQuality > 0) {
          state.survival.toolWear += Math.ceil(actions[job.action].hours / 2)
          if (state.survival.toolWear >= [0, 12, 10, 24][state.survival.toolQuality]) {
            state.survival.toolQuality = state.survival.toolQuality === 3 ? 2 : state.survival.toolQuality === 2 ? 1 : 0
            state.survival.toolWear = 0
            notify('Сокира затупилася. Для гостріння потрібні колода й камінь.')
          }
        }
        // Count completed player actions, including those done out of order.
        if (job.action === 'fuel') state.firstSteps |= 1
        if (job.action === 'drawWater') state.firstSteps |= 2
        if (job.action === 'chop' || job.action === 'chopGrove') state.firstSteps |= 4
        if (job.action.startsWith('cook') || job.action === 'bake') state.firstSteps |= 8
        if (job.action === 'kuren' || job.action === 'roof') state.firstSteps = 31
        onFinish?.(job.action,previousStock)
        const gathered = (Object.keys(goods) as Good[]).filter(key => state.stock[key] > previousStock[key])
          .map(key => `+${state.stock[key] - previousStock[key]} ${goods[key]}`).join(', ')
        hero.queue.shift()
        const risky = nightWork && ['chop', 'chopGrove', 'uproot', 'rafters', 'roof'].includes(job.action)
        if (risky && Math.round(state.hours * 60) % 7 === 0) {
          hero.needs.health -= 8
          notify(`${hero.name} зазнає травми за нічною роботою.${gathered ? ` ${gathered}` : ''}`)
        } else if (!sleeping) notify(finished ?? (gathered || `Готово! ${actions[job.action].name}`))
      }
    } else activity.walking = true
  } else {
    heroPath.destination = undefined
  }
  updateHousehold(state, step, notify)

  const inRoom = !heroAway && (job ? isInteriorTarget(job.target) || job.target === 'furnish' ||
    (job.target === 'cabin' && sleeping) || (indoors && job.target === 'bag') : indoors)
  const nearFire = !heroAway && !inRoom && !(job && onTrail(job.target)) && distance(hero.position, fire) < 1.65 && state.fireHours > 0
  const nearStove = inRoom && state.stoveHours > 0 && hasInterior(state.plots.cabin.stage)
  const { needs } = hero
  const labor = activity.working && resumable(activity.working)
  const previous = { ...needs }
  needs.satiety = clamp(needs.satiety - (sleeping ? .75 : labor ? 2.6 : 1.45) * step)
  const fatigue = labor && craftFor(job.action) === 'axe' ? 5 * (1 - .07 * tier(state.dynasty.skills.axe)) : 5
  const purring = nearStove && catActivity(state) === 'cat_sleep'
  const comfort = nearStove ? stoveBenefit(state).rest + (purring ? 2 : 0) : 0
  needs.rest = clamp(needs.rest + (sleeping ? 12 + comfort : purring && !activity.working && !activity.walking ? 1 : resting ? 5 : labor ? -fatigue : -1.875) * step)
  const cold = (night ? 8 : 3) + calendarSeasonCold(state.hours)
  const heat = nearFire ? 20 : nearStove ? 20 + state.stoveLevel * 2 - damageAt(state, 'cabin') * 3 : 0
  const sleepHeat = inRoom ? (nearStove ? 14 : 8) : state.camp === 'kuren' ? 7 : 3
  const covered = activity.working && (job.target === 'forge' && state.buildings.forge ||
    job.target === 'smokehouse' && state.buildings.smokehouse >= 3 || job.target === 'carpentry' && state.buildings.carpentry)
  const soaking = downpour && !heroAway && !covered
  if (nearFire || nearStove) state.damp = false
  else if (soaking && !inRoom) state.damp = true
  const exposure = (state.damp ? 1 : 0) + (inRoom ? cold * .2 : cold + (soaking ? activity.working ? 10 : 6 : precipitation ? 3 : 0))
  needs.warmth = clamp(needs.warmth + (sleeping ? sleepHeat : heat - exposure) * step)
  const hardship = Math.min(needs.satiety, needs.warmth, needs.rest) < 20
  const vigor = heroTraits.reduce((sum, trait) => sum + traits[trait].vigor, 0)
  needs.health = clamp(needs.health + (hardship ? -1.6 + vigor * .12 : sleeping ? 2.5 :
    needs.satiety > 50 && !labor && activity.working !== 'heal' ? .7 : 0) * step)
  if (sleeping && job !== hero.queue[0]) notify(sleepSummary(state, job))
  if (!heroAway) {
    for (const [key, warning] of [['warmth', 'Змерзли. Час зігрітися'], ['satiety', 'Час попоїсти'],
      ['rest', 'Сили вичерпуються. Час поспати']] as const) {
      if (previous[key] >= 20 && needs[key] < 20) notify(warning + '. Нижче 20% падає здоров’я.')
    }
  }
  if (heroAway) {
    // The traveler has lodging and provisions on the road.
    needs.satiety = Math.max(40, needs.satiety)
    needs.warmth = Math.max(45, needs.warmth)
    needs.rest = Math.max(35, needs.rest)
  }
  if (needs.health === 0) {
    interrupt(state, notify)
    roomWalk.path.length = 0
    manualPath.length = 0
    heroPath.destination = undefined
    Object.assign(needs, { health: 45, rest: 45, warmth: 60, satiety: Math.max(28, needs.satiety) })
    state.honor = Math.max(-100, state.honor - 1)
    notify(`${hero.name} знесилюється й мусить перепочити.`)
  }

  if (guest.phase === 'pending' && state.hours >= 33) guest.phase = 'arriving'
  if (guest.phase === 'arriving' && walk(state, guest.position, guestPlace, guestPath, step * 13)) {
    guest.phase = 'waiting'
    notify('На подвір’я прийшов сусід Петро. Торкніться гостя, щоб поговорити.')
  }
  if (guest.phase === 'leaving' && walk(state, guest.position, entrance, guestPath, step * 13)) guest.phase = 'done'
}

function regrowForest(state: GameState) {
  if (seasonAt(state.hours) === 'Зима') return
  const edge = trees.map((point, index) => ({ point, index })).filter(({ point, index }) =>
    point.y < mapSize * .28 && distance(point, state.hero.position) > 1.2 &&
    ![...state.hero.queue, ...state.pausedWork].some(job => job.target === `tree-${index}`))
  const cleared = edge.filter(({ index }) => state.trees[index] === 'cleared')
  // When the edge is exhausted, an old stump can also give way to a new tree.
  const sites = cleared.length ? cleared : edge.filter(({ index }) => state.trees[index] === 'stump')
  for (const { index } of sites.slice(0, 2)) state.trees[index] = 'tree'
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
