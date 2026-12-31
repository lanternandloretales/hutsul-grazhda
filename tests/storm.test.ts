import { expect, it, vi } from 'vitest'
import { dateHours, monthDay } from '../src/core/calendar'
import { createLoop } from '../src/core/game'
import { decode } from '../src/core/saves'
import { newGame } from '../src/core/state'
import { pulse, Storm } from '../src/core/storm'
import { barrelCapacity, peakStorm, stormAt, stormProgress, weatherAt } from '../src/core/weather'
import { blocked } from '../src/systems/actions'
import { catActivity, visibleAnimals } from '../src/systems/animals'
import { finish } from '../src/systems/homestead'
import { presence } from '../src/render/presence'
import { distance, heroStart } from '../src/world/map'

function firstStorm() {
  for (let t = 0; t < 365 * 24; t += 8) {
    const front = stormAt(t)
    if (front) return front
  }
  throw Error('No storm in the first year')
}

it('limits fronts to warm months and clears even after full eight-hour storms', () => {
  const durations = new Set<number>()
  const months = new Set<number>()
  const endings = new Set<string>()
  for (let t = 0; t < dateHours(1851, 4, 1); t += 8) {
    if (weatherAt(t) !== 'storm') continue
    const date = monthDay(t)
    const month = date.getUTCMonth() + 1
    months.add(month)
    if (month === 9) expect(date.getUTCDate()).toBeLessThanOrEqual(10)
    const { duration } = stormAt(t)!
    durations.add(duration)
    expect(['clear', 'wind']).toContain(weatherAt(t - 1 / 60))
    expect(weatherAt(t + duration - 1 / 60)).toBe('storm')
    endings.add(weatherAt(t + duration))
    expect(weatherAt(t, 'Зима')).toBe('snow')
  }
  expect(months).toEqual(new Set([5, 6, 7, 8, 9]))
  expect(durations).toEqual(new Set([3, 4, 5, 6, 7, 8]))
  expect(endings).toEqual(new Set(['clear', 'fog']))
})

it('moves continuously through a lull, squalls and rising mist using game hours', () => {
  const { start, duration } = firstStorm()
  const storm = new Storm()
  let last = 0
  for (let i = 0; i <= 1000; i++) {
    const hours = start + duration * i / 1000
    storm.update(.05, hours, weatherAt(hours) === 'storm')
    expect(Math.abs(storm.peak - last)).toBeLessThan(.012)
    last = storm.peak
    if (i === 100) expect(storm).toMatchObject({ haze: 1, rain: 0 })
    if (i === 500) expect(storm).toMatchObject({ peak: 1, rain: 1, mist: 0 })
    if (i === 940) {
      expect(storm.mist).toBeGreaterThan(.6)
      expect(storm.rain).toBe(0)
    }
  }
  expect(storm).toMatchObject({ progress: -1, haze: 0, peak: 0, rain: 0, mist: 0 })
})

it('spaces discharges on real time and produces a single short double pulse', () => {
  const storm = new Storm()
  const strikes: number[] = []
  for (let i = 0; i < 1200; i++) {
    storm.update(.1, 0, true, true)
    if (storm.strike) strikes.push(storm.time)
  }
  expect(strikes.length).toBeGreaterThan(3)
  for (let i = 1; i < strikes.length; i++) {
    expect(strikes[i] - strikes[i - 1]).toBeGreaterThanOrEqual(12)
    expect(strikes[i] - strikes[i - 1]).toBeLessThanOrEqual(35.1)
  }
  expect(pulse(.045)).toBe(1)
  expect(pulse(.1)).toBeCloseTo(.31)
  expect(pulse(.195)).toBeCloseTo(.76)
  expect(pulse(.575)).toBeCloseTo(0)
})

it('quenches the exposed hearth once, preserves covered heat and stores clean water and irrigation', () => {
  const { start, duration } = firstStorm()
  const s = newGame()
  s.hours = start - 1 / 60
  s.elder.introduced = true
  s.plots.cabin.stage = 'roof'
  s.plots.garden = { stage: 'sown', readyAt: start + 36 }
  s.buildings.barrel = s.buildings.forge = 1
  s.buildings.smokehouse = 3
  s.stoveHours = s.survival.forgeHours = s.survival.smokeHours = 3
  const hiss = vi.fn(), notify = vi.fn()
  const loop = createLoop(notify, undefined, hiss)
  loop.waitUntil(s, start + .25)
  expect(s.fireHours).toBeGreaterThan(0)
  expect(s.barrelWater).toBe(0)
  loop.waitUntil(s, start + duration / 3)
  expect(peakStorm(stormProgress(s.hours))).toBe(true)
  expect(s.fireHours).toBe(0)
  expect(hiss).toHaveBeenCalledTimes(1)
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('Злива загасила'))
  expect(blocked(s, 'fire', 'fuel')).toContain('Злива')
  expect(s.stoveHours).toBeCloseTo(3 - duration / 3 - 1 / 60)
  expect(s.survival.forgeHours).toBe(s.stoveHours)
  expect(s.survival.smokeHours).toBe(s.stoveHours)
  expect(s.chronicle.filter(e => e.text.includes('Гроза'))).toHaveLength(1)
  const loaded = decode(JSON.stringify(s))
  expect(loaded.barrelWater).toBe(barrelCapacity)
  expect(loaded.plots.garden.watered).toBe(true)
  expect(stormProgress(loaded.hours)).toBeCloseTo(1 / 3)
  loaded.hours = start + duration
  expect(blocked(loaded, 'barrel', 'drawWater')).toBeUndefined()
  const before = loaded.stock.water
  finish(loaded, 'barrel', 'drawWater')
  expect(loaded.stock.water).toBe(before + 2)
  expect(loaded.barrelWater).toBe(barrelCapacity - 2)
  finish(loaded, 'garden', 'harvest')
  expect(loaded.plots.garden.watered).toBeFalsy()
  delete s.plots.garden.watered
  const old = decode(JSON.stringify({ ...s, version: 7, gardenWatered: undefined, barrelWater: undefined }))
  expect(old.plots.garden.watered).toBeFalsy()
  expect(old.barrelWater).toBe(0)
})

it('shelters the household and dog and moves the cat indoors', () => {
  const s = newGame()
  s.hours = firstStorm().start + 1
  s.plots.cabin.stage = 'roof'
  s.family.spouse = 'Марія'
  s.livestock = { buyDog: 1, adoptCat: 1, buyCow: s.hours, buyHen: 1 }
  expect(presence(s, {time:'day'}).spouse).toBe('room')
  expect(catActivity(s, 10)).toBe('cat_sleep')
  expect(visibleAnimals(s, 10).map(a => a.sprite)).toEqual(['cow', 'hen'])
})

it('slows outdoor movement and keeps the extra cooling outside the cabin', () => {
  const { start, duration } = firstStorm()
  const now = start + duration / 2
  const advance = (hours: number, indoors = false) => {
    const state = newGame()
    state.hours = hours
    state.fireHours = 0
    state.plots.cabin.stage = 'roof'
    const loop = createLoop(() => {})
    if (!indoors) loop.move(state, { x: heroStart.x + 2, y: heroStart.y }, true)
    loop.advance(state, .21, indoors)
    return { stride: distance(heroStart, state.hero.position), warmth: state.hero.needs.warmth }
  }
  const storm = advance(now), clear = advance(now - 24)
  expect(clear.stride).toBeGreaterThan(0)
  expect(storm.stride).toBeCloseTo(clear.stride * .84)
  expect(storm.warmth).toBeLessThan(clear.warmth)
  expect(advance(now, true).warmth).toBeCloseTo(advance(now - 24, true).warmth)
})
