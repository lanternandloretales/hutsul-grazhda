import { describe, it, expect, vi } from 'vitest'
import { newGame } from '../src/core/state'
import { cancelOrder, createLoop, order, setSpeed } from '../src/core/game'
import { decode } from '../src/core/saves'
import { approaches } from '../src/world/room'
import { fire, tent } from '../src/world/map'
import { blocked, mealValue, siteActions, sitePosition } from '../src/systems/actions'
import { inviteMerchant, trade, marketPrice } from '../src/systems/market'
import { tier } from '../src/entities/mastery'
import { perishables } from '../src/systems/survival'
import { updateHousehold } from '../src/systems/dynasty'

const reload = (state: unknown) => decode(JSON.stringify(state))
function setup() {
  const state = newGame('Іван')
  state.elder.introduced = true
  setSpeed(state, 2)
  setSpeed(state, 0)
  const messages: string[] = []
  const loop = createLoop(message => messages.push(message))
  return { s: state, loop, messages }
}

describe('tactical clock', () => {
  it('starts accepted work, respects manual pause, resumes a repeated order and stops on the final tick', () => {
    const { s, loop } = setup()
    expect(order(s, 'bag', 'eat')).toBeTruthy()
    expect(s.speed).toBe(0)
    order(s, 'tree-0', 'chop')
    expect(s.speed).toBe(2)
    loop.advance(s, 2)
    setSpeed(s, 0)
    const frozen = structuredClone(s)
    loop.advance(s, 100)
    expect(s).toEqual(frozen)
    expect(order(s, 'tree-0', 'chop')).toBeUndefined()
    expect(s.hero.queue).toHaveLength(1)
    expect(s.speed).toBe(2)
    order(s, 'bridge', 'drawWater')
    loop.advance(s, 15)
    expect(s.trees[0]).toBe('stump')
    expect(s.speed).toBe(2)
    loop.advance(s, 200)
    expect(s.stock.water).toBe(2)
    expect(s.speed).toBe(0)
    expect(s.hours).toBeLessThan(15)
    expect(reload(s).lastSpeed).toBe(2)
  })
  it('walks outdoors and inside from pause, then allows free time', () => {
    const { s, loop } = setup()
    const arrived = vi.fn()
    loop.move(s, { x: 23, y: 24 }, true, arrived)
    expect(s.speed).toBe(2)
    loop.advance(s, 45)
    expect(arrived).toHaveBeenCalledOnce()
    expect(s.speed).toBe(0)
    s.plots.cabin.stage = 'roof'
    loop.moveInside(s, 'stove')
    expect(s.speed).toBe(2)
    loop.advance(s, 40, true)
    expect(s.room.position).toEqual(approaches.stove)
    expect(s.speed).toBe(0)
    s.settings.freeTime = true
    order(s,'stove','lightStove')
    loop.advance(s, 4, true)
    expect(s.stoveHours).toBeGreaterThan(0)
    expect(s.speed).toBe(2)
    expect(reload(s).settings.freeTime).toBe(true)
  })
  it.each([1,2,4] as const)('compresses exactly 420 sleeping minutes from %i× without spending the next hour', speed => {
    const {s,loop} = setup()
    s.hero.position = { ...tent, y: tent.y + 1.2 }
    s.hero.needs.rest = 5
    setSpeed(s, speed)
    order(s,'tent','sleep')
    while (!s.hero.queue[0]?.sleepStart && s.hours < 10) loop.advance(s,.01)
    const start = s.hours
    const rest = s.hero.queue[0].sleepStart!.rest
    loop.advance(s,2.5)
    expect(s.hero.queue[0].action).toBe('sleep')
    loop.advance(s,1)
    expect(s.speed).toBe(0)
    expect(s.hours - start).toBeCloseTo(419/60)
    expect(s.lastSpeed).toBe(speed)
    expect(s.hero.needs.rest - rest).toBeCloseTo(84)
  })
  it('can wake a sleeper early without resetting the clock rate', () => {
    const { s, loop } = setup()
    s.plots.cabin.stage = 'roof'
    s.room.position = { ...approaches.bed }
    order(s,'bed','sleep')
    loop.advance(s,1,true)
    expect(s.hero.queue[0].progress).toBeGreaterThan(1)
    expect(cancelOrder(s)).toContain('Сон')
    expect(s.speed).toBe(0)
    expect(s.lastSpeed).toBe(2)
  })
})

describe('food, progression and migration', () => {
  it('reserves bread for the hot stove and offers both recipes in the cauldron', () => {
    const {s,loop} = setup()
    expect(s.money).toBe(24)
    expect(siteActions(s,'fire')).not.toContain('bake')
    Object.assign(s.stock, { water:3, flour:2, corn:4, milk:1 })
    order(s,'fire','cookBanosh')
    loop.advance(s,30)
    expect(s.stock).toMatchObject({ milk:0, flour:0, water:2, banosh:2 })
    expect(blocked(s,'fire','cookKulesha')).toBeTruthy()
    s.buildings.mill=1
    expect(order(s,'mill','millFlour')).toBeUndefined()
    loop.advance(s,60)
    expect(order(s,'fire','cookKulesha')).toBeUndefined()
    loop.advance(s,60)
    expect(s.stock).toMatchObject({ corn:2, kulesha:2, bread:0 })
    s.plots.cabin.stage='roof'
    s.stock.flour=2
    expect(blocked(s,'stove','bake')).toContain('розпаліть')
    s.stoveHours=4
    order(s,'stove','bake')
    loop.advance(s,30,true)
    expect(s.stock.bread).toBe(2)
    expect(mealValue(s,'bread')).toBeGreaterThan(mealValue(s,'banosh'))
    expect(perishables.bread).toBeGreaterThan(4*perishables.kulesha)
  })
  it('migrates old fire orders and the wallet, and remembers dismantling', () => {
    const {s,loop} = setup()
    const old = JSON.parse(JSON.stringify(s))
    delete old.dynasty.skills
    delete old.stock.kulesha
    delete old.settings.freeTime
    delete old.fireRemoved
    old.money = 78
    old.hero.queue.push({ target:'fire',action:'bake',progress:.6,automatic:false })
    const next = reload(old)
    expect(next.money).toBe(78)
    expect(next.hero.queue[0]).toMatchObject({action:'cookKulesha',progress:.3})
    expect(sitePosition(next,'fire')).toEqual(fire)
    expect(blocked(s,'fire','removeFire')).toBeTruthy()
    s.plots.cabin.stage='roof'
    order(s,'fire','removeFire')
    loop.advance(s,30)
    expect(reload(s).fireRemoved).toBe(true)
    expect(siteActions(s,'fire')).toEqual([])
    expect(s.fireHours).toBe(0)
  })
  it('credits completed work once and grants tier feedback and separate family skills', () => {
    const { s, loop, messages } = setup()
    s.dynasty.skills.axe = 32
    order(s,'tree-0','chop')
    loop.advance(s,40)
    expect(s.dynasty.skills.axe).toBe(44)
    expect(tier(s.dynasty.skills.axe)).toBe(1)
    expect(messages.join(' ')).toMatch(/Вітаємо.*Челядник.*втома/)
    s.family.spouse = 'Марічка'
    s.dynasty.urgent = 'gathering'
    updateHousehold(s, 4, () => {})
    expect(s.dynasty.spouse.skills.land).toBeGreaterThan(0)
    expect(s.dynasty.skills.land).toBe(0)
    expect(reload(s).dynasty.skills.axe).toBe(44)
  })
  it('uses family cooking expertise for shared meals and preserves it in saves', () => {
    const { s } = setup()
    s.family.spouse = 'Марічка'
    const before = mealValue(s,'banosh')
    s.dynasty.spouse.skills.hearth = 150
    expect(mealValue(reload(s),'banosh')).toBe(before + 4)
    expect(mealValue(s,'berries')).toBe(13)
  })
  it('rewards actual sales, never rejected trades', () => {
    const {s} = setup()
    inviteMerchant(s)
    trade(s,'merchant','herbs','sell')
    expect(s.dynasty.skills.trade).toBe(0)
    s.stock.herbs = 1
    s.dynasty.skills.trade = 36
    const price = marketPrice(s,'nails','buy')!
    trade(s,'merchant','herbs','sell')
    expect(s.money).toBeGreaterThan(24)
    expect(marketPrice(s,'nails','buy')).toBeLessThan(price)
  })
})
