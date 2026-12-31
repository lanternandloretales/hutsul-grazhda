import { seasonAt, seasonKey } from '../core/calendar'
import { writeChronicle } from '../core/chronicle'
import type { GameState } from '../core/state'
import type { Need } from '../entities/person'
import { edibleGoods, foodCount, type Meal } from '../entities/inventory'
import { buildingIds, gardenIds } from '../world/map'
import { actions, blocked, mealValue, siteActions, type ActionKey } from './actions'
import { isNight, wolfRisk } from './animals'
import { construction, hasInterior } from './construction'
import { reconcileMeals } from './hearth'
import { finish } from './homestead'
import { away } from './market'
import { heatingHours, hayPerDay, perishableGoods } from './survival'

export function reflex(s: GameState, need: Need): { site: string; action?: ActionKey; meal?: Meal } {
  const house = hasInterior(s.plots.cabin.stage)
  const site = house && (s.stoveHours || !s.fireHours || s.fireRemoved) ? 'stove' : 'fire'
  if (need === 'rest') return { site: house ? 'bed' : 'tent', action: 'sleep' }
  if (need === 'satiety') {
    const score = (k: Meal) => mealValue(s,k) + (['kulesha','banosh','bread'].includes(k) ? 100 : 0)
    const meal = edibleGoods.filter(k => s.stock[k]).sort((a,b) => score(b)-score(a))[0]
    return meal ? { site:'bag', action:'eat', meal } : { site }
  }
  for (const action of ['cookRichTea','cookTea'] as const) if (!blocked(s,site,action)) return { site,action }
  return need === 'health' ? { site:'bag', action:'heal' } : { site:house ? 'stove' : 'fire', action:'warm' }
}

export function winterPlan(s: GameState) {
  const hay = hayPerDay(s)
  const mouths = 1 + Number(!!s.family.spouse) + s.dynasty.workers.length +
    Number(['winter','resident'].includes(s.elder.home)) + s.family.children.length - Number(s.dynasty.currentHeir !== undefined)
  const night = isNight(s.hours) ? s : { ...s, hours: Math.floor(s.hours/24)*24+21, gateOverride:null }
  return {
    heat: heatingHours(s)/24, mouths, food: foodCount(s.stock)/mouths,
    hay: hay ? s.stock.hay/hay : undefined, risk: Object.keys(s.livestock).some(k => k !== 'buyDog' && k !== 'adoptCat') ? wolfRisk(night) : 0,
    fresh: seasonAt(s.hours) === 'Літо' ? perishableGoods.filter(k => s.stock[k]) : [],
  }
}

export const portions = (s: GameState) => s.honor >= 10 ? 1 : 2
export function tolokaJobs(s: GameState) {
  const jobs: { site:string; action:ActionKey }[] = []
  for (const site of [...gardenIds,'cabin',...buildingIds]) {
    const action = siteActions(s,site).find(k => k === 'harvest' ||
      Object.hasOwn(construction,k) && actions[k].hours >= 3)
    if (action && !blocked(s,site,action,undefined,true) && !s.hero.queue.some(q => q.target === site)) jobs.push({site,action})
  }
  return jobs
}
export function tolokaLock(s: GameState) {
  if (s.community.tolokaSeason === seasonKey(s.hours)) return 'Толока вже була. Знову зберемося наступної пори.'
  if (!s.elder.endorsed) return 'Потрібне поручительство Діда.'
  if (s.honor < 0) return 'Поверніть довіру сусідів. Потрібна невід’ємна честь.'
  if (away(s,'hero')) return 'Скличте сусідів після повернення.'
  if (foodCount(s.stock) < portions(s)) return 'Бракує готових порцій для частування.'
}
export function toloka(s: GameState, site: string) {
  const lock = tolokaLock(s)
  if (lock) return lock
  const job = tolokaJobs(s).find(j => j.site === site)
  if (!job) return 'Справу вже завершено або бракує матеріалів.'
  let left = portions(s)
  for (const key of edibleGoods) {
    const take = Math.min(s.stock[key],left)
    s.stock[key] -= take
    left -= take
  }
  reconcileMeals(s)
  finish(s,site,job.action)
  s.pausedWork = s.pausedWork.filter(q => q.target !== site || q.action !== job.action)
  s.community.tolokaSeason = seasonKey(s.hours)
  s.honor++
  const text = job.action === 'harvest' ? 'За спільною роботою й сонце не встигло сісти, а врожай уже зібрали.'
    : 'Зійшлися сусіди на толоку. До вечері впорались зі справою «' + actions[job.action].name + '».'
  writeChronicle(s,text)
  return text
}
