import { heroStart, type Point } from '../world/map'
import type { Meal } from './inventory'
import type { ActionKey } from '../systems/actions'

export const needs = { satiety: 'Ситість', warmth: 'Тепло', rest: 'Бадьорість', health: 'Здоров’я' }
export type Need = keyof typeof needs
export interface Order {
  action: ActionKey
  target: string
  progress: number
  automatic: boolean
  meal?: Meal
  sleepStart?: { rest: number; warmth: number; normal?: boolean }
}
export interface Person {
  name: string
  position: Point
  needs: Record<Need, number>
  queue: Order[]
}
export const heroNames = ['Олекса', 'Іван', 'Василь', 'Юрій', 'Петро', 'Микола']
export const nameLimit = 40
export const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ')

export function startingPerson(name = heroNames[0]): Person {
  return { name, position: { ...heroStart }, needs: { satiety: 83, warmth: 82, rest: 94, health: 100 }, queue: [] }
}
