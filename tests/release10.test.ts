import { it, expect } from 'vitest'
import { newGame, type GameState } from '../src/core/state'
import { createLoop, order, canBoost, setSpeed } from '../src/core/game'
import { dateHours } from '../src/core/calendar'
import { decode } from '../src/core/saves'
import { writeChronicle, chronicleLimit } from '../src/core/chronicle'
import { buildCards, planTab } from '../src/ui/build'
import { firstStep } from '../src/ui/day'
import { birth, marry } from '../src/systems/dynasty'
import { finish } from '../src/systems/homestead'
import { departForFair, fairTravelHours, updateMarket, tradeLot } from '../src/systems/market'
import { harvestYield } from '../src/systems/actions'
import { fire } from '../src/world/map'
import { travelKit } from '../src/systems/journey'

const reload = (s:unknown) => decode(JSON.stringify(s))
const simulate = () => createLoop(()=>{})
it('keeps the opening guide across saves and never opts older families in',()=>{
  let s = newGame()
  expect(firstStep(s)?.id).toBe('fire')
  expect(firstStep(reload({...s, firstSteps:undefined}))).toBeUndefined()
  for (const action of ['fuel','drawWater','chop','cookKulesha','kurenFrame','kuren'] as const) {
    const guide = firstStep(s)!
    expect(guide.action).toBe(action)
    expect(order(s,guide.id,action)).toBeUndefined()
    simulate().advance(s,180)
    s = reload(s)
  }
  expect(firstStep(s)).toBeUndefined()
  expect(s.camp).toBe('kuren')
})

function sleeper(hour:number) {
  const s = newGame()
  s.elder.introduced = true
  s.hours = hour
  s.hero.queue.push({action:'sleep',target:'tent',progress:.1,automatic:false,sleepStart:{rest:50,warmth:60}})
  return s
}
it('drops accelerated sleep at dawn, on input, and on an event without altering speed',()=>{
  const loop = simulate()
  const dawn = sleeper(5.9)
  setSpeed(dawn,2)
  loop.advance(dawn,1)
  expect(dawn.hours).toBeGreaterThan(6)
  expect(dawn.hours).toBeLessThan(6.2)
  expect(loop.fastSleep(dawn)).toBe(false)
  expect(dawn.lastSpeed).toBe(2)
  for (const stop of [(s:GameState)=>loop.stopFastSleep(s), (s:GameState)=>{s.guest.phase='waiting'},
    (s:GameState)=>{s.market.merchantUntil=60},(s:GameState)=>{s.elder.visit='help'}]) {
    const s = sleeper(21)
    expect(loop.fastSleep(s)).toBe(true)
    stop(s)
    loop.advance(s,1)
    expect(s.hours).toBeLessThan(21.1)
    expect(s.speed).toBe(1)
  }
})
it('applies temporary speed only to the requested order',()=>{
  const s = newGame()
  const loop = simulate()
  s.elder.introduced = true
  order(s,'tent','kurenFrame')
  order(s,'tent','sleep')
  expect(canBoost(s)).toBe(true)
  loop.boost(s)
  loop.advance(s,1)
  expect(s.hours).toBeGreaterThan(8.3)
  expect(s.speed).toBe(1)
  s.hero.queue.shift()
  expect(loop.boosted(s)).toBe(false)
  expect(canBoost(s)).toBe(false)
})
it('links shortages on plans even before the workshop unlocks',()=>{
  const s = newGame()
  expect(buildCards(s,planTab('mill'),'mill')).toContain('data-locate="stone"')
  expect(buildCards(s,planTab('carpentry'),'carpentry')).toContain('data-plan="carpentry"')
})
it('preserves the six illustrated chapters through autosave and journal pruning',()=>{
  const s = newGame()
  for (const good of Object.keys(s.stock) as (keyof GameState['stock'])[]) s.stock[good]=80
  finish(s,'cabin','roof')
  s.family.courtship='carpathian'
  expect(marry(s,'Ганна')).toBe(true)
  s.furnishings.cradle=1
  expect(birth(s,'daughter','Марія')).toBe(true)
  finish(s,'cabin','upgradeHouse')
  finish(s,'cabin','fortress')
  s.hours=dateHours(1842,3,1)-1/60
  simulate().waitUntil(s,s.hours+1/60)
  for (let i=0;i<chronicleLimit;i++) writeChronicle(s,'Будні')
  expect(reload(s).chronicle.flatMap(e=>e.chapter?[e.chapter]:[])).toEqual(['roof','wedding','child','room','fortress','winter'])
})
it('leaves the warmth of the fire behind on the mountain trail',()=>{
  const s = newGame()
  s.hero.position = { ...fire }
  s.fireHours = 12
  const warmth = s.hero.needs.warmth
  expect(order(s,'forest','forestTrip')).toBeUndefined()
  simulate().advance(s,100)
  expect(s.hero.needs.warmth).toBeLessThan(warmth)
})
it.each([[false,false,24,1],[true,false,18,2],[false,true,21,3],[true,true,15,4]] as const)(
  'scales journeys and charges the actual fair lot (horse %s, cart %s)', (horse,cart,hours,load)=>{
    const s = newGame()
    s.elder.endorsed = s.elder.introduced = true
    if (horse) s.livestock.buyHorse=0
    if (cart) s.buildings.cart=1
    expect(fairTravelHours(s)).toBe(hours)
    expect(travelKit(s).load).toBe(load)
    for (const [target,action] of [['forest','forestTrip'],['meadow','meadowTrip']] as const) {
      const before = s.hours
      order(s,target,action)
      simulate().advance(s,100)
      expect(s.hours-before).toBeCloseTo(hours/24*(target==='forest'?6:4))
    }
    expect(s.stock.wood).toBe(2+5+2*load)
    expect(s.stock.herbs).toBe(2+load)
    s.stock.wood=39
    expect(harvestYield(s,'forest','forestTrip').wood).toBe(1)
    departForFair(s,'hero')
    const next = reload(s)
    next.hours = next.market.trip!.arrivesAt
    updateMarket(next,()=>{})
    tradeLot(next,'salt','buy')
    expect(next.stock.salt).toBe(1+load)
    expect(next.money).toBe(24-3*load)
  })
