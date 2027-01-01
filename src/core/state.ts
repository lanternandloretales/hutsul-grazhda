import { startingGoods, type Inventory } from '../entities/inventory'
import type { Family, FamilyNames } from '../entities/family'
import { newDynasty, type Dynasty } from '../entities/dynasty'
import type { ChronicleEntry } from './chronicle'
import { startingPerson, type Order, type Person } from '../entities/person'
import type { LivestockAction } from '../systems/animals'
import type { WildlifeEncounter } from '../systems/wildlife'
import { emptyFurnishings, type Furnishings } from '../systems/interior'
import { startingCommunity, type CommunityState } from '../systems/community'
import { startingElder, type ElderState } from '../systems/elder'
import { startingMarket, type MarketState } from '../systems/market'
import { boulders, buildingIds, defaultYardSlots, entrance, initialTreeCount, mushrooms, plots, trees, bushes, type BuildingId, type PlotStage, type Point, type YardProp } from '../world/map'

export type Speed = 0 | 1 | 2 | 4
export type VisitPhase = 'pending' | 'arriving' | 'waiting' | 'leaving' | 'done'
export const speeds: Speed[] = [0, 1, 2, 4]

export interface GameState {
  version: 9
  firstSteps: number
  camp: 'tent' | 'kurenFrame' | 'kuren' | 'packed'
  pausedWork: Pick<Order, 'target' | 'action' | 'progress'>[]
  room: { position: Point; facing: number }
  lastSpeed: Exclude<Speed, 0>
  fireRemoved: boolean
  settings: {
    vibration: boolean; freeTime: boolean; muted: boolean; musicVolume: number; ambienceVolume: number; sfxVolume: number
    contrast: number; sharpness: number; goalCollapsed: boolean
  }
  dynasty: Dynasty
  chronicle: ChronicleEntry[]
  survival: {
    damage: Partial<Record<BuildingId | 'cabin', number>>
    spoiled?: number
    spoilage: Partial<Record<keyof Inventory, number>>
    feedDue?: number
    care: number
    unfed: boolean
    toolQuality: 0 | 1 | 2 | 3
    toolWear: number
    forgeHours: number
    smokeHours: number
  }
  hours: number
  speed: Speed
  money: number
  honor: number
  stock: Inventory
  hero: Person
  family: Family
  community: CommunityState
  elder: ElderState
  market: MarketState
  plots: Record<string, { stage: PlotStage; readyAt: number; watered?: boolean; crop?: 'potato' | 'vegetables' | 'corn' }>
  trees: ('tree' | 'stump' | 'cleared')[]
  bushes: number[]
  boulders: boolean[]
  mushrooms: number[]
  orchardReadyAt: number | null
  buildings: Record<BuildingId, number>
  yardPropSlots: (YardProp | null)[]
  gateOverride: boolean | null
  livestock: Partial<Record<LivestockAction, number>>
  wildlifeEncounter?: WildlifeEncounter
  barrelWater: number
  cat: { name?: string; choice?: 'guard' | 'follow' }
  oven: Partial<Record<'kulesha' | 'banosh' | 'bread', number>>
  damp: boolean
  fireHours: number
  stoveLevel: 1 | 2 | 3 | 4
  stoveHours: number
  houseLevel: 1 | 2
  furnishings: Furnishings
  tableSet: boolean
  produceReadyAt: Partial<Record<'milkAnimals' | 'collectEggs' | 'collectHoney' | 'shearSheep', number>>
  guest: { phase: VisitPhase; position: Point }
}

export function newGame(name?: string, preferred: FamilyNames = { spouse: '', daughter: [], son: [] }): GameState {
  const hero = startingPerson(name)
  return {
    version: 9,
    firstSteps: 0,
    camp: 'tent',
    pausedWork: [],
    room: { position: { x: 538, y: 252 }, facing: -1 },
    lastSpeed: 1,
    fireRemoved: false,
    settings: {
      vibration: true, freeTime: false, muted: false, musicVolume: .38, ambienceVolume: .45, sfxVolume: .8,
      contrast: .18, sharpness: .65, goalCollapsed: false,
    },
    dynasty: newDynasty(),
    chronicle: [{ at: 8, text: `${hero.name} оселився біля потічка. Тут почалася історія роду.` }],
    survival: { damage: {}, spoilage: {}, care: 0, unfed: false, toolQuality: 1, toolWear: 0, forgeHours: 0, smokeHours: 0 },
    hours: 8,
    speed: 1,
    money: 24,
    honor: 0,
    stock: { ...startingGoods },
    hero,
    family: { preferred: structuredClone(preferred), children: [], celebrationUntil: 0 },
    community: startingCommunity(),
    elder: startingElder(),
    market: startingMarket(),
    plots: Object.fromEntries(plots.map(plot => [plot.id, { stage: plot.id === 'garden' ? 'rocks' : 'empty', readyAt: 0 }])),
    trees: trees.map((_, index) => index < initialTreeCount ? 'tree' : 'cleared'),
    bushes: bushes.map(() => 0),
    boulders: boulders.map((_, index) => index === 1), // The garden plot supplies the other starting boulder.
    mushrooms: mushrooms.map(() => 0),
    orchardReadyAt: null,
    buildings: Object.fromEntries(buildingIds.map(id => [id, 0])) as GameState['buildings'],
    yardPropSlots: defaultYardSlots(),
    gateOverride: null,
    livestock: {},
    barrelWater: 0,
    cat: {}, oven: {}, damp: false,
    fireHours: 8,
    stoveLevel: 1,
    stoveHours: 0,
    houseLevel: 1,
    furnishings: emptyFurnishings(),
    tableSet: false,
    produceReadyAt: {},
    guest: { phase: 'pending', position: { ...entrance } },
  }
}
