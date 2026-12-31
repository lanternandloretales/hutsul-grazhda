import { expect, it } from 'vitest'
import { newGame } from '../src/core/state'
import { dateHours, seasonKey } from '../src/core/calendar'
import { decode } from '../src/core/saves'
import { createLoop, order } from '../src/core/game'
import { newDescendant, yearHours } from '../src/entities/dynasty'
import { elderCard, availableElderVisit } from '../src/systems/elder'
import { eventCard, updateCommunity } from '../src/systems/community'
import { nextBuildingHint } from '../src/systems/construction'
import { nextGoal } from '../src/ui/day'
import { betroth } from '../src/systems/dynasty'
import { departForFair, travelers, updateMarket } from '../src/systems/market'
import { winterPlan, reflex, toloka, tolokaLock } from '../src/systems/household'
import { yardGeometry, walkPath } from '../src/world/navigation'
import { Walkers } from '../src/render/walker'

it.each([4,7,10,12])('matches advice to the household in month %i', month => {
  const s = newGame()
  s.hours = dateHours(1841,month,5)+12
  s.elder.visit = 'intro'
  if (month !== 12) expect(elderCard(s).text).toContain('каркас')
  s.plots.cabin.stage = 'roof'
  s.family.spouse = 'Ганна'
  s.stoveHours = 4
  expect(elderCard(s).text).toMatch(/Удвох.+теплій хаті/)
  s.elder.introduced = true
  delete s.elder.visit
  expect(availableElderVisit(s) === 'cold').toBe(month>=10)
  s.buildings.well = 1
  s.elder.adviceUntil = s.hours+1
  expect(elderCard(s).text).toContain('криниці')
  s.buildings.woodshed = 1
  s.livestock.buyCow = s.hours
  s.elder.visit = 'cold'
  expect(elderCard(s).text).toMatch(/дровітнею.+сіно/)
  delete s.livestock.buyCow
  s.livestock.buyGoat = s.hours
  expect(elderCard(s).text).toContain('сіно')
  delete s.elder.visit
  s.stock.wood = 0
  expect(nextGoal(s).text).not.toMatch(/курінь|намет/)
  s.buildings.komora = 1
  expect(nextBuildingHint(s)).not.toMatch(/комор|дровітн/)
  s.plots.cabin.stage = 'fortress'
  expect(nextBuildingHint(s)).toBeUndefined()
  s.elder.home = 'deceased'
  expect(availableElderVisit(s)).toBeUndefined()
  updateCommunity(s,()=>{})
  expect(s.community.pending.some(e=>e.id==='forest1')).toBe(month===7)
})

it('respects prior saga decisions and family memorials',()=>{
  const s = newGame()
  for (const [first,next,choice] of [['boundary1','boundary2','agree'],['forest1','forest2','feed'],['whisper1','whisper2','healer']] as const) {
    const before = eventCard(s,next)
    s.community.decisions[first] = { key:'saga', choice, at:s.hours }
    expect(eventCard(s,next).text).not.toBe(before.text)
  }
  expect(eventCard(s,'memorial','generation-2').title).not.toContain('Діда')
})

it('loads v8, keeps queued work and limits new chains to three',()=>{
  const s = newGame()
  order(s,'tree-0','chop')
  const next = decode(JSON.stringify({...s,version:8,settings:{...s.settings,vibration:undefined}}))
  expect(next.version).toBe(9)
  expect(next.settings.vibration).toBe(true)
  expect(next.hero.queue).toEqual(s.hero.queue)
  order(next,'tree-1','chop')
  order(next,'tree-2','chop')
  expect(order(next,'tree-3','chop')).toMatch(/три/)
  expect(next.hero.queue).toHaveLength(3)
})

it('charges for a single seasonal toloka and honours trust',()=>{
  const s = newGame()
  s.elder.endorsed = true
  s.honor = 10
  s.stock.bread = 2
  s.stock.stone = 8
  s.plots.cabin.stage = 'hutFooting'
  toloka(s,'cabin')
  expect(s.plots.cabin.stage).toBe('foundation')
  expect(s.stock.bread).toBe(1)
  expect(s.stock.stone).toBe(0)
  expect(decode(JSON.stringify(s)).community.tolokaSeason).toBe(seasonKey(s.hours))
  expect(tolokaLock(s)).toMatch(/вже/)
  s.hours += 24*100
  expect(tolokaLock(s)).toBeUndefined()
  s.honor = -1
  expect(tolokaLock(s)).toMatch(/довіру/)
  departForFair(s,'hero')
  s.hours = s.market.trip!.arrivesAt
  expect(betroth(s,'carpathian')).toBe(false)
})

it('delegates a purchase at 14 while the hero works, exactly once through saves',()=>{
  const s = newGame()
  s.elder.endorsed=true
  s.family.children.push({kind:'daughter',bornAt:0,name:'Леся'})
  s.dynasty.children.push(newDescendant(1))
  s.hours = 14*yearHours-1
  expect(travelers(s)).toHaveLength(1)
  s.hours++
  departForFair(s,0,'salt')
  expect(order(s,'tree-0','chop')).toBeUndefined()
  const restored=decode(JSON.stringify(s))
  restored.hours = restored.market.trip!.arrivesAt
  for(let i=0;i<2;i++) updateMarket(restored,()=>{})
  expect(restored.stock.salt).toBe(2)
  expect(restored.hero.queue[0].action).toBe('chop')
})

it('uses winter burn rates, hay, defensive bonuses and summer perishables',()=>{
  const s = newGame()
  s.hours=dateHours(1841,7,12)
  s.stock.wood=12
  s.stock.bread=4
  s.stock.hay=10
  s.livestock.buyCow=0
  s.plots.cabin.stage='roof'
  s.family.spouse='Анна'
  expect(winterPlan(s)).toMatchObject({heat:5,hay:10,food:2,fresh:['bread']})
  s.stoveLevel=4
  s.houseLevel=2
  s.buildings.woodshed=1
  s.livestock.buyDog=0
  s.buildings.gate=1
  expect(winterPlan(s).heat).toBeCloseTo(14.4)
  expect(winterPlan(s).risk).toBe(0)
  s.hero.needs.warmth=22
  expect(reflex(s,'warmth')).toEqual({site:'stove',action:'warm'})
  order(s,'stove','warm')
  createLoop(()=>{}).waitUntil(s,s.hours+2)
  expect(s.stoveHours).toBeGreaterThan(0)
  expect(s.hero.needs.warmth).toBeGreaterThan(22)
})

it('keeps smoothed routes and actor footsteps outside the yard obstacles',()=>{
  const s=newGame()
  s.plots.cabin.stage='fortress'
  s.buildings.cellar=2
  s.buildings.well=1
  const actors=new Walkers()
  actors.update(s)
  const geometry=yardGeometry(s)
  for (const [x,y] of [[18,33],[15,24],[10,26],[32,21],[17,37]]) {
    const start={x:x-4,y}, goal={x:x+3.7,y}
    const path=walkPath(s,goal,true,'approach',start)
    expect(path.length).toBeGreaterThan(1)
    let p=start
    for(const next of path) {
      expect(geometry.clear(p,next)).toBe(true)
      p=next
    }
    for(let i=0;i<150;i++) expect(geometry.clear(actors.step(s,x+'-'+y,goal,.12,start))).toBe(true)
  }
})
