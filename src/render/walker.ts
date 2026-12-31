import type { GameState } from '../core/state'
import { distance, type Point } from '../world/map'
import { walkPath, yardGeometry } from '../world/navigation'
import { approaches, roomPath, roomWalkable } from '../world/room'

// Cosmetic actors follow the same contours as orders. Replan only on a change
// of destination or layout, never for every frame of the walking cycle.
export class Walkers {
  private actors = new Map<string, { point: Point; goal: Point; route: Point[] }>()
  private geometry?: ReturnType<typeof yardGeometry>
  private layout = ''
  constructor(private room = false) {}
  reset() { this.actors.clear(); this.layout = '' }
  update(s: GameState) {
    const layout = this.room ? JSON.stringify([s.furnishings,s.houseLevel,s.family.children.length]) :
      JSON.stringify([s.buildings,s.camp,s.fireRemoved,s.yardPropSlots,Object.values(s.plots).map(p => p.stage)])
    if (layout !== this.layout) {
      this.layout = layout
      if (!this.room) this.geometry = yardGeometry(s)
      for (const actor of this.actors.values()) actor.goal = { x: Infinity, y: Infinity }
    }
  }
  clear(from: Point, to: Point) { return this.geometry?.clear(from,to) }
  step(s: GameState, id: string, goal: Point, stride: number, initial = goal) {
    let actor = this.actors.get(id)
    if (!actor) {
      actor = { point: { ...initial }, goal: { x: Infinity, y: Infinity }, route: [] }
      this.actors.set(id, actor)
    }
    const { point } = actor
    if (distance(actor.goal,goal) > (this.room ? .1 : .23)) {
      actor.goal = goal
      if (this.room) {
        if (!roomWalkable(s,point)) Object.assign(point, approaches.door)
        actor.route = roomPath(s,goal,point)
      } else {
        const clear = this.geometry!.clear
        actor.route = clear(point,goal) ? [goal] : walkPath(s,goal,true,'approach',point)
        if (!clear(point) && actor.route.length) Object.assign(point,actor.route.shift())
      }
    }
    const next = actor.route[0]
    if (next) {
      const gap = distance(next,point)
      if (gap <= stride) Object.assign(point,actor.route.shift())
      else {
        point.x += stride * (next.x-point.x)/gap
        point.y += stride * (next.y-point.y)/gap
      }
    }
    return point
  }
}
