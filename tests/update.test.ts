import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cancelOrder, createLoop, order } from '../src/core/game'
import { newGame } from '../src/core/state'
import { decode } from '../src/core/saves'
import { edibleGoods, foodCount } from '../src/entities/inventory'
import { spritePaths, terrainPaths } from '../src/render/assetPaths'
import { itemArt } from '../src/render/itemArt'
import { answerElder, updateElder } from '../src/systems/elder'
import { answerGuest } from '../src/systems/visitor'
import { inviteMerchant, trade } from '../src/systems/market'
import { elderAsset, treeAsset } from '../src/render/variants'
import { actions, blocked, food, harvestYield, siteActions, type ActionKey } from '../src/systems/actions'
import { buildMenu, buildingStage, construction, constructionLock } from '../src/systems/construction'
import { approaches, roomPath, roomWalkable } from '../src/world/room'
import { siteRadius, slopeScale } from '../src/render/geometry'
import { buildingIds, buildingSites, mapSize, plots, tent, trails, yardPropSlots, distance } from '../src/world/map'

const reload = (s: unknown) => decode(JSON.stringify(s))
function game() {
  const s = newGame()
  const messages: string[] = []
  const loop = createLoop(message => messages.push(message))
  const run = (id: string, key: ActionKey) => {
    expect(order(s, id, key), key).toBeUndefined()
    const start = s.hours
    while (s.hero.queue.length && s.hours < start + 150) {
      loop.waitUntil(s, s.hours + 1 / 60)
      delete s.wildlifeEncounter
    }
    expect(s.hero.queue, key).toHaveLength(0)
  }
  return { s, loop, messages, run }
}

it('registers the exact asset tree, and resolves each ingredient and workshop to real art', () => {
  const files = readdirSync('public/assets', { recursive: true }).map(path => path.toString().replaceAll('\\', '/')).filter(path => path.endsWith('.png'))
  expect([...Object.values(spritePaths), ...Object.values(terrainPaths)].sort()).toEqual(files.sort())
  const icons = Object.values(itemArt).filter(Boolean)
  expect(icons.every(key => files.includes(spritePaths[key]))).toBe(true)
  expect(itemArt).toMatchObject({wood:'item_logs',boards:'carpentry_bench'})
})

it('keeps even the largest painted footprints separate and off the trails', () => {
  const sites = [
    ...buildingIds.filter(id => id !== 'bridge').map(id => [id, buildingSites[id]] as const),
    ['tent', tent], ['cabin', plots[0]], ['garden', plots[1]], ['garden', plots[2]], ['garden', plots[3]], ['bench', yardPropSlots.at(-1)!],
  ] as const
  const marks = sites.map(([id, p]) => ({
    id, x: p.x * 2720 / mapSize, y: p.y * 1530 / mapSize, radius: siteRadius(id, true) * slopeScale * 1.08,
  }))
  for (const [i, a] of marks.entries()) {
    for (const b of marks.slice(i + 1)) {
      if (a.id === 'barrel' && b.id === 'cabin') continue // deliberately tucked against the eave
      expect(Math.hypot(a.x - b.x, (a.y - b.y) / .32), a.id + ' / ' + b.id).toBeGreaterThan(a.radius + b.radius)
    }
    for (const trail of trails) {
      for (let j = 1; j < trail.length; j++) {
        const x = trail[j - 1][0] * 27.2 - a.x, y = (trail[j - 1][1] * 15.3 - a.y) / .32
        const dx = trail[j][0] * 27.2 - a.x - x, dy = (trail[j][1] * 15.3 - a.y) / .32 - y
        const t = Math.min(1, Math.max(0, -(x * dx + y * dy) / (dx * dx + dy * dy)))
        expect(Math.hypot(x + t * dx, y + t * dy), a.id).toBeGreaterThan(a.radius)
      }
    }
  }
})

it('moves old shelter stages and unfinished orders onto the tent exactly once', () => {
  const s = newGame()
  const old = { ...s, version: 6, stock: { ...s.stock, tent: 1 } }
  Object.assign(old.plots.cabin, { stage: 'kurenFrame' })
  old.hero.queue.push({ target: 'cabin', action: 'kuren', progress: 1, automatic: false })
  const migrated = reload(old)
  expect(migrated.camp).toBe('kurenFrame')
  expect(migrated.plots.cabin.stage).toBe('empty')
  expect(migrated.stock.tent).toBe(0)
  expect(migrated.hero.queue[0]).toMatchObject({ target: 'tent', progress: 1 })
  expect(reload(migrated)).toEqual(migrated)
  old.plots.cabin.stage = 'roof'
  expect(reload(old).camp).toBe('packed')
})

describe('growth', () => {
  it('builds a first roof with only starting supplies, fieldwork and genuine breaks', () => {
    const { s, run } = game()
    const needs = s.hero.needs
    function recover() {
      if (needs.rest < 37) run('tent', 'sleep')
      if (needs.warmth < 44) run('fire', 'warm')
      if (needs.satiety < 52) {
        if (!food(s)) {
          if (s.stock.flour >= 2) {
            if (!s.stock.water) run('bridge', 'drawWater')
            if (s.fireHours < 2) run('fire', 'fuel')
            run('fire', 'cookKulesha')
          } else run('bush-' + s.bushes.findIndex(at => at <= s.hours), 'forage')
        }
        run('bag', 'eat')
      }
    }
    function work(id: string, action: ActionKey) {
      for (let tries = 0; tries < 10; tries++) {
        recover()
        run(id, action)
        if (!s.pausedWork.some(job => job.action === action && job.target === id)) return
      }
      throw Error(action + ' never completed')
    }
    work('tree-0', 'chop')
    work('tent', 'kurenFrame')
    work('tent', 'kuren')
    work('chopping', 'buildChopping')
    work('tree-4', 'chop')
    work('woodshed', 'buildWoodshed')
    work('garden', 'clear')
    work('boulder-0', 'clear')
    work('tree-5', 'chopGrove')
    work('cabin', 'hutSite')
    work('cabin', 'hutFooting')
    work('cabin', 'foundation')
    work('tree-11', 'chopGrove')
    work('tree-15', 'chopGrove')
    run('chopping', 'honeAxe')
    work('cabin', 'walls')
    work('cabin', 'rafters')
    work('cabin', 'roof')
    expect(s.hours).toBeGreaterThan(24 * 5)
    expect(s.hours).toBeLessThan(24 * 25)
    expect(s.plots.cabin.stage).toBe('roof')
    expect(s.camp).toBe('kuren')
    expect(s.stock.wood).toBeGreaterThanOrEqual(4)
    expect(s.stock).toMatchObject({ nails: 4, stone: 0, rope: 0 })
    expect(s.honor).toBe(0)
    expect(reload(s)).toEqual(s)
  })
  it('limits previews and gates a mature yard independently of marriage', () => {
    const { s, run } = game()
    expect(buildMenu(s).available).toEqual(['bridge', 'chopping'])
    expect(siteActions(s, 'cabin')).toEqual(['hutSite'])
    expect(siteActions(s, 'tent')).toContain('kurenFrame')
    expect(blocked(s, 'tent', 'packTent')).toBeTruthy()
    s.camp = 'kuren'
    expect(buildingStage(s)).toBe(1)
    s.plots.cabin.stage = 'foundation'
    expect(buildingStage(s)).toBe(2)
    expect(siteActions(s, 'cabin')).not.toContain('sleep')
    s.plots.cabin.stage = 'roof'
    s.family.spouse = 'Олена'
    expect(buildingStage(s)).toBe(3)
    expect(buildMenu(s).available.length).toBeLessThan(12)
    expect(buildMenu(s).hints).toHaveLength(2)
    expect(siteActions(s, 'forge')).toEqual([])
    expect(siteActions(s, 'cabin')).not.toContain('fortress')
    run('tent', 'packTent')
    expect(s.stock.tent).toBe(1)
    expect(siteActions(s, 'tent')).toEqual([])
    Object.assign(s.buildings, { woodshed: 1, komora: 1, carpentry: 1 })
    expect(siteActions(s, 'cabin')).toContain('upgradeHouse')
    s.houseLevel = 2
    expect(constructionLock(s, 'fortress')).toBeTruthy()
    Object.assign(s.buildings, { gate: 2, stable: 2 })
    expect(siteActions(s, 'forge')).toContain('buildForge')
    expect(siteActions(s, 'cabin')).not.toContain('fortress')
    Object.assign(s.buildings, { gate: 3, stable: 3, well: 2, cellar: 2, forge: 1 })
    expect(siteActions(s, 'cabin')).toContain('fortress')
    expect(construction.fortress.hours).toBeGreaterThan(72)
  })
  it('makes grove time and output match the visible species', () => {
    const { s, run } = game()
    for (let i = 0; i < 18; i++) {
      const key = siteActions(s, 'tree-' + i)[0]
      expect(key === 'chopGrove').toBe(treeAsset(i, 'Зима').includes('grove'))
    }
    expect(actions.chopGrove.hours).toBeGreaterThan(3 * actions.chop.hours)
    run('tree-11', 'chopGrove')
    expect(s.stock.wood).toBe(2 + 4 * harvestYield(s, 'tree-0', 'chop').wood!)
    expect(s.trees[11]).toBe('stump')
  })
})

it('keeps mentor choices, Petro’s visit and merchant purchases independent', () => {
  const s = newGame()
  s.hours = 34
  s.guest.phase = 'waiting'
  updateElder(s, () => {})
  inviteMerchant(s)
  expect(elderAsset('Весна', 'idle')).toBe('elder_idle')
  expect(elderAsset('Зима', 'portrait')).toBe('elder_portrait_winter')
  expect(answerElder(s, 'listen')).toBe(true)
  expect(s.guest.phase).toBe('waiting')
  const elder = structuredClone(s.elder)
  const money = s.money
  answerGuest(s, 'greet')
  expect(s.money).toBe(money)
  expect(s.guest.phase).toBe('leaving')
  trade(s, 'merchant', 'stone', 'buy')
  expect(s.money).toBeLessThan(money)
  expect(s.elder).toEqual(elder)
  expect(s.guest.phase).toBe('leaving')
})

describe('needs and work', () => {
  it('keeps progress when walking away and stops the resumed job on exhaustion', () => {
    const { s, loop, messages } = game()
    s.stock.wood = 2
    order(s, 'cabin', 'hutSite')
    loop.waitUntil(s, 10)
    const first = s.hero.queue[0].progress
    expect(first).toBeGreaterThan(0)
    loop.move(s, { x: 24, y: 25 }, true)
    expect(s.pausedWork[0].progress).toBe(first)
    loop.stopMoving()
    s.hero.needs.rest = 12
    order(s, 'cabin', 'hutSite')
    loop.waitUntil(s, 11)
    expect(s.hero.queue).toEqual([])
    expect(s.pausedWork[0].progress).toBeGreaterThan(first)
    expect(s.stock.wood).toBe(2)
    expect(messages.join(' ')).toContain('Виснаження')
  })

  it('can gather more stone after clearing every boulder', () => {
    const { s, run } = game()
    s.boulders.fill(true)
    s.plots.garden.stage = 'empty'
    run('bridge', 'gatherStone')
    expect(s.stock.stone).toBe(2)
    expect(s.buildings.bridge).toBe(0)
  })

  it('cooks raw flour, pins the chosen portion and reports the actual deduction', () => {
    const { s, run, messages } = game()
    expect(foodCount(s.stock)).toBe(0)
    expect(blocked(s, 'bag', 'eat')).toBeTruthy()
    expect(edibleGoods).not.toContain('corn')
    run('bridge', 'drawWater')
    run('fire', 'cookKulesha')
    expect(s.stock).toMatchObject({ flour: 6, water: 1, kulesha: 2 })
    s.hero.needs.satiety = 35
    run('bag', 'eat')
    expect(s.stock.kulesha).toBe(1)
    expect(messages.at(-1)).toContain('Кулеша — Ситість +30%')
    s.stock.berries = 3
    order(s, 'bag', 'eat')
    s.stock.kulesha = 0
    const next = reload(s)
    createLoop(() => {}).waitUntil(next, next.hours + 1)
    expect(next.stock.berries).toBe(3)
    expect(food(next)).toBe('berries')
  })
  it('never spends herbs at full health, caps healing and charges for lime and tiles', () => {
    const { s, run } = game()
    s.stock.herbs = 1
    expect(order(s, 'bag', 'heal')).toContain('здоровий')
    expect(s.stock.herbs).toBe(1)
    s.hero.needs.health = 92
    run('bag', 'heal')
    expect(s.hero.needs.health).toBe(100)
    expect(s.stock.herbs).toBe(0)
    s.plots.cabin.stage = 'roof'
    expect(blocked(s, 'stove', 'stoveWhitewash')).toContain('Вода')
    s.stock.water = 4
    s.money = 5
    expect(blocked(s, 'stove', 'stoveWhitewash')).toContain('кр.')
    s.money = 42
    run('stove', 'stoveWhitewash')
    expect(s.stock).toMatchObject({ water: 3, stone: 0 })
    expect(s.money).toBe(36)
    s.stock.tiles = 6
    run('stove', 'stoveTileBand')
    run('stove', 'stoveFullTile')
    expect(s.stoveLevel).toBe(4)
    expect(s.stock).toMatchObject({ tiles: 0, water: 0, stone: 0 })
    expect(s.money).toBe(0)
  })
  it('counts only sleeping minutes and never doubles recovery on cancellation', () => {
    const { s, loop } = game()
    Object.assign(s.hero.needs, { rest: 10, warmth: 20 })
    order(s, 'tent', 'sleep')
    loop.waitUntil(s, 11)
    const next = reload(s)
    const hours = next.hero.queue[0].progress
    const start = next.hero.queue[0].sleepStart!
    const report = cancelOrder(next)
    expect(report).toContain('2 год 48 хв')
    expect(next.hero.needs.rest).toBeCloseTo(start.rest + 12 * hours)
    expect(next.hero.needs.warmth).toBeCloseTo(start.warmth + 3 * hours)
  })
  it.each([['tree-0','chop'], ['boulder-0','clear'], ['cabin','hutSite']] as const)('resumes %s through a save without double charges', (target, key) => {
    const { s, loop } = game()
    s.stock.wood = 2
    order(s, target, key)
    loop.waitUntil(s, 9)
    const progress = s.hero.queue[0].progress
    expect(progress).toBeGreaterThan(0)
    expect(cancelOrder(s)).toContain('%')
    expect(s.stock.wood).toBe(2)
    const next = reload(s)
    expect(order(next, target, key)).toBeUndefined()
    expect(next.hero.queue[0].progress).toBe(progress)
    loop.waitUntil(next, 16)
    expect(next.pausedWork).toEqual([])
    expect(next.hero.queue).toEqual([])
    expect(next.stock.wood).toBe(key === 'chop' ? 7 : key === 'clear' ? 2 : 0)
    expect(siteActions(next, target)).not.toContain(key)
  })
})

it.each([1, 2] as const)('walks between all furnishings in room %i, facing the target on arrival', level => {
  const { s, loop } = game()
  s.plots.cabin.stage = 'roof'
  s.houseLevel = level
  Object.assign(s.furnishings, { bed: level, table: level, chest: level, wheel: 1, mysnyk: level, cradle: 1, loom: 1, loomDeployed: level === 2 })
  expect(roomPath(s, { x: 450, y: 100 })).toEqual([])
  expect(roomPath(s, { x: 403, y: 285 })).toEqual([])
  for (const from of Object.values(approaches)) {
    s.room.position = { ...from }
    for (const to of Object.values(approaches)) {
      const path = roomPath(s, to)
      expect(path.at(-1), JSON.stringify({ from, to })).toEqual(to)
      let prev = from
      for (const p of path) {
        const n = Math.ceil(distance(prev, p))
        for (let i = 1; i <= n; i++) {
          if (!roomWalkable(s, { x: prev.x + (p.x-prev.x)*i/n, y: prev.y + (p.y-prev.y)*i/n })) throw Error(JSON.stringify({ from, to, path }))
        }
        prev = p
      }
    }
  }
  let opened = false
  loop.moveInside(s, 'bed', () => { opened = true })
  expect(opened).toBe(false)
  loop.waitUntil(s, s.hours + 1, true)
  expect(opened).toBe(true)
  expect(s.room.position).toEqual(approaches.bed)
  expect(s.room.facing).toBe(-1)
})
