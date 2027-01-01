import { practice, skillPace } from '../entities/mastery'
import { peakStorm, stormProgress } from '../core/weather'
import { isInteriorTarget } from './interior'
import { writeChronicle } from '../core/chronicle'
import type { GameState } from '../core/state'
import { contracts, duties, newDescendant, newHand, paths, rankPace, traitPair, traits, yearHours,
  type ChildPath, type Contract, type Duty, type Hand, type WageGood } from '../entities/dynasty'
import { type BrideId, randomName, sonsNames, womenNames, type ChildKind } from '../entities/family'
import { goods, edibleGoods, foodCount } from '../entities/inventory'
import { cookingPace, reconcileMeals, stoveBenefit } from './hearth'
import { gardenIds, heroStart, bushes, mushrooms } from '../world/map'
import { actions, blocked, resumable, bushId, mushroomId, type ActionKey } from './actions'
import { changeMood, queueEvent } from './community'
import { hasInterior } from './construction'
import { finish } from './homestead'
import { away, openMarket } from './market'

type Notice = (message: string) => void
type Job = readonly [target: string, action: ActionKey]
const forageJobs: Job[] = bushes.map((_, index) => [bushId(index), 'forage'])
const mushroomJobs: Job[] = mushrooms.map((_, index) => [mushroomId(index), 'pickMushrooms'])
const jobLists: Record<Duty, readonly Job[]> = {
  cooking: [['stove', 'bake'], ['stove', 'lightStove'], ['dairy', 'makeBudz']],
  garden: gardenIds.flatMap((id): Job[] => [[id,'harvest'],[id,id === 'garden' ? 'sow' : id === 'garden2' ? 'sowVegetables' : 'sowCorn'],[id,'till']]),
  animals: [['stable', 'milkAnimals'], ['stable', 'shearSheep'], ['coop', 'collectEggs'], ['apiary', 'collectHoney']],
  textiles: [['loom', 'weave'], ['wheel', 'spin']],
  gathering: [['orchard', 'pickApples'], ...mushroomJobs, ...forageJobs, ['haystack', 'gatherHay']],
}
export const heroAge = (state: GameState) => Math.floor((state.hours - state.dynasty.heroBornAt) / yearHours)
export const childAge = (state: GameState, index: number) =>
  Math.floor((state.hours - state.family.children[index].bornAt) / yearHours)
export const heirEligible = (state: GameState, index: number) =>
  !!state.family.children[index] && state.dynasty.children[index]?.generation === state.dynasty.generation && childAge(state, index) >= 18
export const canSucceed = (state: GameState) =>
  state.dynasty.heir !== undefined && heirEligible(state, state.dynasty.heir) && heroAge(state) >= 56 && !state.market.trip
export const canBirth = (state: GameState) =>
  !!state.family.spouse && state.furnishings.cradle > 0 && hasInterior(state.plots.cabin.stage) &&
  state.family.children.length < 1000 && !away(state, 'hero') && !away(state, 'spouse') &&
  !state.family.children.some((child, index) => state.dynasty.children[index]?.generation === state.dynasty.generation &&
    state.hours - child.bornAt < yearHours)

export function betroth(state: GameState, bride: BrideId) {
  if (state.honor < 0 || state.family.spouse || !openMarket(state, 'fair') || !away(state, 'hero')) return false
  state.family.courtship = bride
  return true
}

export function marry(state: GameState, name: string) {
  const { family } = state
  const bride = family.courtship
  if (!bride || family.spouse || away(state, 'hero') || away(state, 'spouse') || !hasInterior(state.plots.cabin.stage)) return false
  family.spouse = name
  family.spouseType = bride
  family.courtship = undefined
  family.celebrationUntil = state.hours + 24
  state.tableSet = state.furnishings.table > 0
  state.furnishings.pokut = 1
  state.furnishings.rug = 1
  queueEvent(state, 'wedding', `wedding-${state.dynasty.generation}`)
  writeChronicle(state, `Весілля — ${state.hero.name} і ${name}.`, state.hours, state.dynasty.generation === 1 ? 'wedding' : undefined)
  return true
}

export function birth(state: GameState, kind: ChildKind, name: string) {
  if (!canBirth(state)) return false
  state.family.children.push({ name, kind, bornAt: state.hours })
  state.dynasty.children.push(newDescendant(state.dynasty.generation))
  queueEvent(state, 'christening', `child-${state.family.children.length}`)
  writeChronicle(state, `${kind === 'daughter' ? 'Народилася донька' : 'Народився син'} — ${name}.`, state.hours, state.family.children.length === 1 ? 'child' : undefined)
  return true
}

export function choosePath(state: GameState, index: number, path: ChildPath) {
  const child = state.family.children[index]
  const profile = state.dynasty.children[index]
  if (!child || childAge(state, index) < 12 || profile.path || index === state.dynasty.currentHeir) return
  profile.path = path
  writeChronicle(state, `${child.name} обирає життєвий шлях — ${paths[path].toLowerCase()}.`)
  return `Обрано шлях — ${paths[path]}.`
}

export function marryChild(state: GameState, index: number) {
  const child = state.family.children[index]
  const profile = state.dynasty.children[index]
  if (!child || childAge(state, index) < 18 || profile.partner || index === state.dynasty.currentHeir || away(state, index)) return
  profile.partner = randomName(child.kind === 'son' ? womenNames : sonsNames)
  changeMood(state, 5)
  writeChronicle(state, `Весілля в родині — ${child.name} і ${profile.partner}.`)
  queueEvent(state, 'wedding', `kin-${index}`)
  return `Родина святкує шлюб — ${child.name} і ${profile.partner}.`
}

export function succeed(state: GameState) {
  if (!canSucceed(state)) return
  const { dynasty, family, hero } = state
  const index = dynasty.heir!
  const child = family.children[index]
  const profile = dynasty.children[index]
  const previous = hero.name
  const previousWoman = dynasty.currentHeir !== undefined && family.children[dynasty.currentHeir].kind === 'daughter'
  const death = heroAge(state) >= 70
  dynasty.generation++
  dynasty.currentHeir = index
  dynasty.heroBornAt = child.bornAt
  dynasty.skills = { ...profile.hand.skills }
  dynasty.heroPractice = profile.hand.practice
  delete profile.hand.job
  dynasty.heir = undefined
  dynasty.urgent = undefined
  dynasty.spouse = newHand()
  dynasty.priorities = [...Object.keys(duties) as Duty[]]
  family.spouse = profile.partner
  family.spouseType = profile.partner ? 'carpathian' : undefined
  family.courtship = undefined
  family.celebrationUntil = 0
  hero.name = child.name
  for (const { target, action, progress } of hero.queue) {
    if (progress && resumable(action)) state.pausedWork.push({ target, action, progress })
  }
  hero.queue.length = 0
  hero.needs = { health: profile.hand.health, warmth: 75, rest: 85, satiety: 75 }
  Object.assign(hero.position, heroStart)
  if (death) queueEvent(state, 'memorial', `generation-${dynasty.generation - 1}`)
  const message = `${previous} ${death ? (previousWoman ? 'відійшла.' : 'відійшов.') + ' Господарство успадковує' : 'передає господарство. Справу продовжує'} ${child.name}. Покоління ${dynasty.generation}.`
  writeChronicle(state, message)
  return message
}

export function prioritize(state: GameState, duty: Duty) {
  state.dynasty.priorities = [duty, ...state.dynasty.priorities.filter(item => item !== duty)]
}

export function requestDuty(state: GameState, duty: Duty) {
  if (!state.family.spouse || away(state, 'spouse')) return 'Дайте наказ, коли подружжя буде вдома.'
  const target = availableJob(state, duty, state.dynasty.spouse, true)
  if (!target) return `Зараз немає доступної роботи — ${duties[duty]}.`
  if (state.dynasty.spouse.job?.duty !== duty) state.dynasty.spouse.job = undefined
  state.dynasty.urgent = duty
  return `Ручний наказ — ${duties[duty]}.`
}

export function hire(state: GameState, contract: Contract, good: WageGood) {
  const offer = contracts[contract]
  if (state.dynasty.workers.some(worker => worker.contract === contract)) return 'Цей працівник уже найнятий.'
  if (!hasInterior(state.plots.cabin.stage)) return 'Спершу добудуйте хату для працівників.'
  if (contract === 'shepherd' && state.livestock.buySheep === undefined) return 'Для вівчаря потрібна отара.'
  if (state.money < offer.pay || !state.stock[good]) return 'Бракує монет або домовленого товару.'
  state.money -= offer.pay
  state.stock[good]--
  state.dynasty.workers.push({
    contract, good, payAt: state.hours + 7 * 24,
    endsAt: offer.days ? state.hours + offer.days * 24 : 0, hand: newHand(),
  })
  return `Найнято — ${offer.name}. Щотижнева оплата — ${offer.pay} кр. і 1 × ${goods[good]}.`
}

function availableJob(state: GameState, duty: Duty, hand: Hand, urgent = false) {
  const coworkers = [state.dynasty.spouse, ...state.dynasty.workers.map(worker => worker.hand),
    ...state.dynasty.children.map(child => child.hand)]
  const stock = state.stock
  return jobLists[duty].find(([target, action]) => {
    if (!urgent) {
      if (action === 'sowVegetables' && stock.vegetables >= 8 || action === 'sowCorn' && stock.corn >= 8) return false
      if (action === 'sow' && (stock.potato >= 8 || stock.seed >= 12 && foodCount(stock) >= 8)) return false
      if (action === 'milkAnimals' && stock.milk >= 4 || action === 'collectEggs' && stock.eggs >= 8 ||
        action === 'shearSheep' && stock.wool >= 10 || action === 'collectHoney' && stock.honey >= 6 ||
        action === 'spin' && stock.yarn >= 4 || action === 'weave' && stock.lizhnyk >= 4) return false
      if (action === 'forage' && foodCount(stock) >= 8 && stock.herbs >= 6 ||
        action === 'pickMushrooms' && stock.mushrooms >= 6 || action === 'pickApples' && stock.apples >= 5) return false
    }
    if (!urgent && (action === 'bake' && state.stock.bread >= 4 || action === 'makeBudz' && state.stock.budz >= 4 ||
      action === 'lightStove' && (state.stoveHours > 0 || state.stock.flour < 2 || !state.stock.water || state.stock.bread >= 4))) return false
    if (state.hero.queue.some(job => job.target === target && job.action === action)) return false
    if (coworkers.some(person => person !== hand && person.job?.target === target && person.job.action === action)) return false
    return !blocked(state, target, action, undefined, true)
  })
}

function work(state: GameState, hand: Hand, seed: number, priorities: readonly Duty[], hours: number, notify: Notice,
  urgent?: Duty) {
  if ((!urgent && (state.hours % 24 < 8 || state.hours % 24 >= 18)) || hand.health < 25) return
  if (!hand.job) {
    if (!urgent && Math.round(state.hours * 60) % 10 !== 0) return
    for (const duty of urgent ? [urgent] : priorities) {
      const job = availableJob(state, duty, hand, !!urgent)
      if (job) {
        hand.job = { duty, target: job[0], action: job[1], progress: 0 }
        break
      }
    }
  }
  const job = hand.job
  if (!job) return
  if (!isInteriorTarget(job.target) && peakStorm(stormProgress(state.hours))) return
  job.progress += hours * cookingPace(state, job.target, job.action) * skillPace(hand.skills, job.action) * rankPace(hand.practice) * (hand.health / 200 + .5) *
    traitPair(seed).reduce((rate, trait) => rate * traits[trait].pace, 1)
  if (job.progress + 1e-8 < actions[job.action].hours) return
  delete hand.job
  if (blocked(state, job.target, job.action, undefined, true)) return urgent
  state.pausedWork = state.pausedWork.filter(q => q.target !== job.target || q.action !== job.action)
  finish(state, job.target, job.action)
  const index = state.dynasty.children.findIndex(child => child.hand === hand)
  const worker = state.dynasty.workers.find(worker => worker.hand === hand)
  const name = worker ? contracts[worker.contract].name : hand === state.dynasty.spouse ? state.family.spouse : state.family.children[index]?.name
  practice(state, hand.skills, job.action, actions[job.action].hours, notify, name ?? 'Наймит')
  hand.today ??= {}
  hand.today[job.duty] = (hand.today[job.duty] ?? 0) + 1
  hand.practice += actions[job.action].hours
  if (urgent) notify(`Доручення виконано. ${actions[job.action].name}.`)
  return urgent
}

export function updateHousehold(state: GameState, hours: number, notify: Notice) {
  const { dynasty } = state
  if (!state.family.spouse && !dynasty.workers.length && !dynasty.children.length) return
  if (state.family.spouse && !away(state, 'spouse')) {
    if (work(state, dynasty.spouse, dynasty.generation, dynasty.priorities, hours, notify, dynasty.urgent)) dynasty.urgent = undefined
    // The site might have changed while the spouse was on the way to the work.
    if (dynasty.urgent && !dynasty.spouse.job && !availableJob(state, dynasty.urgent, dynasty.spouse, true)) {
      notify('Доручення довелося відкласти. Перевірте місце роботи й припаси.')
      dynasty.urgent = undefined
    }
  }
  for (const worker of dynasty.workers) {
    const offer = contracts[worker.contract]
    work(state, worker.hand, Object.keys(contracts).indexOf(worker.contract) + 5, offer.duties, hours, notify)
  }
  for (const [index, child] of dynasty.children.entries()) {
    const age = childAge(state, index)
    if (index === dynasty.currentHeir || !child.path || age < 14 || age >= 70 || away(state, index)) continue
    if (child.path === 'work') work(state, child.hand, index + 9, ['garden', 'gathering', 'animals'], hours, notify)
    if (child.path === 'craft') work(state, child.hand, index + 9, ['textiles', 'cooking'], hours, notify)
  }
}

function recover(hand: Hand, seed: number, hardship: number) {
  const vigor = traitPair(seed).reduce((sum, trait) => sum + traits[trait].vigor, 0)
  hand.health = Math.min(100, Math.max(10, hand.health + 3 + vigor - hardship))
}

export function closeWorkday(state: GameState, notify: Notice) {
  const { dynasty, family, stock } = state
  const lines: string[] = []
  function tally(name: string, hand: Hand) {
    if (!hand.today) return
    const jobs = (Object.keys(hand.today) as Duty[]).map(key => duties[key].toLowerCase() + ' × ' + hand.today![key])
    lines.push(name + ' — ' + jobs.join(', '))
    delete hand.today
  }
  if (family.spouse) tally(family.spouse, dynasty.spouse)
  for (const worker of dynasty.workers) tally(contracts[worker.contract].name, worker.hand)
  dynasty.children.forEach((child, i) => tally(family.children[i].name, child.hand))
  const mouths = Number(!!family.spouse && !away(state,'spouse')) + dynasty.workers.length +
    Number(['winter','resident'].includes(state.elder.home)) +
    family.children.filter((_, i) => i !== dynasty.currentHeir && !away(state,i)).length
  let portions = 0
  for (const good of [...edibleGoods] as const) {
    const quantity = Math.min(mouths - portions, stock[good])
    stock[good] -= quantity
    portions += quantity
    if (portions === mouths) break
  }
  reconcileMeals(state)
  if (mouths) {
    if (state.stoveHours > 0 && family.spouse && state.stoveLevel >= 3 && portions === mouths) changeMood(state, stoveBenefit(state).rest - 2)
    if (portions < mouths) changeMood(state,-1)
    lines.push('За вечерею вистачило їжі для ' + portions + ' з ' + mouths + ' людей')
  }
  if (lines.length) {
    dynasty.report = lines.join('. ').slice(0, 1000)
    notify(dynasty.report)
  }
}

export function hourlyPayroll(state: GameState, notify: Notice) {
  const { dynasty } = state
  if (!dynasty.workers.length) return
  dynasty.workers = dynasty.workers.filter(worker => {
    const offer = contracts[worker.contract]
    if (worker.endsAt && state.hours >= worker.endsAt) {
      notify(`Сезонний найм завершився — ${offer.name}.`)
      return false
    }
    if (state.hours < worker.payAt) return true
    if (state.money < offer.pay || !state.stock[worker.good]) {
      notify(`${offer.name} залишає двір. Бракує погодженої оплати.`)
      return false
    }
    state.money -= offer.pay
    state.stock[worker.good]--
    worker.payAt += 7 * 24
    return true
  })
}

export function householdDay(state: GameState, notify: Notice) {
  const { dynasty } = state
  const hardship = Number(state.hero.needs.satiety < 20) * 4 + Number(state.hero.needs.warmth < 20) * 4
  recover(dynasty.spouse, dynasty.generation, hardship)
  for (const worker of dynasty.workers) recover(worker.hand, Object.keys(contracts).indexOf(worker.contract) + 5, hardship)
  for (const [index, child] of dynasty.children.entries()) {
    recover(child.hand, index + 9, hardship)
    if (!child.grown && childAge(state, index) >= 18) {
      child.grown = true
      writeChronicle(state, `${state.family.children[index].name} досягає повноліття.`)
    }
    if (index !== dynasty.currentHeir && Math.floor(state.hours / 24) % 7 === 0 && childAge(state, index) >= 12) {
      if (child.path === 'literacy') { child.hand.practice++; changeMood(state, 1) }
      if (child.path === 'traditions') { child.hand.practice++; state.honor++ }
    }
  }
  if (heroAge(state) >= 70) {
    dynasty.heir ??= state.family.children.findIndex((_, index) => heirEligible(state, index))
    if (dynasty.heir < 0) dynasty.heir = undefined
    const change = succeed(state)
    if (change) notify(change)
  }
}
