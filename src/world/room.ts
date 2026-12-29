import type { GameState } from '../core/state'
import { loomReady, showCradle, type InteriorTarget } from '../systems/interior'
import { distance, type Point } from './map'

// Coordinates in the original 820 × 461 reference, before the transparent border is cropped.
export type Slot = [x: number, base: number, width: number, height: number]
export const furnishings = {
  pokut: [510, 135, 39, 40],
  zherdka: [313, 222, 55, 37],
  provisions: [426, 144, 38, 32],
  gear: [619, 235, 34, 63],
  mysnyk: [195, 294, 40, 53],
  stove: [466, 231, 81, 97],
  bed: [310, 351, 107, 100],
  rug: [409, 334, 142, 73],
  table: [403, 301, 82, 61],
  chest: [412, 353, 63, 47],
  wheel: [515, 296, 41, 54],
  loom: [309, 277, 74, 69],
  cradle: [356, 372, 49, 40],
} satisfies Record<string, Slot>

export type RoomTarget = InteriorTarget | 'door'
export const approaches: Record<RoomTarget, Point> = {
  door: { x: 541, y: 247 }, stove: { x: 422, y: 241 }, bed: { x: 352, y: 303 },
  table: { x: 456, y: 294 }, chest: { x: 382, y: 319 },
  wheel: { x: 480, y: 270 }, loom: { x: 359, y: 259 },
}
export const doorSlot: Slot = [569, 249, 65, 119]
export function onFloor(level: 1 | 2, { x, y }: Point) {
  // Half planes parallel to the two pairs of log walls, inset for the hero's feet.
  const u = y + x * .47, v = y - x * .47
  return level === 1 ? u >= 414 && u <= 537 && v >= -17 && v <= 204
    : u >= 408 && u <= 546 && v >= -38 && v <= 214
}

// Clip the segment against each footprint in its own local axes. Even a short
// diagonal across a corner must block a shortcut during route simplification.
export function roomWalkable(state: GameState, p: Point, end: Point = p) {
  if (!onFloor(state.houseLevel, p) || !onFloor(state.houseLevel, end)) return false
  const f = state.furnishings
  const intersects = ([x, y, width]: Slot, depth: number, slope = 0) => {
    let near = 0, far = 1
    function clip(offset: number, delta: number, limit: number) {
      if (delta === 0) return Math.abs(offset) <= limit
      const left = (-limit - offset) / delta
      const right = (limit - offset) / delta
      near = Math.max(near, Math.min(left, right))
      far = Math.min(far, Math.max(left, right))
      return near <= far
    }
    return clip(p.x - x, end.x - p.x, width / 2 + 4) &&
      clip(p.y - y + depth - (p.x - x) * slope, end.y - p.y - (end.x - p.x) * slope, depth + 3)
  }
  return !(intersects(furnishings.stove, 19) || intersects(furnishings.bed, 28, .4) ||
    f.table && intersects(furnishings.table, 17) || f.chest && intersects(furnishings.chest, 13) ||
    f.wheel && intersects(furnishings.wheel, 13) || loomReady(state) && intersects(furnishings.loom, 15) ||
    showCradle(state) && intersects(furnishings.cradle, 11) || f.mysnyk && intersects(furnishings.mysnyk, 12))
}

export function roomPath(state: GameState, to: Point): Point[] {
  const start = state.room.position
  if (!roomWalkable(state, to)) return []
  const clear = (a: Point, b: Point) => roomWalkable(state, a, b)
  if (clear(start, to)) return [to]
  // Only build the search frontier when furniture blocks a direct segment.
  const points = [start], parent = [-1]
  const seen = new Set<number>()
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (distance(p, to) < 8 && clear(p, to)) {
      const path = [to]
      let j = i
      while (j > 0) {
        while (parent[j] >= 0 && clear(points[parent[j]], path[0])) j = parent[j]
        if (j > 0) { path.unshift(points[j]); j = parent[j] }
      }
      return path
    }
    for (const [dx, dy] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) {
      const next = { x: p.x + dx, y: p.y + dy }
      const key = Math.round(next.x) * 500 + Math.round(next.y)
      if (seen.has(key) || !clear(p, next)) continue
      seen.add(key)
      points.push(next)
      parent.push(i)
    }
  }
  return []
}
