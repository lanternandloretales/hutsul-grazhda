export const resources = {
  wood: 'Дрова', wool: 'Вовна', cheese: 'Бринза', coins: 'Монети',
} as const

export const places = {
  wood: { title: 'Дрова', hint: 'Нарубати дров', icon: 'wood' },
  sheep: { title: 'Кошара', hint: 'Доглянути овець', icon: 'wool' },
  garden: { title: 'Город', hint: 'Посадити та зібрати городину', icon: 'garden' },
  well: { title: 'Криниця', hint: 'Набрати води для городу', icon: 'water' },
} as const

export type Place = keyof typeof places
export type Resource = keyof typeof resources
export type Speed = 0 | 1 | 2
export type Upgrade = 'apiary' | 'flock'

export const family = [
  { name: 'Господар', color: 'rust' },
  { name: 'Господиня', color: 'green' },
] as const

export const actions = {
  chop: { title: 'Нарубати дров', duration: 3.8, place: 'wood', worker: 0 },
  shear: { title: 'Постригти овець', duration: 4.5, place: 'sheep', worker: 0 },
  cheese: { title: 'Зробити бринзу', duration: 5.2, place: 'sheep', worker: 1 },
  plant: { title: 'Посадити городину', duration: 3.5, place: 'garden', worker: 1 },
  harvest: { title: 'Зібрати врожай', duration: 3.4, place: 'garden', worker: 1 },
  draw: { title: 'Набрати води', duration: 2.8, place: 'well', worker: 1 },
} as const satisfies Record<string, { title: string; duration: number; place: Place; worker: number }>

export type Action = keyof typeof actions

interface Job {
  action: Action
  elapsed: number
}

export interface GameState {
  version: 1
  stock: Record<Resource, number>
  upgrades: Record<Upgrade, boolean>
  jobs: [Job | null, Job | null]
  water: boolean
  plantedAt: number | null
  time: number
  speed: Speed
}

const storageKey = 'hutsul-grazhda-v1'
export const dayLength = 96
const growTime = 15

export const upgrades = {
  apiary: { title: 'Пасіка', description: '+3 монети на світанку', cost: 16, icon: 'apiary' },
  flock: { title: 'Більше овець', description: '+2 вівці та більший надій і настриг', cost: 24, icon: 'wool' },
} as const

export const salePrices = { wool: 3, cheese: 5 } as const
export type Sale = keyof typeof salePrices

export function loadGame(): GameState {
  const initial: GameState = {
    version: 1,
    stock: { wood: 4, wool: 0, cheese: 0, coins: 8 },
    upgrades: { apiary: false, flock: false },
    jobs: [null, null],
    water: false,
    plantedAt: null,
    time: 0,
    speed: 1,
  }
  try {
    const stored = localStorage.getItem(storageKey)
    if (!stored) return initial
    const saved: GameState = JSON.parse(stored)
    if (saved?.version !== 1 || !Number.isFinite(saved.time) || saved.time < 0) return initial
    if (![0, 1, 2].includes(saved.speed) || Object.keys(resources).some((key) => {
      const value = saved.stock?.[key as Resource]
      return !Number.isInteger(value) || value < 0
    })) return initial
    if (!Array.isArray(saved.jobs) || saved.jobs.length !== family.length || saved.jobs.some((job) =>
      job !== null && (!Object.hasOwn(actions, job.action) || !Number.isFinite(job.elapsed) || job.elapsed < 0),
    )) return initial
    return { ...initial, ...saved, upgrades: { ...initial.upgrades, ...saved.upgrades } }
  } catch {
    return initial
  }
}

export function saveGame(state: GameState) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state))
  } catch {
    return false
  }
  return true
}

export function gardenGrowth(state: GameState) {
  return state.plantedAt === null ? 0 : Math.min(1, (state.time - state.plantedAt) / growTime)
}

export function placeActions(place: Place, state: GameState): Action[] {
  switch (place) {
    case 'wood': return ['chop']
    case 'sheep': return ['shear', 'cheese']
    case 'garden': return [state.plantedAt === null ? 'plant' : 'harvest']
    case 'well': return ['draw']
  }
}

export function actionReward(action: Action, state: GameState) {
  switch (action) {
    case 'chop': return '+3 дрова'
    case 'shear': return state.upgrades.flock ? '+3 вовни' : '+2 вовни'
    case 'cheese': return state.upgrades.flock ? '+2 бринзи' : '+1 бринза'
    case 'plant': return 'Достигає за 15 с'
    case 'harvest': return '+5 монет'
    case 'draw': return 'Наповнює відро'
  }
}

export function actionBlock(action: Action, state: GameState) {
  if (state.jobs.some((job) => job?.action === action)) return 'Робота вже триває'
  if (state.jobs.every(Boolean)) return 'Усі зайняті'
  if (action === 'draw' && state.water) return 'Відро вже повне'
  if (action === 'plant' && !state.water) return 'Спершу наберіть води в криниці'
  if (action === 'harvest' && gardenGrowth(state) < 1) return 'Городина ще достигає'
  return ''
}

export function assignJob(action: Action, state: GameState) {
  if (actionBlock(action, state)) return null
  const preferred = actions[action].worker
  const worker = state.jobs[preferred] ? 1 - preferred : preferred
  state.jobs[worker] = { action, elapsed: 0 }
  return family[worker].name
}

export function finishJob(action: Action, state: GameState) {
  switch (action) {
    case 'chop':
      state.stock.wood += 3
      break
    case 'shear':
      state.stock.wool += state.upgrades.flock ? 3 : 2
      break
    case 'cheese':
      state.stock.cheese += state.upgrades.flock ? 2 : 1
      break
    case 'plant':
      state.water = false
      state.plantedAt = state.time
      return 'Городину посаджено'
    case 'harvest':
      state.plantedAt = null
      state.stock.coins += 5
      break
    case 'draw':
      state.water = true
      return 'Відро повне. Можна садити городину'
  }
  return actionReward(action, state)
}
