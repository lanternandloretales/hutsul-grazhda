export interface Point { x: number; y: number }
export interface Plot extends Point { id: string; name: string; use: 'cabin' | 'garden' }
export type PlotStage = 'tree' | 'stump' | 'rocks' | 'empty' | 'kurenFrame' | 'kuren' | 'hutSite' | 'hutFooting'
  | 'foundation' | 'walls' | 'rafters' | 'roof' | 'fortress' | 'tilled' | 'sown'

export const mapSize = 42
export const tileWidth = 72
export const tileHeight = tileWidth / Math.sqrt(3)
const atPercent = (x: number, y: number): Point => ({ x: x * mapSize / 100, y: y * mapSize / 100 })
export const home = atPercent(45, 55.5)
export const heroStart = atPercent(45.1, 58)
export const tent = atPercent(42.5, 54)
export const fire = atPercent(47.1, 55.3)
export const bridge = atPercent(81.5, 79)
export const bridgeRow = bridge.y
export const entrance = atPercent(56, 10)
export const guestPlace = atPercent(49.5, 53.9)
export const forest = atPercent(19, 21)
export const meadow = atPercent(53, 32)
export const plots: Plot[] = [
  { id: 'cabin', name: 'Головне житло', use: 'cabin', ...atPercent(35, 51.5) },
  { id: 'garden', name: 'Город', use: 'garden', ...atPercent(49, 72) },
]
export const trees: Point[] = [
  atPercent(10.5, 41), atPercent(16.5, 25), atPercent(24, 24),
  atPercent(19.3, 30), atPercent(12.5, 49.5), atPercent(14.5, 43),
  atPercent(28.5, 31), atPercent(36.5, 20), atPercent(43, 24.5),
]
export const bushes: Point[] = [
  atPercent(36, 40), atPercent(26, 63), atPercent(64, 52),
  atPercent(6.8, 64.4), atPercent(22.2, 25.2), atPercent(15.4, 38.5),
]
export const boulders = [atPercent(7.1, 45.7), atPercent(52, 63)]
// Shaded ground on the painted western and upper forest margins.
export const mushrooms = [atPercent(7, 37), atPercent(17.5, 22), atPercent(40, 16)]
export const orchard = atPercent(34, 68)
export const fenceSites = [atPercent(56, 74.5), atPercent(59, 74.8), atPercent(66, 75.3), atPercent(69, 75.6)]

export const buildingSites = {
  well: atPercent(67, 49),
  cellar: atPercent(26, 56),
  komora: atPercent(37, 36),
  woodshed: atPercent(28, 44),
  haystack: atPercent(63, 40),
  apiary: atPercent(25, 66),
  stable: atPercent(53, 38),
  coop: atPercent(60, 59),
  kennel: atPercent(57, 70),
  smokehouse: atPercent(40, 63),
  carpentry: atPercent(42, 45),
  dairy: atPercent(48, 30),
  forge: atPercent(66, 61),
  banya: atPercent(72, 66),
  gate: atPercent(62, 75),
  shrine: atPercent(41, 75),
  mill: atPercent(47, 46),
  cart: atPercent(53, 64),
  chopping: atPercent(34, 42),
  bench: atPercent(41, 51),
  barrel: atPercent(29, 51.5),
}
export type BuildingId = keyof typeof buildingSites
export const buildingIds = Object.keys(buildingSites) as BuildingId[]

const riverPoints = [[0, 68], [25, 77], [45, 90], [60, 94], [79, 83.5], [100, 66]]
export function riverX(y: number) {
  const percent = Math.max(0, Math.min(100, y * 100 / mapSize))
  const end = riverPoints.findIndex(([row]) => row >= percent)
  if (end === 0) return atPercent(riverPoints[0][1], 0).x
  const [startY, startX] = riverPoints[end - 1]
  const [endY, endX] = riverPoints[end]
  return atPercent(startX + (endX - startX) * (percent - startY) / (endY - startY), 0).x
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export function project({ x, y }: Point): Point {
  const upland = Math.max(0, 16 - y) / 16
  const hill = Math.min(1, Math.abs(x - riverX(y)) / 20)
  return { x: (x - y) * tileWidth / 2, y: (x + y) * tileHeight / 2 - upland * hill * 145 }
}

export function route(from: Point, to: Point): Point[] {
  const fromEast = from.x > riverX(from.y)
  if (fromEast === (to.x > riverX(to.y))) return [to]
  const crossing = riverX(bridgeRow)
  const west = { x: crossing - 2.1, y: bridgeRow }
  const east = { x: crossing + 2.1, y: bridgeRow }
  return fromEast ? [east, west, to] : [west, east, to]
}
