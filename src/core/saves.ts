import { errands, type Errand } from '../systems/market'
import { persist, read, reconcile } from '../platform/storage'
import { newSkills, craftKeys } from '../entities/mastery'
import { newGame, speeds, type GameState, type VisitPhase } from './state'
import { goods, edibleGoods, tableFoods, newGoods, type Good } from '../entities/inventory'
import { brides, childKinds, type BrideId } from '../entities/family'
import { contractKeys, dutyKeys, newDescendant, paths, wageGoods, yearHours, type ChildPath, type Hand } from '../entities/dynasty'
import { nameLimit, needs, normalizeName, type Need, type Order } from '../entities/person'
import { actions, food, resumable, sites, type ActionKey } from '../systems/actions'
import { buildingIds, distance, entrance, fire, guestPlace, groveIndices, heroStart, mapSize, plots, yardProps, yardPropSlots, type PlotStage } from '../world/map'
import { barrelCapacity } from './weather'
import { calendar } from './calendar'
import { livestockActions } from '../systems/animals'
import { buildings, camps, dwelling, dwellingPhase, hasInterior, hayCapacity, type DwellingPhase } from '../systems/construction'
import { wildlifeEvents, type WildlifeEventId } from '../systems/wildlife'
import { communityEvents, eventOptions, eventTitle } from '../systems/community'
import { elderHomes, elderVisits } from '../systems/elder'
import { perishableGoods, repairableSites } from '../systems/survival'
import { chapters, type Chapter, chronicleLimit, writeChronicle } from './chronicle'

export type SaveId = 'auto' | 1 | 2 | 3
export const saveIds: SaveId[] = ['auto', 1, 2, 3]
export const saveTitle = (id: SaveId) => id === 'auto' ? 'Автозбереження' : `Слот ${id}`
const key = (id: SaveId) => `grazhda.wave1.${id}`
const invalid = () => new Error('Файл збереження пошкоджений або належить до іншої версії гри.')
const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid()
  return value as Record<string, unknown>
}
const number = (value: unknown, min = 0, max = 1e9, integer = false): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw invalid()
  return value
}
const choice = <T extends string | number>(value: unknown, options: readonly T[]): T => {
  const match = options.find(option => option === value)
  if (match === undefined) throw invalid()
  return match
}
const flag = (value: unknown): boolean => {
  if (typeof value !== 'boolean') throw invalid()
  return value
}
const list = (value: unknown, max: number, equal = false): unknown[] => {
  if (!Array.isArray(value) || value.length > max || (equal && value.length !== max)) throw invalid()
  return value
}
const point = (value: unknown) => {
  const p = record(value)
  return { x: number(p.x, 0, mapSize), y: number(p.y, 0, mapSize) }
}
const name = (value: unknown, optional = false) => {
  if (typeof value !== 'string') throw invalid()
  const trimmed = normalizeName(value)
  if ((!trimmed && !optional) || trimmed.length > nameLimit || /[\u0000-\u001f\u007f]/.test(trimmed)) throw invalid()
  return trimmed
}
const clearing: PlotStage[] = ['tree', 'stump', 'rocks', 'empty']
const visits: VisitPhase[] = ['pending', 'arriving', 'waiting', 'leaving', 'done']
const retiredActions = ['sellBerries', 'sellMushrooms', 'sellPotatoes', 'buyLogs', 'buyStone']
function eventToken(value: unknown) {
  if (typeof value !== 'string' || !/^[a-z0-9-]{1,40}$/.test(value)) throw invalid()
  return value
}

function decodeStepFour(state: GameState, input: Record<string, unknown>) {
  const elder = { ...state.elder, ...record(input.elder) }
  state.elder = {
    introduced: flag(elder.introduced), rainAdvice: flag(elder.rainAdvice), coldAdvice: flag(elder.coldAdvice),
    helped: flag(elder.helped), endorsed: flag(elder.endorsed), home: choice(elder.home, elderHomes),
    visit: elder.visit === undefined ? undefined : choice(elder.visit, elderVisits),
    decisionYear: number(elder.decisionYear, 0, 1e9, true), staysUntil: number(elder.staysUntil),
    adviceUntil: number(elder.adviceUntil),
    farewellAt: number(elder.farewellAt), taughtChildren: number(elder.taughtChildren, 0, 1000, true),
    heirloom: flag(elder.heirloom),
  }
  if (elder.rememberAt !== undefined) state.elder.rememberAt = number(elder.rememberAt)
  if (state.elder.home === 'deceased' || state.elder.introduced && state.elder.visit === 'intro') delete state.elder.visit
  const community = { ...state.community, ...record(input.community) }
  if (community.tolokaSeason !== undefined) state.community.tolokaSeason = number(community.tolokaSeason,0,1e9,true)
  if (community.wildlifeSeason !== undefined) state.community.wildlifeSeason = number(community.wildlifeSeason, 0, 1e9, true)
  if (community.lastStoryAt !== undefined) state.community.lastStoryAt = number(community.lastStoryAt, 0, state.hours)
  if (community.announced !== undefined) state.community.announced = list(community.announced,64).map(value => {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(value)) throw invalid()
    return value
  })
  state.community.mood = number(community.mood, 0, 100, true)
  state.community.previewCount = number(community.previewCount, 0, 1e9, true)
  state.community.pending = list(community.pending, 2000).map(value => {
    const entry = record(value)
    return { id: choice(entry.id, communityEvents), key: eventToken(entry.key),
      expiresAt: entry.expiresAt === undefined ? undefined : number(entry.expiresAt) }
  }).filter(entry => !entry.key.startsWith('preview-') && (entry.expiresAt === undefined || entry.expiresAt > state.hours))
  const decisions = record(community.decisions)
  for (const id of Object.keys(decisions)) {
    const event = choice(id, communityEvents)
    const entry = record(decisions[id])
    state.community.decisions[event] = {
      key: eventToken(entry.key), choice: eventToken(entry.choice), at: number(entry.at, 0, state.hours),
    }
  }
  const market = { ...state.market, ...record(input.market) }
  state.market = {
    merchantSeason: number(market.merchantSeason, 0, 1e9, true), merchantUntil: number(market.merchantUntil),
    harvestSeason: number(market.harvestSeason, 0, 1e9, true), harvests: number(market.harvests, 0, 1e9, true),
  }
  if (market.demand !== undefined) {
    state.market.demand = number(market.demand, 0, 72)
    state.market.tradedAt = number(market.tradedAt, 0, state.hours)
  }
  if (market.trip !== undefined) {
    const trip = record(market.trip)
    const traveler = typeof trip.traveler === 'number' ? number(trip.traveler, 0, state.family.children.length - 1, true)
      : choice(trip.traveler, ['hero', 'spouse'] as const)
    if (traveler === 'spouse' && !state.family.spouse) throw invalid()
    // A corrupt date must never drive an unbounded synchronous "wait for fair".
    const arrivesAt = Math.round(number(trip.arrivesAt, 0, state.hours + 24 + 1e-8) * 60) / 60
    const returnsAt = Math.round(number(trip.returnsAt, arrivesAt - 1e-8, arrivesAt + 24 + 1e-8) * 60) / 60
    if (returnsAt > state.hours) state.market.trip = { traveler, arrivesAt, returnsAt,
      load: trip.load === undefined ? undefined : number(trip.load,1,4,true),
      errand: trip.errand === undefined ? undefined : choice(trip.errand, Object.keys(errands) as Errand[]) }
  }
}

function decodeSkills(value: unknown, previousAxeHours = 0) {
  const skills = newSkills()
  if (value === undefined) skills.axe = Math.floor(previousAxeHours * 8)
  else {
    const input = record(value)
    for (const key of craftKeys) skills[key] = number(input[key], 0, 1e10, true)
  }
  return skills
}

function hand(value: unknown): Hand {
  const input = record(value)
  const result: Hand = { skills: decodeSkills(input.skills), health: number(input.health, 0, 100), practice: number(input.practice) }
  if (input.today !== undefined) {
    const counts = record(input.today)
    result.today = {}
    for (const key of dutyKeys) if (counts[key] !== undefined) result.today[key] = number(counts[key], 0, 1000, true)
  }
  if (input.job !== undefined) {
    const job = record(input.job)
    const action = choice(job.action, Object.keys(actions) as ActionKey[])
    result.job = {
      action, duty: choice(job.duty, dutyKeys),
      target: choice(job.target, Object.keys(sites).filter(id => id !== 'guest')),
      progress: number(job.progress, 0, actions[action].hours),
    }
  }
  return result
}

function decodeStepFive(state: GameState, input: Record<string, unknown>) {
  const stored = record(input.settings ?? {})
  const settings = { ...state.settings, ...stored }
  // Preserve the relative level of the old master slider, including silence.
  const legacy = stored.volume === undefined ? 1 : number(stored.volume, 0, 1) / .55
  const level = (key: 'musicVolume' | 'ambienceVolume' | 'sfxVolume') =>
    stored[key] === undefined ? Math.min(1, state.settings[key] * legacy) : number(stored[key], 0, 1)
  state.settings = {
    vibration: flag(settings.vibration), freeTime: flag(settings.freeTime), muted: flag(settings.muted),
    musicVolume: level('musicVolume'), ambienceVolume: level('ambienceVolume'), sfxVolume: level('sfxVolume'),
    contrast: number(settings.contrast, 0, .4), goalCollapsed: flag(settings.goalCollapsed),
    sharpness: number(settings.sharpness, 0, 1),
  }
  const dynasty = record(input.dynasty)
  const generation = number(dynasty.generation, 1, 1001, true)
  state.dynasty = {
    skills: decodeSkills(dynasty.skills, number(dynasty.heroPractice)),
    generation, heroBornAt: number(dynasty.heroBornAt, -1e6, state.hours), heroPractice: number(dynasty.heroPractice),
    currentHeir: dynasty.currentHeir === undefined ? undefined : number(dynasty.currentHeir, 0, state.family.children.length - 1, true),
    heir: dynasty.heir === undefined ? undefined : number(dynasty.heir, 0, state.family.children.length - 1, true),
    spouse: hand(dynasty.spouse),
    priorities: list(dynasty.priorities, dutyKeys.length, true).map(duty => choice(duty, dutyKeys)),
    urgent: dynasty.urgent === undefined ? undefined : choice(dynasty.urgent, dutyKeys),
    children: list(dynasty.children, state.family.children.length, true).map(value => {
      const child = record(value)
      return {
        generation: number(child.generation, 1, generation, true),
        path: child.path === undefined ? undefined : choice(child.path, Object.keys(paths) as ChildPath[]),
        partner: child.partner === undefined ? undefined : name(child.partner),
        grown: child.grown === undefined ? undefined : flag(child.grown),
        hand: hand(child.hand),
      }
    }),
    workers: list(dynasty.workers, contractKeys.length).map(value => {
      const worker = record(value)
      return {
        contract: choice(worker.contract, contractKeys), good: choice(worker.good, wageGoods),
        payAt: number(worker.payAt), endsAt: number(worker.endsAt), hand: hand(worker.hand),
      }
    }),
  }
  if (typeof dynasty.report === 'string') state.dynasty.report = dynasty.report.slice(0, 1000)
  if (new Set(state.dynasty.priorities).size !== dutyKeys.length ||
    new Set(state.dynasty.workers.map(worker => worker.contract)).size !== state.dynasty.workers.length) throw invalid()
  state.chronicle = list(input.chronicle, chronicleLimit).map(value => {
    const entry = record(value)
    if (typeof entry.text !== 'string' || entry.text.length < 1 || entry.text.length > 1000) throw invalid()
    const line = { at: number(entry.at, 0, state.hours), text: entry.text }
    return entry.chapter === undefined ? line : { ...line, chapter:choice(entry.chapter, Object.keys(chapters) as Chapter[]) }
  })
  const survival = { ...state.survival, ...record(input.survival ?? {}) }
  const damage = record(survival.damage)
  for (const id of repairableSites) {
    if (damage[id] !== undefined) state.survival.damage[id] = number(damage[id], 1, 3, true)
  }
  if (survival.spoiled !== undefined) state.survival.spoiled = number(survival.spoiled, 0, 1e12, true)
  const spoilage = record(survival.spoilage)
  for (const id of perishableGoods) {
    if (spoilage[id] !== undefined) state.survival.spoilage[id] = number(spoilage[id], 0, 1)
  }
  if (survival.feedDue !== undefined) state.survival.feedDue = number(survival.feedDue)
  state.survival.care = number(survival.care ?? 0, 0, 3, true)
  state.survival.unfed = flag(survival.unfed)
  state.survival.toolQuality = choice(survival.toolQuality, [0, 1, 2, 3] as const)
  state.survival.toolWear = number(survival.toolWear, 0, 24, true)
  state.survival.forgeHours = number(survival.forgeHours, 0, 4)
  state.survival.smokeHours = number(survival.smokeHours, 0, 3)
}

function migrateChronicle(state: GameState) {
  state.chronicle = []
  writeChronicle(state, `${state.hero.name} оселився біля потічка. Тут почалася історія роду.`, Math.min(state.hours, 8))
  const stage = state.plots.cabin.stage
  if (Object.hasOwn(dwelling, stage)) writeChronicle(state, `Збережена віха житла — ${dwelling[stage as DwellingPhase].label}.`)
  if (state.family.spouse) writeChronicle(state, `Родина з попереднього збереження — ${state.hero.name} і ${state.family.spouse}.`)
  if (state.elder.introduced) writeChronicle(state, 'Родина вже познайомилася з Дідом.')
  if (state.elder.endorsed) writeChronicle(state, 'Дід поручився за господарство перед громадою.')
  for (const child of state.family.children) {
    const profile = newDescendant(1)
    const adulthood = child.bornAt + 18 * yearHours
    if (state.hours >= adulthood) {
      profile.grown = true
      writeChronicle(state, `${child.name} досягає повноліття.`, adulthood)
    }
    state.dynasty.children.push(profile)
    writeChronicle(state, `${child.kind === 'daughter' ? 'Народилася донька' : 'Народився син'} — ${child.name}.`, child.bornAt)
  }
  for (const id of communityEvents) {
    const event = state.community.decisions[id]
    if (!event) continue
    const option = eventOptions(state, id).find(choice => choice.id === event.choice)
    writeChronicle(state, option ? `${eventTitle(state, id)} — ${option.label}.` : eventTitle(state, id), event.at)
  }
  state.chronicle.sort((a, b) => a.at - b.at)
}

export function decode(json: string): GameState {
  return decodeState(parseSave(json))
}

function parseSave(json: string) {
  try { return record(JSON.parse(json)) } catch { throw invalid() }
}

function decodeState(input: Record<string, unknown>): GameState {
  const legacy = input.version === 1
  const unified = input.version === 9 || input.version === 8
  const separated = unified || input.version === 7
  const stepFive = separated || input.version === 6
  const stepFour = stepFive || input.version === 5
  const current = stepFour || input.version === 4
  const modern = current || input.version === 3
  if (!legacy && input.version !== 2 && !modern) throw invalid()
  const state = newGame()
  state.hours = number(input.hours)
  state.speed = choice(input.speed ?? 1, speeds)
  state.lastSpeed = choice(input.lastSpeed ?? (state.speed || 1), [1, 2, 4] as const)
  state.fireRemoved = flag(input.fireRemoved ?? false)
  state.honor = number(input.honor, -100, 1e9, true)
  state.money = number(input.money, 0, 1e9)
  if (!Number.isInteger(state.money * 4)) throw invalid()
  state.fireHours = state.fireRemoved ? 0 : number(input.fireHours)
  state.barrelWater = number(input.barrelWater ?? 0, 0, barrelCapacity)
  state.damp = flag(input.damp ?? false)
  const cat = record(input.cat ?? {})
  if (cat.name !== undefined) state.cat.name = name(cat.name)
  if (cat.choice !== undefined) state.cat.choice = choice(cat.choice, ['guard','follow'] as const)
  const stock = record(input.stock)
  for (const good of Object.keys(goods) as Good[]) {
    if (!modern && ['mushrooms', 'apples', 'hay', 'water'].includes(good)) continue
    if (stock[good] === undefined && (newGoods as readonly Good[]).includes(good)) continue
    if (good !== 'wood') state.stock[good] = number(stock[good], 0, good === 'hay' ? hayCapacity : 1e9, true)
  }
  // Decode aliases exactly once. A full old stack remains usable above today's gathering limit.
  const timber = ['wood','logs','firewood','brush','brushwood','wetWood','hardwood']
  if (timber.every(key => stock[key] === undefined)) throw invalid()
  state.stock.wood = timber.reduce((sum, key) => sum + number(stock[key] ?? 0, 0, key === 'wood' ? 7e9 : 1e9, true), 0)
  const oven = record(input.oven ?? {})
  for (const key of ['bread','banosh','kulesha'] as const) if (oven[key] !== undefined) {
    state.oven[key] = Math.min(state.stock[key], number(oven[key], 0, 1e9, true))
  }
  const hero = record(input.hero)
  const stats = record(hero.needs)
  const heroPosition = point(hero.position)
  if (!legacy) {
    state.hero.position = heroPosition
    state.hero.name = name(hero.name)
    const family = record(input.family)
    const preferred = record(family.preferred)
    state.family = {
      preferred: {
        spouse: name(preferred.spouse, true),
        daughter: list(preferred.daughter, 100).map(value => name(value)),
        son: list(preferred.son, 100).map(value => name(value)),
      },
      spouse: family.spouse === undefined ? undefined : name(family.spouse),
      spouseType: family.spouse === undefined ? undefined
        : choice(family.spouseType ?? 'carpathian', Object.keys(brides) as BrideId[]),
      courtship: family.courtship === undefined ? undefined : choice(family.courtship, Object.keys(brides) as BrideId[]),
      celebrationUntil: number(family.celebrationUntil ?? 0),
      children: list(family.children, 1000).map(value => {
        const child = record(value)
        return { kind: choice(child.kind, childKinds), name: name(child.name),
          bornAt: current ? number(child.bornAt, 0, state.hours) : state.hours }
      }),
    }
    state.boulders = list(input.boulders, state.boulders.length, true).map(value => {
      if (typeof value !== 'boolean') throw invalid()
      return value
    })
  }
  for (const need of Object.keys(needs) as Need[]) state.hero.needs[need] = number(stats[need], 0, 100)
  state.hero.queue = list(hero.queue, 12).flatMap((value): Order[] => {
    const job = record(value)
    if (job.action === 'split') return [] // costs were paid on completion only
    if (!stepFour && typeof job.action === 'string' && retiredActions.includes(job.action)) return []
    let action = choice(job.action, Object.keys(actions) as ActionKey[])
    if (typeof job.automatic !== 'boolean') throw invalid()
    const target = choice(job.target, Object.keys(sites).filter(id => id !== 'guest'))
    if (!separated && action === 'chop' && target.startsWith('tree-') && groveIndices.includes(Number(target.slice(5)))) action = 'chopGrove'
    const order: Order = { action, target, automatic: job.automatic, progress: action === 'cookMushrooms' && !unified ? number(job.progress, 0, 1) * actions.cookMushrooms.hours : number(job.progress, 0, actions[action].hours) }
    if (target === 'fire' && action === 'bake') {
      order.action = 'cookKulesha'
      order.progress *= actions.cookKulesha.hours / actions.bake.hours
    }
    if (action === 'eat') order.meal = job.meal === undefined ? food(state, target)
      : choice(job.meal, target === 'table' ? tableFoods : edibleGoods)
    if (action === 'sleep' && job.sleepStart) {
      const start = record(job.sleepStart)
      order.sleepStart = { rest: number(start.rest, 0, 100), warmth: number(start.warmth, 0, 100) }
      if (start.normal !== undefined && flag(start.normal)) order.sleepStart.normal = true
    }
    return [order]
  })
  if (state.hero.queue.some((job, index) => job.automatic && index !== 0)) throw invalid()
  if (state.hero.queue[0]?.automatic) state.hero.queue.shift()
  const parcels = record(input.plots)
  for (const plot of plots) {
    if (parcels[plot.id] === undefined && ['garden2','garden3'].includes(plot.id)) continue
    const saved = record(parcels[plot.id])
    if (!separated && plot.id === 'cabin' && (saved.stage === 'kurenFrame' || saved.stage === 'kuren')) {
      state.camp = saved.stage
      continue
    }
    const stages: PlotStage[] = plot.use === 'garden' ? ['tilled', 'sown']
      : modern ? Object.keys(dwelling) as DwellingPhase[] : ['foundation', 'walls', 'rafters', 'roof']
    state.plots[plot.id] = { stage: choice(saved.stage, [...clearing, ...stages]), readyAt: number(saved.readyAt) }
    const parcel = state.plots[plot.id]
    if (parcel.stage === 'sown') {
      parcel.crop = choice(saved.crop ?? 'potato', ['potato', 'vegetables', 'corn'] as const)
      if (flag(saved.watered ?? (plot.id === 'garden' && input.gardenWatered === true))) parcel.watered = true
      if (!unified) parcel.readyAt = Math.min(parcel.readyAt, state.hours + (parcel.watered ? 12 : 16))
    }
  }
  if (!modern && state.plots.cabin.stage === 'empty' && state.hero.queue.some(job => job.target === 'cabin' && job.action === 'foundation')) {
    state.plots.cabin.stage = 'hutFooting'
  }
  if (separated) {
    state.camp = choice(input.camp, [...Object.keys(camps), 'packed'] as GameState['camp'][])
    if (state.camp === 'packed' && !hasInterior(state.plots.cabin.stage)) throw invalid()
    const room = record(input.room), position = record(room.position)
    state.room = { position: { x: number(position.x, 0, 820), y: number(position.y, 0, 461) }, facing: choice(room.facing, [-1, 1]) }
    state.pausedWork = list(input.pausedWork, Object.keys(sites).length * 3).map(value => {
      const job = record(value)
      const target = choice(job.target, Object.keys(sites))
      const action = choice(job.action, Object.keys(actions) as ActionKey[])
      if (!resumable(action) || state.hero.queue.some(q => q.action === action && q.target === target)) throw invalid()
      return { target, action, progress: number(job.progress, 0, actions[action].hours) }
    })
    if (new Set(state.pausedWork.map(job => job.target + ':' + job.action)).size !== state.pausedWork.length) throw invalid()
  } else {
    if (hasInterior(state.plots.cabin.stage)) state.camp = 'packed'
    else if (Object.hasOwn(dwelling, state.plots.cabin.stage)) state.camp = 'kuren'
    for (const job of state.hero.queue) {
      if (job.target === 'cabin' && (job.action === 'kurenFrame' || job.action === 'kuren' ||
        (!hasInterior(state.plots.cabin.stage) && ['sleep', 'eat', 'heal'].includes(job.action)))) job.target = 'tent'
    }
  }
  state.stock.tent = state.camp === 'packed' ? 1 : 0
  const savedTrees = list(input.trees, state.trees.length)
  if (![9, 18, state.trees.length].includes(savedTrees.length)) throw invalid()
  if (savedTrees.length === 9 && distance(state.hero.position, fire) < 1.45) state.hero.position = { ...heroStart }
  for (const [index, value] of savedTrees.entries()) {
    state.trees[index] = choice(value, ['tree', 'stump', 'cleared'] as const)
  }
  state.bushes = list(input.bushes, state.bushes.length, true).map(value => number(value))
  if (modern) {
    if (input.wildlifeEncounter !== undefined) {
      const encounter = record(input.wildlifeEncounter)
      const kind = choice(encounter.kind, Object.keys(wildlifeEvents) as WildlifeEventId[])
      state.wildlifeEncounter = kind === 'wolfAttack' || kind === 'bearAttack' ? { kind, lost: choice(encounter.lost, livestockActions) } : { kind }
    }
    state.mushrooms = list(input.mushrooms, state.mushrooms.length, true).map(value => number(value))
    state.orchardReadyAt = input.orchardReadyAt === null ? null : number(input.orchardReadyAt)
    const savedBuildings = record(input.buildings)
    for (const id of buildingIds) {
      const value = savedBuildings[id]
      if (!current && value === undefined && ['bridge', 'mill', 'cart', 'chopping', 'bench', 'barrel'].includes(id)) continue
      state.buildings[id] = number(value, 0, buildings[id].phases.length, true)
    }
    state.stoveLevel = choice(input.stoveLevel ?? 1, [1, 2, 3, 4] as const)
    state.stoveHours = number(input.stoveHours ?? 0)
    if (input.tableSet !== undefined && typeof input.tableSet !== 'boolean') throw invalid()
    state.tableSet = input.tableSet ?? false
    if (input.produceReadyAt !== undefined) {
      const produce = record(input.produceReadyAt)
      for (const action of ['milkAnimals', 'collectEggs', 'collectHoney', 'shearSheep'] as const) {
        if (produce[action] !== undefined) state.produceReadyAt[action] = number(produce[action])
      }
    }
    if (input.gateOverride !== null && typeof input.gateOverride !== 'boolean') throw invalid()
    state.gateOverride = input.gateOverride
    const livestock = record(input.livestock)
    for (const action of livestockActions) {
      if (livestock[action] !== undefined) state.livestock[action] = number(livestock[action], 0, state.hours)
    }
  }
  if (current) {
    state.houseLevel = choice(input.houseLevel, [1, 2] as const)
    const room = { ...state.furnishings, ...record(input.furnishings) }
    const levels = [0, 1, 2] as const
    const owned = [0, 1] as const
    state.furnishings = {
      table: choice(room.table, levels), bed: choice(room.bed, [1, 2]), chest: choice(room.chest, levels),
      mysnyk: choice(room.mysnyk, levels), wheel: choice(room.wheel, owned), zherdka: choice(room.zherdka, owned),
      loom: choice(room.loom, owned), pokut: choice(room.pokut, owned), rug: choice(room.rug, owned),
      gear: choice(room.gear, owned), cradle: choice(room.cradle, owned), loomDeployed: flag(room.loomDeployed),
    }
    if (state.furnishings.loomDeployed && (state.houseLevel !== 2 || !state.furnishings.loom)) throw invalid()
    // Saves v4–7 store identities by slot, never pixels. Rebind the old default
    // order to the new eaves and work sites. Preserve custom permutations.
    state.yardPropSlots = list(input.yardPropSlots ?? state.yardPropSlots, yardPropSlots.length, true)
      .map(value => value === null ? null : choice(value, yardProps))
    if (!state.yardPropSlots.includes(null) || yardProps.some(prop => !state.yardPropSlots.includes(prop))) throw invalid()
  } else if (hasInterior(state.plots.cabin.stage)) {
    state.houseLevel = state.plots.cabin.stage === 'fortress' ? 2 : 1
    if (modern) {
      const level = state.houseLevel
      Object.assign(state.furnishings, {
        table: level, bed: level, chest: level, mysnyk: level, wheel: 1, zherdka: 1, pokut: 1,
        loom: level === 2 ? 1 : 0, loomDeployed: level === 2,
        rug: level === 2 || state.stock.lizhnyk > 0 ? 1 : 0,
        gear: 1, cradle: state.family.children.length ? 1 : 0,
      })
    }
  }
  if (state.plots.cabin.stage === 'fortress') state.houseLevel = 2
  const guest = record(input.guest)
  const phase = choice(guest.phase, visits)
  const guestPosition = point(guest.position)
  state.guest = { phase, position: phase === 'waiting' ? { ...guestPlace }
    : phase === 'pending' || legacy ? { ...entrance } : guestPosition }
  if (stepFour) decodeStepFour(state, input)
  else {
    // Preserve an existing engagement or marriage while introducing the mentor to older saves.
    state.elder.endorsed = !!(state.family.spouse || state.family.courtship)
  }
  if (stepFive) decodeStepFive(state, input)
  else migrateChronicle(state)
  // The opening guide only belongs to games started with it.
  state.firstSteps = input.firstSteps === undefined ? 31 : number(input.firstSteps, 0, 31, true)
  return state
}

let lastWrite = 0
export async function restoreSaves() {
  const dates = await Promise.all(saveIds.map(id => reconcile(key(id), raw => {
    const input = parseSave(raw)
    decodeState(input)
    return number(input.savedAt ?? 0, 0, Number.MAX_SAFE_INTEGER, true)
  })))
  lastWrite = Math.max(lastWrite, ...dates)
  // A valid autosave always wins. Otherwise offer the most recent playable manual slot.
  return dates[0] >= 0 || dates.every(date => date < 0)
    ? 'auto' : saveIds[dates.indexOf(Math.max(...dates))]
}

export function save(id: SaveId, state: GameState, title = '') {
  const slotName = id === 'auto' ? '' : name(title, true)
  lastWrite = Math.max(Date.now(), lastWrite + 1)
  persist(key(id), JSON.stringify({ ...state, savedAt: lastWrite, slotName: slotName || undefined }))
}

export function clearAutosave() {
  localStorage.removeItem(key('auto'))
}

export function load(id: SaveId): GameState | undefined {
  const content = read(key(id))
  return content === null ? undefined : decode(content)
}

// Run at startup only. Never treat a later new game as a legacy save.
export function migrateAutosave() {
  const marker = 'grazhda.wave7.migrated'
  if (localStorage.getItem(marker) !== null) return
  if (localStorage.getItem(key(1)) === null) {
    const previous = load('auto')
    if (previous) save(1, previous)
  }
  localStorage.setItem(marker, '1')
}

export const freeSlot = () => saveIds.find(id => id !== 'auto' && read(key(id)) === null)

export function slotInfo(id: SaveId) {
  try {
    const raw = read(key(id))
    if (raw === null) return { available: false, description: 'Порожньо' }
    const input = parseSave(raw)
    const state = decodeState(input)
    const title = id === 'auto' ? undefined : input.slotName
    const date = calendar(state.hours)
    const stage = state.plots.cabin.stage
    const home = stage === 'roof' && state.houseLevel === 2 ? 'Добротна хата — світлиця'
      : dwellingPhase(stage) ? dwelling[stage].label
      : state.camp !== 'packed' ? camps[state.camp].label : 'Ділянка'
    const family = 1 + Number(!!state.family.spouse) + state.family.children.length - Number(state.dynasty.currentHeir !== undefined)
    const description = `${date.season} — ${date.date} — ${date.time}\n${home}\nРодина — ${family} ос. — ${state.money.toLocaleString('uk-UA')} кр.`
    return { available: true, hero: state.hero.name, description, title: typeof title === 'string' ? title.slice(0, nameLimit) : '' }
  } catch { return { available: false, description: 'Недоступне збереження' } }
}

export async function importSave(file: Blob) {
  if (file.size > 8_000_000) throw invalid()
  return decode(await file.text())
}

export function exportSave(state: GameState) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'hutsulska-grazhda.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
