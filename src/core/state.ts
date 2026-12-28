import { startingGoods, type Inventory } from '../entities/inventory'
import type { Family, FamilyNames } from '../entities/family'
import { startingPerson, type Person } from '../entities/person'
import type { LivestockAction } from '../systems/animals'
import type { WildlifeEncounter } from '../systems/wildlife'
import { boulders, buildingIds, entrance, mushrooms, plots, trees, bushes, type BuildingId, type PlotStage, type Point } from '../world/map'

export type Speed = 0 | 1 | 2 | 4
export type VisitPhase = 'pending' | 'arriving' | 'waiting' | 'leaving' | 'done'
export const speeds: Speed[] = [0, 1, 2, 4]

export interface GameState {
  version: 3
  hours: number
  speed: Speed
  money: number
  honor: number
  stock: Inventory
  hero: Person
  family: Family
  plots: Record<string, { stage: PlotStage; readyAt: number }>
  trees: ('tree' | 'stump' | 'cleared')[]
  bushes: number[]
  boulders: boolean[]
  mushrooms: number[]
  orchardReadyAt: number | null
  buildings: Record<BuildingId, number>
  gateOverride: boolean | null
  livestock: Partial<Record<LivestockAction, number>>
  wildlifeEncounter?: WildlifeEncounter
  fireHours: number
  torchHours: number
  woodDrying: number
  stoveLevel: 1 | 2 | 3 | 4
  stoveHours: number
  tableSet: boolean
  produceReadyAt: Partial<Record<'milkAnimals' | 'collectEggs' | 'collectHoney' | 'shearSheep', number>>
  guest: { phase: VisitPhase; position: Point }
}

export function newGame(name?: string, preferred: FamilyNames = { spouse: '', daughter: [], son: [] }): GameState {
  return {
    version: 3,
    hours: 8,
    speed: 1,
    money: 78,
    honor: 0,
    stock: { ...startingGoods },
    hero: startingPerson(name),
    family: { preferred, children: [], celebrationUntil: 0 },
    plots: Object.fromEntries(plots.map(plot => [plot.id, { stage: plot.use === 'garden' ? 'rocks' : 'empty', readyAt: 0 }])),
    trees: trees.map((_, index) => index === 3 ? 'cleared' : 'tree'),
    bushes: bushes.map(() => 0),
    boulders: boulders.map((_, index) => index === 1), // The garden plot supplies the other starting boulder.
    mushrooms: mushrooms.map(() => 0),
    orchardReadyAt: null,
    buildings: Object.fromEntries(buildingIds.map(id => [id, 0])) as GameState['buildings'],
    gateOverride: null,
    livestock: {},
    fireHours: 3,
    torchHours: 0,
    woodDrying: 0,
    stoveLevel: 1,
    stoveHours: 0,
    tableSet: false,
    produceReadyAt: {},
    guest: { phase: 'pending', position: { ...entrance } },
  }
}
