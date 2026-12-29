import { seasonAt } from '../core/calendar'
import type { GameState } from '../core/state'
import type { SpriteKey } from '../render/assetPaths'
import { wolfRisk, nightVisit, type LivestockAction } from './animals'

export const wildlifeEvents = {
  bearTracks: {
    title: 'Сліди ведмедя', sprite: 'bear',
    description: 'На вологій землі під смереками видніються свіжі відбитки широких лап. Сліди ведуть углиб лісу.',
  },
  winterWolves: {
    title: 'Зграя вовків узимку', sprite: 'wolf',
    description: 'Із засніженого узлісся долинає протяжне виття. За потічком йому озивається решта зграї.',
  },
  wolvesRepelled: {
    title: 'Пес відігнав вовків', sprite: 'wolf',
    description: 'Щойно за брамою зарипів сніг, пес здійняв ґвалт. Вовки покрутилися під тином і подалися до лісу. Отара ціла.',
  },
  forestDeer: {
    title: 'Олень на узліссі', sprite: 'deer',
    description: 'Поміж буками на мить завмирає олень. Почувши кроки, він ховається за деревами.',
  },
  gardenBoar: {
    title: 'Кабан біля городу', sprite: 'wild_boar',
    description: 'На краю городу розрита земля. Кабан хрюкає в заростях і зникає в гущавині.',
  },
  wolfAttack: {
    title: 'Вовк напав на двір', sprite: 'wolf',
    description: 'Уночі вовк пробрався на подвір’я і напав на худобу.',
  },
  bearAttack: {
    title: 'Ведмідь напав на двір', sprite: 'bear',
    description: 'Ведмідь вийшов із лісу й дістався до худоби. Міцна огорожа та пес допомагають відлякувати хижаків.',
  },
} as const satisfies Record<string, { title: string; sprite: SpriteKey; description: string }>

export type WildlifeEventId = keyof typeof wildlifeEvents
export type WildlifeEncounter =
  | { kind: Exclude<WildlifeEventId, 'wolfAttack' | 'bearAttack'> }
  | { kind: 'wolfAttack' | 'bearAttack'; lost: LivestockAction }

const woodlandEncounters = ['bearTracks', 'forestDeer', 'gardenBoar'] as const

export function wildlifeEncounterAtHour(state: GameState, hour: number): WildlifeEncounter | undefined {
  const day = Math.floor(state.hours / 24)
  const encounterDay = day % 14 === 7
  if (hour === 22) {
    if (day > 20 && day % 61 === 6 && seasonAt(state.hours) !== 'Зима') {
      const lost = nightVisit(state, true)
      if (lost) return { kind: 'bearAttack', lost }
    }
    if (!encounterDay || seasonAt(state.hours) !== 'Зима') return
    const lost = nightVisit(state)
    if (lost) return { kind: 'wolfAttack', lost }
    return { kind: wolfRisk(state) === 0 ? 'wolvesRepelled' : 'winterWolves' }
  }
  if (hour === 10 && encounterDay && seasonAt(state.hours) !== 'Зима') {
    return { kind: woodlandEncounters[Math.floor(day / 14) % woodlandEncounters.length] }
  }
}
