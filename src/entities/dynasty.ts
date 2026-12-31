import { newSkills, type Skills } from './mastery'
import type { ActionKey } from '../systems/actions'
import type { Good } from './inventory'

export const yearHours = 365 * 24
export const duties = {
  cooking: 'Готування', garden: 'Город', animals: 'Худоба', textiles: 'Ткацтво', gathering: 'Збирання',
} as const
export type Duty = keyof typeof duties
export const dutyKeys = Object.keys(duties) as Duty[]

export const paths = { work: 'Робота', craft: 'Ремесло', literacy: 'Грамота', traditions: 'Традиції' } as const
export type ChildPath = keyof typeof paths

export const traits = {
  swift: { name: 'Проворність', pace: 1.2, vigor: -.3, line: 'Доки сонце за смереку зайде, я вже й упораюся.' },
  sturdy: { name: 'Витривалість', pace: 1.06, vigor: 1, line: 'Дайте мені роботу, що потребує міцних рук.' },
  patient: { name: 'Терплячість', pace: .98, vigor: .7, line: 'Я не кваплюся. Хочу, щоб зроблене служило довго.' },
  careful: { name: 'Обережність', pace: .94, vigor: 1.3, line: 'Спершу гляну, чи все до ладу.' },
} as const
export type Trait = keyof typeof traits
export const traitKeys = Object.keys(traits) as Trait[]
export const traitPair = (seed: number) => [traitKeys[seed % 4], traitKeys[(seed + 1 + Math.floor(seed / 4) % 3) % 4]]
export const rankPace = (practice: number) => practice >= 45 ? 1.3 : practice >= 12 ? 1.15 : 1

export interface Hand {
  today?: Partial<Record<Duty, number>>
  skills: Skills
  practice: number
  health: number
  job?: { duty: Duty; target: string; action: ActionKey; progress: number }
}
export const newHand = (): Hand => ({ skills: newSkills(), practice: 0, health: 100 })

export interface Descendant {
  generation: number
  path?: ChildPath
  partner?: string
  grown?: boolean
  hand: Hand
}
export const newDescendant = (generation: number): Descendant => ({ generation, hand: newHand() })
export const wageGoods = ['bread', 'flour', 'potato', 'cheese', 'wood', 'wool', 'lizhnyk'] as const satisfies readonly Good[]
export type WageGood = typeof wageGoods[number]
export const contracts = {
  seasonal: { title: 'Сезонний наймит', pay: 4, days: 14, name: 'Семен', duties: ['garden', 'gathering'] },
  servant: { title: 'Постійна наймичка', pay: 6, days: 0, name: 'Катерина', duties: ['cooking', 'textiles', 'garden', 'gathering'] },
  shepherd: { title: 'Вівчар / ватаг', pay: 5, days: 0, name: 'Василь', duties: ['animals', 'gathering'] },
} as const satisfies Record<string, { title: string; pay: number; days: number; name: string; duties: readonly Duty[] }>
export type Contract = keyof typeof contracts
export const contractKeys = Object.keys(contracts) as Contract[]
export interface Worker {
  contract: Contract
  good: WageGood
  payAt: number
  endsAt: number
  hand: Hand
}

export interface Dynasty {
  report?: string
  generation: number
  heroBornAt: number
  skills: Skills
  heroPractice: number
  currentHeir?: number
  heir?: number
  spouse: Hand
  priorities: Duty[]
  urgent?: Duty
  children: Descendant[]
  workers: Worker[]
}
export const newDynasty = (): Dynasty => ({
  skills: newSkills(), generation: 1, heroBornAt: -27 * yearHours, heroPractice: 0,
  spouse: newHand(), priorities: [...dutyKeys], children: [], workers: [],
})
