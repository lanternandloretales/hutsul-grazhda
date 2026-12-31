import { existsSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { calendar, calendarYear, dateHours } from '../src/core/calendar'
import { createLoop, order } from '../src/core/game'
import { clearAutosave, decode, load, save } from '../src/core/saves'
import { newGame } from '../src/core/state'
import { weatherAt } from '../src/core/weather'
import { yearHours } from '../src/entities/dynasty'
import { goods } from '../src/entities/inventory'
import { spritePaths, terrainPaths } from '../src/render/assetPaths'
import { itemArt } from '../src/render/itemArt'
import { facing, groundCenter, nativeFacing, scanAlpha } from '../src/render/geometry'
import { actions, blocked, siteActions, sites, type ActionKey } from '../src/systems/actions'
import { livestockActions } from '../src/systems/animals'
import { answerEvent, eventOptions, nextFeasts, previewFeast, updateCommunity } from '../src/systems/community'
import { buildings, buildingStages, construction, dwelling, hasInterior, type DwellingPhase } from '../src/systems/construction'
import { birth, choosePath, hire, requestDuty, succeed } from '../src/systems/dynasty'
import { answerElder, elderApproach, elderCard, elderPresent, updateElder } from '../src/systems/elder'
import { barter, departForFair, openMarket, trade } from '../src/systems/market'
import { answerGuest } from '../src/systems/visitor'
import { buildingIds, elderPlace, fire, guestPlace, heroStart, mapSize, merchantPlace, tent } from '../src/world/map'

const notify = () => {}
const restore = (s: unknown) => decode(JSON.stringify(s))
const minute = 1 / 60
const session = () => {
  const s = newGame()
  const loop = createLoop(notify)
  loop.advance(s, 3.2)
  expect(answerElder(s, 'listen')).toBe(true)
  const run = (target: string, action: ActionKey) => {
    expect(siteActions(s, target)).toContain(action)
    expect(order(s, target, action)).toBeUndefined()
    for (let i = 0; s.hero.queue.length && i < 3000; i++) loop.advance(s, .22)
    expect(s.hero.queue).toHaveLength(0)
  }
  return { s, loop, run }
}

describe('painted slope', () => {
  it('ignores faint fringes and uses the visible base for both types of contact', () => {
    const data = new Uint8ClampedArray(32 * 32 * 4)
    data[3] = 24
    data[4 * (5 * 32 + 7) + 3] = 25
    data[4 * (25 * 32 + 21) + 3] = 255
    const bounds = scanAlpha({ data, width: 32, height: 32 })
    expect(bounds).toEqual({ minX: 7, maxX: 21, minY: 5, maxY: 25 })
    expect(groundCenter(bounds, true)).toEqual({ x: 14, y: 22.6 })
    expect(groundCenter(bounds, false)).toEqual({ x: 14, y: 24.4 })
  })

  it('keeps the facing at the hysteresis boundary for every character variant', () => {
    for (const key of Object.keys(spritePaths).filter(key => /_full$|^elder_idle/.test(key))) {
      const native = nativeFacing[key as keyof typeof nativeFacing]
      expect(native).toBe(key.startsWith('bride_') ? 1 : -1)
      expect(facing(-1, 5)).toBe(-1)
      expect(facing(1, -5)).toBe(1)
      expect(facing(-1, 6) * native).toBe(native)
      expect(facing(1, -6) * native).toBe(-native)
    }
  })

  it('keeps the fire beside the tent and visitors clear of the hearth', () => {
    const campDistance = Math.hypot(2720 * (fire.x - tent.x), 1530 * (fire.y - tent.y)) / mapSize
    expect(campDistance).toBeGreaterThanOrEqual(90)
    expect(campDistance).toBeLessThanOrEqual(120)
    for (const p of [guestPlace, elderPlace, merchantPlace]) {
      const distance = Math.hypot(2720 * (fire.x - p.x), 1530 * (fire.y - p.y)) / mapSize
      expect(distance).toBeGreaterThanOrEqual(90)
      expect(distance).toBeLessThanOrEqual(420)
    }
  })
})

describe('session and persistence', () => {
  it('merges old kindling into fuel exactly once and preserves orders', () => {
    const s = newGame()
    order(s, 'tree-0', 'chop')
    for (const old of [{ brush: 5 }, { brushwood: 5 }, { wood: undefined, firewood: 2, brushwood: 5 }]) {
      const next = restore({ ...s, stock: { ...s.stock, ...old } })
      expect(next.stock).toEqual({ ...s.stock, wood: 7 })
      expect(next.hero.queue).toEqual(s.hero.queue)
      expect(restore(next)).toEqual(next)
    }
  })
  it('resets nested objects, movement and fractional ticks', () => {
    const names = { spouse: '', son: ['Іван'], daughter: [] }
    const old = newGame('Юрій', names)
    const loop = createLoop(notify)
    loop.move(old, { x: 23, y: 24 }, true)
    loop.advance(old, .2)
    old.family.preferred.son.pop()
    old.stock.wood = old.speed = 0
    old.plots.cabin.stage = 'roof'
    old.community.pending.push({ id: 'forest1', key: 'saga' })
    old.dynasty.priorities.reverse()
    loop.reset()
    const fresh = newGame('Олекса', names)
    loop.advance(fresh, .1)
    expect(fresh).toEqual(newGame('Олекса', { ...names, son: ['Іван'] }))
    expect(fresh.hero.position).toEqual(heroStart)
    expect(calendar(fresh.hours)).toMatchObject({ day: 1, season: 'Весна', night: false, time: '08:00' })
    expect(weatherAt(fresh.hours)).toBe('clear')
    expect(loop.moving).toBe(false)
  })

  it('saves the approach, pauses and resumes, awards the intro once, then offers advice', () => {
    let s = newGame()
    const loop = createLoop(notify)
    const from = elderApproach(s)!
    loop.advance(s, 1.6)
    s = restore(s)
    const mid = elderApproach(s)!
    expect(mid.x).toBeGreaterThan(from.x)
    s.speed = 0
    loop.advance(s, 100)
    expect(elderApproach(s)).toEqual(mid)
    s.speed = 1
    loop.advance(s, 1.6)
    expect(s.elder.visit).toBe('intro')
    expect(answerElder(s, 'listen')).toBe(true)
    s = restore(s)
    expect(answerElder(s, 'listen')).toBe(false)
    expect(s.honor).toBe(1)
    expect(elderPresent(s)).toBe(true)
    expect(elderCard(s).text).toContain('кулеш')
    loop.waitUntil(s, 15)
    expect(elderPresent(s)).toBe(false)
    for (const speed of [1, 2, 4] as const) {
      s.speed = speed
      const before = s.hours
      loop.advance(s, 12.5)
      expect(s.hours - before).toBeCloseTo(speed)
    }
  })

  it('recovers 1–6, preserves manual slots and rejects malformed saves and invalid trips', () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      setItem: (k: string, v: string) => storage.set(k, v),
      getItem: (k: string) => storage.get(k) ?? null,
      removeItem: (k: string) => storage.delete(k),
    })
    try {
      const s = newGame('Іван')
      s.speed = 0
      save(1, s)
      save('auto', s)
      clearAutosave()
      expect(load('auto')).toBeUndefined()
      expect(load(1)).toEqual(s)
      for (const version of [1, 2, 3, 4, 5, 6]) {
        const old = { ...s, version, trees: s.trees.slice(0, version < 3 ? 9 : 18),
          elder: { ...s.elder, adviceUntil: undefined }, settings: { muted: true },
          stock: { ...s.stock, vegetables: undefined, wetWood: 3 }, yardPropSlots: undefined }
        const next = restore(old)
        expect(next.stock.wood).toBe(5)
        expect(next.elder.adviceUntil).toBe(0)
        expect(restore(next)).toEqual(next)
      }
      expect(() => decode('{')).toThrow()
      expect(() => restore({ ...s, speed: -1 })).toThrow()
      expect(() => restore({ ...s, version: 10 })).toThrow()
      s.market.trip = { traveler: 'hero', arrivesAt: 1e8, returnsAt: 1e8 + 1 }
      expect(() => restore(s)).toThrow()
    } finally { vi.unstubAllGlobals() }
  })

  it('keeps honor within save limits after turning a guest away', () => {
    const s = newGame()
    s.guest.phase = 'waiting'
    s.honor = -100
    answerGuest(s, 'turnAway')
    expect(restore(s).honor).toBe(-100)
  })
})

describe('homestead', () => {
  it('plays the first 15 minutes at 1×, with a shelter after one spruce and no foraging', () => {
    const { s, loop, run } = session()
    run('tree-0', 'chop')
    expect(s.stock).toMatchObject({ wood: 7 })
    run('tent', 'kurenFrame')
    run('tent', 'kuren')
    expect(s.camp).toBe('kuren')
    expect(s.plots.cabin.stage).toBe('empty')
    expect(s.stock).toMatchObject({ wood: 3 })
    run('chopping', 'buildChopping')
    run('fire', 'fuel')
    run('tent', 'sleep')
    expect(s.speed).toBe(0)
    s.speed = 1
    loop.advance(s, 900 - (s.hours - 8) * 12.5)
    expect(s.hours).toBeCloseTo(80, 1)
    expect(s.guest.phase).toBe('waiting')
    expect(restore(s)).toEqual(s)
  })

  it('covers the combined stage 0 and 1 recipes from the map, supplies and first merchant', () => {
    const { s, loop } = session()
    const budget = { ...s.stock }
    budget.wood += 5 * s.trees.filter(stage => stage === 'tree').length
    budget.stone += 8 + 3 * s.boulders.filter(cleared => !cleared).length
    for (const key of [...buildingStages[0], ...buildingStages[1]]) {
      if (key === 'garden') continue
      for (const [good, amount] of Object.entries(construction[key].cost)) budget[good as keyof typeof goods] -= amount
    }
    s.hours = 104 - minute
    loop.advance(s, .22)
    for (let i = 0; i < -budget.stone; i++) trade(s, 'merchant', 'stone', 'buy')
    budget.stone += s.stock.stone
    expect(Math.min(...Object.values(budget))).toBeGreaterThanOrEqual(0)
  })
  it('exposes every registered action from a site across construction and production stages', () => {
    const s = newGame()
    const found = new Set<ActionKey>()
    function scan() {
      for (const id of Object.keys(sites)) for (const action of siteActions(s, id)) found.add(action)
    }
    scan()
    s.hours = dateHours(1841, 8, 10)
    s.camp = 'kurenFrame'
    scan()
    s.camp = 'kuren'
    Object.assign(s.stock, { mushrooms: 2, eggs: 2, potato: 2 })
    s.trees[0] = 'stump'
    s.orchardReadyAt = s.hours
    for (const stage of Object.keys(dwelling) as DwellingPhase[]) {
      s.plots.cabin.stage = stage
      scan()
    }
    s.plots.cabin.stage = 'roof'
    const empty = { ...s.buildings }
    Object.assign(s.buildings, { woodshed: 1, carpentry: 1, komora: 1 })
    scan()
    s.houseLevel = 2
    Object.assign(s.buildings, { gate: 2, stable: 2 })
    scan()
    s.buildings = empty
    s.family.spouse = 'Олена'
    s.survival.damage.cabin = 1
    for (const stage of ['empty', 'tilled', 'sown'] as const) {
      s.plots.garden.stage = stage
      s.plots.garden.readyAt = s.hours + 16
      scan()
    }
    for (const level of [1, 2, 3] as const) {
      s.stoveLevel = level
      for (const id of buildingIds) s.buildings[id] = Math.min(level, buildings[id].phases.length)
      scan()
    }
    for (const id of livestockActions) s.livestock[id] = s.hours
    s.buildings.dairy = 0
    s.buildings.haystack = 0
    Object.assign(s.furnishings, { wheel: 1, loom: 1, loomDeployed: true, table: 1, chest: 1, mysnyk: 1 })
    scan()
    expect(Object.keys(actions).filter(key => !found.has(key as ActionKey))).toEqual([])
  })

  it('chops, collects, builds a shelter and obtains foundation stone from the starting map', () => {
    const { s, run } = session()
    run('tree-2', 'chop')
    expect(s.stock).toMatchObject({ wood: 7 })
    expect(s.trees[2]).toBe('stump')
    run('tree-2', 'uproot')
    run('chopping', 'buildChopping')
    expect(s.stock).toMatchObject({ wood: 8 })
    run('bush-1', 'forage')
    expect(s.stock).toMatchObject({ herbs: 2, berries: 0 })
    expect(blocked(s, 'bush-1', 'forage')).toBeTruthy()
    run('bush-0', 'forage')
    run('fire', 'warm')
    run('tent', 'sleep')
    run('tree-3', 'chop')
    run('tree-4', 'chop')
    run('fire', 'warm')
    run('tent', 'kurenFrame')
    run('tent', 'kuren')
    run('tent', 'sleep')
    run('bridge', 'drawWater')
    run('fire', 'fuel')
    run('fire', 'cookKulesha')
    run('bag', 'eat')
    run('garden', 'clear')
    run('boulder-0', 'clear')
    expect(s.stock.stone).toBe(11)
    Object.assign(s.hero.needs, { rest: 100, warmth: 100, satiety: 100 })
    run('cabin', 'hutSite')
    run('cabin', 'hutFooting')
    Object.assign(s.hero.needs, { rest: 100, warmth: 100, satiety: 100 })
    run('cabin', 'foundation')
    expect(s.stock.stone).toBe(1)
    expect(restore(s)).toEqual(s)
  })

  it('completes the house, crafts furniture and cooks via real queued work', () => {
    const { s, run } = session()
    s.plots.cabin.stage = 'foundation'
    Object.assign(s.stock, { water: 3, stone: 8, boards: 9, wood: 80, nails: 12 })
    const build = (action: ActionKey) => {
      for (let i = 0; i < 6; i++) {
        Object.assign(s.hero.needs, { rest: 100, warmth: 100, satiety: 100 })
        run('cabin', action)
        if (!s.pausedWork.length) return
      }
      throw Error(action)
    }
    for (const phase of ['walls', 'rafters', 'roof'] as const) build(phase)
    expect(hasInterior(s.plots.cabin.stage)).toBe(true)
    run('furnish', 'craftTable')
    run('stove', 'lightStove')
    run('stove', 'bake')
    expect(s.stock.bread).toBe(2)
    Object.assign(s.buildings, { komora: 1, woodshed: 1, carpentry: 1 })
    build('upgradeHouse')
    run('furnish', 'craftLoom')
    expect(s.furnishings).toMatchObject({ table: 1, loom: 1 })
    expect(restore(s)).toEqual(s)
  })

  it('spoils food, heats the house, feeds animals and pauses for wildlife', () => {
    const { s, loop } = session()
    s.hours = dateHours(1841, 12, 1) + 5 + 59 * minute
    s.plots.cabin.stage = 'roof'
    s.stock.milk = 100
    s.stock.hay = 2
    s.livestock.buySheep = s.hours
    s.buildings.stable = 2
    loop.advance(s, .22)
    expect(s.stock.milk).toBeLessThan(100)
    expect(s.stock.hay).toBe(1)
    expect(s.stock.wood).toBe(1)
    expect(s.stoveHours).toBeGreaterThan(9)
    const wild = session()
    wild.s.hours = 7 * 24 + 9.99
    wild.loop.advance(wild.s, 2)
    expect(wild.s.wildlifeEncounter).toBeDefined()
    expect(wild.s.hours).toBe(178)
    delete wild.s.wildlifeEncounter
    wild.loop.advance(wild.s, .25)
    expect(wild.s.hours).toBe(178 + minute)
  })

  it('maps every inventory slot and scene asset to an existing file', () => {
    expect(Object.keys(itemArt).sort()).toEqual(Object.keys(goods).sort())
    for (const path of [...Object.values(spritePaths), ...Object.values(terrainPaths)]) {
      expect(existsSync('public/assets/' + path), path).toBe(true)
    }
  })
})

describe('visits and dynasty', () => {
  it('replaces an outdated rain warning with help and autumn advice', () => {
    const { s } = session()
    s.hours = 32
    updateElder(s, notify)
    expect(s.elder.visit).toBe('rain')
    s.stock.salt = 0
    updateElder(s, notify)
    expect(answerElder(s, 'salt')).toBe(true)
    expect(s.stock.salt).toBe(2)
    updateElder(s, notify)
    s.hours = dateHours(1841, 9, 1)
    updateElder(s, notify)
    expect(s.elder.visit).toBe('cold')
  })

  it('welcomes the merchant, replaces stale advice with endorsement and completes a fair trip', () => {
    const { s, loop } = session()
    s.hours = 104 - minute
    loop.advance(s, .22)
    expect(openMarket(s, 'merchant')).toBe(true)
    trade(s, 'merchant', 'stone', 'buy')
    expect(s.stock.stone).toBe(1)
    barter(s, 'merchant', 'flour', 'salt', 1)
    expect(s.stock.salt).toBe(2)
    s.elder.visit = 'rain'
    s.hours = dateHours(1842, 4, 1) - minute
    loop.advance(s, .22)
    expect(s.elder.visit).toBe('endorse')
    answerElder(s, 'listen')
    s.hours += 7 * minute
    departForFair(s, 'hero')
    const trip = restore(s).market.trip!
    loop.waitUntil(s, trip.arrivesAt)
    expect(openMarket(s, 'fair')).toBe(true)
    loop.waitUntil(s, trip.returnsAt)
    expect(s.market.trip).toBeUndefined()
  })

  it('runs all five seasonal holidays and all nine saga chapters in order', () => {
    const { s, loop } = session()
    const preview = previewFeast(s, 'christmas')
    const before = structuredClone(s.stock)
    answerEvent(s, 'christmas', preview, 'sing')
    expect(s.stock).toEqual(before)
    expect(s.honor).toBe(1)
    for (const [id, date] of nextFeasts(s.hours)) {
      s.hours = date + 8 - minute
      loop.advance(s, .22)
      expect(answerEvent(s, id, String(calendarYear(s.hours)), eventOptions(s, id).at(-1)!.id)).toBe(true)
    }
    const saga = session().s
    saga.elder.endorsed = true
    const answered: string[] = []
    for (let year = 1841; year <= 1846; year++) {
      saga.hours = dateHours(year, 7, 1) + 8
      updateCommunity(saga, notify)
      for (const { id, key } of [...saga.community.pending]) {
        if (key !== 'saga') continue
        expect(answerEvent(saga, id, key, eventOptions(saga, id).at(-1)!.id)).toBe(true)
        answered.push(id)
      }
    }
    expect(answered.sort()).toEqual(['boundary1', 'boundary2', 'boundary3', 'forest1', 'forest2', 'forest3', 'whisper1', 'whisper2', 'whisper3'])
    expect(restore(saga)).toEqual(saga)
  })

  it('connects household labor, children, mentorship, memorial and succession to the chronicle', () => {
    const { s, loop } = session()
    s.hours = dateHours(1844, 4, 1) + 8
    s.elder.endorsed = true
    s.plots.cabin.stage = 'roof'
    s.stoveHours = 8
    updateElder(s, notify)
    expect(answerElder(s, 'accept')).toBe(true)
    s.family.spouse = 'Олена'
    s.family.spouseType = 'carpathian'
    s.furnishings.cradle = 1
    expect(birth(s, 'son', 'Іван')).toBe(true)
    hire(s, 'seasonal', 'flour')
    requestDuty(s, 'gathering')
    loop.waitUntil(s, s.hours + 6)
    expect(s.dynasty.spouse.practice).toBeGreaterThan(0)
    expect(s.dynasty.workers[0].hand.practice).toBeGreaterThan(0)
    s.hours = s.elder.farewellAt
    updateElder(s, notify)
    expect(s.elder.taughtChildren).toBe(1)
    expect(answerEvent(s, 'memorial', 'elder', 'candle')).toBe(true)
    s.hours += 30 * yearHours
    choosePath(s, 0, 'craft')
    s.dynasty.heir = 0
    expect(succeed(s)).toBeTruthy()
    expect(s.hero.name).toBe('Іван')
    expect(s.chronicle.at(-1)?.text).toContain('Покоління 2')
    expect(restore(s)).toEqual(s)
  })
})
