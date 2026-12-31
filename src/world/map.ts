export interface Point { x: number; y: number }
export interface Plot extends Point { id: string; name: string; use: 'cabin' | 'garden' }
export type PlotStage = 'tree' | 'stump' | 'rocks' | 'empty' | 'hutSite' | 'hutFooting'
  | 'foundation' | 'walls' | 'rafters' | 'roof' | 'fortress' | 'tilled' | 'sown'

// Center lines traced from the seasonal backgrounds, in percent.
export const trails = [
  [[15, 29], [22, 33], [30, 43], [41, 51], [49, 56], [61, 66], [72, 76], [79, 81]],
  [[60, 23], [53, 27], [46, 34], [48, 37], [54, 43], [52, 52], [46, 56], [35, 65], [24, 75], [24, 84], [30, 93]],
] as const

export const mapSize = 42
export const tileWidth = 72
export const tileHeight = tileWidth / Math.sqrt(3)
const atPercent = (x: number, y: number): Point => ({ x: x * mapSize / 100, y: y * mapSize / 100 })
export const home = atPercent(45, 55.5)
export const heroStart = atPercent(51, 55.3)
export const tent = atPercent(40.5, 54)
export const fire = atPercent(36.4, 56.5)
export const bridge = atPercent(81.5, 79)
export const bridgeRow = bridge.y
export const entrance = atPercent(55, 64)
export const guestPlace = atPercent(50.7, 59.5)
export const elderTrail = atPercent(35, 48)
export const elderPlace = atPercent(44.3, 49.8)
export const merchantPlace = atPercent(50, 50.8)
export const forest = atPercent(19, 21)
export const meadow = atPercent(53, 32)
export const gardenIds = ['garden', 'garden2', 'garden3'] as const
export const plots: Plot[] = [
  { id: 'cabin', name: 'Головне житло', use: 'cabin', ...atPercent(43, 79) },
  ...gardenIds.map((id, i): Plot => ({ id, name: 'Грядка ' + (i+1), use: 'garden', ...atPercent(40 + 6*i, 87.8) })),
]
export const trees: Point[] = [
  // Keep the original tree IDs for saved stumps and orders.
  atPercent(31.6, 65), atPercent(14, 18.2), atPercent(23, 20.3),
  atPercent(36.5, 17.3), atPercent(8.8, 39), atPercent(12.4, 44),
  atPercent(22.1, 25), atPercent(32.1, 15.2), atPercent(43.4, 20.8),
  atPercent(10.5, 25.4), atPercent(4.8, 35.5), atPercent(5, 47),
  atPercent(16.8, 27.7), atPercent(18.3, 20.8), atPercent(26.8, 16.8),
  atPercent(30, 22), atPercent(38.9, 22.8), atPercent(48.8, 19.2),
  atPercent(20, 15.5), atPercent(46.1, 17.5),
]
export const groveIndices = [5, 11, 15]
export const initialTreeCount = 18
export const bushes: Point[] = [
  atPercent(11, 59), atPercent(19, 53), atPercent(83, 53),
  atPercent(22, 77), atPercent(56, 26), atPercent(72, 37),
]
export const boulders = [atPercent(54, 70), atPercent(52, 63)]
// Shaded ground on the painted western and upper forest margins.
export const mushrooms = [atPercent(9.5, 42), atPercent(18.8, 30.3), atPercent(40, 25.7)]
export const orchard = atPercent(29, 84)
export const fenceSites = [atPercent(56.7, 73), atPercent(58.8, 73.8), atPercent(65.2, 76.2), atPercent(67.3, 77)]

export const buildingSites = {
  bridge,
  well: atPercent(77, 51),
  cellar: atPercent(24, 61),
  komora: atPercent(32, 74),
  woodshed: atPercent(31, 80),
  haystack: atPercent(70, 41),
  apiary: atPercent(15, 66),
  stable: atPercent(60, 44),
  coop: atPercent(61.5, 57),
  smokehouse: atPercent(28.5, 51),
  carpentry: atPercent(54, 76),
  dairy: atPercent(60, 30),
  forge: atPercent(71, 59),
  banya: atPercent(78, 66),
  gate: atPercent(62, 75),
  kennel: atPercent(69, 69.5),
  shrine: atPercent(35, 89),
  mill: atPercent(55.5, 52),
  cart: atPercent(60, 85),
  chopping: atPercent(37, 68),
  bench: atPercent(52.5, 65),
  barrel: atPercent(48.6, 80.2),
}
export type BuildingId = keyof typeof buildingSites
export const buildingIds = Object.keys(buildingSites) as BuildingId[]

export const yardProps = ['kennel', 'shrine', 'mill', 'cart', 'chopping', 'bench', 'barrel'] as const
export type YardProp = typeof yardProps[number]
export const yardPropSlots = [...yardProps.map(id => buildingSites[id]), atPercent(64, 49)]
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
