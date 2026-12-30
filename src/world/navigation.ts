import type { GameState } from '../core/state'
import { sitePosition } from '../systems/actions'
import { dwellingPhase } from '../systems/construction'
import { bridgeRow, buildingIds, distance, fire, isYardProp, mapSize, plots, riverX, tent, type Point } from './map'

const spacing = .5
const columns = mapSize / spacing - 1
const cellPoint = (index: number): Point => ({ x: (index % columns + 1) * spacing, y: (Math.floor(index / columns) + 1) * spacing })
const cellIndex = (x: number, y: number) => y * columns + x

// Banks traced against the painted slope, as [row, west bank, east bank] in percent.
const paintedBanks = [
  [0, 68, 72], [24, 69, 76], [30, 72, 81], [37, 77, 88], [45, 82, 94],
  [52, 86, 97], [58, 88, 98], [65, 84, 95], [72, 83, 94], [79, 78, 91],
  [87, 72, 86], [94, 65, 81], [100, 61, 77],
].map(row => row.map(percent => percent * mapSize / 100))

function paintedWater({ x, y }: Point) {
  const end = paintedBanks.findIndex(([row]) => row >= y)
  const [startY, west, east] = paintedBanks[end - 1]
  const [endY, nextWest, nextEast] = paintedBanks[end]
  const fraction = (y - startY) / (endY - startY)
  return x > west + (nextWest - west) * fraction && x < east + (nextEast - east) * fraction
}

type Walkable = (point: Point) => boolean

function clearSegment(from: Point, to: Point, walkable: Walkable) {
  const samples = Math.ceil(distance(from, to) / .18)
  for (let i = 1; i <= samples; i++) {
    const fraction = i / samples
    if (!walkable({ x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction })) return false
  }
  return true
}

export function walkPath(state: GameState, destination: Point, painted: boolean, mode: 'exact' | 'approach' = 'exact'): Point[] {
  const origin = state.hero.position
  const ground: Walkable = point => {
    const { x, y } = point
    const north = painted ? Math.min(11, 5.5 + Math.max(0, x - 22) * .55) : spacing
    if (x < spacing || x > mapSize - spacing || y < north || y > mapSize - spacing) return false
    if (state.buildings.bridge && Math.abs(y - bridgeRow) <= .48) return true
    return painted ? !paintedWater(point) : Math.abs(x - riverX(y)) > 1.5
  }
  const footprints: Walkable[] = []
  const reserve = (center: Point, width: number, depth: number) => {
    footprints.push(point => ((point.x - center.x) / width) ** 2 + ((point.y - center.y) / depth) ** 2 >= 1)
  }
  if (!state.fireRemoved) reserve(fire, .75, .64)
  const cabin = state.plots.cabin.stage
  if (state.camp !== 'packed') reserve(tent, 1.45, 1.1)
  if (dwellingPhase(cabin)) reserve(plots[0], cabin === 'fortress' ? 3.6 : 2.95, 1.9)
  for (const id of buildingIds) {
    if (!state.buildings[id] || id === 'bridge') continue
    reserve(sitePosition(state, id), isYardProp(id) ? .84 : 1.65, isYardProp(id) ? .62 : 1.2)
  }
  const walkable: Walkable = point => ground(point) && footprints.every(outside => outside(point))
  const destinationWalkable = walkable(destination)
  if (mode === 'exact' && !destinationWalkable) return []
  if (walkable(origin) && destinationWalkable && clearSegment(origin, destination, walkable)) return [destination]

  const separation = (a: Point, b: Point) => ((a.x - b.x) * (painted ? 16 / 9 : 1)) ** 2 + (a.y - b.y) ** 2
  // Existing work can leave the hero inside a footprint. Allow an exit to the nearest clear cell.
  const exitFootprints = footprints.filter(outside => outside(origin))
  const onGround = ground(origin)
  const canExit: Walkable = point => (!onGround || ground(point)) && exitFootprints.every(outside => outside(point))
  let start = -1
  let startDistance = Infinity
  const column = Math.round(origin.x / spacing) - 1
  const row = Math.round(origin.y / spacing) - 1
  for (let y = Math.max(0, row - 16); y <= Math.min(columns - 1, row + 16); y++) {
    for (let x = Math.max(0, column - 16); x <= Math.min(columns - 1, column + 16); x++) {
      const index = cellIndex(x, y)
      const point = cellPoint(index)
      const gap = separation(point, origin)
      if (gap >= startDistance || !walkable(point) || !clearSegment(origin, point, canExit)) continue
      start = index
      startDistance = gap
    }
  }
  if (start < 0) return []

  const previous = new Int16Array(columns ** 2).fill(-1)
  previous[start] = start
  const pending = [start]
  let closest = start
  let best = Infinity
  let exact = false
  for (let head = 0; head < pending.length; head++) {
    const current = pending[head]
    const point = cellPoint(current)
    const gap = separation(point, destination)
    if (destinationWalkable && gap < 1 && clearSegment(point, destination, walkable)) {
      closest = current
      exact = true
      break
    }
    if (gap < best) {
      closest = current
      best = gap
    }
    const x = current % columns
    const y = Math.floor(current / columns)
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (x + dx < 0 || x + dx >= columns || y + dy < 0 || y + dy >= columns) continue
      const neighbor = cellIndex(x + dx, y + dy)
      if (previous[neighbor] >= 0) continue
      const next = cellPoint(neighbor)
      if (!walkable(next) || !clearSegment(point, next, walkable)) continue
      previous[neighbor] = current
      pending.push(neighbor)
    }
  }

  if (!exact && mode === 'exact') return []
  const steps = exact ? [destination] : []
  for (let index = closest; index !== start; index = previous[index]) steps.push(cellPoint(index))
  steps.push(cellPoint(start))
  steps.reverse()
  const path: Point[] = []
  let point = origin
  for (let i = 0; i < steps.length;) {
    let next = steps.length - 1
    while (next > i && !clearSegment(point, steps[next], walkable)) next--
    point = steps[next]
    path.push(point)
    i = next + 1
  }
  return path
}
