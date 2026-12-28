export interface Point { x: number; y: number }
export interface Plot extends Point { id: string; name: string; use: 'cabin' | 'garden' }
export type PlotStage = 'tree' | 'stump' | 'rocks' | 'empty' | 'kurenFrame' | 'kuren' | 'hutSite' | 'hutFooting'
  | 'foundation' | 'walls' | 'rafters' | 'roof' | 'fortress' | 'tilled' | 'sown'

export const mapSize = 42
export const tileWidth = 72
export const tileHeight = tileWidth / Math.sqrt(3)
const atPercent = (x: number, y: number): Point => ({ x: x * mapSize / 100, y: y * mapSize / 100 })
export const home = atPercent(45, 55.5)
export const heroStart = atPercent(51, 55.3)
export const tent = atPercent(42.5, 54)
export const fire = atPercent(47.1, 55.3)
export const bridge = atPercent(81.5, 79)
export const bridgeRow = bridge.y
export const entrance = atPercent(56, 10)
export const guestPlace = atPercent(49.5, 53.9)
export const elderTrail = atPercent(35, 65)
export const elderPlace = atPercent(45, 57.7)
export const merchantPlace = atPercent(55, 52.5)
export const forest = atPercent(19, 21)
export const meadow = atPercent(53, 32)
export const plots: Plot[] = [
  { id: 'cabin', name: 'Головне житло', use: 'cabin', ...atPercent(35, 51.5) },
  { id: 'garden', name: 'Город', use: 'garden', ...atPercent(49, 72) },
]
export const trees: Point[] = [
  // Keep the original tree IDs for saved stumps and orders.
  atPercent(5.5, 27), atPercent(14, 18.2), atPercent(23, 20.3),
  atPercent(36.5, 17.3), atPercent(8.8, 39), atPercent(12.4, 44),
  atPercent(22.1, 25), atPercent(32.1, 15.2), atPercent(43.4, 20.8),
  atPercent(10.5, 25.4), atPercent(4.8, 35.5), atPercent(5, 47),
  atPercent(16.8, 27.7), atPercent(18.3, 20.8), atPercent(26.8, 16.8),
  atPercent(30, 22), atPercent(38.9, 22.8), atPercent(48.8, 19.2),
  atPercent(20, 15.5), atPercent(46.1, 17.5),
]
export const initialTreeCount = 18
export const bushes: Point[] = [
  atPercent(11, 59), atPercent(19, 53), atPercent(79, 49),
  atPercent(22, 77), atPercent(56, 26), atPercent(72, 37),
]
export const boulders = [atPercent(7.1, 45.7), atPercent(52, 63)]
// Shaded ground on the painted western and upper forest margins.
export const mushrooms = [atPercent(7, 37), atPercent(17.5, 22), atPercent(40, 16)]
export const orchard = atPercent(34, 68)
export const fenceSites = [atPercent(56, 74.5), atPercent(59, 74.8), atPercent(66, 75.3), atPercent(69, 75.6)]

export const buildingSites = {
  bridge,
  well: atPercent(67, 49),
  cellar: atPercent(26, 56),
  komora: atPercent(37, 36),
  woodshed: atPercent(28, 44),
  haystack: atPercent(63, 40),
  apiary: atPercent(25, 66),
  stable: atPercent(53, 38),
  coop: atPercent(60, 59),
  smokehouse: atPercent(40, 63),
  carpentry: atPercent(42, 45),
  dairy: atPercent(48, 30),
  forge: atPercent(66, 61),
  banya: atPercent(72, 66),
  gate: atPercent(62, 75),
  kennel: atPercent(64.5, 68.5),
  shrine: atPercent(46, 79),
  mill: atPercent(51.4, 49),
  cart: atPercent(55, 67.5),
  chopping: atPercent(31, 74),
  bench: atPercent(48, 63),
  barrel: atPercent(29.5, 61),
}
export type BuildingId = keyof typeof buildingSites
export const buildingIds = Object.keys(buildingSites) as BuildingId[]

export const yardProps = ['kennel', 'shrine', 'mill', 'cart', 'chopping', 'bench', 'barrel'] as const
export type YardProp = typeof yardProps[number]
export const yardPropSlots = [...yardProps.map(id => buildingSites[id]), atPercent(57, 47)]
export const defaultYardSlots = (): (YardProp | null)[] => [...yardProps, null]
export function isYardProp(id: string): id is YardProp {
  return yardProps.some(prop => prop === id)
}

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

export function unproject(point: Point): Point {
  const delta = Math.max(-mapSize, Math.min(mapSize, point.x * 2 / tileWidth))
  let low = Math.max(0, -delta)
  let high = Math.min(mapSize, mapSize - delta)
  for (let i = 0; i < 18; i++) {
    const y = (low + high) / 2
    if (project({ x: y + delta, y }).y < point.y) low = y
    else high = y
  }
  const y = (low + high) / 2
  return { x: y + delta, y }
}

export function route(from: Point, to: Point): Point[] {
  const fromEast = from.x > riverX(from.y)
  if (fromEast === (to.x > riverX(to.y))) return [to]
  const crossing = riverX(bridgeRow)
  const west = { x: crossing - 2.1, y: bridgeRow }
  const east = { x: crossing + 2.1, y: bridgeRow }
  return fromEast ? [east, west, to] : [west, east, to]
}
