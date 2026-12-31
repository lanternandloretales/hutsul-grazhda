import { expect, it, vi } from 'vitest'
import { newGame } from '../src/core/state'
import { decode } from '../src/core/saves'
import { dateHours } from '../src/core/calendar'
import { blocked, getCost } from '../src/systems/actions'
import { answerEvent, announceNext, eventOptions, queueEvent, updateCommunity } from '../src/systems/community'
import { catActivity, visibleAnimals, wolfRisk } from '../src/systems/animals'
import { updateSurvival } from '../src/systems/survival'
import { closeWorkday, hire } from '../src/systems/dynasty'
import { barter, demand, inviteMerchant, trade } from '../src/systems/market'
import { finish } from '../src/systems/homestead'
import { appleAsset } from '../src/render/variants'
import { presence } from '../src/render/presence'

const reload = (s: unknown) => decode(JSON.stringify(s))
const silent = () => {}

it('charges exactly one ration per pair, including after a save in the grace period', () => {
  const s = newGame()
  s.hours = dateHours(1844,1,2)+6
  s.buildings.haystack = 1
  s.buildings.stable = 3
  Object.assign(s.livestock,{buySheep:1,buyGoat:1,buyCow:1})
  s.survival.care = 2
  s.stock.hay = 1
  updateSurvival(s,6,silent)
  expect(s.survival.feedDue).toBe(s.hours+4)
  expect(blocked(s,'haystack','gatherHay')).toContain('ярмарку')
  const next = reload(s)
  inviteMerchant(next)
  trade(next,'merchant','hay','buy')
  expect(getCost('feedHay',next)).toEqual({hay:2})
  expect(blocked(next,'haystack','feedHay')).toBeUndefined()
  finish(next,'haystack','feedHay')
  next.hours += 4
  updateSurvival(next,10,silent)
  expect(next.stock.hay).toBe(0)
  expect(next.survival.unfed).toBe(false)
  next.hours += 24
  next.survival.care = 0
  updateSurvival(next,6,silent)
  expect(blocked(next,'stable','milkAnimals')).toContain('голодна')
  expect(blocked(next,'stable','shearSheep')).toContain('голодна')
})

it('keeps water, stone, brush, barter and planting supplies available when stores run out', () => {
  const s = newGame()
  s.buildings.woodshed = s.buildings.bridge = 1
  s.survival.damage = {woodshed:1,bridge:1}
  s.stock.wood=0
  expect(blocked(s,'woodshed','gatherBrush')).toBeUndefined()
  expect(blocked(s,'bridge','drawWater')).toBeUndefined()
  expect(blocked(s,'bridge','gatherStone')).toBeUndefined()
  inviteMerchant(s)
  s.stock.herbs = 120
  while (trade(s,'merchant','herbs','sell')?.startsWith('Продано')) { /* finite cash */ }
  expect(s.money).toBeLessThanOrEqual(96)
  const next=reload(s)
  expect(demand(next)).toBe(demand(s))
  expect(barter(next,'merchant','herbs','seed',1)).toContain('Обмін')
  expect(barter(next,'merchant','herbs','nails',1)).toContain('Обмін')
  next.hours += 24
  expect(demand(next)).toBe(demand(s)+2)
})

it('keeps young animals with their flock, shelters them at night and defends the closed gate', () => {
  const s = newGame()
  s.hours = 72+9
  s.plots.cabin.stage='roof'
  Object.assign(s.livestock,{buySheep:1,buyDog:1,buyHen:1,buyRooster:1,adoptCat:1})
  const sprites = () => visibleAnimals(s).map(a=>a.sprite)
  expect(sprites()).toEqual(expect.arrayContaining(['lamb','sheep','hen','chicks','cat_walk']))
  s.hours+=8
  expect(catActivity(s)).toBe('cat_hunt')
  s.hours+=5
  expect(catActivity(s)).toBe('cat_sleep')
  expect(sprites()).toEqual(['shepherd_dog','puppy'])
  s.buildings.gate=2
  expect(wolfRisk(s)).toBe(0)
  s.gateOverride=true
  expect(wolfRisk(s)).toBeGreaterThan(0)
  s.gateOverride=null
  s.survival.damage.gate=1
  expect(wolfRisk(s)).toBeGreaterThan(0)
  s.hours=dateHours(1842,1,1)+11
  expect(sprites()).toEqual(['shepherd_dog'])
})

it('moves the household between locations and preserves a single daily tally', () => {
  const s=newGame()
  s.plots.cabin.stage='roof'
  s.family.spouse='Ганна'
  s.elder.home='resident'
  hire(s,'seasonal','flour')
  const hand=s.dynasty.spouse
  hand.job={duty:'garden',target:'garden',action:'till',progress:.1}
  expect(presence(s,{weather:'clear'}).spouse).toBe('yard')
  expect(presence(s,{weather:'rain'}).spouse).toBe('room')
  expect(presence(s,{time:'evening'}).elderInside).toBe(true)
  const cold=presence(s,{},'Зима')
  expect(cold.inside(s.dynasty.workers[0].hand)).toBe(true)
  expect(cold.spouse).toBe('room')
  hand.job={duty:'textiles',target:'loom',action:'weave',progress:.2}
  expect(presence(s,{weather:'clear'}).spouse).toBe('room')
  hand.today={garden:2}
  s.dynasty.workers[0].hand.today={gathering:1}
  s.stock.potato=4
  s.stock.bread=3
  const next=reload(s)
  const notices=vi.fn()
  closeWorkday(next,notices)
  expect(notices).toHaveBeenCalledOnce()
  expect(next.stock).toMatchObject({potato:4,bread:0})
  expect(reload(next).dynasty.report).toMatch(/Ганна.*город × 2.*Семен.*збирання × 1/)
  expect(next.dynasty.spouse.today).toBeUndefined()
})

it('preserves priority and spacing across reload, with a lasting effect from each first chapter', () => {
  const s=newGame()
  s.elder.endorsed=true
  s.hours=dateHours(1842,7,1)+9
  queueEvent(s,'boundary1','saga')
  queueEvent(s,'wedding','family')
  queueEvent(s,'kupala','1842',s.hours+168)
  queueEvent(s,'memorial','elder')
  expect(s.community.pending.map(e=>e.id)).toEqual(['memorial','kupala','wedding','boundary1'])
  const notify=vi.fn()
  announceNext(s,notify)
  const next=reload(s)
  next.hours+=29
  announceNext(next,notify)
  expect(notify).toHaveBeenCalledOnce()
  next.hours++
  announceNext(next,notify)
  expect(notify.mock.calls.map(call=>call[0])).toEqual(['Календар — Поминки Діда','Календар — Івана Купала'])
  for (const [id,choice] of [['forest1','feed'],['boundary1','agree'],['whisper1','healer']] as const) {
    queueEvent(next,id,'saga')
    Object.assign(next.stock,{stone:2,herbs:1,flour:3})
    expect(answerEvent(next,id,'saga',choice)).toBe(true)
  }
  next.hours+=364*24
  updateCommunity(next,silent)
  expect(next.community.pending.some(e=>e.id.endsWith('2'))).toBe(false)
  next.hours+=366*24
  updateCommunity(next,silent)
  expect(eventOptions(next,'boundary2')[0].cost).toEqual({wood:1})
  expect(eventOptions(next,'forest2')[0].cost).toBeUndefined()
  expect(eventOptions(next,'whisper2')[0].cost).toEqual({rope:1})
  expect(next.chronicle.map(e=>e.text).join(' ')).toMatch(/опришком.*камен|опришком.*камінь.*знахаркою/)
})

it('keeps apple art aligned with the actual harvest window',()=>{
  const s=newGame()
  s.orchardReadyAt=1
  expect(appleAsset(s)).toBe('apple_tree_blossom')
  s.hours=dateHours(1841,7,5)
  expect(appleAsset(s)).toBe('apple_tree_empty')
  expect(blocked(s,'orchard','pickApples')).toBeTruthy()
  s.hours=dateHours(1841,9,5)
  expect(appleAsset(s)).toBe('apple_tree')
  expect(blocked(s,'orchard','pickApples')).toBeUndefined()
})
